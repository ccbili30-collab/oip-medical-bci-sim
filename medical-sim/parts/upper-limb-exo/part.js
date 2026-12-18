// 4-DOF Clinical Upper-Limb Neuro-Rehabilitation Exoskeleton & FES Orthosis.
// Articulated shoulder yaw/pitch, elbow flexion, and forearm supination servos driven by
// IEC 61131-3 assist-as-needed (AAN) closed-loop control with spasticity unload safety.

const D2R = Math.PI / 180
const R2D = 180 / Math.PI
const r8 = (n) => (Math.abs(n) < 1e-9 ? 0 : +n.toFixed(8))

const WHITE = [0.855, 0.896, 0.94]
const TITANIUM = [0.52, 0.59, 0.67]
const CARBON = [0.032, 0.042, 0.056]
const COBALT = [0.008, 0.165, 0.52]
const TEAL = [0.004, 0.45, 0.56]
const SCREEN_BG = [0.012, 0.024, 0.042]

const LAMP_GREEN = [0.06, 0.88, 0.28]
const LAMP_CYAN = [0.04, 0.82, 0.98]
const LAMP_AMBER = [0.98, 0.56, 0.03]
const LAMP_RED = [0.96, 0.06, 0.06]
const OFF_DARK = [0.02, 0.03, 0.04]

const JOINT_SERVO = { maxVelocity: 2.2, maxAccel: 6.0, maxDecel: 10.0 }
const MODE_LABELS = ['IDLE', 'PASSIVE', 'AAN-BCI', 'SPASM-SAFE']

let peakRomDeg = 0

definePart({
  manifest: {
    id: 'med.upper-limb-exo',
    name: 'Upper-Limb Rehab Exoskeleton',
    category: 'Medical',
    description: '4-DOF clinical upper-limb neuro-rehabilitation exoskeleton with shoulder/elbow/wrist servos, FES stimulation cuff, and live ROM monitor.',
  },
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
  rig() {
    const links = [
      // --- Heavy Clinical Mobile Base & Telescopic Support Column ---
      { name: 'plinthBase', shape: { kind: 'box', size: [0.58, 0.08, 0.58] }, offset: [0, 0.04, 0], color: TITANIUM, metalness: 0.55, roughness: 0.32 },
      { name: 'plinthHood', shape: { kind: 'box', size: [0.46, 0.22, 0.46] }, offset: [0, 0.19, 0], color: WHITE, metalness: 0.1, roughness: 0.35 },
      { name: 'columnMain', shape: { kind: 'cylinder', radius: 0.068, height: 1.18 }, offset: [0, 0.86, 0], color: WHITE, metalness: 0.15, roughness: 0.32 },
      { name: 'columnAccent', shape: { kind: 'cylinder', radius: 0.072, height: 0.12 }, offset: [0, 1.38, 0], color: COBALT, metalness: 0.2, roughness: 0.4 },

      // --- Column Status Bar Lamps & Clinical Readout ---
      { name: 'assistActive', shape: { kind: 'box', size: [0.03, 0.06, 0.08] }, offset: [0.08, 1.36, -0.06], lamps: [{ emissive: LAMP_GREEN, offColor: OFF_DARK }], collision: 'none' },
      { name: 'aanBoost', shape: { kind: 'box', size: [0.03, 0.06, 0.08] }, offset: [0.08, 1.36, 0.06], lamps: [{ emissive: LAMP_AMBER, offColor: OFF_DARK }], collision: 'none' },
      { name: 'spasmFault', shape: { kind: 'cylinder', radius: 0.042, height: 0.07 }, offset: [0, 1.50, 0], lamps: [{ emissive: LAMP_RED, offColor: OFF_DARK }], collision: 'none' },
      { name: 'exoScreenBack', shape: { kind: 'box', size: [0.03, 0.20, 0.44] }, offset: [0.08, 1.16, 0], color: SCREEN_BG, metalness: 0.1, roughness: 0.3, collision: 'none' },
      {
        name: 'exoHudLabel',
        shape: { kind: 'label', textFrom: 'exoHud', text: 'EXO 4-DOF READY', size: [0.42, 0.17], color: [0.03, 0.09, 0.22] },
        offset: [0.098, 1.16, 0],
        rotation: [0, r8(Math.PI / 2), 0],
      },

      // --- Articulated 4-DOF Exoskeleton Arm Chain ---
      // 1. Shoulder Yaw Frame
      { name: 'shdYawPivot', shape: { kind: 'frame' }, offset: [0.08, 1.28, 0] },
      { name: 'shdYawHousing', parent: 'shdYawPivot', shape: { kind: 'cylinder', radius: 0.075, height: 0.11 }, offset: [0, 0, 0], color: TITANIUM, metalness: 0.6, roughness: 0.28 },
      { name: 'shdBoom', parent: 'shdYawPivot', shape: { kind: 'box', size: [0.24, 0.07, 0.07] }, offset: [0.14, 0, 0], color: WHITE, metalness: 0.15, roughness: 0.35 },

      // 2. Shoulder Pitch Frame
      { name: 'shdPitchPivot', parent: 'shdYawPivot', shape: { kind: 'frame' }, offset: [0.26, 0, 0] },
      { name: 'shdPitchDrum', parent: 'shdPitchPivot', shape: { kind: 'cylinder', radius: 0.062, height: 0.11 }, offset: [0, 0, 0], rotation: [r8(Math.PI / 2), 0, 0], color: COBALT, metalness: 0.25, roughness: 0.38 },
      { name: 'upperArmStrut', parent: 'shdPitchPivot', shape: { kind: 'box', size: [0.055, 0.36, 0.055] }, offset: [0, -0.18, 0], color: CARBON, metalness: 0.3, roughness: 0.45 },
      { name: 'upperArmCuff', parent: 'shdPitchPivot', shape: { kind: 'cylinder', radius: 0.068, height: 0.11 }, offset: [0, -0.20, 0.03], color: TEAL, metalness: 0.1, roughness: 0.55, collision: 'none' },

      // 3. Elbow Flexion Frame
      { name: 'elbowPivot', parent: 'shdPitchPivot', shape: { kind: 'frame' }, offset: [0, -0.36, 0] },
      { name: 'elbowDrum', parent: 'elbowPivot', shape: { kind: 'cylinder', radius: 0.054, height: 0.10 }, offset: [0, 0, 0], rotation: [r8(Math.PI / 2), 0, 0], color: TITANIUM, metalness: 0.6, roughness: 0.28 },
      { name: 'forearmStrut', parent: 'elbowPivot', shape: { kind: 'box', size: [0.34, 0.048, 0.05] }, offset: [0.17, 0, 0], color: WHITE, metalness: 0.15, roughness: 0.32 },
      { name: 'forearmCuff', parent: 'elbowPivot', shape: { kind: 'box', size: [0.16, 0.065, 0.11] }, offset: [0.16, 0.025, 0.02], color: COBALT, metalness: 0.1, roughness: 0.5, collision: 'none' },
      // Glowing FES Neuromuscular Stimulation Electrode Ring
      { name: 'fesRing', parent: 'elbowPivot', shape: { kind: 'cylinder', radius: 0.058, height: 0.045 }, offset: [0.24, 0.02, 0.02], rotation: [0, 0, r8(Math.PI / 2)], lamps: [{ emissive: LAMP_CYAN, offColor: OFF_DARK, opacity: 0.9 }], collision: 'none' },

      // 4. Wrist Supination & Hand Orthosis Cradle
      { name: 'wristPivot', parent: 'elbowPivot', shape: { kind: 'frame' }, offset: [0.34, 0, 0] },
      { name: 'wristRing', parent: 'wristPivot', shape: { kind: 'cylinder', radius: 0.042, height: 0.06 }, offset: [0.02, 0, 0], rotation: [0, 0, r8(Math.PI / 2)], color: TITANIUM, metalness: 0.6, roughness: 0.3 },
      { name: 'handCradle', parent: 'wristPivot', shape: { kind: 'box', size: [0.13, 0.03, 0.11] }, offset: [0.10, -0.01, 0], color: TEAL, metalness: 0.1, roughness: 0.45 },
      { name: 'fingerStrap', parent: 'wristPivot', shape: { kind: 'box', size: [0.06, 0.04, 0.12] }, offset: [0.13, 0.02, 0], color: WHITE, metalness: 0.1, roughness: 0.45, collision: 'none' },
    ]

    return {
      links,
      joints: [
        { name: 'shoulderYaw', link: 'shdYawPivot', type: 'revolute', axis: [0, 1, 0], min: r8(-60 * D2R), max: r8(60 * D2R), servo: JOINT_SERVO },
        { name: 'shoulderPitch', link: 'shdPitchPivot', type: 'revolute', axis: [0, 0, 1], min: r8(-40 * D2R), max: r8(80 * D2R), servo: JOINT_SERVO },
        { name: 'elbowFlex', link: 'elbowPivot', type: 'revolute', axis: [0, 0, 1], min: r8(-10 * D2R), max: r8(120 * D2R), servo: JOINT_SERVO },
        { name: 'wristSup', link: 'wristPivot', type: 'revolute', axis: [1, 0, 0], min: r8(-60 * D2R), max: r8(60 * D2R), servo: JOINT_SERVO },
      ],
      bounds: { length: 1.25, width: 0.9, top: 1.6, bottom: 0, centerX: 0.25, centerZ: 0 },
    }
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
