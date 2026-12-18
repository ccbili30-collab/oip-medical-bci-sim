// Clinical 64-Channel MI-BCI EEG Acquisition Console & Patient Therapy Chair.
// Streams deterministic simulated motor-imagery (Mu/Beta ERD) intent, decoder confidence,
// and surface EMG spasticity telemetry into the PLC — or hands over live control to an
// external MQTT/BCI cockpit whenever extOverrideTag is driven TRUE.

const INTENT_NAMES = ['REST', 'REACH', 'GRASP', 'RETURN', 'SPASM']

definePart({
  lamps: ['muBand', 'betaBand', 'intentLock', 'fesPulse', 'spasmAlert'],
  params: {
    autoProtocol: {
      type: 'boolean',
      default: true,
      label: 'Autonomous BCI trial protocol',
      desc: 'Run a deterministic clinical motor-imagery trial cycle with periodic EMG spasticity challenges when no external MQTT override is active.',
    },
    cycleSeconds: {
      type: 'number',
      default: 18,
      min: 8,
      max: 60,
      step: 1,
      unit: 's',
      label: 'Trial cycle length',
      desc: 'Duration of one autonomous BCI rehabilitation trial (Rest -> Reach -> Grasp -> Return -> Cooldown).',
    },
    spasmIntervalCycles: {
      type: 'number',
      default: 2,
      min: 0,
      max: 10,
      step: 1,
      label: 'Spasticity test every N trials',
      desc: 'Inject a realistic surface EMG spasticity burst during Reach every N-th autonomous trial (0 disables).',
    },
    intentTag: {
      type: 'tag',
      dir: 'out',
      stType: 'INT',
      default: 'BCI_Intent',
      label: 'Decoded intent code tag',
      group: 'Comms',
      values: [
        { value: 0, label: 'Rest' },
        { value: 1, label: 'Reach / Extend' },
        { value: 2, label: 'Grasp / FES' },
        { value: 3, label: 'Return' },
        { value: 4, label: 'Spasm Alert' },
      ],
      desc: 'Motor imagery intent decoded from 64-ch EEG mu/beta ERD.',
    },
    confidenceTag: {
      type: 'tag',
      dir: 'out',
      stType: 'REAL',
      unit: '%',
      default: 'BCI_Confidence',
      label: 'Decoder confidence tag',
      group: 'Comms',
      desc: 'Real-time classifier posterior probability (0-100%). PLC gates actuation above threshold.',
    },
    emgSpasmTag: {
      type: 'tag',
      dir: 'out',
      stType: 'REAL',
      unit: '%',
      default: 'EMG_Spasm',
      label: 'Surface EMG spasticity tag',
      group: 'Comms',
      desc: 'Normalized forearm flexor sEMG amplitude (0-100%). Above 75% triggers safety unload.',
    },
    artifactOkTag: {
      type: 'tag',
      dir: 'out',
      stType: 'BOOL',
      default: 'BCI_SignalOK',
      label: 'EEG signal quality OK tag',
      group: 'Comms',
      desc: 'True when electrode impedance and ocular/motion artifact rejection pass clinical limits.',
    },
    extOverrideTag: {
      type: 'tag',
      dir: 'in',
      stType: 'BOOL',
      onlyWhenDriven: true,
      default: 'MQTT_BCI_Override',
      label: 'External MQTT override tag',
      group: 'Comms',
      desc: 'When TRUE, external neural cockpit tags override the onboard trial generator.',
    },
    extIntentTag: {
      type: 'tag',
      dir: 'in',
      stType: 'INT',
      default: 'MQTT_BCI_Intent',
      label: 'External intent input tag',
      group: 'Comms',
      desc: 'External BCI intent code injected via MQTT cockpit.',
    },
    extConfidenceTag: {
      type: 'tag',
      dir: 'in',
      stType: 'REAL',
      unit: '%',
      default: 'MQTT_BCI_Conf',
      label: 'External confidence input tag',
      group: 'Comms',
      desc: 'External BCI confidence (0-100%) injected via MQTT cockpit.',
    },
    extSpasmTag: {
      type: 'tag',
      dir: 'in',
      stType: 'REAL',
      unit: '%',
      default: 'MQTT_EMG_Spasm',
      label: 'External EMG spasm input tag',
      group: 'Comms',
      desc: 'External sEMG spasticity level (0-100%) injected via MQTT cockpit.',
    },
    therapyStateTag: {
      type: 'tag',
      dir: 'in',
      stType: 'INT',
      default: 'Rehab_State',
      label: 'PLC therapy state readback',
      group: 'Comms',
      desc: 'Closed-loop PLC therapy phase displayed on the clinical cart monitor.',
    },
    fesFeedbackTag: {
      type: 'tag',
      dir: 'in',
      stType: 'BOOL',
      default: 'Exo_FES_Active',
      label: 'FES active feedback tag',
      group: 'Comms',
      desc: 'Lights the blue FES indicator on the headstage halo when functional electrical stimulation fires.',
    },
  },
  step(ctx) {
    const P = ctx.params
    const extOverride = P.extOverrideTag && ctx.readTag(P.extOverrideTag)
    let intent = 0
    let conf = 15.0
    let spasm = 8.0
    const signalOk = true

    if (extOverride) {
      intent = Math.round(ctx.clamp(ctx.readNumber(P.extIntentTag), 0, 4))
      conf = ctx.clamp(ctx.readNumber(P.extConfidenceTag), 0, 100)
      spasm = ctx.clamp(ctx.readNumber(P.extSpasmTag), 0, 100)
    } else if (P.autoProtocol) {
      const cyc = Math.max(8, P.cycleSeconds)
      const trialIdx = Math.floor(ctx.simTime / cyc) + 1
      const phase = ctx.simTime % cyc
      const f = phase / cyc
      const isSpasmTrial = P.spasmIntervalCycles > 0 && trialIdx % Math.round(P.spasmIntervalCycles) === 0
      const ripple = Math.sin(ctx.simTime * 5.2) * 3.5 + Math.cos(ctx.simTime * 2.3) * 2.0

      if (f < 0.14) {
        // Baseline Rest
        intent = 0
        conf = ctx.clamp(22 + ripple, 5, 45)
        spasm = ctx.clamp(9 + ripple * 0.4, 2, 20)
      } else if (f < 0.44) {
        // Motor Imagery: Reach / Extend
        const ramp = ctx.clamp((f - 0.14) / 0.08, 0, 1)
        intent = 1
        conf = ctx.clamp(45 + 46 * ramp + ripple, 30, 98)
        spasm = ctx.clamp(16 + ripple * 0.8, 5, 32)
        // Periodic realistic spasticity challenge during mid-reach
        if (isSpasmTrial && f > 0.28 && f < 0.42) {
          intent = 4
          spasm = ctx.clamp(86 + ripple * 1.1, 78, 97)
          conf = ctx.clamp(38 + ripple, 20, 55)
        }
      } else if (f < 0.68) {
        if (isSpasmTrial) {
          // Recovery cool-down after spasticity unload
          intent = 0
          conf = ctx.clamp(28 + ripple, 10, 45)
          const decay = ctx.clamp((f - 0.44) / 0.12, 0, 1)
          spasm = ctx.clamp(70 * (1 - decay) + 14, 10, 80)
        } else {
          // Motor Imagery: Grasp + FES
          intent = 2
          conf = ctx.clamp(88 + ripple * 0.8, 76, 98)
          spasm = ctx.clamp(24 + ripple, 12, 42)
        }
      } else if (f < 0.86) {
        // Return to neutral
        intent = isSpasmTrial ? 0 : 3
        conf = isSpasmTrial ? ctx.clamp(25 + ripple, 10, 40) : ctx.clamp(82 + ripple, 72, 95)
        spasm = ctx.clamp(14 + ripple * 0.5, 5, 25)
      } else {
        // Inter-trial rest
        intent = 0
        conf = ctx.clamp(18 + ripple * 0.6, 5, 35)
        spasm = ctx.clamp(8 + ripple * 0.4, 2, 18)
      }
    }

    const fesOn = P.fesFeedbackTag ? ctx.readTag(P.fesFeedbackTag) : false
    const plcState = P.therapyStateTag ? Math.round(ctx.readNumber(P.therapyStateTag)) : 0

    // Cortical feedback crown lamps
    ctx.lamps.muBand = intent === 1 || intent === 2 || intent === 3
    ctx.lamps.betaBand = conf >= 72
    ctx.lamps.intentLock = conf >= 72 && spasm < 75 && intent >= 1 && intent <= 3
    ctx.lamps.fesPulse = fesOn
    ctx.lamps.spasmAlert = spasm >= 75 || intent === 4

    if (P.intentTag) ctx.writeNumber(P.intentTag, intent)
    if (P.confidenceTag) ctx.writeNumber(P.confidenceTag, +conf.toFixed(1))
    if (P.emgSpasmTag) ctx.writeNumber(P.emgSpasmTag, +spasm.toFixed(1))
    if (P.artifactOkTag) ctx.writeTag(P.artifactOkTag, signalOk)

    const src = extOverride ? 'MQTT' : 'AUTO'
    const intentLabel = INTENT_NAMES[intent] || 'REST'
    ctx.display(
      'hud',
      `BCI[${src}] ${intentLabel} | CONF ${conf.toFixed(0)}% | EMG ${spasm.toFixed(0)}% | S${plcState}`,
    )
  },
})
