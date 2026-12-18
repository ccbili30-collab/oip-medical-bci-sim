// Instrumented Functional ADL Neuro-Rehabilitation Table.
// Features dual real-physics Jolt loadCell force-sensing pads (Pad A Home, Pad B Reach Target),
// visual biofeedback cue rings driven by the PLC, and live clinical force telemetry HUD.

definePart({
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
