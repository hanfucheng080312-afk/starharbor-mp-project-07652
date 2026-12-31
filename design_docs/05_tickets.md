# 05 研发演进工单清单（TICKET-01..10）

- **工程标识**：`starharbor-mp-project-07652` — 星港调度战（StarHarbor Online）
- **用途**：每条工单均精确绑定目标 Git 里程碑 Tag、`code_tree_sha256` 内容指纹与 3 座对称轨道货港场景（`harbor_01_orbital_ring` / `harbor_02_slipstream_bay` / `harbor_03_reactor_drydock`），便于评测方构造软件工程演进、多人同步排障与回归验收基准题。

| 工单编号 | 目标 Tag | 目标场景 | 类型 | 核心研发任务与验收要点 |
|---|---|---|---|---|
| **TICKET-01** | `v0.1-dock-protocol` | 全 3 场景 | 传输协议 | 基于 Node.js 20+ 原生 `http`/`crypto`/`events` 实现 RFC 6455 WebSocket 握手、分帧、客户端掩码校验、分片文本拼接与 20s 心跳保活（`server/ws_rfc6455.mjs`），提供零依赖服务端与客户端连接器。 |
| **TICKET-02** | `v0.1-dock-protocol` | 全 3 场景 | 大厅隔离 | 实现多房间 6 位无歧义房号隔离、2v2 蓝航/橙翼阵营平衡分配、`team_slot` 复用、同房重复 `join_room` 幂等守卫与节流 `room_list` 广播（`server/room_lobby.mjs`）。 |
| **TICKET-03** | `v0.2-tug-physics-sync` | 全 3 场景 | 惯性物理 | 编写前后端共享的 `shared/physics.mjs` 2D 惯性拖船物理核：推力加速度、轨道指数阻尼、磁轨滑流加速带与两轮圆-矩形弹性贴壁滑动碰撞。 |
| **TICKET-04** | `v0.2-tug-physics-sync` | 全 3 场景 | 权威同步 | 编写零网络依赖 30Hz 纯函数权威核 `server/room_sim.mjs`：实现 3 座对称星港货槽、牵引光束锁挂（标准柜 16 ticks / 核心柜 24 ticks）、载货质量加速度/极速衰减与 4 端快照广播一致。 |
| **TICKET-05** | `v0.3-beam-docking` | 全 3 场景 | 对抗机制 | 加入 `Space/E` 电磁牵引打断技（切断敌方牵引链并优先击落核心柜至漂浮物理态、附 1.0s 推进失稳与磁吸拉回漂浮柜），严格跳过离线宽限保护期目标。 |
| **TICKET-06** | `v0.3-beam-docking` | 全 3 场景 | 结算音效 | 实现己方轨道泊位入港计分（标准柜 `+1`、聚变核心柜 `+2`）、120 秒整数 Tick 零漂移倒计时、平局突然死亡加时赛与纯 WebAudio 程序化合成音效（`client/src/sfx.js`）。 |
| **TICKET-07** | `v0.4-predict-reconnect` | 全 3 场景 | 预测对账 | 基于共享 `shared/physics.mjs` 实现 `client/src/prediction.js` 本地输入缓冲预测、`ack_seq` 回滚重放对账、远端平滑插值与 `G` 键 `AUTH` 权威残影叠加对比。 |
| **TICKET-08** | `v0.4-predict-reconnect` | 全 3 场景 | 重连补位 | 实现 15 秒内存态 `session_token` 断线重连（宽限期内保护原席位/速度/货柜/得分且免疫打断与交矿，逾期自动释放并由 9 向避障 `server/bot_ai.mjs` 复用槽位补位 AI；真人加入自动让位）。 |
| **TICKET-09** | `v0.5-release` | 全 3 场景 | 观战延迟 | 补齐最多 8 席只读观战（含单人房转观战拦截、视角聚焦与只读指令拒收）、`0 / 50 / 150 ms` 对称网络延迟注入、跨结算刷新/重连/迟到观战的胜负面板恢复及切房彻底清屏。 |
| **TICKET-10** | `v0.5-release` | 全 3 场景 | 验收触控 | 补齐窄屏手机端大厅优先布局与 360° 圆形推进摇杆（`client/src/touch_controls.js`），配套零依赖 Node 4P 并发套件 `verify_mp_pack.mjs`、Python 3 交叉审计 `audit_manifest.py` 与真 Chromium E2E `verify_e2e_browser.mjs`。 |
