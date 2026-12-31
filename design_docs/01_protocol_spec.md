# 01 联机传输层与多房间 2v2 协议规范（Protocol Spec）

- **适用工程**：`starharbor-mp-project-07652` — 星港调度战（StarHarbor Online）
- **起始里程碑**：`v0.1-dock-protocol`（演进至 `v0.5-release`）
- **对应工单**：`TICKET-01`（零依赖 RFC 6455 传输层）、`TICKET-02`（多房间隔离与 2v2 平衡分队）

---

## 一、传输层规范（RFC 6455 原生实现）

1. **握手路径**：HTTP `GET /ws` 携带 `Upgrade: websocket`、`Connection: Upgrade`、`Sec-WebSocket-Version: 13` 与 16 字节随机 Base64 `Sec-WebSocket-Key`。
2. **服务端应答**：按 IETF RFC 6455 计算 `SHA-1(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")` Base64 返回 `Sec-WebSocket-Accept` 与 `HTTP/1.1 101 Switching Protocols`。
3. **帧解析与安全边界**：
   - 客户端至服务端帧强制校验 `MASK = 1`（未掩码直接以关闭码 `1002` 断连）；
   - 支持 `7-bit` / `16-bit (126)` / `64-bit (127)` 载荷长度、分片文本帧拼接与 `1 MiB` 单帧上限（超限返回 `1009`）；
   - 20 秒周期 `PING (0x9)` / `PONG (0xA)` 保活清理僵尸连接。

---

## 二、多房间隔离与 2v2 平衡分队约束

1. **严格房间隔离**：每个房间分配唯一 6 位无歧义大写字母数字代码（剔除 `0/O/1/I`），房间状态与高频 30Hz 快照仅广播至所属 `members` 与 `spectators`，严禁跨房串包。
2. **2v2 阵营平衡**：阵营固定为 `cyan`（蓝航调度）与 `solar`（橙翼货运），每阵营上限 `2` 人、单房参战上限 `4` 人；未指定倾向阵营时自动分配人数较少一方，槽位 `team_slot ∈ {0, 1}` 复用空位避免重复编号。
3. **幂等与防自毁守卫**：
   - 已在某房间内参战的连接重复发送同房 `join_room` 时，前置幂等返回 `room_joined (idempotent: true)`，不破坏现有席位或对局；
   - 房主离房时自动迁移至下一在线真人成员；所有真人离房后自动清理房间计时器并释放内存。
4. **节流大厅列表广播**：房间创建、进出、状态切换或比分变更触发 `120 ms` 节流合并的 `room_list` 推送，静默物理帧零冗余大厅广播。
