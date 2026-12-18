// Packs medical-sim/projects/* into self-contained .oip zip archives inside public/medical-demos/
// so OIP's browser editor can open any medical scenario in one click via /app/?open=/medical-demos/<name>.oip
import { readdirSync, readFileSync, writeFileSync, statSync, mkdirSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { zipSync } from 'fflate'

const repo = resolve(import.meta.dirname, '..', '..')
const projectsRoot = join(repo, 'medical-sim', 'projects')
const outDir = join(repo, 'public', 'medical-demos')
mkdirSync(outDir, { recursive: true })

const DISPLAY_NAMES = {
  '01-bci-upper-limb-rehab': 'BCI Upper-Limb Neuro-Rehab Exoskeleton & ADL Cobot',
  '02-bci-gait-rehab-suite': 'BCI Robotic Gait & Dynamic Body-Weight Support Suite',
  '03-bci-implant-sterile-cell': 'ISO-5 Cleanroom BCI Implant QC & UV-C Sterile Cell',
}

function collectFiles(dir, base = dir, acc = {}) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'shots' || entry === 'AGENTS.md' || entry === '.DS_Store') continue
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) {
      collectFiles(full, base, acc)
    } else {
      const rel = relative(base, full).replace(/\\/g, '/')
      acc[rel] = new Uint8Array(readFileSync(full))
    }
  }
  return acc
}

const dirs = readdirSync(projectsRoot).filter((d) => statSync(join(projectsRoot, d)).isDirectory()).sort()
for (const slug of dirs) {
  const projDir = join(projectsRoot, slug)
  const manifestPath = join(projDir, 'project.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  if (DISPLAY_NAMES[slug]) {
    manifest.name = DISPLAY_NAMES[slug]
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  }
  const files = collectFiles(projDir)
  const zipped = zipSync(files, { level: 6, mtime: new Date('2026-12-17T00:00:00Z') })
  const outPath = join(outDir, `${slug}.oip`)
  writeFileSync(outPath, zipped)
  console.log(`✓ packed ${slug}.oip (${(zipped.length / 1024).toFixed(1)} KB, ${Object.keys(files).length} files)`)
}
