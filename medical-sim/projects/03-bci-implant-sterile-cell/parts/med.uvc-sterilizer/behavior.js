// ISO-5 Cleanroom UV-C 254nm Sterilization Tunnel.
// Straddles a sterile conveyor: illuminates 3 germicidal violet UV-C tube lamps while enabled,
// integrates radiation dose (mJ/cm^2) for passing BCI cassettes, and stamps 'sterile = true'.

let sterilizedCount = 0
let wasPresent = false
let chamberDwell = 0
let markedThisItem = false

definePart({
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
