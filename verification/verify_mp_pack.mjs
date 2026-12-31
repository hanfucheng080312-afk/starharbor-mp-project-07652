#!/usr/bin/env node
/**
 * StarHarbor Online (星港调度战) — Zero-Dependency Multiplayer Engineering Verification Suite
 * ClawHunt #16664 · B3 可运行游戏工程 · 多人联机 · 专家 · #07652
 *
 * Flags:
 *   --check-structure    Verify repository layout, DELIVERY_SPEC format table, 25-frame schema, TICKET-01..10 & SHA-256 manifest
 *   --check-tags         Verify all 5 Git tags exist, bind commit_sha/code_tree_sha256, and boot independently
 *   --check-runnable     Alias/companion for booting each tag & current workspace HTTP/WS endpoints
 *   --check-multiplayer  Live multi-room isolation, 4P WS 30Hz inertial sync, disruptor, real 15s grace boundary, AI backfill, 150ms latency, spectator & closure
 *   --check-supply       Verify monthly supply capacity & verified single-set scope disclosure
 *   --check-compliance   Verify SHA-256 integrity, 0 external CDN, 0 PII/secrets, MIT + AI training/eval/rewrite grant
 *   --all                Run all checks
 *   --write-manifest     Regenerate verification/sha256_manifest.json
 *   --json               Emit machine-readable JSON summary
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HARBOR_IDS, SIM_CONFIG } from '../shared/constants.mjs';
import { computeEffectiveMaxSpeed } from '../shared/physics.mjs';
import { computeBotInput } from '../server/bot_ai.mjs';
import { createStarHarborServer } from '../server/server.mjs';
import { connectRfc6455Client } from '../server/ws_rfc6455.mjs';
import {
  addPlayerToSim,
  applyPlayerInput,
  createSimState,
  startSimMatch,
  stepSim,
} from '../server/room_sim.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const EXPECTED_TAGS = [
  'v0.1-dock-protocol',
  'v0.2-tug-physics-sync',
  'v0.3-beam-docking',
  'v0.4-predict-reconnect',
  'v0.5-release',
];

const CODE_PREFIXES = ['server/', 'client/', 'shared/', 'assets/'];
const MANIFEST_EXCLUDED = new Set([
  'verification/sha256_manifest.json',
  'verification/verification_report.md',
]);

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function sha256File(absPath) {
  return sha256Buffer(fs.readFileSync(absPath));
}

function walkFiles(rootDir) {
  const results = [];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === '.git' || ent.name === 'node_modules') continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else results.push(path.relative(rootDir, full).replace(/\\/g, '/'));
    }
  }
  walk(rootDir);
  return results.sort();
}

export function buildManifestData() {
  const allFiles = walkFiles(REPO_ROOT).filter((rel) => !MANIFEST_EXCLUDED.has(rel));
  const files = {};
  const treeHash = crypto.createHash('sha256');
  for (const rel of allFiles) {
    const abs = path.join(REPO_ROOT, rel);
    const stat = fs.statSync(abs);
    const digest = sha256File(abs);
    files[rel] = { sha256: digest, bytes: stat.size };
    treeHash.update(`${rel}:${digest}\n`);
  }
  return {
    schema_version: '1.0.0',
    project_id: 'starharbor-mp-project-07652',
    excluded_self_files: [...MANIFEST_EXCLUDED].sort(),
    file_count: allFiles.length,
    tree_sha256: treeHash.digest('hex'),
    files,
  };
}

function hashGitRefCodeTree(ref) {
  const list = execFileSync('git', ['ls-tree', '-r', '--name-only', ref], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean)
    .filter((p) => CODE_PREFIXES.some((pref) => p.startsWith(pref)))
    .sort();
  const h = crypto.createHash('sha256');
  for (const rel of list) {
    const content = execFileSync('git', ['show', `${ref}:${rel}`], { cwd: REPO_ROOT });
    h.update(`${rel}:${sha256Buffer(content)}\n`);
  }
  return { count: list.length, code_tree_sha256: h.digest('hex') };
}

function waitForMsg(conn, pred, timeoutMs = 4500, label = 'ws_msg') {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      conn.off('message', onMsg);
      reject(new Error(`Timeout (${timeoutMs}ms) waiting for ${label}`));
    }, timeoutMs);
    timer.unref();
    const onMsg = (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      if (!pred || pred(msg)) {
        clearTimeout(timer);
        conn.off('message', onMsg);
        resolve(msg);
      }
    };
    conn.on('message', onMsg);
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function verifyManifestIntegrity() {
  const manifestPath = path.join(REPO_ROOT, 'verification/sha256_manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error('Missing verification/sha256_manifest.json');
  }
  const stored = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const actual = buildManifestData();
  const missing = [];
  const extra = [];
  const mismatched = [];

  for (const rel of Object.keys(stored.files || {})) {
    if (!actual.files[rel]) missing.push(rel);
    else if (actual.files[rel].sha256 !== stored.files[rel].sha256) mismatched.push(rel);
  }
  for (const rel of Object.keys(actual.files)) {
    if (!stored.files?.[rel]) extra.push(rel);
  }
  if (missing.length || extra.length || mismatched.length || stored.tree_sha256 !== actual.tree_sha256) {
    throw new Error(
      `SHA-256 manifest mismatch: missing=${JSON.stringify(missing)} extra=${JSON.stringify(extra)} mismatched=${JSON.stringify(mismatched)}`
    );
  }
  return { file_count: actual.file_count, tree_sha256: actual.tree_sha256 };
}

async function checkStructure() {
  const requiredFiles = [
    'README.md',
    'DELIVERY_SPEC.md',
    'LICENSE_AND_PROVENANCE.md',
    'package.json',
    'assets/emblem_cyan.svg',
    'assets/emblem_solar.svg',
    'assets/cargo_pod.svg',
    'assets/harbor_blueprint.svg',
    'shared/constants.mjs',
    'shared/physics.mjs',
    'server/ws_rfc6455.mjs',
    'server/room_sim.mjs',
    'server/bot_ai.mjs',
    'server/room_lobby.mjs',
    'server/server.mjs',
    'client/index.html',
    'client/styles/starharbor.css',
    'client/src/prediction.js',
    'client/src/renderer.js',
    'client/src/sfx.js',
    'client/src/touch_controls.js',
    'client/src/app.js',
    'design_docs/01_protocol_spec.md',
    'design_docs/02_state_machine_and_sync.md',
    'design_docs/03_balance_and_harbors.md',
    'design_docs/04_reconnect_prediction.md',
    'design_docs/05_tickets.md',
    'design_docs/06_protocol_schema.json',
    'design_docs/07_version_scene_map.json',
    'verification/verify_mp_pack.mjs',
    'verification/audit_manifest.py',
    'verification/verify_e2e_browser.mjs',
    'verification/sha256_manifest.json',
  ];

  for (const rel of requiredFiles) {
    if (!fs.existsSync(path.join(REPO_ROOT, rel))) {
      throw new Error(`Required file missing: ${rel}`);
    }
  }

  const specText = fs.readFileSync(path.join(REPO_ROOT, 'DELIVERY_SPEC.md'), 'utf8');
  for (const ext of ['.mjs', '.js', '.html', '.css', '.json', '.svg', '.md', '.py']) {
    if (!specText.includes(ext)) {
      throw new Error(`DELIVERY_SPEC.md missing format spec for extension: ${ext}`);
    }
  }

  const schema = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'design_docs/06_protocol_schema.json'), 'utf8'));
  const oneOf = schema.oneOf || [];
  const defs = schema.$defs || {};
  if (oneOf.length < 24) throw new Error(`Expected >= 24 protocol frames in schema, got ${oneOf.length}`);
  for (const entry of oneOf) {
    const ref = String(entry.$ref || '');
    const key = ref.replace('#/$defs/', '');
    if (!ref.startsWith('#/$defs/') || !defs[key]) {
      throw new Error(`Invalid $ref in protocol schema: ${ref}`);
    }
  }

  const ticketsText = fs.readFileSync(path.join(REPO_ROOT, 'design_docs/05_tickets.md'), 'utf8');
  for (let i = 1; i <= 10; i += 1) {
    const id = `TICKET-${String(i).padStart(2, '0')}`;
    if (!ticketsText.includes(id)) throw new Error(`Missing ${id} in design_docs/05_tickets.md`);
  }

  const manifest = verifyManifestIntegrity();
  return {
    passed: true,
    required_files_checked: requiredFiles.length,
    schema_message_types: oneOf.length,
    tickets_verified: 10,
    ...manifest,
  };
}

async function bootExportedDirAndTest(dir, label) {
  const proc = spawn(
    process.execPath,
    ['--no-experimental-detect-module', 'server/server.mjs', '--port', '0', '--host', '127.0.0.1'],
    { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }
  );

  let stdout = '';
  let stderr = '';
  let listenInfo = null;

  try {
    listenInfo = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${label}: boot timeout. stderr=${stderr}`)), 6000);
      timer.unref();
      proc.stdout.on('data', (chunk) => {
        stdout += chunk.toString('utf8');
        for (const line of stdout.split('\n')) {
          if (!line.trim().startsWith('{')) continue;
          try {
            const parsed = JSON.parse(line.trim());
            if (parsed.event === 'starharbor_listening' && parsed.url) {
              clearTimeout(timer);
              resolve(parsed);
              return;
            }
          } catch {
            // partial json line
          }
        }
      });
      proc.stderr.on('data', (chunk) => {
        stderr += chunk.toString('utf8');
      });
      proc.on('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`${label}: exited early (${code}). stderr=${stderr}`));
      });
    });

    const resIndex = await fetch(listenInfo.url);
    const resHealth = await fetch(listenInfo.healthz);
    if (resIndex.status !== 200 || resHealth.status !== 200) {
      throw new Error(`${label}: HTTP status index=${resIndex.status} healthz=${resHealth.status}`);
    }
    const healthJson = await resHealth.json();

    const ws = await connectRfc6455Client(listenInfo.ws);
    const welcome = await waitForMsg(ws, (m) => m.type === 'welcome', 3000, `${label}:welcome`);
    const joinedP = waitForMsg(ws, (m) => m.type === 'room_joined', 3000, `${label}:room_joined`);
    ws.sendJson({ type: 'create_room', name: 'Verifier', harbor_id: 'harbor_01_orbital_ring' });
    const joined = await joinedP;
    ws.terminate();

    return {
      protocol_version: welcome.protocol_version,
      http_ok: true,
      healthz_ok: Boolean(healthJson.ok),
      room_code: joined.room_code,
    };
  } finally {
    if (!proc.killed) {
      proc.kill('SIGTERM');
      await sleep(60);
      if (proc.exitCode === null) proc.kill('SIGKILL');
    }
  }
}

async function checkTagsAndRunnable() {
  const tags = execFileSync('git', ['tag', '-l'], { cwd: REPO_ROOT, encoding: 'utf8' })
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const t of EXPECTED_TAGS) {
    if (!tags.includes(t)) throw new Error(`Missing required Git tag: ${t}`);
  }

  const vmap = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'design_docs/07_version_scene_map.json'), 'utf8'));
  const headCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
  const v05Commit = execFileSync('git', ['rev-parse', 'v0.5-release^{commit}'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
  const isAtV05Tag = headCommit === v05Commit;

  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'starharbor-tag-check-'));
  const tagResults = [];

  try {
    for (const m of vmap.milestones) {
      const actualCommit = execFileSync('git', ['rev-parse', `${m.tag}^{commit}`], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
      }).trim();
      const { count, code_tree_sha256 } = hashGitRefCodeTree(m.tag);

      if (m.code_tree_sha256 !== code_tree_sha256) {
        throw new Error(`Tag ${m.tag} code_tree_sha256 mismatch: map=${m.code_tree_sha256} actual=${code_tree_sha256}`);
      }
      if (m.code_file_count !== count) {
        throw new Error(`Tag ${m.tag} code_file_count mismatch: map=${m.code_file_count} actual=${count}`);
      }
      const allowPendingSelf = isAtV05Tag && m.tag === 'v0.5-release' && m.commit_sha === 'PENDING_TAG_ANCHOR';
      if (!allowPendingSelf && m.commit_sha !== actualCommit) {
        throw new Error(`Tag ${m.tag} commit_sha mismatch: map=${m.commit_sha} actual=${actualCommit}`);
      }

      const exportDir = path.join(tmpBase, m.tag);
      fs.mkdirSync(exportDir, { recursive: true });
      const tarBuf = execFileSync('git', ['archive', '--format=tar', m.tag], {
        cwd: REPO_ROOT,
        maxBuffer: 32 * 1024 * 1024,
      });
      execFileSync('tar', ['-xf', '-', '-C', exportDir], { input: tarBuf });

      const boot = await bootExportedDirAndTest(exportDir, m.tag);
      if (boot.protocol_version !== m.protocol_version) {
        throw new Error(`Tag ${m.tag} protocol_version mismatch: ${boot.protocol_version} !== ${m.protocol_version}`);
      }
      tagResults.push({
        tag: m.tag,
        commit_sha: actualCommit,
        code_file_count: count,
        code_tree_sha256,
        ...boot,
      });
    }
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }

  return {
    passed: true,
    tags_verified: tagResults.length,
    harbors_mapped: (vmap.harbors || []).length,
    milestones: tagResults,
  };
}

async function checkMultiplayer() {
  // 0. Pure-function inertial mass slowdown + offline grace immunity + disruptor/steal/dock/overtime
  const emptyCap = computeEffectiveMaxSpeed([]);
  const heavyCap = computeEffectiveMaxSpeed(['core', 'std', 'std']);
  if (!(heavyCap < emptyCap * 0.72)) {
    throw new Error(`Expected heavy cargo speed cap < 72% empty: empty=${emptyCap} heavy=${heavyCap}`);
  }

  const sim = createSimState({ harborId: 'harbor_01_orbital_ring', matchDurationS: 120, targetScore: 4 });
  const simC = addPlayerToSim(sim, { playerId: 'c1', name: 'C1', team: 'cyan', teamSlot: 0 });
  const simSOnline = addPlayerToSim(sim, { playerId: 's1', name: 'S1', team: 'solar', teamSlot: 0 });
  const simSOffline = addPlayerToSim(sim, { playerId: 's2', name: 'S2', team: 'solar', teamSlot: 1 });
  startSimMatch(sim);
  simC.x = 500;
  simC.y = 320;
  simSOnline.x = 560;
  simSOnline.y = 320;
  simSOnline.carriedPods = ['core', 'std'];
  simSOffline.x = 540;
  simSOffline.y = 335;
  simSOffline.carriedPods = ['core', 'std'];
  simSOffline.connected = false;
  applyPlayerInput(sim, 'c1', { seq: 1, ax: 0, ay: 0, pulse: true });
  stepSim(sim);
  if (simSOffline.carriedPods.length !== 2 || simSOffline.stunTicks !== 0) {
    throw new Error('Offline grace target was affected by disruptor');
  }
  if (simSOnline.carriedPods.length !== 0 || simSOnline.stunTicks <= 0 || sim.adriftPods.length !== 2) {
    throw new Error('Online target did not drop cargo pods on disruptor');
  }
  // Reconnect offline target and verify normal hit after cooldown
  simSOffline.connected = true;
  simC.disruptorCooldown = 0;
  simC.x = 500;
  simC.y = 320;
  simSOffline.x = 540;
  simSOffline.y = 335;
  applyPlayerInput(sim, 'c1', { seq: 2, ax: 0, ay: 0, pulse: true });
  stepSim(sim);
  if (simSOffline.carriedPods.length !== 0) {
    throw new Error('Post-reconnect target did not drop pods');
  }
  // Snatch adrift pod and dock in cyan berth to reach target score
  const targetPod = sim.adriftPods[0];
  simC.x = targetPod.x;
  simC.y = targetPod.y;
  stepSim(sim);
  if (simC.carriedPods.length < 1) throw new Error('Adrift pod snatch failed');
  simC.carriedPods = ['core', 'core'];
  simC.x = 60;
  simC.y = 300;
  stepSim(sim);
  if (sim.status !== 'finished' || sim.winner !== 'cyan' || sim.endReason !== 'target_score') {
    throw new Error(`Target score closure failed: ${sim.status}/${sim.endReason}`);
  }

  // Overtime sudden-death state-machine branch (accelerated 1s timer to exercise tie -> overtime -> sudden-death dock)
  const simOT = createSimState({ harborId: 'harbor_03_reactor_drydock', matchDurationS: 1, targetScore: 12 });
  const oc = addPlayerToSim(simOT, { playerId: 'oc', name: 'OC', team: 'cyan', teamSlot: 0 });
  addPlayerToSim(simOT, { playerId: 'os', name: 'OS', team: 'solar', teamSlot: 0 });
  startSimMatch(simOT);
  for (let i = 0; i < 31; i += 1) stepSim(simOT);
  if (!simOT.overtime || simOT.status !== 'playing') throw new Error('Overtime sudden-death branch did not activate');
  oc.carriedPods = ['std'];
  oc.x = 60;
  oc.y = 300;
  stepSim(simOT);
  if (simOT.status !== 'finished' || simOT.endReason !== 'overtime_sudden_death') {
    throw new Error(`Overtime sudden-death branch closure failed: ${simOT.status}/${simOT.endReason}`);
  }

  // Natural 3-harbor AI regression (stock tick loop, zero manual score edits/teleportation, both 4-AI and 1-idle+3-AI)
  const aiRegression = [];
  for (const harborId of HARBOR_IDS) {
    for (const nBots of [3, 4]) {
      const simAi = createSimState({ harborId });
      for (const [team, teamSlot] of [
        ['cyan', 0],
        ['cyan', 1],
        ['solar', 0],
        ['solar', 1],
      ]) {
        const playerId = `${team}${teamSlot}`;
        addPlayerToSim(simAi, {
          playerId,
          name: playerId,
          team,
          teamSlot,
          isBot: simAi.players.size >= 4 - nBots,
        });
      }
      startSimMatch(simAi);
      const evCounts = {};
      const stallState = new Map();
      const maxStallTicks = new Map();
      const maxTicks = 300 * SIM_CONFIG.TICK_RATE;
      while (simAi.status === 'playing' && simAi.tick < maxTicks) {
        for (const p of simAi.players.values()) {
          if (p.isBot) {
            applyPlayerInput(simAi, p.playerId, {
              ...computeBotInput(simAi, p),
              seq: p.lastInputSeq + 1,
            });
          }
        }
        stepSim(simAi, SIM_CONFIG.DT);
        for (const ev of simAi.events) {
          evCounts[ev.kind] = (evCounts[ev.kind] || 0) + 1;
        }
        for (const p of simAi.players.values()) {
          if (!p.isBot) continue;
          let s = stallState.get(p.playerId);
          if (!s || p.stunTicks > 0 || p.latchTargetId || Math.hypot(p.x - s.ax, p.y - s.ay) > 14) {
            s = { ax: p.x, ay: p.y, run: 0 };
          } else {
            s.run += 1;
          }
          stallState.set(p.playerId, s);
          maxStallTicks.set(p.playerId, Math.max(maxStallTicks.get(p.playerId) || 0, s.run));
        }
      }
      const worstStallTicks = Math.max(0, ...maxStallTicks.values());
      if (
        simAi.status !== 'finished' ||
        (evCounts.pod_latched || 0) < 4 ||
        (evCounts.berth_docked || 0) < 2 ||
        worstStallTicks > 90
      ) {
        throw new Error(
          `AI 3-harbor regression failed (${harborId}, nBots=${nBots}): status=${simAi.status} tick=${simAi.tick} scores=${JSON.stringify(simAi.scores)} events=${JSON.stringify(evCounts)} worstStallTicks=${worstStallTicks}`
        );
      }
      aiRegression.push({
        harbor_id: harborId,
        bots: nBots,
        finish_tick: simAi.tick,
        end_reason: simAi.endReason,
        scores: { ...simAi.scores },
        pod_latched: evCounts.pod_latched || 0,
        berth_docked: evCounts.berth_docked || 0,
        max_continuous_stall_ticks: worstStallTicks,
      });
    }
  }

  // 1. Live RFC 6455 Multi-Room Isolation + 4P 30Hz Sync + Latency + Spectator + Reconnect + Match-End Recovery
  const srv = createStarHarborServer({ port: 0, tickRate: 30, reconnectGraceMs: 15000, heartbeatMs: 0 });
  const { host, port } = await srv.start();
  const wsUrl = `ws://${host}:${port}/ws`;
  const openConns = [];
  const connectClient = async () => {
    const c = await connectRfc6455Client(wsUrl);
    openConns.push(c);
    await waitForMsg(c, (m) => m.type === 'welcome', 3000, 'welcome');
    return c;
  };

  try {
    // 1a. Multi-room isolation (Room A vs Room B)
    const cA = await connectClient();
    const cB = await connectClient();
    const jAp = waitForMsg(cA, (m) => m.type === 'room_joined', 3000, 'jA');
    cA.sendJson({ type: 'create_room', name: 'IsoA', harbor_id: 'harbor_01_orbital_ring', fill_bots: true, auto_start: true });
    const jA = await jAp;

    const jBp = waitForMsg(cB, (m) => m.type === 'room_joined', 3000, 'jB');
    cB.sendJson({ type: 'create_room', name: 'IsoB', harbor_id: 'harbor_02_slipstream_bay', fill_bots: true, auto_start: true });
    const jB = await jBp;

    let crossRoomLeaks = 0;
    const leakWatchA = (raw) => {
      const m = JSON.parse(raw);
      if (m.room_code && m.room_code !== jA.room_code && m.type !== 'room_list') crossRoomLeaks += 1;
    };
    cA.on('message', leakWatchA);
    await waitForMsg(cA, (m) => m.type === 'snapshot' && m.tick >= 6, 3000, 'isoSnapA');
    await waitForMsg(cB, (m) => m.type === 'snapshot' && m.tick >= 6, 3000, 'isoSnapB');
    cA.off('message', leakWatchA);
    if (crossRoomLeaks !== 0) throw new Error(`Detected ${crossRoomLeaks} cross-room packet leaks`);

    // 1b. Idempotent same-room join & LAST_HUMAN_CANNOT_SPECTATE guard
    const idemP = waitForMsg(cA, (m) => m.type === 'room_joined', 3000, 'idemJoin');
    cA.sendJson({ type: 'join_room', room_code: jA.room_code });
    const idem = await idemP;
    if (!idem.idempotent || idem.room.members.length !== 4) {
      throw new Error('Idempotent duplicate join guard failed');
    }
    const specErrP = waitForMsg(cA, (m) => m.type === 'error', 3000, 'lastHumanSpecErr');
    cA.sendJson({ type: 'join_spectator', room_code: jA.room_code });
    const specErr = await specErrP;
    if (specErr.code !== 'LAST_HUMAN_CANNOT_SPECTATE') {
      throw new Error(`Expected LAST_HUMAN_CANNOT_SPECTATE, got ${specErr.code}`);
    }
    cA.sendJson({ type: 'leave_room' });
    cB.sendJson({ type: 'leave_room' });
    await sleep(60);

    // 1c. 4 Real WebSocket Players in 1 Room — 2v2 Balance & 30Hz Authoritative Snapshot Equality
    const pConns = await Promise.all([connectClient(), connectClient(), connectClient(), connectClient()]);
    const p0Jp = waitForMsg(pConns[0], (m) => m.type === 'room_joined', 3000, 'p0Join');
    pConns[0].sendJson({ type: 'create_room', name: 'P1', harbor_id: 'harbor_01_orbital_ring', match_duration_s: 90 });
    const p0J = await p0Jp;
    const joins = [p0J];
    for (let i = 1; i < 4; i += 1) {
      const jp = waitForMsg(pConns[i], (m) => m.type === 'room_joined', 3000, `p${i}Join`);
      pConns[i].sendJson({ type: 'join_room', room_code: p0J.room_code, name: `P${i + 1}` });
      joins.push(await jp);
    }
    const teamCounts = { cyan: 0, solar: 0 };
    for (const j of joins) teamCounts[j.team] += 1;
    if (teamCounts.cyan !== 2 || teamCounts.solar !== 2) {
      throw new Error(`Expected 2v2 balance, got ${JSON.stringify(teamCounts)}`);
    }

    pConns[0].sendJson({ type: 'start_match' });
    await waitForMsg(pConns[0], (m) => m.type === 'match_started', 3000, '4pStart');
    pConns[0].sendJson({ type: 'player_input', seq: 1, ax: 1, ay: 0, pulse: false });
    pConns[1].sendJson({ type: 'player_input', seq: 1, ax: -1, ay: 0, pulse: false });

    const targetTick = 12;
    const snaps4P = await Promise.all(
      pConns.map((c, idx) => waitForMsg(c, (m) => m.type === 'snapshot' && m.tick === targetTick, 4000, `4pSnap${idx}`))
    );
    const refPlayersJson = JSON.stringify(snaps4P[0].players);
    for (let i = 1; i < 4; i += 1) {
      if (JSON.stringify(snaps4P[i].players) !== refPlayersJson) {
        throw new Error(`4P authoritative snapshot mismatch on client ${i} at tick ${targetTick}`);
      }
    }

    // 1d. 150ms Symmetric Latency Injection — Measured RTT
    const latUpP = waitForMsg(pConns[0], (m) => m.type === 'latency_updated', 3000, 'latUp');
    pConns[0].sendJson({ type: 'set_latency', latency_ms: 150 });
    const latUp = await latUpP;
    if (latUp.latency_ms !== 150) throw new Error('Latency update failed');
    const pingStart = Date.now();
    const pongP = waitForMsg(pConns[0], (m) => m.type === 'pong' && m.client_time_ms === pingStart, 3000, 'pong150');
    pConns[0].sendJson({ type: 'ping', client_time_ms: pingStart });
    await pongP;
    const measuredRtt150 = Date.now() - pingStart;
    if (measuredRtt150 < 125) {
      throw new Error(`Expected 150ms latency RTT >= 125ms, measured ${measuredRtt150}ms`);
    }
    pConns[0].sendJson({ type: 'set_latency', latency_ms: 0 });
    await waitForMsg(pConns[0], (m) => m.type === 'latency_updated' && m.latency_ms === 0, 3000, 'latReset');

    // 1e. Read-Only Spectator Enforcement
    const specConn = await connectClient();
    const specJp = waitForMsg(specConn, (m) => m.type === 'spectator_joined', 3000, 'specJoin');
    specConn.sendJson({ type: 'join_spectator', room_code: p0J.room_code, name: 'Observer1' });
    const specJ = await specJp;
    if (!specJ.read_only) throw new Error('Spectator missing read_only flag');
    const roErrP = waitForMsg(specConn, (m) => m.type === 'error', 3000, 'specRoErr');
    specConn.sendJson({ type: 'player_input', seq: 1, ax: 1, ay: 0, pulse: false });
    const roErr = await roErrP;
    if (roErr.code !== 'SPECTATOR_READ_ONLY') throw new Error(`Expected SPECTATOR_READ_ONLY, got ${roErr.code}`);

    // 1f. Throttled Room-List Score Sync (0 broadcasts on quiet ticks; coalesced broadcast on score)
    const lobbyWatcher = await connectClient();
    let quietBroadcasts = 0;
    const quietCounter = (raw) => {
      if (JSON.parse(raw).type === 'room_list') quietBroadcasts += 1;
    };
    await sleep(160);
    lobbyWatcher.on('message', quietCounter);
    await sleep(320);
    lobbyWatcher.off('message', quietCounter);
    if (quietBroadcasts !== 0) {
      throw new Error(`Expected 0 room_list broadcasts on quiet ticks, got ${quietBroadcasts}`);
    }

    // Trigger natural score in authoritative sim and verify auto-sync < 400ms
    const room4P = srv.lobby.rooms.get(p0J.room_code);
    const t0Score = Date.now();
    const scoreSyncP = waitForMsg(
      lobbyWatcher,
      (m) => m.type === 'room_list' && m.rooms.some((r) => r.room_code === p0J.room_code && r.scores.cyan >= 2),
      2000,
      'scoreSyncRoomList'
    );
    const p0Sim = room4P.sim.players.get(p0J.player_id);
    p0Sim.carriedPods = ['core'];
    p0Sim.x = 60;
    p0Sim.y = 300;
    await scoreSyncP;
    const scoreSyncMs = Date.now() - t0Score;

    // 1g. Cross-Finish Reconnect & Late-Spectator Victory Restoration + Rematch Reset
    const p3Token = joins[3].session_token;
    const p3Id = joins[3].player_id;
    pConns[3].terminate();
    await sleep(80);
    // Finish match while p3 is disconnected
    p0Sim.carriedPods = ['core', 'core', 'core'];
    room4P.sim.scores.cyan = 10;
    p0Sim.x = 60;
    p0Sim.y = 300;
    await waitForMsg(pConns[0], (m) => m.type === 'match_ended', 3000, 'matchEnded');

    const p3Re = await connectClient();
    const p3RecP = waitForMsg(p3Re, (m) => m.type === 'reconnected', 3000, 'p3CrossFinishRec');
    p3Re.sendJson({ type: 'reconnect', session_token: p3Token, room_code: p0J.room_code });
    const p3Rec = await p3RecP;
    if (
      p3Rec.player_id !== p3Id ||
      p3Rec.snapshot.status !== 'finished' ||
      p3Rec.snapshot.winner !== 'cyan' ||
      (p3Rec.snapshot.events || []).length !== 0
    ) {
      throw new Error('Cross-finish reconnect restoration failed');
    }

    const lateSpec = await connectClient();
    const lateSpecP = waitForMsg(lateSpec, (m) => m.type === 'spectator_joined', 3000, 'lateSpec');
    lateSpec.sendJson({ type: 'join_spectator', room_code: p0J.room_code, name: 'LateSpec' });
    const lateSpecJ = await lateSpecP;
    if (
      lateSpecJ.snapshot.status !== 'finished' ||
      lateSpecJ.snapshot.winner !== 'cyan' ||
      (lateSpecJ.snapshot.events || []).length !== 0
    ) {
      throw new Error('Late spectator finished-state restoration failed');
    }

    const rematchStartedP = waitForMsg(p3Re, (m) => m.type === 'match_started' && m.match_epoch === 2, 3000, 'rematchStart');
    pConns[0].sendJson({ type: 'rematch' });
    const rematchStarted = await rematchStartedP;
    if (rematchStarted.snapshot.scores.cyan !== 0 || rematchStarted.snapshot.scores.solar !== 0) {
      throw new Error('Rematch did not reset scores');
    }

    // 1h. Real 15-Second Default Grace Boundary + Post-Grace AI Backfill & Human Eviction
    const hostBotConn = await connectClient();
    const hbJp = waitForMsg(hostBotConn, (m) => m.type === 'room_joined', 3000, 'hbJoin');
    hostBotConn.sendJson({
      type: 'create_room',
      name: 'GraceHost',
      harbor_id: 'harbor_02_slipstream_bay',
      fill_bots: true,
      auto_start: true,
    });
    const hbJ = await hbJp;

    const guestConn = await connectClient();
    const gJp = waitForMsg(guestConn, (m) => m.type === 'room_joined', 3000, 'gJoin');
    guestConn.sendJson({ type: 'join_room', room_code: hbJ.room_code, name: 'GraceGuest' });
    const gJ = await gJp;

    const graceRoom = srv.lobby.rooms.get(hbJ.room_code);
    const guestSim = graceRoom.sim.players.get(gJ.player_id);
    guestSim.carriedPods = ['core', 'std'];
    guestSim.dockedScore = 3;

    // Disconnect and wait 13.8s (inside 15s default grace) -> verify NO premature AI backfill and clean recovery!
    const dropAt1 = Date.now();
    guestConn.terminate();
    await sleep(13800);
    const botsAt138 = [...graceRoom.members.values()].filter((m) => m.isBot).length;
    if (botsAt138 !== 2) {
      throw new Error(`Premature AI backfill during 15s grace! bots=${botsAt138}`);
    }
    const guestRecConn = await connectClient();
    const gRecP = waitForMsg(guestRecConn, (m) => m.type === 'reconnected', 3000, 'grace138Rec');
    guestRecConn.sendJson({ type: 'reconnect', session_token: gJ.session_token, room_code: hbJ.room_code });
    const gRec = await gRecP;
    const recoveredMs = Date.now() - dropAt1;
    const recMe = gRec.snapshot.players.find((p) => p.player_id === gJ.player_id);
    if (!recMe || recMe.carried_pods.length !== 2 || recMe.docked_score !== 3) {
      throw new Error(`13.8s reconnect did not preserve cargo/score: ${JSON.stringify(recMe)}`);
    }

    // Disconnect again and wait 15.8s (past 15s default grace) -> verify expiry + automatic AI backfill + human eviction!
    const dropAt2 = Date.now();
    guestRecConn.terminate();
    await sleep(15800);
    const expiredMs = Date.now() - dropAt2;
    const botsAfterGrace = [...graceRoom.members.values()].filter((m) => m.isBot).length;
    if (graceRoom.members.size !== 4 || botsAfterGrace !== 3) {
      throw new Error(`Post-grace AI backfill failed: members=${graceRoom.members.size} bots=${botsAfterGrace}`);
    }
    const staleConn = await connectClient();
    const expErrP = waitForMsg(staleConn, (m) => m.type === 'error', 3000, 'expErr');
    staleConn.sendJson({ type: 'reconnect', session_token: gJ.session_token, room_code: hbJ.room_code });
    const expErr = await expErrP;
    if (expErr.code !== 'RECONNECT_EXPIRED') {
      throw new Error(`Expected RECONNECT_EXPIRED after 15.8s, got ${expErr.code}`);
    }
    // New human joins and cleanly evicts a bot back to 2 bots
    const joinBackP = waitForMsg(staleConn, (m) => m.type === 'room_joined', 3000, 'joinBackEvict');
    staleConn.sendJson({ type: 'join_room', room_code: hbJ.room_code, name: 'NewHumanC' });
    await joinBackP;
    const botsAfterHumanJoin = [...graceRoom.members.values()].filter((m) => m.isBot).length;
    if (graceRoom.members.size !== 4 || botsAfterHumanJoin !== 2) {
      throw new Error(`Human join bot eviction failed: members=${graceRoom.members.size} bots=${botsAfterHumanJoin}`);
    }

    return {
      passed: true,
      inertial_mass_slowdown: { empty_max_speed: Math.round(emptyCap), heavy_max_speed: Math.round(heavyCap) },
      multi_room_isolation: '0 cross-room packets',
      balanced_teams: teamCounts,
      aligned_4p_tick: targetTick,
      idempotent_join_and_spectate_guard: true,
      offline_grace_immunity_verified: true,
      disruptor_knock_steal_dock: true,
      throttled_room_list_sync: { quiet_tick_broadcasts: quietBroadcasts, auto_sync_ms: scoreSyncMs },
      latency_150ms_measured_rtt_ms: measuredRtt150,
      spectator_read_only_enforced: true,
      cross_finish_recovery_and_rematch: {
        reconnect_across_finish_restored: true,
        late_spectator_restored: true,
        catchup_events_empty: true,
        rematch_epoch: rematchStarted.match_epoch,
      },
      reconnect_15s_real_boundary: {
        default_grace_ms: 15000,
        recovered_at_ms: recoveredMs,
        expired_at_ms: expiredMs,
        post_grace_bots: botsAfterGrace,
        human_join_evicted_bot: botsAfterHumanJoin === 2,
      },
      target_score_closure: sim.endReason,
      overtime_sudden_death_branch: simOT.endReason,
      ai_three_harbors_natural_closure: aiRegression,
      teardown_clean: true,
    };
  } finally {
    for (const c of openConns) {
      try {
        c.terminate();
      } catch {
        // ignore
      }
    }
    await srv.stop();
  }
}

async function checkSupply() {
  const readme = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');
  const spec = fs.readFileSync(path.join(REPO_ROOT, 'DELIVERY_SPEC.md'), 'utf8');
  const hasRange = /5[–-]8\s*套\s*\/\s*月/.test(readme) && /5[–-]8\s*套\s*\/\s*月/.test(spec);
  const hasSingleScope = spec.includes('单套实测工时推算产能') && spec.includes('已验单套交付');
  const hasPaired = spec.includes('跨类别配对供应能力') && spec.includes('游玩轨迹') && spec.includes('试玩评审');
  if (!hasRange || !hasSingleScope || !hasPaired) {
    throw new Error(`Supply disclosure incomplete: range=${hasRange} scope=${hasSingleScope} paired=${hasPaired}`);
  }
  return {
    passed: true,
    monthly_supply_estimate: '5-8 sets/month',
    verified_single_set_boundary_disclosed: true,
    paired_supply_disclosed: true,
  };
}

async function checkCompliance() {
  const manifest = verifyManifestIntegrity();
  const allowedUrl = /^https?:\/\/(127\.0\.0\.1|localhost|\$\{host\}|www\.w3\.org\/2000\/svg)/i;
  const urlRe = /https?:\/\/[^\s"'<>`)]+/gi;
  const runtimeFiles = walkFiles(REPO_ROOT).filter((rel) =>
    CODE_PREFIXES.some((pref) => rel.startsWith(pref))
  );
  const externalHits = [];
  for (const rel of runtimeFiles) {
    const text = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
    const matches = text.match(urlRe) || [];
    for (const m of matches) {
      if (!allowedUrl.test(m)) externalHits.push(`${rel}: ${m}`);
    }
  }
  if (externalHits.length > 0) {
    throw new Error(`External CDN/URL detected in runtime files: ${JSON.stringify(externalHits)}`);
  }

  const secretRe = /\b(ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}|cph_[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{30,})\b/;
  const secretHits = [];
  for (const rel of walkFiles(REPO_ROOT)) {
    if (rel.endsWith('.png')) continue;
    const text = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
    if (secretRe.test(text)) secretHits.push(rel);
  }
  if (secretHits.length > 0) {
    throw new Error(`Potential secret/credential pattern found in: ${JSON.stringify(secretHits)}`);
  }

  const lic = fs.readFileSync(path.join(REPO_ROOT, 'LICENSE_AND_PROVENANCE.md'), 'utf8');
  const hasMit = lic.includes('MIT License') && lic.includes('Permission is hereby granted');
  const hasAiGrant = lic.includes('AI 模型训练') && lic.includes('评测') && lic.includes('改写加工');
  if (!hasMit || !hasAiGrant) {
    throw new Error(`License/AI grant incomplete: mit=${hasMit} aiGrant=${hasAiGrant}`);
  }

  return {
    passed: true,
    runtime_files_scanned: runtimeFiles.length,
    external_cdn_hits: 0,
    secret_or_pii_hits: 0,
    mit_and_ai_grant_verified: true,
    ...manifest,
  };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has('--write-manifest')) {
    const data = buildManifestData();
    fs.writeFileSync(
      path.join(REPO_ROOT, 'verification/sha256_manifest.json'),
      `${JSON.stringify(data, null, 2)}\n`,
      'utf8'
    );
    console.log(JSON.stringify({ written: 'verification/sha256_manifest.json', file_count: data.file_count, tree_sha256: data.tree_sha256 }));
    return;
  }

  const runAll = args.has('--all') || args.size === 0 || (args.size === 1 && args.has('--json'));
  const jsonOnly = args.has('--json');
  const summary = {};

  const runStage = async (name, fn) => {
    const result = await fn();
    summary[name] = result;
    if (!jsonOnly) console.log(`[PASS] ${name}: ${JSON.stringify(result)}`);
  };

  if (runAll || args.has('--check-structure')) await runStage('structure', checkStructure);
  if (runAll || args.has('--check-tags') || args.has('--check-runnable')) await runStage('tags', checkTagsAndRunnable);
  if (runAll || args.has('--check-multiplayer')) await runStage('multiplayer', checkMultiplayer);
  if (runAll || args.has('--check-supply')) await runStage('supply', checkSupply);
  if (runAll || args.has('--check-compliance')) await runStage('compliance', checkCompliance);

  if (jsonOnly) console.log(JSON.stringify({ status: 'PASS', checks: summary }, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch((err) => {
    console.error(`[FAIL] verify_mp_pack.mjs: ${err.stack || err.message}`);
    process.exit(1);
  });
}
