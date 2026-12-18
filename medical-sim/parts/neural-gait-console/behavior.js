// Gait MI-BCI & Postural Balance Telemetry Tower.
// Generates deterministic walking motor-imagery intent, dorsiflexion FES triggers, and
// a mid-session postural sway perturbation event — or yields to live external MQTT cockpit inputs.

definePart({
  lamps: ['walkIntentLamp', 'dorsiCueLamp', 'swayWarnLamp', 'fallAlarmLamp'],
  params: {
    autoProtocol: {
      type: 'boolean',
      default: true,
      label: 'Autonomous gait therapy session',
      desc: 'Runs a deterministic 32 s BCI gait session including ramp-up, dorsiflexion FES, postural sway perturbation, and recovery.',
    },
    swayPerturbationAt: {
      type: 'number',
      default: 20,
      min: 0,
      max: 60,
      step: 1,
      unit: 's',
      label: 'Postural sway test onset',
      desc: 'Simulation time when a simulated lateral balance sway (> 68 mm) challenges the fall-arrest safety system (0 disables).',
    },
    walkIntentTag: {
      type: 'tag',
      dir: 'out',
      stType: 'BOOL',
      default: 'BCI_WalkIntent',
      label: 'BCI walk intent tag',
      group: 'Comms',
      desc: 'True when cortical lower-limb motor imagery exceeds walk threshold.',
    },
    targetSpeedTag: {
      type: 'tag',
      dir: 'out',
      stType: 'REAL',
      unit: 'm/s',
      default: 'BCI_TargetSpeed',
      label: 'BCI target gait speed tag',
      group: 'Comms',
      desc: 'Decoded patient pacing velocity (0.0..0.9 m/s) for synchronized treadmill & exoskeleton control.',
    },
    dorsiCueTag: {
      type: 'tag',
      dir: 'out',
      stType: 'BOOL',
      default: 'BCI_DorsiCue',
      label: 'BCI dorsiflexion trigger tag',
      group: 'Comms',
      desc: 'Cortical swing-phase ankle dorsiflexion intent cue.',
    },
    posturalSwayTag: {
      type: 'tag',
      dir: 'out',
      stType: 'REAL',
      unit: 'mm',
      default: 'Sensor_PosturalSwayMm',
      label: 'Pelvic postural sway tag',
      group: 'Comms',
      desc: 'Lateral pelvic center-of-mass sway (mm). Exceeding 65 mm triggers dynamic BWS fall arrest.',
    },
    extOverrideTag: {
      type: 'tag',
      dir: 'in',
      stType: 'BOOL',
      onlyWhenDriven: true,
      default: 'MQTT_Gait_Override',
      label: 'External MQTT override tag',
      group: 'Comms',
      desc: 'When TRUE, external cockpit tags drive the gait suite live.',
    },
    extWalkTag: {
      type: 'tag',
      dir: 'in',
      stType: 'BOOL',
      default: 'MQTT_Gait_Walk',
      label: 'External walk intent tag',
      group: 'Comms',
      desc: 'External BCI walk command injected over MQTT.',
    },
    extSpeedTag: {
      type: 'tag',
      dir: 'in',
      stType: 'REAL',
      unit: 'm/s',
      default: 'MQTT_Gait_Speed',
      label: 'External target speed tag',
      group: 'Comms',
      desc: 'External gait velocity setpoint injected over MQTT.',
    },
    extSwayTag: {
      type: 'tag',
      dir: 'in',
      stType: 'REAL',
      unit: 'mm',
      default: 'MQTT_Gait_SwayMm',
      label: 'External postural sway tag',
      group: 'Comms',
      desc: 'External postural sway perturbation (mm) injected over MQTT.',
    },
    extDorsiTag: {
      type: 'tag',
      dir: 'in',
      stType: 'BOOL',
      default: 'MQTT_Gait_Dorsi',
      label: 'External dorsiflexion FES tag',
      group: 'Comms',
      desc: 'External dorsiflexion FES trigger injected over MQTT.',
    },
    bwsFeedbackTag: {
      type: 'tag',
      dir: 'in',
      stType: 'REAL',
      unit: '%',
      default: 'Gait_BWS_Pct',
      label: 'BWS unload % readback',
      group: 'Comms',
      desc: 'Live BWS percentage shown on the clinical tower display.',
    },
  },
  step(ctx) {
    const P = ctx.params
    const ext = P.extOverrideTag && ctx.readTag(P.extOverrideTag)
    let walk = false
    let speed = 0
    let dorsi = false
    let sway = 12.0

    if (ext) {
      walk = ctx.readTag(P.extWalkTag)
      speed = ctx.clamp(ctx.readNumber(P.extSpeedTag), 0, 1.0)
      sway = ctx.clamp(ctx.readNumber(P.extSwayTag), 0, 140)
      dorsi = ctx.readTag(P.extDorsiTag)
    } else if (P.autoProtocol) {
      const t = ctx.simTime
      const swayAt = P.swayPerturbationAt
      const swayActive = swayAt > 0 && t >= swayAt && t < swayAt + 4.5

      if (t < 2.0) {
        walk = false
        speed = 0
        sway = 10 + Math.sin(t * 2) * 3
      } else if (swayActive) {
        // Postural instability perturbation -> tests automatic Fall-Arrest & BWS Catch!
        walk = true
        speed = 0.45
        dorsi = false
        sway = 82 + Math.sin(t * 7) * 8
      } else if (swayAt > 0 && t >= swayAt + 4.5 && t < swayAt + 7.5) {
        // Recovery stabilization pause
        walk = false
        speed = 0
        sway = 18 + Math.sin(t * 2) * 4
      } else {
        // Steady BCI walking therapy with rhythmic dorsiflexion FES cues
        walk = true
        speed = t < 8 ? 0.45 : 0.68
        dorsi = Math.sin(t * 3.1) > 0.15
        sway = 22 + Math.sin(t * 2.4) * 9
      }
    }

    const bws = P.bwsFeedbackTag ? ctx.readNumber(P.bwsFeedbackTag) : 35

    ctx.lamps.walkIntentLamp = walk
    ctx.lamps.dorsiCueLamp = dorsi
    ctx.lamps.swayWarnLamp = sway >= 45 && sway < 65
    ctx.lamps.fallAlarmLamp = sway >= 65

    if (P.walkIntentTag) ctx.writeTag(P.walkIntentTag, walk)
    if (P.targetSpeedTag) ctx.writeNumber(P.targetSpeedTag, +speed.toFixed(2))
    if (P.dorsiCueTag) ctx.writeTag(P.dorsiCueTag, dorsi)
    if (P.posturalSwayTag) ctx.writeNumber(P.posturalSwayTag, +sway.toFixed(1))

    const mode = ext ? 'MQTT' : 'AUTO'
    const state = sway >= 65 ? 'SWAY-LOCK' : walk ? 'WALK-MI' : 'STANDBY'
    ctx.display('consoleHud', `${mode} ${state} | V=${speed.toFixed(2)} | SWAY ${sway.toFixed(0)}mm | BWS ${bws.toFixed(0)}%`)
  },
})
