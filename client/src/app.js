/**
 * StarHarbor Online (星港调度战) — v0.4 Client with Shared-Physics Prediction, AUTH Ghost & 15s Token Reconnect
 */

import { MSG_TYPES, TEAM_LABELS, getHarbor } from '/shared/constants.mjs';
import { ClientPredictor } from '/src/prediction.js';
import { StarHarborRenderer } from '/src/renderer.js';
import { StarHarborSfx } from '/src/sfx.js';

const STORAGE_KEY = 'starharbor_session_v1';

const els = {
  connPill: document.getElementById('connPill'),
  roomPill: document.getElementById('roomPill'),
  rttPill: document.getElementById('rttPill'),
  ghostBtn: document.getElementById('ghostBtn'),
  muteBtn: document.getElementById('muteBtn'),
  reconnectBar: document.getElementById('reconnectBar'),
  reconnectText: document.getElementById('reconnectText'),
  abortReconnectBtn: document.getElementById('abortReconnectBtn'),
  scoreCyan: document.getElementById('scoreCyan'),
  scoreSolar: document.getElementById('scoreSolar'),
  timerPill: document.getElementById('timerPill'),
  pilotName: document.getElementById('pilotName'),
  harborSelect: document.getElementById('harborSelect'),
  quickBotBtn: document.getElementById('quickBotBtn'),
  createRoomBtn: document.getElementById('createRoomBtn'),
  startMatchBtn: document.getElementById('startMatchBtn'),
  leaveRoomBtn: document.getElementById('leaveRoomBtn'),
  joinCodeInput: document.getElementById('joinCodeInput'),
  joinCodeBtn: document.getElementById('joinCodeBtn'),
  roomFeedback: document.getElementById('roomFeedback'),
  roomList: document.getElementById('roomList'),
  rosterBox: document.getElementById('rosterBox'),
  harborTitle: document.getElementById('harborTitle'),
  tickInfo: document.getElementById('tickInfo'),
  canvas: document.getElementById('harborCanvas'),
  matchBanner: document.getElementById('matchBanner'),
  bannerTitle: document.getElementById('bannerTitle'),
  bannerDetail: document.getElementById('bannerDetail'),
  rematchBtn: document.getElementById('rematchBtn'),
};

const renderer = new StarHarborRenderer(els.canvas);
const predictor = new ClientPredictor();
const sfx = new StarHarborSfx();
const keys = new Set();

const state = {
  ws: null,
  roomCode: null,
  playerId: null,
  sessionToken: null,
  harborId: 'harbor_01_orbital_ring',
  matchEpoch: 0,
  room: null,
  snapshot: null,
  inputSeq: 0,
  pendingPulse: false,
  showGhost: false,
  playedVictoryEpochKey: null,
  reconnectTimer: null,
};

function saveSession(roomCode, sessionToken) {
  try {
    if (roomCode && sessionToken) {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ roomCode, sessionToken }));
    } else {
      sessionStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore storage restriction
  }
}

function loadSession() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function showFeedback(text) {
  if (!text) {
    els.roomFeedback.classList.add('hidden');
    els.roomFeedback.textContent = '';
    return;
  }
  els.roomFeedback.textContent = text;
  els.roomFeedback.classList.remove('hidden');
}

function hideMatchBanner() {
  els.matchBanner.classList.add('hidden');
}

function syncMatchBanner(source, { playSound = false } = {}) {
  const status = source?.status || state.room?.status;
  if (status !== 'finished') {
    hideMatchBanner();
    return;
  }
  const winner = source?.winner ?? state.room?.winner;
  const scores = source?.scores ?? state.room?.scores ?? { cyan: 0, solar: 0 };
  const endReason = source?.end_reason ?? state.room?.end_reason;
  const winLabel = winner === 'cyan' ? '蓝航调度获胜' : winner === 'solar' ? '橙翼货运获胜' : '平局结束';
  const reasonMap = {
    target_score: '率先达成目标入港分',
    time_expired: '常规调度时间结束',
    overtime_sudden_death: '加时赛突然死亡绝杀入港',
  };
  els.bannerTitle.textContent = winLabel;
  els.bannerDetail.textContent = `最终比分 蓝航 ${scores.cyan} : ${scores.solar} 橙翼 · ${reasonMap[endReason] || endReason || ''}`;
  els.matchBanner.classList.remove('hidden');

  const key = `${state.roomCode}:${state.matchEpoch}`;
  if (playSound && state.playedVictoryEpochKey !== key) {
    state.playedVictoryEpochKey = key;
    sfx.playVictory();
  }
}

function clearMatchStageState(room) {
  state.snapshot = null;
  predictor.reset();
  renderer.clearEffects();
  hideMatchBanner();
  const scores = room?.scores || { cyan: 0, solar: 0 };
  els.scoreCyan.textContent = String(scores.cyan ?? 0);
  els.scoreSolar.textContent = String(scores.solar ?? 0);
  els.timerPill.textContent = formatTimer(room?.time_left_s ?? room?.match_duration_s ?? 120, false);
  els.timerPill.classList.remove('overtime');
  els.tickInfo.textContent = 'Tick 0 · 挂载 0/3 · 脉冲就绪';
}

function send(obj) {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    state.ws.send(JSON.stringify(obj));
  }
}

function formatTimer(sec, overtime = false) {
  if (overtime) return '加时赛';
  const s = Math.max(0, Math.ceil(Number(sec) || 0));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function renderRoomList(rooms) {
  els.roomList.innerHTML = '';
  if (!rooms || rooms.length === 0) {
    els.roomList.innerHTML = '<p class="empty-hint">暂无活跃房间</p>';
    return;
  }
  for (const r of rooms) {
    const card = document.createElement('div');
    card.className = 'room-card';
    const info = document.createElement('div');
    info.innerHTML = `<strong>${r.room_code}</strong><div class="room-meta">${getHarbor(r.harbor_id).name} · ${r.player_count}/${r.max_players}人 · ${r.scores.cyan}:${r.scores.solar}</div>`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn solar';
    if (state.roomCode === r.room_code) {
      btn.textContent = '当前房间';
      btn.disabled = true;
    } else {
      btn.textContent = '参战';
      btn.addEventListener('click', () => {
        showFeedback('');
        send({ type: MSG_TYPES.JOIN_ROOM, room_code: r.room_code, name: els.pilotName.value.trim() });
      });
    }
    card.append(info, btn);
    els.roomList.appendChild(card);
  }
}

function renderRoster(room) {
  els.rosterBox.innerHTML = '';
  if (!room || !room.members?.length) {
    els.rosterBox.innerHTML = '<p class="empty-hint">尚未加入房间</p>';
    els.startMatchBtn.disabled = true;
    els.leaveRoomBtn.disabled = true;
    document.body.classList.remove('in-match');
    return;
  }
  els.leaveRoomBtn.disabled = false;
  els.startMatchBtn.disabled = room.status === 'playing';
  els.harborTitle.textContent = `${getHarbor(room.harbor_id).name} (${room.room_code})`;
  document.body.classList.toggle('in-match', room.status === 'playing' || room.status === 'finished');
  for (const m of room.members) {
    const card = document.createElement('div');
    card.className = `member-card ${m.team}`;
    const tags = [
      m.player_id === state.playerId ? '你' : '',
      m.is_bot ? 'AI' : '',
      !m.connected ? '断线保护' : '',
    ]
      .filter(Boolean)
      .join(' · ');
    card.innerHTML = `<strong>${m.name}${tags ? ` (${tags})` : ''}</strong><div class="room-meta">${TEAM_LABELS[m.team]} · 槽位 ${m.team_slot + 1}</div>`;
    els.rosterBox.appendChild(card);
  }
}

function applySnapshot(msg) {
  if (msg.room_code !== state.roomCode) return;
  if (msg.match_epoch && state.matchEpoch && msg.match_epoch < state.matchEpoch) return;
  state.snapshot = msg;
  predictor.reconcile(msg, state.playerId);
  renderer.ingestEvents(msg.events);
  sfx.playEvents(msg.events);
  els.scoreCyan.textContent = String(msg.scores?.cyan ?? 0);
  els.scoreSolar.textContent = String(msg.scores?.solar ?? 0);
  els.timerPill.textContent = formatTimer(msg.time_left_s, msg.overtime);
  els.timerPill.classList.toggle('overtime', Boolean(msg.overtime));
  const me = (msg.players || []).find((p) => p.player_id === state.playerId);
  const cdText = me && me.disruptor_cd > 0 ? `冷却 ${(me.disruptor_cd / 30).toFixed(1)}s` : '脉冲就绪';
  els.tickInfo.textContent = `Tick ${msg.tick} · 挂载 ${me ? me.carried_pods.length : 0}/3 · ${cdText} · 误差 ${predictor.lastErrorPx.toFixed(1)}px`;
  syncMatchBanner(msg, { playSound: false });
}

function connect() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}/ws`);
  state.ws = ws;

  ws.addEventListener('open', () => {
    els.connPill.textContent = '在线 · 30Hz';
    els.connPill.className = 'pill ok';
    send({ type: MSG_TYPES.PING, client_time_ms: Date.now() });
    const saved = loadSession();
    if (saved?.sessionToken) {
      els.reconnectBar.classList.remove('hidden');
      els.reconnectText.textContent = `正在凭会话令牌恢复房间 ${saved.roomCode}…`;
      send({ type: MSG_TYPES.RECONNECT, session_token: saved.sessionToken, room_code: saved.roomCode });
    }
  });

  ws.addEventListener('close', () => {
    els.connPill.textContent = '连接断开';
    els.connPill.className = 'pill danger';
    if (state.sessionToken) {
      els.reconnectBar.classList.remove('hidden');
      els.reconnectText.textContent = '连接中断，正在 15 秒宽限期内自动重连…';
      if (state.reconnectTimer) clearTimeout(state.reconnectTimer);
      state.reconnectTimer = setTimeout(() => connect(), 900);
    }
  });

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === MSG_TYPES.ROOM_LIST) renderRoomList(msg.rooms);
    else if (msg.type === MSG_TYPES.ROOM_JOINED || msg.type === MSG_TYPES.RECONNECTED) {
      const roomChanged = state.roomCode !== msg.room_code;
      state.roomCode = msg.room_code;
      state.playerId = msg.player_id;
      state.harborId = msg.harbor_id;
      state.sessionToken = msg.session_token || state.sessionToken;
      state.room = msg.room;
      state.matchEpoch = msg.room?.match_epoch || 1;
      saveSession(state.roomCode, state.sessionToken);
      els.reconnectBar.classList.add('hidden');
      els.roomPill.textContent = `房间 ${msg.room_code}`;
      if (roomChanged || msg.room?.status === 'lobby') clearMatchStageState(msg.room);
      if (msg.snapshot) applySnapshot(msg.snapshot);
      else syncMatchBanner(msg.room, { playSound: false });
      renderRoster(msg.room);
      send({ type: MSG_TYPES.LIST_ROOMS });
    } else if (msg.type === MSG_TYPES.ROOM_STATE) {
      if (msg.room_code !== state.roomCode) return;
      state.room = msg;
      state.harborId = msg.harbor_id;
      if (msg.match_epoch) state.matchEpoch = msg.match_epoch;
      if (msg.status === 'lobby') clearMatchStageState(msg);
      renderRoster(msg);
      syncMatchBanner(msg, { playSound: false });
    } else if (msg.type === MSG_TYPES.MATCH_STARTED) {
      if (msg.room_code !== state.roomCode) return;
      state.room = msg.room;
      state.matchEpoch = msg.match_epoch || 1;
      clearMatchStageState(msg.room);
      if (msg.snapshot) applySnapshot(msg.snapshot);
      renderRoster(msg.room);
    } else if (msg.type === MSG_TYPES.SNAPSHOT) {
      applySnapshot(msg);
    } else if (msg.type === MSG_TYPES.MATCH_ENDED) {
      if (msg.room_code !== state.roomCode) return;
      state.matchEpoch = msg.match_epoch || state.matchEpoch;
      if (msg.snapshot) applySnapshot(msg.snapshot);
      syncMatchBanner({ status: 'finished', ...msg }, { playSound: true });
    } else if (msg.type === MSG_TYPES.PONG) {
      els.rttPill.textContent = `RTT ${Math.max(0, Date.now() - Number(msg.client_time_ms || Date.now()))} ms`;
    } else if (msg.type === MSG_TYPES.ERROR) {
      if (msg.code === 'RECONNECT_EXPIRED') {
        state.sessionToken = null;
        state.roomCode = null;
        state.playerId = null;
        saveSession(null, null);
        els.reconnectBar.classList.add('hidden');
        els.roomPill.textContent = '未入房';
        clearMatchStageState(null);
        renderRoster(null);
      }
      showFeedback(`[${msg.code}] ${msg.message}`);
    }
  });
}

window.addEventListener('keydown', (e) => {
  if (document.activeElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
  if (e.code === 'Space' || e.code === 'KeyE') {
    e.preventDefault();
    state.pendingPulse = true;
  } else if (e.code === 'KeyG') {
    state.showGhost = !state.showGhost;
    els.ghostBtn.textContent = state.showGhost ? '残影 开' : '残影 关';
  } else if (e.code === 'KeyM') {
    const muted = sfx.toggleMute();
    els.muteBtn.textContent = muted ? '音效 关' : '音效 开';
  }
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

setInterval(() => {
  if (!state.roomCode || state.room?.status !== 'playing') return;
  let ax = 0;
  let ay = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) ax -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) ax += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) ay -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) ay += 1;
  const pulse = state.pendingPulse;
  state.pendingPulse = false;
  state.inputSeq += 1;
  const inp = { type: MSG_TYPES.PLAYER_INPUT, seq: state.inputSeq, ax, ay, pulse };
  predictor.pushInput(inp, state.harborId);
  send(inp);
}, 33);

function frame(now) {
  renderer.render({
    harborId: state.harborId,
    snapshot: state.snapshot,
    localPlayerId: state.playerId,
    predictedLocal: predictor.getPredictedLocal(),
    interpolatedPlayers: predictor.getInterpolatedPlayers(now),
    showGhost: state.showGhost,
    nowMs: now,
  });
  requestAnimationFrame(frame);
}

els.ghostBtn.addEventListener('click', () => {
  state.showGhost = !state.showGhost;
  els.ghostBtn.textContent = state.showGhost ? '残影 开' : '残影 关';
});
els.muteBtn.addEventListener('click', () => {
  const muted = sfx.toggleMute();
  els.muteBtn.textContent = muted ? '音效 关' : '音效 开';
});
els.abortReconnectBtn.addEventListener('click', () => {
  state.sessionToken = null;
  saveSession(null, null);
  els.reconnectBar.classList.add('hidden');
  state.roomCode = null;
  state.playerId = null;
  state.room = null;
  clearMatchStageState(null);
  renderRoster(null);
});
els.quickBotBtn.addEventListener('click', () => {
  showFeedback('');
  send({
    type: MSG_TYPES.CREATE_ROOM,
    name: els.pilotName.value.trim(),
    harbor_id: els.harborSelect.value,
    fill_bots: true,
    auto_start: true,
  });
});
els.createRoomBtn.addEventListener('click', () => {
  showFeedback('');
  send({ type: MSG_TYPES.CREATE_ROOM, name: els.pilotName.value.trim(), harbor_id: els.harborSelect.value });
});
els.startMatchBtn.addEventListener('click', () => send({ type: MSG_TYPES.START_MATCH }));
els.rematchBtn.addEventListener('click', () => send({ type: MSG_TYPES.REMATCH }));
els.joinCodeBtn.addEventListener('click', () => {
  showFeedback('');
  send({ type: MSG_TYPES.JOIN_ROOM, room_code: els.joinCodeInput.value.trim().toUpperCase(), name: els.pilotName.value.trim() });
});
els.leaveRoomBtn.addEventListener('click', () => {
  send({ type: MSG_TYPES.LEAVE_ROOM });
  state.sessionToken = null;
  saveSession(null, null);
  state.roomCode = null;
  state.playerId = null;
  state.room = null;
  clearMatchStageState(null);
  els.roomPill.textContent = '未入房';
  renderRoster(null);
});

connect();
requestAnimationFrame(frame);
