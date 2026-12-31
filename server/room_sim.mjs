/**
 * StarHarbor Online (星港调度战) — v0.3 Pure-Function 30Hz Authoritative Harbor Simulation Core
 * Adds Tractor Disruptor pulse, adrift cargo physics & magnetic snatch, berth docking scoring,
 * and 120s zero-drift integer-tick timer with sudden-death overtime settlement.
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
  pointInRect,
  stepAdriftPodKinematics,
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

export function startSimMatch(sim, { incrementEpoch = false } = {}) {
  if (incrementEpoch) sim.matchEpoch += 1;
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
    pulse: Boolean(tug.input.pulse || input.pulse),
    seq: tug.lastInputSeq,
  };
  return true;
}

function triggerDisruptor(sim, caster) {
  caster.disruptorCooldown = SIM_CONFIG.DISRUPTOR_COOLDOWN_TICKS;
  sim.events.push({
    kind: 'disruptor_pulse',
    player_id: caster.playerId,
    team: caster.team,
    x: caster.x,
    y: caster.y,
  });

  // 1. Pull nearby adrift cargo pods sharply toward caster (magnetic snatch)
  const pullR2 = SIM_CONFIG.DISRUPTOR_PULL_RANGE * SIM_CONFIG.DISRUPTOR_PULL_RANGE;
  for (const pod of sim.adriftPods) {
    const dx = caster.x - pod.x;
    const dy = caster.y - pod.y;
    const d2 = dx * dx + dy * dy;
    if (d2 > 1 && d2 <= pullR2) {
      const dist = Math.sqrt(d2);
      pod.vx = round2((dx / dist) * 240);
      pod.vy = round2((dy / dist) * 240);
    }
  }

  // 2. Sever enemy tractor tethers & destabilize online enemies within range
  // Strictly skips disconnected offline tugs during 15s reconnect grace (offline grace immunity).
  const hitR2 = SIM_CONFIG.DISRUPTOR_RANGE * SIM_CONFIG.DISRUPTOR_RANGE;
  for (const target of sim.players.values()) {
    if (target.playerId === caster.playerId || target.team === caster.team) continue;
    if (!target.connected) continue;
    const dx = target.x - caster.x;
    const dy = target.y - caster.y;
    const d2 = dx * dx + dy * dy;
    if (d2 > hitR2) continue;

    const dist = Math.max(1, Math.sqrt(d2));
    const nx = dx / dist;
    const ny = dy / dist;
    target.stunTicks = SIM_CONFIG.DISRUPTOR_STUN_TICKS;
    target.vx = round2(target.vx + nx * SIM_CONFIG.DISRUPTOR_KNOCK_IMPULSE);
    target.vy = round2(target.vy + ny * SIM_CONFIG.DISRUPTOR_KNOCK_IMPULSE);

    for (const chute of sim.chutes) {
      if (chute.latchingBy === target.playerId) {
        chute.latchingBy = null;
        chute.latchProgress = 0;
      }
    }
    target.latchTargetId = null;
    target.latchProgress = 0;

    if (target.carriedPods.length > 0) {
      // Knock loose up to 2 carried pods, preferring high-value core pods first
      const dropCount = Math.min(2, target.carriedPods.length);
      const droppedKinds = [];
      for (let k = 0; k < dropCount; k += 1) {
        const coreIdx = target.carriedPods.indexOf('core');
        if (coreIdx >= 0) droppedKinds.push(target.carriedPods.splice(coreIdx, 1)[0]);
        else droppedKinds.push(target.carriedPods.pop());
      }
      for (let idx = 0; idx < droppedKinds.length; idx += 1) {
        const spread = (idx === 0 ? -0.45 : 0.45) + (sim.rng() - 0.5) * 0.25;
        const baseAngle = Math.atan2(ny, nx) + spread;
        const speed = SIM_CONFIG.DISRUPTOR_POD_SCATTER_SPEED + sim.rng() * 35;
        sim.adriftPods.push({
          id: `pod_${sim.nextAdriftId++}`,
          kind: droppedKinds[idx],
          x: round2(target.x + Math.cos(baseAngle) * 18),
          y: round2(target.y + Math.sin(baseAngle) * 18),
          vx: round2(Math.cos(baseAngle) * speed),
          vy: round2(Math.sin(baseAngle) * speed),
          ttl: SIM_CONFIG.ADRIFT_LIFETIME_TICKS,
          victimId: target.playerId,
          victimGraceTicks: 18,
        });
      }
      sim.events.push({
        kind: 'pods_knocked',
        attacker_id: caster.playerId,
        target_id: target.playerId,
        dropped_count: droppedKinds.length,
        dropped_kinds: droppedKinds,
        x: target.x,
        y: target.y,
      });
    }
  }
}

function finalizeMatch(sim, winner, endReason) {
  sim.status = 'finished';
  sim.winner = winner;
  sim.endReason = endReason;
  sim.events.push({
    kind: 'match_ended',
    winner,
    end_reason: endReason,
    scores: { cyan: sim.scores.cyan, solar: sim.scores.solar },
  });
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

  // 2. Step online tugboat kinematics & Disruptor triggers
  for (const tug of sim.players.values()) {
    if (!tug.connected) {
      tug.vx = 0;
      tug.vy = 0;
      tug.latchTargetId = null;
      tug.latchProgress = 0;
      tug.input.pulse = false;
      continue;
    }
    if (tug.stunTicks > 0) tug.stunTicks -= 1;
    if (tug.disruptorCooldown > 0) tug.disruptorCooldown -= 1;

    const wantPulse = Boolean(tug.input.pulse);
    tug.input.pulse = false;

    stepTugKinematics(tug, tug.input, sim.harbor, dt);

    if (wantPulse && tug.stunTicks === 0 && tug.disruptorCooldown === 0) {
      triggerDisruptor(sim, tug);
    }
  }

  // 3. Step adrift cargo pods & instant magnetic snatch
  const pickupR2 = SIM_CONFIG.ADRIFT_PICKUP_RANGE * SIM_CONFIG.ADRIFT_PICKUP_RANGE;
  for (let i = sim.adriftPods.length - 1; i >= 0; i -= 1) {
    const pod = sim.adriftPods[i];
    pod.ttl -= 1;
    if (pod.victimGraceTicks > 0) pod.victimGraceTicks -= 1;
    if (pod.ttl <= 0) {
      sim.adriftPods.splice(i, 1);
      continue;
    }
    stepAdriftPodKinematics(pod, sim.harbor, dt);

    let picker = null;
    let bestD2 = pickupR2;
    for (const tug of sim.players.values()) {
      if (!tug.connected || tug.stunTicks > 0) continue;
      if (tug.carriedPods.length >= SIM_CONFIG.MAX_CARRY_PODS) continue;
      if (pod.victimGraceTicks > 0 && pod.victimId === tug.playerId) continue;
      const dx = tug.x - pod.x;
      const dy = tug.y - pod.y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= bestD2) {
        bestD2 = d2;
        picker = tug;
      }
    }
    if (picker) {
      picker.carriedPods.push(pod.kind);
      sim.adriftPods.splice(i, 1);
      sim.events.push({
        kind: 'pod_stolen',
        player_id: picker.playerId,
        team: picker.team,
        pod_kind: pod.kind,
        x: picker.x,
        y: picker.y,
      });
    }
  }

  // 4. Tractor beam cargo latching at freight chutes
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

  // 5. Berth Docking Scoring (strictly online tugs only)
  for (const tug of sim.players.values()) {
    if (!tug.connected || tug.carriedPods.length === 0) continue;
    const berth = sim.harbor.berths[tug.team];
    if (berth && pointInRect(tug.x, tug.y, berth)) {
      const points = computeCargoValue(tug.carriedPods);
      const podCount = tug.carriedPods.length;
      tug.carriedPods = [];
      tug.dockedScore += points;
      sim.scores[tug.team] += points;
      sim.events.push({
        kind: 'berth_docked',
        player_id: tug.playerId,
        team: tug.team,
        points,
        pod_count: podCount,
        x: tug.x,
        y: tug.y,
        scores: { cyan: sim.scores.cyan, solar: sim.scores.solar },
      });
    }
  }

  // 6. Target score & zero-drift integer-tick overtime / match settlement
  if (sim.scores.cyan >= sim.targetScore || sim.scores.solar >= sim.targetScore) {
    if (sim.scores.cyan !== sim.scores.solar) {
      finalizeMatch(sim, sim.scores.cyan > sim.scores.solar ? TEAMS.CYAN : TEAMS.SOLAR, 'target_score');
      return sim.events;
    }
  }

  if (sim.overtime) {
    if (sim.scores.cyan !== sim.scores.solar) {
      finalizeMatch(
        sim,
        sim.scores.cyan > sim.scores.solar ? TEAMS.CYAN : TEAMS.SOLAR,
        'overtime_sudden_death'
      );
    }
    return sim.events;
  }

  if (sim.ticksLeft > 0) sim.ticksLeft -= 1;
  if (sim.ticksLeft <= 0) {
    if (sim.scores.cyan !== sim.scores.solar) {
      finalizeMatch(sim, sim.scores.cyan > sim.scores.solar ? TEAMS.CYAN : TEAMS.SOLAR, 'time_expired');
    } else {
      sim.overtime = true;
      sim.events.push({ kind: 'overtime_started', tick: sim.tick });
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
