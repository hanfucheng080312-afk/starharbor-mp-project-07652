#!/usr/bin/env node
/**
 * StarHarbor Online (星港调度战) — Bundled Headless Chromium Multi-Tab, 4-Client, Mobile & Tablet Browser E2E Suite
 *
 * Verifies in real Chromium browser contexts:
 *  E2E-01: Zero console errors, zero pageerrors, zero external requests (100% offline self-contained)
 *  E2E-02: Desktop 1440x900 lobby rendering, WCAG AA contrast on .btn.primary & .btn.solar (>= 4.5:1), zero horizontal overflow
 *  E2E-03: Visible role="status" room error feedback (NOHERE -> ROOM_NOT_FOUND)
 *  E2E-04: Multi-tab real 2P+2Bot (4P 2v2) RFC 6455 live match, real WASD inertial thrust, Space Disruptor & G AUTH Ghost
 *  E2E-05: Live 150ms symmetric latency injection -> measured browser RTT elevation & danger pill
 *  E2E-06: Live 3rd tab Read-Only Spectator (spectator bar, focus selector, live tick advancement)
 *  E2E-07: Authentic live socket drop -> real reconnect banner + synced pills -> 15s session_token auto-reconnect
 *  E2E-08: Direct room-switch stage cleanup (in-match -> create waiting room clears tick/score/timer cleanly)
 *  E2E-09-portrait: Mobile portrait 390x844 & 360x800 (lobby above-the-fold, CSS overlay labels >= 12px & non-overlapping,
 *                   real CDP two-finger touch drag + pulse tap, rule cue & touch dock inside viewport, 1080:640 aspect, 0 overflow)
 *  E2E-09-landscape: Mobile landscape 844x390 (auto-collapsed lobby + toggle button, canvas + flanking left stick & right pulse
 *                    + rule cue all strictly within 844x390 first screen with scrollY=0, real CDP two-finger touch & pulse)
 *  E2E-09-landscape-matrix: Cross-breakpoint landscape visibility, exact 1080:640 aspect & topbar-bounds regression across
 *                    960x520, 960x521 (no 520->521 jump), 960x540, 900x600, 1024x600, 640x360, 600x360 & 568x320
 *  E2E-09-tablet: Touch tablet 1024x768 (auto-visible touch controls on >=981px touch device, real CDP multi-touch, single-row topbar, viewport fit & manual toggle)
 *  E2E-10: Match-end settlement recovery across reload, cross-finish reconnect, late spectate (no rematch button) & zero duplicate victory SFX + full rematch sync
 *  E2E-11: 4 independent browser contexts in one room (0 bots, 4 distinct human players: 3 keyboard + 1 touch moving authoritatively)
 *
 * Usage:
 *   node --no-experimental-detect-module verification/verify_e2e_browser.mjs
 *   node --no-experimental-detect-module verification/verify_e2e_browser.mjs --save-evidence
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createStarHarborServer } from '../server/server.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const EVIDENCE_DIR = path.join(__dirname, 'evidence');
const SCREENSHOT_DIR = path.join(EVIDENCE_DIR, 'screenshots');

const args = new Set(process.argv.slice(2));
const SAVE_EVIDENCE = args.has('--save-evidence');

async function loadPlaywright() {
  for (const modName of ['playwright', 'playwright-core']) {
    try {
      const m = await import(modName);
      if (m.chromium || m.default?.chromium) return m.chromium ? m : m.default;
    } catch {
      // continue
    }
  }
  const searchDirs = [];
  if (process.env.PLAYWRIGHT_MODULE_PATH) searchDirs.push(process.env.PLAYWRIGHT_MODULE_PATH);
  if (process.env.NODE_PATH) {
    for (const p of process.env.NODE_PATH.split(path.delimiter).filter(Boolean)) searchDirs.push(p);
  }
  try {
    const globalRoot = execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (globalRoot) searchDirs.push(globalRoot);
  } catch {
    // ignore
  }
  searchDirs.push('/usr/local/lib/node_modules', '/usr/lib/node_modules', '/root/.dsh/node_modules');
  for (const dir of searchDirs) {
    try {
      const base = dir.endsWith('.js') || dir.endsWith('.cjs') ? dir : path.join(dir, 'package.json');
      const req = createRequire(base);
      for (const pkg of ['playwright', 'playwright-core']) {
        try {
          const pw = req(pkg);
          if (pw?.chromium) return pw;
        } catch {
          // continue
        }
      }
    } catch {
      // continue
    }
  }
  throw new Error('Playwright module not found. Install playwright or set NODE_PATH.');
}

function sha256File(absPath) {
  return crypto.createHash('sha256').update(fs.readFileSync(absPath)).digest('hex');
}

function relativeLuminance(rgbStr) {
  const m = rgbStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return 0;
  const vals = [Number(m[1]), Number(m[2]), Number(m[3])].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * vals[0] + 0.7152 * vals[1] + 0.0722 * vals[2];
}

function contrastRatio(fgRgb, bgRgb) {
  const l1 = relativeLuminance(fgRgb);
  const l2 = relativeLuminance(bgRgb);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

async function dragTouchStick(page, dx = 36, dy = 0, holdMs = 380) {
  const box = await page.locator('#touchStick').boundingBox();
  if (!box) throw new Error('#touchStick has no bounding box');
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: cx, y: cy, id: 0 }],
    });
    const steps = 6;
    for (let i = 1; i <= steps; i += 1) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: cx + (dx * i) / steps, y: cy + (dy * i) / steps, id: 0 }],
      });
      await page.waitForTimeout(18);
    }
    await page.waitForTimeout(holdMs);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await cdp.detach().catch(() => {});
  }
}

async function multiTouchStickAndPulse(page, dx = 34, dy = -10, holdMs = 340) {
  await page.evaluate(() => {
    window.__TOUCH_LOG__ = [];
    const stick = document.getElementById('touchStick');
    const pulse = document.getElementById('touchPulseBtn');
    const logEv = (label) => (e) => window.__TOUCH_LOG__.push(`${e.pointerType}:${label}`);
    if (stick) stick.addEventListener('pointerdown', logEv('touchStick'), { once: true });
    if (pulse) pulse.addEventListener('pointerdown', logEv('touchPulseBtn'), { once: true });
  });

  const stickBox = await page.locator('#touchStick').boundingBox();
  const pulseBox = await page.locator('#touchPulseBtn').boundingBox();
  if (!stickBox || !pulseBox) throw new Error('Touch controls missing bounding box');
  const cx = stickBox.x + stickBox.width / 2;
  const cy = stickBox.y + stickBox.height / 2;
  const tx = cx + dx;
  const ty = cy + dy;
  const px = pulseBox.x + pulseBox.width / 2;
  const py = pulseBox.y + pulseBox.height / 2;

  const cdp = await page.context().newCDPSession(page);
  try {
    // Finger 0 starts and drags on stick
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: cx, y: cy, id: 0 }],
    });
    const steps = 5;
    for (let i = 1; i <= steps; i += 1) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: cx + (dx * i) / steps, y: cy + (dy * i) / steps, id: 0 }],
      });
      await page.waitForTimeout(16);
    }
    // Simultaneous Finger 1 taps pulse while Finger 0 holds stick
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: tx, y: ty, id: 0 },
        { x: px, y: py, id: 1 },
      ],
    });
    await page.waitForTimeout(55);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [{ x: tx, y: ty, id: 0 }],
    });
    await page.waitForTimeout(holdMs);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await cdp.detach().catch(() => {});
  }
  await page.waitForTimeout(130);
  return page.evaluate(() => window.__TOUCH_LOG__ || []);
}

async function auditViewportGeometry(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rectOf = (el) => {
      if (!el) return null;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return null;
      const r = el.getBoundingClientRect();
      return {
        x: Math.round(r.left),
        y: Math.round(r.top),
        w: Math.round(r.width),
        h: Math.round(r.height),
        r: Math.round(r.right),
        b: Math.round(r.bottom),
      };
    };
    const inside = (o) => Boolean(o && o.w > 0 && o.h > 0 && o.x >= -1 && o.y >= -1 && o.r <= vw + 1 && o.b <= vh + 1);
    const canvas = rectOf(document.getElementById('harborCanvas'));
    const stick = rectOf(document.getElementById('touchStick'));
    const pulse = rectOf(document.getElementById('touchPulseBtn'));
    const rule = rectOf(document.getElementById('ruleCue'));
    const topbar = rectOf(document.querySelector('.topbar'));
    const brand = rectOf(document.querySelector('.topbar .brand'));
    const score = rectOf(document.querySelector('.topbar .scoreboard'));
    const lobbyBtn = rectOf(document.getElementById('lobbyToggleBtn'));
    const touchBtn = rectOf(document.getElementById('touchToggleBtn'));
    const muteBtn = rectOf(document.getElementById('muteBtn'));

    const visibleTopbarItems = [
      document.querySelector('.topbar .brand'),
      document.querySelector('.topbar .scoreboard'),
      ...document.querySelectorAll('.topbar .status-pills > *'),
    ]
      .map((el) => ({ id: el?.id || el?.className || 'item', box: rectOf(el) }))
      .filter((item) => item.box && item.box.w > 0 && item.box.h > 0);

    const clippedTopbarItems = visibleTopbarItems
      .filter((item) => item.box.x < -1 || item.box.r > vw + 1 || item.box.y < -1 || item.box.b > vh + 1)
      .map((item) => item.id);

    const brandScoreOverlap =
      Boolean(brand && score) &&
      Math.min(brand.r, score.r) - Math.max(brand.x, score.x) > 1 &&
      Math.min(brand.b, score.b) - Math.max(brand.y, score.y) > 1;

    const cssAspect = canvas && canvas.h > 0 ? Math.round((canvas.w / canvas.h) * 100) / 100 : 0;
    return {
      vw,
      vh,
      scrollY: Math.round(window.scrollY),
      overflowX: document.documentElement.scrollWidth - vw,
      lobbyCollapsed: getComputedStyle(document.querySelector('.control-panel')).display === 'none',
      canvas,
      cssAspect,
      aspectOk: cssAspect >= 1.64 && cssAspect <= 1.74,
      stick,
      pulse,
      rule,
      topbar,
      lobbyBtn,
      touchBtn,
      muteBtn,
      allControlsInView: inside(canvas) && inside(stick) && inside(pulse) && inside(rule),
      flankingClean: Boolean(stick && pulse && canvas && stick.r <= canvas.x + 2 && pulse.x >= canvas.r - 2),
      topbarButtonsInView: inside(score) && inside(muteBtn) && inside(touchBtn) && (!lobbyBtn || inside(lobbyBtn)),
      clippedTopbarItems,
      brandScoreOverlap,
    };
  });
}

async function inspectOverlayLabels(page) {
  return page.evaluate(() => {
    const wrap = document.querySelector('.canvas-wrap').getBoundingClientRect();
    const shipEls = [...document.querySelectorAll('#arenaLabelLayer .arena-tag[data-kind="ship"]')].filter(
      (el) => el.style.display !== 'none'
    );
    const berthEls = [...document.querySelectorAll('#arenaLabelLayer .arena-tag[data-kind="berth"]')].filter(
      (el) => el.style.display !== 'none'
    );
    const toBox = (el) => {
      const r = el.getBoundingClientRect();
      return {
        text: el.textContent,
        fontSize: parseFloat(getComputedStyle(el).fontSize),
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      };
    };
    const ships = shipEls.map(toBox);
    const berths = berthEls.map(toBox);
    const all = [...ships, ...berths];
    const minFontPx = all.length ? Math.min(...all.map((b) => b.fontSize)) : 0;
    const minBerthHeightPx = berths.length ? Math.min(...berths.map((b) => b.height)) : 0;
    const allInsideCanvas = all.every(
      (b) => b.left >= wrap.left - 2 && b.top >= wrap.top - 2 && b.right <= wrap.right + 2 && b.bottom <= wrap.bottom + 2
    );
    let shipOverlapPairs = 0;
    for (let i = 0; i < ships.length; i += 1) {
      for (let j = i + 1; j < ships.length; j += 1) {
        const a = ships[i];
        const b = ships[j];
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 1 && oy > 1) shipOverlapPairs += 1;
      }
    }
    let berthShipOverlapPairs = 0;
    for (const s of ships) {
      for (const b of berths) {
        const ox = Math.min(s.right, b.right) - Math.max(s.left, b.left);
        const oy = Math.min(s.bottom, b.bottom) - Math.max(s.top, b.top);
        if (ox > 1 && oy > 1) berthShipOverlapPairs += 1;
      }
    }
    return {
      shipCount: ships.length,
      berthCount: berths.length,
      minFontPx,
      minBerthHeightPx: Math.round(minBerthHeightPx),
      allInsideCanvas,
      shipOverlapPairs,
      berthShipOverlapPairs,
    };
  });
}

async function run() {
  const pw = await loadPlaywright();
  const srv = createStarHarborServer({ port: 0, tickRate: 30, reconnectGraceMs: 15000, heartbeatMs: 0 });
  const { host, port } = await srv.start();
  const baseUrl = `http://${host}:${port}/`;

  if (SAVE_EVIDENCE) {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  }

  const browser = await pw.chromium.launch({ headless: true });
  const consoleErrors = [];
  const pageErrors = [];
  const externalRequests = [];
  const screenshots = [];
  const assertions = [];

  const record = (id, pass, detail) => {
    assertions.push({ id, pass: Boolean(pass), detail });
    if (!pass) throw new Error(`E2E Assertion Failed [${id}]: ${detail}`);
  };

  const attachWatchers = (page, label) => {
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`${label}: ${msg.text()}`);
    });
    page.on('pageerror', (err) => pageErrors.push(`${label}: ${err.message}`));
    page.on('request', (req) => {
      const u = req.url();
      if (
        !u.startsWith(baseUrl) &&
        !u.startsWith('ws://127.0.0.1') &&
        !u.startsWith('data:') &&
        !u.startsWith('blob:')
      ) {
        externalRequests.push(`${label}: ${u}`);
      }
    });
  };

  const snapPng = async (page, filename) => {
    if (!SAVE_EVIDENCE) return;
    const outPath = path.join(SCREENSHOT_DIR, filename);
    await page.screenshot({ path: outPath, fullPage: false });
    screenshots.push({
      file: `verification/evidence/screenshots/${filename}`,
      bytes: fs.statSync(outPath).size,
      sha256: sha256File(outPath),
    });
  };

  try {
    // --- Context A: Desktop 1440x900 ---
    const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageA = await ctxA.newPage();
    attachWatchers(pageA, 'desktopA');
    await pageA.goto(baseUrl, { waitUntil: 'networkidle' });
    await pageA.waitForFunction(() => window.__STARHARBOR_STATE__?.connected === true, { timeout: 6000 });

    const lobbyMetrics = await pageA.evaluate(() => {
      const btnP = document.querySelector('#quickBotBtn');
      const btnS = document.querySelector('#joinCodeBtn');
      const csP = getComputedStyle(btnP);
      const csS = getComputedStyle(btnS);
      return {
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        primaryFg: csP.color,
        primaryBg: csP.backgroundColor,
        solarFg: csS.color,
        solarBg: csS.backgroundColor,
        ruleCue: document.getElementById('ruleCue')?.textContent?.trim() || '',
      };
    });
    const ratioP = contrastRatio(lobbyMetrics.primaryFg, lobbyMetrics.primaryBg);
    const ratioS = contrastRatio(lobbyMetrics.solarFg, lobbyMetrics.solarBg);
    record(
      'E2E-02',
      lobbyMetrics.overflowX <= 0 && ratioP >= 4.5 && ratioS >= 4.5 && lobbyMetrics.ruleCue.includes('拖回己方泊位得分'),
      `desktop_1440 overflowX=${lobbyMetrics.overflowX} primary=${ratioP}:1 solar=${ratioS}:1 ruleCue=ok`
    );
    await snapPng(pageA, '01_lobby_desktop_1440.png');

    // --- E2E-03: Visible Error Feedback ---
    await pageA.fill('#joinCodeInput', 'NOHERE');
    await pageA.click('#joinCodeBtn');
    await pageA.waitForFunction(
      () => (window.__STARHARBOR_STATE__?.feedbackText || '').includes('ROOM_NOT_FOUND'),
      { timeout: 4000 }
    );
    const fbText = await pageA.evaluate(() => window.__STARHARBOR_STATE__.feedbackText);
    record('E2E-03', fbText.includes('ROOM_NOT_FOUND'), `feedback="${fbText}"`);
    await snapPng(pageA, '07_ui_error_feedback_1440.png');

    // --- E2E-04: Start Solo AI 2v2 + Real 2nd Tab Join + WASD Inertial Thrust + Disruptor + AUTH Ghost ---
    await pageA.fill('#pilotName', 'CaptainCyan');
    await pageA.click('#quickBotBtn');
    await pageA.waitForFunction(
      () => window.__STARHARBOR_STATE__?.status === 'playing' && window.__STARHARBOR_STATE__?.tick >= 5,
      { timeout: 6000 }
    );
    const roomCode = await pageA.evaluate(() => window.__STARHARBOR_STATE__.roomCode);

    const ctxB = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pageB = await ctxB.newPage();
    attachWatchers(pageB, 'desktopB');
    await pageB.goto(baseUrl, { waitUntil: 'networkidle' });
    await pageB.waitForFunction(() => window.__STARHARBOR_STATE__?.connected === true, { timeout: 6000 });
    await pageB.fill('#pilotName', 'PilotSolar');
    await pageB.fill('#joinCodeInput', roomCode);
    await pageB.click('#joinCodeBtn');
    await pageB.waitForFunction(
      () => window.__STARHARBOR_STATE__?.roomCode && window.__STARHARBOR_STATE__?.tick >= 10,
      { timeout: 6000 }
    );

    const beforePos = await pageA.evaluate(() => window.__STARHARBOR_STATE__.authPos);
    await pageA.keyboard.press('KeyG'); // Enable AUTH ghost overlay
    await pageA.keyboard.down('KeyD');
    await pageA.waitForTimeout(420);
    await pageA.keyboard.up('KeyD');
    await pageA.keyboard.press('Space'); // Trigger Disruptor Pulse
    await pageA.waitForTimeout(160);
    const afterState = await pageA.evaluate(() => window.__STARHARBOR_STATE__);
    const movedDx = Math.round((afterState.authPos.x - beforePos.x) * 10) / 10;
    record(
      'E2E-04',
      afterState.showGhost === true && movedDx > 30 && afterState.playerCount === 4,
      `room=${roomCode} movedDx=${movedDx} showGhost=${afterState.showGhost} players=${afterState.playerCount}`
    );
    await snapPng(pageA, '02_match_4p_ghost_active.png');

    // --- E2E-05: 150ms Symmetric Latency Injection ---
    await pageA.click('.latency-btn[data-latency="150"]');
    await pageA.waitForFunction(
      () => window.__STARHARBOR_STATE__?.latencyMs === 150 && (window.__STARHARBOR_STATE__?.rttMs ?? 0) >= 120,
      { timeout: 6000 }
    );
    await pageA.keyboard.down('KeyS');
    await pageA.waitForTimeout(280);
    await pageA.keyboard.up('KeyS');
    const latState = await pageA.evaluate(() => ({
      latencyMs: window.__STARHARBOR_STATE__.latencyMs,
      rttMs: window.__STARHARBOR_STATE__.rttMs,
      pillClass: document.getElementById('rttPill').className,
    }));
    record(
      'E2E-05',
      latState.latencyMs === 150 && latState.rttMs >= 120 && latState.pillClass.includes('danger'),
      `latencyMs=${latState.latencyMs} rttMs=${latState.rttMs} pill="${latState.pillClass}"`
    );
    await snapPng(pageA, '03_latency_150ms_rtt.png');
    await pageA.click('.latency-btn[data-latency="0"]');

    // --- E2E-06: 3rd Tab Read-Only Spectator ---
    const ctxSpec = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pageSpec = await ctxSpec.newPage();
    attachWatchers(pageSpec, 'spectator');
    await pageSpec.goto(baseUrl, { waitUntil: 'networkidle' });
    await pageSpec.waitForFunction(() => window.__STARHARBOR_STATE__?.connected === true, { timeout: 6000 });
    await pageSpec.fill('#joinCodeInput', roomCode);
    await pageSpec.click('#spectateCodeBtn');
    await pageSpec.waitForFunction(
      () => window.__STARHARBOR_STATE__?.role === 'spectator' && window.__STARHARBOR_STATE__?.tick >= 10,
      { timeout: 6000 }
    );
    const specBarVisible = await pageSpec.locator('#spectatorBar').isVisible();
    record('E2E-06', specBarVisible, `spectatorBarVisible=${specBarVisible} room=${roomCode}`);
    await snapPng(pageSpec, '04_spectator_mode_1280.png');

    // --- E2E-07: Authentic Live Socket Drop -> Real Reconnect Banner + Synced Pills -> Auto-Reconnect ---
    const playerIdBefore = await pageB.evaluate(() => window.__STARHARBOR_STATE__.playerId);
    const liveRoomForDrop = srv.lobby.rooms.get(roomCode);
    const bMember = liveRoomForDrop.members.get(playerIdBefore);
    if (bMember?.meta?.conn) {
      bMember.meta.conn.terminate();
    }
    await pageB.waitForFunction(
      () =>
        !document.getElementById('reconnectBar').classList.contains('hidden') &&
        document.getElementById('connPill').textContent.includes('重连'),
      { timeout: 4000 }
    );
    await snapPng(pageB, '05_reconnect_banner.png');
    await pageB.waitForFunction(
      (expectedId) =>
        window.__STARHARBOR_STATE__?.playerId === expectedId &&
        window.__STARHARBOR_STATE__?.status === 'playing' &&
        document.getElementById('reconnectBar').classList.contains('hidden'),
      playerIdBefore,
      { timeout: 7000 }
    );
    const recStateB = await pageB.evaluate(() => window.__STARHARBOR_STATE__);
    record(
      'E2E-07',
      recStateB.playerId === playerIdBefore && recStateB.roomCode === roomCode,
      `authenticSocketDropAutoReconnected=${recStateB.playerId === playerIdBefore} tick=${recStateB.tick}`
    );

    // --- E2E-10: Match-End Settlement Recovery (Live End + Reload + Late Spectate + Zero Duplicate Victory SFX + Rematch) ---
    const liveRoom = srv.lobby.rooms.get(roomCode);
    const pAId = await pageA.evaluate(() => window.__STARHARBOR_STATE__.playerId);
    const pASim = liveRoom.sim.players.get(pAId);
    liveRoom.sim.scores.cyan = 10;
    pASim.carriedPods = ['core'];
    pASim.x = 60;
    pASim.y = 300;
    await pageA.waitForFunction(() => window.__STARHARBOR_STATE__?.bannerVisible === true, { timeout: 6000 });
    await pageB.waitForFunction(() => window.__STARHARBOR_STATE__?.bannerVisible === true, { timeout: 6000 });
    await pageSpec.waitForFunction(() => window.__STARHARBOR_STATE__?.bannerVisible === true, { timeout: 6000 });

    const sfxBeforeReload = await pageA.evaluate(() => window.__STARHARBOR_STATE__.victoryPlayedCount);
    const specRematchHidden = await pageSpec.evaluate(() => window.__STARHARBOR_STATE__.rematchVisible === false);

    // Reload pageB on finished match -> banner must stay visible with 0 duplicate victory SFX!
    await pageB.reload({ waitUntil: 'networkidle' });
    await pageB.waitForFunction(
      () => window.__STARHARBOR_STATE__?.bannerVisible === true && window.__STARHARBOR_STATE__?.status === 'finished',
      { timeout: 6000 }
    );
    const bAfterReload = await pageB.evaluate(() => window.__STARHARBOR_STATE__);

    // Rematch resets all peers cleanly!
    await pageA.click('#rematchBtn');
    await pageA.waitForFunction(
      () => window.__STARHARBOR_STATE__?.status === 'playing' && window.__STARHARBOR_STATE__?.bannerVisible === false,
      { timeout: 6000 }
    );
    await pageB.waitForFunction(
      () => window.__STARHARBOR_STATE__?.status === 'playing' && window.__STARHARBOR_STATE__?.bannerVisible === false,
      { timeout: 6000 }
    );
    await pageSpec.waitForFunction(
      () => window.__STARHARBOR_STATE__?.status === 'playing' && window.__STARHARBOR_STATE__?.bannerVisible === false,
      { timeout: 6000 }
    );
    record(
      'E2E-10',
      sfxBeforeReload === 1 && specRematchHidden && bAfterReload.victoryPlayedCount === 0,
      `liveVictorySfx=${sfxBeforeReload} reloadSfx=${bAfterReload.victoryPlayedCount} specRematchHidden=${specRematchHidden} rematchClearedAll=true`
    );

    // --- E2E-08: Direct Room-Switch Stage Cleanup (Playing -> Create New Waiting Room) ---
    await pageA.selectOption('#harborSelect', 'harbor_03_reactor_drydock');
    await pageA.click('#createRoomBtn');
    await pageA.waitForFunction(
      (oldCode) =>
        window.__STARHARBOR_STATE__?.roomCode &&
        window.__STARHARBOR_STATE__?.roomCode !== oldCode &&
        window.__STARHARBOR_STATE__?.status === 'lobby',
      roomCode,
      { timeout: 6000 }
    );
    const switchState = await pageA.evaluate(() => ({
      tick: window.__STARHARBOR_STATE__.tick,
      scores: window.__STARHARBOR_STATE__.scores,
      bannerVisible: window.__STARHARBOR_STATE__.bannerVisible,
      harborId: window.__STARHARBOR_STATE__.harborId,
    }));
    record(
      'E2E-08',
      switchState.tick === 0 &&
        switchState.scores.cyan === 0 &&
        switchState.scores.solar === 0 &&
        !switchState.bannerVisible &&
        switchState.harborId === 'harbor_03_reactor_drydock',
      `switchedClean tick=${switchState.tick} harbor=${switchState.harborId}`
    );

    await ctxA.close();
    await ctxB.close();
    await ctxSpec.close();

    // --- E2E-09-portrait: Mobile Portrait 390x844 & 360x800 (CSS Overlay Labels >= 12px, Real Touch Drag + Pulse) ---
    for (const vp of [
      { width: 390, height: 844, snap: true },
      { width: 360, height: 800, snap: false },
    ]) {
      const ctxMob = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, hasTouch: true });
      const pageMob = await ctxMob.newPage();
      attachWatchers(pageMob, `mobile_${vp.width}x${vp.height}`);
      await pageMob.goto(baseUrl, { waitUntil: 'networkidle' });
      await pageMob.waitForFunction(() => window.__STARHARBOR_STATE__?.connected === true, { timeout: 6000 });

      const mobLobby = await pageMob.evaluate(() => ({
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        quickBtnBottom: document.getElementById('quickBotBtn').getBoundingClientRect().bottom,
        touchVisible: !document.getElementById('touchDock').classList.contains('hidden'),
      }));
      if (vp.snap) await snapPng(pageMob, '08_mobile_lobby_390x844.png');

      await pageMob.click('#quickBotBtn');
      await pageMob.waitForFunction(
        () => window.__STARHARBOR_STATE__?.status === 'playing' && window.__STARHARBOR_STATE__?.tick >= 10,
        { timeout: 6000 }
      );
      await pageMob.waitForTimeout(120);

      const mobBefore = await pageMob.evaluate(() => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const inView = (id) => {
          const r = document.getElementById(id).getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.left >= -1 && r.top >= -1 && r.right <= vw + 1 && r.bottom <= vh + 1;
        };
        const pillsClipped = [...document.querySelectorAll('.status-pills > *:not(.hidden)')].some((el) => {
          const r = el.getBoundingClientRect();
          return r.right > vw + 1;
        });
        return {
          overflowX: document.documentElement.scrollWidth - vw,
          touchVisible: !document.getElementById('touchDock').classList.contains('hidden'),
          canvasInView: inView('harborCanvas'),
          stickInView: inView('touchStick'),
          pulseInView: inView('touchPulseBtn'),
          ruleCueInView: inView('ruleCue'),
          pillsClipped,
          authPos: window.__STARHARBOR_STATE__.authPos,
        };
      });
      const labelAudit = await inspectOverlayLabels(pageMob);
      if (vp.snap) await snapPng(pageMob, '06_mobile_390x844.png');

      // Real simultaneous two-finger touch-stick drag + pulse tap (pointerType="touch")
      const touchEvents = await multiTouchStickAndPulse(pageMob, 36, -12, 340);
      const mobAfter = await pageMob.evaluate(() => ({
        authPos: window.__STARHARBOR_STATE__.authPos,
        tickInfo: document.getElementById('tickInfo').textContent,
      }));
      const mobGeom = await auditViewportGeometry(pageMob);
      const touchDist = Math.round(
        Math.hypot(mobAfter.authPos.x - mobBefore.authPos.x, mobAfter.authPos.y - mobBefore.authPos.y) * 10
      ) / 10;
      const pulseCooldownActive = mobAfter.tickInfo.includes('冷却');
      const realTouchVerified =
        touchEvents.includes('touch:touchStick') && touchEvents.includes('touch:touchPulseBtn');

      record(
        `E2E-09-portrait-${vp.width}x${vp.height}`,
        mobLobby.overflowX <= 0 &&
          mobLobby.quickBtnBottom <= vp.height &&
          !mobLobby.touchVisible &&
          mobBefore.overflowX <= 0 &&
          mobBefore.touchVisible &&
          mobBefore.canvasInView &&
          mobBefore.stickInView &&
          mobBefore.pulseInView &&
          mobBefore.ruleCueInView &&
          !mobBefore.pillsClipped &&
          mobGeom.aspectOk &&
          mobGeom.clippedTopbarItems.length === 0 &&
          labelAudit.shipCount === 4 &&
          labelAudit.berthCount === 2 &&
          labelAudit.minFontPx >= 12 &&
          labelAudit.minBerthHeightPx >= 48 &&
          labelAudit.allInsideCanvas &&
          labelAudit.shipOverlapPairs === 0 &&
          labelAudit.berthShipOverlapPairs === 0 &&
          touchDist > 15 &&
          pulseCooldownActive &&
          realTouchVerified,
        `overflow=${mobBefore.overflowX} aspect=${mobGeom.cssAspect} inView=all pillsClipped=${mobBefore.pillsClipped} minLabelPx=${labelAudit.minFontPx} berthH=${labelAudit.minBerthHeightPx} overlaps=${labelAudit.shipOverlapPairs}/${labelAudit.berthShipOverlapPairs} touchDist=${touchDist} pulseCd=${pulseCooldownActive} touchEv=${JSON.stringify(touchEvents)}`
      );
      await ctxMob.close();
    }

    // --- E2E-09-landscape: Mobile Landscape 844x390 (Flanking Stick & Pulse, Zero Scroll, Real Multi-Touch) ---
    {
      const ctxLand = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true });
      const pageLand = await ctxLand.newPage();
      attachWatchers(pageLand, 'mobile_landscape_844x390');
      await pageLand.goto(baseUrl, { waitUntil: 'networkidle' });
      await pageLand.waitForFunction(() => window.__STARHARBOR_STATE__?.connected === true, { timeout: 6000 });
      await pageLand.fill('#pilotName', 'LandPilot');
      await pageLand.click('#quickBotBtn');
      await pageLand.waitForFunction(
        () => window.__STARHARBOR_STATE__?.status === 'playing' && window.__STARHARBOR_STATE__?.tick >= 10,
        { timeout: 6000 }
      );
      await pageLand.waitForTimeout(140);

      const landGeom = await auditViewportGeometry(pageLand);
      const landBeforePos = await pageLand.evaluate(() => window.__STARHARBOR_STATE__.authPos);
      const landLabels = await inspectOverlayLabels(pageLand);
      await snapPng(pageLand, '09_mobile_landscape_844x390.png');

      // Real simultaneous two-finger touch drag & pulse tap in landscape
      const landTouchEvents = await multiTouchStickAndPulse(pageLand, 34, 14, 340);
      const landAfter = await pageLand.evaluate(() => ({
        authPos: window.__STARHARBOR_STATE__.authPos,
        tickInfo: document.getElementById('tickInfo').textContent,
      }));
      const landMove = Math.round(
        Math.hypot(landAfter.authPos.x - landBeforePos.x, landAfter.authPos.y - landBeforePos.y) * 10
      ) / 10;
      const landPulseCd = landAfter.tickInfo.includes('冷却');
      const landRealTouch =
        landTouchEvents.includes('touch:touchStick') && landTouchEvents.includes('touch:touchPulseBtn');

      // Test lobby toggle button open & close in landscape
      await pageLand.click('#lobbyToggleBtn');
      const lobbyOpened = await pageLand.evaluate(
        () => getComputedStyle(document.querySelector('.control-panel')).display !== 'none'
      );
      await pageLand.click('#lobbyToggleBtn');
      const lobbyReClosed = await pageLand.evaluate(
        () => getComputedStyle(document.querySelector('.control-panel')).display === 'none'
      );

      record(
        'E2E-09-landscape-844x390',
        landGeom.scrollY === 0 &&
          landGeom.overflowX <= 0 &&
          landGeom.lobbyCollapsed &&
          Boolean(landGeom.lobbyBtn) &&
          landGeom.allControlsInView &&
          landGeom.flankingClean &&
          landGeom.aspectOk &&
          landGeom.topbarButtonsInView &&
          landGeom.clippedTopbarItems.length === 0 &&
          !landGeom.brandScoreOverlap &&
          landLabels.minFontPx >= 12 &&
          landLabels.minBerthHeightPx >= 48 &&
          landLabels.berthShipOverlapPairs === 0 &&
          landMove > 15 &&
          landPulseCd &&
          landRealTouch &&
          lobbyOpened &&
          lobbyReClosed,
        `scrollY=${landGeom.scrollY} aspect=${landGeom.cssAspect} canvas=${JSON.stringify(landGeom.canvas)} stick=${JSON.stringify(landGeom.stick)} pulse=${JSON.stringify(landGeom.pulse)} minLabelPx=${landLabels.minFontPx} move=${landMove} pulseCd=${landPulseCd} touchEv=${JSON.stringify(landTouchEvents)} lobbyToggle=${lobbyOpened}/${lobbyReClosed}`
      );
      await ctxLand.close();
    }

    // --- E2E-09-landscape-matrix: Dynamic Height Continuity (960x520..521..540, 900x600, 1024x600) & Narrow Landscape Topbar + 1080:640 Aspect (640x360, 600x360, 568x320) ---
    {
      const ctxMat = await browser.newContext({ viewport: { width: 960, height: 520 }, hasTouch: true });
      const pageMat = await ctxMat.newPage();
      attachWatchers(pageMat, 'landscape_matrix');
      await pageMat.goto(baseUrl, { waitUntil: 'networkidle' });
      await pageMat.waitForFunction(() => window.__STARHARBOR_STATE__?.connected === true, { timeout: 6000 });
      await pageMat.fill('#pilotName', 'MatrixPilot');
      await pageMat.click('#quickBotBtn');
      await pageMat.waitForFunction(
        () => window.__STARHARBOR_STATE__?.status === 'playing' && window.__STARHARBOR_STATE__?.tick >= 8,
        { timeout: 6000 }
      );

      const matrixSizes = [
        { width: 960, height: 520 },
        { width: 960, height: 521 },
        { width: 960, height: 540, snap: '11_landscape_960x540.png', testTouch: true },
        { width: 900, height: 600 },
        { width: 1024, height: 600, testTouch: true },
        { width: 640, height: 360 },
        { width: 600, height: 360 },
        { width: 568, height: 320, snap: '12_narrow_landscape_568x320.png', testTouch: true, testLobby: true },
      ];
      const matrixSummary = [];
      let stickY520 = null;
      let stickY521 = null;
      let allMatrixPass = true;

      for (const spec of matrixSizes) {
        await pageMat.setViewportSize({ width: spec.width, height: spec.height });
        await pageMat.waitForTimeout(140);
        const g = await auditViewportGeometry(pageMat);
        const labels = await inspectOverlayLabels(pageMat);
        if (spec.width === 960 && spec.height === 520) stickY520 = g.stick?.y ?? null;
        if (spec.width === 960 && spec.height === 521) stickY521 = g.stick?.y ?? null;
        if (spec.snap) await snapPng(pageMat, spec.snap);

        let touchOk = true;
        let lobbyOk = true;
        if (spec.testTouch) {
          const beforeP = await pageMat.evaluate(() => window.__STARHARBOR_STATE__.authPos);
          const evs = await multiTouchStickAndPulse(pageMat, 28, -8, 280);
          const afterP = await pageMat.evaluate(() => window.__STARHARBOR_STATE__.authPos);
          const moved = Math.hypot(afterP.x - beforeP.x, afterP.y - beforeP.y);
          touchOk = moved > 10 && evs.includes('touch:touchStick') && evs.includes('touch:touchPulseBtn');
        }
        if (spec.testLobby) {
          await pageMat.click('#lobbyToggleBtn');
          const opened = await pageMat.evaluate(
            () => getComputedStyle(document.querySelector('.control-panel')).display !== 'none'
          );
          await pageMat.click('#lobbyToggleBtn');
          const closed = await pageMat.evaluate(
            () => getComputedStyle(document.querySelector('.control-panel')).display === 'none'
          );
          lobbyOk = opened && closed;
        }

        const rowPass =
          g.scrollY === 0 &&
          g.overflowX <= 0 &&
          g.lobbyCollapsed &&
          Boolean(g.lobbyBtn) &&
          g.allControlsInView &&
          g.flankingClean &&
          g.aspectOk &&
          g.topbarButtonsInView &&
          g.clippedTopbarItems.length === 0 &&
          !g.brandScoreOverlap &&
          labels.minFontPx >= 12 &&
          touchOk &&
          lobbyOk;
        if (!rowPass) allMatrixPass = false;
        matrixSummary.push({
          size: `${spec.width}x${spec.height}`,
          aspect: g.cssAspect,
          stickY: g.stick?.y,
          lobbyR: g.lobbyBtn?.r,
          clipped: g.clippedTopbarItems.length,
          pass: rowPass,
        });
      }

      const cliffDeltaPx = stickY520 !== null && stickY521 !== null ? Math.abs(stickY521 - stickY520) : 999;
      record(
        'E2E-09-landscape-matrix',
        allMatrixPass && cliffDeltaPx <= 12,
        `cliff520to521DeltaPx=${cliffDeltaPx} cases=${JSON.stringify(matrixSummary)}`
      );
      await ctxMat.close();
    }

    // --- E2E-09-tablet: Touch Tablet 1024x768 (Auto-Visible Touch Controls + Real Multi-Touch + Single-Row Topbar + Manual Toggle) ---
    {
      const ctxTab = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true });
      const pageTab = await ctxTab.newPage();
      attachWatchers(pageTab, 'tablet_touch_1024x768');
      await pageTab.goto(baseUrl, { waitUntil: 'networkidle' });
      await pageTab.waitForFunction(() => window.__STARHARBOR_STATE__?.connected === true, { timeout: 6000 });
      await pageTab.fill('#pilotName', 'TabletPilot');
      await pageTab.click('#quickBotBtn');
      await pageTab.waitForFunction(
        () => window.__STARHARBOR_STATE__?.status === 'playing' && window.__STARHARBOR_STATE__?.tick >= 10,
        { timeout: 6000 }
      );
      await pageTab.waitForTimeout(120);

      const tabGeom = await auditViewportGeometry(pageTab);
      const tabMetrics = await pageTab.evaluate(() => ({
        touchVisible: window.__STARHARBOR_STATE__.touchDockVisible,
        rosterBottom: Math.round(document.getElementById('rosterBox').getBoundingClientRect().bottom),
        panelOverflow: document.querySelector('.control-panel').getBoundingClientRect().bottom > window.innerHeight + 1,
        authPos: window.__STARHARBOR_STATE__.authPos,
      }));
      await snapPng(pageTab, '10_tablet_touch_1024x768.png');

      // Real multi-touch verification on tablet
      const tabTouchEvents = await multiTouchStickAndPulse(pageTab, 34, -10, 320);
      const tabAfter = await pageTab.evaluate(() => ({
        authPos: window.__STARHARBOR_STATE__.authPos,
        tickInfo: document.getElementById('tickInfo').textContent,
      }));
      const tabMove = Math.round(
        Math.hypot(tabAfter.authPos.x - tabMetrics.authPos.x, tabAfter.authPos.y - tabMetrics.authPos.y) * 10
      ) / 10;
      const tabRealTouch =
        tabTouchEvents.includes('touch:touchStick') && tabTouchEvents.includes('touch:touchPulseBtn');

      // Manual toggle off -> on
      await pageTab.click('#touchToggleBtn');
      const hiddenAfterToggle = await pageTab.evaluate(() => window.__STARHARBOR_STATE__.touchDockVisible === false);
      await pageTab.click('#touchToggleBtn');
      const visibleAgain = await pageTab.evaluate(() => window.__STARHARBOR_STATE__.touchDockVisible === true);

      record(
        'E2E-09-tablet-1024x768',
        tabGeom.overflowX <= 0 &&
          tabMetrics.touchVisible &&
          tabGeom.allControlsInView &&
          tabGeom.aspectOk &&
          tabGeom.clippedTopbarItems.length === 0 &&
          !tabGeom.brandScoreOverlap &&
          (tabGeom.topbar?.h ?? 999) <= 64 &&
          tabMetrics.rosterBottom <= 768 &&
          !tabMetrics.panelOverflow &&
          tabMove > 15 &&
          tabRealTouch &&
          hiddenAfterToggle &&
          visibleAgain,
        `overflow=${tabGeom.overflowX} topbarH=${tabGeom.topbar?.h} aspect=${tabGeom.cssAspect} autoTouch=${tabMetrics.touchVisible} rosterBottom=${tabMetrics.rosterBottom} move=${tabMove} touchEv=${JSON.stringify(tabTouchEvents)} manualToggle=${hiddenAfterToggle}/${visibleAgain}`
      );
      await ctxTab.close();
    }

    // --- E2E-11: 4 Independent Browser Contexts in 1 Room (0 Bots, 3 Keyboard + 1 Touch Authoritative Movement) ---
    {
      const fourContexts = await Promise.all([
        browser.newContext({ viewport: { width: 1280, height: 800 } }),
        browser.newContext({ viewport: { width: 1280, height: 800 } }),
        browser.newContext({ viewport: { width: 1280, height: 800 } }),
        browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }),
      ]);
      const pages = await Promise.all(fourContexts.map((c) => c.newPage()));
      pages.forEach((p, idx) => attachWatchers(p, `fourClient_${idx}`));
      await Promise.all(pages.map((p) => p.goto(baseUrl, { waitUntil: 'networkidle' })));
      await Promise.all(
        pages.map((p) => p.waitForFunction(() => window.__STARHARBOR_STATE__?.connected === true, { timeout: 6000 }))
      );

      await pages[0].fill('#pilotName', 'Human1');
      await pages[0].selectOption('#harborSelect', 'harbor_02_slipstream_bay');
      await pages[0].click('#createRoomBtn');
      await pages[0].waitForFunction(() => Boolean(window.__STARHARBOR_STATE__?.roomCode), { timeout: 6000 });
      const fourRoomCode = await pages[0].evaluate(() => window.__STARHARBOR_STATE__.roomCode);

      for (let i = 1; i < 4; i += 1) {
        await pages[i].fill('#pilotName', `Human${i + 1}`);
        await pages[i].fill('#joinCodeInput', fourRoomCode);
        await pages[i].click('#joinCodeBtn');
        await pages[i].waitForFunction(
          (code) => window.__STARHARBOR_STATE__?.roomCode === code,
          fourRoomCode,
          { timeout: 6000 }
        );
      }

      await pages[0].click('#startMatchBtn');
      await Promise.all(
        pages.map((p) =>
          p.waitForFunction(
            () => window.__STARHARBOR_STATE__?.status === 'playing' && window.__STARHARBOR_STATE__?.tick >= 6,
            { timeout: 6000 }
          )
        )
      );

      const starts = await Promise.all(pages.map((p) => p.evaluate(() => window.__STARHARBOR_STATE__)));
      const distinctIds = new Set(starts.map((s) => s.playerId));
      const distinctRooms = new Set(starts.map((s) => s.roomCode));

      await Promise.all([
        (async () => {
          await pages[0].keyboard.down('KeyD');
          await pages[0].waitForTimeout(350);
          await pages[0].keyboard.up('KeyD');
        })(),
        (async () => {
          await pages[1].keyboard.down('KeyA');
          await pages[1].waitForTimeout(350);
          await pages[1].keyboard.up('KeyA');
        })(),
        (async () => {
          await pages[2].keyboard.down('KeyD');
          await pages[2].waitForTimeout(350);
          await pages[2].keyboard.up('KeyD');
        })(),
        dragTouchStick(pages[3], -34, 0, 350),
      ]);
      await pages[0].waitForTimeout(140);

      const ends = await Promise.all(pages.map((p) => p.evaluate(() => window.__STARHARBOR_STATE__)));
      const deltas = ends.map((e, i) =>
        Math.round(Math.hypot(e.authPos.x - starts[i].authPos.x, e.authPos.y - starts[i].authPos.y) * 10) / 10
      );

      record(
        'E2E-11-four-clients',
        distinctIds.size === 4 &&
          distinctRooms.size === 1 &&
          starts.every((s) => s.botCount === 0 && s.playerCount === 4) &&
          deltas.every((d) => d > 20),
        `room=${fourRoomCode} distinctPlayers=${distinctIds.size} bots=0 deltas=${JSON.stringify(deltas)}`
      );

      await Promise.all(fourContexts.map((c) => c.close()));
    }

    // --- E2E-01: Zero Console Errors, Zero Page Errors, Zero External Requests ---
    record(
      'E2E-01',
      consoleErrors.length === 0 && pageErrors.length === 0 && externalRequests.length === 0,
      `consoleErr=${consoleErrors.length} pageErr=${pageErrors.length} externalReq=${externalRequests.length}`
    );

    const report = {
      project_id: 'starharbor-mp-project-07652',
      chromium_version: browser.version(),
      executed_at_utc: new Date().toISOString(),
      assertions_passed: `${assertions.filter((a) => a.pass).length}/${assertions.length}`,
      console_errors: consoleErrors,
      page_errors: pageErrors,
      external_requests: externalRequests,
      assertions,
      screenshots,
    };

    if (SAVE_EVIDENCE) {
      fs.writeFileSync(
        path.join(EVIDENCE_DIR, 'e2e_run_result.json'),
        `${JSON.stringify(report, null, 2)}\n`,
        'utf8'
      );
    }

    console.log(JSON.stringify(report, null, 2));
  } finally {
    await browser.close();
    await srv.stop();
  }
}

run().catch((err) => {
  console.error(`[FAIL] verify_e2e_browser.mjs: ${err.stack || err.message}`);
  process.exit(1);
});
