/**
 * StarHarbor Online (星港调度战) — 60fps HTML5 Canvas 2D Orbital Harbor Renderer
 * Renders orbital deck grid, slipstream magnetic rails, bulkheads, berth bays, cargo chutes,
 * distinct Cyan/Solar tugboat silhouettes, thruster plumes, dynamic tow tethers, disruptor waves & AUTH ghost.
 * When labelLayerEl is provided, renders berth signage, ship nameplates/cargo counts, AUTH badge,
 * event popups & idle lobby card in an independent CSS-pixel overlay (>= 12 CSS px) with deterministic
 * overlap avoidance so mobile viewports never downscale text to illegible sub-8px glyphs.
 */

import { SIM_CONFIG, TEAMS, getHarbor } from '/shared/constants.mjs';

function rectsOverlap(a, b, pad = 2) {
  return !(
    a.x + a.w + pad <= b.x ||
    b.x + b.w + pad <= a.x ||
    a.y + a.h + pad <= b.y ||
    b.y + b.h + pad <= a.y
  );
}

function overlapArea(a, b, pad = 2) {
  const ox = Math.min(a.x + a.w + pad, b.x + b.w + pad) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h + pad, b.y + b.h + pad) - Math.max(a.y, b.y);
  return ox > 0 && oy > 0 ? ox * oy : 0;
}

function clampVal(v, lo, hi) {
  if (hi < lo) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

export class StarHarborRenderer {
  constructor(canvas, { labelLayerEl = null } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.labelLayerEl = labelLayerEl;
    this.labelPool = new Map();
    this.popupSeq = 0;
    this.pulseRings = [];
    this.floatTexts = [];
    this.stars = [];
    for (let i = 0; i < 64; i += 1) {
      const a = Math.sin(i * 91.7 + 13.3) * 43758.5453;
      const b = Math.sin(i * 47.1 + 71.9) * 24634.6345;
      this.stars.push({
        x: (a - Math.floor(a)) * SIM_CONFIG.WORLD_WIDTH,
        y: (b - Math.floor(b)) * SIM_CONFIG.WORLD_HEIGHT,
        r: i % 3 === 0 ? 1.6 : 1.0,
        alpha: 0.14 + (i % 5) * 0.06,
      });
    }
  }

  clearEffects() {
    this.pulseRings = [];
    this.floatTexts = [];
  }

  ingestEvents(events) {
    if (!Array.isArray(events)) return;
    for (const ev of events) {
      if (ev.kind === 'disruptor_pulse') {
        this.pulseRings.push({
          x: ev.x,
          y: ev.y,
          team: ev.team,
          maxR: SIM_CONFIG.DISRUPTOR_RANGE,
          age: 0,
          ttl: 24,
        });
      } else if (ev.kind === 'berth_docked') {
        this.popupSeq += 1;
        this.floatTexts.push({
          id: `p_${this.popupSeq}`,
          x: ev.x,
          y: ev.y - SIM_CONFIG.TUG_RADIUS - 36,
          text: `+${ev.points} 入港!`,
          color: ev.team === TEAMS.CYAN ? '#7dd3fc' : '#fde68a',
          border: ev.team === TEAMS.CYAN ? '#38bdf8' : '#fbbf24',
          age: 0,
          ttl: 44,
        });
      } else if (ev.kind === 'pods_knocked') {
        this.popupSeq += 1;
        this.floatTexts.push({
          id: `p_${this.popupSeq}`,
          x: ev.x,
          y: ev.y - SIM_CONFIG.TUG_RADIUS - 38,
          text: `牵引切断 -${ev.dropped_count}`,
          color: '#fecaca',
          border: '#f87171',
          age: 0,
          ttl: 40,
        });
      } else if (ev.kind === 'pod_stolen') {
        this.popupSeq += 1;
        this.floatTexts.push({
          id: `p_${this.popupSeq}`,
          x: ev.x,
          y: ev.y - SIM_CONFIG.TUG_RADIUS - 36,
          text: ev.pod_kind === 'core' ? '拦截核心 +2!' : '回收货柜',
          color: '#a7f3d0',
          border: '#34d399',
          age: 0,
          ttl: 36,
        });
      }
    }
  }

  render({
    harborId,
    snapshot,
    localPlayerId,
    predictedLocal,
    interpolatedPlayers,
    showGhost = false,
    spectatorFocusId = null,
    nowMs = performance.now(),
  }) {
    const ctx = this.ctx;
    const W = SIM_CONFIG.WORLD_WIDTH;
    const H = SIM_CONFIG.WORLD_HEIGHT;
    const harbor = getHarbor(harborId || snapshot?.harbor_id);
    const hasOverlay = Boolean(this.labelLayerEl);
    const cssWidth = this.canvas?.getBoundingClientRect?.().width || this.canvas?.clientWidth || W;
    const labelScale = Math.max(1, Math.min(2.25, 860 / Math.max(300, cssWidth)));

    ctx.save();
    // 1. Deep orbital harbor backdrop
    const bgGrad = ctx.createRadialGradient(W * 0.5, H * 0.48, 80, W * 0.5, H * 0.5, W * 0.72);
    bgGrad.addColorStop(0, '#0c1d34');
    bgGrad.addColorStop(1, '#050c17');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Starfield
    for (const s of this.stars) {
      ctx.fillStyle = `rgba(186, 230, 253, ${s.alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle deck grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.065)';
    ctx.lineWidth = 1;
    for (let x = 60; x < W; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 60; y < H; y += 60) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Center meridian line
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(W / 2, 16);
    ctx.lineTo(W / 2, H - 16);
    ctx.stroke();
    ctx.setLineDash([]);

    // 2. Orbital Slipstream Magnetic Boost Lanes
    for (const lane of harbor.slipstreams) {
      this._drawSlipstreamLane(ctx, lane, nowMs);
    }

    // 3. Team Orbital Berth Bays
    this._drawBerthBay(ctx, harbor.berths.cyan, TEAMS.CYAN, '蓝航泊位', labelScale, !hasOverlay);
    this._drawBerthBay(ctx, harbor.berths.solar, TEAMS.SOLAR, '橙翼泊位', labelScale, !hasOverlay);

    // 4. Bulkheads & Drydock Gantries
    for (const wall of harbor.bulkheads) {
      this._drawBulkhead(ctx, wall);
    }

    // Outer perimeter bulkhead frame
    ctx.strokeStyle = '#33547d';
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, W - 12, H - 12);

    // 5. Freight Chutes
    const chutes = snapshot?.chutes || harbor.chutes.map((c) => ({ ...c, available: true, respawn_s: 0, latch_ratio: 0 }));
    for (const chute of chutes) {
      this._drawFreightChute(ctx, chute, nowMs);
    }

    // 6. Adrift / Knocked-Loose Cargo Pods
    if (snapshot?.adrift_pods) {
      for (const pod of snapshot.adrift_pods) {
        this._drawCargoPod(ctx, pod.x, pod.y, pod.kind, 1.05, nowMs);
      }
    }

    // 7. Disruptor Pulse Shockwaves
    for (let i = this.pulseRings.length - 1; i >= 0; i -= 1) {
      const ring = this.pulseRings[i];
      ring.age += 1;
      const t = ring.age / ring.ttl;
      if (t >= 1) {
        this.pulseRings.splice(i, 1);
        continue;
      }
      const r = 18 + (ring.maxR - 18) * (1 - (1 - t) * (1 - t));
      ctx.save();
      ctx.strokeStyle = ring.team === TEAMS.CYAN ? `rgba(56,189,248,${1 - t})` : `rgba(251,146,60,${1 - t})`;
      ctx.fillStyle = ring.team === TEAMS.CYAN ? `rgba(56,189,248,${0.18 * (1 - t)})` : `rgba(251,146,60,${0.18 * (1 - t)})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 8. Tugboats (Authoritative Ghost + Predicted Local + Interpolated Remotes)
    const players = interpolatedPlayers || snapshot?.players || [];
    const authById = new Map((snapshot?.players || []).map((p) => [p.player_id, p]));
    const authGhost = showGhost && localPlayerId && authById.has(localPlayerId) ? authById.get(localPlayerId) : null;

    if (authGhost) {
      this._drawAuthGhost(ctx, authGhost, labelScale, !hasOverlay);
    }

    const drawnShips = [];
    for (const p of players) {
      const isLocal = p.player_id === localPlayerId;
      const drawState = isLocal && predictedLocal ? { ...p, ...predictedLocal } : p;
      drawnShips.push({
        tug: drawState,
        isLocal,
        isFocused: Boolean(spectatorFocusId && spectatorFocusId === p.player_id),
      });
      this._drawTugboat(ctx, drawState, {
        isLocal,
        isFocused: Boolean(spectatorFocusId && spectatorFocusId === p.player_id),
        chutes,
        labelScale,
        nowMs,
        drawLabel: !hasOverlay,
      });
    }

    // 9. Advance floating event popups (drawn in CSS overlay when available, canvas fallback otherwise)
    const activePopups = [];
    for (let i = this.floatTexts.length - 1; i >= 0; i -= 1) {
      const ft = this.floatTexts[i];
      ft.age += 1;
      if (ft.age >= ft.ttl) {
        this.floatTexts.splice(i, 1);
        continue;
      }
      activePopups.push(ft);
    }

    if (!hasOverlay) {
      const placedPopups = [];
      for (const ft of activePopups) {
        const alpha = Math.min(1, (ft.ttl - ft.age) / 14);
        const fontPx = Math.round(14 * Math.min(1.65, labelScale));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `800 ${fontPx}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        let py = Math.max(24, ft.y - ft.age * 0.85);
        for (const prev of placedPopups) {
          if (Math.abs(prev.x - ft.x) < 110 && Math.abs(prev.y - py) < fontPx + 12) {
            py = Math.max(22, prev.y - (fontPx + 14));
          }
        }
        placedPopups.push({ x: ft.x, y: py });
        const tw = ctx.measureText(ft.text).width;
        const padX = 9;
        const boxH = fontPx + 10;
        ctx.fillStyle = 'rgba(6, 13, 26, 0.92)';
        ctx.strokeStyle = ft.border || ft.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(ft.x - tw / 2 - padX, py - boxH / 2, tw + padX * 2, boxH, 7);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, py + 0.5);
        ctx.restore();
      }

      if (!snapshot || snapshot.status === 'lobby') {
        ctx.save();
        ctx.fillStyle = 'rgba(7, 16, 29, 0.94)';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(W / 2 - 245, H / 2 - 48, 490, 96, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.font = '800 19px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${harbor.name} · 等待调度发令`, W / 2, H / 2 - 8);
        ctx.fillStyle = '#bae6fd';
        ctx.font = '600 13.5px system-ui, sans-serif';
        ctx.fillText('靠近货柜自动挂载，拖回己方泊位得分', W / 2, H / 2 + 22);
        ctx.restore();
      }
    } else {
      this._syncCssLabels({
        harbor,
        snapshot,
        drawnShips,
        authGhost,
        activePopups,
      });
    }

    ctx.restore();
  }

  _acquireLabelNode(key, kind, className) {
    let el = this.labelPool.get(key);
    if (!el) {
      el = document.createElement('div');
      el.dataset.key = key;
      el.dataset.kind = kind;
      this.labelLayerEl.appendChild(el);
      this.labelPool.set(key, el);
    }
    if (el.className !== className) el.className = className;
    if (el.style.display === 'none') el.style.display = '';
    return el;
  }

  _placeNonOverlapping(sx, sy, sr, bw, bh, cw, ch, placed, { minX = 3, maxX = cw - 3 } = {}) {
    const padEdge = 3;
    const clampMinX = Math.max(padEdge, minX);
    const clampMaxX = Math.max(clampMinX, maxX - bw);
    const preferRight = sx < cw * 0.24;
    const preferLeft = sx > cw * 0.76;
    const primaryX = preferRight
      ? Math.max(clampMinX, sx - bw * 0.25)
      : preferLeft
        ? Math.min(clampMaxX, sx - bw * 0.75)
        : sx - bw * 0.5;

    const candidates = [
      { x: primaryX, y: sy - sr - bh - 4 },
      { x: primaryX, y: sy + sr + 4 },
      { x: sx + sr + 5, y: sy - bh * 0.5 },
      { x: sx - sr - bw - 5, y: sy - bh * 0.5 },
      { x: sx + sr * 0.35, y: sy - sr - bh - 4 },
      { x: sx - sr * 0.35 - bw, y: sy - sr - bh - 4 },
      { x: sx + sr * 0.35, y: sy + sr + 4 },
      { x: sx - sr * 0.35 - bw, y: sy + sr + 4 },
      { x: primaryX, y: sy - sr - bh * 2 - 8 },
      { x: primaryX, y: sy + sr + bh + 8 },
      { x: primaryX, y: sy - sr - bh * 3 - 12 },
      { x: primaryX, y: sy + sr + bh * 2 + 12 },
    ];

    let bestRect = null;
    let bestOverlap = Infinity;

    for (const c of candidates) {
      const rect = {
        x: clampVal(c.x, clampMinX, clampMaxX),
        y: clampVal(c.y, padEdge, ch - bh - padEdge),
        w: bw,
        h: bh,
      };
      let totalOverlap = 0;
      for (const prev of placed) {
        if (rectsOverlap(rect, prev, 2)) {
          totalOverlap += overlapArea(rect, prev, 2);
        }
      }
      if (totalOverlap === 0) {
        placed.push(rect);
        return rect;
      }
      if (totalOverlap < bestOverlap) {
        bestOverlap = totalOverlap;
        bestRect = rect;
      }
    }

    const fallback = bestRect || {
      x: clampVal(primaryX, clampMinX, clampMaxX),
      y: clampVal(sy - sr - bh - 4, padEdge, ch - bh - padEdge),
      w: bw,
      h: bh,
    };
    placed.push(fallback);
    return fallback;
  }

  _syncCssLabels({ harbor, snapshot, drawnShips, authGhost, activePopups }) {
    const layer = this.labelLayerEl;
    if (!layer) return;
    const cw = this.canvas?.clientWidth || this.canvas?.getBoundingClientRect?.().width || 0;
    const ch = this.canvas?.clientHeight || this.canvas?.getBoundingClientRect?.().height || 0;
    if (cw < 20 || ch < 20) return;

    const compact = cw < 560;
    layer.classList.toggle('compact', compact);

    const scaleX = cw / SIM_CONFIG.WORLD_WIDTH;
    const scaleY = ch / SIM_CONFIG.WORLD_HEIGHT;
    const activeKeys = new Set();
    const placed = [];

    // 1. Berth signage (explicit flex-column character spans — immune to vertical-rl font collapse, >= 12 CSS px)
    let cyanBerthRightCss = 3;
    let solarBerthLeftCss = cw - 3;
    for (const [teamKey, labelText] of [
      [TEAMS.CYAN, '蓝航泊位'],
      [TEAMS.SOLAR, '橙翼泊位'],
    ]) {
      const berth = harbor.berths[teamKey];
      const key = `berth_${teamKey}`;
      activeKeys.add(key);
      const el = this._acquireLabelNode(key, 'berth', `arena-tag berth ${teamKey}`);
      if (el.dataset.labelText !== labelText) {
        el.dataset.labelText = labelText;
        el.innerHTML = [...labelText].map((ch) => `<span>${ch}</span>`).join('');
      }
      const bw = el.offsetWidth || (compact ? 20 : 24);
      const bh = el.offsetHeight || (compact ? 56 : 66);
      const bx = clampVal((berth.x + berth.w * 0.5) * scaleX - bw * 0.5, 2, cw - bw - 2);
      const by = clampVal((berth.y + berth.h * 0.5) * scaleY - bh * 0.5, 2, ch - bh - 2);
      el.style.transform = `translate3d(${Math.round(bx)}px, ${Math.round(by)}px, 0)`;
      placed.push({ x: bx, y: by, w: bw, h: bh });
      if (teamKey === TEAMS.CYAN) {
        cyanBerthRightCss = Math.max(bx + bw + 3, (berth.x + berth.w) * scaleX + 2);
      } else {
        solarBerthLeftCss = Math.min(bx - 3, berth.x * scaleX - 2);
      }
    }

    // 2. Ship nameplates + cargo counts (priority: self > carrying cargo > others, deterministic overlap staggering)
    const prioritized = [...drawnShips].sort((a, b) => {
      if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
      const pa = (a.tug.carried_pods || []).length;
      const pb = (b.tug.carried_pods || []).length;
      if (pa !== pb) return pb - pa;
      return String(a.tug.player_id).localeCompare(String(b.tug.player_id));
    });

    const srCss = Math.max(7, SIM_CONFIG.TUG_RADIUS * scaleX);
    const safeMinX = cw >= 320 ? cyanBerthRightCss : 3;
    const safeMaxX = cw >= 320 ? solarBerthLeftCss : cw - 3;

    for (const entry of prioritized) {
      const { tug, isLocal } = entry;
      const key = `ship_${tug.player_id}`;
      activeKeys.add(key);
      const pods = Array.isArray(tug.carried_pods) ? tug.carried_pods : [];
      let baseName = tug.name;
      if (compact) {
        if (/^NavBot-/i.test(baseName)) {
          baseName = baseName.replace(/^NavBot-/i, '');
        } else if (baseName.length > 9) {
          baseName = `${baseName.slice(0, 8)}…`;
        }
      }
      const podText = pods.length > 0 ? ` [${pods.length}]` : '';
      const offText = !tug.connected ? (compact ? ' 离线' : ' [离线]') : '';
      const labelText = `${baseName}${podText}${offText}`;
      const cls = `arena-tag ship ${tug.team}${isLocal ? ' self' : ''}${!tug.connected ? ' offline' : ''}`;
      const el = this._acquireLabelNode(key, 'ship', cls);
      if (el.textContent !== labelText) el.textContent = labelText;
      el.style.opacity = '1';
      const bw = el.offsetWidth || Math.max(38, labelText.length * (compact ? 7.2 : 8.4) + 12);
      const bh = el.offsetHeight || (compact ? 18 : 21);
      const sx = tug.x * scaleX;
      const sy = tug.y * scaleY;
      const pos = this._placeNonOverlapping(sx, sy, srCss, bw, bh, cw, ch, placed, {
        minX: safeMinX,
        maxX: safeMaxX,
      });
      el.style.transform = `translate3d(${Math.round(pos.x)}px, ${Math.round(pos.y)}px, 0)`;
    }

    // 3. AUTH ghost tag
    if (authGhost) {
      const key = 'auth_ghost';
      activeKeys.add(key);
      const el = this._acquireLabelNode(key, 'auth', 'arena-tag auth');
      if (el.textContent !== 'AUTH') el.textContent = 'AUTH';
      const bw = el.offsetWidth || 40;
      const bh = el.offsetHeight || 17;
      const pos = this._placeNonOverlapping(
        authGhost.x * scaleX,
        authGhost.y * scaleY,
        srCss + 2,
        bw,
        bh,
        cw,
        ch,
        placed
      );
      el.style.transform = `translate3d(${Math.round(pos.x)}px, ${Math.round(pos.y)}px, 0)`;
    }

    // 4. Floating combat / docking popups
    for (const ft of activePopups) {
      const key = ft.id;
      activeKeys.add(key);
      const el = this._acquireLabelNode(key, 'popup', 'arena-tag popup');
      if (el.textContent !== ft.text) el.textContent = ft.text;
      el.style.color = ft.color;
      el.style.borderColor = ft.border || ft.color;
      el.style.opacity = String(Math.min(1, (ft.ttl - ft.age) / 14).toFixed(2));
      const bw = el.offsetWidth || Math.max(54, ft.text.length * 10 + 12);
      const bh = el.offsetHeight || (compact ? 18 : 21);
      const sx = ft.x * scaleX;
      const sy = Math.max(18, (ft.y - ft.age * 0.85) * scaleY);
      const pos = this._placeNonOverlapping(sx, sy, 2, bw, bh, cw, ch, placed);
      el.style.transform = `translate3d(${Math.round(pos.x)}px, ${Math.round(pos.y)}px, 0)`;
    }

    // 5. Idle lobby card (shows unique harbor tactical note instead of duplicating #ruleCue)
    if (!snapshot || snapshot.status === 'lobby') {
      const key = 'lobby_card';
      activeKeys.add(key);
      const el = this._acquireLabelNode(key, 'lobby', 'arena-lobby-card');
      const expectedTitle = compact ? `${harbor.name} · 待发令` : `${harbor.name} · 等待调度发令`;
      const desc = harbor.description || '选择场景并点击「单人 AI 2v2」或「创建等待房」开局';
      const sig = `${expectedTitle}|${desc}`;
      if (el.dataset.sig !== sig) {
        el.dataset.sig = sig;
        el.innerHTML = `<strong>${expectedTitle}</strong><span>${desc}</span>`;
      }
    }

    // Prune / hide inactive pooled nodes
    for (const [key, el] of this.labelPool.entries()) {
      if (!activeKeys.has(key)) {
        if (key.startsWith('p_')) {
          el.remove();
          this.labelPool.delete(key);
        } else {
          el.style.display = 'none';
        }
      }
    }
  }

  _drawSlipstreamLane(ctx, lane, nowMs) {
    ctx.save();
    ctx.fillStyle = 'rgba(45, 212, 191, 0.11)';
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(lane.x, lane.y, lane.w, lane.h, 8);
    ctx.fill();
    ctx.stroke();

    // Animated directional chevrons
    const horizontal = Math.abs(lane.ax) >= Math.abs(lane.ay);
    const phase = (nowMs * 0.055) % 28;
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.58)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.rect(lane.x + 2, lane.y + 2, lane.w - 4, lane.h - 4);
    ctx.clip();

    if (horizontal) {
      const dir = lane.ax >= 0 ? 1 : -1;
      const cy = lane.y + lane.h / 2;
      for (let x = lane.x - 28; x < lane.x + lane.w + 28; x += 28) {
        const px = x + dir * phase;
        ctx.beginPath();
        ctx.moveTo(px - dir * 7, cy - 10);
        ctx.lineTo(px + dir * 5, cy);
        ctx.lineTo(px - dir * 7, cy + 10);
        ctx.stroke();
      }
    } else {
      const dir = lane.ay >= 0 ? 1 : -1;
      const cx = lane.x + lane.w / 2;
      for (let y = lane.y - 28; y < lane.y + lane.h + 28; y += 28) {
        const py = y + dir * phase;
        ctx.beginPath();
        ctx.moveTo(cx - 10, py - dir * 7);
        ctx.lineTo(cx, py + dir * 5);
        ctx.lineTo(cx + 10, py - dir * 7);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawBerthBay(ctx, rect, team, label, labelScale = 1, drawText = true) {
    const isCyan = team === TEAMS.CYAN;
    ctx.save();
    ctx.fillStyle = isCyan ? 'rgba(14, 165, 233, 0.18)' : 'rgba(249, 115, 22, 0.18)';
    ctx.strokeStyle = isCyan ? '#38bdf8' : '#fb923c';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 10);
    ctx.fill();
    ctx.stroke();

    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = isCyan ? 'rgba(125, 211, 252, 0.55)' : 'rgba(253, 186, 116, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(rect.x + 8, rect.y + 8, rect.w - 16, rect.h - 16);
    ctx.setLineDash([]);

    if (drawText) {
      const chars = [...label];
      const fontPx = Math.round(15 * Math.min(1.55, labelScale));
      const stepY = fontPx + 5;
      const totalH = chars.length * stepY;
      const cx = rect.x + rect.w / 2;
      const startY = rect.y + rect.h / 2 - totalH / 2 + stepY / 2;
      const pillW = Math.min(rect.w - 14, fontPx + 18);
      ctx.fillStyle = 'rgba(5, 12, 24, 0.78)';
      ctx.beginPath();
      ctx.roundRect(cx - pillW / 2, rect.y + rect.h / 2 - totalH / 2 - 8, pillW, totalH + 16, 8);
      ctx.fill();

      ctx.fillStyle = isCyan ? '#e0f2fe' : '#ffedd5';
      ctx.font = `800 ${fontPx}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < chars.length; i += 1) {
        ctx.fillText(chars[i], cx, startY + i * stepY);
      }
    }
    ctx.restore();
  }

  _drawBulkhead(ctx, wall) {
    ctx.save();
    const grad = ctx.createLinearGradient(wall.x, wall.y, wall.x + wall.w, wall.y + wall.h);
    grad.addColorStop(0, '#1e3654');
    grad.addColorStop(1, '#13243b');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#4c739e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(wall.x, wall.y, wall.w, wall.h, 6);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(wall.x + 5, wall.y + 5, Math.max(2, wall.w - 10), Math.max(2, wall.h - 10));
    ctx.restore();
  }

  _drawFreightChute(ctx, chute, nowMs) {
    const isCore = chute.kind === 'core';
    ctx.save();
    ctx.translate(chute.x, chute.y);

    // Chute docking ring
    ctx.beginPath();
    ctx.arc(0, 0, isCore ? 26 : 21, 0, Math.PI * 2);
    ctx.fillStyle = isCore ? 'rgba(245, 158, 11, 0.14)' : 'rgba(56, 189, 248, 0.12)';
    ctx.fill();
    ctx.strokeStyle = chute.available
      ? isCore
        ? '#fbbf24'
        : '#38bdf8'
      : 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = isCore ? 2.4 : 1.8;
    ctx.stroke();

    if (chute.available) {
      this._drawCargoPod(ctx, 0, 0, chute.kind, isCore ? 1.18 : 0.95, nowMs);
      if (chute.latch_ratio > 0) {
        ctx.beginPath();
        ctx.arc(0, 0, isCore ? 31 : 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * chute.latch_ratio);
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 4;
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '700 12px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.ceil(chute.respawn_s || 0)}s`, 0, 0);
    }
    ctx.restore();
  }

  _drawCargoPod(ctx, x, y, kind, scale = 1, nowMs = 0) {
    const isCore = kind === 'core';
    const pulse = 0.85 + 0.15 * Math.sin(nowMs * 0.007);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    ctx.fillStyle = isCore ? '#3b1d07' : '#0b253c';
    ctx.strokeStyle = isCore ? '#fbbf24' : '#7dd3fc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-11, -8, 22, 16, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isCore ? `rgba(251, 191, 36, ${pulse})` : `rgba(56, 189, 248, ${pulse})`;
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(5, 0);
    ctx.lineTo(0, 5);
    ctx.lineTo(-5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawAuthGhost(ctx, auth, labelScale = 1, drawText = true) {
    ctx.save();
    ctx.translate(auth.x, auth.y);
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, SIM_CONFIG.TUG_RADIUS + 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    if (drawText) {
      const fontPx = Math.round(11 * Math.min(1.5, labelScale));
      ctx.font = `800 ${fontPx}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tagY = SIM_CONFIG.TUG_RADIUS + 14;
      ctx.fillStyle = 'rgba(4, 18, 16, 0.88)';
      ctx.beginPath();
      ctx.roundRect(-22, tagY - fontPx / 2 - 3, 44, fontPx + 6, 4);
      ctx.fill();
      ctx.fillStyle = '#6ee7b7';
      ctx.fillText('AUTH', 0, tagY);
    }
    ctx.restore();
  }

  _drawTugboat(ctx, tug, { isLocal, isFocused, chutes, labelScale = 1, nowMs, drawLabel = true }) {
    const isCyan = tug.team === TEAMS.CYAN;
    const heading = Number.isFinite(tug.heading) ? tug.heading : isCyan ? 0 : Math.PI;
    const speed = Math.hypot(tug.vx || 0, tug.vy || 0);
    const podScale = Math.min(1.35, 0.88 + 0.16 * labelScale);

    // 1. Active tractor beam to freight chute
    if (tug.latch_target_id) {
      const target = chutes.find((c) => c.id === tug.latch_target_id);
      if (target) {
        ctx.save();
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(tug.x, tug.y);
        ctx.lineTo(target.x, target.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    // 2. Dynamic energy tow tether + trailing cargo pods
    const pods = Array.isArray(tug.carried_pods) ? tug.carried_pods : [];
    if (pods.length > 0) {
      const backX = -Math.cos(heading);
      const backY = -Math.sin(heading);
      let prevX = tug.x + backX * 16;
      let prevY = tug.y + backY * 16;
      for (let i = 0; i < pods.length; i += 1) {
        const sway = Math.sin(nowMs * 0.008 + i * 1.4) * 3.5;
        const perpX = -backY;
        const perpY = backX;
        const px = prevX + backX * 20 + perpX * sway;
        const py = prevY + backY * 20 + perpY * sway;
        ctx.save();
        ctx.strokeStyle = isCyan ? 'rgba(125, 211, 252, 0.78)' : 'rgba(253, 186, 116, 0.78)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.restore();
        this._drawCargoPod(ctx, px, py, pods[i], podScale, nowMs);
        prevX = px;
        prevY = py;
      }
    }

    ctx.save();
    ctx.translate(tug.x, tug.y);
    if (!tug.connected) ctx.globalAlpha = 0.55;

    // Focus / Local halo
    if (isLocal || isFocused) {
      ctx.strokeStyle = isFocused ? '#c4b5fd' : '#f8fafc';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, SIM_CONFIG.TUG_RADIUS + 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Stun arc indicator
    if ((tug.stun_ticks || 0) > 0) {
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, SIM_CONFIG.TUG_RADIUS + 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.save();
    ctx.rotate(heading);

    // Dual-layer ion thruster flame plumes when moving
    if (speed > 8 && tug.connected) {
      const flicker = Math.sin(nowMs * 0.045) * 3.5;
      const outerLen = Math.min(34, 12 + speed * 0.095) + flicker;
      const innerLen = outerLen * 0.58;
      ctx.fillStyle = isCyan ? 'rgba(56, 189, 248, 0.88)' : 'rgba(251, 146, 60, 0.90)';
      ctx.beginPath();
      ctx.moveTo(-15, -10);
      ctx.lineTo(-15 - outerLen, -5);
      ctx.lineTo(-15, -1);
      ctx.moveTo(-15, 1);
      ctx.lineTo(-15 - outerLen, 5);
      ctx.lineTo(-15, 10);
      ctx.fill();

      ctx.fillStyle = isCyan ? '#e0f2fe' : '#fef3c7';
      ctx.beginPath();
      ctx.moveTo(-15, -7);
      ctx.lineTo(-15 - innerLen, -5);
      ctx.lineTo(-15, -3);
      ctx.moveTo(-15, 3);
      ctx.lineTo(-15 - innerLen, 5);
      ctx.lineTo(-15, 7);
      ctx.fill();
    }

    // Distinct ship silhouettes: Cyan diamond-prow double-hull vs Solar armored octagon-grappler
    if (isCyan) {
      ctx.fillStyle = '#0369a1';
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(21, 0);
      ctx.lineTo(6, -15);
      ctx.lineTo(-15, -12);
      ctx.lineTo(-18, -5);
      ctx.lineTo(-13, 0);
      ctx.lineTo(-18, 5);
      ctx.lineTo(-15, 12);
      ctx.lineTo(6, 15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(4, -5);
      ctx.lineTo(4, 5);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = '#c2410c';
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(19, -7);
      ctx.lineTo(19, 7);
      ctx.lineTo(9, 16);
      ctx.lineTo(-11, 16);
      ctx.lineTo(-18, 9);
      ctx.lineTo(-18, -9);
      ctx.lineTo(-11, -16);
      ctx.lineTo(9, -16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(4, -6);
      ctx.lineTo(4, 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Fallback canvas nameplate when no CSS overlay container is attached
    if (drawLabel) {
      ctx.globalAlpha = 1;
      const compactName = labelScale > 1.5 ? tug.name.replace(/^NavBot-/, 'Bot-').slice(0, 10) : tug.name;
      const badge = pods.length > 0 ? `${compactName} [${pods.length}]` : compactName;
      const statusTag = !tug.connected ? ' [离线]' : '';
      const fontPx = Math.round(12 * Math.min(2.0, labelScale));
      ctx.font = `800 ${fontPx}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = `${badge}${statusTag}`;
      const textW = ctx.measureText(label).width;
      const padX = Math.round(7 * Math.min(1.4, labelScale));
      const boxH = fontPx + 8;
      const placeBelow = tug.y < 76;
      const yCenter = placeBelow ? SIM_CONFIG.TUG_RADIUS + boxH / 2 + 8 : -(SIM_CONFIG.TUG_RADIUS + boxH / 2 + 8);
      ctx.fillStyle = 'rgba(4, 10, 20, 0.94)';
      ctx.strokeStyle = !tug.connected ? '#f87171' : isCyan ? 'rgba(56,189,248,0.6)' : 'rgba(251,146,60,0.6)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-textW / 2 - padX, yCenter - boxH / 2, textW + padX * 2, boxH, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = !tug.connected ? '#fecaca' : isCyan ? '#e0f2fe' : '#ffedd5';
      ctx.fillText(label, 0, yCenter + 0.5);
    }

    ctx.restore();
  }
}
