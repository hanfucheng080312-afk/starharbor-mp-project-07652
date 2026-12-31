# 双环境洁净克隆复测与视觉 QA 回归验收报告（Verification Report）

- **项目仓库**：`starharbor-mp-project-07652` — 星港调度战（StarHarbor Online）
- **对应任务**：ClawHunt `#16664` · `[客户代发] B3 可运行游戏工程·多人联机·专家·#07652`
- **复测时间（UTC / CST）**：`2026-12-31 04:30:14 UTC`（`2026-12-31 12:30:14 CST`）
- **核心代码提交（`main` 视觉 QA 精修与证据锚定版）**：`804470aba7c949de611032d470b95a1a1f6abdb7`（完整保留原 5 个历史 Tag `v0.1-dock-protocol` .. `v0.5-release` 纹丝不动）
- **运行环境**：`Node.js v24.19.0`（强制 `--no-experimental-detect-module` 严格 ESM 模式）、`Python 3.12.3`、`git 2.43.0`、`Chromium 153.0.8010.12`
- **复测方式**：在全新 `mktemp -d` 临时隔离目录执行 `git clone --tags` 洁净克隆，分别在 `main` 分支与 `git checkout v0.5-release` 检出态运行全套零依赖 Node 验收、Python 3 独立交叉审计与真无头 Chromium 多端 E2E 套件。

---

## 一、5 个可独立检出运行 Git Tag 双指纹实测总表（原封不可变）

| Tag | Commit SHA (`tag^{commit}`) | 协议版本 | 源码/素材文件数 | `code_tree_sha256` | 独立导出启动实测 |
|---|---|---|---:|---|---|
| `v0.1-dock-protocol` | `e8782b353de0016cd56656ad4b2ac86590aee65a` | `0.1.0` | `11` | `b6c91c34ec42cf9b2252d5552dfd7994227075af1745f674ae3316e7a14ab1aa` | `HTTP 200` + WS `welcome` + `room_joined` PASS |
| `v0.2-tug-physics-sync` | `e22920aa0ed34e183427f64b3236ee95830255c3` | `0.2.0` | `14` | `dc10a4e921ebdb66368ebdb7f49649c2a49cf77b4874bca5b725bdbf0bfc9f69` | `HTTP 200` + WS `welcome` + `room_joined` PASS |
| `v0.3-beam-docking` | `cc4a96ec6816153a6d0b144ab815c81f403b140f` | `0.3.0` | `15` | `bc674ddaafd489677b58b8b59121803461f10210053b57b0a3b28f3570d1c7b1` | `HTTP 200` + WS `welcome` + `room_joined` PASS |
| `v0.4-predict-reconnect` | `75e95810a88603fbe2396446e6ae65ce88f12911` | `0.4.0` | `17` | `87583d6c78f6b79a508f9567718c60c640e669306a06d3341dfda5f3c34a3215` | `HTTP 200` + WS `welcome` + `room_joined` PASS |
| `v0.5-release` | `2c7702b0be987cb3fa41350ea242b8eb140cb168` | `0.5.0` | `18` | `d90958bc8c5c4d9fd06c4c0691671ffb6f01de20cfc7575f668161dbdbfba1e2` | `HTTP 200` + WS `welcome` + `room_joined` PASS |

- **全仓 SHA-256 清单（`main`）**：`41` 个纳入哈希清单文件，`tree_sha256 = fa582257a9baad04948e7132228dfd275b7e099b88dc3e505d8f2c66020fd6ca`（不含自指文件 `verification/sha256_manifest.json` 与本报告 `verification/verification_report.md`）。

---

## 二、洁净临时目录（`mktemp -d`）实测原始摘录

```text
=== CLEAN CLONE VERIFY (StarHarbor #16664) ===
2026-12-31 04:30:14 UTC (+0000)
2026-12-31 12:30:14 CST (+0800)
HEAD: 804470aba7c949de611032d470b95a1a1f6abdb7
Tags: v0.1-dock-protocol v0.2-tug-physics-sync v0.3-beam-docking v0.4-predict-reconnect v0.5-release

=== NODE VERIFY_MP_PACK --ALL (main) ===
[PASS] structure: {"passed":true,"required_files_checked":33,"schema_message_types":25,"tickets_verified":10,"file_count":41,"tree_sha256":"fa582257a9baad04948e7132228dfd275b7e099b88dc3e505d8f2c66020fd6ca"}
[PASS] tags: {"passed":true,"tags_verified":5,"harbors_mapped":3,...}
[PASS] multiplayer: {"passed":true,"inertial_mass_slowdown":{"empty_max_speed":268,"heavy_max_speed":184},"multi_room_isolation":"0 cross-room packets","balanced_teams":{"cyan":2,"solar":2},"aligned_4p_tick":12,"idempotent_join_and_spectate_guard":true,"offline_grace_immunity_verified":true,"disruptor_knock_steal_dock":true,"throttled_room_list_sync":{"quiet_tick_broadcasts":0,"auto_sync_ms":147},"latency_150ms_measured_rtt_ms":152,"spectator_read_only_enforced":true,"cross_finish_recovery_and_rematch":{"reconnect_across_finish_restored":true,"late_spectator_restored":true,"catchup_events_empty":true,"rematch_epoch":2},"reconnect_15s_real_boundary":{"default_grace_ms":15000,"recovered_at_ms":13809,"expired_at_ms":15800,"post_grace_bots":3,"human_join_evicted_bot":true},"target_score_closure":"target_score","overtime_120s_closure":"overtime_sudden_death","teardown_clean":true}
[PASS] supply: {"passed":true,"monthly_supply_estimate":"5-8 sets/month","verified_single_set_boundary_disclosed":true,"paired_supply_disclosed":true}
[PASS] compliance: {"passed":true,"runtime_files_scanned":18,"external_cdn_hits":0,"secret_or_pii_hits":0,"mit_and_ai_grant_verified":true,"file_count":41,"tree_sha256":"fa582257a9baad04948e7132228dfd275b7e099b88dc3e505d8f2c66020fd6ca"}

=== PYTHON AUDIT_MANIFEST (main) ===
{"manifest":{"file_count":41,"tree_sha256":"fa582257a9baad04948e7132228dfd275b7e099b88dc3e505d8f2c66020fd6ca"},"schema_and_map":{"schema_frames":25,"milestones_verified":5},"privacy_and_cdn":{"external_url_hits":0},"status":"PASS"}

=== CHROMIUM VERIFY_E2E_BROWSER (main, Chromium 153.0.8010.12) ===
assertions_passed: 11/11
- E2E-02: desktop_1440 overflowX=0 primary=5.93:1 solar=7.31:1
- E2E-03: feedback="[ROOM_NOT_FOUND] 未找到房间 NOHERE"
- E2E-04: room=ESS8HZ movedDx=70.9 showGhost=true players=4
- E2E-05: latencyMs=150 rttMs=154 pill="pill danger"
- E2E-06: spectatorBarVisible=true room=ESS8HZ
- E2E-07: authenticSocketDropAutoReconnected=true tick=137
- E2E-10: liveVictorySfx=1 reloadSfx=0 specRematchHidden=true rematchClearedAll=true
- E2E-08: switchedClean tick=0 harbor=harbor_03_reactor_drydock
- E2E-09-390x844: lobbyOverflow=0 quickBtnB=319 matchOverflow=0 touchDock=true dockB=529
- E2E-09-360x800: lobbyOverflow=0 quickBtnB=319 matchOverflow=0 touchDock=true dockB=511
- E2E-01: consoleErr=0 pageErr=0 externalReq=0

=== CHECKOUT v0.5-release (2c7702b) & VERIFY ===
[PASS] structure (32 files) / tags (5/5) / supply / compliance + audit_manifest.py -> ALL PASS (exit 0)
```

---

## 三、独立视觉 QA 两轮复核记录（8 张 Chromium 原始截图）

`verification/evidence/screenshots/` 随包提供 8 张由无头 Chromium `153.0.8010.12` 实渲染的原始 PNG 截图（`01_lobby_desktop_1440.png`、`02_match_4p_ghost_active.png`、`03_latency_150ms_rtt.png`、`04_spectator_mode_1280.png`、`05_reconnect_banner.png`、`06_mobile_390x844.png`、`07_ui_error_feedback_1440.png`、`08_mobile_lobby_390x844.png`）：

- **首轮视觉审计**：检出 1 项 P0（390px 窄屏画布铭牌与横躺泊位字号偏小）、4 项 P1（战斗飘字与铭牌重叠、1280×800 叠横幅时侧栏第 4 席位被裁切、断线横幅与顶栏状态胶囊语义冲突、参战按钮对比度偏低）与 5 项 P2（双层尾焰强度、房卡中文跨行断词、大厅等待遮罩透明度、移动端顶栏单行化、观战提示与空席位文案）。
- **整改与二轮高分辨率复核（`804470a`）**：全部 10 项问题逐一修复并重新在真实 Chromium 下渲染 8 张截图复审，最终结论：**`PASS（0 P0 / 0 P1）`**。
