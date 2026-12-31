/**
 * StarHarbor Online (星港调度战) — Shared-Physics Client Prediction, Rollback Reconciliation & Remote Interpolation
 * Reuses the exact shared/physics.mjs inertial kernel so client prediction matches server 30Hz physics.
 */

import { SIM_CONFIG, getHarbor } from '/shared/constants.mjs';
import { stepTugKinematics } from '/shared/physics.mjs';

export class ClientPredictor {
  constructor() {
    this.reset();
  }

  reset() {
    this.pendingInputs = [];
    this.localState = null;
    this.lastErrorPx = 0;
    this.lastAckSeq = 0;
    this.prevSnap = null;
    this.currSnap = null;
    this.currSnapAt = 0;
  }

  pushInput(input, harborId) {
    this.pendingInputs.push({
      seq: input.seq,
      ax: input.ax,
      ay: input.ay,
      dt: SIM_CONFIG.DT,
    });
    if (this.pendingInputs.length > 180) {
      this.pendingInputs.splice(0, this.pendingInputs.length - 180);
    }
    if (this.localState) {
      const harbor = getHarbor(harborId);
      stepTugKinematics(this.localState, input, harbor, SIM_CONFIG.DT);
    }
  }

  reconcile(snapshot, localPlayerId, nowMs = performance.now()) {
    this.prevSnap = this.currSnap;
    this.currSnap = snapshot;
    this.currSnapAt = nowMs;

    if (!localPlayerId || !snapshot?.players) {
      this.localState = null;
      return;
    }
    const auth = snapshot.players.find((p) => p.player_id === localPlayerId);
    if (!auth) {
      this.localState = null;
      return;
    }

    const ackSeq = Number(auth.ack_seq || 0);
    this.lastAckSeq = ackSeq;
    this.pendingInputs = this.pendingInputs.filter((inp) => inp.seq > ackSeq);

    const replayed = {
      x: auth.x,
      y: auth.y,
      vx: auth.vx,
      vy: auth.vy,
      heading: auth.heading,
      carriedPods: [...(auth.carried_pods || [])],
      stunTicks: auth.stun_ticks || 0,
      inSlipstream: Boolean(auth.in_slipstream),
    };

    const harbor = getHarbor(snapshot.harbor_id);
    for (const inp of this.pendingInputs) {
      stepTugKinematics(replayed, inp, harbor, inp.dt);
    }

    if (!this.localState) {
      this.localState = replayed;
      this.lastErrorPx = 0;
      return;
    }

    const err = Math.hypot(replayed.x - this.localState.x, replayed.y - this.localState.y);
    this.lastErrorPx = Math.round(err * 100) / 100;

    if (err > 75 || err < 0.5) {
      this.localState = replayed;
    } else {
      // Smoothly converge prediction error toward replayed authoritative trajectory
      const alpha = 0.42;
      this.localState = {
        ...replayed,
        x: this.localState.x + (replayed.x - this.localState.x) * alpha,
        y: this.localState.y + (replayed.y - this.localState.y) * alpha,
      };
    }
  }

  getPredictedLocal() {
    if (!this.localState) return null;
    return {
      x: this.localState.x,
      y: this.localState.y,
      vx: this.localState.vx,
      vy: this.localState.vy,
      heading: this.localState.heading,
    };
  }

  getInterpolatedPlayers(nowMs = performance.now()) {
    if (!this.currSnap?.players) return [];
    if (!this.prevSnap?.players) return this.currSnap.players;

    const elapsed = Math.max(0, nowMs - this.currSnapAt);
    const t = Math.min(1, elapsed / (1000 / SIM_CONFIG.TICK_RATE));
    const prevById = new Map(this.prevSnap.players.map((p) => [p.player_id, p]));

    return this.currSnap.players.map((curr) => {
      const prev = prevById.get(curr.player_id);
      if (!prev) return curr;
      const jump = Math.hypot(curr.x - prev.x, curr.y - prev.y);
      if (jump > 140) return curr;
      return {
        ...curr,
        x: prev.x + (curr.x - prev.x) * t,
        y: prev.y + (curr.y - prev.y) * t,
      };
    });
  }
}
