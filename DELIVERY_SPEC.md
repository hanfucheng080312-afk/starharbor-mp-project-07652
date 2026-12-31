# 交付结构、文件格式规范与同类可供量说明（DELIVERY_SPEC）

- **工程标识**：`starharbor-mp-project-07652` — 星港调度战（StarHarbor Online）
- **对应任务**：ClawHunt `#16664` · `[客户代发] B3 可运行游戏工程·多人联机·专家·#07652`
- **资产类别**：B3 游戏类评测素材 · **可运行游戏工程（本单仅收此一类，范围：多人联机，难度：专家）**
- **运行依赖**：仅需 **Node.js 20+**（原生内置模块 `http`/`crypto`/`events`/`fs`）+ **`git`** + 现代浏览器；**零 `npm install`、零 Docker、零数据库、零外部 CDN**，支持纯离线完整运行与多客户端并发复测。
- **正式验收入口与压缩包边界**：正式验收请使用 **公开 Git 仓库（`git clone --tags`）** 或同提交导出的 **完整 Git Bundle（`starharbor-mp-project-07652.bundle`）** 以完整保留 5 个可检出 Tag 历史；配套纯源码 `.zip` 不含 `.git` 目录，仅用于免 Git 环境快速启动试玩（`node server/server.mjs --port 8741`）。
- **可选扩展复测**：Python 3 标准库（`verification/audit_manifest.py`）与本地 Chromium/Playwright（`verification/verify_e2e_browser.mjs`）。

---

## 一、仓库目录结构

```text
starharbor-mp-project-07652/
├── README.md                              # 总览、30 秒启动、5 里程碑清单与 4 项验收复测命令
├── DELIVERY_SPEC.md                       # 本文档：目录树、逐扩展名格式规范、演进历史与可供量说明
├── LICENSE_AND_PROVENANCE.md              # MIT 许可、AI 训练/评测/改写书面授权与逐文件原创台账
├── package.json                           # 严格 ESM 声明（"type": "module"）与校验脚本入口
├── assets/                                # 100% 原创程序化矢量素材（零外部版权/零外链）
│   ├── emblem_cyan.svg                    # 蓝航调度（Cyan Fleet）阵营徽章 SVG
│   ├── emblem_solar.svg                   # 橙翼货运（Solar Cargo）阵营徽章 SVG
│   ├── cargo_pod.svg                      # 高能轨道货柜图标 SVG
│   └── harbor_blueprint.svg               # 三座对称星港拓扑蓝图 SVG
├── shared/                                # 前后端共享纯函数模块（零 DOM / 零网络依赖）
│   ├── constants.mjs                      # 协议消息常量、SIM_CONFIG 数值表、3 座星港定义与确定性 PRNG
│   └── physics.mjs                        # 2D 惯性拖船动力学、载货质量减速、磁轨滑流与圆-矩形弹性碰撞核
├── server/                                # 零外部依赖 Node 20+ 权威联机服务端
│   ├── ws_rfc6455.mjs                     # RFC 6455 WebSocket 服务端/客户端握手、分帧、掩码与心跳实现
│   ├── room_sim.mjs                       # 30Hz 纯函数权威世界模拟核（牵引挂载/打断弹落/磁吸/泊位计分/加时）
│   ├── bot_ai.mjs                         # 隔墙膨胀可视图 A* 寻路、队友分散与防停滞 2v2 拖船补位 AI
│   ├── room_lobby.mjs                     # 多房间隔离、2v2 平衡分队、15s 令牌重连、观战席与对称延迟注入
│   └── server.mjs                         # HTTP 静态托管 + /healthz + /ws 升级与完整 CLI 参数
├── client/                                # 零外链原生 HTML5 Canvas 2D + ES2022 + WebAudio 客户端
│   ├── index.html                         # 大厅、观战条、延迟注入、星港画布、结算层与移动端触控结构
│   ├── styles/starharbor.css              # WCAG AA 高对比深空星港响应式样式（1440/1280/1024/844×390/390×844/360×800）
│   └── src/
│       ├── prediction.js                  # 基于 shared/physics.mjs 的客户端本地预测、回滚对账与远端插值
│       ├── renderer.js                    # 60fps Canvas 2D 渲染器 + 独立 >=12 CSS px 防重叠标签覆盖层
│       ├── sfx.js                         # 纯 WebAudio API 程序化合成音效引擎
│       ├── touch_controls.js              # 移动端/触屏 360° 模拟推进摇杆与牵引打断按钮
│       └── app.js                         # WS 状态机、sessionStorage 重连令牌、跨结算恢复与 E2E 只读遥测
├── design_docs/                           # 完整协议规范、状态机、平衡表、JSON Schema 与研发工单
│   ├── 01_protocol_spec.md                # RFC 6455 传输层与多房间 2v2 协议规范
│   ├── 02_state_machine_and_sync.md       # 房间生命周期状态机与 30Hz 惯性权威同步管线
│   ├── 03_balance_and_harbors.md          # 数值平衡表与三座对称星港场景说明
│   ├── 04_reconnect_prediction.md         # 共享物理预测对账、15 秒令牌重连与逾期 AI 补位规范
│   ├── 05_tickets.md                      # 研发演进工单 TICKET-01..10（绑定 Tag、指纹与星港场景）
│   ├── 06_protocol_schema.json            # JSON Schema Draft 2020-12 完整 25 帧协议 Schema
│   └── 07_version_scene_map.json          # 5 个 Git Tag 与 commit_sha / code_tree_sha256 / 场景机器映射表
└── verification/                          # 自动化结构/版本/多客户端并发/合规校验与真浏览器 E2E 证据
    ├── verify_mp_pack.mjs                 # 核心零依赖 Node 验收套件（--check-* / --all）
    ├── audit_manifest.py                  # Python 3 标准库独立交叉审计脚本（SHA-256 / Schema / 脱敏）
    ├── verify_e2e_browser.mjs             # 随包真无头 Chromium 4 客户端联机、横竖屏与平板触控 E2E 脚本（15 项断言）
    ├── sha256_manifest.json               # 全仓文件 SHA-256 校验清单
    ├── evidence/                          # 真浏览器实跑输出（JSON 报告与原始 PNG 实渲截图）
    └── verification_report.md             # 洁净临时目录匿名 git clone --tags 复测原始日志
```

---

## 二、逐扩展名文件格式规范

| 扩展名 | 编码与标准 | 所在目录 | 规范与用途说明 |
|---|---|---|---|
| `.mjs` | UTF-8 · ES2022 Modules（严格 ESM） | `shared/`、`server/`、`verification/` | Node.js 20+ 原生标准库模块；通过 `node --no-experimental-detect-module` 严格复测 |
| `.js` | UTF-8 · ES2022 Browser Modules | `client/src/` | 纯原生浏览器端 ES 模块，零打包器、零外部 CDN、零第三方前端框架 |
| `.html` | UTF-8 · HTML5 | `client/index.html` | 单页语义入口，支持桌面键盘与移动端 360° 触控摇杆，零外域资源 |
| `.css` | UTF-8 · CSS3 Custom Properties | `client/styles/` | WCAG AA 高对比度样式（主按钮 `5.93:1`、参战按钮 `7.31:1`），多断点及横屏首屏触控零溢出 |
| `.json` | UTF-8 · RFC 8259 JSON（2 空格缩进） | 根目录、`design_docs/`、`verification/` | 25 帧协议 JSON Schema、5 版本场景双指纹表、全仓 SHA-256 清单与 E2E 实测 JSON |
| `.svg` | UTF-8 · W3C SVG 1.1（纯矢量无外链） | `assets/` | 100% 原创程序化矢量徽章、货柜图标与三座星港拓扑蓝图 |
| `.md` | UTF-8 · GitHub Flavored Markdown | 根目录、`design_docs/`、`verification/` | 交付说明、协议设计草案、研发工单 `TICKET-01..10`、溯源授权声明与洁净复测报告 |
| `.py` | UTF-8 · Python 3.10+ 标准库 | `verification/audit_manifest.py` | 零第三方依赖 Python 3 独立交叉审计脚本，异构运行时校验哈希、Schema 与零外链合规 |
| `.png` | 无损 24/32-bit PNG（仅证据目录） | `verification/evidence/screenshots/` | 真无头 Chromium 实渲染的多端联机、150ms 残影、观战席、断线重连与手机竖屏抽检图 |

---

## 三、5 个可独立检出运行的 Git 演进里程碑（双锚定说明）

全部 5 个里程碑均通过真实渐进开发提交沉淀，并以 **`tag^{commit}`（Git Commit SHA-1）+ `code_tree_sha256`（`server/` + `client/` + `shared/` + `assets/` 排序内容指纹）** 双重锚定（精确机器映射见 `design_docs/07_version_scene_map.json`）：

1. **`v0.1-dock-protocol`**：Node 原生 RFC 6455 WebSocket 握手分帧、多房间隔离与 2v2 蓝橙平衡分队大厅（`TICKET-01..02`）。
2. **`v0.2-tug-physics-sync`**：30Hz 纯函数权威拖船惯性物理、3 座星港对称地图、磁轨滑流与牵引货柜质量减速（`TICKET-03..04`）。
3. **`v0.3-beam-docking`**：电磁牵引打断技、货柜弹落与磁吸抢夺、泊位入港计分、120 秒零漂移突然死亡加时赛与 WebAudio 音效（`TICKET-05..06`）。
4. **`v0.4-predict-reconnect`**：共享 `shared/physics.mjs` 客户端预测对账、15 秒会话令牌断线重连（离线保护 + 逾期 AI 补位）与 2v2 智能 Bot（`TICKET-07..08`）。
5. **`v0.5-release`（`2c7702b`）**：只读观战席、`0 / 50 / 150 ms` 对称延迟注入、跨结算刷新/重连/观战面板恢复、移动端 360° 摇杆与完整 Node + Python + 真浏览器 E2E 验收套件（`TICKET-09..10`）。
6. **`main` 独立复验整改与全端精修版（原 5 个 Tag 纹丝不动）**：在 `v0.5-release` 之上追加提交，精确锚定 `v0.5-release` Commit SHA 并随包保存 12 张真无头 Chromium 实渲截图与 `e2e_run_result.json`：
   - **三图 AI 寻路修复与自然完赛回归**：`server/bot_ai.mjs` 升级为基于隔墙膨胀可视图的 A* 寻路 + 队友防叠聚 + 确定性停滞脱困，彻底解决 01/03 地图 Bot 隔墙停滞问题，并在 `verify_mp_pack.mjs` 中固化全 3 图（4-AI 与 1 挂机+3-AI）自然取货、交货、完赛与连续停滞上限回归校验（同步将原 `overtime_120s_closure` 更正为准确的 `overtime_sudden_death_branch`）。
   - **全视口动态横竖屏布局、窄横屏顶栏收口与真双指多点触控 E2E**：以触屏能力检测 + 顶栏「触控 开/关」手动切换取代单一 980px 断点，并以动态高度预算取代固定 `520px` 媒体查询，消除 `960×520 → 960×521` 突变并完整覆盖 `960×540 / 900×600 / 1024×600 / 844×390 / 640×360 / 600×360 / 568×320` 首屏左右分置触控与精确 `1080:640` 画布比例；窄横屏顶栏按优先级收起次要状态以保证比分、音效、触控与大厅按钮严格落于视口内；`1024×768` 触控平板单行顶栏+无裁切房间列表+2v2 席位完整呈现；船名/货柜数/泊位标改为独立 CSS 像素层（`>=12 CSS px`、显式纵向汉字栈与确定性防重叠错开）并在结算遮罩开启时统一淡化防穿透；`verify_e2e_browser.mjs` 扩展至 15 项断言（含 CDP 真实双指多点触控 `pointerType=touch`、8 组横屏矩阵与顶栏边界回归及 4 独立浏览器真联机）。

任意历史里程碑单机检出与启动：

```bash
git checkout <tag>
node server/server.mjs --port 8741
# 浏览器打开 2–4 个标签页访问 http://127.0.0.1:8741/ 即可实时联机，或点击「单人 AI 2v2」一键体验
```

---

## 四、同类材料月度可供量与实测范围边界

| 维度 | 说明 |
|---|---|
| **已验单套交付（本单实测范围）** | 本单已完成并全链路验证 **`1` 套** 专家级多人联机可运行游戏工程（`starharbor-mp-project-07652`，含 5 个可独立运行 Git Tag、3 座对称星港场景、10 条演进工单、Node 4 客户端并发压测与真 Chromium 多端 E2E）。 |
| **同类月度可供量估算** | **5–8 套 / 月**（专家级多人联机可运行游戏工程；覆盖权威惯性物理对抗、协作调度、实时策略同步、状态机回合/卡牌联机等方向）。 |
| **产能估算依据与透明边界** | 上述 `5–8 套/月` 系基于本单端到端闭环管线（协议设计 → 5 阶段真实演进开发 → 4 端并发与真实 15s 边界压测 → 真浏览器 E2E 与洁净复测）的**单套实测工时推算产能**，而非预存成品库存；单套标准交付周期为 **36–48 小时**。 |
| **跨类别配对供应能力** | 每套可运行多人联机工程均可按指定 `git tag` + `harbor_id` 选配扩展交付：**（1）三要素逐帧对齐游玩轨迹**（画面 + 操作 JSONL + 权威状态 JSONL）与 **（2）版本场景定向试玩评审及可复现 Bug 工单包**，支持评测方统一底座构建多模态与代码评测集。 |
