# 04 客户端预测对账、15 秒令牌重连与 AI 补位规范

- **起始里程碑**：`v0.4-predict-reconnect`
- **对应工单**：`TICKET-07`（共享 `shared/physics.mjs` 客户端预测与回滚对账）、`TICKET-08`（15 秒会话令牌断线重连、离线宽限免疫与逾期 AI 自动补位）

---

## 一、共享物理核预测与 `input_seq` 回滚对账

1. **同源物理函数**：客户端 `client/src/prediction.js` 与权威服务端 `server/room_sim.mjs` 直接引用同一份 `shared/physics.mjs`（`stepTugKinematics`），惯性推力、轨道阻尼、载货质量减速与滑流加速参数严格一致。
2. **输入队列与对账**：
   - 客户端以 30Hz 发送递增 `seq` 的 `player_input`，本地立即执行一步 `stepTugKinematics` 并缓存至 `pendingInputs`；
   - 收到服务端 `snapshot` 后，清除所有 `seq <= players[self].ack_seq` 的已确认帧，从权威状态重放剩余未确认输入；
   - 残差 `< 0.5 px` 直接采用、`0.5–75 px` 采用 `0.42` 平滑收敛、`> 75 px` 立即硬纠偏；按 `G` 键可在画布实时叠加绿色虚线 `AUTH` 权威残影进行可视化对比。

---

## 二、15 秒会话令牌断线重连与状态机

1. **令牌生命周期**：真人玩家进房时服务端经 `crypto.randomBytes(16)` 生成内存态 `session_token`（客户端存入当前标签页 `sessionStorage`，不落盘、不跨标签冲突）。
2. **离线宽限保护期（默认 `15,000 ms`）**：
   - 对局进行中或已结算时连接异常断开，不立即剔除席位，标记 `connected = false` 并启动 `15s` 宽限计时器；
   - 宽限期内拖船停船受保护：免疫敌方牵引打断技与泊位交矿（避免断线期间白丢货柜），且 **不提前用 AI 顶替**；
   - 宽限期内凭 `reconnect { session_token, room_code }` 回连：取消计时器，100% 恢复原 `player_id`、`team`、`team_slot`、位置、货柜与得分，下发 `reconnected` 与不含旧事件的补帧快照（`includeEvents: false`）。
3. **宽限逾期处理与 AI 补位**：
   - 超过 15 秒未回连触发 `_expireDisconnectedMember`：释放席位与令牌，必要时迁移房主；
   - 若房内已无任何真人（在线或宽限中），自动停止 30Hz 循环并销毁房间释放资源；
   - 若仍有真人、对局进行中且开启 `fill_bots`，立即调用 `_syncBots` 复用空出的 `team_slot` 补位 AI 拖船维持 2v2（新真人加入时 AI 自动让位）。
