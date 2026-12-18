# NeuroTwin BCI × Open Industry Project — 脑机接口与康复医疗 3D 数字孪生仿真平台

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Clinical Tests](https://img.shields.io/badge/Clinical%20Tests-6%2F6%20Passed-10b981.svg)](#4-全量自动化临床与安全验证)
[![Sim Speed](https://img.shields.io/badge/Headless%20Sim-272x%20Real--Time-0ea5e9.svg)](#4-全量自动化临床与安全验证)
[![Custom Medical Parts](https://img.shields.io/badge/Medical%20SDK%20Parts-9%20Custom%203D%20Devices-8b5cf6.svg)](#3-原创医疗与脑机-3d-硬件部件库)

基于开源工业数字孪生引擎 **[Open Industry Project](OIP_UPSTREAM_README.md)**（TypeScript + Three.js + Jolt 3D 物理 + 内置 IEC 61131-3 ST / PLCopen Motion WASM 控制内核）深度定制的 **脑机接口（BCI）与康复医疗数字孪生仿真套件**。

本仓库开箱即用，完整包含：
- **9 个原创医学/BCI 3D 硬件部件**（`@oip/part-sdk` 声明式关节伺服、Jolt 物理测力 `loadCell`、光学区域、状态灯效、实时 3D 临床监护屏）
- **3 套闭环医学仿真工程**（含完整 IEC 61131-3 ST 临床安全控制程序、6 组全自动无头物理测试、一键可加载 `.oip` 工程归档）
- **NeuroTwin BCI 实时临床控制台 + 零依赖纯 Node.js MQTT 3.1.1 over WebSocket 代理**（5 导 EEG Mu/Beta ERD & sEMG 示波器 + 一键注入临床脑电/痉挛/跌倒/阻抗故障事件）
- **全套高清 1280×720 演示视频**（总片 + 3 大场景独立演示 + 实机控制台与 3D 编辑器录屏）

---

## 1. 全套演示视频（`demos/videos/`）

| 视频文件 | 内容说明 |
| :--- | :--- |
| [**`00-neurotwin-bci-master-showcase.mp4`**](demos/videos/00-neurotwin-bci-master-showcase.mp4) | **完整总展示片（2分02秒, 1280×720@24fps）**：片头 + 3 大医学 3D 场景 + 实机控制台与 OIP 编辑器联动 + 验证成绩单 |
| [`01-bci-upper-limb-rehab-demo.mp4`](demos/videos/01-bci-upper-limb-rehab-demo.mp4) | **场景一独立演示**：MI-BCI 上肢外骨骼按需助力伸臂 + FES 刺激 + 6 轴辅具机械臂实测抓握转移 + sEMG 痉挛突发红灯卸载 |
| [`02-bci-gait-rehab-suite-demo.mp4`](demos/videos/02-bci-gait-rehab-suite-demo.mp4) | **场景二独立演示**：BCI 减重步态外骨骼与医疗跑台反向同步 → 骨盆失衡 30ms 内触发跑台急停与 BWS 减重急升防跌倒捕获 |
| [`03-bci-implant-sterile-cell-demo.mp4`](demos/videos/03-bci-implant-sterile-cell-demo.mp4) | **场景三独立演示**：ISO-5 BCI 植入体 64 通道伺服阻抗质检 → UV-C 254nm 灭菌 → 故障件气动隔离分拣 + 医院洁净 AGV 配送 |
| [`04-live-cockpit-and-oip-editor-demo.mp4`](demos/videos/04-live-cockpit-and-oip-editor-demo.mp4) | **实时控制台与编辑器录屏**：NeuroTwin 5 导 EEG/sEMG 波形与临床事件注入 + OIP 浏览器 3D 编辑器一键加载实跑 |

---

## 2. 三大医学仿真场景实拍

### 场景一：BCI 上肢神经康复外骨骼与功能性 ADL 辅具工作站 (`01-bci-upper-limb-rehab`)
- 64 导运动想象脑电解码器 + 400ms 置信度门控（>=72%）+ 按需助力（AAN）4-DOF 上肢外骨骼 + 蓝光 FES 电极环
- 双 Jolt 物理 `loadCell` 测力 ADL 康复桌 + 缩比 6 轴协作辅具机械臂物理抓握 0.85kg 加重康复杯（Pad A ↔ Pad B）
- **临床安全看门狗**：检测前臂屈肌 sEMG 痉挛 >=75% 立即切断 FES、切入柔顺安全卸载并点亮红灯告警

| 运动想象伸臂 + FES 刺激 + 机械臂抓握转移 | sEMG 痉挛突发安全卸载（红灯告警） |
| :---: | :---: |
| ![场景一正常康复训练](demos/screenshots/01-bci-upper-limb-rehab-active.png) | ![场景一痉挛安全卸载](demos/screenshots/01-bci-upper-limb-rehab-spasm.png) |

### 场景二：BCI 减重步态外骨骼与动态防跌倒平衡康复套件 (`02-bci-gait-rehab-suite`)
- 天花板 3 轴 PLCopen `MC_MoveAbsolute` 减重悬吊天车 + 医疗跑台速度反向同步 + 双下肢 5 伺服外骨骼步态相位控制 + 踝背屈 FES
- 双侧绿色光学安全光幕 + 治疗师观察平台 + 骨盆摇摆光学监测塔
- **30ms 防跌倒捕获**：骨盆摇摆 >65mm 即刻急停跑台、拉升 BWS 减重至 78%（+0.38m）并锁定步态关节

| BCI 步行同步训练（双下肢步态 + 跑台同步） | 骨盆失衡 30ms 防跌倒捕获（BWS 急升 + 红灯锁止） |
| :---: | :---: |
| ![场景二步态康复训练](demos/screenshots/02-bci-gait-rehab-walk.png) | ![场景二防跌倒捕获](demos/screenshots/02-bci-gait-rehab-fallcatch.png) |

### 场景三：ISO-5 BCI 神经植入体无菌质检、UV-C 灭菌与医院 AGV 产线 (`03-bci-implant-sterile-cell`)
- 携带 ISO-13485 追溯属性（`sterile` / `impedancePass` / `code`）的 64 通道微电极植入体无菌载具
- 伺服下压式 1kHz 阻抗质检门 → 254nm UV-C 紫光剂量积分灭菌隧道 → 上游双物理属性光电验证 + 延时气动隔离分拣 + 医院洁净 AGV 自动配送

![场景三 ISO-5 无菌 BCI 植入体产线](demos/screenshots/03-bci-implant-sterile-qc.png)

---

## 3. 原创医疗与脑机 3D 硬件部件库（`medical-sim/parts/`）

| 部件 ID | 路径 | 核心能力 |
| :--- | :--- | :--- |
| `med.bci-eeg-station` | [`medical-sim/parts/bci-eeg-station`](medical-sim/parts/bci-eeg-station/part.js) | 64导脑电解码车 + 患者座椅 + 5通道皮层光环 + MQTT 实时覆写 |
| `med.upper-limb-exo` | [`medical-sim/parts/upper-limb-exo`](medical-sim/parts/upper-limb-exo/part.js) | 4-DOF 伺服上肢外骨骼 + 蓝光 FES 刺激环 + 实时 ROM 监护屏 |
| `med.rehab-target-table` | [`medical-sim/parts/rehab-target-table`](medical-sim/parts/rehab-target-table/part.js) | 双 Jolt 物理 `loadCell` 测力 ADL 康复桌 + 3 组视觉生物反馈引导环 |
| `med.therapy-peg` | [`medical-sim/parts/therapy-peg`](medical-sim/parts/therapy-peg/part.js) | 0.85kg 加重 ADL 抓握训练杯（真实动态刚体） |
| `med.bws-gait-trainer` | [`medical-sim/parts/bws-gait-trainer`](medical-sim/parts/bws-gait-trainer/part.js) | 5 伺服双下肢减重步态外骨骼（BWS 垂直伺服 + 左右髋/膝步态伺服） |
| `med.neural-gait-console` | [`medical-sim/parts/neural-gait-console`](medical-sim/parts/neural-gait-console/part.js) | 步态 MI-BCI 与骨盆摇摆监测塔（含跌倒扰动测试协议 + MQTT 覆写） |
| `med.implant-tray` | [`medical-sim/parts/implant-tray`](medical-sim/parts/implant-tray/part.js) | 64 通道 BCI 神经植入体无菌载具（携带可追溯物理属性） |
| `med.impedance-tester` | [`medical-sim/parts/impedance-tester`](medical-sim/parts/impedance-tester/part.js) | 伺服下压式微电极 1kHz 阻抗质检门（自动写入 `impedancePass` 属性） |
| `med.uvc-sterilizer` | [`medical-sim/parts/uvc-sterilizer`](medical-sim/parts/uvc-sterilizer/part.js) | ISO-5 254nm UV-C 紫光灭菌隧道（剂量积分 mJ/cm² 并写入 `sterile`） |

---

## 4. 全量自动化临床与安全验证

```powershell
# 一键复跑全部 3 大医学仿真场景的 6 组无头物理 + PLC 自动化验证测试
npm run test-project -- medical-sim/projects/01-bci-upper-limb-rehab
npm run test-project -- medical-sim/projects/02-bci-gait-rehab-suite
npm run test-project -- medical-sim/projects/03-bci-implant-sterile-cell
```

| 场景工程 | 测试用例 | 仿真时长 | 加速比 | 物理异常 (`flow facts`) | 结果 |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `01-bci-upper-limb-rehab` | `clinical-bci-rehab.test.json` | 36s | **166.7×** | `none` | PASS |
| `01-bci-upper-limb-rehab` | `spasm-safety-unload.test.json` | 14s | **205.9×** | `none` | PASS |
| `02-bci-gait-rehab-suite` | `gait-bci-session.test.json` | 34s | **272.0×** | `none` | PASS |
| `02-bci-gait-rehab-suite` | `fall-arrest-mqtt.test.json` | 14s | **87.0×** | `none` | PASS |
| `03-bci-implant-sterile-cell` | `sterile-qc-flow.test.json` | 55s | **227.3×** | `none` | PASS |
| `03-bci-implant-sterile-cell` | `mqtt-fault-quarantine.test.json` | 26s | **115.0×** | `none` | PASS |

---

## 5. 本地一键部署与启动（需 Node.js >= 24）

```powershell
git clone https://github.com/ccbili30-collab/oip-medical-bci-sim.git
cd oip-medical-bci-sim
npm ci
.\medical-sim\start-medical-demo.ps1
```

启动后访问：
- **NeuroTwin BCI 临床控制台**：`http://127.0.0.1:5178/`
- **OIP 3D 仿真编辑器**：`http://127.0.0.1:5173/app/`
- **内置 MQTT-WS 脑机代理**：`ws://127.0.0.1:9001`

---

## License & Attribution

本项目基于 MIT 协议开源，核心仿真引擎来自 [Open Industry Project](https://github.com/Open-Industry-Project/Open-Industry-Project)（原始文档保留于 [`OIP_UPSTREAM_README.md`](OIP_UPSTREAM_README.md)），所有医学/BCI 定制部件、场景、PLC 控制程序、控制台与演示媒体均在 MIT 协议下开放复用。
