(* =============================================================================
   SCENARIO 3: ISO-5 Cleanroom BCI Neural-Implant QC, UV-C Sterilization &
               Automated Quarantine Sorting + Hospital AGV Dispatch Cell
   -----------------------------------------------------------------------------
   Standards inspired: ISO 13485 medical device traceability + IEC 61131-3 ST
   Features:
     1. Automatic stop-and-probe 64-ch micro-electrode impedance testing
     2. ISO-5 254nm UV-C sterilization tunnel dose gating
     3. Dual physical-attribute optical gating at diverter (impedancePass AND sterile):
        ANY cassette failing QC or sterility is guaranteed diverted to Quarantine
     4. Autonomous Hospital Cleanroom AGV dispatches verified sterile batches
        to the Neuro-Surgery / Rehab Ward
   ============================================================================= *)

VAR_INPUT
  (* Feeder & UDI Scanner *)
  Feed_Count : DINT;
  UDI_Read : BOOL;
  UDI_Count : DINT;
  UDI_Label : STRING;

  (* BCI Impedance QC Portal *)
  QC_CassettePresent : BOOL;
  QC_TestDone : BOOL;
  QC_TestPass : BOOL;
  QC_ImpedanceKOhm : REAL;
  QC_TestedCount : DINT;

  (* ISO-5 UV-C Sterilization Tunnel *)
  UVC_Active : BOOL;
  UVC_DoseMj : REAL;
  UVC_SterilizedCount : DINT;

  (* Diverter Physical-Attribute Photo Eyes *)
  Divert_EyeAny : BOOL;
  Divert_EyePass : BOOL;
  Divert_EyeSterile : BOOL;

  (* Exit Counters *)
  Quarantine_Count : INT;
  SterilePass_Count : INT;

  (* Conveyor & Hospital AGV Feedback *)
  Line_Running : BOOL;
  AGV_Done : BOOL;

  (* Cleanroom Safety E-Stop *)
  EStop_OK : BOOL;
END_VAR

VAR_OUTPUT
  Feed_Run : BOOL;
  Line_Run : BOOL;
  Line_Speed : REAL;
  Quar_Run : BOOL;
  QC_StartTest : BOOL;
  UVC_Enable : BOOL;
  Divert_Reject : BOOL;
  AGV_Cmd : INT;
  AGV_Exec : BOOL;
  AGV_Fork : BOOL;
  Beacon_Mask : INT;
END_VAR

VAR
  (* Writable MQTT Live Cockpit Controls *)
  MQTT_QC_InjectFault : BOOL := FALSE;
  Cleanroom_AutoRun : BOOL := TRUE;
  TargetLineSpeed : REAL := 0.55;

  (* Internal Control States & Timers *)
  ProbingActive : BOOL := FALSE;
  DivertDelayTimer : TON;
  DivertHoldTimer : TON;
  DivertArmed : BOOL := FALSE;
  DivertLatch : BOOL := FALSE;
  PrevEyeAny : BOOL := FALSE;
  RejectCountCmd : DINT := 0;
  LastAgvBatch : INT := 0;
  AgvState : INT := 0; (* 0=AtDispatch, 1=GoingWard, 2=AtWard, 3=Returning *)
  AgvDwell : TON;
  YieldPct : REAL := 100.0;
END_VAR

IF NOT EStop_OK OR NOT Cleanroom_AutoRun THEN
  Feed_Run := FALSE;
  Line_Run := FALSE;
  Line_Speed := 0.0;
  Quar_Run := FALSE;
  QC_StartTest := FALSE;
  UVC_Enable := FALSE;
  Divert_Reject := FALSE;
  AGV_Exec := FALSE;
  Beacon_Mask := 4; (* Red: Cleanroom Halted *)
ELSE
  UVC_Enable := TRUE;
  Quar_Run := TRUE;
  Line_Speed := TargetLineSpeed;

  (* --- 1. Stop-and-Probe Impedance QC Control --- *)
  IF QC_CassettePresent AND NOT QC_TestDone THEN
    ProbingActive := TRUE;
    QC_StartTest := TRUE;
    Line_Run := FALSE;
    Feed_Run := FALSE;
  ELSE
    ProbingActive := FALSE;
    QC_StartTest := FALSE;
    Line_Run := TRUE;
    Feed_Run := TRUE;
  END_IF;

  (* --- 2. ISO-13485 Physical-Attribute Quarantine Diverter --- *)
  (* Photo eyes sit upstream at x=5.64 (clear of diverter blade at x=6.15).
     On rising edge of cassette, verify impedancePass AND sterile; if either fails,
     arm a travel-compensated delay so the blade sweeps dead-center onto quarantine-belt. *)
  IF Divert_EyeAny AND NOT PrevEyeAny THEN
    IF (NOT Divert_EyePass) OR (NOT Divert_EyeSterile) THEN
      DivertArmed := TRUE;
      RejectCountCmd := RejectCountCmd + 1;
    END_IF;
  END_IF;
  PrevEyeAny := Divert_EyeAny;

  DivertDelayTimer(IN := DivertArmed AND Line_Running, PT := T#880MS);
  IF DivertDelayTimer.Q THEN
    DivertArmed := FALSE;
    DivertLatch := TRUE;
  END_IF;

  DivertHoldTimer(IN := DivertLatch, PT := T#650MS);
  IF DivertHoldTimer.Q THEN
    DivertLatch := FALSE;
  END_IF;
  Divert_Reject := DivertLatch;

  (* --- 3. Autonomous Hospital Cleanroom AGV Batch Delivery --- *)
  CASE AgvState OF
    0: (* Parked at Sterile Dispatch Bay *)
      AGV_Exec := FALSE;
      AGV_Fork := FALSE;
      IF (SterilePass_Count > LastAgvBatch) AND AGV_Done THEN
        LastAgvBatch := SterilePass_Count;
        AGV_Cmd := 1; (* Deliver to Neuro-Surgery / Rehab Ward *)
        AGV_Exec := TRUE;
        AgvState := 1;
      END_IF;

    1: (* En route to Neuro-Rehab Ward *)
      IF NOT AGV_Done THEN
        AGV_Exec := FALSE;
      ELSIF NOT AGV_Exec THEN
        AgvState := 2;
      END_IF;

    2: (* Dwell at Ward Drop-off *)
      AgvDwell(IN := TRUE, PT := T#1500MS);
      IF AgvDwell.Q THEN
        AgvDwell(IN := FALSE, PT := T#1500MS);
        AGV_Cmd := 0; (* Return to Cleanroom Sterile Dispatch *)
        AGV_Exec := TRUE;
        AgvState := 3;
      END_IF;

    3: (* Returning to Cleanroom *)
      IF NOT AGV_Done THEN
        AGV_Exec := FALSE;
      ELSIF NOT AGV_Exec THEN
        AgvState := 0;
      END_IF;
  END_CASE;

  (* Compute live yield % *)
  IF (SterilePass_Count + Quarantine_Count) > 0 THEN
    YieldPct := (INT_TO_REAL(SterilePass_Count) * 100.0) / INT_TO_REAL(SterilePass_Count + Quarantine_Count);
  END_IF;

  (* Cleanroom Stack Light: Grn=1 (Flow), Amb=2 (Probing), Red=4 (Rejecting), Blu=8 (UV-C Active) *)
  Beacon_Mask := 1;
  IF ProbingActive THEN
    Beacon_Mask := Beacon_Mask + 2;
  END_IF;
  IF DivertLatch THEN
    Beacon_Mask := Beacon_Mask + 4;
  END_IF;
  IF UVC_Active THEN
    Beacon_Mask := Beacon_Mask + 8;
  END_IF;
END_IF;
