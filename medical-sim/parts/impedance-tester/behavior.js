// Neural Electrode Impedance & Hermetic Seal Inspection Portal.
// Straddles a sterile conveyor: detects incoming BCI implant cassettes, descends a motorized
// 64-channel micro-probe head, evaluates electrical impedance (with optional deterministic or
// MQTT-injected fault simulation), stamps 'impedancePass' on the physical cargo, and reports to PLC.

let testedCount = 0
let passCount = 0
let state = 0 // 0=idle, 1=descending, 2=measuring, 3=retracting, 4=done-wait-exit
let dwell = 0
let lastPass = true
let lastKOhm = 24.5

definePart({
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
