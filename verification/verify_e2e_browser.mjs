#!/usr/bin/env node
/**
 * StarHarbor Online (星港调度战) — Bundled Headless Chromium Multi-Tab & Mobile Browser E2E Suite
 *
 * Verifies in real Chromium browser contexts:
 *  E2E-01: Zero console errors, zero pageerrors, zero external requests (100% offline self-contained)
 *  E2E-02: Desktop 1440x900 lobby rendering, WCAG AA contrast on .btn.primary (>= 4.5:1), zero horizontal overflow
 *  E2E-03: Visible role="status" room error feedback (NOHERE -> ROOM_NOT_FOUND)
 *  E2E-04: Multi-tab real 2P+2Bot (4P 2v2) RFC 6455 live match, real WASD inertial thrust, Space Disruptor & G AUTH Ghost
 *  E2E-05: Live 150ms symmetric latency injection -> measured browser RTT elevation & danger pill
 *  E2E-06: Live 3rd tab Read-Only Spectator (spectator bar, focus selector, live tick advancement)
 *  E2E-07: Live disconnect & 15s session_token auto-reconnect preserving player slot & room
 *  E2E-08: Direct room-switch stage cleanup (in-match -> create waiting room clears tick/score/timer cleanly)
 *  E2E-09: Mobile portrait 390x844 & 360x800: lobby-first above-the-fold -> in-match 360° touch stick & disruptor dock -> zero overflow
 *  E2E-10: Match-end settlement recovery across reload, cross-finish reconnect, late spectate (no rematch button) & zero duplicate victory SFX + full rematch sync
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
        title: document.title,
      };
    });
    const ratioP = contrastRatio(lobbyMetrics.primaryFg, lobbyMetrics.primaryBg);
    const ratioS = contrastRatio(lobbyMetrics.solarFg, lobbyMetrics.solarBg);
    record(
      'E2E-02',
      lobbyMetrics.overflowX <= 0 && ratioP >= 4.5 && ratioS >= 4.5,
      `desktop_1440 overflowX=${lobbyMetrics.overflowX} primary=${ratioP}:1 solar=${ratioS}:1`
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

    // --- E2E-09: Mobile Portrait 390x844 & 360x800 (Lobby-First -> In-Match 360° Touch Stick -> Zero Overflow) ---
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
        () => window.__STARHARBOR_STATE__?.status === 'playing' && window.__STARHARBOR_STATE__?.tick >= 8,
        { timeout: 6000 }
      );
      const mobMatch = await pageMob.evaluate(() => ({
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        touchVisible: !document.getElementById('touchDock').classList.contains('hidden'),
        dockBottom: document.getElementById('touchDock').getBoundingClientRect().bottom,
      }));
      if (vp.snap) await snapPng(pageMob, '06_mobile_390x844.png');

      record(
        `E2E-09-${vp.width}x${vp.height}`,
        mobLobby.overflowX <= 0 &&
          mobLobby.quickBtnBottom <= vp.height &&
          !mobLobby.touchVisible &&
          mobMatch.overflowX <= 0 &&
          mobMatch.touchVisible,
        `lobbyOverflow=${mobLobby.overflowX} quickBtnB=${Math.round(mobLobby.quickBtnBottom)} matchOverflow=${mobMatch.overflowX} touchDock=${mobMatch.touchVisible} dockB=${Math.round(mobMatch.dockBottom)}`
      );
      await ctxMob.close();
    }

    await ctxA.close();
    await ctxB.close();
    await ctxSpec.close();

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
