// Composes the complete 5-video broadcast-grade medical simulation demo suite using FFmpeg:
//   demos/videos/01-bci-upper-limb-rehab-demo.mp4
//   demos/videos/02-bci-gait-rehab-suite-demo.mp4
//   demos/videos/03-bci-implant-sterile-cell-demo.mp4
//   demos/videos/04-live-cockpit-and-oip-editor-demo.mp4
//   demos/videos/00-neurotwin-bci-master-showcase.mp4
import { execFileSync } from 'node:child_process'
import { mkdirSync, copyFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const repo = resolve(import.meta.dirname, '..', '..')
const scratch = resolve(
  process.argv[2] ||
    'C:/Users/16014/AppData/Roaming/orca/agy-sessions/414f961f1a3385606a86076bf7384a85/brain/77a275cc-778d-4d5f-a404-306bbb783916/scratch',
)
const raw = join(scratch, 'raw-clips')
const studio = join(scratch, 'studio')
const gfx = join(studio, 'gfx')
const tmp = join(studio, 'segments')
const outDir = join(repo, 'demos', 'videos')
const pubMedia = join(repo, 'public', 'medical-demos', 'media')

mkdirSync(tmp, { recursive: true })
mkdirSync(outDir, { recursive: true })
mkdirSync(pubMedia, { recursive: true })

function ff(args, label) {
  console.log(`→ ffmpeg [${label}]`)
  execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { stdio: 'inherit' })
}

// Helper: make a still PNG card into a 1280x720 24fps H.264 MP4 segment with subtle fade in/out
function makeCardSegment(pngName, durationSec, outName) {
  const fadeOutStart = Math.max(0.2, durationSec - 0.35).toFixed(2)
  ff(
    [
      '-loop', '1', '-i', join(gfx, pngName),
      '-t', String(durationSec),
      '-vf', `fps=24,scale=1280:720:flags=lanczos,fade=t=in:st=0:d=0.35,fade=t=out:st=${fadeOutStart}:d=0.35,format=yuv420p`,
      '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-r', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
      join(tmp, outName),
    ],
    outName,
  )
}

// Helper: fill 1280x720 16:9 widescreen @ 24fps + composite transparent lower-third PNG
function overlayClip(inputPath, overlayPng, outPath, fadeDuration = 0.25) {
  ff(
    [
      '-i', inputPath,
      '-i', join(gfx, overlayPng),
      '-filter_complex',
      `[0:v]fps=24,scale=1280:720:force_original_aspect_ratio=increase:flags=lanczos,crop=1280:720,setsar=1[bg];[bg][1:v]overlay=0:0:eof_action=repeat,fade=t=in:st=0:d=${fadeDuration},format=yuv420p[v]`,
      '-map', '[v]',
      '-an',
      '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-r', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
      outPath,
    ],
    outPath,
  )
}

// Helper: concat normalized 1280x720 24fps segments losslessly via concat filter (guarantees exact PTS/CFR)
function concatClips(inputs, outPath, label) {
  const args = []
  inputs.forEach((p) => args.push('-i', p))
  const filter = inputs.map((_, i) => `[${i}:v]setsar=1[v${i}]`).join(';') +
    ';' + inputs.map((_, i) => `[v${i}]`).join('') + `concat=n=${inputs.length}:v=1:a=0[v]`
  args.push(
    '-filter_complex', filter,
    '-map', '[v]',
    '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-r', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    outPath,
  )
  ff(args, label)
}

// 1. Still cards
makeCardSegment('card-intro.png', 3.5, 'seg-intro.mp4')
makeCardSegment('card-ch1.png', 2.4, 'seg-ch1.mp4')
makeCardSegment('card-ch2.png', 2.4, 'seg-ch2.mp4')
makeCardSegment('card-ch3.png', 2.4, 'seg-ch3.mp4')
makeCardSegment('card-ch4.png', 2.4, 'seg-ch4.mp4')
makeCardSegment('card-outro.png', 4.0, 'seg-outro.mp4')

// 2. Standalone Scenario 1 (Reach+FES+Cobot Transfer + Spasm Safety Unload)
overlayClip(join(raw, 's1a', 'iso-t2-10.mp4'), 'lt-s1-reach.png', join(tmp, 's1a-ov.mp4'))
overlayClip(join(raw, 's1b', 'iso-t18-25.mp4'), 'lt-s1-spasm.png', join(tmp, 's1b-ov.mp4'))
const v1 = join(outDir, '01-bci-upper-limb-rehab-demo.mp4')
concatClips([join(tmp, 's1a-ov.mp4'), join(tmp, 's1b-ov.mp4')], v1, '01-bci-upper-limb-rehab-demo.mp4')

// 3. Standalone Scenario 2 (BCI Gait Walking -> Live Fall-Arrest Catch)
const v2 = join(outDir, '02-bci-gait-rehab-suite-demo.mp4')
overlayClip(join(raw, 's2', 'iso-t11-25.mp4'), 'lt-s2.png', v2)

// 4. Standalone Scenario 3 (ISO-5 Cleanroom Probe + UV-C + Quarantine Divert + Hospital AGV)
const v3 = join(outDir, '03-bci-implant-sterile-cell-demo.mp4')
overlayClip(join(raw, 's3', 'iso-t20-36.mp4'), 'lt-s3.png', v3)

// 5. Standalone Live Walkthrough (NeuroTwin BCI Cockpit + OIP 3D Editor)
const v4 = join(outDir, '04-live-cockpit-and-oip-editor-demo.mp4')
overlayClip(join(studio, 'walkthrough.webm'), 'lt-s4.png', v4)

// 6. Master Broadcast Showreel (All 4 Chapters + Intro + Outro Scorecard)
const master = join(outDir, '00-neurotwin-bci-master-showcase.mp4')
concatClips(
  [
    join(tmp, 'seg-intro.mp4'),
    join(tmp, 'seg-ch1.mp4'),
    v1,
    join(tmp, 'seg-ch2.mp4'),
    v2,
    join(tmp, 'seg-ch3.mp4'),
    v3,
    join(tmp, 'seg-ch4.mp4'),
    v4,
    join(tmp, 'seg-outro.mp4'),
  ],
  master,
  '00-neurotwin-bci-master-showcase.mp4',
)

// Mirror updated videos into cockpit public/medical-demos/media/ so cockpit plays the broadcast versions!
copyFileSync(v1, join(pubMedia, '01-bci-upper-limb-rehab.mp4'))
copyFileSync(v2, join(pubMedia, '02-bci-gait-rehab-suite.mp4'))
copyFileSync(v3, join(pubMedia, '03-bci-implant-sterile-cell.mp4'))

console.log('\n=== COMPLETED DEMO VIDEO SUITE ===')
for (const f of [master, v1, v2, v3, v4]) {
  const mb = (statSync(f).size / (1024 * 1024)).toFixed(2)
  console.log(`✓ ${f} (${mb} MB)`)
}
