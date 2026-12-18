(* =============================================================================
   SCENARIO 1: Closed-Loop MI-BCI Upper-Limb Neuro-Rehabilitation Controller
   -----------------------------------------------------------------------------
   Standards inspired: IEC 61131-3 ST + IEC 60601 / ISO 13482 clinical safety
   Features:
     1. Dual-threshold BCI Motor Imagery confidence gate + 400ms TON debounce
     2. Assist-As-Needed (AAN) adaptive velocity gain modulated by EEG confidence
     3. Synchronized FES stimulation + physical ADL cup transfer via 6-axis Cobot
     4. Real-time sEMG Spasticity Safety Watchdog (>=75% -> instant compliant unload)
     5. Hard-wired Clinical E-Stop interlock + MQTT live cockpit override tags
   ============================================================================= *)

VAR_INPUT
  (* BCI EEG Station & EMG Telemetry *)
  BCI_Intent : INT;
  BCI_Confidence : REAL;
  EMG_Spasm : REAL;
  BCI_SignalOK : BOOL;

  (* 4-DOF Exoskeleton Feedback *)
  Exo_ActShdPitch : REAL;
  Exo_ActElbow : REAL;
  Exo_InPosition : BOOL;
  Exo_PeakROM : REAL;

  (* Instrumented ADL Rehab Table Load Cells *)
  Table_PadA_Kg : REAL;
  Table_PadB_Kg : REAL;
  Table_PadA_OK : BOOL;
  Table_PadB_OK : BOOL;

  (* Assistive ADL Cobot Feedback *)
  Cobot_Ready : BOOL;
  Cobot_Done : BOOL;
  Cobot_Busy : BOOL;
  Cobot_Fault : BOOL;

  (* Clinical Emergency Stop Button (NC: TRUE = safe released) *)
  EStop_OK : BOOL;
END_VAR

VAR_OUTPUT
  (* 4-DOF Exoskeleton Commands *)
  Exo_Enable : BOOL;
  Exo_TgtShdYaw : REAL;
  Exo_TgtShdPitch : REAL;
  Exo_TgtElbow : REAL;
  Exo_TgtWrist : REAL;
  Exo_AssistGain : REAL;
  Exo_FES_Active : BOOL;
  Exo_SpasmFault : BOOL;
  Exo_Mode : INT;

  (* Rehab Table Visual Biofeedback Cue *)
  Table_CuePad : INT;

  (* Assistive Cobot Commands *)
  Cobot_Job : INT;
  Cobot_Exec : BOOL;
  Cobot_Reset : BOOL;
  Cobot_Enable : BOOL;
  Cobot_SafeCircuit : BOOL;

  (* Nurse-Call 4-Tier Stack Light Bitmask: 1=Grn, 2=Amb, 4=Red, 8=Blu *)
  Beacon_Mask : INT;

  (* Readback for BCI Station HUD *)
  Rehab_State : INT;
END_VAR

VAR
  (* Writable External MQTT Cockpit Override Tags *)
  MQTT_BCI_Override : BOOL := FALSE;
  MQTT_BCI_Intent : INT := 0;
  MQTT_BCI_Conf : REAL := 0.0;
  MQTT_EMG_Spasm : REAL := 0.0;
  Therapy_AutoRun : BOOL := TRUE;
  Therapist_Reset : BOOL := FALSE;

  (* Clinical Timers *)
  IntentDebounce : TON;
  FesHoldTimer : TON;
  SpasmCalmTimer : TON;
  ReturnTimer : TON;

  (* Session Clinical KPIs *)
  TrialCount : DINT := 0;
  SuccessTrials : DINT := 0;
  SpasmEventCount : DINT := 0;
  TransferCount : DINT := 0;
  TherapyScore : REAL := 0.0;
  NextCupToB : BOOL := TRUE;
  CobotLaunched : BOOL := FALSE;
  IntentQualified : BOOL := FALSE;
  GainRaw : REAL := 1.0;
END_VAR

VAR CONSTANT
  CONF_THRESHOLD : REAL := 72.0;
  SPASM_TRIP_PCT : REAL := 75.0;
  SPASM_CLEAR_PCT : REAL := 30.0;
END_VAR

(* --- 1. Hard-Wired Clinical Emergency Stop Interlock --- *)
IF NOT EStop_OK THEN
  Rehab_State := 99;
  Exo_Enable := FALSE;
  Exo_FES_Active := FALSE;
  Exo_Mode := 0;
  Cobot_Enable := FALSE;
  Cobot_SafeCircuit := FALSE;
  Cobot_Exec := FALSE;
  Table_CuePad := 0;
  Beacon_Mask := 4; (* Solid Red *)
ELSE
  Cobot_SafeCircuit := TRUE;
  Cobot_Enable := Therapy_AutoRun;

  (* Recover from E-Stop when released *)
  IF Rehab_State = 99 THEN
    Rehab_State := 0;
    Cobot_Reset := TRUE;
  ELSE
    Cobot_Reset := Cobot_Fault AND Therapist_Reset;
  END_IF;

  (* --- 2. Surface EMG Spasticity Watchdog (Active in all therapy states) --- *)
  IF (EMG_Spasm >= SPASM_TRIP_PCT OR BCI_Intent = 4) AND Rehab_State <> 90 THEN
    Rehab_State := 90;
    SpasmEventCount := SpasmEventCount + 1;
    Exo_FES_Active := FALSE;
    Exo_SpasmFault := TRUE;
    Cobot_Exec := FALSE;
  END_IF;

  (* --- 3. Dual-Threshold BCI Motor Imagery Confidence Gate (400ms debounce) --- *)
  IntentDebounce(
    IN := (Rehab_State = 10) AND Therapy_AutoRun AND BCI_SignalOK AND
          (BCI_Intent = 1) AND (BCI_Confidence >= CONF_THRESHOLD) AND
          (EMG_Spasm < SPASM_TRIP_PCT),
    PT := T#400MS
  );
  IntentQualified := IntentDebounce.Q;

  (* Assist-As-Needed dynamic gain: scales smoothly with decoded cortical confidence *)
  GainRaw := 0.65 + (BCI_Confidence - 70.0) * 0.024;
  IF GainRaw < 0.60 THEN
    GainRaw := 0.60;
  ELSIF GainRaw > 1.45 THEN
    GainRaw := 1.45;
  END_IF;

  (* --- 4. Clinical Neuro-Rehabilitation State Machine --- *)
  CASE Rehab_State OF
    0: (* IDLE / CALIBRATE *)
      Exo_Enable := Therapy_AutoRun;
      Exo_Mode := 1;
      Exo_AssistGain := 0.80;
      Exo_TgtShdYaw := 0.0;
      Exo_TgtShdPitch := 5.0;
      Exo_TgtElbow := 22.0;
      Exo_TgtWrist := 0.0;
      Exo_FES_Active := FALSE;
      Exo_SpasmFault := FALSE;
      Table_CuePad := 1;
      Cobot_Exec := FALSE;
      Beacon_Mask := 2; (* Amber: Calibrating *)
      IF Therapy_AutoRun AND BCI_SignalOK THEN
        Rehab_State := 10;
      END_IF;

    10: (* WAIT FOR QUALIFIED MOTOR IMAGERY INTENT *)
      Exo_Enable := TRUE;
      Exo_Mode := 2;
      Exo_AssistGain := 0.85;
      Exo_TgtShdYaw := 0.0;
      Exo_TgtShdPitch := 8.0;
      Exo_TgtElbow := 28.0;
      Exo_TgtWrist := 0.0;
      Exo_FES_Active := FALSE;
      Exo_SpasmFault := FALSE;
      IF NextCupToB THEN
        Table_CuePad := 1;
      ELSE
        Table_CuePad := 2;
      END_IF;
      Cobot_Exec := FALSE;
      CobotLaunched := FALSE;
      Beacon_Mask := 1; (* Green: Ready for patient MI *)
      IF IntentQualified THEN
        TrialCount := TrialCount + 1;
        Rehab_State := 20;
      END_IF;

    20: (* ASSIST-AS-NEEDED FUNCTIONAL REACH *)
      Exo_Enable := TRUE;
      Exo_Mode := 2;
      Exo_AssistGain := GainRaw;
      Exo_TgtShdYaw := -18.0;
      Exo_TgtShdPitch := 52.0;
      Exo_TgtElbow := 72.0;
      Exo_TgtWrist := 24.0;
      Exo_FES_Active := FALSE;
      Table_CuePad := 2;
      Beacon_Mask := 9; (* Green + Blue: BCI Locked & Assisting *)
      IF Exo_InPosition OR (BCI_Intent = 2 AND BCI_Confidence >= CONF_THRESHOLD) THEN
        Rehab_State := 30;
      END_IF;

    30: (* FES GRASP + ASSISTIVE COBOT PHYSICAL ADL TRANSFER *)
      Exo_Enable := TRUE;
      Exo_Mode := 2;
      Exo_AssistGain := GainRaw;
      Exo_TgtShdYaw := -24.0;
      Exo_TgtShdPitch := 60.0;
      Exo_TgtElbow := 88.0;
      Exo_TgtWrist := 38.0;
      Exo_FES_Active := TRUE;
      Table_CuePad := 3;
      Beacon_Mask := 9; (* Green + Blue: FES Active *)

      (* Trigger paired Assistive Cobot to physically transfer ADL cup across load-cell pads *)
      IF NOT CobotLaunched AND Cobot_Ready THEN
        IF Table_PadA_OK THEN
          Cobot_Job := 1; (* Pad A -> Pad B *)
          NextCupToB := FALSE;
        ELSIF Table_PadB_OK THEN
          Cobot_Job := 2; (* Pad B -> Pad A *)
          NextCupToB := TRUE;
        ELSE
          Cobot_Job := 1;
        END_IF;
        Cobot_Exec := TRUE;
        CobotLaunched := TRUE;
      ELSIF CobotLaunched AND Cobot_Busy THEN
        Cobot_Exec := FALSE;
      END_IF;

      FesHoldTimer(IN := TRUE, PT := T#3200MS);
      IF FesHoldTimer.Q OR (BCI_Intent = 3 AND BCI_Confidence >= 65.0) THEN
        FesHoldTimer(IN := FALSE, PT := T#3200MS);
        Cobot_Exec := FALSE;
        SuccessTrials := SuccessTrials + 1;
        IF CobotLaunched THEN
          TransferCount := TransferCount + 1;
        END_IF;
        TherapyScore := DINT_TO_REAL(SuccessTrials) * 10.0 + Exo_PeakROM * 0.25;
        Rehab_State := 40;
      END_IF;

    40: (* ASSISTED RETURN TO RELAXED REST *)
      Exo_Enable := TRUE;
      Exo_Mode := 1;
      Exo_AssistGain := 0.90;
      Exo_TgtShdYaw := 0.0;
      Exo_TgtShdPitch := 8.0;
      Exo_TgtElbow := 26.0;
      Exo_TgtWrist := 0.0;
      Exo_FES_Active := FALSE;
      Table_CuePad := 0;
      Cobot_Exec := FALSE;
      Beacon_Mask := 1;
      ReturnTimer(IN := TRUE, PT := T#1800MS);
      IF ReturnTimer.Q AND BCI_Intent = 0 THEN
        ReturnTimer(IN := FALSE, PT := T#1800MS);
        Rehab_State := 10;
      END_IF;

    90: (* SPASTICITY SAFETY UNLOAD & RECOVERY *)
      Exo_Enable := TRUE;
      Exo_Mode := 3;
      Exo_AssistGain := 1.25; (* Fast compliant unload to neutral *)
      Exo_TgtShdYaw := 12.0;
      Exo_TgtShdPitch := 0.0;
      Exo_TgtElbow := 14.0;
      Exo_TgtWrist := 0.0;
      Exo_FES_Active := FALSE;
      Exo_SpasmFault := TRUE;
      Table_CuePad := 0;
      Cobot_Exec := FALSE;
      Beacon_Mask := 6; (* Amber + Red: Spasticity Safety Active *)

      (* Clear other timers *)
      FesHoldTimer(IN := FALSE, PT := T#3200MS);
      ReturnTimer(IN := FALSE, PT := T#1800MS);

      SpasmCalmTimer(IN := (EMG_Spasm < SPASM_CLEAR_PCT) AND (BCI_Intent <> 4), PT := T#1500MS);
      IF SpasmCalmTimer.Q OR Therapist_Reset THEN
        SpasmCalmTimer(IN := FALSE, PT := T#1500MS);
        Exo_SpasmFault := FALSE;
        Rehab_State := 10;
      END_IF;
  END_CASE;
END_IF;
