/**
 * StarHarbor Online (星港调度战) — v0.1 Multi-Room Isolation & 2v2 Balanced Dock Lobby Manager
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

export class HarborLobby {
  constructor() {
    this.rooms = new Map();
    this.clients = new Map(); // conn -> clientMeta
    this._roomListTimer = null;
  }

  attachConnection(conn) {
    const meta = {
      conn,
      clientId: `cli_${conn.id}`,
      name: `Pilot-${conn.id.slice(0, 4).toUpperCase()}`,
      roomCode: null,
      playerId: null,
      role: 'lobby',
    };
    this.clients.set(conn, meta);

    conn.sendJson({
      type: MSG_TYPES.WELCOME,
      protocol_version: PROTOCOL_VERSION,
      client_id: meta.clientId,
      harbors: HARBOR_IDS,
      server_time_ms: Date.now(),
    });
    conn.sendJson(this.buildRoomListPacket());

    conn.on('message', (raw) => this._onMessage(meta, raw));
    conn.on('close', () => this._onDisconnect(meta));
  }

  getStats() {
    let players = 0;
    for (const room of this.rooms.values()) players += room.members.size;
    return {
      protocol_version: PROTOCOL_VERSION,
      connections: this.clients.size,
      rooms: this.rooms.size,
      players,
    };
  }

  dispose() {
    if (this._roomListTimer) {
      clearTimeout(this._roomListTimer);
      this._roomListTimer = null;
    }
    this.rooms.clear();
    this.clients.clear();
  }

  buildRoomListPacket() {
    const rooms = [];
    for (const room of this.rooms.values()) {
      rooms.push({
        room_code: room.code,
        harbor_id: room.harborId,
        status: room.status,
        player_count: room.members.size,
        max_players: SIM_CONFIG.MAX_PLAYERS_PER_ROOM,
        scores: { cyan: 0, solar: 0 },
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
        meta.conn.sendJson(packet);
      }
    }, SIM_CONFIG.ROOM_LIST_THROTTLE_MS);
    this._roomListTimer.unref();
  }

  _sendError(meta, code, message, extra = {}) {
    meta.conn.sendJson({ type: MSG_TYPES.ERROR, code, message, ...extra });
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
      is_bot: false,
    }));
    return {
      type: MSG_TYPES.ROOM_STATE,
      room_code: room.code,
      harbor_id: room.harborId,
      status: room.status,
      host_id: room.hostId,
      match_duration_s: room.matchDurationS,
      target_score: room.targetScore,
      members,
    };
  }

  _broadcastRoomState(room) {
    const payload = this._serializeRoom(room);
    for (const m of room.members.values()) {
      if (m.meta && !m.meta.conn.closed) m.meta.conn.sendJson(payload);
    }
  }

  _pickTeam(room, preferredTeam) {
    const counts = { cyan: 0, solar: 0 };
    for (const m of room.members.values()) counts[m.team] += 1;
    if (preferredTeam === TEAMS.CYAN || preferredTeam === TEAMS.SOLAR) {
      if (counts[preferredTeam] >= SIM_CONFIG.MAX_PLAYERS_PER_TEAM) return null;
      return preferredTeam;
    }
    return counts.cyan <= counts.solar ? TEAMS.CYAN : TEAMS.SOLAR;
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

  _leaveCurrentRoom(meta) {
    if (!meta.roomCode) return;
    const room = this.rooms.get(meta.roomCode);
    const prevPlayerId = meta.playerId;
    meta.roomCode = null;
    meta.playerId = null;
    meta.role = 'lobby';
    if (!room) return;

    if (prevPlayerId && room.members.has(prevPlayerId)) {
      room.members.delete(prevPlayerId);
      if (room.members.size === 0) {
        this.rooms.delete(room.code);
      } else {
        if (room.hostId === prevPlayerId) {
          room.hostId = [...room.members.keys()][0];
        }
        this._broadcastRoomState(room);
      }
      this.scheduleRoomListBroadcast();
    }
  }

  _onDisconnect(meta) {
    this._leaveCurrentRoom(meta);
    this.clients.delete(meta.conn);
  }

  _onMessage(meta, raw) {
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

    switch (msg.type) {
      case MSG_TYPES.HELLO:
        meta.name = sanitizeName(msg.name, meta.name);
        meta.conn.sendJson({
          type: MSG_TYPES.WELCOME,
          protocol_version: PROTOCOL_VERSION,
          client_id: meta.clientId,
          name: meta.name,
          harbors: HARBOR_IDS,
          server_time_ms: Date.now(),
        });
        break;

      case MSG_TYPES.LIST_ROOMS:
        meta.conn.sendJson(this.buildRoomListPacket());
        break;

      case MSG_TYPES.PING:
        meta.conn.sendJson({
          type: MSG_TYPES.PONG,
          client_time_ms: Number(msg.client_time_ms) || 0,
          server_time_ms: Date.now(),
        });
        break;

      case MSG_TYPES.CREATE_ROOM: {
        if (msg.name) meta.name = sanitizeName(msg.name, meta.name);
        this._leaveCurrentRoom(meta);
        const code = makeRoomCode(this.rooms);
        const harbor = getHarbor(msg.harbor_id);
        const playerId = `p_${crypto.randomBytes(4).toString('hex')}`;
        const team = msg.preferred_team === TEAMS.SOLAR ? TEAMS.SOLAR : TEAMS.CYAN;
        const room = {
          code,
          harborId: harbor.id,
          status: 'lobby',
          hostId: playerId,
          matchDurationS: Number(msg.match_duration_s) || SIM_CONFIG.DEFAULT_MATCH_DURATION_S,
          targetScore: Number(msg.target_score) || SIM_CONFIG.DEFAULT_TARGET_SCORE,
          members: new Map(),
        };
        room.members.set(playerId, {
          playerId,
          name: meta.name,
          team,
          teamSlot: 0,
          ready: true,
          connected: true,
          meta,
        });
        this.rooms.set(code, room);
        meta.roomCode = code;
        meta.playerId = playerId;
        meta.role = 'player';
        meta.conn.sendJson({
          type: MSG_TYPES.ROOM_JOINED,
          room_code: code,
          player_id: playerId,
          team,
          harbor_id: room.harborId,
          room: this._serializeRoom(room),
        });
        this._broadcastRoomState(room);
        this.scheduleRoomListBroadcast();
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
          meta.conn.sendJson({
            type: MSG_TYPES.ROOM_JOINED,
            room_code: code,
            player_id: existing.playerId,
            team: existing.team,
            harbor_id: room.harborId,
            idempotent: true,
            room: this._serializeRoom(room),
          });
          return;
        }
        if (room.members.size >= SIM_CONFIG.MAX_PLAYERS_PER_ROOM) {
          this._sendError(meta, 'ROOM_FULL', `房间 ${code} 已满员（4/4）`, { room_code: code });
          return;
        }
        const team = this._pickTeam(room, msg.preferred_team);
        if (!team) {
          this._sendError(meta, 'TEAM_FULL', `目标阵营已满员（2/2）`, { room_code: code });
          return;
        }
        if (msg.name) meta.name = sanitizeName(msg.name, meta.name);
        this._leaveCurrentRoom(meta);
        const playerId = `p_${crypto.randomBytes(4).toString('hex')}`;
        const teamSlot = this._pickFreeTeamSlot(room, team);
        room.members.set(playerId, {
          playerId,
          name: meta.name,
          team,
          teamSlot,
          ready: false,
          connected: true,
          meta,
        });
        meta.roomCode = code;
        meta.playerId = playerId;
        meta.role = 'player';
        meta.conn.sendJson({
          type: MSG_TYPES.ROOM_JOINED,
          room_code: code,
          player_id: playerId,
          team,
          harbor_id: room.harborId,
          room: this._serializeRoom(room),
        });
        this._broadcastRoomState(room);
        this.scheduleRoomListBroadcast();
        break;
      }

      case MSG_TYPES.SET_READY: {
        const room = meta.roomCode ? this.rooms.get(meta.roomCode) : null;
        if (!room || !meta.playerId || !room.members.has(meta.playerId)) {
          this._sendError(meta, 'NOT_IN_ROOM', '当前未在房间内');
          return;
        }
        room.members.get(meta.playerId).ready = Boolean(msg.ready);
        this._broadcastRoomState(room);
        break;
      }

      case MSG_TYPES.LEAVE_ROOM:
        this._leaveCurrentRoom(meta);
        meta.conn.sendJson(this.buildRoomListPacket());
        break;

      default:
        this._sendError(meta, 'UNSUPPORTED_IN_V01', `Message ${msg.type} not implemented in protocol ${PROTOCOL_VERSION}`);
    }
  }
}
