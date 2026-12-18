// Sterile BCI Micro-Electrode Array Implant Cassette (Custom Cleanroom Medical Cargo Body).
// Real Jolt dynamic body carrying ISO-13485 traceability attributes (sterile, impedancePass, lotCode)
// read and stamped along the cleanroom inspection and UV-C sterilization line.

definePart({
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
  step() {},
})
