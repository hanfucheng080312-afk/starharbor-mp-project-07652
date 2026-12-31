/**
 * StarHarbor Online (星港调度战) — v0.3 Disruptor Pulse, Berth Docking, Overtime & WebAudio SFX Client
 */

import { MSG_TYPES, TEAM_LABELS, getHarbor } from '/shared/constants.mjs';
import { StarHarborRenderer } from '/src/renderer.js';
import { StarHarborSfx } from '/src/sfx.js';

const els = {
  connPill: document.getElementById('connPill'),
  roomPill: document.getElementById('roomPill'),
  rttPill: document.getElementById('rttPill'),
  muteBtn: document.getElementById('muteBtn'),
  scoreCyan: document.getElementById('scoreCyan'),
  scoreSolar: document.getElementById('scoreSolar'),
  timerPill: document.getElementById('timerPill'),
  pilotName: document.getElementById('pilotName'),
  harborSelect: document.getElementById('harborSelect'),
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
const sfx = new StarHarborSfx();
const keys = new Set();

const state = {
  ws: null,
  roomCode: null,
  playerId: null,
  harborId: 'harbor_01_orbital_ring',
  matchEpoch: 0,
  room: null,
  snapshot: null,
  inputSeq: 0,
  pendingPulse: false,
  playedVictoryEpochKey: null,
};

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

function showMatchBanner(winner, scores, endReason, playSound = false) {
  const winLabel = winner === 'cyan' ? '蓝航调度获胜' : winner === 'solar' ? '橙翼货运获胜' : '平局结束';
  const reasonMap = {
    target_score: '率先达成目标入港分',
    time_expired: '120 秒常规调度时间结束',
    overtime_sudden_death: '加时赛突然死亡绝杀入港',
  };
  els.bannerTitle.textContent = winLabel;
  els.bannerDetail.textContent = `最终比分 蓝航 ${scores?.cyan ?? 0} : ${scores?.solar ?? 0} 橙翼 · ${reasonMap[endReason] || endReason || ''}`;
  els.matchBanner.classList.remove('hidden');

  const key = `${state.roomCode}:${state.matchEpoch}`;
  if (playSound && state.playedVictoryEpochKey !== key) {
    state.playedVictoryEpochKey = key;
    sfx.playVictory();
  }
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
    card.innerHTML = `<strong>${m.name}${m.player_id === state.playerId ? '（你）' : ''}</strong><div class="room-meta">${TEAM_LABELS[m.team]} · 槽位 ${m.team_slot + 1}</div>`;
    els.rosterBox.appendChild(card);
  }
}

function connect() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}/ws`);
  state.ws = ws;

  ws.addEventListener('open', () => {
    els.connPill.textContent = '在线 · 30Hz';
    els.connPill.className = 'pill ok';
    send({ type: MSG_TYPES.PING, client_time_ms: Date.now() });
  });

  ws.addEventListener('close', () => {
    els.connPill.textContent = '连接断开';
    els.connPill.className = 'pill danger';
  });

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === MSG_TYPES.ROOM_LIST) renderRoomList(msg.rooms);
    else if (msg.type === MSG_TYPES.ROOM_JOINED) {
      state.roomCode = msg.room_code;
      state.playerId = msg.player_id;
      state.harborId = msg.harbor_id;
      state.room = msg.room;
      state.matchEpoch = msg.room?.match_epoch || 1;
      state.snapshot = null;
      renderer.clearEffects();
      hideMatchBanner();
      els.roomPill.textContent = `房间 ${msg.room_code}`;
      renderRoster(msg.room);
      send({ type: MSG_TYPES.LIST_ROOMS });
    } else if (msg.type === MSG_TYPES.ROOM_STATE) {
      state.room = msg;
      state.harborId = msg.harbor_id;
      if (msg.match_epoch) state.matchEpoch = msg.match_epoch;
      renderRoster(msg);
    } else if (msg.type === MSG_TYPES.MATCH_STARTED) {
      state.room = msg.room;
      state.matchEpoch = msg.match_epoch || 1;
      state.snapshot = msg.snapshot;
      renderer.clearEffects();
      hideMatchBanner();
      renderRoster(msg.room);
    } else if (msg.type === MSG_TYPES.SNAPSHOT) {
      if (msg.room_code !== state.roomCode) return;
      if (msg.match_epoch && state.matchEpoch && msg.match_epoch < state.matchEpoch) return;
      state.snapshot = msg;
      renderer.ingestEvents(msg.events);
      sfx.playEvents(msg.events);
      els.scoreCyan.textContent = String(msg.scores?.cyan ?? 0);
      els.scoreSolar.textContent = String(msg.scores?.solar ?? 0);
      els.timerPill.textContent = formatTimer(msg.time_left_s, msg.overtime);
      els.timerPill.classList.toggle('overtime', Boolean(msg.overtime));
      const me = (msg.players || []).find((p) => p.player_id === state.playerId);
      const cdText = me && me.disruptor_cd > 0 ? `冷却 ${(me.disruptor_cd / 30).toFixed(1)}s` : '脉冲就绪';
      els.tickInfo.textContent = `Tick ${msg.tick} · 挂载 ${me ? me.carried_pods.length : 0}/3 · ${cdText}`;
    } else if (msg.type === MSG_TYPES.MATCH_ENDED) {
      if (msg.room_code !== state.roomCode) return;
      if (msg.snapshot) state.snapshot = msg.snapshot;
      state.matchEpoch = msg.match_epoch || state.matchEpoch;
      els.scoreCyan.textContent = String(msg.scores?.cyan ?? 0);
      els.scoreSolar.textContent = String(msg.scores?.solar ?? 0);
      showMatchBanner(msg.winner, msg.scores, msg.end_reason, true);
    } else if (msg.type === MSG_TYPES.PONG) {
      els.rttPill.textContent = `RTT ${Math.max(0, Date.now() - Number(msg.client_time_ms || Date.now()))} ms`;
    } else if (msg.type === MSG_TYPES.ERROR) {
      showFeedback(`[${msg.code}] ${msg.message}`);
    }
  });
}

window.addEventListener('keydown', (e) => {
  if (document.activeElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
  if (e.code === 'Space' || e.code === 'KeyE') {
    e.preventDefault();
    state.pendingPulse = true;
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
  send({ type: MSG_TYPES.PLAYER_INPUT, seq: state.inputSeq, ax, ay, pulse });
}, 33);

function frame(now) {
  renderer.render({
    harborId: state.harborId,
    snapshot: state.snapshot,
    localPlayerId: state.playerId,
    nowMs: now,
  });
  requestAnimationFrame(frame);
}

els.muteBtn.addEventListener('click', () => {
  const muted = sfx.toggleMute();
  els.muteBtn.textContent = muted ? '音效 关' : '音效 开';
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
  state.roomCode = null;
  state.playerId = null;
  state.room = null;
  state.snapshot = null;
  hideMatchBanner();
  els.roomPill.textContent = '未入房';
  renderRoster(null);
});

connect();
requestAnimationFrame(frame);
