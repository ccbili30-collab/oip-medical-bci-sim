// 4-DOF Clinical Upper-Limb Neuro-Rehabilitation Exoskeleton & FES Orthosis.
// Articulated shoulder yaw/pitch, elbow flexion, and forearm supination servos driven by
// IEC 61131-3 assist-as-needed (AAN) closed-loop control with spasticity unload safety.

const D2R = Math.PI / 180
const R2D = 180 / Math.PI

const MODE_LABELS = ['IDLE', 'PASSIVE', 'AAN-BCI', 'SPASM-SAFE']

let peakRomDeg = 0

definePart({
  servos: ['shoulderYaw', 'shoulderPitch', 'elbowFlex', 'wristSup'],
  lamps: ['fesRing', 'assistActive', 'aanBoost', 'spasmFault'],
  params: {
    baseVelocityDeg: {
      type: 'number',
      default: 42,
      min: 10,
      max: 110,
      step: 2,
      unit: '°/s',
      label: 'Nominal joint speed',
      group: 'Motion',
      desc: 'Base angular velocity before Assist-As-Needed gain scaling.',
    },
    enableTag: {
      type: 'tag',
      dir: 'in',
      stType: 'BOOL',
      onlyWhenDriven: true,
      default: 'Exo_Enable',
      label: 'Drive enable tag',
      group: 'Comms',
      desc: 'Enables all 4 exoskeleton servos. Dropping immediately halts motion.',
    },
    targetShoulderYawTag: {
      type: 'tag',
      dir: 'in',
      stType: 'REAL',
      unit: '°',
      default: 'Exo_TgtShdYaw',
      label: 'Target shoulder yaw tag',
      group: 'Comms',
      desc: 'Horizontal shoulder abduction/adduction target (-55..+55 deg).',
    },
    targetShoulderPitchTag: {
      type: 'tag',
      dir: 'in',
      stType: 'REAL',
      unit: '°',
      default: 'Exo_TgtShdPitch',
      label: 'Target shoulder flexion tag',
      group: 'Comms',
      desc: 'Shoulder elevation/flexion target (-35..+75 deg).',
    },
    targetElbowTag: {
      type: 'tag',
      dir: 'in',
      stType: 'REAL',
      unit: '°',
      default: 'Exo_TgtElbow',
      label: 'Target elbow flexion tag',
      group: 'Comms',
      desc: 'Elbow flexion target (0..+115 deg).',
    },
    targetWristTag: {
      type: 'tag',
      dir: 'in',
      stType: 'REAL',
      unit: '°',
      default: 'Exo_TgtWrist',
      label: 'Target wrist supination tag',
      group: 'Comms',
      desc: 'Forearm pronation/supination target (-55..+55 deg).',
    },
    speedScaleTag: {
      type: 'tag',
      dir: 'in',
      stType: 'REAL',
      default: 'Exo_AssistGain',
      label: 'Assist-as-needed speed gain',
      group: 'Comms',
      desc: 'Dynamic AAN speed multiplier (0.25..1.8) modulated by BCI confidence.',
    },
    fesActiveTag: {
      type: 'tag',
      dir: 'in',
      stType: 'BOOL',
      default: 'Exo_FES_Active',
      label: 'FES stimulation active tag',
      group: 'Comms',
      desc: 'Activates forearm functional electrical stimulation ring during grasp.',
    },
    spasmFaultTag: {
      type: 'tag',
      dir: 'in',
      stType: 'BOOL',
      default: 'Exo_SpasmFault',
      label: 'Spasticity fault latch tag',
      group: 'Comms',
      desc: 'Lights red clinical fault bar during spasticity safety unload.',
    },
    therapyModeTag: {
      type: 'tag',
      dir: 'in',
      stType: 'INT',
      default: 'Exo_Mode',
      label: 'Therapy mode code tag',
      group: 'Comms',
      values: [
        { value: 0, label: 'Idle' },
        { value: 1, label: 'Passive ROM' },
        { value: 2, label: 'BCI Assist-As-Needed' },
        { value: 3, label: 'Spasm Safety Unload' },
      ],
      desc: 'Current clinical mode displayed on the exoskeleton column monitor.',
    },
    actualShoulderPitchTag: {
      type: 'tag',
      dir: 'out',
      stType: 'REAL',
      unit: '°',
      default: 'Exo_ActShdPitch',
      label: 'Actual shoulder pitch tag',
      group: 'Comms/Feedback',
      desc: 'Live encoder feedback for shoulder flexion in degrees.',
    },
    actualElbowTag: {
      type: 'tag',
      dir: 'out',
      stType: 'REAL',
      unit: '°',
      default: 'Exo_ActElbow',
      label: 'Actual elbow flexion tag',
      group: 'Comms/Feedback',
      desc: 'Live encoder feedback for elbow flexion in degrees.',
    },
    inPositionTag: {
      type: 'tag',
      dir: 'out',
      stType: 'BOOL',
      default: 'Exo_InPosition',
      label: 'Target pose reached tag',
      group: 'Comms/Feedback',
      desc: 'True when shoulder and elbow servos are within 2.5 deg of target.',
    },
    peakRomTag: {
      type: 'tag',
      dir: 'out',
      stType: 'REAL',
      unit: '°',
      default: 'Exo_PeakROM',
      label: 'Session peak ROM tag',
      group: 'Comms/Feedback',
      desc: 'Maximum combined functional shoulder elevation + elbow reach recorded this session.',
    },
  },
  init() {
    peakRomDeg = 0
  },
  step(ctx) {
    const P = ctx.params
    const enabled = !ctx.tagDriven(P.enableTag) || ctx.readTag(P.enableTag)
    const sYaw = ctx.servos.shoulderYaw
    const sPitch = ctx.servos.shoulderPitch
    const sElbow = ctx.servos.elbowFlex
    const sWrist = ctx.servos.wristSup
    const all = [sYaw, sPitch, sElbow, sWrist]

    for (const s of all) s.power(enabled)

    const gain = P.speedScaleTag ? ctx.clamp(ctx.readNumber(P.speedScaleTag) || 1.0, 0.25, 1.8) : 1.0
    const velRad = ctx.clamp(P.baseVelocityDeg * gain * D2R, 0.12, 2.1)

    const tgtYawDeg = P.targetShoulderYawTag ? ctx.clamp(ctx.readNumber(P.targetShoulderYawTag), -55, 55) : 0
    const tgtPitchDeg = P.targetShoulderPitchTag ? ctx.clamp(ctx.readNumber(P.targetShoulderPitchTag), -35, 75) : 0
    const tgtElbowDeg = P.targetElbowTag ? ctx.clamp(ctx.readNumber(P.targetElbowTag), 0, 115) : 15
    const tgtWristDeg = P.targetWristTag ? ctx.clamp(ctx.readNumber(P.targetWristTag), -55, 55) : 0

    if (enabled) {
      sYaw.moveAbsolute(tgtYawDeg * D2R, { velocity: velRad, accel: 3.5, decel: 5.0 })
      sPitch.moveAbsolute(tgtPitchDeg * D2R, { velocity: velRad, accel: 3.5, decel: 5.0 })
      sElbow.moveAbsolute(tgtElbowDeg * D2R, { velocity: velRad * 1.15, accel: 4.0, decel: 5.5 })
      sWrist.moveAbsolute(tgtWristDeg * D2R, { velocity: velRad * 1.2, accel: 4.0, decel: 5.5 })
    } else {
      for (const s of all) s.halt()
    }

    const actPitchDeg = sPitch.position * R2D
    const actElbowDeg = sElbow.position * R2D
    const inPos =
      enabled &&
      Math.abs(actPitchDeg - tgtPitchDeg) <= 2.5 &&
      Math.abs(actElbowDeg - tgtElbowDeg) <= 2.5

    const combinedRom = Math.max(0, actPitchDeg) + Math.max(0, actElbowDeg)
    if (combinedRom > peakRomDeg) peakRomDeg = combinedRom

    const fesOn = P.fesActiveTag ? ctx.readTag(P.fesActiveTag) : false
    const spasm = P.spasmFaultTag ? ctx.readTag(P.spasmFaultTag) : false
    const modeCode = P.therapyModeTag ? Math.round(ctx.clamp(ctx.readNumber(P.therapyModeTag), 0, 3)) : 0

    ctx.lamps.fesRing = fesOn && !spasm
    ctx.lamps.assistActive = enabled && !spasm && modeCode > 0
    ctx.lamps.aanBoost = enabled && !spasm && gain >= 1.05
    ctx.lamps.spasmFault = spasm

    if (P.actualShoulderPitchTag) ctx.writeNumber(P.actualShoulderPitchTag, +actPitchDeg.toFixed(1))
    if (P.actualElbowTag) ctx.writeNumber(P.actualElbowTag, +actElbowDeg.toFixed(1))
    if (P.inPositionTag) ctx.writeTag(P.inPositionTag, inPos)
    if (P.peakRomTag) ctx.writeNumber(P.peakRomTag, +peakRomDeg.toFixed(1))

    const modeName = MODE_LABELS[modeCode] || 'IDLE'
    ctx.display(
      'exoHud',
      `${modeName} | SHD ${actPitchDeg.toFixed(0)}° ELB ${actElbowDeg.toFixed(0)}° | AAN ${(gain * 100).toFixed(0)}%`,
    )
  },
})
