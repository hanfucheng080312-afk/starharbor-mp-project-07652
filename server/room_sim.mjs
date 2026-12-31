/**
 * StarHarbor Online (星港调度战) — v0.2 Pure-Function 30Hz Authoritative Harbor Simulation Core
 * Zero network dependencies: deterministic tugboat inertial kinematics, 3 orbital harbors & tractor cargo latching.
 */

import {
  SIM_CONFIG,
  TEAMS,
  createDeterministicRng,
  getHarbor,
  round2,
} from '../shared/constants.mjs';
import {
  computeCargoValue,
  computeCargoWeight,
  stepTugKinematics,
} from '../shared/physics.mjs';

export function createSimState({
  roomCode = 'LOCAL0',
  harborId = 'harbor_01_orbital_ring',
  matchDurationS = SIM_CONFIG.DEFAULT_MATCH_DURATION_S,
  targetScore = SIM_CONFIG.DEFAULT_TARGET_SCORE,
  seed = 202607652,
} = {}) {
  const harbor = getHarbor(harborId);
  const durationTicks = Math.max(30, Math.round(matchDurationS * SIM_CONFIG.TICK_RATE));
  return {
    roomCode,
    harborId: harbor.id,
    harbor,
    status: 'lobby',
    tick: 0,
    matchEpoch: 1,
    matchDurationS,
    targetScore,
    ticksLeft: durationTicks,
    overtime: false,
    winner: null,
    endReason: null,
    scores: { cyan: 0, solar: 0 },
    rng: createDeterministicRng(seed),
    players: new Map(),
    chutes: harbor.chutes.map((c) => ({
      id: c.id,
      x: c.x,
      y: c.y,
      kind: c.kind,
      available: true,
      respawnTicks: 0,
      latchingBy: null,
      latchProgress: 0,
      latchDuration: c.kind === 'core' ? SIM_CONFIG.LATCH_TICKS_CORE : SIM_CONFIG.LATCH_TICKS_STD,
    })),
    adriftPods: [],
    nextAdriftId: 1,
    events: [],
  };
}

export function addPlayerToSim(sim, { playerId, name, team, teamSlot = 0, isBot = false, connected = true }) {
  const spawnList = sim.harbor.spawns[team] || sim.harbor.spawns.cyan;
  const spawn = spawnList[teamSlot % spawnList.length];
  const heading = team === TEAMS.CYAN ? 0 : Math.PI;
  const tug = {
    playerId,
    name,
    team,
    teamSlot,
    isBot: Boolean(isBot),
    connected: Boolean(connected),
    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,
    heading: round2(heading),
    inSlipstream: false,
    carriedPods: [],
    dockedScore: 0,
    disruptorCooldown: 0,
    stunTicks: 0,
    latchTargetId: null,
    latchProgress: 0,
    lastInputSeq: 0,
    input: { ax: 0, ay: 0, pulse: false, seq: 0 },
  };
  sim.players.set(playerId, tug);
  return tug;
}

export function removePlayerFromSim(sim, playerId) {
  sim.players.delete(playerId);
  for (const chute of sim.chutes) {
    if (chute.latchingBy === playerId) {
      chute.latchingBy = null;
      chute.latchProgress = 0;
    }
  }
}

export function startSimMatch(sim) {
  sim.status = 'playing';
  sim.tick = 0;
  sim.ticksLeft = Math.max(30, Math.round(sim.matchDurationS * SIM_CONFIG.TICK_RATE));
  sim.overtime = false;
  sim.winner = null;
  sim.endReason = null;
  sim.scores = { cyan: 0, solar: 0 };
  sim.adriftPods = [];
  sim.events = [];

  for (const chute of sim.chutes) {
    chute.available = true;
    chute.respawnTicks = 0;
    chute.latchingBy = null;
    chute.latchProgress = 0;
  }

  for (const tug of sim.players.values()) {
    const spawnList = sim.harbor.spawns[tug.team] || sim.harbor.spawns.cyan;
    const spawn = spawnList[tug.teamSlot % spawnList.length];
    tug.x = spawn.x;
    tug.y = spawn.y;
    tug.vx = 0;
    tug.vy = 0;
    tug.heading = round2(tug.team === TEAMS.CYAN ? 0 : Math.PI);
    tug.inSlipstream = false;
    tug.carriedPods = [];
    tug.dockedScore = 0;
    tug.disruptorCooldown = 0;
    tug.stunTicks = 0;
    tug.latchTargetId = null;
    tug.latchProgress = 0;
    tug.input = { ax: 0, ay: 0, pulse: false, seq: tug.lastInputSeq };
  }
}

export function applyPlayerInput(sim, playerId, input) {
  const tug = sim.players.get(playerId);
  if (!tug || !tug.connected) return false;
  const seq = Number(input.seq ?? input.input_seq ?? tug.lastInputSeq);
  if (seq >= tug.lastInputSeq) {
    tug.lastInputSeq = seq;
  }
  tug.input = {
    ax: Number(input.ax ?? input.dx ?? 0),
    ay: Number(input.ay ?? input.dy ?? 0),
    pulse: Boolean(input.pulse),
    seq: tug.lastInputSeq,
  };
  return true;
}

export function stepSim(sim, dt = SIM_CONFIG.DT) {
  sim.events = [];
  if (sim.status !== 'playing') return sim.events;

  sim.tick += 1;

  // 1. Update chute respawns
  for (const chute of sim.chutes) {
    if (!chute.available) {
      chute.respawnTicks -= 1;
      if (chute.respawnTicks <= 0) {
        chute.available = true;
        chute.respawnTicks = 0;
        sim.events.push({ kind: 'chute_ready', chute_id: chute.id, pod_kind: chute.kind });
      }
    }
  }

  // 2. Step online tugboat kinematics
  for (const tug of sim.players.values()) {
    if (!tug.connected) {
      tug.vx = 0;
      tug.vy = 0;
      tug.latchTargetId = null;
      tug.latchProgress = 0;
      continue;
    }
    if (tug.stunTicks > 0) tug.stunTicks -= 1;
    if (tug.disruptorCooldown > 0) tug.disruptorCooldown -= 1;
    stepTugKinematics(tug, tug.input, sim.harbor, dt);
    tug.input.pulse = false;
  }

  // 3. Tractor beam cargo latching at freight chutes
  for (const chute of sim.chutes) {
    if (!chute.available) {
      chute.latchingBy = null;
      chute.latchProgress = 0;
      continue;
    }
    let bestTug = null;
    let bestDistSq = SIM_CONFIG.LATCH_RANGE * SIM_CONFIG.LATCH_RANGE;
    for (const tug of sim.players.values()) {
      if (!tug.connected || tug.stunTicks > 0) continue;
      if (tug.carriedPods.length >= SIM_CONFIG.MAX_CARRY_PODS) continue;
      const dx = tug.x - chute.x;
      const dy = tug.y - chute.y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= bestDistSq) {
        bestDistSq = d2;
        bestTug = tug;
      }
    }
    if (!bestTug) {
      chute.latchingBy = null;
      chute.latchProgress = 0;
      continue;
    }
    if (chute.latchingBy !== bestTug.playerId) {
      chute.latchingBy = bestTug.playerId;
      chute.latchProgress = 1;
    } else {
      chute.latchProgress += 1;
    }
    bestTug.latchTargetId = chute.id;
    bestTug.latchProgress = round2(chute.latchProgress / chute.latchDuration);

    if (chute.latchProgress >= chute.latchDuration) {
      bestTug.carriedPods.push(chute.kind);
      chute.available = false;
      chute.respawnTicks =
        chute.kind === 'core' ? SIM_CONFIG.CHUTE_RESPAWN_TICKS_CORE : SIM_CONFIG.CHUTE_RESPAWN_TICKS_STD;
      chute.latchingBy = null;
      chute.latchProgress = 0;
      bestTug.latchTargetId = null;
      bestTug.latchProgress = 0;
      sim.events.push({
        kind: 'pod_latched',
        player_id: bestTug.playerId,
        team: bestTug.team,
        chute_id: chute.id,
        pod_kind: chute.kind,
        x: chute.x,
        y: chute.y,
      });
    }
  }

  for (const tug of sim.players.values()) {
    const active = sim.chutes.some((c) => c.latchingBy === tug.playerId);
    if (!active) {
      tug.latchTargetId = null;
      tug.latchProgress = 0;
    }
  }

  return sim.events;
}

export function serializeSnapshot(sim, { includeEvents = true } = {}) {
  const players = [];
  for (const t of sim.players.values()) {
    players.push({
      player_id: t.playerId,
      name: t.name,
      team: t.team,
      team_slot: t.teamSlot,
      is_bot: t.isBot,
      connected: t.connected,
      x: t.x,
      y: t.y,
      vx: t.vx,
      vy: t.vy,
      heading: t.heading,
      in_slipstream: t.inSlipstream,
      carried_pods: [...t.carriedPods],
      cargo_weight: round2(computeCargoWeight(t.carriedPods)),
      cargo_value: computeCargoValue(t.carriedPods),
      docked_score: t.dockedScore,
      disruptor_cd: t.disruptorCooldown,
      stun_ticks: t.stunTicks,
      latch_target_id: t.latchTargetId,
      latch_progress: t.latchProgress,
      ack_seq: t.lastInputSeq,
    });
  }

  return {
    type: 'snapshot',
    room_code: sim.roomCode,
    harbor_id: sim.harborId,
    status: sim.status,
    match_epoch: sim.matchEpoch,
    tick: sim.tick,
    time_left_s: round2(sim.ticksLeft / SIM_CONFIG.TICK_RATE),
    overtime: sim.overtime,
    winner: sim.winner,
    end_reason: sim.endReason,
    target_score: sim.targetScore,
    scores: { cyan: sim.scores.cyan, solar: sim.scores.solar },
    players,
    chutes: sim.chutes.map((c) => ({
      id: c.id,
      x: c.x,
      y: c.y,
      kind: c.kind,
      available: c.available,
      respawn_s: round2(c.respawnTicks / SIM_CONFIG.TICK_RATE),
      latching_by: c.latchingBy,
      latch_ratio: round2(c.latchProgress / c.latchDuration),
    })),
    adrift_pods: sim.adriftPods.map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      vx: p.vx,
      vy: p.vy,
      kind: p.kind,
    })),
    events: includeEvents ? sim.events : [],
  };
}
