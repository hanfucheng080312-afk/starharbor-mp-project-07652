/**
 * StarHarbor Online (星港调度战) — Mobile & Touch 360° Analog Thruster Stick + Disruptor Button
 * Uses Pointer Events with deadzone filtering and concentric visual puck feedback.
 */

export class TouchControls {
  constructor({ stickEl, puckEl, pulseBtnEl, onPulse }) {
    this.stickEl = stickEl;
    this.puckEl = puckEl;
    this.pulseBtnEl = pulseBtnEl;
    this.onPulse = onPulse;
    this.ax = 0;
    this.ay = 0;
    this.activePointerId = null;
    this._lastPulseDownAt = 0;

    if (this.stickEl) {
      this.stickEl.addEventListener('pointerdown', (e) => this._onDown(e));
      window.addEventListener('pointermove', (e) => this._onMove(e));
      window.addEventListener('pointerup', (e) => this._onUp(e));
      window.addEventListener('pointercancel', (e) => this._onUp(e));
    }

    if (this.pulseBtnEl) {
      this.pulseBtnEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this._lastPulseDownAt = performance.now();
        if (typeof this.onPulse === 'function') this.onPulse();
      });
      this.pulseBtnEl.addEventListener('click', (e) => {
        e.preventDefault();
        if (performance.now() - this._lastPulseDownAt < 320) return;
        if (typeof this.onPulse === 'function') this.onPulse();
      });
    }
  }

  _onDown(e) {
    e.preventDefault();
    this.activePointerId = e.pointerId;
    try {
      this.stickEl.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }
    this._updateFromClientXY(e.clientX, e.clientY);
  }

  _onMove(e) {
    if (this.activePointerId === null || e.pointerId !== this.activePointerId) return;
    this._updateFromClientXY(e.clientX, e.clientY);
  }

  _onUp(e) {
    if (this.activePointerId === null || e.pointerId !== this.activePointerId) return;
    this.activePointerId = null;
    this.reset();
  }

  _updateFromClientXY(clientX, clientY) {
    const rect = this.stickEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = Math.max(18, rect.width * 0.38);
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    const nx = dx / maxR;
    const ny = dy / maxR;
    if (Math.hypot(nx, ny) < 0.14) {
      this.ax = 0;
      this.ay = 0;
    } else {
      this.ax = Math.round(nx * 1000) / 1000;
      this.ay = Math.round(ny * 1000) / 1000;
    }
    if (this.puckEl) {
      this.puckEl.style.transform = `translate(${dx}px, ${dy}px)`;
    }
  }

  reset() {
    this.ax = 0;
    this.ay = 0;
    if (this.puckEl) {
      this.puckEl.style.transform = 'translate(0px, 0px)';
    }
  }
}
