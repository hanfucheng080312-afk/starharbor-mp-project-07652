/**
 * StarHarbor Online (星港调度战) — Pure WebAudio API Procedural Synthesizer
 * Zero external audio assets; synthesizes tractor latch, disruptor pulse, pod snatch, berth docking & victory chords.
 */

export class StarHarborSfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.victoryPlayedCount = 0;
  }

  _ensureContext() {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _tone(freqStart, freqEnd, duration, type = 'sine', gainPeak = 0.08, delay = 0) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t0);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  playLatch() {
    this._tone(420, 660, 0.14, 'triangle', 0.06);
  }

  playDisruptor() {
    this._tone(240, 68, 0.22, 'sawtooth', 0.08);
    this._tone(720, 210, 0.16, 'square', 0.04, 0.02);
  }

  playSteal() {
    this._tone(520, 880, 0.12, 'triangle', 0.07);
  }

  playDock() {
    this._tone(523.25, 523.25, 0.14, 'triangle', 0.07, 0);
    this._tone(659.25, 659.25, 0.16, 'triangle', 0.07, 0.07);
    this._tone(783.99, 783.99, 0.2, 'sine', 0.08, 0.14);
  }

  playOvertime() {
    this._tone(440, 587, 0.22, 'sawtooth', 0.06, 0);
    this._tone(440, 587, 0.22, 'sawtooth', 0.06, 0.24);
  }

  playVictory() {
    this.victoryPlayedCount += 1;
    this._tone(523.25, 523.25, 0.18, 'triangle', 0.08, 0);
    this._tone(659.25, 659.25, 0.18, 'triangle', 0.08, 0.11);
    this._tone(783.99, 783.99, 0.2, 'triangle', 0.08, 0.22);
    this._tone(1046.5, 1046.5, 0.36, 'sine', 0.09, 0.34);
  }

  playEvents(events) {
    if (!Array.isArray(events) || events.length === 0) return;
    for (const ev of events) {
      if (ev.kind === 'pod_latched') this.playLatch();
      else if (ev.kind === 'disruptor_pulse') this.playDisruptor();
      else if (ev.kind === 'pod_stolen') this.playSteal();
      else if (ev.kind === 'berth_docked') this.playDock();
      else if (ev.kind === 'overtime_started') this.playOvertime();
    }
  }
}
