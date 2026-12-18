// Weighted Clinical Functional-ADL Rehabilitation Training Cup / Grasp Cylinder.
// Real Jolt dynamic cargo body sensed by the Instrumented Rehab Table load cells and
// manipulated by the assistive cobot during BCI neuro-rehabilitation tasks.

definePart({
  params: {
    mass: {
      type: 'number',
      default: 0.85,
      min: 0.2,
      max: 5.0,
      step: 0.05,
      unit: 'kg',
      label: 'Mass',
      desc: 'Physical training weight measured by the therapy table load cells.',
    },
    color: {
      type: 'color',
      default: '#0ea5e9',
      label: 'Grip band color',
      desc: 'Color-coded clinical weight class band.',
    },
    trialTag: {
      type: 'string',
      default: 'ADL-01',
      attribute: true,
      label: 'Clinical task ID',
      desc: 'Traceable ADL rehabilitation object identifier carried as a product attribute.',
    },
  },
  step() {},
})
