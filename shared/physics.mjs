/**
 * StarHarbor Online (星港调度战) — Shared Deterministic 2D Inertial Tugboat Physics Kernel
 * Zero DOM / Zero Network dependencies; shared identically by authoritative server & browser predictor.
 */

import { SIM_CONFIG, clamp, round2 } from './constants.mjs';

export function computeCargoWeight(carriedPods) {
  if (!Array.isArray(carriedPods) || carriedPods.length === 0) return 0;
  let total = 0;
  for (const kind of carriedPods) {
    total += kind === 'core' ? SIM_CONFIG.CARGO_WEIGHT_CORE : SIM_CONFIG.CARGO_WEIGHT_STD;
  }
  return total;
}

export function computeCargoValue(carriedPods) {
  if (!Array.isArray(carriedPods) || carriedPods.length === 0) return 0;
  let total = 0;
  for (const kind of carriedPods) {
    total += kind === 'core' ? SIM_CONFIG.POD_VALUE_CORE : SIM_CONFIG.POD_VALUE_STD;
  }
  return total;
}

export function computeEffectiveMass(carriedPods) {
  const weight = computeCargoWeight(carriedPods);
  return 1 + weight * SIM_CONFIG.CARGO_MASS_ACCEL_PENALTY;
}

export function computeEffectiveMaxSpeed(carriedPods, inSlipstream = false) {
  const weight = computeCargoWeight(carriedPods);
  const base = SIM_CONFIG.BASE_MAX_SPEED / (1 + weight * SIM_CONFIG.CARGO_MASS_SPEED_PENALTY);
  return inSlipstream ? base * 1.32 : base;
}

export function pointInRect(x, y, rect) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

export function circleIntersectsRect(cx, cy, r, rect) {
  const closestX = clamp(cx, rect.x, rect.x + rect.w);
  const closestY = clamp(cy, rect.y, rect.y + rect.h);
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < r * r;
}

export function resolveCircleRectCollision(entity, radius, rect, restitution = SIM_CONFIG.WALL_RESTITUTION) {
  const closestX = clamp(entity.x, rect.x, rect.x + rect.w);
  const closestY = clamp(entity.y, rect.y, rect.y + rect.h);
  let dx = entity.x - closestX;
  let dy = entity.y - closestY;
  let distSq = dx * dx + dy * dy;

  if (distSq >= radius * radius) return false;

  if (distSq < 1e-8) {
    const leftPen = Math.abs(entity.x - rect.x);
    const rightPen = Math.abs(rect.x + rect.w - entity.x);
    const topPen = Math.abs(entity.y - rect.y);
    const botPen = Math.abs(rect.y + rect.h - entity.y);
    const minPen = Math.min(leftPen, rightPen, topPen, botPen);
    if (minPen === leftPen) {
      entity.x = rect.x - radius;
      if (entity.vx > 0) entity.vx = -entity.vx * restitution;
    } else if (minPen === rightPen) {
      entity.x = rect.x + rect.w + radius;
      if (entity.vx < 0) entity.vx = -entity.vx * restitution;
    } else if (minPen === topPen) {
      entity.y = rect.y - radius;
      if (entity.vy > 0) entity.vy = -entity.vy * restitution;
    } else {
      entity.y = rect.y + rect.h + radius;
      if (entity.vy < 0) entity.vy = -entity.vy * restitution;
    }
    return true;
  }

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = radius - dist;
  entity.x += nx * overlap;
  entity.y += ny * overlap;

  const vn = entity.vx * nx + entity.vy * ny;
  if (vn < 0) {
    entity.vx -= (1 + restitution) * vn * nx;
    entity.vy -= (1 + restitution) * vn * ny;
  }
  return true;
}

export function resolveArenaBounds(entity, radius, restitution = SIM_CONFIG.WALL_RESTITUTION) {
  const minX = radius + 6;
  const maxX = SIM_CONFIG.WORLD_WIDTH - radius - 6;
  const minY = radius + 6;
  const maxY = SIM_CONFIG.WORLD_HEIGHT - radius - 6;
  if (entity.x < minX) {
    entity.x = minX;
    if (entity.vx < 0) entity.vx = -entity.vx * restitution;
  } else if (entity.x > maxX) {
    entity.x = maxX;
    if (entity.vx > 0) entity.vx = -entity.vx * restitution;
  }
  if (entity.y < minY) {
    entity.y = minY;
    if (entity.vy < 0) entity.vy = -entity.vy * restitution;
  } else if (entity.y > maxY) {
    entity.y = maxY;
    if (entity.vy > 0) entity.vy = -entity.vy * restitution;
  }
}

export function stepTugKinematics(tug, input, harbor, dt = SIM_CONFIG.DT) {
  let ix = Number(input?.ax ?? input?.dx ?? 0);
  let iy = Number(input?.ay ?? input?.dy ?? 0);
  if (!Number.isFinite(ix)) ix = 0;
  if (!Number.isFinite(iy)) iy = 0;

  const mag = Math.hypot(ix, iy);
  if (mag > 1) {
    ix /= mag;
    iy /= mag;
  }

  const stunned = (tug.stunTicks || 0) > 0;
  const mass = computeEffectiveMass(tug.carriedPods);
  const thrustScale = stunned ? 0.22 : 1.0;
  const accel = (SIM_CONFIG.TUG_THRUST / mass) * thrustScale;

  let vx = (Number(tug.vx) || 0) + ix * accel * dt;
  let vy = (Number(tug.vy) || 0) + iy * accel * dt;

  // Apply orbital slipstream magnetic boost lanes
  let inSlipstream = false;
  if (harbor?.slipstreams) {
    for (const lane of harbor.slipstreams) {
      if (pointInRect(tug.x, tug.y, lane)) {
        inSlipstream = true;
        vx += lane.ax * (SIM_CONFIG.SLIPSTREAM_ACCEL / Math.sqrt(mass)) * dt;
        vy += lane.ay * (SIM_CONFIG.SLIPSTREAM_ACCEL / Math.sqrt(mass)) * dt;
      }
    }
  }

  // Exponential orbital damping (mass makes deceleration slightly heavier)
  const effectiveDrag = SIM_CONFIG.ORBITAL_DRAG / (1 + (mass - 1) * 0.28);
  const damp = Math.exp(-effectiveDrag * dt);
  vx *= damp;
  vy *= damp;

  const maxSpeed = computeEffectiveMaxSpeed(tug.carriedPods, inSlipstream);
  const speed = Math.hypot(vx, vy);
  if (speed > maxSpeed) {
    const ratio = maxSpeed / speed;
    vx *= ratio;
    vy *= ratio;
  } else if (speed < 1.2 && mag < 0.05 && !inSlipstream) {
    vx = 0;
    vy = 0;
  }

  const next = {
    x: (Number(tug.x) || 0) + vx * dt,
    y: (Number(tug.y) || 0) + vy * dt,
    vx,
    vy,
  };

  // Multi-pass bulkhead elastic-slide collision
  for (let pass = 0; pass < 2; pass += 1) {
    if (harbor?.bulkheads) {
      for (const wall of harbor.bulkheads) {
        resolveCircleRectCollision(next, SIM_CONFIG.TUG_RADIUS, wall, SIM_CONFIG.WALL_RESTITUTION);
      }
    }
    resolveArenaBounds(next, SIM_CONFIG.TUG_RADIUS, SIM_CONFIG.WALL_RESTITUTION);
  }

  let heading = Number.isFinite(tug.heading) ? tug.heading : 0;
  if (mag > 0.12) {
    heading = Math.atan2(iy, ix);
  } else if (Math.hypot(next.vx, next.vy) > 18) {
    heading = Math.atan2(next.vy, next.vx);
  }

  tug.x = round2(next.x);
  tug.y = round2(next.y);
  tug.vx = round2(next.vx);
  tug.vy = round2(next.vy);
  tug.heading = round2(heading);
  tug.inSlipstream = inSlipstream;
  return tug;
}

export function stepAdriftPodKinematics(pod, harbor, dt = SIM_CONFIG.DT) {
  const damp = Math.exp(-SIM_CONFIG.ADRIFT_DRAG * dt);
  const next = {
    x: pod.x + pod.vx * dt,
    y: pod.y + pod.vy * dt,
    vx: pod.vx * damp,
    vy: pod.vy * damp,
  };
  if (Math.hypot(next.vx, next.vy) < 1.5) {
    next.vx = 0;
    next.vy = 0;
  }
  if (harbor?.bulkheads) {
    for (const wall of harbor.bulkheads) {
      resolveCircleRectCollision(next, 12, wall, 0.55);
    }
  }
  resolveArenaBounds(next, 12, 0.55);
  pod.x = round2(next.x);
  pod.y = round2(next.y);
  pod.vx = round2(next.vx);
  pod.vy = round2(next.vy);
  return pod;
}
