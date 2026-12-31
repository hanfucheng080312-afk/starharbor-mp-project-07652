# 03 数值平衡表与三座对称星港场景设计（Balance & Harbors）

- **起始里程碑**：`v0.2-tug-physics-sync`
- **覆盖场景**：`harbor_01_orbital_ring` / `harbor_02_slipstream_bay` / `harbor_03_reactor_drydock`

---

## 一、核心数值平衡表（核自 `shared/constants.mjs`）

| 参数常量 | 数值 | 单位 | 平衡设计意图 |
|---|---:|---|---|
| `WORLD_WIDTH × WORLD_HEIGHT` | `1080 × 640` | px | 16:9.5 轨道扇区，全屏纵览无需频繁卷屏 |
| `TICK_RATE` / `DT` | `30` / `0.0333` | Hz / s | 权威同步与客户端预测严格同频 |
| `TUG_THRUST` / `ORBITAL_DRAG` | `740` / `2.75` | px/s² / s⁻¹ | 起步灵敏且带清晰轨道惯性滑行手感 |
| `BASE_MAX_SPEED` | `268` | px/s | 空载高速拦截，重载回港需借道滑流 |
| `CARGO_WEIGHT_STD` / `CORE` | `1.0` / `1.5` | 质量单位 | 满载 3 柜加速度降约 49%–59%，拉高护航与拦截博弈价值 |
| `MAX_CARRY_PODS` | `3` | 个 | 单次满载最多拖 3 柜（含核心最高单趟 4–5 分） |
| `LATCH_TICKS_STD` / `CORE` | `16` / `24` | ticks | 标准柜 0.53s 锁牵引，中心核心柜 0.80s 高风险高回报 |
| `DISRUPTOR_RANGE` / `PULL_RANGE` | `122` / `152` | px | 切断敌方牵引同时可将漂浮货柜磁吸拉向自身 |
| `DISRUPTOR_COOLDOWN_TICKS` | `114` | ticks | 3.8 秒冷却，鼓励阵营交替掩护 |
| `DEFAULT_MATCH_DURATION_S` / `TARGET_SCORE` | `120` / `12` | s / 分 | 单局 2 分钟快节奏，平局零漂移触发突然死亡加时赛 |

---

## 二、三座对称轨道货港地图

1. **`harbor_01_orbital_ring`（环轨一号货港）**：中轴双防撞隔墙拱卫中心聚变核心槽（`+2` 分），上下各设一对对向高速滑流，适合双路拉扯与快攻回港。
2. **`harbor_02_slipstream_bay`（滑流双闸中转站）**：上下两条 `600px` 贯穿滑流单向环道（上向右、下向左），配双核心槽与中轴隔闸，考验借滑流反切偷家。
3. **`harbor_03_reactor_drydock`（聚变船坞干船台）**：六座对称龙门隔墙切割出紧凑干船台巷道，中路南北推进带直插中心核心，近距牵引打断爆发率最高。
