/**
 * StarHarbor Online (星港调度战) — 9-Direction Bulkhead-Aware 2v2 Tugboat Bot AI
 * Uses shared/physics.mjs lookahead so AI tugs glide around orbital bulkheads, leverage slipstreams,
 * intercept online enemy cargo carriers (skipping disconnected grace targets), and dock at own berth.
 */

import { SIM_CONFIG } from '../shared/constants.mjs';
import { stepTugKinematics } from '../shared/physics.mjs';

const STEER_DIRS = [
  { ax: 1, ay: 0 },
  { ax: 0.707, ay: 0.707 },
  { ax: 0, ay: 1 },
  { ax: -0.707, ay: 0.707 },
  { ax: -1, ay: 0 },
  { ax: -0.707, ay: -0.707 },
  { ax: 0, ay: -1 },
  { ax: 0.707, ay: -0.707 },
  { ax: 0, ay: 0 },
];

function berthCenter(berth) {
  return { x: berth.x + berth.w * 0.5, y: berth.y + berth.h * 0.5 };
}

function chooseTargetPoint(sim, bot) {
  const berth = sim.harbor.berths[bot.team];
  const home = berthCenter(berth);
  const carryCount = bot.carriedPods.length;
  const hasCore = bot.carriedPods.includes('core');

  // 1. Return to own orbital berth bay when laden or in clutch/overtime
  if (
    carryCount >= 2 ||
    (hasCore && carryCount >= 1) ||
    (carryCount >= 1 && (sim.overtime || sim.ticksLeft <= 240))
  ) {
    return { x: home.x, y: home.y, mode: 'dock' };
  }

  // 2. Opportunistic intercept of nearby adrift cargo pod
  let bestPod = null;
  let bestPodScore = Infinity;
  for (const pod of sim.adriftPods) {
    if (pod.victimGraceTicks > 0 && pod.victimId === bot.playerId) continue;
    const d = Math.hypot(pod.x - bot.x, pod.y - bot.y);
    const weight = pod.kind === 'core' ? 0.65 : 1.0;
    if (d < 290 && d * weight < bestPodScore) {
      bestPodScore = d * weight;
      bestPod = pod;
    }
  }
  if (bestPod && carryCount < SIM_CONFIG.MAX_CARRY_PODS) {
    return { x: bestPod.x, y: bestPod.y, mode: 'snatch' };
  }

  // 3. Intercept online enemy carrier if close and disruptor ready
  if (bot.disruptorCooldown <= 15 && carryCount < 2) {
    let bestEnemy = null;
    let bestDist = 250;
    for (const p of sim.players.values()) {
      if (p.team === bot.team || !p.connected || p.carriedPods.length === 0) continue;
      const d = Math.hypot(p.x - bot.x, p.y - bot.y);
      if (d < bestDist) {
        bestDist = d;
        bestEnemy = p;
      }
    }
    if (bestEnemy) return { x: bestEnemy.x, y: bestEnemy.y, mode: 'hunt' };
  }

  // 4. Head to highest-priority available freight chute
  let bestChute = null;
  let bestChuteCost = Infinity;
  for (const chute of sim.chutes) {
    if (!chute.available) continue;
    const d = Math.hypot(chute.x - bot.x, chute.y - bot.y);
    const priority = chute.kind === 'core' ? 0.78 : 1.0;
    // Slight slot separation so two friendly bots don't clump on the exact same chute
    const slotBias = bot.teamSlot === 0 ? (chute.y < 320 ? 0.88 : 1.08) : (chute.y >= 320 ? 0.88 : 1.08);
    const cost = d * priority * slotBias;
    if (cost < bestChuteCost) {
      bestChuteCost = cost;
      bestChute = chute;
    }
  }
  if (bestChute) return { x: bestChute.x, y: bestChute.y, mode: 'latch' };

  // 5. Fallback: return any carried pod or patrol mid-sector
  if (carryCount > 0) return { x: home.x, y: home.y, mode: 'dock' };
  return { x: SIM_CONFIG.WORLD_WIDTH * 0.5, y: bot.teamSlot === 0 ? 180 : 460, mode: 'patrol' };
}

export function computeBotInput(sim, bot) {
  if (!bot.connected || sim.status !== 'playing') {
    return { ax: 0, ay: 0, pulse: false };
  }

  const target = chooseTargetPoint(sim, bot);
  const distToTarget = Math.hypot(target.x - bot.x, target.y - bot.y);

  // Check whether to fire Tractor Disruptor pulse
  let pulse = false;
  if (bot.disruptorCooldown === 0 && bot.stunTicks === 0) {
    for (const enemy of sim.players.values()) {
      if (enemy.team === bot.team || !enemy.connected) continue;
      const d = Math.hypot(enemy.x - bot.x, enemy.y - bot.y);
      if (d <= SIM_CONFIG.DISRUPTOR_RANGE * 0.92 && (enemy.carriedPods.length > 0 || enemy.latchTargetId)) {
        pulse = true;
        break;
      }
    }
    if (!pulse && bot.carriedPods.length < SIM_CONFIG.MAX_CARRY_PODS) {
      for (const pod of sim.adriftPods) {
        const d = Math.hypot(pod.x - bot.x, pod.y - bot.y);
        if (d > SIM_CONFIG.ADRIFT_PICKUP_RANGE + 14 && d <= SIM_CONFIG.DISRUPTOR_PULL_RANGE * 0.9) {
          pulse = true;
          break;
        }
      }
    }
  }

  // If currently latching at target chute, brake gently to stay in range
  if (target.mode === 'latch' && distToTarget < SIM_CONFIG.LATCH_RANGE * 0.55) {
    return { ax: 0, ay: 0, pulse };
  }

  // Evaluate 9 candidate thrust vectors via 6-tick physics lookahead to avoid bulkhead snagging
  let bestDir = STEER_DIRS[8];
  let bestScore = Infinity;

  for (const dir of STEER_DIRS) {
    const probe = {
      x: bot.x,
      y: bot.y,
      vx: bot.vx,
      vy: bot.vy,
      heading: bot.heading,
      carriedPods: bot.carriedPods,
      stunTicks: bot.stunTicks,
      inSlipstream: bot.inSlipstream,
    };
    let collided = false;
    for (let step = 0; step < 6; step += 1) {
      const prevVx = probe.vx;
      const prevVy = probe.vy;
      stepTugKinematics(probe, dir, sim.harbor, SIM_CONFIG.DT);
      // Detect sharp velocity reversal indicating bulkhead impact
      if (prevVx * probe.vx + prevVy * probe.vy < -120) collided = true;
    }
    const remainingDist = Math.hypot(target.x - probe.x, target.y - probe.y);
    const penalty = collided ? 85 : 0;
    const score = remainingDist + penalty;
    if (score < bestScore) {
      bestScore = score;
      bestDir = dir;
    }
  }

  return { ax: bestDir.ax, ay: bestDir.ay, pulse };
}
