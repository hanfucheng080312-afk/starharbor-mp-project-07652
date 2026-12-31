/**
 * StarHarbor Online (星港调度战) — v0.5 Production Browser Client
 * Shared-physics prediction/reconciliation, AUTH ghost, 15s session-token reconnect,
 * read-only spectator mode with camera focus, 0/50/150ms latency injection, mobile 360° touch stick,
 * unified match-end recovery across reload/reconnect/spectate & clean room-switch stage teardown.
 */

import { MSG_TYPES, TEAM_LABELS, getHarbor } from '/shared/constants.mjs';
import { ClientPredictor } from '/src/prediction.js';
import { StarHarborRenderer } from '/src/renderer.js';
import { StarHarborSfx } from '/src/sfx.js';
import { TouchControls } from '/src/touch_controls.js';

const STORAGE_KEY = 'starharbor_session_v1';
const ARENA_ASPECT = 1080 / 640;

const els = {
  topbar: document.querySelector('.topbar'),
  connPill: document.getElementById('connPill'),
  roomPill: document.getElementById('roomPill'),
  rttPill: document.getElementById('rttPill'),
  ghostBtn: document.getElementById('ghostBtn'),
  muteBtn: document.getElementById('muteBtn'),
  touchToggleBtn: document.getElementById('touchToggleBtn'),
  lobbyToggleBtn: document.getElementById('lobbyToggleBtn'),
  reconnectBar: document.getElementById('reconnectBar'),
  reconnectText: document.getElementById('reconnectText'),
  abortReconnectBtn: document.getElementById('abortReconnectBtn'),
  spectatorBar: document.getElementById('spectatorBar'),
  spectatorFocusSelect: document.getElementById('spectatorFocusSelect'),
  leaveSpectateBtn: document.getElementById('leaveSpectateBtn'),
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
  spectateCodeBtn: document.getElementById('spectateCodeBtn'),
  roomFeedback: document.getElementById('roomFeedback'),
  roomList: document.getElementById('roomList'),
  rosterBox: document.getElementById('rosterBox'),
  harborTitle: document.getElementById('harborTitle'),
  tickInfo: document.getElementById('tickInfo'),
  stagePlayArea: document.querySelector('.stage-play-area'),
  canvasWrap: document.querySelector('.canvas-wrap'),
  canvas: document.getElementById('harborCanvas'),
  arenaLabelLayer: document.getElementById('arenaLabelLayer'),
  ruleCue: document.getElementById('ruleCue'),
  matchBanner: document.getElementById('matchBanner'),
  bannerTitle: document.getElementById('bannerTitle'),
  bannerDetail: document.getElementById('bannerDetail'),
  rematchBtn: document.getElementById('rematchBtn'),
  touchDock: document.getElementById('touchDock'),
  touchStick: document.getElementById('touchStick'),
  touchPuck: document.getElementById('touchPuck'),
  touchPulseBtn: document.getElementById('touchPulseBtn'),
  controlsHint: document.getElementById('controlsHint'),
  latencyBtns: [...document.querySelectorAll('.latency-btn')],
};

const renderer = new StarHarborRenderer(els.canvas, { labelLayerEl: els.arenaLabelLayer });
const predictor = new ClientPredictor();
const sfx = new StarHarborSfx();
const keys = new Set();

const state = {
  ws: null,
  connected: false,
  roomCode: null,
  playerId: null,
  role: 'lobby', // 'lobby' | 'player' | 'spectator'
  sessionToken: null,
  harborId: 'harbor_01_orbital_ring',
  matchEpoch: 0,
  room: null,
  roomsCache: [],
  snapshot: null,
  inputSeq: 0,
  pendingPulse: false,
  showGhost: false,
  latencyMs: 0,
  rttMs: null,
  spectatorFocusId: '',
  playedVictoryEpochKey: null,
  reconnectTimer: null,
  pingTimer: null,
  touchPref: 'auto', // 'auto' | 'on' | 'off'
  landscapeLobbyOpen: false,
};

const touch = new TouchControls({
  stickEl: els.touchStick,
  puckEl: els.touchPuck,
  pulseBtnEl: els.touchPulseBtn,
  onPulse: () => {
    if (state.role === 'player' && state.room?.status === 'playing') {
      state.pendingPulse = true;
    }
  },
});

function saveSession(roomCode, sessionToken) {
  try {
    if (roomCode && sessionToken) {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ roomCode, sessionToken }));
    } else {
      sessionStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore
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

function updateTopBannerBodyClass() {
  const hasBanner =
    !els.reconnectBar.classList.contains('hidden') || !els.spectatorBar.classList.contains('hidden');
  document.body.classList.toggle('has-top-banner', hasBanner);
  if (typeof syncFlankingArenaSize === 'function') syncFlankingArenaSize();
}

function setReconnectBanner(visible, text = '') {
  els.reconnectBar.classList.toggle('hidden', !visible);
  if (visible) {
    if (text) els.reconnectText.textContent = text;
    els.connPill.textContent = '重连中…';
    els.connPill.className = 'pill danger';
    els.rttPill.textContent = 'RTT -- ms';
    els.rttPill.className = 'pill warn';
  }
  updateTopBannerBodyClass();
}

function updateControlsHint() {
  if (!els.controlsHint) return;
  if (state.role === 'spectator') {
    els.controlsHint.innerHTML =
      '<span><strong>只读观战</strong> 禁止驾驶指令</span>' +
      '<span><strong>聚焦下拉</strong> 追踪指定拖船</span>' +
      '<span><strong>M</strong> 音效静音</span>';
  } else {
    els.controlsHint.innerHTML =
      '<span><strong>WASD / 方向键</strong> 惯性推进</span>' +
      '<span><strong>Space / E</strong> 牵引打断与磁吸抢柜</span>' +
      '<span><strong>G</strong> 权威残影对比</span>' +
      '<span><strong>M</strong> 音效静音</span>';
  }
}

function detectTouchDevice() {
  const coarse =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(any-pointer: coarse)').matches);
  const maxTouch = typeof navigator !== 'undefined' && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window);
  return Boolean(coarse || maxTouch);
}

function computeResponsiveMode() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isLandscape = vw > vh;
  if (!isLandscape) {
    return { flanking: false, tightBar: false, narrowTopbar: false, xsLandscape: false };
  }
  const touchEnabled = isTouchEnabled();
  const hasTopBanner =
    !els.reconnectBar?.classList.contains('hidden') || !els.spectatorBar?.classList.contains('hidden');

  // Deterministic stacked-height budget (topbar + banners + stage chrome + 1080:640 canvas + touch/hint)
  // Independent of current rendered topbar height so resize never oscillates at a threshold.
  const twoCol = vw >= 981;
  const sidebarW = vw <= 1180 ? 312 : 334;
  const shellPadX = twoCol ? (vw <= 1180 ? 22 : 28) : 18;
  const shellW = Math.min(vw, 1460) - shellPadX;
  const stagePanelInnerW = Math.max(240, (twoCol ? shellW - sidebarW - (vw <= 1180 ? 10 : 12) : shellW) - 24);
  const stackedCanvasH = stagePanelInnerW / ARENA_ASPECT;
  const stackedTopbarH = vw > 1180 ? 62 : vw >= 981 ? 56 : 74;
  const bannerH = hasTopBanner ? 44 : 0;
  const stageChromeH = 92;
  const bottomBarH = touchEnabled ? 132 : 28;
  const stackedNeededH = stackedTopbarH + bannerH + stageChromeH + stackedCanvasH + bottomBarH;

  const flanking = vh <= 540 || stackedNeededH > vh - 4;
  return {
    flanking,
    tightBar: flanking && vw <= 820,
    narrowTopbar: flanking && vw <= 720,
    xsLandscape: flanking && vw <= 640,
  };
}

function isCompactLandscapeViewport() {
  return computeResponsiveMode().flanking;
}

function isTouchEnabled() {
  if (state.touchPref === 'on') return true;
  if (state.touchPref === 'off') return false;
  return detectTouchDevice() || window.innerWidth <= 980;
}

let arenaResizeRaf = 0;

function syncFlankingArenaSize() {
  if (!els.stagePlayArea || !els.canvasWrap) return;
  const mode = computeResponsiveMode();
  const activeStage = state.room?.status === 'playing' || state.room?.status === 'finished';
  const flankingStage = mode.flanking && activeStage && !state.landscapeLobbyOpen;

  if (!flankingStage) {
    els.stagePlayArea.style.height = '';
    els.stagePlayArea.style.maxHeight = '';
    els.canvasWrap.style.width = '';
    els.canvasWrap.style.height = '';
    return;
  }

  if (window.scrollY !== 0) window.scrollTo(0, 0);
  // Reset canvas inline size first so shrinking viewports measure clean grid width
  els.canvasWrap.style.width = '';
  els.canvasWrap.style.height = '';

  const playTop = Math.max(0, els.stagePlayArea.getBoundingClientRect().top);
  const totalPlayH = Math.max(150, Math.floor(window.innerHeight - playTop - 12));
  els.stagePlayArea.style.height = `${totalPlayH}px`;
  els.stagePlayArea.style.maxHeight = `${totalPlayH}px`;

  const ruleH = els.ruleCue ? Math.ceil(els.ruleCue.getBoundingClientRect().height) : 22;
  const availCanvasH = Math.max(110, totalPlayH - ruleH - 6);
  const playW = els.stagePlayArea.clientWidth || Math.max(240, window.innerWidth - 32);
  const showTouch = document.body.classList.contains('touch-active');
  const sideReserve = showTouch ? (mode.xsLandscape ? 90 + 82 + 12 : 108 + 100 + 16) : 0;
  const availCanvasW = Math.max(160, playW - sideReserve);

  const innerAvailW = Math.max(156, availCanvasW - 2);
  const innerAvailH = Math.max(96, availCanvasH - 2);
  const fitW = Math.floor(Math.min(innerAvailW, innerAvailH * ARENA_ASPECT));
  const fitH = Math.floor(fitW / ARENA_ASPECT);
  els.canvasWrap.style.width = `${fitW + 2}px`;
  els.canvasWrap.style.height = `${fitH + 2}px`;
}

function updateTouchDockVisibility() {
  const mode = computeResponsiveMode();
  const compactLandscape = mode.flanking;
  const touchEnabled = isTouchEnabled();
  const activeStage = state.room?.status === 'playing' || state.room?.status === 'finished';
  const activePlayer = state.role === 'player' && state.room?.status === 'playing';
  const showTouch = touchEnabled && activePlayer;

  document.body.classList.toggle('compact-landscape', compactLandscape);
  document.body.classList.toggle('landscape-tight-bar', mode.tightBar);
  document.body.classList.toggle('narrow-landscape', mode.narrowTopbar);
  document.body.classList.toggle('xs-landscape', mode.xsLandscape);
  document.body.classList.toggle('touch-active', showTouch);
  document.body.classList.toggle('landscape-lobby-open', compactLandscape && state.landscapeLobbyOpen);
  document.body.classList.toggle('match-finished', state.room?.status === 'finished');

  els.touchDock.classList.toggle('hidden', !showTouch);
  if (els.touchToggleBtn) {
    els.touchToggleBtn.textContent = touchEnabled ? '触控 开' : '触控 关';
    els.touchToggleBtn.classList.toggle('toggle-on', touchEnabled);
  }
  if (els.lobbyToggleBtn) {
    const showLobbyBtn = compactLandscape && activeStage;
    els.lobbyToggleBtn.classList.toggle('hidden', !showLobbyBtn);
    els.lobbyToggleBtn.textContent = state.landscapeLobbyOpen ? '回战场' : '大厅';
    els.lobbyToggleBtn.classList.toggle('toggle-on', state.landscapeLobbyOpen);
  }

  syncFlankingArenaSize();
  if (arenaResizeRaf) cancelAnimationFrame(arenaResizeRaf);
  arenaResizeRaf = requestAnimationFrame(() => {
    arenaResizeRaf = 0;
    syncFlankingArenaSize();
  });
}

function showFeedback(text, { spectateRoomCode = null } = {}) {
  els.roomFeedback.innerHTML = '';
  if (!text) {
    els.roomFeedback.classList.add('hidden');
    return;
  }
  const span = document.createElement('span');
  span.textContent = text;
  els.roomFeedback.appendChild(span);

  if (spectateRoomCode) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn spectate compact';
    btn.textContent = `改用观战 (${spectateRoomCode})`;
    btn.addEventListener('click', () => {
      showFeedback('');
      send({
        type: MSG_TYPES.JOIN_SPECTATOR,
        room_code: spectateRoomCode,
        name: els.pilotName.value.trim(),
      });
    });
    els.roomFeedback.appendChild(btn);
  }
  els.roomFeedback.classList.remove('hidden');
}

function hideMatchBanner() {
  els.matchBanner.classList.add('hidden');
}

function syncMatchBanner(source, { playSound = false } = {}) {
  const status = source?.status || state.room?.status;
  if (!state.roomCode || status !== 'finished') {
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
  els.rematchBtn.classList.toggle('hidden', state.role !== 'player');
  els.matchBanner.classList.remove('hidden');

  const key = `${state.roomCode}:${state.matchEpoch}`;
  if (playSound && state.playedVictoryEpochKey !== key) {
    state.playedVictoryEpochKey = key;
    sfx.playVictory();
  }
}

function formatTimer(sec, overtime = false) {
  if (overtime) return '加时赛';
  const s = Math.max(0, Math.ceil(Number(sec) || 0));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function clearMatchStageState(room) {
  state.snapshot = null;
  predictor.reset();
  renderer.clearEffects();
  touch.reset();
  hideMatchBanner();
  const scores = room?.scores || { cyan: 0, solar: 0 };
  els.scoreCyan.textContent = String(scores.cyan ?? 0);
  els.scoreSolar.textContent = String(scores.solar ?? 0);
  els.timerPill.textContent = formatTimer(room?.time_left_s ?? room?.match_duration_s ?? 120, false);
  els.timerPill.classList.remove('overtime');
  els.tickInfo.textContent = 'Tick 0 · 货柜 0/3 · 脉冲就绪';
  updateTouchDockVisibility();
  if ((window.innerWidth <= 980 || isCompactLandscapeViewport()) && (!room || room.status === 'lobby' || room.status === 'playing')) {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
}

function send(obj) {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    state.ws.send(JSON.stringify(obj));
  }
}

function updateSpectatorBar(room) {
  const isSpec = state.role === 'spectator' && Boolean(state.roomCode);
  els.spectatorBar.classList.toggle('hidden', !isSpec);
  updateTopBannerBodyClass();
  if (!isSpec) return;

  const currentVal = state.spectatorFocusId;
  const members = room?.members || [];
  els.spectatorFocusSelect.innerHTML = '<option value="">全景视图</option>';
  for (const m of members) {
    const opt = document.createElement('option');
    opt.value = m.player_id;
    opt.textContent = `${m.name} (${TEAM_LABELS[m.team]})`;
    if (m.player_id === currentVal) opt.selected = true;
    els.spectatorFocusSelect.appendChild(opt);
  }
  if (currentVal && !members.some((m) => m.player_id === currentVal)) {
    state.spectatorFocusId = '';
  }
}

function renderRoomList(rooms) {
  state.roomsCache = Array.isArray(rooms) ? rooms : [];
  els.roomList.innerHTML = '';
  if (state.roomsCache.length === 0) {
    els.roomList.innerHTML = '<p class="empty-hint">暂无活跃房间，点击上方「单人 AI 2v2」或「创建等待房」开局</p>';
    return;
  }
  const orderedRooms = [...state.roomsCache].sort((a, b) => {
    const aCur = a.room_code === state.roomCode ? 0 : 1;
    const bCur = b.room_code === state.roomCode ? 0 : 1;
    return aCur - bCur;
  });
  for (const r of orderedRooms) {
    const card = document.createElement('div');
    card.className = 'room-card';
    const info = document.createElement('div');
    const statusText = r.status === 'playing' ? '对战中' : r.status === 'finished' ? '已结算' : '等待中';
    info.innerHTML =
      `<strong>${r.room_code}</strong>` +
      `<div class="room-meta">` +
      `<span class="meta-chip">${getHarbor(r.harbor_id).name}</span>` +
      `<span class="meta-chip">${statusText}</span>` +
      `<span class="meta-chip">${r.player_count}/${r.max_players}人</span>` +
      `<span class="meta-chip">观战 ${r.spectator_count || 0}</span>` +
      `<span class="meta-chip">比分 ${r.scores.cyan}:${r.scores.solar}</span>` +
      `</div>`;

    const actions = document.createElement('div');
    actions.className = 'btn-row';

    const joinBtn = document.createElement('button');
    joinBtn.type = 'button';
    if (state.roomCode === r.room_code && state.role === 'player') {
      joinBtn.className = 'btn compact current-room-btn';
      joinBtn.textContent = '当前房间';
      joinBtn.disabled = true;
    } else {
      joinBtn.className = 'btn solar compact';
      joinBtn.textContent = '参战';
      joinBtn.addEventListener('click', () => {
        showFeedback('');
        send({ type: MSG_TYPES.JOIN_ROOM, room_code: r.room_code, name: els.pilotName.value.trim() });
      });
    }

    const specBtn = document.createElement('button');
    specBtn.type = 'button';
    if (state.roomCode === r.room_code && state.role === 'spectator') {
      specBtn.className = 'btn compact current-room-btn';
      specBtn.textContent = '观战中';
      specBtn.disabled = true;
    } else {
      specBtn.className = 'btn spectate compact';
      specBtn.textContent = '观战';
      specBtn.addEventListener('click', () => {
        showFeedback('');
        send({ type: MSG_TYPES.JOIN_SPECTATOR, room_code: r.room_code, name: els.pilotName.value.trim() });
      });
    }

    actions.append(joinBtn, specBtn);
    card.append(info, actions);
    els.roomList.appendChild(card);
  }
}

function renderRoster(room) {
  els.rosterBox.innerHTML = '';
  updateControlsHint();
  if (!room || !room.members?.length) {
    els.rosterBox.innerHTML = '<p class="empty-hint">创建或加入房间后显示 2v2 席位</p>';
    els.startMatchBtn.disabled = true;
    els.leaveRoomBtn.disabled = true;
    document.body.classList.remove('in-match');
    updateSpectatorBar(null);
    updateTouchDockVisibility();
    return;
  }
  els.leaveRoomBtn.disabled = false;
  els.startMatchBtn.disabled = state.role !== 'player' || room.status === 'playing';
  els.harborTitle.textContent = `${getHarbor(room.harbor_id).name} (${room.room_code})`;
  const activeStage = room.status === 'playing' || room.status === 'finished';
  document.body.classList.toggle('in-match', activeStage);
  updateSpectatorBar(room);
  updateTouchDockVisibility();

  const sortedMembers = [...room.members].sort((a, b) => {
    if (a.team !== b.team) return a.team === 'cyan' ? -1 : 1;
    return (a.team_slot || 0) - (b.team_slot || 0);
  });

  for (const m of sortedMembers) {
    const card = document.createElement('div');
    card.className = `member-card ${m.team}`;
    const tagChips = [
      m.player_id === state.playerId ? '你' : '',
      m.is_host ? '房主' : '',
      m.is_bot ? 'AI' : '',
      !m.connected ? '离线保护' : '',
    ]
      .filter(Boolean)
      .map((t) => `<span class="meta-chip">${t}</span>`)
      .join('');
    const shortTeam = m.team === 'cyan' ? '蓝航' : '橙翼';
    card.innerHTML =
      `<strong>${m.name}</strong>` +
      `<div class="room-meta"><span class="meta-chip">${shortTeam}</span><span class="meta-chip">槽位 ${m.team_slot + 1}</span>${tagChips}</div>`;
    els.rosterBox.appendChild(card);
  }
}

function applySnapshot(msg) {
  if (msg.room_code !== state.roomCode) return;
  if (msg.match_epoch && state.matchEpoch && msg.match_epoch < state.matchEpoch) return;
  state.snapshot = msg;
  predictor.reconcile(msg, state.role === 'player' ? state.playerId : null);
  renderer.ingestEvents(msg.events);
  sfx.playEvents(msg.events);
  els.scoreCyan.textContent = String(msg.scores?.cyan ?? 0);
  els.scoreSolar.textContent = String(msg.scores?.solar ?? 0);
  els.timerPill.textContent = formatTimer(msg.time_left_s, msg.overtime);
  els.timerPill.classList.toggle('overtime', Boolean(msg.overtime));
  if (state.role === 'player') {
    const me = (msg.players || []).find((p) => p.player_id === state.playerId);
    const cdText = me && me.disruptor_cd > 0 ? `冷却 ${(me.disruptor_cd / 30).toFixed(1)}s` : '脉冲就绪';
    const wt = me ? me.cargo_weight.toFixed(1) : '0.0';
    els.tickInfo.textContent = `Tick ${msg.tick} · 货柜 ${me ? me.carried_pods.length : 0}/3 (重${wt}) · ${cdText} · 对账 ${predictor.lastErrorPx.toFixed(1)}px`;
  } else {
    els.tickInfo.textContent = `Tick ${msg.tick} · 只读观战 · 蓝航 ${msg.scores?.cyan ?? 0} : ${msg.scores?.solar ?? 0} 橙翼`;
  }
  syncMatchBanner(msg, { playSound: false });
}

function updateRttPill(rtt) {
  state.rttMs = rtt;
  els.rttPill.textContent = `RTT ${rtt} ms`;
  els.rttPill.className = rtt > 110 ? 'pill danger' : rtt > 40 ? 'pill warn' : 'pill ok';
}

function connect() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}/ws`);
  state.ws = ws;

  ws.addEventListener('open', () => {
    state.connected = true;
    els.connPill.textContent = '在线 · 30Hz';
    els.connPill.className = 'pill ok';
    send({ type: MSG_TYPES.PING, client_time_ms: Date.now() });
    if (state.latencyMs > 0) {
      send({ type: MSG_TYPES.SET_LATENCY, latency_ms: state.latencyMs });
    }
    const saved = loadSession();
    if (saved?.sessionToken) {
      setReconnectBanner(true, `正在凭会话令牌恢复房间 ${saved.roomCode}…`);
      send({ type: MSG_TYPES.RECONNECT, session_token: saved.sessionToken, room_code: saved.roomCode });
    }
    if (state.pingTimer) clearInterval(state.pingTimer);
    state.pingTimer = setInterval(() => {
      if (state.ws && state.ws.readyState === WebSocket.OPEN) {
        send({ type: MSG_TYPES.PING, client_time_ms: Date.now() });
      }
    }, 2000);
  });

  ws.addEventListener('close', () => {
    state.connected = false;
    els.connPill.textContent = '连接断开';
    els.connPill.className = 'pill danger';
    if (state.pingTimer) {
      clearInterval(state.pingTimer);
      state.pingTimer = null;
    }
    if (state.sessionToken && state.role === 'player') {
      setReconnectBanner(true, '连接中断，正在 15 秒宽限期内自动重连…');
      if (state.reconnectTimer) clearTimeout(state.reconnectTimer);
      state.reconnectTimer = setTimeout(() => connect(), 800);
    }
  });

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === MSG_TYPES.ROOM_LIST) {
      renderRoomList(msg.rooms);
    } else if (msg.type === MSG_TYPES.ROOM_JOINED || msg.type === MSG_TYPES.RECONNECTED) {
      const roomChanged = state.roomCode !== msg.room_code;
      state.roomCode = msg.room_code;
      state.playerId = msg.player_id;
      state.role = 'player';
      state.harborId = msg.harbor_id;
      state.sessionToken = msg.session_token || state.sessionToken;
      state.room = msg.room;
      state.matchEpoch = msg.room?.match_epoch || 1;
      saveSession(state.roomCode, state.sessionToken);
      setReconnectBanner(false);
      els.connPill.textContent = '在线 · 30Hz';
      els.connPill.className = 'pill ok';
      els.roomPill.textContent = `房间 ${msg.room_code}`;
      if (msg.room?.status === 'playing') state.landscapeLobbyOpen = false;
      if (roomChanged || msg.room?.status === 'lobby') clearMatchStageState(msg.room);
      if (msg.snapshot) applySnapshot(msg.snapshot);
      else syncMatchBanner(msg.room, { playSound: false });
      renderRoster(msg.room);
      renderRoomList(state.roomsCache);
      send({ type: MSG_TYPES.LIST_ROOMS });
    } else if (msg.type === MSG_TYPES.SPECTATOR_JOINED) {
      const roomChanged = state.roomCode !== msg.room_code;
      state.roomCode = msg.room_code;
      state.playerId = null;
      state.role = 'spectator';
      state.sessionToken = null;
      saveSession(null, null);
      state.harborId = msg.harbor_id;
      state.room = msg.room;
      state.matchEpoch = msg.room?.match_epoch || 1;
      els.reconnectBar.classList.add('hidden');
      els.connPill.textContent = '在线 · 30Hz';
      els.connPill.className = 'pill ok';
      els.roomPill.textContent = `观战 ${msg.room_code}`;
      if (msg.room?.status === 'playing') state.landscapeLobbyOpen = false;
      if (roomChanged || msg.room?.status === 'lobby') clearMatchStageState(msg.room);
      if (msg.snapshot) applySnapshot(msg.snapshot);
      else syncMatchBanner(msg.room, { playSound: false });
      renderRoster(msg.room);
      renderRoomList(state.roomsCache);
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
      state.landscapeLobbyOpen = false;
      clearMatchStageState(msg.room);
      if (msg.snapshot) applySnapshot(msg.snapshot);
      renderRoster(msg.room);
    } else if (msg.type === MSG_TYPES.SNAPSHOT) {
      applySnapshot(msg);
    } else if (msg.type === MSG_TYPES.MATCH_ENDED) {
      if (msg.room_code !== state.roomCode) return;
      state.matchEpoch = msg.match_epoch || state.matchEpoch;
      if (state.room) {
        state.room.status = 'finished';
        state.room.winner = msg.winner;
        state.room.end_reason = msg.end_reason;
        state.room.scores = msg.scores;
      }
      if (msg.snapshot) applySnapshot(msg.snapshot);
      updateTouchDockVisibility();
      syncMatchBanner({ status: 'finished', ...msg }, { playSound: true });
    } else if (msg.type === MSG_TYPES.LATENCY_UPDATED) {
      state.latencyMs = Number(msg.latency_ms) || 0;
      for (const btn of els.latencyBtns) {
        btn.classList.toggle('active', Number(btn.dataset.latency) === state.latencyMs);
      }
      send({ type: MSG_TYPES.PING, client_time_ms: Date.now() });
    } else if (msg.type === MSG_TYPES.PONG) {
      const rtt = Math.max(0, Date.now() - Number(msg.client_time_ms || Date.now()));
      updateRttPill(rtt);
    } else if (msg.type === MSG_TYPES.ERROR) {
      if (msg.code === 'RECONNECT_EXPIRED' || msg.code === 'ROOM_CLOSED') {
        state.sessionToken = null;
        state.roomCode = null;
        state.playerId = null;
        state.role = 'lobby';
        state.room = null;
        saveSession(null, null);
        els.reconnectBar.classList.add('hidden');
        updateTopBannerBodyClass();
        els.roomPill.textContent = '未入房';
        clearMatchStageState(null);
        renderRoster(null);
      }
      showFeedback(`[${msg.code}] ${msg.message}`, {
        spectateRoomCode: msg.code === 'ROOM_FULL' ? msg.room_code : null,
      });
    }
  });
}

window.addEventListener('resize', updateTouchDockVisibility);
window.addEventListener('orientationchange', updateTouchDockVisibility);

window.addEventListener('keydown', (e) => {
  if (document.activeElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
  if (e.code === 'Space' || e.code === 'KeyE') {
    e.preventDefault();
    if (state.role === 'player' && state.room?.status === 'playing') {
      state.pendingPulse = true;
    }
  } else if (e.code === 'KeyG') {
    state.showGhost = !state.showGhost;
    els.ghostBtn.textContent = state.showGhost ? '残影 开' : '残影 关';
    els.ghostBtn.classList.toggle('toggle-on', state.showGhost);
  } else if (e.code === 'KeyM') {
    const muted = sfx.toggleMute();
    els.muteBtn.textContent = muted ? '音效 关' : '音效 开';
    els.muteBtn.classList.toggle('toggle-on', !muted);
  }
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

setInterval(() => {
  if (state.role !== 'player' || !state.roomCode || state.room?.status !== 'playing') return;
  let ax = 0;
  let ay = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) ax -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) ax += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) ay -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) ay += 1;
  if (ax === 0 && ay === 0 && (touch.ax !== 0 || touch.ay !== 0)) {
    ax = touch.ax;
    ay = touch.ay;
  }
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
    localPlayerId: state.role === 'player' ? state.playerId : null,
    predictedLocal: state.role === 'player' ? predictor.getPredictedLocal() : null,
    interpolatedPlayers: predictor.getInterpolatedPlayers(now),
    showGhost: state.showGhost && state.role === 'player',
    spectatorFocusId: state.role === 'spectator' ? state.spectatorFocusId : null,
    nowMs: now,
  });
  requestAnimationFrame(frame);
}

for (const btn of els.latencyBtns) {
  btn.addEventListener('click', () => {
    const val = Number(btn.dataset.latency) || 0;
    send({ type: MSG_TYPES.SET_LATENCY, latency_ms: val });
  });
}

els.spectatorFocusSelect.addEventListener('change', () => {
  state.spectatorFocusId = els.spectatorFocusSelect.value;
});

function leaveLocalRoom() {
  showFeedback('');
  send({ type: MSG_TYPES.LEAVE_ROOM });
  state.sessionToken = null;
  saveSession(null, null);
  state.roomCode = null;
  state.playerId = null;
  state.role = 'lobby';
  state.room = null;
  state.spectatorFocusId = '';
  els.reconnectBar.classList.add('hidden');
  updateTopBannerBodyClass();
  clearMatchStageState(null);
  els.roomPill.textContent = '未入房';
  renderRoster(null);
  renderRoomList(state.roomsCache);
}

els.ghostBtn.addEventListener('click', () => {
  state.showGhost = !state.showGhost;
  els.ghostBtn.textContent = state.showGhost ? '残影 开' : '残影 关';
  els.ghostBtn.classList.toggle('toggle-on', state.showGhost);
});
els.muteBtn.addEventListener('click', () => {
  const muted = sfx.toggleMute();
  els.muteBtn.textContent = muted ? '音效 关' : '音效 开';
  els.muteBtn.classList.toggle('toggle-on', !muted);
});
if (els.touchToggleBtn) {
  els.touchToggleBtn.addEventListener('click', () => {
    state.touchPref = isTouchEnabled() ? 'off' : 'on';
    updateTouchDockVisibility();
  });
}
if (els.lobbyToggleBtn) {
  els.lobbyToggleBtn.addEventListener('click', () => {
    state.landscapeLobbyOpen = !state.landscapeLobbyOpen;
    updateTouchDockVisibility();
    if (!state.landscapeLobbyOpen) window.scrollTo({ top: 0, behavior: 'auto' });
  });
}
els.abortReconnectBtn.addEventListener('click', leaveLocalRoom);
els.leaveRoomBtn.addEventListener('click', leaveLocalRoom);
els.leaveSpectateBtn.addEventListener('click', leaveLocalRoom);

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
  send({
    type: MSG_TYPES.CREATE_ROOM,
    name: els.pilotName.value.trim(),
    harbor_id: els.harborSelect.value,
    fill_bots: false,
    auto_start: false,
  });
});
els.startMatchBtn.addEventListener('click', () => send({ type: MSG_TYPES.START_MATCH }));
els.rematchBtn.addEventListener('click', () => send({ type: MSG_TYPES.REMATCH }));

els.joinCodeBtn.addEventListener('click', () => {
  showFeedback('');
  const code = els.joinCodeInput.value.trim().toUpperCase();
  if (code && state.roomCode === code && state.role === 'player') {
    showFeedback(`你已在房间 ${code} 中参战`);
    return;
  }
  send({ type: MSG_TYPES.JOIN_ROOM, room_code: code, name: els.pilotName.value.trim() });
});

els.spectateCodeBtn.addEventListener('click', () => {
  showFeedback('');
  const code = els.joinCodeInput.value.trim().toUpperCase();
  send({ type: MSG_TYPES.JOIN_SPECTATOR, room_code: code, name: els.pilotName.value.trim() });
});

// Read-only telemetry getter for deterministic browser E2E verification
Object.defineProperty(window, '__STARHARBOR_STATE__', {
  configurable: true,
  get() {
    const authMe =
      state.role === 'player' && state.snapshot?.players
        ? state.snapshot.players.find((p) => p.player_id === state.playerId) || null
        : null;
    return {
      connected: state.connected,
      roomCode: state.roomCode,
      playerId: state.playerId,
      role: state.role,
      harborId: state.harborId,
      status: state.room?.status || 'lobby',
      matchEpoch: state.matchEpoch,
      tick: state.snapshot?.tick ?? 0,
      scores: state.snapshot?.scores || state.room?.scores || { cyan: 0, solar: 0 },
      timeLeftS: state.snapshot?.time_left_s ?? state.room?.time_left_s ?? 120,
      rttMs: state.rttMs,
      latencyMs: state.latencyMs,
      showGhost: state.showGhost,
      bannerVisible: !els.matchBanner.classList.contains('hidden'),
      bannerTitle: els.bannerTitle.textContent,
      rematchVisible: !els.rematchBtn.classList.contains('hidden'),
      touchDockVisible: !els.touchDock.classList.contains('hidden'),
      touchEnabled: isTouchEnabled(),
      touchPref: state.touchPref,
      compactLandscape: isCompactLandscapeViewport(),
      narrowLandscape: computeResponsiveMode().narrowTopbar,
      xsLandscape: computeResponsiveMode().xsLandscape,
      landscapeLobbyOpen: state.landscapeLobbyOpen,
      feedbackText: els.roomFeedback.classList.contains('hidden') ? '' : els.roomFeedback.textContent,
      victoryPlayedCount: sfx.victoryPlayedCount,
      predictionErrorPx: predictor.lastErrorPx,
      predictedPos: predictor.getPredictedLocal(),
      authPos: authMe ? { x: authMe.x, y: authMe.y, vx: authMe.vx, vy: authMe.vy, pods: authMe.carried_pods } : null,
      playerCount: state.room?.members?.length ?? 0,
      botCount: (state.room?.members || []).filter((m) => m.is_bot).length,
      disconnectedCount: (state.room?.members || []).filter((m) => !m.connected).length,
      roomsInList: state.roomsCache.map((r) => ({ code: r.room_code, scores: r.scores, players: r.player_count })),
    };
  },
});

connect();
updateTouchDockVisibility();
requestAnimationFrame(frame);
