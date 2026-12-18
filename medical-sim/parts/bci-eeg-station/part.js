// Clinical 64-Channel MI-BCI EEG Acquisition Console & Patient Therapy Chair.
// Streams deterministic simulated motor-imagery (Mu/Beta ERD) intent, decoder confidence,
// and surface EMG spasticity telemetry into the PLC — or hands over live control to an
// external MQTT/BCI cockpit whenever extOverrideTag is driven TRUE.

const r8 = (n) => (Math.abs(n) < 1e-9 ? 0 : +n.toFixed(8))

// Clinical palette (linear RGB)
const WHITE = [0.855, 0.896, 0.94]
const TITANIUM = [0.479, 0.552, 0.631]
const SLATE = [0.025, 0.038, 0.058]
const COBALT = [0.008, 0.165, 0.52]
const CUSHION = [0.018, 0.055, 0.135]
const SKIN_MANNEQUIN = [0.62, 0.66, 0.72]
const CAP_FABRIC = [0.03, 0.08, 0.16]
const SCREEN_BG = [0.012, 0.024, 0.042]

const LAMP_CYAN = [0.04, 0.82, 0.98]
const LAMP_BLUE = [0.08, 0.42, 1.0]
const LAMP_GREEN = [0.06, 0.88, 0.28]
const LAMP_AMBER = [0.98, 0.56, 0.03]
const LAMP_RED = [0.96, 0.06, 0.06]
const OFF_DARK = [0.02, 0.03, 0.04]

const INTENT_NAMES = ['REST', 'REACH', 'GRASP', 'RETURN', 'SPASM']

definePart({
  manifest: {
    id: 'med.bci-eeg-station',
    name: 'BCI EEG Station',
    category: 'Medical',
    description: '64-channel motor-imagery EEG decoder cart with ergonomic patient therapy chair, cortical feedback halo, and live clinical HUD.',
  },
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
  rig() {
    const links = [
      // --- Patient Ergonomic Clinical Chair (centered at x = -0.15, z = 0) ---
      { name: 'chairBase', shape: { kind: 'cylinder', radius: 0.34, height: 0.06 }, offset: [-0.15, 0.03, 0], color: TITANIUM, metalness: 0.55, roughness: 0.3 },
      { name: 'chairStem', shape: { kind: 'cylinder', radius: 0.055, height: 0.42 }, offset: [-0.15, 0.27, 0], color: SLATE, metalness: 0.4, roughness: 0.4 },
      { name: 'chairSeat', shape: { kind: 'box', size: [0.52, 0.09, 0.52] }, offset: [-0.12, 0.50, 0], color: CUSHION, metalness: 0.05, roughness: 0.85 },
      { name: 'chairBack', shape: { kind: 'box', size: [0.1, 0.68, 0.48] }, offset: [-0.36, 0.86, 0], rotation: [0, 0, 0.1], color: CUSHION, metalness: 0.05, roughness: 0.85 },
      { name: 'chairHeadrest', shape: { kind: 'box', size: [0.09, 0.22, 0.28] }, offset: [-0.41, 1.32, 0], color: COBALT, metalness: 0.1, roughness: 0.6 },
      { name: 'armrestLeft', shape: { kind: 'box', size: [0.42, 0.05, 0.08] }, offset: [-0.12, 0.72, -0.28], color: WHITE, metalness: 0.1, roughness: 0.45 },

      // --- Stylized Clinical Patient Phantom (Torso + Head + 64-Ch EEG Electrode Cap) ---
      { name: 'torso', shape: { kind: 'box', size: [0.24, 0.52, 0.38] }, offset: [-0.18, 0.82, 0], color: WHITE, metalness: 0.05, roughness: 0.65, collision: 'none' },
      { name: 'shoulderStrip', shape: { kind: 'box', size: [0.25, 0.06, 0.4] }, offset: [-0.18, 1.04, 0], color: COBALT, metalness: 0.1, roughness: 0.5, collision: 'none' },
      { name: 'neck', shape: { kind: 'cylinder', radius: 0.055, height: 0.1 }, offset: [-0.17, 1.13, 0], color: SKIN_MANNEQUIN, metalness: 0.1, roughness: 0.5, collision: 'none' },
      { name: 'head', shape: { kind: 'cylinder', radius: 0.105, height: 0.22 }, offset: [-0.15, 1.28, 0], color: SKIN_MANNEQUIN, metalness: 0.1, roughness: 0.48, collision: 'none' },
      { name: 'eegCap', shape: { kind: 'cylinder', radius: 0.114, height: 0.12 }, offset: [-0.15, 1.35, 0], color: CAP_FABRIC, metalness: 0.15, roughness: 0.6, collision: 'none' },
      { name: 'eegAmplifier', shape: { kind: 'box', size: [0.09, 0.055, 0.09] }, offset: [-0.15, 1.43, 0], color: WHITE, metalness: 0.2, roughness: 0.35, collision: 'none' },

      // --- 5 Cortical Feedback Lamps on EEG Cap Crown ---
      { name: 'muBand', shape: { kind: 'cylinder', radius: 0.018, height: 0.03 }, offset: [-0.11, 1.45, -0.05], lamps: [{ emissive: LAMP_CYAN, offColor: OFF_DARK }], collision: 'none' },
      { name: 'betaBand', shape: { kind: 'cylinder', radius: 0.018, height: 0.03 }, offset: [-0.11, 1.45, 0.05], lamps: [{ emissive: LAMP_BLUE, offColor: OFF_DARK }], collision: 'none' },
      { name: 'intentLock', shape: { kind: 'cylinder', radius: 0.022, height: 0.036 }, offset: [-0.15, 1.47, 0], lamps: [{ emissive: LAMP_GREEN, offColor: OFF_DARK }], collision: 'none' },
      { name: 'fesPulse', shape: { kind: 'cylinder', radius: 0.018, height: 0.03 }, offset: [-0.19, 1.45, -0.05], lamps: [{ emissive: LAMP_AMBER, offColor: OFF_DARK }], collision: 'none' },
      { name: 'spasmAlert', shape: { kind: 'cylinder', radius: 0.02, height: 0.034 }, offset: [-0.19, 1.45, 0.05], lamps: [{ emissive: LAMP_RED, offColor: OFF_DARK }], collision: 'none' },

      // --- Clinical BCI Decoder Rolling Workstation Cart (beside chair at z = -0.78) ---
      { name: 'cartBase', shape: { kind: 'box', size: [0.56, 0.08, 0.52] }, offset: [0.05, 0.04, -0.78], color: TITANIUM, metalness: 0.5, roughness: 0.35 },
      { name: 'cartBody', shape: { kind: 'box', size: [0.46, 0.88, 0.44] }, offset: [0.05, 0.52, -0.78], color: WHITE, metalness: 0.1, roughness: 0.35 },
      { name: 'cartAccent', shape: { kind: 'box', size: [0.48, 0.06, 0.46] }, offset: [0.05, 0.96, -0.78], color: COBALT, metalness: 0.15, roughness: 0.4 },
      { name: 'monitorMast', shape: { kind: 'cylinder', radius: 0.032, height: 0.52 }, offset: [-0.04, 1.24, -0.78], color: TITANIUM, metalness: 0.6, roughness: 0.3 },
      { name: 'monitorHousing', shape: { kind: 'box', size: [0.06, 0.44, 0.72] }, offset: [0.02, 1.48, -0.78], rotation: [0, r8(-0.35), 0], color: SLATE, metalness: 0.3, roughness: 0.45 },
      { name: 'monitorScreen', shape: { kind: 'box', size: [0.02, 0.38, 0.66] }, offset: [0.05, 1.48, -0.78], rotation: [0, r8(-0.35), 0], color: SCREEN_BG, metalness: 0.05, roughness: 0.25, collision: 'none' },
      {
        name: 'hudLabel',
        shape: { kind: 'label', textFrom: 'hud', text: 'MI-BCI 64CH READY', size: [0.64, 0.34], color: [0.03, 0.09, 0.22] },
        offset: [0.065, 1.48, -0.78],
        rotation: [0, r8(Math.PI / 2 - 0.35), 0],
      },
    ]
    return {
      links,
      joints: [],
      bounds: { length: 1.0, width: 1.55, top: 1.75, bottom: 0, centerX: -0.08, centerZ: -0.35 },
    }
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
