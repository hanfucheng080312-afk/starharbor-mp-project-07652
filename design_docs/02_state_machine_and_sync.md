# 02 房间状态机与 30Hz 权威同步管线（State Machine & Sync）

- **起始里程碑**：`v0.2-tug-physics-sync`（`v0.3–v0.5` 扩展结算、重连与观战）
- **对应工单**：`TICKET-03`（30Hz 纯函数惯性拖船物理核）、`TICKET-04`（货柜牵引挂载质量减速与 4 端快照广播一致）

---

## 一、房间生命周期状态机

```mermaid
stateDiagram-v2
  [*] --> lobby: create_room
  lobby --> playing: start_match / auto_start
  playing --> playing: 30Hz stepSim + snapshot
  playing --> overtime: ticksLeft == 0 && scores.cyan == scores.solar
  overtime --> finished: next berth_docked point
  playing --> finished: score >= target_score || (ticksLeft == 0 && scores differ)
  finished --> playing: rematch (match_epoch + 1)
  lobby --> [*]: last human leaves
  playing --> [*]: last human expires grace / leaves
  finished --> [*]: last human leaves
```

---

## 二、30Hz 固定步长权威惯性同步管线

1. **纯函数隔离**：`server/room_sim.mjs` 与 `shared/physics.mjs` 零网络、零 DOM 依赖，固定步长 `dt = 1/30 s`（`33.33 ms`），支持离线确定性种子压测。
2. **拖船惯性动力学（`stepTugKinematics`）**：
   - 输入向量 `(ax, ay)` 经单位化后施加推力 `a = (TUG_THRUST / effectiveMass) * thrustScale`，其中 `effectiveMass = 1 + carriedWeight * 0.32`；
   - 进入星港磁轨滑流（`slipstreams`）叠加定向加速 `+380 / sqrt(mass)`，允许最高 `1.32x` 滑流超速；
   - 指数轨道阻尼 `exp(-effectiveDrag * dt)` 保留真实惯性滑行，配合两轮圆-矩形弹性贴壁滑动碰撞（`WALL_RESTITUTION = 0.24`）避免拐角卡死。
3. **广播一致性**：同一物理 Tick 仅序列化一份权威 `snapshot`（含 `tick`、`match_epoch`、`players[].ack_seq`、`carried_pods`、`chutes`、`adrift_pods`）分发至房内 4 名玩家与全部观战席，确保 4 端权威坐标与货柜归属 100% 字节一致。
