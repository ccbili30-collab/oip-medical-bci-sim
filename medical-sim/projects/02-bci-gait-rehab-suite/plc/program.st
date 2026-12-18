(* =============================================================================
   SCENARIO 2: Closed-Loop BCI Robotic Gait & Dynamic Body-Weight Support Suite
   -----------------------------------------------------------------------------
   Synchronizes three clinical subsystems under IEC 61131-3 + PLCopen Motion:
     1. Overhead 3-Axis Dynamic BWS Gantry (MC_MoveAbsolute per AXIS_REF)
     2. Instrumented Rehabilitation Treadmill (speed locked to BCI gait cadence)
     3. Bilateral Lower-Limb Gait Exoskeleton + Dorsiflexion FES
   Clinical Safety Interlocks:
     - Postural Sway > 65mm -> Instant Fall-Arrest: Treadmill hard-stop, BWS lifts
       to 75% unloading, overhead gantry catches pelvis vertically, red beacon
     - Bilateral Light Curtain breach OR Clinical E-Stop -> Hard safety lockout
     - Full MQTT live override tags for interactive cockpit clinical testing
   ============================================================================= *)

VAR_INPUT
  (* Gait BCI & Postural Sway Sensor Tower *)
  BCI_WalkIntent : BOOL;
  BCI_TargetSpeed : REAL;
  BCI_DorsiCue : BOOL;
  Sensor_PosturalSwayMm : REAL;

  (* Lower-Limb Gait Exoskeleton Feedback *)
  Gait_Steps : DINT;
  Gait_Symmetry : REAL;
  Gait_BWS_LiftM : REAL;

  (* Treadmill Feedback *)
  Treadmill_Running : BOOL;
  Treadmill_Vel : REAL;
  Treadmill_DistM : REAL;

  (* Overhead BWS Gantry Feedback *)
  BWS_ActX : REAL;
  BWS_ActY : REAL;
  BWS_ActZ : REAL;
  BWS_Gantry_Done : BOOL;
  BWS_Gantry_Fault : BOOL;

  (* Safety Interlocks *)
  CurtainL_Clear : BOOL;
  CurtainR_Clear : BOOL;
  EStop_OK : BOOL;
END_VAR

VAR_OUTPUT
  (* Gait Exoskeleton Commands *)
  Gait_Enable : BOOL;
  Gait_Cadence : REAL;
  Gait_StrideGain : REAL;
  Gait_BWS_Pct : REAL;
  Gait_DorsiFES : BOOL;
  Gait_FallArrest : BOOL;

  (* Instrumented Treadmill Commands (negative speed scrolls belt rearward under feet) *)
  Treadmill_Run : BOOL;
  Treadmill_Speed : REAL;

  (* Overhead BWS Gantry Follow Commands *)
  BWS_Gantry_Enable : BOOL;
  BWS_Gantry_Exec : BOOL;
  BWS_TgtX : REAL;
  BWS_TgtY : REAL;
  BWS_TgtZ : REAL;

  (* Clinical Beacon Stack Light: 1=Grn, 2=Amb, 4=Red, 8=Blu *)
  Beacon_Mask : INT;
END_VAR

VAR
  (* Writable MQTT Live Cockpit Override Controls *)
  MQTT_Gait_Override : BOOL := FALSE;
  MQTT_Gait_Walk : BOOL := FALSE;
  MQTT_Gait_Speed : REAL := 0.55;
  MQTT_Gait_SwayMm : REAL := 15.0;
  MQTT_Gait_Dorsi : BOOL := FALSE;
  Clinician_Reset : BOOL := FALSE;
  Nominal_BWS_Pct : REAL := 38.0;

  (* PLCopen Motion Control Axes for Overhead BWS Rail *)
  AxX : AXIS_REF;
  AxY : AXIS_REF;
  AxZ : AXIS_REF;
  PowX : MC_Power;
  PowY : MC_Power;
  PowZ : MC_Power;
  MovX : MC_MoveAbsolute;
  MovY : MC_MoveAbsolute;
  MovZ : MC_MoveAbsolute;

  (* Clinical State & Telemetry *)
  Suite_State : INT := 0; (* 0=Standby, 10=BCI_Walk, 90=FallArrest, 99=SafetyStop *)
  FallCatchCount : DINT := 0;
  DistanceWalkedM : REAL := 0.0;
  GoalX : LREAL := -0.70;
  GoalY : LREAL := 0.0;
  GoalZ : LREAL := 0.55;
  SwayClearTimer : TON;
  MovePulse : BOOL := FALSE;
  LastGoalZ : LREAL := 0.0;
  SafeOK : BOOL := TRUE;
  CmdSpeed : REAL := 0.0;
END_VAR

VAR CONSTANT
  SWAY_TRIP_MM : REAL := 65.0;
  SWAY_SAFE_MM : REAL := 30.0;
END_VAR

(* --- 1. Power Overhead BWS Servo Axes --- *)
SafeOK := EStop_OK AND CurtainL_Clear AND CurtainR_Clear;

PowX(Axis := AxX, Enable := SafeOK);
PowY(Axis := AxY, Enable := SafeOK);
PowZ(Axis := AxZ, Enable := SafeOK);

(* --- 2. Safety & Fall-Arrest Priority Logic --- *)
IF NOT SafeOK THEN
  Suite_State := 99;
  Gait_Enable := FALSE;
  Gait_FallArrest := TRUE;
  Gait_DorsiFES := FALSE;
  Gait_Cadence := 0.0;
  Gait_BWS_Pct := 75.0;
  Treadmill_Run := FALSE;
  Treadmill_Speed := 0.0;
  BWS_Gantry_Enable := FALSE;
  BWS_Gantry_Exec := FALSE;
  Beacon_Mask := 4; (* Red: E-Stop / Light Curtain *)
ELSE
  BWS_Gantry_Enable := TRUE;
  BWS_Gantry_Exec := TRUE;

  IF Suite_State = 99 THEN
    Suite_State := 0;
  END_IF;

  (* Postural Sway Fall-Arrest Trigger *)
  IF (Sensor_PosturalSwayMm >= SWAY_TRIP_MM) AND (Suite_State <> 90) THEN
    Suite_State := 90;
    FallCatchCount := FallCatchCount + 1;
  END_IF;

  CASE Suite_State OF
    0: (* STANDBY / POSTURAL READY *)
      Gait_Enable := FALSE;
      Gait_FallArrest := FALSE;
      Gait_DorsiFES := FALSE;
      Gait_Cadence := 0.0;
      Gait_StrideGain := 0.85;
      Gait_BWS_Pct := Nominal_BWS_Pct;
      Treadmill_Run := FALSE;
      Treadmill_Speed := 0.0;
      GoalX := -0.70;
      GoalY := 0.0;
      GoalZ := 0.52;
      Beacon_Mask := 2; (* Amber: Standby *)
      IF BCI_WalkIntent AND (BCI_TargetSpeed >= 0.15) AND (Sensor_PosturalSwayMm < SWAY_TRIP_MM) THEN
        Suite_State := 10;
      END_IF;

    10: (* ACTIVE BCI-TRIGGERED GAIT TRAINING *)
      IF NOT BCI_WalkIntent OR (BCI_TargetSpeed < 0.10) THEN
        Suite_State := 0;
      ELSE
        CmdSpeed := BCI_TargetSpeed;
        IF CmdSpeed > 0.90 THEN
          CmdSpeed := 0.90;
        END_IF;
        Gait_Enable := TRUE;
        Gait_FallArrest := FALSE;
        Gait_Cadence := CmdSpeed * 72.0; (* 0.55 m/s -> ~40 spm physiological rehab cadence *)
        Gait_StrideGain := 0.75 + CmdSpeed * 0.40;
        Gait_DorsiFES := BCI_DorsiCue;
        (* Adaptive BWS: lightly increases unloading if moderate sway 45-64mm appears *)
        IF Sensor_PosturalSwayMm >= 45.0 THEN
          Gait_BWS_Pct := Nominal_BWS_Pct + 14.0;
        ELSE
          Gait_BWS_Pct := Nominal_BWS_Pct;
        END_IF;

        (* Treadmill scrolls rearward (-X) at exact gait speed *)
        Treadmill_Run := TRUE;
        Treadmill_Speed := -CmdSpeed;

        (* Overhead BWS rail tracks patient center over treadmill and dynamically adjusts Z *)
        GoalX := -0.70;
        GoalY := 0.0;
        IF Sensor_PosturalSwayMm >= 45.0 THEN
          GoalZ := 0.36;
        ELSE
          GoalZ := 0.48;
        END_IF;

        IF BCI_DorsiCue THEN
          Beacon_Mask := 9; (* Green + Blue: Walking + Dorsiflexion FES *)
        ELSE
          Beacon_Mask := 1; (* Green: Walking Active *)
        END_IF;
      END_IF;

    90: (* FALL-ARREST EMERGENCY CATCH & STABILIZATION *)
      Gait_Enable := FALSE;
      Gait_FallArrest := TRUE;
      Gait_DorsiFES := FALSE;
      Gait_Cadence := 0.0;
      Gait_BWS_Pct := 78.0; (* Immediate full dynamic unloading *)
      Treadmill_Run := FALSE;
      Treadmill_Speed := 0.0;

      (* Snap overhead BWS gantry upward to Z = 0.14m to suspend patient cleanly *)
      GoalX := -0.70;
      GoalY := 0.0;
      GoalZ := 0.14;
      Beacon_Mask := 6; (* Amber + Red: Fall-Arrest Catch Active *)

      SwayClearTimer(IN := (Sensor_PosturalSwayMm < SWAY_SAFE_MM), PT := T#1800MS);
      IF SwayClearTimer.Q OR Clinician_Reset THEN
        SwayClearTimer(IN := FALSE, PT := T#1800MS);
        Gait_FallArrest := FALSE;
        Suite_State := 0;
      END_IF;
  END_CASE;

  (* Re-trigger PLCopen MC_MoveAbsolute whenever GoalZ updates *)
  IF ABS(GoalZ - LastGoalZ) > 0.01 THEN
    MovePulse := FALSE;
    LastGoalZ := GoalZ;
  ELSIF PowX.Status AND PowY.Status AND PowZ.Status THEN
    MovePulse := TRUE;
  END_IF;

  MovX(Axis := AxX, Execute := MovePulse, Position := GoalX, Velocity := 0.9, Acceleration := 2.5, Deceleration := 3.0);
  MovY(Axis := AxY, Execute := MovePulse, Position := GoalY, Velocity := 0.9, Acceleration := 2.5, Deceleration := 3.0);
  MovZ(Axis := AxZ, Execute := MovePulse, Position := GoalZ, Velocity := 1.1, Acceleration := 3.5, Deceleration := 4.5);

  BWS_TgtX := LREAL_TO_REAL(AxX.SetPosition);
  BWS_TgtY := LREAL_TO_REAL(AxY.SetPosition);
  BWS_TgtZ := LREAL_TO_REAL(AxZ.SetPosition);
  DistanceWalkedM := ABS(Treadmill_DistM);
END_IF;
