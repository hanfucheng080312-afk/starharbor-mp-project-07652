/**
 * StarHarbor Online (星港调度战) — Shared Protocol Constants, Tugboat Physics Parameters & 3 Orbital Harbors
 * Zero external dependencies, strict ES2022 module shared by authoritative server and browser client.
 */

export const PROTOCOL_VERSION = '0.2.0';
export const PROJECT_ID = 'starharbor-mp-project-07652';

export const TEAMS = Object.freeze({
  CYAN: 'cyan',
  SOLAR: 'solar',
});

export const TEAM_LABELS = Object.freeze({
  cyan: '蓝航调度',
  solar: '橙翼货运',
});

export const SIM_CONFIG = Object.freeze({
  WORLD_WIDTH: 1080,
  WORLD_HEIGHT: 640,
  TICK_RATE: 30,
  DT: 1 / 30,
  MAX_PLAYERS_PER_ROOM: 4,
  MAX_PLAYERS_PER_TEAM: 2,
  MAX_SPECTATORS_PER_ROOM: 8,
  TUG_RADIUS: 19,
  TUG_THRUST: 740,
  ORBITAL_DRAG: 2.75,
  BASE_MAX_SPEED: 268,
  WALL_RESTITUTION: 0.24,
  CARGO_WEIGHT_STD: 1.0,
  CARGO_WEIGHT_CORE: 1.5,
  CARGO_MASS_ACCEL_PENALTY: 0.32,
  CARGO_MASS_SPEED_PENALTY: 0.13,
  MAX_CARRY_PODS: 3,
  POD_VALUE_STD: 1,
  POD_VALUE_CORE: 2,
  LATCH_RANGE: 60,
  LATCH_TICKS_STD: 16,
  LATCH_TICKS_CORE: 24,
  CHUTE_RESPAWN_TICKS_STD: 210,
  CHUTE_RESPAWN_TICKS_CORE: 300,
  ADRIFT_PICKUP_RANGE: 42,
  ADRIFT_DRAG: 2.1,
  ADRIFT_LIFETIME_TICKS: 480,
  DISRUPTOR_RANGE: 122,
  DISRUPTOR_PULL_RANGE: 152,
  DISRUPTOR_COOLDOWN_TICKS: 114,
  DISRUPTOR_STUN_TICKS: 30,
  DISRUPTOR_KNOCK_IMPULSE: 230,
  DISRUPTOR_POD_SCATTER_SPEED: 165,
  SLIPSTREAM_ACCEL: 380,
  DEFAULT_MATCH_DURATION_S: 120,
  DEFAULT_TARGET_SCORE: 12,
  DEFAULT_RECONNECT_GRACE_MS: 15000,
  LATENCY_PRESETS_MS: Object.freeze([0, 50, 150]),
  ROOM_LIST_THROTTLE_MS: 120,
});

export const MSG_TYPES = Object.freeze({
  // Client -> Server
  HELLO: 'hello',
  LIST_ROOMS: 'list_rooms',
  CREATE_ROOM: 'create_room',
  JOIN_ROOM: 'join_room',
  JOIN_SPECTATOR: 'join_spectator',
  LEAVE_ROOM: 'leave_room',
  SET_READY: 'set_ready',
  START_MATCH: 'start_match',
  REMATCH: 'rematch',
  PLAYER_INPUT: 'player_input',
  RECONNECT: 'reconnect',
  SET_LATENCY: 'set_latency',
  PING: 'ping',
  // Server -> Client
  WELCOME: 'welcome',
  ROOM_LIST: 'room_list',
  ROOM_JOINED: 'room_joined',
  SPECTATOR_JOINED: 'spectator_joined',
  ROOM_STATE: 'room_state',
  MATCH_STARTED: 'match_started',
  SNAPSHOT: 'snapshot',
  MATCH_ENDED: 'match_ended',
  RECONNECTED: 'reconnected',
  LATENCY_UPDATED: 'latency_updated',
  PONG: 'pong',
  ERROR: 'error',
});

export const HARBORS = Object.freeze({
  harbor_01_orbital_ring: Object.freeze({
    id: 'harbor_01_orbital_ring',
    name: '环轨一号货港',
    enName: 'Orbital Ring Bay 01',
    description: '中心聚变核心双通道护航，南北两条高速磁轨滑流直通泊位',
    berths: Object.freeze({
      cyan: Object.freeze({ x: 24, y: 195, w: 86, h: 250 }),
      solar: Object.freeze({ x: 970, y: 195, w: 86, h: 250 }),
    }),
    spawns: Object.freeze({
      cyan: Object.freeze([
        { x: 146, y: 245 },
        { x: 146, y: 395 },
      ]),
      solar: Object.freeze([
        { x: 934, y: 245 },
        { x: 934, y: 395 },
      ]),
    }),
    bulkheads: Object.freeze([
      { x: 300, y: 205, w: 54, h: 230 },
      { x: 726, y: 205, w: 54, h: 230 },
      { x: 472, y: 130, w: 136, h: 36 },
      { x: 472, y: 474, w: 136, h: 36 },
    ]),
    slipstreams: Object.freeze([
      { id: 'slip_north_west', x: 356, y: 52, w: 170, h: 52, ax: -1, ay: 0 },
      { id: 'slip_north_east', x: 554, y: 52, w: 170, h: 52, ax: 1, ay: 0 },
      { id: 'slip_south_west', x: 356, y: 536, w: 170, h: 52, ax: -1, ay: 0 },
      { id: 'slip_south_east', x: 554, y: 536, w: 170, h: 52, ax: 1, ay: 0 },
    ]),
    chutes: Object.freeze([
      { id: 'chute_nw', x: 252, y: 108, kind: 'std' },
      { id: 'chute_sw', x: 252, y: 532, kind: 'std' },
      { id: 'chute_center', x: 540, y: 320, kind: 'core' },
      { id: 'chute_ne', x: 828, y: 108, kind: 'std' },
      { id: 'chute_se', x: 828, y: 532, kind: 'std' },
    ]),
  }),

  harbor_02_slipstream_bay: Object.freeze({
    id: 'harbor_02_slipstream_bay',
    name: '滑流双闸中转站',
    enName: 'Slipstream Twin-Lock',
    description: '上下双向回流加速隧道配合交错闸门，考验惯性飘移与拦截切线',
    berths: Object.freeze({
      cyan: Object.freeze({ x: 24, y: 205, w: 84, h: 230 }),
      solar: Object.freeze({ x: 972, y: 205, w: 84, h: 230 }),
    }),
    spawns: Object.freeze({
      cyan: Object.freeze([
        { x: 148, y: 240 },
        { x: 148, y: 400 },
      ]),
      solar: Object.freeze([
        { x: 932, y: 240 },
        { x: 932, y: 400 },
      ]),
    }),
    bulkheads: Object.freeze([
      { x: 266, y: 158, w: 154, h: 42 },
      { x: 660, y: 440, w: 154, h: 42 },
      { x: 266, y: 440, w: 154, h: 42 },
      { x: 660, y: 158, w: 154, h: 42 },
      { x: 516, y: 256, w: 48, h: 128 },
    ]),
    slipstreams: Object.freeze([
      { id: 'slip_top', x: 240, y: 56, w: 600, h: 52, ax: 1, ay: 0 },
      { id: 'slip_bot', x: 240, y: 532, w: 600, h: 52, ax: -1, ay: 0 },
    ]),
    chutes: Object.freeze([
      { id: 'chute_top_mid', x: 540, y: 138, kind: 'std' },
      { id: 'chute_bot_mid', x: 540, y: 502, kind: 'std' },
      { id: 'chute_west_core', x: 422, y: 320, kind: 'core' },
      { id: 'chute_east_core', x: 658, y: 320, kind: 'core' },
      { id: 'chute_far_nw', x: 224, y: 320, kind: 'std' },
      { id: 'chute_far_se', x: 856, y: 320, kind: 'std' },
    ]),
  }),

  harbor_03_reactor_drydock: Object.freeze({
    id: 'harbor_03_reactor_drydock',
    name: '聚变船坞干船台',
    enName: 'Reactor Drydock',
    description: '对称船坞龙门架与中路纵向推进带，近距高频牵引打断对抗',
    berths: Object.freeze({
      cyan: Object.freeze({ x: 24, y: 185, w: 86, h: 270 }),
      solar: Object.freeze({ x: 970, y: 185, w: 86, h: 270 }),
    }),
    spawns: Object.freeze({
      cyan: Object.freeze([
        { x: 146, y: 235 },
        { x: 146, y: 405 },
      ]),
      solar: Object.freeze([
        { x: 934, y: 235 },
        { x: 934, y: 405 },
      ]),
    }),
    bulkheads: Object.freeze([
      { x: 265, y: 88, w: 50, h: 162 },
      { x: 265, y: 390, w: 50, h: 162 },
      { x: 765, y: 88, w: 50, h: 162 },
      { x: 765, y: 390, w: 50, h: 162 },
      { x: 460, y: 225, w: 32, h: 190 },
      { x: 588, y: 225, w: 32, h: 190 },
    ]),
    slipstreams: Object.freeze([
      { id: 'slip_mid_north', x: 508, y: 54, w: 64, h: 144, ax: 0, ay: 1 },
      { id: 'slip_mid_south', x: 508, y: 442, w: 64, h: 144, ax: 0, ay: -1 },
    ]),
    chutes: Object.freeze([
      { id: 'chute_center_core', x: 540, y: 320, kind: 'core' },
      { id: 'chute_nw', x: 392, y: 132, kind: 'std' },
      { id: 'chute_sw', x: 392, y: 508, kind: 'std' },
      { id: 'chute_ne', x: 688, y: 132, kind: 'std' },
      { id: 'chute_se', x: 688, y: 508, kind: 'std' },
    ]),
  }),
});

export const HARBOR_IDS = Object.freeze(Object.keys(HARBORS));

export function getHarbor(harborId) {
  return HARBORS[harborId] || HARBORS.harbor_01_orbital_ring;
}

export function createDeterministicRng(seed = 202607652) {
  let state = (seed >>> 0) || 1;
  return function nextFloat() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function round2(value) {
  return Math.round(value * 100) / 100;
}
