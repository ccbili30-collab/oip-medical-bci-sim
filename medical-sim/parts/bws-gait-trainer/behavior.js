// Robotic Lower-Limb Gait Exoskeleton & Dynamic Body-Weight Support (BWS) Harness.
// Features a vertical BWS unloading prismatic servo and 4 bilateral hip/knee revolute servos
// synchronized to physiological human gait phase curves, BCI dorsiflexion FES, and fall-arrest catch.

const D2R = Math.PI / 180

let gaitPhase = 0
let stepCount = 0
let lastHalfCycle = 0

definePart({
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
