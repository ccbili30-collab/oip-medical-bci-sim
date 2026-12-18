// Neural Electrode Impedance & Hermetic Seal Inspection Portal.
// Straddles a sterile conveyor: detects incoming BCI implant cassettes, descends a motorized
// 64-channel micro-probe head, evaluates electrical impedance (with optional deterministic or
// MQTT-injected fault simulation), stamps 'impedancePass' on the physical cargo, and reports to PLC.

const r8 = (n) => (Math.abs(n) < 1e-9 ? 0 : +n.toFixed(8))

const WHITE = [0.87, 0.91, 0.95]
const TITANIUM = [0.50, 0.57, 0.65]
const COBALT = [0.008, 0.165, 0.52]
const GOLD = [0.88, 0.65, 0.14]
const SCREEN_BG = [0.012, 0.024, 0.042]

const LAMP_GREEN = [0.06, 0.88, 0.28]
const LAMP_CYAN = [0.04, 0.82, 0.98]
const LAMP_RED = [0.96, 0.06, 0.06]
const OFF_DARK = [0.02, 0.03, 0.04]

const PROBE_SERVO = { maxVelocity: 0.65, maxAccel: 3.0, maxDecel: 4.5 }

let testedCount = 0
let passCount = 0
let state = 0 // 0=idle, 1=descending, 2=measuring, 3=retracting, 4=done-wait-exit
let dwell = 0
let lastPass = true
let lastKOhm = 24.5

definePart({
  manifest: {
    id: 'med.impedance-tester',
    name: 'BCI Impedance QC Portal',
    category: 'Medical',
    description: 'Cleanroom arched 64-channel micro-electrode impedance inspection portal with motorized servo probe head and cargo QC marking.',
  },
  servos: ['probeZ'],
  lamps: ['probeActive', 'qcPass', 'qcFail'],
  params: {
    failEveryN: {
      type: 'number',
      default: 3,
      min: 0,
      max: 20,
      step: 1,
      label: 'Simulated fault every N units',
      desc: 'Deterministic QA challenge: every N-th cassette reads >130 kOhm open-circuit impedance and is flagged for quarantine divert (0 = all pass).',
    },
    probeDuration: {
      type: 'number',
      default: 1.0,
      min: 0.2,
      max: 5.0,
      step: 0.1,
      unit: 's',
      label: 'Impedance sweep time',
      desc: 'Contact dwell time for 1 kHz electrochemical impedance spectroscopy sweep.',
    },
    startTestTag: {
      type: 'tag',
      dir: 'in',
      stType: 'BOOL',
      onlyWhenDriven: true,
      default: 'QC_StartTest',
      label: 'Start QC probe tag',
      group: 'Comms',
      desc: 'PLC command to lower the probe head and execute an impedance sweep on the present cassette.',
    },
    injectFaultTag: {
      type: 'tag',
      dir: 'in',
      stType: 'BOOL',
      default: 'MQTT_QC_InjectFault',
      label: 'Inject impedance fault tag',
      group: 'Comms',
      desc: 'Forces the current cassette to fail impedance QC (165 kOhm) for live MQTT quarantine demonstrations.',
    },
    cassettePresentTag: {
      type: 'tag',
      dir: 'out',
      stType: 'BOOL',
      default: 'QC_CassettePresent',
      label: 'Cassette at probe tag',
      group: 'Comms',
      desc: 'True while a BCI implant cassette sits in the probe inspection zone.',
    },
    testDoneTag: {
      type: 'tag',
      dir: 'out',
      stType: 'BOOL',
      default: 'QC_TestDone',
      label: 'QC test complete tag',
      group: 'Comms',
      desc: 'True once the probe has measured, marked the cassette, and retracted clear of the belt.',
    },
    testPassTag: {
      type: 'tag',
      dir: 'out',
      stType: 'BOOL',
      default: 'QC_TestPass',
      label: 'QC pass result tag',
      group: 'Comms',
      desc: 'True when the last inspected cassette passed 1 kHz electrode impedance limits (< 50 kOhm).',
    },
    impedanceKOhmTag: {
      type: 'tag',
      dir: 'out',
      stType: 'REAL',
      unit: 'kΩ',
      default: 'QC_ImpedanceKOhm',
      label: 'Measured impedance tag',
      group: 'Comms',
      desc: 'Last measured mean electrode array impedance in kOhm.',
    },
    testedCountTag: {
      type: 'tag',
      dir: 'out',
      stType: 'DINT',
      default: 'QC_TestedCount',
      label: 'Total tested count tag',
      group: 'Comms/Feedback',
      desc: 'Cumulative count of BCI cassettes inspected.',
    },
  },
  rig() {
    // Straddles a conveyor at deck height y = 0.80 m, belt width <= 0.7 m (inner clear width 0.96 m)
    return {
      links: [
        // Twin cleanroom gantry pillars standing on floor (z = ±0.56)
        { name: 'pillarL', shape: { kind: 'box', size: [0.24, 1.56, 0.14] }, offset: [0, 0.78, -0.56], color: WHITE, metalness: 0.12, roughness: 0.35 },
        { name: 'pillarR', shape: { kind: 'box', size: [0.24, 1.56, 0.14] }, offset: [0, 0.78, 0.56], color: WHITE, metalness: 0.12, roughness: 0.35 },
        { name: 'bridge', shape: { kind: 'box', size: [0.30, 0.22, 1.30] }, offset: [0, 1.58, 0], color: WHITE, metalness: 0.12, roughness: 0.35 },
        { name: 'bridgeStripe', shape: { kind: 'box', size: [0.31, 0.05, 1.31] }, offset: [0, 1.66, 0], color: COBALT, metalness: 0.2, roughness: 0.4, collision: 'none' },

        // Motorized Probe Head Carriage (prismatic -Y downward travel from y = 1.40 down to y = 1.05)
        { name: 'probeHead', shape: { kind: 'frame' }, offset: [0, 1.40, 0] },
        { name: 'probeBody', parent: 'probeHead', shape: { kind: 'box', size: [0.20, 0.16, 0.22] }, offset: [0, 0, 0], color: TITANIUM, metalness: 0.6, roughness: 0.28, collision: 'none' },
        { name: 'probePins', parent: 'probeHead', shape: { kind: 'box', size: [0.10, 0.10, 0.10] }, offset: [0, -0.13, 0], color: GOLD, metalness: 0.85, roughness: 0.2, collision: 'none' },
        { name: 'probeActive', parent: 'probeHead', shape: { kind: 'box', size: [0.21, 0.03, 0.23] }, offset: [0, -0.05, 0], lamps: [{ emissive: LAMP_CYAN, offColor: OFF_DARK }], collision: 'none' },

        // Top QC Pass / Fail Beacons & Clinical Readout
        { name: 'qcPass', shape: { kind: 'cylinder', radius: 0.042, height: 0.07 }, offset: [0, 1.74, -0.30], lamps: [{ emissive: LAMP_GREEN, offColor: OFF_DARK }], collision: 'none' },
        { name: 'qcFail', shape: { kind: 'cylinder', radius: 0.042, height: 0.07 }, offset: [0, 1.74, 0.30], lamps: [{ emissive: LAMP_RED, offColor: OFF_DARK }], collision: 'none' },
        { name: 'hudBg', shape: { kind: 'box', size: [0.02, 0.20, 0.72] }, offset: [0, 1.58, 0.66], rotation: [0, r8(Math.PI / 2), 0], color: SCREEN_BG, metalness: 0.1, roughness: 0.3, collision: 'none' },
        {
          name: 'qcHudLabel',
          shape: { kind: 'label', textFrom: 'qcHud', text: 'IMPEDANCE QC READY', size: [0.70, 0.17], color: [0.03, 0.09, 0.22] },
          offset: [0, 1.58, 0.675],
        },

        // Overlap Detection Zone centered over belt top (y = 0.80..1.10)
        { name: 'probeZone', shape: { kind: 'frame' }, offset: [0, 0.94, 0], zone: { size: [0.28, 0.32, 0.60], counts: 'overlap' } },
      ],
      joints: [
        { name: 'probeZ', link: 'probeHead', type: 'prismatic', axis: [0, -1, 0], min: -0.02, max: 0.36, servo: PROBE_SERVO },
      ],
      bounds: { length: 0.76, width: 1.38, top: 1.80, bottom: 0 },
    }
  },
  init() {
    testedCount = 0
    passCount = 0
    state = 0
    dwell = 0
    lastPass = true
    lastKOhm = 24.5
  },
  step(ctx) {
    const P = ctx.params
    const sProbe = ctx.servos.probeZ
    sProbe.power(true)
    if (sProbe.state === 'errorStop') sProbe.reset()

    const present = ctx.zone('probeZone') > 0
    const startCmd = !ctx.tagDriven(P.startTestTag) || ctx.readTag(P.startTestTag)
    const forceFail = P.injectFaultTag ? ctx.readTag(P.injectFaultTag) : false

    if (!present && state === 4) {
      state = 0
    }

    if (state === 0) {
      if (sProbe.position > 0.005 && sProbe.state === 'standstill') {
        sProbe.moveAbsolute(0.0, { velocity: 0.55, accel: 2.5 })
      }
      if (present && startCmd) {
        state = 1
        dwell = 0
        sProbe.moveAbsolute(0.24, { velocity: 0.45, accel: 2.5 })
      }
    } else if (state === 1) {
      // Descend probe onto cassette
      if (sProbe.position >= 0.23) {
        state = 2
        dwell = 0
      } else if (sProbe.state === 'standstill') {
        sProbe.moveAbsolute(0.24, { velocity: 0.45, accel: 2.5 })
      }
    } else if (state === 2) {
      // Measure 1 kHz impedance
      dwell += ctx.dt
      if (dwell >= P.probeDuration) {
        testedCount += 1
        const periodicFail = P.failEveryN > 0 && testedCount % Math.round(P.failEveryN) === 0
        const pass = !forceFail && !periodicFail
        lastPass = pass
        lastKOhm = pass ? 18.4 + ((testedCount * 7) % 15) * 1.1 : 148.5 + (testedCount % 5) * 9.2
        if (pass) passCount += 1
        ctx.mark('probeZone', 'impedancePass', pass)
        state = 3
        sProbe.moveAbsolute(0.0, { velocity: 0.6, accel: 3.0 })
      }
    } else if (state === 3) {
      // Retract clear of conveyor
      if (sProbe.position <= 0.01) {
        state = 4
      } else if (sProbe.state === 'standstill') {
        sProbe.moveAbsolute(0.0, { velocity: 0.6, accel: 3.0 })
      }
    } else if (state === 4) {
      // Hold at top until cassette exits zone
    }

    const done = state === 4
    ctx.lamps.probeActive = state === 1 || state === 2
    ctx.lamps.qcPass = testedCount > 0 && lastPass
    ctx.lamps.qcFail = testedCount > 0 && !lastPass

    if (P.cassettePresentTag) ctx.writeTag(P.cassettePresentTag, present)
    if (P.testDoneTag) ctx.writeTag(P.testDoneTag, done)
    if (P.testPassTag) ctx.writeTag(P.testPassTag, lastPass)
    if (P.impedanceKOhmTag) ctx.writeNumber(P.impedanceKOhmTag, +lastKOhm.toFixed(1))
    if (P.testedCountTag) ctx.writeNumber(P.testedCountTag, testedCount)

    const yld = testedCount > 0 ? ((passCount / testedCount) * 100).toFixed(0) : '100'
    const tagStr = state === 2 ? 'PROBING' : testedCount === 0 ? 'READY' : lastPass ? 'PASS' : 'QUARANTINE'
    ctx.display('qcHud', `${tagStr} ${lastKOhm.toFixed(1)}kΩ | YIELD ${yld}% (${passCount}/${testedCount})`)
  },
})
