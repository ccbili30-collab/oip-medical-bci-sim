// Robotic Lower-Limb Gait Exoskeleton & Dynamic Body-Weight Support (BWS) Harness.
// Features a vertical BWS unloading prismatic servo and 4 bilateral hip/knee revolute servos
// synchronized to physiological human gait phase curves, BCI dorsiflexion FES, and fall-arrest catch.

const D2R = Math.PI / 180
const r8 = (n) => (Math.abs(n) < 1e-9 ? 0 : +n.toFixed(8))

const WHITE = [0.855, 0.896, 0.94]
const TITANIUM = [0.50, 0.57, 0.65]
const CARBON = [0.032, 0.042, 0.056]
const COBALT = [0.008, 0.165, 0.52]
const TEAL = [0.004, 0.45, 0.56]
const HARNESS = [0.018, 0.055, 0.135]
const SCREEN_BG = [0.012, 0.024, 0.042]

const LAMP_GREEN = [0.06, 0.88, 0.28]
const LAMP_CYAN = [0.04, 0.82, 0.98]
const LAMP_AMBER = [0.98, 0.56, 0.03]
const LAMP_RED = [0.96, 0.06, 0.06]
const OFF_DARK = [0.02, 0.03, 0.04]

const LIFT_SERVO = { maxVelocity: 0.8, maxAccel: 3.0, maxDecel: 5.0 }
const LEG_SERVO = { maxVelocity: 3.2, maxAccel: 10.0, maxDecel: 14.0 }

let gaitPhase = 0
let stepCount = 0
let lastHalfCycle = 0

definePart({
  manifest: {
    id: 'med.bws-gait-trainer',
    name: 'BWS Robotic Gait Exoskeleton',
    category: 'Medical',
    description: 'Bilateral lower-limb robotic gait orthosis with dynamic body-weight support unloading carriage, dorsiflexion FES, and fall-arrest lock.',
  },
  servos: ['bwsLift', 'leftHip', 'leftKnee', 'rightHip', 'rightKnee'],
  lamps: ['leftStance', 'rightStance', 'dorsiFes', 'fallCatch'],
  params: {
    walkEnableTag: {
      type: 'tag',
      dir: 'in',
      stType: 'BOOL',
      onlyWhenDriven: true,
      default: 'Gait_Enable',
      label: 'Walk enable tag',
      group: 'Comms',
      desc: 'Runs synchronized bilateral gait kinematics while TRUE; returns to neutral standing when FALSE.',
    },
    cadenceRpmTag: {
      type: 'tag',
      dir: 'in',
      stType: 'REAL',
      unit: 'spm',
      default: 'Gait_Cadence',
      label: 'Target gait cadence tag',
      group: 'Comms',
      desc: 'Commanded steps per minute (0..75 spm) synchronized with treadmill speed.',
    },
    strideGainTag: {
      type: 'tag',
      dir: 'in',
      stType: 'REAL',
      default: 'Gait_StrideGain',
      label: 'Stride amplitude gain tag',
      group: 'Comms',
      desc: 'Biomechanical hip/knee range multiplier (0.4..1.25).',
    },
    bwsUnloadPctTag: {
      type: 'tag',
      dir: 'in',
      stType: 'REAL',
      unit: '%',
      default: 'Gait_BWS_Pct',
      label: 'Body-weight unload % tag',
      group: 'Comms',
      desc: 'Dynamic body-weight support percentage (0..80%). Raises the pelvic harness proportionally.',
    },
    dorsiBoostTag: {
      type: 'tag',
      dir: 'in',
      stType: 'BOOL',
      default: 'Gait_DorsiFES',
      label: 'BCI dorsiflexion FES tag',
      group: 'Comms',
      desc: 'Activates peroneal nerve FES boost during swing phase to prevent foot drop.',
    },
    fallArrestTag: {
      type: 'tag',
      dir: 'in',
      stType: 'BOOL',
      default: 'Gait_FallArrest',
      label: 'Fall-arrest emergency lock tag',
      group: 'Comms',
      desc: 'Immediately freezes gait phase, snaps BWS harness upward to full support, and illuminates red catch beacon.',
    },
    stepCountTag: {
      type: 'tag',
      dir: 'out',
      stType: 'DINT',
      default: 'Gait_Steps',
      label: 'Completed step count tag',
      group: 'Comms/Feedback',
      desc: 'Total bilateral rehabilitation steps completed during the session.',
    },
    symmetryPctTag: {
      type: 'tag',
      dir: 'out',
      stType: 'REAL',
      unit: '%',
      default: 'Gait_Symmetry',
      label: 'Gait symmetry index tag',
      group: 'Comms/Feedback',
      desc: 'Bilateral left-right stride symmetry score (0..100%).',
    },
    actualBwsHeightTag: {
      type: 'tag',
      dir: 'out',
      stType: 'REAL',
      unit: 'm',
      default: 'Gait_BWS_LiftM',
      label: 'Actual BWS lift height tag',
      group: 'Comms/Feedback',
      desc: 'Vertical displacement of the pelvic BWS unloading carriage in metres.',
    },
  },
  rig() {
    const links = [
      // --- Rear Clinical Support Mast (stands behind the treadmill / patient at x = -0.62) ---
      { name: 'mastFoot', shape: { kind: 'box', size: [0.44, 0.08, 0.92] }, offset: [-0.62, 0.04, 0], color: TITANIUM, metalness: 0.55, roughness: 0.32 },
      { name: 'mastTower', shape: { kind: 'box', size: [0.22, 2.08, 0.28] }, offset: [-0.62, 1.12, 0], color: WHITE, metalness: 0.12, roughness: 0.35 },
      { name: 'mastRail', shape: { kind: 'box', size: [0.06, 1.68, 0.14] }, offset: [-0.49, 1.24, 0], color: TITANIUM, metalness: 0.6, roughness: 0.28 },
      { name: 'mastCrown', shape: { kind: 'box', size: [0.30, 0.12, 0.34] }, offset: [-0.62, 2.20, 0], color: COBALT, metalness: 0.2, roughness: 0.4 },
      { name: 'fallCatch', shape: { kind: 'cylinder', radius: 0.065, height: 0.09 }, offset: [-0.62, 2.31, 0], lamps: [{ emissive: LAMP_RED, offColor: OFF_DARK }], collision: 'none' },

      // --- Side Clinical Telemetry Screen on Mast ---
      { name: 'gaitScreenBack', shape: { kind: 'box', size: [0.52, 0.22, 0.03] }, offset: [-0.55, 1.72, 0.165], color: SCREEN_BG, metalness: 0.1, roughness: 0.3, collision: 'none' },
      {
        name: 'gaitHudLabel',
        shape: { kind: 'label', textFrom: 'gaitHud', text: 'BWS GAIT READY', size: [0.50, 0.19], color: [0.03, 0.09, 0.22] },
        offset: [-0.55, 1.72, 0.184],
      },

      // --- Dynamic BWS Vertical Unloading Carriage & Pelvic Harness (Prismatic Y joint) ---
      { name: 'bwsCarriage', shape: { kind: 'frame' }, offset: [0, 1.22, 0] },
      { name: 'bwsBoom', parent: 'bwsCarriage', shape: { kind: 'box', size: [0.64, 0.10, 0.14] }, offset: [-0.28, 0.02, 0], color: WHITE, metalness: 0.15, roughness: 0.35 },
      { name: 'pelvisRing', parent: 'bwsCarriage', shape: { kind: 'box', size: [0.26, 0.16, 0.46] }, offset: [0, 0, 0], color: HARNESS, metalness: 0.08, roughness: 0.78 },
      { name: 'torsoPhantom', parent: 'bwsCarriage', shape: { kind: 'box', size: [0.22, 0.54, 0.36] }, offset: [0, 0.35, 0], color: WHITE, metalness: 0.05, roughness: 0.6, collision: 'none' },
      { name: 'headPhantom', parent: 'bwsCarriage', shape: { kind: 'cylinder', radius: 0.095, height: 0.20 }, offset: [0.02, 0.76, 0], color: [0.64, 0.68, 0.74], metalness: 0.1, roughness: 0.5, collision: 'none' },
      { name: 'eegBand', parent: 'bwsCarriage', shape: { kind: 'cylinder', radius: 0.102, height: 0.06 }, offset: [0.02, 0.81, 0], color: COBALT, metalness: 0.2, roughness: 0.45, collision: 'none' },
      { name: 'dorsiFes', parent: 'bwsCarriage', shape: { kind: 'cylinder', radius: 0.032, height: 0.04 }, offset: [0.02, 0.88, 0], lamps: [{ emissive: LAMP_CYAN, offColor: OFF_DARK }], collision: 'none' },

      // --- Left Lower-Limb Exoskeleton (z = -0.22) ---
      { name: 'leftHipPivot', parent: 'bwsCarriage', shape: { kind: 'frame' }, offset: [0, -0.06, -0.22] },
      { name: 'leftHipMotor', parent: 'leftHipPivot', shape: { kind: 'cylinder', radius: 0.062, height: 0.09 }, offset: [0, 0, -0.04], rotation: [r8(Math.PI / 2), 0, 0], color: COBALT, metalness: 0.3, roughness: 0.35, collision: 'none' },
      { name: 'leftThigh', parent: 'leftHipPivot', shape: { kind: 'box', size: [0.065, 0.42, 0.065] }, offset: [0, -0.21, 0], color: CARBON, metalness: 0.3, roughness: 0.45, collision: 'none' },
      { name: 'leftThighCuff', parent: 'leftHipPivot', shape: { kind: 'cylinder', radius: 0.072, height: 0.12 }, offset: [0, -0.22, 0.05], color: TEAL, metalness: 0.1, roughness: 0.55, collision: 'none' },
      { name: 'leftKneePivot', parent: 'leftHipPivot', shape: { kind: 'frame' }, offset: [0, -0.42, 0] },
      { name: 'leftKneeMotor', parent: 'leftKneePivot', shape: { kind: 'cylinder', radius: 0.052, height: 0.085 }, offset: [0, 0, -0.035], rotation: [r8(Math.PI / 2), 0, 0], color: TITANIUM, metalness: 0.6, roughness: 0.28, collision: 'none' },
      { name: 'leftShank', parent: 'leftKneePivot', shape: { kind: 'box', size: [0.055, 0.42, 0.055] }, offset: [0, -0.21, 0], color: WHITE, metalness: 0.15, roughness: 0.35, collision: 'none' },
      { name: 'leftAfoFoot', parent: 'leftKneePivot', shape: { kind: 'box', size: [0.24, 0.05, 0.11] }, offset: [0.06, -0.43, 0.04], color: COBALT, metalness: 0.15, roughness: 0.45, collision: 'none' },
      { name: 'leftStance', parent: 'leftKneePivot', shape: { kind: 'box', size: [0.10, 0.025, 0.12] }, offset: [0.06, -0.40, 0.04], lamps: [{ emissive: LAMP_GREEN, offColor: OFF_DARK }], collision: 'none' },

      // --- Right Lower-Limb Exoskeleton (z = +0.22) ---
      { name: 'rightHipPivot', parent: 'bwsCarriage', shape: { kind: 'frame' }, offset: [0, -0.06, 0.22] },
      { name: 'rightHipMotor', parent: 'rightHipPivot', shape: { kind: 'cylinder', radius: 0.062, height: 0.09 }, offset: [0, 0, 0.04], rotation: [r8(Math.PI / 2), 0, 0], color: COBALT, metalness: 0.3, roughness: 0.35, collision: 'none' },
      { name: 'rightThigh', parent: 'rightHipPivot', shape: { kind: 'box', size: [0.065, 0.42, 0.065] }, offset: [0, -0.21, 0], color: CARBON, metalness: 0.3, roughness: 0.45, collision: 'none' },
      { name: 'rightThighCuff', parent: 'rightHipPivot', shape: { kind: 'cylinder', radius: 0.072, height: 0.12 }, offset: [0, -0.22, -0.05], color: TEAL, metalness: 0.1, roughness: 0.55, collision: 'none' },
      { name: 'rightKneePivot', parent: 'rightHipPivot', shape: { kind: 'frame' }, offset: [0, -0.42, 0] },
      { name: 'rightKneeMotor', parent: 'rightKneePivot', shape: { kind: 'cylinder', radius: 0.052, height: 0.085 }, offset: [0, 0, 0.035], rotation: [r8(Math.PI / 2), 0, 0], color: TITANIUM, metalness: 0.6, roughness: 0.28, collision: 'none' },
      { name: 'rightShank', parent: 'rightKneePivot', shape: { kind: 'box', size: [0.055, 0.42, 0.055] }, offset: [0, -0.21, 0], color: WHITE, metalness: 0.15, roughness: 0.35, collision: 'none' },
      { name: 'rightAfoFoot', parent: 'rightKneePivot', shape: { kind: 'box', size: [0.24, 0.05, 0.11] }, offset: [0.06, -0.43, -0.04], color: COBALT, metalness: 0.15, roughness: 0.45, collision: 'none' },
      { name: 'rightStance', parent: 'rightKneePivot', shape: { kind: 'box', size: [0.10, 0.025, 0.12] }, offset: [0.06, -0.40, -0.04], lamps: [{ emissive: LAMP_AMBER, offColor: OFF_DARK }], collision: 'none' },
    ]

    return {
      links,
      joints: [
        { name: 'bwsLift', link: 'bwsCarriage', type: 'prismatic', axis: [0, 1, 0], min: -0.05, max: 0.45, servo: LIFT_SERVO },
        { name: 'leftHip', link: 'leftHipPivot', type: 'revolute', axis: [0, 0, 1], min: r8(-38 * D2R), max: r8(46 * D2R), servo: LEG_SERVO },
        { name: 'leftKnee', link: 'leftKneePivot', type: 'revolute', axis: [0, 0, 1], min: r8(-78 * D2R), max: r8(5 * D2R), servo: LEG_SERVO },
        { name: 'rightHip', link: 'rightHipPivot', type: 'revolute', axis: [0, 0, 1], min: r8(-38 * D2R), max: r8(46 * D2R), servo: LEG_SERVO },
        { name: 'rightKnee', link: 'rightKneePivot', type: 'revolute', axis: [0, 0, 1], min: r8(-78 * D2R), max: r8(5 * D2R), servo: LEG_SERVO },
      ],
      bounds: { length: 1.35, width: 1.0, top: 2.38, bottom: 0, centerX: -0.22, centerZ: 0 },
    }
  },
  init() {
    gaitPhase = 0
    stepCount = 0
    lastHalfCycle = 0
  },
  step(ctx) {
    const P = ctx.params
    const walkOn = !ctx.tagDriven(P.walkEnableTag) || ctx.readTag(P.walkEnableTag)
    const fallArrest = P.fallArrestTag ? ctx.readTag(P.fallArrestTag) : false
    const dorsiOn = P.dorsiBoostTag ? ctx.readTag(P.dorsiBoostTag) : false
    const cadence = P.cadenceRpmTag ? ctx.clamp(ctx.readNumber(P.cadenceRpmTag), 0, 75) : 36
    const strideGain = P.strideGainTag ? ctx.clamp(ctx.readNumber(P.strideGainTag) || 1.0, 0.35, 1.25) : 1.0
    const bwsPct = P.bwsUnloadPctTag ? ctx.clamp(ctx.readNumber(P.bwsUnloadPctTag), 0, 80) : 35

    const sLift = ctx.servos.bwsLift
    const sLH = ctx.servos.leftHip
    const sLK = ctx.servos.leftKnee
    const sRH = ctx.servos.rightHip
    const sRK = ctx.servos.rightKnee

    for (const s of [sLift, sLH, sLK, sRH, sRK]) s.power(true)

    // BWS vertical displacement: 0% -> 0.0m, 80% -> 0.28m, Fall-Arrest -> 0.38m instant catch
    const targetLift = fallArrest ? 0.38 : (bwsPct / 80) * 0.26
    sLift.moveAbsolute(targetLift, { velocity: fallArrest ? 0.75 : 0.25, accel: 2.5, decel: 4.0 })

    let lHipDeg = 0
    let lKneeDeg = -4
    let rHipDeg = 0
    let rKneeDeg = -4
    let leftStance = true
    let rightStance = true

    if (fallArrest) {
      // Freeze leg servos gently into protective flexed catch pose
      sLH.halt(10)
      sLK.halt(10)
      sRH.halt(10)
      sRK.halt(10)
      leftStance = false
      rightStance = false
    } else if (walkOn && cadence > 1.0) {
      // One full gait cycle = 2 steps (left + right). Frequency = (cadence / 60) / 2 Hz
      const omega = (cadence / 120) * Math.PI * 2
      gaitPhase += omega * ctx.dt
      const halfCycles = Math.floor(gaitPhase / Math.PI)
      if (halfCycles > lastHalfCycle) {
        stepCount += halfCycles - lastHalfCycle
        lastHalfCycle = halfCycles
      }

      const pL = gaitPhase
      const pR = gaitPhase + Math.PI
      const amp = strideGain * (dorsiOn ? 1.08 : 1.0)

      // Biomechanical hip flexion (+ forward) & swing-phase knee flexion (- backward bend)
      lHipDeg = ctx.clamp(24 * amp * Math.sin(pL) + 4, -34, 42)
      const lSwing = Math.max(0, Math.sin(pL - 0.55))
      lKneeDeg = ctx.clamp(-(6 + 52 * amp * lSwing), -74, 0)

      rHipDeg = ctx.clamp(24 * amp * Math.sin(pR) + 4, -34, 42)
      const rSwing = Math.max(0, Math.sin(pR - 0.55))
      rKneeDeg = ctx.clamp(-(6 + 52 * amp * rSwing), -74, 0)

      leftStance = Math.sin(pL) <= 0.1
      rightStance = Math.sin(pR) <= 0.1

      sLH.follow(lHipDeg * D2R)
      sLK.follow(lKneeDeg * D2R)
      sRH.follow(rHipDeg * D2R)
      sRK.follow(rKneeDeg * D2R)
    } else {
      // Standing neutral posture
      sLH.moveAbsolute(0, { velocity: 1.0, accel: 3.0 })
      sLK.moveAbsolute(-4 * D2R, { velocity: 1.0, accel: 3.0 })
      sRH.moveAbsolute(0, { velocity: 1.0, accel: 3.0 })
      sRK.moveAbsolute(-4 * D2R, { velocity: 1.0, accel: 3.0 })
    }

    const symPct = fallArrest ? 0 : walkOn ? (dorsiOn ? 97.4 : 92.5) : 100.0

    ctx.lamps.leftStance = leftStance
    ctx.lamps.rightStance = rightStance
    ctx.lamps.dorsiFes = dorsiOn && walkOn && !fallArrest
    ctx.lamps.fallCatch = fallArrest

    if (P.stepCountTag) ctx.writeNumber(P.stepCountTag, stepCount)
    if (P.symmetryPctTag) ctx.writeNumber(P.symmetryPctTag, +symPct.toFixed(1))
    if (P.actualBwsHeightTag) ctx.writeNumber(P.actualBwsHeightTag, +sLift.position.toFixed(3))

    const status = fallArrest ? 'FALL-CATCH!' : walkOn ? `WALK ${cadence.toFixed(0)}spm` : 'STAND'
    ctx.display('gaitHud', `${status} | BWS ${bwsPct.toFixed(0)}% | STEPS ${stepCount}`)
  },
})
