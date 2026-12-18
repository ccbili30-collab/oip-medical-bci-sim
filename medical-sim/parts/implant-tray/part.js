// Sterile BCI Micro-Electrode Array Implant Cassette (Custom Cleanroom Medical Cargo Body).
// Real Jolt dynamic body carrying ISO-13485 traceability attributes (sterile, impedancePass, lotCode)
// read and stamped along the cleanroom inspection and UV-C sterilization line.

const WHITE = [0.90, 0.94, 0.97]
const SILICON = [0.035, 0.048, 0.068]
const GOLD = [0.85, 0.62, 0.12]
const BIO_GLASS = [0.22, 0.78, 0.96]

definePart({
  manifest: {
    id: 'med.implant-tray',
    name: 'BCI Implant Sterile Cassette',
    category: 'Products',
    description: 'ISO-5 sterile polycarbonate carrier cassette housing a 64-channel neural micro-electrode implant array with traceability attributes.',
    cargo: {
      friction: 0.48,
      massParam: 'mass',
      colorParam: 'color',
    },
  },
  params: {
    mass: {
      type: 'number',
      default: 0.65,
      min: 0.1,
      max: 10,
      step: 0.05,
      unit: 'kg',
      label: 'Cassette mass',
      desc: 'Total sterile cassette mass on the cleanroom conveyor.',
    },
    color: {
      type: 'color',
      default: '#06b6d4',
      label: 'Batch collar color',
      desc: 'Color-coded clinical batch identification band.',
    },
    sterile: {
      type: 'boolean',
      default: false,
      attribute: true,
      label: 'UV-C sterilized',
      desc: 'Marked TRUE by the ISO-5 UV-C sterilization tunnel once target germicidal dose is verified.',
    },
    impedancePass: {
      type: 'boolean',
      default: false,
      attribute: true,
      label: 'Impedance QC passed',
      desc: 'Marked TRUE by the neural electrode impedance portal when all 64 channels read within 10-50 kOhm.',
    },
    code: {
      type: 'string',
      default: 'BCI-2026-001',
      attribute: true,
      label: 'UDI lot code',
      desc: 'Unique Device Identifier (UDI) code tracked by cleanroom barcode scanners.',
    },
  },
  rig() {
    return {
      links: [
        // Main sterile carrier base (0.34 x 0.14 x 0.28 m, centered on origin)
        { name: 'trayBody', shape: { kind: 'box', size: [0.34, 0.08, 0.28] }, offset: [0, -0.03, 0], color: WHITE, metalness: 0.08, roughness: 0.35 },
        // Batch identification collar
        { name: 'batchTrim', shape: { kind: 'box', size: [0.346, 0.024, 0.286] }, offset: [0, -0.055, 0], colorParam: 'color', metalness: 0.1, roughness: 0.45, collision: 'none' },
        // Neural micro-electrode wafer chip + gold bond pad frame (visible under translucent cover)
        { name: 'neuralWafer', shape: { kind: 'box', size: [0.16, 0.018, 0.14] }, offset: [0, 0.018, 0], color: SILICON, metalness: 0.55, roughness: 0.22, collision: 'none' },
        { name: 'goldContacts', shape: { kind: 'box', size: [0.11, 0.022, 0.09] }, offset: [0, 0.020, 0], color: GOLD, metalness: 0.85, roughness: 0.2, collision: 'none' },
        // Translucent bio-protective sterile dome lid
        { name: 'sterileLid', shape: { kind: 'box', size: [0.32, 0.06, 0.26] }, offset: [0, 0.04, 0], color: BIO_GLASS, opacity: 0.38, outline: [0.18, 0.72, 0.92], metalness: 0.05, roughness: 0.15 },
      ],
      joints: [],
      bounds: { length: 0.36, width: 0.30, top: 0.075, bottom: -0.075 },
    }
  },
  step() {},
})
