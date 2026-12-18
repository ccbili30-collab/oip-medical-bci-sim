// Renders studio-grade 1280x720 title cards, chapter cards, transparent lower-third overlays,
// and records a live Chromium walkthrough of the NeuroTwin BCI Cockpit + OIP 3D Editor.
import { chromium } from 'playwright'
import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

const outBase = resolve(
  process.argv[2] ||
    'C:/Users/16014/AppData/Roaming/orca/agy-sessions/414f961f1a3385606a86076bf7384a85/brain/77a275cc-778d-4d5f-a404-306bbb783916/scratch/studio',
)
const gfxDir = join(outBase, 'gfx')
const recDir = join(outBase, 'rec')
mkdirSync(gfxDir, { recursive: true })
mkdirSync(recDir, { recursive: true })

const FONT_CSS = `"Microsoft YaHei", "PingFang SC", "Segoe UI", system-ui, sans-serif`

function cardHtml({ badge, badgeColor = '#06b6d4', title, subtitle, bullets = [], footer = '' }) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 1280px; height: 720px; overflow: hidden;
      font-family: ${FONT_CSS};
      background: radial-gradient(circle at 18% 12%, #0e2a4a 0%, #070e1a 55%, #040811 100%);
      color: #eaf3ff; display: flex; flex-direction: column; justify-content: center; padding: 72px 88px;
      position: relative;
    }
    .grid {
      position: absolute; inset: 0; opacity: 0.16;
      background-image: linear-gradient(rgba(56,189,248,0.22) 1px, transparent 1px),
                        linear-gradient(90deg, rgba(56,189,248,0.22) 1px, transparent 1px);
      background-size: 48px 48px;
    }
    .glow {
      position: absolute; right: -120px; top: -120px; width: 520px; height: 520px; border-radius: 50%;
      background: radial-gradient(circle, ${badgeColor}33 0%, transparent 68%);
    }
    .content { position: relative; z-index: 2; max-width: 1080px; }
    .badge {
      display: inline-flex; align-items: center; gap: 10px;
      padding: 8px 18px; border-radius: 999px; font-size: 16px; font-weight: 700; letter-spacing: 0.8px;
      background: ${badgeColor}22; border: 1.5px solid ${badgeColor}88; color: #e0f7ff; margin-bottom: 26px;
    }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: ${badgeColor}; box-shadow: 0 0 12px ${badgeColor}; }
    h1 { font-size: 52px; line-height: 1.2; font-weight: 800; letter-spacing: -0.4px; margin-bottom: 18px; }
    .sub { font-size: 24px; line-height: 1.5; color: #9ec0e6; margin-bottom: 34px; font-weight: 400; }
    .bullets { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; margin-bottom: 28px; }
    .b {
      background: rgba(15, 29, 52, 0.78); border: 1px solid rgba(56, 189, 248, 0.25);
      border-left: 4px solid ${badgeColor}; border-radius: 10px; padding: 14px 18px;
      font-size: 18px; color: #dbeafe; line-height: 1.45;
    }
    .footer {
      position: absolute; left: 88px; right: 88px; bottom: 42px; z-index: 2;
      display: flex; justify-content: space-between; align-items: center;
      border-top: 1px solid rgba(148,163,184,0.22); padding-top: 16px; font-size: 15px; color: #7fa3cc;
    }
  </style></head><body>
    <div class="grid"></div><div class="glow"></div>
    <div class="content">
      <div class="badge"><span class="dot"></span>${badge}</div>
      <h1>${title}</h1>
      <div class="sub">${subtitle}</div>
      ${bullets.length ? `<div class="bullets">${bullets.map((x) => `<div class="b">${x}</div>`).join('')}</div>` : ''}
    </div>
    <div class="footer">
      <span>${footer || 'Open Industry Project × NeuroTwin BCI Medical Simulation Suite'}</span>
      <span>IEC 61131-3 WASM PLC · Jolt 3D Physics · MQTT-over-WS</span>
    </div>
  </body></html>`
}

function lowerThirdHtml({ tag, accent, title, detail, pill }) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 1280px; height: 720px; background: transparent; overflow: hidden; font-family: ${FONT_CSS}; }
    .top-pill {
      position: absolute; top: 22px; left: 26px;
      display: inline-flex; align-items: center; gap: 8px;
      padding: 7px 14px; border-radius: 999px;
      background: rgba(7, 14, 26, 0.82); border: 1px solid ${accent}aa;
      color: #eaf4ff; font-size: 14px; font-weight: 700;
    }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: ${accent}; }
    .bar {
      position: absolute; left: 26px; right: 26px; bottom: 22px;
      background: linear-gradient(90deg, rgba(7,14,26,0.92) 0%, rgba(12,24,44,0.86) 75%, rgba(7,14,26,0.75) 100%);
      border: 1px solid rgba(148,163,184,0.28); border-left: 5px solid ${accent};
      border-radius: 12px; padding: 14px 22px;
      display: flex; align-items: center; justify-content: space-between;
      color: #f0f7ff;
    }
    .l { display: flex; flex-direction: column; gap: 4px; }
    .t { font-size: 21px; font-weight: 800; letter-spacing: 0.2px; }
    .d { font-size: 14px; color: #9ec0e6; }
    .r {
      padding: 6px 14px; border-radius: 8px; font-size: 13px; font-weight: 700;
      background: ${accent}25; border: 1px solid ${accent}88; color: #e0f7ff; white-space: nowrap;
    }
  </style></head><body>
    <div class="top-pill"><span class="dot"></span>${tag}</div>
    <div class="bar">
      <div class="l"><div class="t">${title}</div><div class="d">${detail}</div></div>
      <div class="r">${pill}</div>
    </div>
  </body></html>`
}

async function main() {
  const browser = await chromium.launch({ headless: true })
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  const page = await ctx.newPage()

  // 1. Render Intro, Chapter, and Outro Cards (1280x720)
  const cards = [
    {
      file: 'card-intro.png',
      html: cardHtml({
        badge: 'NEUROTWIN BCI × OPEN INDUSTRY PROJECT',
        badgeColor: '#06b6d4',
        title: '脑机接口与康复医疗<br>3D 数字孪生仿真平台',
        subtitle: '基于 Open Industry Project 全栈部署 · 实时物理仿真 · IEC 61131-3 临床安全控制 · MQTT 神经闭环',
        bullets: [
          '<strong>9 个原创医疗 3D 硬件部件</strong>：64导脑电工作站、4-DOF 上肢外骨骼、双下肢减重步态外骨骼、微电极质检门、UV-C 灭菌隧道等',
          '<strong>3 大完整医学仿真场景</strong>：BCI 上肢神经康复、BCI 减重防跌倒步态康复、ISO-5 植入体无菌质检分拣与医院 AGV',
          '<strong>6 组自动化临床安全测试 100% 通过</strong>：166×–272× 实时加速回归验证，0 接线警告、0 布局碰撞、0 物理卡料',
          '<strong>实时脑机控制台 + 零依赖 MQTT-WS Broker</strong>：支持 5 导 EEG/sEMG 仿真波形与一键临床异常事件注入',
        ],
      }),
    },
    {
      file: 'card-ch1.png',
      html: cardHtml({
        badge: 'SCENARIO 01 · MI-BCI UPPER-LIMB NEURO-REHAB',
        badgeColor: '#0ea5e9',
        title: '场景一：BCI 上肢神经康复外骨骼<br>与功能性 ADL 辅具机械臂工作站',
        subtitle: '64 导运动想象脑电解码 → 400ms 置信度门控 → 按需助力（AAN）外骨骼 + FES 电刺激 + 6 轴辅具机械臂物理抓握',
        bullets: [
          '双物理 Jolt LoadCell 测力垫实测 0.85kg 康复杯转移',
          'sEMG 肌电痉挛 >= 75% 看门狗即时切断 FES 并柔顺卸载',
        ],
      }),
    },
    {
      file: 'card-ch2.png',
      html: cardHtml({
        badge: 'SCENARIO 02 · BCI GAIT & BODY-WEIGHT SUPPORT SUITE',
        badgeColor: '#10b981',
        title: '场景二：BCI 减重步态外骨骼<br>与动态防跌倒平衡康复套件',
        subtitle: 'PLCopen 3 轴减重悬吊天车 + 跑台速度反向同步 + 双下肢外骨骼步态相位曲线 + 双侧防跌倒光学光幕',
        bullets: [
          'BCI 步行意图驱动跑台与双下肢髋/膝伺服精准同步与踝背屈 FES',
          '骨盆摇摆 > 65mm 后 30ms 内触发跑台急停与 78% 减重急升捕获',
        ],
      }),
    },
    {
      file: 'card-ch3.png',
      html: cardHtml({
        badge: 'SCENARIO 03 · ISO-5 BCI IMPLANT STERILE CELL',
        badgeColor: '#8b5cf6',
        title: '场景三：ISO-5 BCI 神经植入体<br>无菌质检、UV-C 灭菌与医院 AGV 产线',
        subtitle: '64 通道微电极伺服阻抗质检 → 254nm UV-C 灭菌剂量积分 → 双物理属性光电防错分拣 → 洁净 AGV 配送至病区',
        bullets: [
          '每 3 件模拟开路阻抗故障（>130kΩ）触发气动推杆 100% 隔离分拣',
          '全链路 ISO-13485 属性追溯：未达无菌剂量或阻抗异常零误放行',
        ],
      }),
    },
    {
      file: 'card-ch4.png',
      html: cardHtml({
        badge: 'LIVE DEMO · NEUROTWIN COCKPIT & OIP 3D EDITOR',
        badgeColor: '#38bdf8',
        title: '实时联调演示：NeuroTwin BCI 控制台<br>与 OIP 浏览器 3D 实时仿真编辑器',
        subtitle: '实屏演示 60fps 脑电 Mu-ERD / sEMG 痉挛波形注入、MQTT 实时指令日志与 OIP 3D 场景一键加载运行',
        bullets: [
          '零外部依赖纯 Node.js WebSocket-MQTT 3.1.1 Broker (ws://127.0.0.1:9001)',
          '单个场景打包为 46–98 KB .oip 工程文件，浏览器即点即开',
        ],
      }),
    },
    {
      file: 'card-outro.png',
      html: cardHtml({
        badge: 'CLINICAL VERIFICATION SCORECARD · 100% PASSED',
        badgeColor: '#10b981',
        title: '全量工程验证通过 · 开箱即用的<br>医学仿真项目交付底座',
        subtitle: '9 个定制医学部件 · 3 套验证工程 · 6 组临床自动化测试 · 最高 272× 实时仿真加速',
        bullets: [
          '<strong>Scene 01 上肢康复</strong>：2/2 Tests PASS · 205× 加速 · 0 碰撞',
          '<strong>Scene 02 减重步态</strong>：2/2 Tests PASS · 272× 加速 · 30ms 跌倒捕获',
          '<strong>Scene 03 无菌产线</strong>：2/2 Tests PASS · 227× 加速 · 零误放行',
          '<strong>后续扩展即插即用</strong>：支持 URDF/STEP 导入 · OpenBCI/LSL 接入 · OPC UA / Modbus',
        ],
        footer: 'GitHub: ccbili30-collab/oip-medical-bci-sim',
      }),
    },
  ]

  for (const c of cards) {
    await page.setContent(c.html, { waitUntil: 'load' })
    await page.screenshot({ path: join(gfxDir, c.file) })
    console.log('✓ rendered', c.file)
  }

  // 2. Render Transparent Lower-Third Overlay PNGs
  const overlays = [
    {
      file: 'lt-s1-reach.png',
      html: lowerThirdHtml({
        tag: 'SCENARIO 01 · MI-BCI UPPER-LIMB REHAB · 实时物理仿真',
        accent: '#0ea5e9',
        title: 'BCI 运动想象伸臂 + FES 刺激 + 6 轴辅具机械臂物理抓握转移',
        detail: '置信度门控 >=72% (400ms) · 4-DOF 外骨骼按需助力 · 0.85kg 康复杯 Pad A → Pad B 测力闭环',
        pill: 'STATE 30 · FES ACTIVE',
      }),
    },
    {
      file: 'lt-s1-spasm.png',
      html: lowerThirdHtml({
        tag: 'SCENARIO 01 · SAFETY WATCHDOG · sEMG 痉挛突发保护',
        accent: '#ef4444',
        title: 'sEMG 屈肌痉挛爆发 (>=75%) → 瞬时切断 FES + 红灯柔顺卸载',
        detail: '安全看门狗毫秒级切入 State 90 · 外骨骼平稳卸荷至中立安全角 · 待肌电回落 <30% 自动恢复',
        pill: 'STATE 90 · SPASM UNLOAD',
      }),
    },
    {
      file: 'lt-s2.png',
      html: lowerThirdHtml({
        tag: 'SCENARIO 02 · BCI GAIT & BWS SUITE · 实时同步与防跌倒捕获',
        accent: '#10b981',
        title: 'BCI 步态外骨骼 × 医疗跑台反向同步 → 骨盆失衡 30ms 防跌倒急升捕获',
        detail: 'PLCopen 3 轴减重天车 + 双下肢髋/膝伺服步态曲线 + 双侧绿色安全光幕 + 78% 减重保护',
        pill: 'FALL-ARREST <= 30ms',
      }),
    },
    {
      file: 'lt-s3.png',
      html: lowerThirdHtml({
        tag: 'SCENARIO 03 · ISO-5 BCI IMPLANT STERILE CELL · 医疗自动化',
        accent: '#8b5cf6',
        title: '64 通道微电极伺服阻抗质检 → UV-C 254nm 灭菌 → 零误放行隔离分拣 + 医院 AGV',
        detail: '双物理属性光电验证 (impedancePass & sterile) · 故障载具气动分拣至红色隔离线 · 洁净 AGV 配送',
        pill: 'ISO-13485 ZERO LEAK',
      }),
    },
    {
      file: 'lt-s4.png',
      html: lowerThirdHtml({
        tag: 'LIVE INTERACTION · NEUROTWIN COCKPIT × OIP 3D EDITOR',
        accent: '#38bdf8',
        title: 'NeuroTwin BCI 实时临床控制台（EEG/sEMG 波形注入）与 OIP 3D 编辑器实机联动',
        detail: '纯 Node.js WebSocket-MQTT 3.1.1 代理 (ws://127.0.0.1:9001) · 浏览器零安装实时运行',
        pill: 'LIVE BROWSER CAPTURE',
      }),
    },
  ]

  for (const o of overlays) {
    await page.setContent(o.html, { waitUntil: 'load' })
    await page.screenshot({ path: join(gfxDir, o.file), omitBackground: true })
    console.log('✓ rendered', o.file)
  }
  await ctx.close()

  // 3. Record Live Walkthrough Video of NeuroTwin Cockpit + OIP Editor (1280x720 WebM)
  rmSync(recDir, { recursive: true, force: true })
  mkdirSync(recDir, { recursive: true })
  const recCtx = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: recDir, size: { width: 1280, height: 720 } },
  })
  const rp = await recCtx.newPage()

  // Part A: NeuroTwin BCI Clinical Cockpit (13s)
  await rp.goto('http://127.0.0.1:5178/', { waitUntil: 'networkidle' })
  await rp.waitForTimeout(2200)
  // Smooth scroll down to show the live 5-ch EEG/sEMG oscilloscope & MQTT log
  await rp.evaluate(() => window.scrollTo({ top: 430, behavior: 'smooth' }))
  await rp.waitForTimeout(1600)
  // Trigger live clinical neural events & watch waveforms + MQTT logs react live!
  await rp.evaluate(() => {
    window.injectS1Reach()
  })
  await rp.waitForTimeout(2200)
  await rp.evaluate(() => {
    window.injectS1Spasm()
  })
  await rp.waitForTimeout(2200)
  await rp.evaluate(() => {
    window.injectS2Fall()
  })
  await rp.waitForTimeout(2000)
  await rp.evaluate(() => {
    window.injectS1Recover()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  })
  await rp.waitForTimeout(1600)

  // Part B: Open OIP 3D Editor directly with Scenario 1 .oip archive (10s)
  await rp.goto('http://127.0.0.1:5173/app/?open=/medical-demos/01-bci-upper-limb-rehab.oip', {
    waitUntil: 'domcontentloaded',
  })
  await rp.waitForTimeout(2800)
  // Click any "Open" / "Import" confirmation button if OIP prompts on ?open=
  const openBtn = rp.locator('button', { hasText: /Open|Import|Load|Allow|Confirm/i }).first()
  if (await openBtn.isVisible().catch(() => false)) {
    await openBtn.click().catch(() => {})
    await rp.waitForTimeout(2600)
  }
  // Click Play button in OIP toolbar if visible so user sees live 3D editor running
  const playBtn = rp.locator('button[title*="Play" i], button[aria-label*="Play" i], button:has-text("Play")').first()
  if (await playBtn.isVisible().catch(() => false)) {
    await playBtn.click().catch(() => {})
    await rp.waitForTimeout(4500)
  } else {
    await rp.waitForTimeout(3500)
  }

  await recCtx.close()
  await browser.close()

  const webms = readdirSync(recDir).filter((f) => f.endsWith('.webm'))
  if (!webms.length) throw new Error('No recorded walkthrough webm found')
  const finalWebm = join(outBase, 'walkthrough.webm')
  renameSync(join(recDir, webms[0]), finalWebm)
  console.log('✓ recorded live walkthrough:', finalWebm)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
