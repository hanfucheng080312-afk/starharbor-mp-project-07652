/**
 * StarHarbor Online (星港调度战) — Visibility-Graph Waypoint & Stall-Resistant 2v2 Tugboat Bot AI
 * Builds a deterministic bulkhead-inflated visibility graph per harbor, routes via A* with
 * string-pulling, uses shared/physics.mjs 6-tick lookahead for smooth cornering, separates
 * teammates, skips disconnected grace targets, and recovers from any corner pinch deterministically.
 */

import { SIM_CONFIG, clamp } from '../shared/constants.mjs';
import { stepTugKinematics } from '../shared/physics.mjs';

const BASE_STEER_DIRS = [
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

const LOS_PAD = SIM_CONFIG.TUG_RADIUS + 3.5; // 22.5px clearance for line-of-sight
const NODE_PAD = SIM_CONFIG.TUG_RADIUS + 5.5; // 24.5px clearance for static graph waypoints
const CORNER_OFFSET = SIM_CONFIG.TUG_RADIUS + 18; // 37px smooth corner rounding offset
const ARENA_MARGIN = SIM_CONFIG.TUG_RADIUS + 12; // 31px safe distance from perimeter wall

const navGraphCache = new Map();
const stallTrackers = new WeakMap();

function segmentIntersectsBox(ax, ay, bx, by, minX, minY, maxX, maxY) {
  const dx = bx - ax;
  const dy = by - ay;
  let tmin = 0;
  let tmax = 1;

  if (Math.abs(dx) < 1e-9) {
    if (ax < minX || ax > maxX) return false;
  } else {
    let t1 = (minX - ax) / dx;
    let t2 = (maxX - ax) / dx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }

  if (Math.abs(dy) < 1e-9) {
    if (ay < minY || ay > maxY) return false;
  } else {
    let t1 = (minY - ay) / dy;
    let t2 = (maxY - ay) / dy;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }

  return true;
}

function pointInsideAnyWall(x, y, bulkheads, pad) {
  if (!bulkheads) return false;
  for (const w of bulkheads) {
    if (x >= w.x - pad && x <= w.x + w.w + pad && y >= w.y - pad && y <= w.y + w.h + pad) {
      return true;
    }
  }
  return false;
}

function isSegmentClear(ax, ay, bx, by, bulkheads, pad = LOS_PAD) {
  if (!bulkheads || bulkheads.length === 0) return true;
  for (const w of bulkheads) {
    if (segmentIntersectsBox(ax, ay, bx, by, w.x - pad, w.y - pad, w.x + w.w + pad, w.y + w.h + pad)) {
      return false;
    }
  }
  return true;
}

function pushOutOfInflatedWalls(x, y, bulkheads, pad = LOS_PAD + 1) {
  let px = clamp(x, ARENA_MARGIN, SIM_CONFIG.WORLD_WIDTH - ARENA_MARGIN);
  let py = clamp(y, ARENA_MARGIN, SIM_CONFIG.WORLD_HEIGHT - ARENA_MARGIN);
  if (!bulkheads) return { x: px, y: py };

  for (let pass = 0; pass < 3; pass += 1) {
    let shifted = false;
    for (const w of bulkheads) {
      const minX = w.x - pad;
      const maxX = w.x + w.w + pad;
      const minY = w.y - pad;
      const maxY = w.y + w.h + pad;
      if (px > minX && px < maxX && py > minY && py < maxY) {
        const dLeft = px - minX;
        const dRight = maxX - px;
        const dTop = py - minY;
        const dBot = maxY - py;
        const m = Math.min(dLeft, dRight, dTop, dBot);
        if (m === dLeft) px = minX - 1;
        else if (m === dRight) px = maxX + 1;
        else if (m === dTop) py = minY - 1;
        else py = maxY + 1;
        px = clamp(px, SIM_CONFIG.TUG_RADIUS + 8, SIM_CONFIG.WORLD_WIDTH - SIM_CONFIG.TUG_RADIUS - 8);
        py = clamp(py, SIM_CONFIG.TUG_RADIUS + 8, SIM_CONFIG.WORLD_HEIGHT - SIM_CONFIG.TUG_RADIUS - 8);
        shifted = true;
      }
    }
    if (!shifted) break;
  }
  return { x: px, y: py };
}

function slipstreamEdgeMultiplier(ax, ay, bx, by, slipstreams) {
  if (!slipstreams || slipstreams.length === 0) return 1;
  const mx = (ax + bx) * 0.5;
  const my = (ay + by) * 0.5;
  const len = Math.hypot(bx - ax, by - ay);
  if (len < 1) return 1;
  const ux = (bx - ax) / len;
  const uy = (by - ay) / len;
  for (const lane of slipstreams) {
    if (mx >= lane.x && mx <= lane.x + lane.w && my >= lane.y && my <= lane.y + lane.h) {
      const align = ux * lane.ax + uy * lane.ay;
      if (align > 0.45) return 0.86;
      if (align < -0.45) return 1.18;
    }
  }
  return 1;
}

function getNavGraph(harbor) {
  const cached = navGraphCache.get(harbor.id);
  if (cached) return cached;

  const W = SIM_CONFIG.WORLD_WIDTH;
  const H = SIM_CONFIG.WORLD_HEIGHT;
  const rawPoints = [];

  // Inflated bulkhead corner waypoints
  for (const w of harbor.bulkheads || []) {
    rawPoints.push(
      { x: w.x - CORNER_OFFSET, y: w.y - CORNER_OFFSET },
      { x: w.x + w.w + CORNER_OFFSET, y: w.y - CORNER_OFFSET },
      { x: w.x - CORNER_OFFSET, y: w.y + w.h + CORNER_OFFSET },
      { x: w.x + w.w + CORNER_OFFSET, y: w.y + w.h + CORNER_OFFSET },
      // Mid-edge clearance anchors for narrow perimeter gaps
      { x: w.x + w.w * 0.5, y: w.y - CORNER_OFFSET },
      { x: w.x + w.w * 0.5, y: w.y + w.h + CORNER_OFFSET }
    );
  }

  // Tactical corridor, chute, slipstream & berth entry waypoints
  for (const chute of harbor.chutes || []) {
    rawPoints.push({ x: chute.x, y: chute.y });
  }
  for (const lane of harbor.slipstreams || []) {
    rawPoints.push(
      { x: lane.x + 28, y: lane.y + lane.h * 0.5 },
      { x: lane.x + lane.w - 28, y: lane.y + lane.h * 0.5 },
      { x: lane.x + lane.w * 0.5, y: lane.y + 24 },
      { x: lane.x + lane.w * 0.5, y: lane.y + lane.h - 24 }
    );
  }
  for (const teamKey of ['cyan', 'solar']) {
    const b = harbor.berths?.[teamKey];
    if (!b) continue;
    const cx = b.x + b.w * 0.5;
    rawPoints.push(
      { x: cx, y: b.y + 42 },
      { x: cx, y: b.y + b.h * 0.5 },
      { x: cx, y: b.y + b.h - 42 }
    );
  }
  rawPoints.push(
    { x: W * 0.5, y: H * 0.5 },
    { x: W * 0.5, y: 120 },
    { x: W * 0.5, y: H - 120 },
    { x: 185, y: 120 },
    { x: 185, y: H - 120 },
    { x: W - 185, y: 120 },
    { x: W - 185, y: H - 120 }
  );

  // Filter valid free-space points & deduplicate close vertices
  const nodes = [];
  for (const pt of rawPoints) {
    const x = clamp(pt.x, ARENA_MARGIN, W - ARENA_MARGIN);
    const y = clamp(pt.y, ARENA_MARGIN, H - ARENA_MARGIN);
    if (pointInsideAnyWall(x, y, harbor.bulkheads, NODE_PAD)) continue;
    let dup = false;
    for (const existing of nodes) {
      if (Math.hypot(existing.x - x, existing.y - y) < 16) {
        dup = true;
        break;
      }
    }
    if (!dup) nodes.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
  }

  // Directed visibility adjacency list (accounts for slipstream flow direction)
  const adj = Array.from({ length: nodes.length }, () => []);
  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      const a = nodes[i];
      const b = nodes[j];
      if (!isSegmentClear(a.x, a.y, b.x, b.y, harbor.bulkheads, LOS_PAD)) continue;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const wAB = dist * slipstreamEdgeMultiplier(a.x, a.y, b.x, b.y, harbor.slipstreams);
      const wBA = dist * slipstreamEdgeMultiplier(b.x, b.y, a.x, a.y, harbor.slipstreams);
      adj[i].push({ to: j, cost: wAB });
      adj[j].push({ to: i, cost: wBA });
    }
  }

  const graph = { nodes, adj };
  navGraphCache.set(harbor.id, graph);
  return graph;
}

function planWaypoint(harbor, startX, startY, goalX, goalY) {
  const bulkheads = harbor.bulkheads || [];
  const safeStart = pushOutOfInflatedWalls(startX, startY, bulkheads, LOS_PAD + 1);
  const safeGoal = pushOutOfInflatedWalls(goalX, goalY, bulkheads, LOS_PAD + 1);
  const directDist = Math.hypot(goalX - startX, goalY - startY);

  // Fast path: unobstructed direct line of sight
  if (
    isSegmentClear(safeStart.x, safeStart.y, safeGoal.x, safeGoal.y, bulkheads, LOS_PAD) &&
    isSegmentClear(startX, startY, goalX, goalY, bulkheads, SIM_CONFIG.TUG_RADIUS + 1.5)
  ) {
    return {
      x: goalX,
      y: goalY,
      pathDist: directDist,
      direct: true,
    };
  }

  const { nodes, adj } = getNavGraph(harbor);
  const N = nodes.length;
  const GOAL_IDX = N;

  // Connect start and goal to visible graph nodes
  const gScore = new Float64Array(N + 1).fill(Infinity);
  const fScore = new Float64Array(N + 1).fill(Infinity);
  const parent = new Int32Array(N + 1).fill(-1);
  const closed = new Uint8Array(N + 1);
  const open = [];

  const goalLinks = new Float64Array(N).fill(Infinity);
  let goalConnected = 0;
  for (let i = 0; i < N; i += 1) {
    const n = nodes[i];
    if (isSegmentClear(n.x, n.y, safeGoal.x, safeGoal.y, bulkheads, LOS_PAD)) {
      const d = Math.hypot(safeGoal.x - n.x, safeGoal.y - n.y);
      goalLinks[i] = d * slipstreamEdgeMultiplier(n.x, n.y, safeGoal.x, safeGoal.y, harbor.slipstreams);
      goalConnected += 1;
    }
  }
  // Defensive fallback if goal is tucked inside a tight corner
  if (goalConnected === 0 && N > 0) {
    const nearest = nodes
      .map((n, idx) => ({ idx, d: Math.hypot(safeGoal.x - n.x, safeGoal.y - n.y) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 3);
    for (const item of nearest) goalLinks[item.idx] = item.d + 40;
  }

  let startConnected = 0;
  for (let i = 0; i < N; i += 1) {
    const n = nodes[i];
    if (isSegmentClear(safeStart.x, safeStart.y, n.x, n.y, bulkheads, LOS_PAD)) {
      const d = Math.hypot(n.x - safeStart.x, n.y - safeStart.y);
      const cost = d * slipstreamEdgeMultiplier(safeStart.x, safeStart.y, n.x, n.y, harbor.slipstreams);
      gScore[i] = cost;
      fScore[i] = cost + Math.hypot(safeGoal.x - n.x, safeGoal.y - n.y) * 0.85;
      parent[i] = -2; // -2 marks direct child of start
      open.push(i);
      startConnected += 1;
    }
  }
  if (startConnected === 0 && N > 0) {
    const nearest = nodes
      .map((n, idx) => ({ idx, d: Math.hypot(safeStart.x - n.x, safeStart.y - n.y) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 3);
    for (const item of nearest) {
      gScore[item.idx] = item.d + 40;
      fScore[item.idx] = gScore[item.idx] + Math.hypot(safeGoal.x - nodes[item.idx].x, safeGoal.y - nodes[item.idx].y) * 0.85;
      parent[item.idx] = -2;
      open.push(item.idx);
    }
  }

  // Run A* over compact visibility graph (~35–48 nodes)
  while (open.length > 0) {
    let bestPos = 0;
    for (let k = 1; k < open.length; k += 1) {
      if (fScore[open[k]] < fScore[open[bestPos]]) bestPos = k;
    }
    const curr = open[bestPos];
    open[bestPos] = open[open.length - 1];
    open.pop();

    if (closed[curr]) continue;
    closed[curr] = 1;
    if (curr === GOAL_IDX) break;

    // Edge to goal
    if (goalLinks[curr] < Infinity) {
      const candG = gScore[curr] + goalLinks[curr];
      if (candG < gScore[GOAL_IDX]) {
        gScore[GOAL_IDX] = candG;
        fScore[GOAL_IDX] = candG;
        parent[GOAL_IDX] = curr;
        open.push(GOAL_IDX);
      }
    }

    // Graph neighbors
    for (const edge of adj[curr]) {
      const nb = edge.to;
      if (closed[nb]) continue;
      const candG = gScore[curr] + edge.cost;
      if (candG < gScore[nb]) {
        gScore[nb] = candG;
        fScore[nb] = candG + Math.hypot(safeGoal.x - nodes[nb].x, safeGoal.y - nodes[nb].y) * 0.85;
        parent[nb] = curr;
        open.push(nb);
      }
    }
  }

  if (parent[GOAL_IDX] === -1) {
    return { x: goalX, y: goalY, pathDist: directDist + 240, direct: false };
  }

  // Reconstruct waypoint chain from start -> ... -> goal
  const chain = [];
  let cur = parent[GOAL_IDX];
  let guard = 0;
  while (cur >= 0 && guard < N + 2) {
    chain.push(nodes[cur]);
    cur = parent[cur];
    guard += 1;
  }
  chain.reverse();
  chain.push({ x: goalX, y: goalY });

  // String-pull: skip first waypoint once within turn radius & next waypoint is clear
  let wpIdx = 0;
  while (wpIdx + 1 < chain.length) {
    const wp = chain[wpIdx];
    const nextWp = chain[wpIdx + 1];
    const dWp = Math.hypot(wp.x - startX, wp.y - startY);
    if (dWp < 32 && isSegmentClear(safeStart.x, safeStart.y, nextWp.x, nextWp.y, bulkheads, LOS_PAD)) {
      wpIdx += 1;
    } else {
      break;
    }
  }

  const chosen = chain[wpIdx];
  return {
    x: chosen.x,
    y: chosen.y,
    pathDist: gScore[GOAL_IDX],
    direct: false,
  };
}

function chooseBerthDockPoint(harbor, bot) {
  const berth = harbor.berths[bot.team];
  const cx = berth.x + berth.w * 0.5;
  const candidates = [
    { x: cx, y: clamp(bot.y, berth.y + 34, berth.y + berth.h - 34) },
    { x: cx, y: berth.y + 38 },
    { x: cx, y: berth.y + berth.h * 0.5 },
    { x: cx, y: berth.y + berth.h - 38 },
  ];
  let best = candidates[0];
  let bestPlan = planWaypoint(harbor, bot.x, bot.y, best.x, best.y);
  for (let i = 1; i < candidates.length; i += 1) {
    const p = planWaypoint(harbor, bot.x, bot.y, candidates[i].x, candidates[i].y);
    if (p.pathDist < bestPlan.pathDist) {
      bestPlan = p;
      best = candidates[i];
    }
  }
  return { x: best.x, y: best.y, mode: 'dock', plan: bestPlan };
}

function chooseTargetPoint(sim, bot) {
  const harbor = sim.harbor;
  const carryCount = bot.carriedPods.length;
  const hasCore = bot.carriedPods.includes('core');

  // 1. Return to own orbital berth bay when laden or in clutch/overtime
  if (
    carryCount >= 2 ||
    (hasCore && carryCount >= 1) ||
    (carryCount >= 1 && (sim.overtime || sim.ticksLeft <= 240))
  ) {
    return chooseBerthDockPoint(harbor, bot);
  }

  // 2. Opportunistic intercept of nearby adrift cargo pod (path-distance aware)
  let bestPod = null;
  let bestPodPlan = null;
  let bestPodScore = Infinity;
  if (carryCount < SIM_CONFIG.MAX_CARRY_PODS) {
    for (const pod of sim.adriftPods) {
      if (pod.victimGraceTicks > 0 && pod.victimId === bot.playerId) continue;
      const directD = Math.hypot(pod.x - bot.x, pod.y - bot.y);
      if (directD > 360) continue;
      const plan = planWaypoint(harbor, bot.x, bot.y, pod.x, pod.y);
      const weight = pod.kind === 'core' ? 0.62 : 1.0;
      const score = plan.pathDist * weight;
      if (plan.pathDist < 380 && score < bestPodScore) {
        bestPodScore = score;
        bestPod = pod;
        bestPodPlan = plan;
      }
    }
  }
  if (bestPod) {
    return { x: bestPod.x, y: bestPod.y, mode: 'snatch', plan: bestPodPlan };
  }

  // 3. Intercept online enemy carrier if reachable & disruptor ready
  if (bot.disruptorCooldown <= 18 && carryCount < 2) {
    let bestEnemy = null;
    let bestEnemyPlan = null;
    let bestDist = 300;
    for (const p of sim.players.values()) {
      if (p.team === bot.team || !p.connected || p.carriedPods.length === 0) continue;
      const directD = Math.hypot(p.x - bot.x, p.y - bot.y);
      if (directD > 320) continue;
      const plan = planWaypoint(harbor, bot.x, bot.y, p.x, p.y);
      if (plan.pathDist < bestDist) {
        bestDist = plan.pathDist;
        bestEnemy = p;
        bestEnemyPlan = plan;
      }
    }
    if (bestEnemy) {
      return { x: bestEnemy.x, y: bestEnemy.y, mode: 'hunt', plan: bestEnemyPlan };
    }
  }

  // 4. Head to highest-priority available freight chute using path-aware distance & teammate spread
  const teammates = [];
  for (const p of sim.players.values()) {
    if (p.team === bot.team && p.playerId !== bot.playerId && p.connected) {
      teammates.push(p);
    }
  }

  let bestChute = null;
  let bestChutePlan = null;
  let bestChuteCost = Infinity;
  for (const chute of sim.chutes) {
    if (!chute.available) continue;
    const plan = planWaypoint(harbor, bot.x, bot.y, chute.x, chute.y);
    const priority = chute.kind === 'core' ? 0.78 : 1.0;
    const slotBias = bot.teamSlot === 0 ? (chute.y <= 320 ? 0.88 : 1.08) : (chute.y >= 320 ? 0.88 : 1.08);
    // Discourage both teammates from stacking onto the same chute
    let teammatePenalty = 1.0;
    for (const mate of teammates) {
      const mateDist = Math.hypot(chute.x - mate.x, chute.y - mate.y);
      if (mateDist + 45 < plan.pathDist) teammatePenalty = 1.38;
    }
    const cost = plan.pathDist * priority * slotBias * teammatePenalty;
    if (cost < bestChuteCost) {
      bestChuteCost = cost;
      bestChute = chute;
      bestChutePlan = plan;
    }
  }
  if (bestChute) {
    return { x: bestChute.x, y: bestChute.y, mode: 'latch', plan: bestChutePlan };
  }

  // 5. Fallback: return any carried pod or patrol mid-sector
  if (carryCount > 0) return chooseBerthDockPoint(harbor, bot);
  const patrolX = SIM_CONFIG.WORLD_WIDTH * 0.5;
  const patrolY = bot.teamSlot === 0 ? 150 : SIM_CONFIG.WORLD_HEIGHT - 150;
  return {
    x: patrolX,
    y: patrolY,
    mode: 'patrol',
    plan: planWaypoint(harbor, bot.x, bot.y, patrolX, patrolY),
  };
}

function getStallTracker(sim, playerId) {
  let byPlayer = stallTrackers.get(sim);
  if (!byPlayer) {
    byPlayer = new Map();
    stallTrackers.set(sim, byPlayer);
  }
  let tr = byPlayer.get(playerId);
  if (!tr) {
    tr = {
      anchorX: null,
      anchorY: null,
      anchorTick: sim.tick,
      escapeUntilTick: -1,
      escapeAx: 0,
      escapeAy: 0,
      escapeCount: 0,
    };
    byPlayer.set(playerId, tr);
  }
  return tr;
}

function computeWallRepelAngle(bot, harbor, escapeCount) {
  let nx = 0;
  let ny = 0;
  for (const w of harbor.bulkheads || []) {
    const cx = clamp(bot.x, w.x, w.x + w.w);
    const cy = clamp(bot.y, w.y, w.y + w.h);
    const dx = bot.x - cx;
    const dy = bot.y - cy;
    const d = Math.hypot(dx, dy);
    if (d < SIM_CONFIG.TUG_RADIUS + 26) {
      const inv = d > 1e-4 ? 1 / d : 1;
      nx += dx * inv;
      ny += dy * inv;
    }
  }
  if (Math.hypot(nx, ny) < 0.1) {
    nx = SIM_CONFIG.WORLD_WIDTH * 0.5 - bot.x;
    ny = SIM_CONFIG.WORLD_HEIGHT * 0.5 - bot.y;
  }
  const baseAngle = Math.atan2(ny, nx);
  const side = (escapeCount + bot.teamSlot) % 2 === 0 ? 1 : -1;
  return baseAngle + side * (Math.PI * 0.42);
}

export function computeBotInput(sim, bot) {
  if (!bot.connected || sim.status !== 'playing') {
    return { ax: 0, ay: 0, pulse: false };
  }

  const target = chooseTargetPoint(sim, bot);
  const waypoint = target.plan || planWaypoint(sim.harbor, bot.x, bot.y, target.x, target.y);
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

  // Update deterministic stall watchdog
  const tracker = getStallTracker(sim, bot.playerId);
  const isActivelyLatching =
    Boolean(bot.latchTargetId) || (target.mode === 'latch' && waypoint.direct && distToTarget < SIM_CONFIG.LATCH_RANGE * 0.6);

  if (tracker.anchorX === null || bot.stunTicks > 0 || isActivelyLatching) {
    tracker.anchorX = bot.x;
    tracker.anchorY = bot.y;
    tracker.anchorTick = sim.tick;
    if (isActivelyLatching) tracker.escapeUntilTick = -1;
  } else if (sim.tick - tracker.anchorTick >= 22) {
    const moved = Math.hypot(bot.x - tracker.anchorX, bot.y - tracker.anchorY);
    tracker.anchorX = bot.x;
    tracker.anchorY = bot.y;
    tracker.anchorTick = sim.tick;
    if (moved < 16) {
      tracker.escapeCount += 1;
      const ang = computeWallRepelAngle(bot, sim.harbor, tracker.escapeCount);
      tracker.escapeAx = Math.round(Math.cos(ang) * 1000) / 1000;
      tracker.escapeAy = Math.round(Math.sin(ang) * 1000) / 1000;
      tracker.escapeUntilTick = sim.tick + 16;
    } else if (moved > 42) {
      tracker.escapeCount = 0;
    }
  }

  // If currently latching at unobstructed target chute, brake gently to stay in range
  if (target.mode === 'latch' && waypoint.direct && distToTarget < SIM_CONFIG.LATCH_RANGE * 0.55) {
    return { ax: 0, ay: 0, pulse };
  }

  // Execute stall-escape impulse when triggered
  if (sim.tick < tracker.escapeUntilTick) {
    return { ax: tracker.escapeAx, ay: tracker.escapeAy, pulse };
  }

  // Build candidate steering vectors: direct-to-waypoint + slight offsets + 8 compass + brake
  const toWpX = waypoint.x - bot.x;
  const toWpY = waypoint.y - bot.y;
  const toWpLen = Math.hypot(toWpX, toWpY);
  const candidates = [...BASE_STEER_DIRS];
  if (toWpLen > 1) {
    const baseAng = Math.atan2(toWpY, toWpX);
    for (const delta of [0, 0.42, -0.42, 0.85, -0.85]) {
      candidates.push({
        ax: Math.round(Math.cos(baseAng + delta) * 1000) / 1000,
        ay: Math.round(Math.sin(baseAng + delta) * 1000) / 1000,
      });
    }
  }

  // Mild teammate anti-clumping repulsion vector
  let sepX = 0;
  let sepY = 0;
  for (const mate of sim.players.values()) {
    if (mate.team !== bot.team || mate.playerId === bot.playerId || !mate.connected) continue;
    const dx = bot.x - mate.x;
    const dy = bot.y - mate.y;
    const d = Math.hypot(dx, dy);
    if (d < 42) {
      const inv = d > 1e-3 ? 1 / d : 1;
      const signY = d <= 1e-3 ? (bot.teamSlot === 0 ? -1 : 1) : dy * inv;
      sepX += (d <= 1e-3 ? 0 : dx * inv) * (42 - d);
      sepY += signY * (42 - d);
    }
  }

  // Evaluate candidate thrust vectors via 6-tick physics lookahead toward the A* waypoint
  let bestDir = BASE_STEER_DIRS[8];
  let bestScore = Infinity;

  for (const dir of candidates) {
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
      if (prevVx * probe.vx + prevVy * probe.vy < -100) collided = true;
    }
    const remainingDist = Math.hypot(waypoint.x - probe.x, waypoint.y - probe.y);
    const progress = Math.hypot(probe.x - bot.x, probe.y - bot.y);
    const sepBonus = sepX !== 0 || sepY !== 0 ? -((probe.x - bot.x) * sepX + (probe.y - bot.y) * sepY) * 0.025 : 0;
    const penalty = (collided ? 95 : 0) + (progress < 4 && toWpLen > 24 ? 28 : 0);
    const score = remainingDist + penalty + sepBonus;
    if (score < bestScore) {
      bestScore = score;
      bestDir = dir;
    }
  }

  return { ax: bestDir.ax, ay: bestDir.ay, pulse };
}
