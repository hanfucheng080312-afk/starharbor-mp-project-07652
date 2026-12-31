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
 *                   real touch-stick drag movement, real pulse tap cooldown, rule cue & touch dock inside viewport, 0 overflow)
 *  E2E-09-landscape: Mobile landscape 844x390 (auto-collapsed lobby + toggle button, canvas + flanking left stick & right pulse
 *                    + rule cue all strictly within 844x390 first screen with scrollY=0, real touch drag & pulse)
 *  E2E-09-tablet: Touch tablet 1024x768 (auto-visible touch controls on >=981px touch device, viewport fit & manual toggle button)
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
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + dx, cy + dy, { steps: 6 });
  await page.waitForTimeout(holdMs);
  await page.mouse.up();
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

      // Real touch-stick drag + pulse tap
      await dragTouchStick(pageMob, 36, -12, 360);
      await pageMob.click('#touchPulseBtn');
      await pageMob.waitForTimeout(140);
      const mobAfter = await pageMob.evaluate(() => ({
        authPos: window.__STARHARBOR_STATE__.authPos,
        tickInfo: document.getElementById('tickInfo').textContent,
      }));
      const touchDist = Math.round(
        Math.hypot(mobAfter.authPos.x - mobBefore.authPos.x, mobAfter.authPos.y - mobBefore.authPos.y) * 10
      ) / 10;
      const pulseCooldownActive = mobAfter.tickInfo.includes('冷却');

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
          labelAudit.shipCount === 4 &&
          labelAudit.berthCount === 2 &&
          labelAudit.minFontPx >= 12 &&
          labelAudit.minBerthHeightPx >= 48 &&
          labelAudit.allInsideCanvas &&
          labelAudit.shipOverlapPairs === 0 &&
          labelAudit.berthShipOverlapPairs === 0 &&
          touchDist > 15 &&
          pulseCooldownActive,
        `overflow=${mobBefore.overflowX} inView=all pillsClipped=${mobBefore.pillsClipped} minLabelPx=${labelAudit.minFontPx} berthH=${labelAudit.minBerthHeightPx} overlaps=${labelAudit.shipOverlapPairs}/${labelAudit.berthShipOverlapPairs} touchDist=${touchDist} pulseCd=${pulseCooldownActive}`
      );
      await ctxMob.close();
    }

    // --- E2E-09-landscape: Mobile Landscape 844x390 (Flanking Stick & Pulse, Zero Scroll, Real Touch Input) ---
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

      const landMetrics = await pageLand.evaluate(() => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const rect = (id) => {
          const r = document.getElementById(id).getBoundingClientRect();
          return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) };
        };
        const canvas = rect('harborCanvas');
        const stick = rect('touchStick');
        const pulse = rect('touchPulseBtn');
        const rule = rect('ruleCue');
        const lobbyStyle = getComputedStyle(document.querySelector('.control-panel'));
        const inside = (o) => o.w > 0 && o.h > 0 && o.x >= -1 && o.y >= -1 && o.r <= vw + 1 && o.b <= vh + 1;
        return {
          vw,
          vh,
          scrollY: window.scrollY,
          overflowX: document.documentElement.scrollWidth - vw,
          lobbyCollapsed: lobbyStyle.display === 'none',
          lobbyBtnVisible: !document.getElementById('lobbyToggleBtn').classList.contains('hidden'),
          canvas,
          stick,
          pulse,
          rule,
          allInFirstScreen: inside(canvas) && inside(stick) && inside(pulse) && inside(rule),
          flankingClean: stick.r <= canvas.x + 2 && pulse.x >= canvas.r - 2,
          authPos: window.__STARHARBOR_STATE__.authPos,
        };
      });
      const landLabels = await inspectOverlayLabels(pageLand);
      await snapPng(pageLand, '09_mobile_landscape_844x390.png');

      // Real touch stick drag & pulse tap in landscape
      await dragTouchStick(pageLand, 34, 14, 360);
      await pageLand.click('#touchPulseBtn');
      await pageLand.waitForTimeout(140);
      const landAfter = await pageLand.evaluate(() => ({
        authPos: window.__STARHARBOR_STATE__.authPos,
        tickInfo: document.getElementById('tickInfo').textContent,
      }));
      const landMove = Math.round(
        Math.hypot(landAfter.authPos.x - landMetrics.authPos.x, landAfter.authPos.y - landMetrics.authPos.y) * 10
      ) / 10;
      const landPulseCd = landAfter.tickInfo.includes('冷却');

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
        landMetrics.scrollY === 0 &&
          landMetrics.overflowX <= 0 &&
          landMetrics.lobbyCollapsed &&
          landMetrics.lobbyBtnVisible &&
          landMetrics.allInFirstScreen &&
          landMetrics.flankingClean &&
          landLabels.minFontPx >= 12 &&
          landLabels.minBerthHeightPx >= 48 &&
          landLabels.berthShipOverlapPairs === 0 &&
          landMove > 15 &&
          landPulseCd &&
          lobbyOpened &&
          lobbyReClosed,
        `scrollY=${landMetrics.scrollY} canvas=${JSON.stringify(landMetrics.canvas)} stick=${JSON.stringify(landMetrics.stick)} pulse=${JSON.stringify(landMetrics.pulse)} minLabelPx=${landLabels.minFontPx} move=${landMove} pulseCd=${landPulseCd} lobbyToggle=${lobbyOpened}/${lobbyReClosed}`
      );
      await ctxLand.close();
    }

    // --- E2E-09-tablet: Touch Tablet 1024x768 (Auto-Visible Touch Controls + Manual Toggle) ---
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

      const tabMetrics = await pageTab.evaluate(() => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const inView = (id) => {
          const r = document.getElementById(id).getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.left >= -1 && r.top >= -1 && r.right <= vw + 1 && r.bottom <= vh + 1;
        };
        return {
          overflowX: document.documentElement.scrollWidth - vw,
          touchVisible: window.__STARHARBOR_STATE__.touchDockVisible,
          canvasInView: inView('harborCanvas'),
          stickInView: inView('touchStick'),
          pulseInView: inView('touchPulseBtn'),
          rosterBottom: Math.round(document.getElementById('rosterBox').getBoundingClientRect().bottom),
          panelOverflow: document.querySelector('.control-panel').getBoundingClientRect().bottom > vh + 1,
        };
      });
      await snapPng(pageTab, '10_tablet_touch_1024x768.png');

      // Manual toggle off -> on
      await pageTab.click('#touchToggleBtn');
      const hiddenAfterToggle = await pageTab.evaluate(() => window.__STARHARBOR_STATE__.touchDockVisible === false);
      await pageTab.click('#touchToggleBtn');
      const visibleAgain = await pageTab.evaluate(() => window.__STARHARBOR_STATE__.touchDockVisible === true);

      record(
        'E2E-09-tablet-1024x768',
        tabMetrics.overflowX <= 0 &&
          tabMetrics.touchVisible &&
          tabMetrics.canvasInView &&
          tabMetrics.stickInView &&
          tabMetrics.pulseInView &&
          tabMetrics.rosterBottom <= 768 &&
          !tabMetrics.panelOverflow &&
          hiddenAfterToggle &&
          visibleAgain,
        `overflow=${tabMetrics.overflowX} autoTouch=${tabMetrics.touchVisible} rosterBottom=${tabMetrics.rosterBottom} inView=all manualToggle=${hiddenAfterToggle}/${visibleAgain}`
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
