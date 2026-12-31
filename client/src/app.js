/**
 * StarHarbor Online (星港调度战) — v0.1 RFC 6455 Multi-Room Lobby Client
 */

import { MSG_TYPES, TEAM_LABELS } from '/shared/constants.mjs';

const els = {
  connPill: document.getElementById('connPill'),
  roomPill: document.getElementById('roomPill'),
  rttPill: document.getElementById('rttPill'),
  pilotName: document.getElementById('pilotName'),
  harborSelect: document.getElementById('harborSelect'),
  createRoomBtn: document.getElementById('createRoomBtn'),
  leaveRoomBtn: document.getElementById('leaveRoomBtn'),
  joinCodeInput: document.getElementById('joinCodeInput'),
  joinCodeBtn: document.getElementById('joinCodeBtn'),
  roomFeedback: document.getElementById('roomFeedback'),
  roomList: document.getElementById('roomList'),
  rosterBox: document.getElementById('rosterBox'),
  readyBtn: document.getElementById('readyBtn'),
};

const state = {
  ws: null,
  connected: false,
  roomCode: null,
  playerId: null,
  room: null,
  ready: false,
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

function send(obj) {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    state.ws.send(JSON.stringify(obj));
  }
}

function renderRoomList(rooms) {
  els.roomList.innerHTML = '';
  if (!rooms || rooms.length === 0) {
    const p = document.createElement('p');
    p.className = 'empty-hint';
    p.textContent = '暂无活跃房间，点击上方「创建调度房间」发起编组。';
    els.roomList.appendChild(p);
    return;
  }
  for (const r of rooms) {
    const card = document.createElement('div');
    card.className = 'room-card';
    const info = document.createElement('div');
    info.innerHTML = `<strong>${r.room_code}</strong><div class="room-meta">${r.harbor_id} · ${r.player_count}/${r.max_players}人</div>`;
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
    els.rosterBox.innerHTML = '<p class="empty-hint">创建或加入房间后，将在此实时显示 2v2 阵营席位与就绪状态。</p>';
    els.readyBtn.disabled = true;
    els.leaveRoomBtn.disabled = true;
    return;
  }
  els.readyBtn.disabled = false;
  els.leaveRoomBtn.disabled = false;
  for (const m of room.members) {
    const card = document.createElement('div');
    card.className = `member-card ${m.team}`;
    const meTag = m.player_id === state.playerId ? '（你）' : '';
    const hostTag = m.is_host ? ' · 房主' : '';
    card.innerHTML = `<strong>${m.name}${meTag}</strong><div class="room-meta">${TEAM_LABELS[m.team] || m.team} 槽位 ${m.team_slot + 1}${hostTag} · ${m.ready ? '已就绪' : '待命'}</div>`;
    if (m.player_id === state.playerId) state.ready = Boolean(m.ready);
    els.rosterBox.appendChild(card);
  }
}

function connect() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}/ws`);
  state.ws = ws;

  ws.addEventListener('open', () => {
    state.connected = true;
    els.connPill.textContent = '在线 · RFC 6455';
    els.connPill.className = 'pill ok';
    send({ type: MSG_TYPES.PING, client_time_ms: Date.now() });
  });

  ws.addEventListener('close', () => {
    state.connected = false;
    els.connPill.textContent = '连接断开';
    els.connPill.className = 'pill danger';
  });

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === MSG_TYPES.ROOM_LIST) renderRoomList(msg.rooms);
    else if (msg.type === MSG_TYPES.ROOM_JOINED) {
      state.roomCode = msg.room_code;
      state.playerId = msg.player_id;
      state.room = msg.room;
      els.roomPill.textContent = `房间 ${msg.room_code}`;
      renderRoster(msg.room);
      send({ type: MSG_TYPES.LIST_ROOMS });
    } else if (msg.type === MSG_TYPES.ROOM_STATE) {
      state.room = msg;
      renderRoster(msg);
    } else if (msg.type === MSG_TYPES.PONG) {
      const rtt = Math.max(0, Date.now() - Number(msg.client_time_ms || Date.now()));
      els.rttPill.textContent = `RTT ${rtt} ms`;
    } else if (msg.type === MSG_TYPES.ERROR) {
      showFeedback(`[${msg.code}] ${msg.message}`);
    }
  });
}

els.createRoomBtn.addEventListener('click', () => {
  showFeedback('');
  send({
    type: MSG_TYPES.CREATE_ROOM,
    name: els.pilotName.value.trim(),
    harbor_id: els.harborSelect.value,
  });
});

els.joinCodeBtn.addEventListener('click', () => {
  showFeedback('');
  send({
    type: MSG_TYPES.JOIN_ROOM,
    room_code: els.joinCodeInput.value.trim().toUpperCase(),
    name: els.pilotName.value.trim(),
  });
});

els.leaveRoomBtn.addEventListener('click', () => {
  showFeedback('');
  send({ type: MSG_TYPES.LEAVE_ROOM });
  state.roomCode = null;
  state.playerId = null;
  state.room = null;
  els.roomPill.textContent = '未入房';
  renderRoster(null);
});

els.readyBtn.addEventListener('click', () => {
  send({ type: MSG_TYPES.SET_READY, ready: !state.ready });
});

connect();
