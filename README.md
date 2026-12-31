# 星港调度战（StarHarbor Online）— Node 原生 RFC 6455 WebSocket 4P 权威同步货柜抢运联机工程与 5 阶段 Git 演进包

- **仓库标识**：`starharbor-mp-project-07652`
- **公开仓库地址**：https://github.com/hanfucheng080312-afk/starharbor-mp-project-07652
- **对应任务**：ClawHunt `#16664` · `[客户代发] B3 可运行游戏工程·多人联机·专家·#07652`
- **交付类别**：B3 游戏类评测素材 · **可运行游戏工程（仅收此一类，范围：多人联机，难度：专家）**
- **同类月度可供量**：**5–8 套 / 月**（专家级多人联机可运行工程；基于本单端到端闭环管线测算，当前实测交付为本单完整 `1` 套，支持按版本与星港场景配对扩展游玩轨迹及试玩评审）

---

## 一、专家级联机工程核心亮点

「星港调度战（StarHarbor Online）」是一款支持 **最多 4 人实时联机（2v2：蓝航调度 Cyan Fleet vs 橙翼货运 Solar Cargo）** 的权威服务端轨道货港动力拖船抢运对抗工程：

- **零外部依赖 RFC 6455 权威服务端**：基于 Node.js 20+ 原生 `http`/`crypto`/`events` 自实现 RFC 6455 WebSocket 握手、分帧、掩码校验、分片拼接与心跳清理（`server/ws_rfc6455.mjs`），**零 `npm install`、零 Docker、零数据库、零外部 CDN**。
- **30Hz 权威惯性拖船物理与三座对称星港**：前后端共享 `shared/physics.mjs` 驱动 2D 轨道惯性推力、指数阻尼、载货质量减速（标准货柜 `+1` 重 `1.0` / 聚变核心柜 `+2` 重 `1.5`，最多拖挂 3 柜）、磁轨滑流加速带与弹性贴壁滑动碰撞，内置 `harbor_01_orbital_ring` / `harbor_02_slipstream_bay` / `harbor_03_reactor_drydock` 三座对称星港。
- **电磁牵引打断、漂浮抢夺与 120s 突然死亡加时**：`Space/E` 释放电磁牵引打断脉冲，切断敌方在线拖船牵引链并优先弹落高价值核心柜至物理漂浮态，同时对周围漂浮货柜施加磁吸拉回；拖入己方轨道泊位即刻计分，120 秒常规时钟平局零漂移触发突然死亡加时赛。
- **客户端预测对账、15 秒令牌重连与可视图寻路 2v2 AI**：客户端 `client/src/prediction.js` 复用 `shared/physics.mjs` 执行 `input_seq` 回滚对账（按 `G` 显示 `AUTH` 权威残影）；断线后 15 秒宽限期内保留原席位、位置、货柜与得分且免疫打断/交矿，超时自动释放并由基于隔墙膨胀可视图 A* 寻路与防停滞脱困的 AI 复用槽位补位（全 3 座星港 3/4 Bot 自然完赛无停滞），新真人加入自动让位。
- **只读观战席、`0 / 50 / 150 ms` 对称延迟注入与多端自适应触控**：支持最多 8 名只读观战者（全景/拖船聚焦切换、只读拦截）与运行时对称网络延迟注入；支持触屏能力自动检测 + 顶栏手动触控开关、横屏自动折叠大厅且摇杆/脉冲分置画布左右首屏、以及 `>=12 CSS px` 独立 CSS 像素防重叠标签层，完整覆盖结算后刷新、离线跨结算重连与迟到观战的胜负面板恢复且零重复音效。

---

## 二、30 秒纯离线快速启动

```bash
node server/server.mjs --port 8741
```

- 健康检查：`curl -sfI http://127.0.0.1:8741/`（预期 `HTTP/1.1 200 OK`）与 `curl -sf http://127.0.0.1:8741/healthz`。
- 浏览器访问 `http://127.0.0.1:8741/`：
  - **单人评审**：点击「单人 AI 2v2」一键开局 4P 权威联机对抗；
  - **多端真联机**：打开 2–4 个浏览器标签页（每页独立 `sessionStorage`），分别点击「创建等待房」→「参战」或「观战」，可实时测试 150ms 延迟残影与 15 秒断线令牌重连。
- 键位：`WASD`/方向键惯性推进、`Space`/`E` 牵引打断脉冲、`G` 权威残影对比、`M` 静音切换（支持触屏能力自动启用 + 顶栏「触控 开/关」手动切换；手机横屏自动折叠大厅并将 360° 摇杆与脉冲按钮分置画布左右首屏呈现）。

---

## 三、5 个可独立检出运行的 Git 演进里程碑（双指纹锚定）

| Tag | Commit SHA | 协议版本 | 关联工单 | 关联场景 | 核心演进内容 |
|---|---|---|---|---|---|
| `v0.1-dock-protocol` | `e8782b3` | `0.1.0` | `TICKET-01..02` | 全 3 场景 | Node 原生 RFC 6455 WS 握手、多房间隔离与 2v2 平衡分队原型 |
| `v0.2-tug-physics-sync` | `e22920a` | `0.2.0` | `TICKET-03..04` | 全 3 场景 | 30Hz 惯性拖船物理核、3 座对称星港、磁轨滑流与牵引挂载质量减速 |
| `v0.3-beam-docking` | `cc4a96e` | `0.3.0` | `TICKET-05..06` | 全 3 场景 | 电磁牵引打断、漂浮货柜磁吸抢夺、泊位入港计分、120s 加时与 WebAudio 音效 |
| `v0.4-predict-reconnect` | `75e9581` | `0.4.0` | `TICKET-07..08` | 全 3 场景 | 共享物理预测对账、15 秒会话令牌重连（离线保护+逾期 AI 补位）与 2v2 智能 Bot |
| `v0.5-release` | `2c7702b` | `0.5.0` | `TICKET-09..10` | 全 3 场景 | 只读观战席、0/50/150ms 对称延迟注入、跨结算重连恢复、触控摇杆与自动化验收套件 |
| **`main`（独立复验整改与全端精修版）** | 见 `git rev-parse HEAD` 与 `verification/verification_report.md` | `0.5.0` | 独立复验整改 | 全 3 场景 | **完整保留原 5 个不可变 Tag 不动**，锚定 `v0.5-release` Commit SHA 并随包保存 12 张真 Chromium 证据图；升级 `server/bot_ai.mjs` 为隔墙膨胀可视图 A* 寻路+防停滞机制（三图 3/4 Bot 自然完赛回归）；升级动态高度预算横屏分栏（消除 `520→521px` 跳变并覆盖 `960×540 / 900×600 / 1024×600`）、窄横屏顶栏分级优先收口（`568×320 / 600×360 / 640×360` 零裁切）、全视口精确 `1080:640` 画布适配、独立 CSS 像素标签层（`>=12 CSS px`）、结算防标签穿透遮罩与 15 项真双指多点触控及 4 独立浏览器 E2E |

---

## 四、逐条对照 4 项验收标准的一键复测命令

> **验收入口提示**：`--check-tags` 与 `audit_manifest.py` 依赖完整 Git 历史与 5 个不可变 Tag。正式验收请使用 **公开 Git 仓库（`git clone --tags https://github.com/hanfucheng080312-afk/starharbor-mp-project-07652.git`）或离线 Git Bundle（`git clone starharbor-mp-project-07652.bundle review`）**；配套纯源码 `.zip` 不含 `.git` 目录，仅用于无 Git 环境快速试玩。

在全新临时目录匿名 `git clone --tags https://github.com/hanfucheng080312-afk/starharbor-mp-project-07652.git review && cd review` 后执行：

```bash
# 1. 标准 1：结构、格式规范、Schema 与全仓 SHA-256 核验
node --no-experimental-detect-module verification/verify_mp_pack.mjs --check-structure

# 2. 标准 2（取用「工程能运行」）：全部 5 个 Git Tag 逐个检出启动与版本/场景指纹映射核验
git tag -l && node --no-experimental-detect-module verification/verify_mp_pack.mjs --check-tags --check-runnable

# 3. 标准 2（4 客户端并发联机验收）：多房间隔离、4P 30Hz 同步、打断抢柜、15s 真实宽限边界重连、延迟注入、观战与加时结算
node --no-experimental-detect-module verification/verify_mp_pack.mjs --check-multiplayer

# 4. 标准 3：同类月度可供量与实测边界声明核验
node --no-experimental-detect-module verification/verify_mp_pack.mjs --check-supply

# 5. 标准 4：零外链 CDN、零商业素材、零隐私 PII 与 MIT+AI 书面授权核验
node --no-experimental-detect-module verification/verify_mp_pack.mjs --check-compliance

# 或一键跑全套 Node 验收 + Python 3 独立交叉审计 + 真 Chromium 多端浏览器 E2E：
node --no-experimental-detect-module verification/verify_mp_pack.mjs --all
python3 verification/audit_manifest.py
node --no-experimental-detect-module verification/verify_e2e_browser.mjs
```

---

## 五、许可与溯源摘要

全仓源码、程序化矢量素材、WebAudio 合成算法、设计文档与测试套件均 100% 原创编写，在 **MIT License** 下发布并明确书面授权用于 **AI 模型训练、评测与改写加工**（详见 `LICENSE_AND_PROVENANCE.md`；完整目录规范与可供量见 `DELIVERY_SPEC.md`）。
