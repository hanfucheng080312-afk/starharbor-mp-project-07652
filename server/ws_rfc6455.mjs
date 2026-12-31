/**
 * StarHarbor Online (星港调度战) — Zero-Dependency Native Node 20+ RFC 6455 WebSocket Server & Client
 * Implements handshake (Sec-WebSocket-Accept), framing (125 / 16-bit / 64-bit lengths),
 * client-to-server masking validation, fragmented text frames, ping/pong heartbeat & clean teardown.
 */

import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import http from 'node:http';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const OPCODE_CONT = 0x0;
const OPCODE_TEXT = 0x1;
const OPCODE_CLOSE = 0x8;
const OPCODE_PING = 0x9;
const OPCODE_PONG = 0xa;
const MAX_PAYLOAD_BYTES = 1024 * 1024;

export function computeAcceptKey(secKey) {
  return crypto
    .createHash('sha1')
    .update(`${String(secKey || '').trim()}${WS_GUID}`)
    .digest('base64');
}

export function encodeWsFrame(payloadBuf, opcode = OPCODE_TEXT, masked = false) {
  const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(String(payloadBuf), 'utf8');
  const len = payload.length;
  let headerLen = 2;
  if (len >= 126 && len < 65536) headerLen += 2;
  else if (len >= 65536) headerLen += 8;
  if (masked) headerLen += 4;

  const frame = Buffer.allocUnsafe(headerLen + len);
  frame[0] = 0x80 | (opcode & 0x0f);
  const maskBit = masked ? 0x80 : 0x00;

  let offset = 2;
  if (len < 126) {
    frame[1] = maskBit | len;
  } else if (len < 65536) {
    frame[1] = maskBit | 126;
    frame.writeUInt16BE(len, 2);
    offset = 4;
  } else {
    frame[1] = maskBit | 127;
    frame.writeBigUInt64BE(BigInt(len), 2);
    offset = 10;
  }

  if (masked) {
    const maskKey = crypto.randomBytes(4);
    maskKey.copy(frame, offset);
    offset += 4;
    for (let i = 0; i < len; i += 1) {
      frame[offset + i] = payload[i] ^ maskKey[i & 3];
    }
  } else {
    payload.copy(frame, offset);
  }
  return frame;
}

export class Rfc6455Connection extends EventEmitter {
  constructor(socket, { isServer = true, id = '' } = {}) {
    super();
    this.socket = socket;
    this.isServer = isServer;
    this.id = id || crypto.randomBytes(6).toString('hex');
    this.closed = false;
    this.alive = true;
    this._buffer = Buffer.alloc(0);
    this._fragChunks = [];
    this._fragOpcode = null;
    this._pendingMessages = [];
    this._hasEverListened = false;

    if (!isServer) {
      this.on('newListener', (eventName) => {
        if (eventName === 'message' && !this._hasEverListened) {
          this._hasEverListened = true;
          const queued = this._pendingMessages;
          this._pendingMessages = [];
          if (queued.length > 0) {
            queueMicrotask(() => {
              for (const text of queued) this.emit('message', text);
            });
          }
        }
      });
    }

    socket.setNoDelay(true);
    socket.on('data', (chunk) => this._onData(chunk));
    socket.on('close', () => this._handleClose(1006, 'socket_closed'));
    socket.on('end', () => this._handleClose(1000, 'socket_ended'));
    socket.on('error', (err) => {
      this.emit('error', err);
      this._handleClose(1006, err.message);
    });
  }

  sendText(text) {
    if (this.closed || this.socket.destroyed || !this.socket.writable) return false;
    const frame = encodeWsFrame(Buffer.from(String(text), 'utf8'), OPCODE_TEXT, !this.isServer);
    try {
      this.socket.write(frame);
      return true;
    } catch {
      return false;
    }
  }

  sendJson(obj) {
    return this.sendText(JSON.stringify(obj));
  }

  ping(payload = 'hb') {
    if (this.closed || this.socket.destroyed || !this.socket.writable) return false;
    try {
      this.socket.write(encodeWsFrame(Buffer.from(payload), OPCODE_PING, !this.isServer));
      return true;
    } catch {
      return false;
    }
  }

  pong(payload = Buffer.alloc(0)) {
    if (this.closed || this.socket.destroyed || !this.socket.writable) return false;
    try {
      this.socket.write(encodeWsFrame(payload, OPCODE_PONG, !this.isServer));
      return true;
    } catch {
      return false;
    }
  }

  close(code = 1000, reason = 'normal') {
    if (this.closed) return;
    if (!this.socket.destroyed && this.socket.writable) {
      const reasonBuf = Buffer.from(String(reason || ''), 'utf8').subarray(0, 120);
      const body = Buffer.allocUnsafe(2 + reasonBuf.length);
      body.writeUInt16BE(code, 0);
      reasonBuf.copy(body, 2);
      try {
        this.socket.end(encodeWsFrame(body, OPCODE_CLOSE, !this.isServer));
      } catch {
        this.socket.destroy();
      }
    }
    this._handleClose(code, reason);
  }

  terminate() {
    if (!this.socket.destroyed) this.socket.destroy();
    this._handleClose(1006, 'terminated');
  }

  _handleClose(code, reason) {
    if (this.closed) return;
    this.closed = true;
    if (!this.socket.destroyed) {
      this.socket.destroy();
    }
    this.emit('close', { code, reason });
  }

  _onData(chunk) {
    if (this.closed) return;
    this._buffer = this._buffer.length ? Buffer.concat([this._buffer, chunk]) : chunk;

    while (this._buffer.length >= 2) {
      const b0 = this._buffer[0];
      const b1 = this._buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (this.isServer && !masked) {
        this.close(1002, 'client_frame_unmasked');
        return;
      }
      if (payloadLen === 126) {
        if (this._buffer.length < 4) return;
        payloadLen = this._buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this._buffer.length < 10) return;
        const bigLen = this._buffer.readBigUInt64BE(2);
        if (bigLen > BigInt(MAX_PAYLOAD_BYTES)) {
          this.close(1009, 'payload_too_large');
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      if (payloadLen > MAX_PAYLOAD_BYTES) {
        this.close(1009, 'payload_too_large');
        return;
      }

      const maskLen = masked ? 4 : 0;
      const totalLen = offset + maskLen + payloadLen;
      if (this._buffer.length < totalLen) return;

      let maskKey = null;
      if (masked) {
        maskKey = this._buffer.subarray(offset, offset + 4);
        offset += 4;
      }

      const rawPayload = Buffer.from(this._buffer.subarray(offset, offset + payloadLen));
      this._buffer = this._buffer.subarray(totalLen);

      if (maskKey) {
        for (let i = 0; i < rawPayload.length; i += 1) {
          rawPayload[i] ^= maskKey[i & 3];
        }
      }

      this.alive = true;
      if (opcode === OPCODE_PING) {
        this.pong(rawPayload);
        continue;
      }
      if (opcode === OPCODE_PONG) {
        this.emit('pong', rawPayload);
        continue;
      }
      if (opcode === OPCODE_CLOSE) {
        const code = rawPayload.length >= 2 ? rawPayload.readUInt16BE(0) : 1000;
        const reason = rawPayload.length > 2 ? rawPayload.subarray(2).toString('utf8') : 'peer_close';
        this.close(code, reason);
        return;
      }

      if (opcode === OPCODE_TEXT) {
        if (fin) {
          this._deliverMessage(rawPayload.toString('utf8'));
        } else {
          this._fragOpcode = OPCODE_TEXT;
          this._fragChunks = [rawPayload];
        }
      } else if (opcode === OPCODE_CONT && this._fragOpcode === OPCODE_TEXT) {
        this._fragChunks.push(rawPayload);
        if (fin) {
          const full = Buffer.concat(this._fragChunks).toString('utf8');
          this._fragChunks = [];
          this._fragOpcode = null;
          this._deliverMessage(full);
        }
      }
    }
  }

  _deliverMessage(text) {
    if (!this.isServer && !this._hasEverListened) {
      this._pendingMessages.push(text);
      return;
    }
    this.emit('message', text);
  }
}

export class Rfc6455Server extends EventEmitter {
  constructor({ heartbeatMs = 20000 } = {}) {
    super();
    this.clients = new Set();
    this._heartbeatMs = heartbeatMs;
    this._heartbeatTimer = null;
    if (heartbeatMs > 0) {
      this._heartbeatTimer = setInterval(() => {
        for (const conn of this.clients) {
          if (!conn.alive) {
            conn.terminate();
            continue;
          }
          conn.alive = false;
          conn.ping('sh_hb');
        }
      }, heartbeatMs);
      this._heartbeatTimer.unref();
    }
  }

  handleUpgrade(req, socket, head) {
    const upgradeHeader = String(req.headers.upgrade || '').toLowerCase();
    const secKey = req.headers['sec-websocket-key'];
    const version = String(req.headers['sec-websocket-version'] || '');
    if (upgradeHeader !== 'websocket' || !secKey || version !== '13') {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return null;
    }

    const acceptKey = computeAcceptKey(secKey);
    const responseHeaders = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${acceptKey}`,
      '\r\n',
    ].join('\r\n');
    socket.write(responseHeaders);

    const conn = new Rfc6455Connection(socket, { isServer: true });
    this.clients.add(conn);
    conn.on('close', () => this.clients.delete(conn));
    if (head && head.length > 0) conn._onData(head);
    this.emit('connection', conn, req);
    return conn;
  }

  closeAll() {
    if (this._heartbeatTimer) {
      clearInterval(this._heartbeatTimer);
      this._heartbeatTimer = null;
    }
    for (const conn of [...this.clients]) {
      conn.close(1001, 'server_shutdown');
      if (!conn.socket.destroyed) conn.socket.destroy();
    }
    this.clients.clear();
  }
}

export function connectRfc6455Client(wsUrl, { timeoutMs = 4500 } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(wsUrl);
    const secKey = crypto.randomBytes(16).toString('base64');
    const expectedAccept = computeAcceptKey(secKey);
    let settled = false;

    const req = http.request({
      hostname: url.hostname,
      port: Number(url.port) || 80,
      path: `${url.pathname}${url.search}`,
      method: 'GET',
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Key': secKey,
        'Sec-WebSocket-Version': '13',
      },
    });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      req.destroy();
      reject(new Error(`WebSocket handshake timeout (${timeoutMs}ms)`));
    }, timeoutMs);
    timer.unref();

    req.on('upgrade', (res, socket, head) => {
      if (settled) return;
      clearTimeout(timer);
      const accept = String(res.headers['sec-websocket-accept'] || '').trim();
      if (accept !== expectedAccept) {
        settled = true;
        socket.destroy();
        reject(new Error('Invalid Sec-WebSocket-Accept header'));
        return;
      }
      settled = true;
      const conn = new Rfc6455Connection(socket, { isServer: false });
      if (head && head.length > 0) conn._onData(head);
      resolve(conn);
    });

    req.on('response', (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`Unexpected HTTP status ${res.statusCode} during WS upgrade`));
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });

    req.end();
  });
}
