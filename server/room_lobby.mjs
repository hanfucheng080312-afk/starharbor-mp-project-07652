/**
 * StarHarbor Online (星港调度战) — v0.5 Production Multi-Room Authoritative Lobby
 * Supports: Multi-room isolation, 2v2 balanced teams, idempotent join/spectate guards,
 * 15s session-token reconnect with offline grace immunity & post-grace AI backfill,
 * read-only spectator seats (up to 8), 0/50/150ms symmetric latency injection, and throttled room-list sync.
 */

import crypto from 'node:crypto';
import {
  HARBOR_IDS,
  MSG_TYPES,
  PROTOCOL_VERSION,
  SIM_CONFIG,
  TEAMS,
  getHarbor,
} from '../shared/constants.mjs';
import { computeBotInput } from './bot_ai.mjs';
import {
  addPlayerToSim,
  applyPlayerInput,
  createSimState,
  removePlayerFromSim,
  serializeSnapshot,
  startSimMatch,
  stepSim,
} from './room_sim.mjs';

function makeRoomCode(existing) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let tries = 0; tries < 64; tries += 1) {
    let out = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i += 1) out += alphabet[bytes[i] % alphabet.length];
    if (!existing.has(out)) return out;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function sanitizeName(raw, fallback) {
  const clean = String(raw || '').replace(/[\r\n\t<>]/g, '').trim().slice(0, 18);
  return clean || fallback;
}

const BOT_CALLSIGNS = ['NavBot-Alpha', 'NavBot-Beta', 'NavBot-Gamma', 'NavBot-Delta'];

export class HarborLobby {
  constructor({
    tickRate = SIM_CONFIG.TICK_RATE,
    reconnectGraceMs = SIM_CONFIG.DEFAULT_RECONNECT_GRACE_MS,
  } = {}) {
    this.tickRate = Math.max(10, Number(tickRate) || SIM_CONFIG.TICK_RATE);
    this.reconnectGraceMs = Math.max(200, Number(reconnectGraceMs) || SIM_CONFIG.DEFAULT_RECONNECT_GRACE_MS);
    this.rooms = new Map();
    this.clients = new Map();
    this.sessionTokens = new Map(); // token -> { roomCode, playerId }
    this._roomListTimer = null;
  }

  attachConnection(conn) {
    const meta = {
      conn,
      clientId: `cli_${conn.id}`,
      name: `Pilot-${conn.id.slice(0, 4).toUpperCase()}`,
      roomCode: null,
      playerId: null,
      role: 'lobby', // 'lobby' | 'player' | 'spectator'
      latencyMs: 0,
      pendingTimers: new Set(),
    };
    this.clients.set(conn, meta);

    conn.sendJson({
      type: MSG_TYPES.WELCOME,
      protocol_version: PROTOCOL_VERSION,
      client_id: meta.clientId,
      harbors: HARBOR_IDS,
      reconnect_grace_ms: this.reconnectGraceMs,
      latency_presets_ms: SIM_CONFIG.LATENCY_PRESETS_MS,
      server_time_ms: Date.now(),
    });
    conn.sendJson(this.buildRoomListPacket());

    conn.on('message', (raw) => this._onRawMessage(meta, raw));
    conn.on('close', () => this._onDisconnect(meta));
  }

  getStats() {
    let players = 0;
    let spectators = 0;
    for (const room of this.rooms.values()) {
      players += room.members.size;
      spectators += room.spectators.size;
    }
    return {
      protocol_version: PROTOCOL_VERSION,
      tick_rate: this.tickRate,
      reconnect_grace_ms: this.reconnectGraceMs,
      connections: this.clients.size,
      rooms: this.rooms.size,
      players,
      spectators,
    };
  }

  dispose() {
    if (this._roomListTimer) {
      clearTimeout(this._roomListTimer);
      this._roomListTimer = null;
    }
    for (const meta of this.clients.values()) {
      this._clearClientTimers(meta);
    }
    for (const room of this.rooms.values()) {
      this._destroyRoomTimers(room);
    }
    this.rooms.clear();
    this.clients.clear();
    this.sessionTokens.clear();
  }

  _clearClientTimers(meta) {
    for (const t of meta.pendingTimers) clearTimeout(t);
    meta.pendingTimers.clear();
  }

  _sendToClient(meta, packet, { applyLatency = false } = {}) {
    if (!meta || meta.conn.closed) return;
    const halfMs = applyLatency ? Math.round((meta.latencyMs || 0) / 2) : 0;
    if (halfMs <= 0) {
      meta.conn.sendJson(packet);
      return;
    }
    const timer = setTimeout(() => {
      meta.pendingTimers.delete(timer);
      if (!meta.conn.closed) meta.conn.sendJson(packet);
    }, halfMs);
    timer.unref();
    meta.pendingTimers.add(timer);
  }

  _destroyRoomTimers(room) {
    this._stopTickLoop(room);
    for (const m of room.members.values()) {
      if (m.graceTimer) {
        clearTimeout(m.graceTimer);
        m.graceTimer = null;
      }
      if (m.sessionToken) this.sessionTokens.delete(m.sessionToken);
    }
  }

  buildRoomListPacket() {
    const rooms = [];
    for (const room of this.rooms.values()) {
      rooms.push({
        room_code: room.code,
        harbor_id: room.harborId,
        status: room.sim.status,
        fill_bots: room.fillBots,
        player_count: room.members.size,
        human_count: this._humanMembers(room).length,
        spectator_count: room.spectators.size,
        max_players: SIM_CONFIG.MAX_PLAYERS_PER_ROOM,
        scores: { cyan: room.sim.scores.cyan, solar: room.sim.scores.solar },
      });
    }
    return { type: MSG_TYPES.ROOM_LIST, rooms };
  }

  scheduleRoomListBroadcast() {
    if (this._roomListTimer) return;
    this._roomListTimer = setTimeout(() => {
      this._roomListTimer = null;
      const packet = this.buildRoomListPacket();
      for (const meta of this.clients.values()) {
        this._sendToClient(meta, packet, { applyLatency: false });
      }
    }, SIM_CONFIG.ROOM_LIST_THROTTLE_MS);
    this._roomListTimer.unref();
  }

  _sendError(meta, code, message, extra = {}) {
    this._sendToClient(meta, { type: MSG_TYPES.ERROR, code, message, ...extra }, { applyLatency: false });
  }

  _serializeRoom(room) {
    const members = [...room.members.values()].map((m) => ({
      player_id: m.playerId,
      name: m.name,
      team: m.team,
      team_slot: m.teamSlot,
      ready: m.ready,
      connected: m.connected,
      is_host: m.playerId === room.hostId,
      is_bot: m.isBot,
    }));
    const spectators = [...room.spectators.values()].map((s) => ({
      client_id: s.clientId,
      name: s.name,
    }));
    return {
      type: MSG_TYPES.ROOM_STATE,
      room_code: room.code,
      harbor_id: room.harborId,
      status: room.sim.status,
      host_id: room.hostId,
      fill_bots: room.fillBots,
      match_epoch: room.sim.matchEpoch,
      match_duration_s: room.sim.matchDurationS,
      time_left_s: Math.round((room.sim.ticksLeft / SIM_CONFIG.TICK_RATE) * 100) / 100,
      target_score: room.sim.targetScore,
      winner: room.sim.winner,
      end_reason: room.sim.endReason,
      scores: { cyan: room.sim.scores.cyan, solar: room.sim.scores.solar },
      spectator_count: room.spectators.size,
      spectators,
      members,
    };
  }

  _broadcastRoom(room, packet, { applyLatency = false } = {}) {
    for (const m of room.members.values()) {
      if (!m.isBot && m.connected && m.meta && !m.meta.conn.closed) {
        this._sendToClient(m.meta, packet, { applyLatency });
      }
    }
    for (const specMeta of room.spectators.values()) {
      if (!specMeta.conn.closed) {
        this._sendToClient(specMeta, packet, { applyLatency });
      }
    }
  }

  _broadcastRoomState(room) {
    this._broadcastRoom(room, this._serializeRoom(room), { applyLatency: false });
  }

  _countTeam(room, team, { includeBots = true } = {}) {
    let n = 0;
    for (const m of room.members.values()) {
      if (m.team !== team) continue;
      if (!includeBots && m.isBot) continue;
      n += 1;
    }
    return n;
  }

  _pickFreeTeamSlot(room, team) {
    const used = new Set();
    for (const m of room.members.values()) {
      if (m.team === team) used.add(m.teamSlot);
    }
    for (let s = 0; s < SIM_CONFIG.MAX_PLAYERS_PER_TEAM; s += 1) {
      if (!used.has(s)) return s;
    }
    return 0;
  }

  _pickTeamForHuman(room, preferredTeam) {
    const humanCyan = this._countTeam(room, TEAMS.CYAN, { includeBots: false });
    const humanSolar = this._countTeam(room, TEAMS.SOLAR, { includeBots: false });
    if (preferredTeam === TEAMS.CYAN || preferredTeam === TEAMS.SOLAR) {
      if (this._countTeam(room, preferredTeam, { includeBots: false }) >= SIM_CONFIG.MAX_PLAYERS_PER_TEAM) {
        return null;
      }
      return preferredTeam;
    }
    if (humanCyan >= SIM_CONFIG.MAX_PLAYERS_PER_TEAM && humanSolar >= SIM_CONFIG.MAX_PLAYERS_PER_TEAM) {
      return null;
    }
    return humanCyan <= humanSolar ? TEAMS.CYAN : TEAMS.SOLAR;
  }

  _evictBotOnTeam(room, team) {
    for (const [pid, m] of room.members.entries()) {
      if (m.isBot && m.team === team) {
        room.members.delete(pid);
        removePlayerFromSim(room.sim, pid);
        return true;
      }
    }
    return false;
  }

  _syncBots(room) {
    if (!room.fillBots) return;
    if (room.sim.status === 'finished') return;
    for (const team of [TEAMS.CYAN, TEAMS.SOLAR]) {
      while (this._countTeam(room, team, { includeBots: true }) < SIM_CONFIG.MAX_PLAYERS_PER_TEAM) {
        const slot = this._pickFreeTeamSlot(room, team);
        const botId = `bot_${team}_${slot}_${crypto.randomBytes(2).toString('hex')}`;
        const label = BOT_CALLSIGNS[(team === TEAMS.CYAN ? 0 : 2) + slot] || `NavBot-${slot + 1}`;
        const botMember = {
          playerId: botId,
          name: label,
          team,
          teamSlot: slot,
          ready: true,
          connected: true,
          isBot: true,
          sessionToken: null,
          graceTimer: null,
          meta: null,
        };
        room.members.set(botId, botMember);
        addPlayerToSim(room.sim, botMember);
      }
    }
  }

  _humanMembers(room) {
    return [...room.members.values()].filter((m) => !m.isBot);
  }

  _migrateHost(room) {
    const humans = this._humanMembers(room);
    const online = humans.find((m) => m.connected);
    room.hostId = online ? online.playerId : humans[0]?.playerId || null;
  }

  _ensureTickLoop(room) {
    if (room.tickTimer) return;
    const intervalMs = Math.max(10, Math.round(1000 / this.tickRate));
    room.tickTimer = setInterval(() => {
      if (room.sim.status !== 'playing') {
        this._stopTickLoop(room);
        return;
      }
      for (const m of room.members.values()) {
        if (m.isBot) {
          const simTug = room.sim.players.get(m.playerId);
          if (simTug) {
            const botIn = computeBotInput(room.sim, simTug);
            applyPlayerInput(room.sim, m.playerId, { ...botIn, seq: simTug.lastInputSeq + 1 });
          }
        }
      }

      const prevCyan = room.sim.scores.cyan;
      const prevSolar = room.sim.scores.solar;
      stepSim(room.sim, SIM_CONFIG.DT);
      const snap = serializeSnapshot(room.sim, { includeEvents: true });
      this._broadcastRoom(room, snap, { applyLatency: true });

      if (room.sim.scores.cyan !== prevCyan || room.sim.scores.solar !== prevSolar) {
        this.scheduleRoomListBroadcast();
      }

      if (room.sim.status === 'finished') {
        this._stopTickLoop(room);
        this._broadcastRoom(
          room,
          {
            type: MSG_TYPES.MATCH_ENDED,
            room_code: room.code,
            harbor_id: room.harborId,
            match_epoch: room.sim.matchEpoch,
            winner: room.sim.winner,
            end_reason: room.sim.endReason,
            scores: { cyan: room.sim.scores.cyan, solar: room.sim.scores.solar },
            snapshot: serializeSnapshot(room.sim, { includeEvents: false }),
          },
          { applyLatency: true }
        );
        this._broadcastRoomState(room);
        this.scheduleRoomListBroadcast();
      }
    }, intervalMs);
    room.tickTimer.unref();
  }

  _stopTickLoop(room) {
    if (room.tickTimer) {
      clearInterval(room.tickTimer);
      room.tickTimer = null;
    }
  }

  _removeMemberExplicitly(room, playerId) {
    const member = room.members.get(playerId);
    if (!member) return;
    if (member.graceTimer) {
      clearTimeout(member.graceTimer);
      member.graceTimer = null;
    }
    if (member.sessionToken) this.sessionTokens.delete(member.sessionToken);
    room.members.delete(playerId);
    removePlayerFromSim(room.sim, playerId);

    const remainingHumans = this._humanMembers(room);
    if (remainingHumans.length === 0) {
      for (const specMeta of room.spectators.values()) {
        specMeta.roomCode = null;
        specMeta.role = 'lobby';
        this._sendError(specMeta, 'ROOM_CLOSED', `房间 ${room.code} 已因所有玩家退出而关闭`);
      }
      room.spectators.clear();
      this._destroyRoomTimers(room);
      this.rooms.delete(room.code);
    } else {
      if (room.hostId === playerId) this._migrateHost(room);
      if (room.fillBots && room.sim.status === 'playing') {
        this._syncBots(room);
      }
      this._broadcastRoomState(room);
      if (room.sim.status === 'playing' || room.sim.status === 'finished') {
        this._broadcastRoom(room, serializeSnapshot(room.sim, { includeEvents: false }));
      }
    }
    this.scheduleRoomListBroadcast();
  }

  _expireDisconnectedMember(roomCode, playerId) {
    const room = this.rooms.get(roomCode);
    if (!room) return;
    const member = room.members.get(playerId);
    if (!member || member.connected) return;
    member.graceTimer = null;
    this._removeMemberExplicitly(room, playerId);
  }

  _leaveCurrentRoom(meta) {
    if (!meta.roomCode) return;
    const room = this.rooms.get(meta.roomCode);
    const prevPlayerId = meta.playerId;
    const prevRole = meta.role;
    meta.roomCode = null;
    meta.playerId = null;
    meta.role = 'lobby';
    if (!room) return;

    if (prevRole === 'spectator') {
      room.spectators.delete(meta.clientId);
      this._broadcastRoomState(room);
      this.scheduleRoomListBroadcast();
      return;
    }

    if (prevPlayerId) {
      this._removeMemberExplicitly(room, prevPlayerId);
    }
  }

  _onDisconnect(meta) {
    this._clearClientTimers(meta);
    const room = meta.roomCode ? this.rooms.get(meta.roomCode) : null;
    const playerId = meta.playerId;
    const prevRole = meta.role;
    meta.roomCode = null;
    meta.playerId = null;
    meta.role = 'lobby';
    this.clients.delete(meta.conn);

    if (!room) return;
    if (prevRole === 'spectator') {
      room.spectators.delete(meta.clientId);
      this._broadcastRoomState(room);
      this.scheduleRoomListBroadcast();
      return;
    }
    if (!playerId) return;
    const member = room.members.get(playerId);
    if (!member) return;

    if (room.sim.status === 'playing' || room.sim.status === 'finished') {
      member.connected = false;
      member.meta = null;
      const simTug = room.sim.players.get(playerId);
      if (simTug) {
        simTug.connected = false;
        simTug.vx = 0;
        simTug.vy = 0;
        simTug.input = { ax: 0, ay: 0, pulse: false, seq: simTug.lastInputSeq };
      }
      if (member.graceTimer) clearTimeout(member.graceTimer);
      member.graceTimer = setTimeout(() => {
        this._expireDisconnectedMember(room.code, playerId);
      }, this.reconnectGraceMs);
      member.graceTimer.unref();

      this._broadcastRoomState(room);
      this._broadcastRoom(room, serializeSnapshot(room.sim, { includeEvents: false }));
      return;
    }

    this._removeMemberExplicitly(room, playerId);
  }

  _onRawMessage(meta, raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      this._sendError(meta, 'BAD_JSON', 'Invalid JSON message payload');
      return;
    }
    if (!msg || typeof msg.type !== 'string') {
      this._sendError(meta, 'BAD_MESSAGE', 'Missing message type');
      return;
    }

    const delayInbound =
      meta.latencyMs > 0 && (msg.type === MSG_TYPES.PLAYER_INPUT || msg.type === MSG_TYPES.PING);
    if (delayInbound) {
      const halfMs = Math.round(meta.latencyMs / 2);
      const timer = setTimeout(() => {
        meta.pendingTimers.delete(timer);
        if (!meta.conn.closed) this._handleMessage(meta, msg);
      }, halfMs);
      timer.unref();
      meta.pendingTimers.add(timer);
      return;
    }
    this._handleMessage(meta, msg);
  }

  _handleMessage(meta, msg) {
    switch (msg.type) {
      case MSG_TYPES.HELLO:
        meta.name = sanitizeName(msg.name, meta.name);
        this._sendToClient(meta, {
          type: MSG_TYPES.WELCOME,
          protocol_version: PROTOCOL_VERSION,
          client_id: meta.clientId,
          name: meta.name,
          harbors: HARBOR_IDS,
          reconnect_grace_ms: this.reconnectGraceMs,
          latency_presets_ms: SIM_CONFIG.LATENCY_PRESETS_MS,
          server_time_ms: Date.now(),
        });
        break;

      case MSG_TYPES.LIST_ROOMS:
        this._sendToClient(meta, this.buildRoomListPacket());
        break;

      case MSG_TYPES.PING:
        this._sendToClient(
          meta,
          {
            type: MSG_TYPES.PONG,
            client_time_ms: Number(msg.client_time_ms) || 0,
            server_time_ms: Date.now(),
            latency_ms: meta.latencyMs,
          },
          { applyLatency: true }
        );
        break;

      case MSG_TYPES.SET_LATENCY: {
        const requested = Number(msg.latency_ms);
        if (!SIM_CONFIG.LATENCY_PRESETS_MS.includes(requested)) {
          this._sendError(
            meta,
            'INVALID_LATENCY',
            `仅支持 ${SIM_CONFIG.LATENCY_PRESETS_MS.join('/')} ms 延迟档位`
          );
          return;
        }
        meta.latencyMs = requested;
        this._sendToClient(meta, {
          type: MSG_TYPES.LATENCY_UPDATED,
          latency_ms: meta.latencyMs,
        });
        break;
      }

      case MSG_TYPES.CREATE_ROOM: {
        if (msg.name) meta.name = sanitizeName(msg.name, meta.name);
        this._leaveCurrentRoom(meta);
        const code = makeRoomCode(this.rooms);
        const harbor = getHarbor(msg.harbor_id);
        const playerId = `p_${crypto.randomBytes(4).toString('hex')}`;
        const sessionToken = crypto.randomBytes(16).toString('hex');
        const team = msg.preferred_team === TEAMS.SOLAR ? TEAMS.SOLAR : TEAMS.CYAN;
        const fillBots = Boolean(msg.fill_bots);
        const sim = createSimState({
          roomCode: code,
          harborId: harbor.id,
          matchDurationS: Number(msg.match_duration_s) || SIM_CONFIG.DEFAULT_MATCH_DURATION_S,
          targetScore: Number(msg.target_score) || SIM_CONFIG.DEFAULT_TARGET_SCORE,
        });
        const room = {
          code,
          harborId: harbor.id,
          hostId: playerId,
          fillBots,
          sim,
          members: new Map(),
          spectators: new Map(),
          tickTimer: null,
        };
        const member = {
          playerId,
          name: meta.name,
          team,
          teamSlot: 0,
          ready: true,
          connected: true,
          isBot: false,
          sessionToken,
          graceTimer: null,
          meta,
        };
        room.members.set(playerId, member);
        addPlayerToSim(sim, member);
        this.sessionTokens.set(sessionToken, { roomCode: code, playerId });
        this.rooms.set(code, room);
        meta.roomCode = code;
        meta.playerId = playerId;
        meta.role = 'player';

        if (fillBots) this._syncBots(room);

        this._sendToClient(meta, {
          type: MSG_TYPES.ROOM_JOINED,
          room_code: code,
          player_id: playerId,
          team,
          harbor_id: room.harborId,
          session_token: sessionToken,
          reconnect_grace_ms: this.reconnectGraceMs,
          room: this._serializeRoom(room),
        });
        this._broadcastRoomState(room);
        this.scheduleRoomListBroadcast();
        if (msg.auto_start) {
          this._startMatch(room, { incrementEpoch: false });
        }
        break;
      }

      case MSG_TYPES.JOIN_ROOM: {
        const code = String(msg.room_code || '').trim().toUpperCase();
        const room = this.rooms.get(code);
        if (!room) {
          this._sendError(meta, 'ROOM_NOT_FOUND', `未找到房间 ${code || '(空)'}`, { room_code: code });
          return;
        }
        if (meta.roomCode === code && meta.role === 'player' && meta.playerId && room.members.has(meta.playerId)) {
          const existing = room.members.get(meta.playerId);
          this._sendToClient(meta, {
            type: MSG_TYPES.ROOM_JOINED,
            room_code: code,
            player_id: existing.playerId,
            team: existing.team,
            harbor_id: room.harborId,
            session_token: existing.sessionToken,
            reconnect_grace_ms: this.reconnectGraceMs,
            idempotent: true,
            room: this._serializeRoom(room),
          });
          return;
        }

        const totalHumans = this._humanMembers(room).length;
        if (totalHumans >= SIM_CONFIG.MAX_PLAYERS_PER_ROOM) {
          this._sendError(meta, 'ROOM_FULL', `房间 ${code} 已满员（4/4），可切换只读观战`, { room_code: code });
          return;
        }
        const team = this._pickTeamForHuman(room, msg.preferred_team);
        if (!team) {
          this._sendError(meta, 'TEAM_FULL', '目标阵营已满员（2/2）', { room_code: code });
          return;
        }

        if (this._countTeam(room, team, { includeBots: true }) >= SIM_CONFIG.MAX_PLAYERS_PER_TEAM) {
          if (!this._evictBotOnTeam(room, team)) {
            this._sendError(meta, 'ROOM_FULL', `房间 ${code} 已满员（4/4），可切换只读观战`, { room_code: code });
            return;
          }
        }

        if (msg.name) meta.name = sanitizeName(msg.name, meta.name);
        this._leaveCurrentRoom(meta);
        const playerId = `p_${crypto.randomBytes(4).toString('hex')}`;
        const sessionToken = crypto.randomBytes(16).toString('hex');
        const teamSlot = this._pickFreeTeamSlot(room, team);
        const member = {
          playerId,
          name: meta.name,
          team,
          teamSlot,
          ready: true,
          connected: true,
          isBot: false,
          sessionToken,
          graceTimer: null,
          meta,
        };
        room.members.set(playerId, member);
        addPlayerToSim(room.sim, member);
        this.sessionTokens.set(sessionToken, { roomCode: code, playerId });
        meta.roomCode = code;
        meta.playerId = playerId;
        meta.role = 'player';

        this._sendToClient(meta, {
          type: MSG_TYPES.ROOM_JOINED,
          room_code: code,
          player_id: playerId,
          team,
          harbor_id: room.harborId,
          session_token: sessionToken,
          reconnect_grace_ms: this.reconnectGraceMs,
          room: this._serializeRoom(room),
          snapshot: room.sim.status !== 'lobby' ? serializeSnapshot(room.sim, { includeEvents: false }) : null,
        });
        this._broadcastRoomState(room);
        this.scheduleRoomListBroadcast();
        break;
      }

      case MSG_TYPES.JOIN_SPECTATOR: {
        const code = String(msg.room_code || '').trim().toUpperCase();
        const room = this.rooms.get(code);
        if (!room) {
          this._sendError(meta, 'ROOM_NOT_FOUND', `未找到房间 ${code || '(空)'}`, { room_code: code });
          return;
        }
        if (meta.roomCode === code && meta.role === 'spectator' && room.spectators.has(meta.clientId)) {
          this._sendToClient(meta, {
            type: MSG_TYPES.SPECTATOR_JOINED,
            room_code: code,
            harbor_id: room.harborId,
            read_only: true,
            idempotent: true,
            room: this._serializeRoom(room),
            snapshot: room.sim.status !== 'lobby' ? serializeSnapshot(room.sim, { includeEvents: false }) : null,
          });
          return;
        }
        // Guard: sole human player in their own room cannot abandon it to spectate
        if (meta.roomCode === code && meta.role === 'player' && this._humanMembers(room).length <= 1) {
          this._sendError(
            meta,
            'LAST_HUMAN_CANNOT_SPECTATE',
            '单人房间唯一玩家不能直接转观战，请先邀请其他玩家或退房',
            { room_code: code }
          );
          return;
        }
        if (room.spectators.size >= SIM_CONFIG.MAX_SPECTATORS_PER_ROOM) {
          this._sendError(meta, 'SPECTATOR_FULL', `房间 ${code} 观战席已满（8/8）`, { room_code: code });
          return;
        }
        if (msg.name) meta.name = sanitizeName(msg.name, meta.name);
        this._leaveCurrentRoom(meta);
        room.spectators.set(meta.clientId, meta);
        meta.roomCode = code;
        meta.playerId = null;
        meta.role = 'spectator';

        this._sendToClient(meta, {
          type: MSG_TYPES.SPECTATOR_JOINED,
          room_code: code,
          harbor_id: room.harborId,
          read_only: true,
          room: this._serializeRoom(room),
          snapshot: room.sim.status !== 'lobby' ? serializeSnapshot(room.sim, { includeEvents: false }) : null,
        });
        this._broadcastRoomState(room);
        this.scheduleRoomListBroadcast();
        break;
      }

      case MSG_TYPES.RECONNECT: {
        const token = String(msg.session_token || '').trim();
        const entry = this.sessionTokens.get(token);
        if (!entry) {
          this._sendError(meta, 'RECONNECT_EXPIRED', '重连令牌已失效或超过 15 秒宽限期');
          return;
        }
        const room = this.rooms.get(entry.roomCode);
        const member = room ? room.members.get(entry.playerId) : null;
        if (!room || !member) {
          this.sessionTokens.delete(token);
          this._sendError(meta, 'RECONNECT_EXPIRED', '原房间已结束或席位已释放');
          return;
        }
        if (member.graceTimer) {
          clearTimeout(member.graceTimer);
          member.graceTimer = null;
        }
        if (member.meta && member.meta.conn !== meta.conn && !member.meta.conn.closed) {
          member.meta.roomCode = null;
          member.meta.playerId = null;
          member.meta.conn.close(1000, 'superseded_by_reconnect');
        }
        member.connected = true;
        member.meta = meta;
        const simTug = room.sim.players.get(member.playerId);
        if (simTug) simTug.connected = true;

        meta.roomCode = room.code;
        meta.playerId = member.playerId;
        meta.name = member.name;
        meta.role = 'player';

        const snap = serializeSnapshot(room.sim, { includeEvents: false });
        this._sendToClient(meta, {
          type: MSG_TYPES.RECONNECTED,
          room_code: room.code,
          player_id: member.playerId,
          team: member.team,
          harbor_id: room.harborId,
          session_token: member.sessionToken,
          room: this._serializeRoom(room),
          snapshot: snap,
        });
        this._broadcastRoomState(room);
        break;
      }

      case MSG_TYPES.SET_READY: {
        if (meta.role === 'spectator') {
          this._sendError(meta, 'SPECTATOR_READ_ONLY', '观战席为只读模式，禁止发送玩家操作');
          return;
        }
        const room = meta.roomCode ? this.rooms.get(meta.roomCode) : null;
        if (!room || !meta.playerId || !room.members.has(meta.playerId)) {
          this._sendError(meta, 'NOT_IN_ROOM', '当前未在房间内');
          return;
        }
        room.members.get(meta.playerId).ready = Boolean(msg.ready);
        this._broadcastRoomState(room);
        break;
      }

      case MSG_TYPES.START_MATCH: {
        if (meta.role === 'spectator') {
          this._sendError(meta, 'SPECTATOR_READ_ONLY', '观战席不能发令开局');
          return;
        }
        const room = meta.roomCode ? this.rooms.get(meta.roomCode) : null;
        if (!room || !meta.playerId) {
          this._sendError(meta, 'NOT_IN_ROOM', '当前未在房间内');
          return;
        }
        if (msg.fill_bots !== undefined) room.fillBots = Boolean(msg.fill_bots);
        this._startMatch(room, { incrementEpoch: false });
        break;
      }

      case MSG_TYPES.REMATCH: {
        if (meta.role === 'spectator') {
          this._sendError(meta, 'SPECTATOR_READ_ONLY', '观战席不能发起再来一局');
          return;
        }
        const room = meta.roomCode ? this.rooms.get(meta.roomCode) : null;
        if (!room || !meta.playerId) {
          this._sendError(meta, 'NOT_IN_ROOM', '当前未在房间内');
          return;
        }
        this._startMatch(room, { incrementEpoch: true });
        break;
      }

      case MSG_TYPES.PLAYER_INPUT: {
        if (meta.role === 'spectator') {
          this._sendError(meta, 'SPECTATOR_READ_ONLY', '观战席为只读模式，禁止控制拖船');
          return;
        }
        const room = meta.roomCode ? this.rooms.get(meta.roomCode) : null;
        if (!room || !meta.playerId || room.sim.status !== 'playing') return;
        applyPlayerInput(room.sim, meta.playerId, msg);
        break;
      }

      case MSG_TYPES.LEAVE_ROOM:
        this._leaveCurrentRoom(meta);
        this._sendToClient(meta, this.buildRoomListPacket());
        break;

      default:
        this._sendError(meta, 'UNKNOWN_MESSAGE', `Unsupported message type: ${msg.type}`);
    }
  }

  _startMatch(room, { incrementEpoch = false } = {}) {
    startSimMatch(room.sim, { incrementEpoch });
    if (room.fillBots) this._syncBots(room);
    const roomState = this._serializeRoom(room);
    const snap = serializeSnapshot(room.sim, { includeEvents: false });
    this._broadcastRoom(
      room,
      {
        type: MSG_TYPES.MATCH_STARTED,
        room_code: room.code,
        harbor_id: room.harborId,
        match_epoch: room.sim.matchEpoch,
        room: roomState,
        snapshot: snap,
      },
      { applyLatency: true }
    );
    this._broadcastRoomState(room);
    this._ensureTickLoop(room);
    this.scheduleRoomListBroadcast();
  }
}
