// Weighted Clinical Functional-ADL Rehabilitation Training Cup / Grasp Cylinder.
// Real Jolt dynamic cargo body sensed by the Instrumented Rehab Table load cells and
// manipulated by the assistive cobot during BCI neuro-rehabilitation tasks.

const WHITE = [0.88, 0.92, 0.96]
const TITANIUM = [0.55, 0.62, 0.70]

definePart({
  manifest: {
    id: 'med.therapy-peg',
    name: 'Rehab ADL Training Cup',
    category: 'Products',
    description: 'Weighted ergonomic ADL rehabilitation training cylinder with cobalt grip band for functional reaching and force-pad transfer.',
    cargo: {
      friction: 0.55,
      massParam: 'mass',
      colorParam: 'color',
    },
  },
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
  rig() {
    return {
      links: [
        // Main weighted body (height 0.22 m, centered at y = 0)
        { name: 'body', shape: { kind: 'cylinder', radius: 0.065, height: 0.22 }, offset: [0, 0, 0], color: WHITE, metalness: 0.1, roughness: 0.35 },
        // Color-coded grip sleeve (visual only)
        { name: 'gripBand', shape: { kind: 'cylinder', radius: 0.069, height: 0.10 }, offset: [0, 0.01, 0], colorParam: 'color', metalness: 0.08, roughness: 0.55, collision: 'none' },
        // Brushed titanium top rim & weighted base plate
        { name: 'topRim', shape: { kind: 'cylinder', radius: 0.070, height: 0.018 }, offset: [0, 0.105, 0], color: TITANIUM, metalness: 0.6, roughness: 0.28, collision: 'none' },
        { name: 'basePlate', shape: { kind: 'cylinder', radius: 0.072, height: 0.022 }, offset: [0, -0.102, 0], color: TITANIUM, metalness: 0.6, roughness: 0.3, collision: 'none' },
      ],
      joints: [],
      bounds: { length: 0.15, width: 0.15, top: 0.115, bottom: -0.115 },
    }
  },
  step() {},
})
