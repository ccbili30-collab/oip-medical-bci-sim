// Instrumented Functional ADL Neuro-Rehabilitation Table.
// Features dual real-physics Jolt loadCell force-sensing pads (Pad A Home, Pad B Reach Target),
// visual biofeedback cue rings driven by the PLC, and live clinical force telemetry HUD.

const r8 = (n) => (Math.abs(n) < 1e-9 ? 0 : +n.toFixed(8))

const WHITE = [0.87, 0.91, 0.95]
const TITANIUM = [0.50, 0.56, 0.64]
const SLATE = [0.03, 0.042, 0.06]
const PAD_SURFACE = [0.76, 0.82, 0.88]
const SCREEN_BG = [0.012, 0.024, 0.042]

const LAMP_CYAN = [0.04, 0.82, 0.98]
const LAMP_GREEN = [0.06, 0.88, 0.28]
const LAMP_BLUE = [0.08, 0.45, 1.0]
const OFF_DARK = [0.02, 0.03, 0.04]

definePart({
  manifest: {
    id: 'med.rehab-target-table',
    name: 'Instrumented Rehab Table',
    category: 'Medical',
    description: 'Height-adjustable clinical therapy table with dual physics load cells, illuminated ADL reach target pads, and force biofeedback display.',
  },
  lamps: ['cueA', 'cueB', 'cueC'],
  params: {
    detectThresholdKg: {
      type: 'number',
      default: 0.25,
      min: 0.05,
      max: 5.0,
      step: 0.05,
      unit: 'kg',
      label: 'Force pad threshold',
      desc: 'Minimum load-cell weight to confirm physical placement of a therapy peg or training cup.',
    },
    cuePadTag: {
      type: 'tag',
      dir: 'in',
      stType: 'INT',
      default: 'Table_CuePad',
      label: 'Biofeedback target cue tag',
      group: 'Comms',
      values: [
        { value: 0, label: 'None' },
        { value: 1, label: 'Pad A (Home)' },
        { value: 2, label: 'Pad B (Reach Target)' },
        { value: 3, label: 'Pad C (Elevated)' },
      ],
      desc: 'Illuminates the corresponding clinical biofeedback ring for the patient.',
    },
    padAWeightTag: {
      type: 'tag',
      dir: 'out',
      stType: 'REAL',
      unit: 'kg',
      default: 'Table_PadA_Kg',
      label: 'Pad A load-cell weight tag',
      group: 'Comms',
      desc: 'Real Jolt physics contact force on Pad A in kg.',
    },
    padBWeightTag: {
      type: 'tag',
      dir: 'out',
      stType: 'REAL',
      unit: 'kg',
      default: 'Table_PadB_Kg',
      label: 'Pad B load-cell weight tag',
      group: 'Comms',
      desc: 'Real Jolt physics contact force on Pad B in kg.',
    },
    padAPresentTag: {
      type: 'tag',
      dir: 'out',
      stType: 'BOOL',
      default: 'Table_PadA_OK',
      label: 'Pad A object seated tag',
      group: 'Comms',
      desc: 'True while Pad A load cell measures weight above threshold.',
    },
    padBPresentTag: {
      type: 'tag',
      dir: 'out',
      stType: 'BOOL',
      default: 'Table_PadB_OK',
      label: 'Pad B object seated tag',
      group: 'Comms',
      desc: 'True while Pad B load cell measures weight above threshold.',
    },
  },
  rig() {
    const links = [
      // Base frame & dual motorized lift columns (table top surface at y = 0.78 m)
      { name: 'footLeft', shape: { kind: 'box', size: [0.64, 0.05, 0.10] }, offset: [0, 0.025, -0.52], color: TITANIUM, metalness: 0.55, roughness: 0.3 },
      { name: 'footRight', shape: { kind: 'box', size: [0.64, 0.05, 0.10] }, offset: [0, 0.025, 0.52], color: TITANIUM, metalness: 0.55, roughness: 0.3 },
      { name: 'legLeft', shape: { kind: 'box', size: [0.10, 0.69, 0.10] }, offset: [0, 0.395, -0.52], color: WHITE, metalness: 0.15, roughness: 0.35 },
      { name: 'legRight', shape: { kind: 'box', size: [0.10, 0.69, 0.10] }, offset: [0, 0.395, 0.52], color: WHITE, metalness: 0.15, roughness: 0.35 },
      { name: 'crossBeam', shape: { kind: 'box', size: [0.08, 0.08, 1.04] }, offset: [0, 0.68, 0], color: TITANIUM, metalness: 0.5, roughness: 0.35 },
      { name: 'tableTop', shape: { kind: 'box', size: [0.80, 0.04, 1.32] }, offset: [0, 0.76, 0], color: WHITE, metalness: 0.05, roughness: 0.35 },
      { name: 'trimFront', shape: { kind: 'box', size: [0.02, 0.044, 1.34] }, offset: [-0.405, 0.76, 0], color: SLATE, metalness: 0.2, roughness: 0.5, collision: 'none' },

      // Dual Real Physics Load-Cell Pads (top face at y = 0.80 m)
      {
        name: 'padA_scale',
        shape: { kind: 'box', size: [0.30, 0.02, 0.30] },
        offset: [0, 0.79, -0.36],
        color: PAD_SURFACE,
        metalness: 0.25,
        roughness: 0.4,
        loadCell: true,
      },
      {
        name: 'padB_scale',
        shape: { kind: 'box', size: [0.30, 0.02, 0.30] },
        offset: [0, 0.79, 0.36],
        color: PAD_SURFACE,
        metalness: 0.25,
        roughness: 0.4,
        loadCell: true,
      },

      // Elevated Center Target Cue Plinth
      { name: 'padC_plinth', shape: { kind: 'box', size: [0.22, 0.08, 0.22] }, offset: [0.16, 0.82, 0], color: TITANIUM, metalness: 0.4, roughness: 0.35 },

      // Illuminated Biofeedback Target Rings
      { name: 'cueA', shape: { kind: 'box', size: [0.33, 0.012, 0.33] }, offset: [0, 0.786, -0.36], lamps: [{ emissive: LAMP_CYAN, offColor: OFF_DARK }], collision: 'none' },
      { name: 'cueB', shape: { kind: 'box', size: [0.33, 0.012, 0.33] }, offset: [0, 0.786, 0.36], lamps: [{ emissive: LAMP_GREEN, offColor: OFF_DARK }], collision: 'none' },
      { name: 'cueC', shape: { kind: 'box', size: [0.25, 0.014, 0.25] }, offset: [0.16, 0.865, 0], lamps: [{ emissive: LAMP_BLUE, offColor: OFF_DARK }], collision: 'none' },

      // Front Force Biofeedback Display
      { name: 'hudBacking', shape: { kind: 'box', size: [0.025, 0.14, 0.56] }, offset: [-0.41, 0.65, 0], color: SCREEN_BG, metalness: 0.1, roughness: 0.3, collision: 'none' },
      {
        name: 'tableHudLabel',
        shape: { kind: 'label', textFrom: 'tableHud', text: 'FORCE PAD READY', size: [0.54, 0.12], color: [0.03, 0.09, 0.22] },
        offset: [-0.426, 0.65, 0],
        rotation: [0, r8(-Math.PI / 2), 0],
      },
    ]

    return {
      links,
      joints: [],
      bounds: { length: 0.88, width: 1.38, top: 0.90, bottom: 0 },
    }
  },
  step(ctx) {
    const P = ctx.params
    const wA = ctx.weight('padA_scale')
    const wB = ctx.weight('padB_scale')
    const pA = wA >= P.detectThresholdKg
    const pB = wB >= P.detectThresholdKg
    const cue = P.cuePadTag ? Math.round(ctx.readNumber(P.cuePadTag)) : 0

    ctx.lamps.cueA = cue === 1 || pA
    ctx.lamps.cueB = cue === 2 || pB
    ctx.lamps.cueC = cue === 3

    if (P.padAWeightTag) ctx.writeNumber(P.padAWeightTag, +wA.toFixed(2))
    if (P.padBWeightTag) ctx.writeNumber(P.padBWeightTag, +wB.toFixed(2))
    if (P.padAPresentTag) ctx.writeTag(P.padAPresentTag, pA)
    if (P.padBPresentTag) ctx.writeTag(P.padBPresentTag, pB)

    const cueStr = cue === 1 ? 'PAD-A' : cue === 2 ? 'PAD-B' : cue === 3 ? 'SHELF' : 'IDLE'
    ctx.display('tableHud', `A:${wA.toFixed(2)}kg  B:${wB.toFixed(2)}kg | CUE:${cueStr}`)
  },
})
