// ISO-5 Cleanroom UV-C 254nm Sterilization Tunnel.
// Straddles a sterile conveyor: illuminates 3 germicidal violet UV-C tube lamps while enabled,
// integrates radiation dose (mJ/cm^2) for passing BCI cassettes, and stamps 'sterile = true'.

const r8 = (n) => (Math.abs(n) < 1e-9 ? 0 : +n.toFixed(8))

const WHITE = [0.88, 0.92, 0.96]
const TITANIUM = [0.52, 0.59, 0.67]
const UV_GLASS = [0.22, 0.14, 0.52]
const SCREEN_BG = [0.012, 0.024, 0.042]

const LAMP_UVC = [0.48, 0.14, 1.0]
const LAMP_GREEN = [0.06, 0.88, 0.28]
const OFF_DARK = [0.03, 0.02, 0.06]

let sterilizedCount = 0
let wasPresent = false
let chamberDwell = 0
let markedThisItem = false

definePart({
  manifest: {
    id: 'med.uvc-sterilizer',
    name: 'ISO-5 UV-C Sterilization Tunnel',
    category: 'Medical',
    description: 'Cleanroom 254nm UV-C germicidal tunnel with live dose verification, violet tube array lamps, and cargo sterility marking.',
  },
  lamps: ['uvcTube1', 'uvcTube2', 'uvcTube3', 'sterileReady'],
  params: {
    irradianceMw: {
      type: 'number',
      default: 45,
      min: 10,
      max: 150,
      step: 5,
      unit: 'mW/cm²',
      label: 'UV-C irradiance',
      desc: '254nm chamber irradiance used to compute cumulative germicidal dose (mJ/cm²).',
    },
    targetDoseMj: {
      type: 'number',
      default: 35,
      min: 5,
      max: 200,
      step: 5,
      unit: 'mJ/cm²',
      label: 'Required sterility dose',
      desc: 'Minimum cumulative dose required to mark a BCI implant cassette sterile.',
    },
    enableTag: {
      type: 'tag',
      dir: 'in',
      stType: 'BOOL',
      onlyWhenDriven: true,
      default: 'UVC_Enable',
      label: 'UV-C lamp enable tag',
      group: 'Comms',
      desc: 'Energizes the 254nm germicidal array while TRUE.',
    },
    activeTag: {
      type: 'tag',
      dir: 'out',
      stType: 'BOOL',
      default: 'UVC_Active',
      label: 'Chamber active tag',
      group: 'Comms',
      desc: 'True while UV-C array is energized and a cassette is receiving sterilization.',
    },
    doseMjTag: {
      type: 'tag',
      dir: 'out',
      stType: 'REAL',
      unit: 'mJ/cm²',
      default: 'UVC_DoseMj',
      label: 'Current dose tag',
      group: 'Comms',
      desc: 'Delivered UV-C dose for the active cassette in mJ/cm².',
    },
    sterilizedCountTag: {
      type: 'tag',
      dir: 'out',
      stType: 'DINT',
      default: 'UVC_SterilizedCount',
      label: 'Sterilized unit count tag',
      group: 'Comms/Feedback',
      desc: 'Total BCI cassettes certified sterile by this tunnel.',
    },
  },
  rig() {
    // Straddles a conveyor at deck height y = 0.80 m, length 1.30 m along X
    return {
      links: [
        // 4 Cleanroom Legs standing outside conveyor width (z = ±0.52)
        { name: 'legFL', shape: { kind: 'box', size: [0.10, 0.86, 0.10] }, offset: [-0.55, 0.43, -0.52], color: TITANIUM, metalness: 0.55, roughness: 0.3 },
        { name: 'legFR', shape: { kind: 'box', size: [0.10, 0.86, 0.10] }, offset: [-0.55, 0.43, 0.52], color: TITANIUM, metalness: 0.55, roughness: 0.3 },
        { name: 'legBL', shape: { kind: 'box', size: [0.10, 0.86, 0.10] }, offset: [0.55, 0.43, -0.52], color: TITANIUM, metalness: 0.55, roughness: 0.3 },
        { name: 'legBR', shape: { kind: 'box', size: [0.10, 0.86, 0.10] }, offset: [0.55, 0.43, 0.52], color: TITANIUM, metalness: 0.55, roughness: 0.3 },

        // Chamber Hood Ceiling & End Bulkheads (clear height above y = 0.80 deck up to y = 1.24)
        { name: 'hoodTop', shape: { kind: 'box', size: [1.30, 0.12, 1.16] }, offset: [0, 1.34, 0], color: WHITE, metalness: 0.12, roughness: 0.32 },
        { name: 'wallBack', shape: { kind: 'box', size: [1.30, 0.44, 0.06] }, offset: [0, 1.06, -0.55], color: WHITE, metalness: 0.12, roughness: 0.35 },
        // Translucent UV-shielded observation window on +Z side
        { name: 'viewWindow', shape: { kind: 'box', size: [1.14, 0.36, 0.03] }, offset: [0, 1.06, 0.54], color: UV_GLASS, opacity: 0.42, outline: [0.55, 0.35, 1.0], collision: 'none' },

        // 3 Germicidal UV-C 254nm Tube Lamps inside roof
        { name: 'uvcTube1', shape: { kind: 'cylinder', radius: 0.025, height: 1.06 }, offset: [0, 1.24, -0.22], rotation: [0, 0, r8(Math.PI / 2)], lamps: [{ emissive: LAMP_UVC, offColor: OFF_DARK }], collision: 'none' },
        { name: 'uvcTube2', shape: { kind: 'cylinder', radius: 0.025, height: 1.06 }, offset: [0, 1.24, 0], rotation: [0, 0, r8(Math.PI / 2)], lamps: [{ emissive: LAMP_UVC, offColor: OFF_DARK }], collision: 'none' },
        { name: 'uvcTube3', shape: { kind: 'cylinder', radius: 0.025, height: 1.06 }, offset: [0, 1.24, 0.22], rotation: [0, 0, r8(Math.PI / 2)], lamps: [{ emissive: LAMP_UVC, offColor: OFF_DARK }], collision: 'none' },
        { name: 'sterileReady', shape: { kind: 'cylinder', radius: 0.04, height: 0.06 }, offset: [0.48, 1.43, 0.42], lamps: [{ emissive: LAMP_GREEN, offColor: OFF_DARK }], collision: 'none' },

        // Front UV-C Telemetry Display
        { name: 'uvcScreenBg', shape: { kind: 'box', size: [0.84, 0.18, 0.025] }, offset: [0, 1.34, 0.59], color: SCREEN_BG, metalness: 0.1, roughness: 0.3, collision: 'none' },
        {
          name: 'uvcHudLabel',
          shape: { kind: 'label', textFrom: 'uvcHud', text: 'UV-C 254nm ISO-5', size: [0.80, 0.15], color: [0.18, 0.04, 0.42] },
          offset: [0, 1.34, 0.606],
        },

        // Sterilization Chamber Overlap Zone
        { name: 'chamber', shape: { kind: 'frame' }, offset: [0, 0.96, 0], zone: { size: [1.10, 0.34, 0.65], counts: 'overlap' } },
      ],
      joints: [],
      bounds: { length: 1.36, width: 1.22, top: 1.48, bottom: 0 },
    }
  },
  init() {
    sterilizedCount = 0
    wasPresent = false
    chamberDwell = 0
    markedThisItem = false
  },
  step(ctx) {
    const P = ctx.params
    const enabled = !ctx.tagDriven(P.enableTag) || ctx.readTag(P.enableTag)
    const present = ctx.zone('chamber') > 0

    if (!present) {
      if (wasPresent) {
        chamberDwell = 0
        markedThisItem = false
      }
    } else if (enabled) {
      chamberDwell += ctx.dt
      const dose = chamberDwell * P.irradianceMw
      if (!markedThisItem && dose >= P.targetDoseMj) {
        ctx.mark('chamber', 'sterile', true)
        sterilizedCount += 1
        markedThisItem = true
      }
    }
    wasPresent = present

    const currentDose = enabled && present ? chamberDwell * P.irradianceMw : 0
    ctx.lamps.uvcTube1 = enabled
    ctx.lamps.uvcTube2 = enabled
    ctx.lamps.uvcTube3 = enabled
    ctx.lamps.sterileReady = enabled && markedThisItem

    if (P.activeTag) ctx.writeTag(P.activeTag, enabled && present)
    if (P.doseMjTag) ctx.writeNumber(P.doseMjTag, +currentDose.toFixed(1))
    if (P.sterilizedCountTag) ctx.writeNumber(P.sterilizedCountTag, sterilizedCount)

    const status = !enabled ? 'OFF' : present ? `DOSE ${currentDose.toFixed(0)}mJ` : 'READY'
    ctx.display('uvcHud', `UV-C 254nm ${status} | STERILE: ${sterilizedCount}`)
  },
})
