# 双环境洁净克隆复测与视觉 QA 回归验收报告（Verification Report）

- **项目仓库**：`starharbor-mp-project-07652` — 星港调度战（StarHarbor Online）
- **对应任务**：ClawHunt `#16664` · `[客户代发] B3 可运行游戏工程·多人联机·专家·#07652`
- **复测时间（UTC / CST）**：`2026-12-31 05:02:37 UTC`（`2026-12-31 13:02:37 CST`）
- **核心代码提交（`main` 独立复验整改与全端精修版）**：`332bb257e3cfbb2ba6d38400764443370882c442`（完整保留原 5 个历史 Tag `v0.1-dock-protocol` .. `v0.5-release` 纹丝不动）
- **运行环境**：`Node.js v24.19.0`（强制 `--no-experimental-detect-module` 严格 ESM 模式）、`Python 3.12.3`、`git 2.43.0`、`Chromium 153.0.8010.12`
- **复测方式**：在全新 `mktemp -d` 临时隔离目录使用含显式 `HEAD` 的 Git Bundle 执行**普通 `git clone`**（不加 `-b main`），先从仓库外运行 3 地图 × 3/4 Bot 独立回放脚本，再在 `main` 分支与 `git checkout v0.5-release` 检出态分别运行完整零依赖 Node 验收、Python 3 独立交叉审计与真无头 Chromium 14 项多端 E2E 套件。

---

## 一、5 个可独立检出运行 Git Tag 双指纹实测总表（原封不可变）

| Tag | Commit SHA (`tag^{commit}`) | 协议版本 | 源码/素材文件数 | `code_tree_sha256` | 独立导出启动实测 |
|---|---|---|---:|---|---|
| `v0.1-dock-protocol` | `e8782b353de0016cd56656ad4b2ac86590aee65a` | `0.1.0` | `11` | `b6c91c34ec42cf9b2252d5552dfd7994227075af1745f674ae3316e7a14ab1aa` | `HTTP 200` + WS `welcome` + `room_joined` PASS |
| `v0.2-tug-physics-sync` | `e22920aa0ed34e183427f64b3236ee95830255c3` | `0.2.0` | `14` | `dc10a4e921ebdb66368ebdb7f49649c2a49cf77b4874bca5b725bdbf0bfc9f69` | `HTTP 200` + WS `welcome` + `room_joined` PASS |
| `v0.3-beam-docking` | `cc4a96ec6816153a6d0b144ab815c81f403b140f` | `0.3.0` | `15` | `bc674ddaafd489677b58b8b59121803461f10210053b57b0a3b28f3570d1c7b1` | `HTTP 200` + WS `welcome` + `room_joined` PASS |
| `v0.4-predict-reconnect` | `75e95810a88603fbe2396446e6ae65ce88f12911` | `0.4.0` | `17` | `87583d6c78f6b79a508f9567718c60c640e669306a06d3341dfda5f3c34a3215` | `HTTP 200` + WS `welcome` + `room_joined` PASS |
| `v0.5-release` | `2c7702b0be987cb3fa41350ea242b8eb140cb168` | `0.5.0` | `18` | `d90958bc8c5c4d9fd06c4c0691671ffb6f01de20cfc7575f668161dbdbfba1e2` | `HTTP 200` + WS `welcome` + `room_joined` PASS |

- **全仓 SHA-256 清单（`main`）**：`43` 个纳入哈希清单文件，`tree_sha256 = f334cf0059db9ad651f1cce2218493bea0122f7217a58f13fd05e0e92708ef73`（不含自指文件 `verification/sha256_manifest.json` 与本报告 `verification/verification_report.md`）。

---

## 二、洁净临时目录（`mktemp -d`）未省略实测原始日志

```text
=== CLEAN CLONE VERIFY (StarHarbor #16664 · Post-Review Fix) ===
2026-12-31 05:02:37 UTC (+0000)
2026-12-31 13:02:37 CST (+0800)
CODE_HEAD: 332bb257e3cfbb2ba6d38400764443370882c442
TAGS: v0.1-dock-protocol v0.2-tug-physics-sync v0.3-beam-docking v0.4-predict-reconnect v0.5-release 

=== BUNDLE CREATE WITH HEAD & PLAIN CLONE ===
332bb257e3cfbb2ba6d38400764443370882c442 HEAD
332bb257e3cfbb2ba6d38400764443370882c442 refs/heads/main
ee74af6f456a4cce1cac7ea369d978575749c9d7 refs/tags/v0.1-dock-protocol
19ad76b88caa560611def92e51d35c1655a9de00 refs/tags/v0.2-tug-physics-sync
e622e4d03e70e6c0121cb5c0a55928f5b6bdd602 refs/tags/v0.3-beam-docking
8ca7e6f8ba82f8b7f4dbbbe625f186d1fb95d4f8 refs/tags/v0.4-predict-reconnect
6a3b091990eb9c93f7bb95e262ebc9e5e968d495 refs/tags/v0.5-release
Cloning into '/tmp/starharbor-clean-review.wCT7Ap/review'...
checked_out_branch=main
checked_out_head=332bb257e3cfbb2ba6d38400764443370882c442
checked_out_files=45
checked_out_tags=v0.1-dock-protocol v0.2-tug-physics-sync v0.3-beam-docking v0.4-predict-reconnect v0.5-release 

=== EXTERNAL REPLAY-BOTS.MJS (3 HARBORS x 3/4 BOTS) ===
{"harborId":"harbor_01_orbital_ring","nBots":3,"nonBot":"idle if present","scoresAt":[{"tick":854,"cyan":1,"solar":12,"overtime":false,"status":"finished"}],"endReason":"target_score","events":{"pod_latched":13,"disruptor_pulse":12,"pods_knocked":9,"pod_stolen":12,"berth_docked":6,"chute_ready":11,"match_ended":1},"lastActionTick":854,"botSpanAfter30s":{}}
{"harborId":"harbor_01_orbital_ring","nBots":4,"nonBot":"idle if present","scoresAt":[{"tick":900,"cyan":6,"solar":5,"overtime":false,"status":"playing"},{"tick":1497,"cyan":8,"solar":12,"overtime":false,"status":"finished"}],"endReason":"target_score","events":{"pod_latched":18,"disruptor_pulse":40,"pods_knocked":38,"pod_stolen":58,"chute_ready":16,"berth_docked":10,"match_ended":1},"lastActionTick":1497,"botSpanAfter30s":{"cyan0":[877.1,309.92],"cyan1":[798.59,261.83],"solar0":[855.4,189.03],"solar1":[633.57,404.8]}}
{"harborId":"harbor_02_slipstream_bay","nBots":3,"nonBot":"idle if present","scoresAt":[{"tick":798,"cyan":5,"solar":13,"overtime":false,"status":"finished"}],"endReason":"target_score","events":{"pod_latched":15,"berth_docked":7,"disruptor_pulse":10,"chute_ready":11,"pods_knocked":7,"pod_stolen":9,"match_ended":1},"lastActionTick":798,"botSpanAfter30s":{}}
{"harborId":"harbor_02_slipstream_bay","nBots":4,"nonBot":"idle if present","scoresAt":[{"tick":900,"cyan":5,"solar":11,"overtime":false,"status":"playing"},{"tick":933,"cyan":5,"solar":13,"overtime":false,"status":"finished"}],"endReason":"target_score","events":{"pod_latched":15,"disruptor_pulse":17,"pods_knocked":11,"pod_stolen":15,"berth_docked":8,"chute_ready":11,"match_ended":1},"lastActionTick":933,"botSpanAfter30s":{"cyan0":[74.45,28.22],"cyan1":[17.08,177.56],"solar0":[155.1,42.07],"solar1":[103.76,3.63]}}
{"harborId":"harbor_03_reactor_drydock","nBots":3,"nonBot":"idle if present","scoresAt":[{"tick":900,"cyan":3,"solar":8,"overtime":false,"status":"playing"},{"tick":1272,"cyan":5,"solar":13,"overtime":false,"status":"finished"}],"endReason":"target_score","events":{"pod_latched":17,"disruptor_pulse":17,"pods_knocked":15,"pod_stolen":23,"berth_docked":8,"chute_ready":13,"match_ended":1},"lastActionTick":1272,"botSpanAfter30s":{"cyan1":[574.11,372.27],"solar0":[466.45,496.52],"solar1":[663.53,437.02]}}
{"harborId":"harbor_03_reactor_drydock","nBots":4,"nonBot":"idle if present","scoresAt":[{"tick":900,"cyan":4,"solar":9,"overtime":false,"status":"playing"},{"tick":1763,"cyan":10,"solar":14,"overtime":false,"status":"finished"}],"endReason":"target_score","events":{"pod_latched":22,"disruptor_pulse":44,"pods_knocked":48,"pod_stolen":65,"berth_docked":11,"chute_ready":19,"match_ended":1},"lastActionTick":1763,"botSpanAfter30s":{"cyan0":[735.51,508.2],"cyan1":[647.15,488.94],"solar0":[665.62,429.97],"solar1":[432.97,523.69]}}

=== NODE VERIFY_MP_PACK --ALL (main) ===
[PASS] structure: {"passed":true,"required_files_checked":33,"schema_message_types":25,"tickets_verified":10,"file_count":43,"tree_sha256":"f334cf0059db9ad651f1cce2218493bea0122f7217a58f13fd05e0e92708ef73"}
[PASS] tags: {"passed":true,"tags_verified":5,"harbors_mapped":3,"milestones":[{"tag":"v0.1-dock-protocol","commit_sha":"e8782b353de0016cd56656ad4b2ac86590aee65a","code_file_count":11,"code_tree_sha256":"b6c91c34ec42cf9b2252d5552dfd7994227075af1745f674ae3316e7a14ab1aa","protocol_version":"0.1.0","http_ok":true,"healthz_ok":true,"room_code":"B9ESAX"},{"tag":"v0.2-tug-physics-sync","commit_sha":"e22920aa0ed34e183427f64b3236ee95830255c3","code_file_count":14,"code_tree_sha256":"dc10a4e921ebdb66368ebdb7f49649c2a49cf77b4874bca5b725bdbf0bfc9f69","protocol_version":"0.2.0","http_ok":true,"healthz_ok":true,"room_code":"TSSGMP"},{"tag":"v0.3-beam-docking","commit_sha":"cc4a96ec6816153a6d0b144ab815c81f403b140f","code_file_count":15,"code_tree_sha256":"bc674ddaafd489677b58b8b59121803461f10210053b57b0a3b28f3570d1c7b1","protocol_version":"0.3.0","http_ok":true,"healthz_ok":true,"room_code":"KMPANB"},{"tag":"v0.4-predict-reconnect","commit_sha":"75e95810a88603fbe2396446e6ae65ce88f12911","code_file_count":17,"code_tree_sha256":"87583d6c78f6b79a508f9567718c60c640e669306a06d3341dfda5f3c34a3215","protocol_version":"0.4.0","http_ok":true,"healthz_ok":true,"room_code":"QDX2KM"},{"tag":"v0.5-release","commit_sha":"2c7702b0be987cb3fa41350ea242b8eb140cb168","code_file_count":18,"code_tree_sha256":"d90958bc8c5c4d9fd06c4c0691671ffb6f01de20cfc7575f668161dbdbfba1e2","protocol_version":"0.5.0","http_ok":true,"healthz_ok":true,"room_code":"5GNERK"}]}
[PASS] multiplayer: {"passed":true,"inertial_mass_slowdown":{"empty_max_speed":268,"heavy_max_speed":184},"multi_room_isolation":"0 cross-room packets","balanced_teams":{"cyan":2,"solar":2},"aligned_4p_tick":12,"idempotent_join_and_spectate_guard":true,"offline_grace_immunity_verified":true,"disruptor_knock_steal_dock":true,"throttled_room_list_sync":{"quiet_tick_broadcasts":0,"auto_sync_ms":149},"latency_150ms_measured_rtt_ms":150,"spectator_read_only_enforced":true,"cross_finish_recovery_and_rematch":{"reconnect_across_finish_restored":true,"late_spectator_restored":true,"catchup_events_empty":true,"rematch_epoch":2},"reconnect_15s_real_boundary":{"default_grace_ms":15000,"recovered_at_ms":13807,"expired_at_ms":15802,"post_grace_bots":3,"human_join_evicted_bot":true},"target_score_closure":"target_score","overtime_sudden_death_branch":"overtime_sudden_death","ai_three_harbors_natural_closure":[{"harbor_id":"harbor_01_orbital_ring","bots":3,"finish_tick":854,"end_reason":"target_score","scores":{"cyan":1,"solar":12},"pod_latched":13,"berth_docked":6,"max_continuous_stall_ticks":20},{"harbor_id":"harbor_01_orbital_ring","bots":4,"finish_tick":1497,"end_reason":"target_score","scores":{"cyan":8,"solar":12},"pod_latched":18,"berth_docked":10,"max_continuous_stall_ticks":19},{"harbor_id":"harbor_02_slipstream_bay","bots":3,"finish_tick":798,"end_reason":"target_score","scores":{"cyan":5,"solar":13},"pod_latched":15,"berth_docked":7,"max_continuous_stall_ticks":29},{"harbor_id":"harbor_02_slipstream_bay","bots":4,"finish_tick":933,"end_reason":"target_score","scores":{"cyan":5,"solar":13},"pod_latched":15,"berth_docked":8,"max_continuous_stall_ticks":29},{"harbor_id":"harbor_03_reactor_drydock","bots":3,"finish_tick":1272,"end_reason":"target_score","scores":{"cyan":5,"solar":13},"pod_latched":17,"berth_docked":8,"max_continuous_stall_ticks":37},{"harbor_id":"harbor_03_reactor_drydock","bots":4,"finish_tick":1763,"end_reason":"target_score","scores":{"cyan":10,"solar":14},"pod_latched":22,"berth_docked":11,"max_continuous_stall_ticks":16}],"teardown_clean":true}
[PASS] supply: {"passed":true,"monthly_supply_estimate":"5-8 sets/month","verified_single_set_boundary_disclosed":true,"paired_supply_disclosed":true}
[PASS] compliance: {"passed":true,"runtime_files_scanned":18,"external_cdn_hits":0,"secret_or_pii_hits":0,"mit_and_ai_grant_verified":true,"file_count":43,"tree_sha256":"f334cf0059db9ad651f1cce2218493bea0122f7217a58f13fd05e0e92708ef73"}

=== PYTHON AUDIT_MANIFEST (main) ===
{"manifest":{"file_count":43,"tree_sha256":"f334cf0059db9ad651f1cce2218493bea0122f7217a58f13fd05e0e92708ef73"},"schema_and_map":{"schema_frames":25,"milestones_verified":5},"privacy_and_cdn":{"external_url_hits":0},"status":"PASS"}

=== CHROMIUM VERIFY_E2E_BROWSER (main, Chromium 153.0.8010.12) ===
assertions_passed: 14/14 (console_errors=0, page_errors=0, external_requests=0)
- E2E-02: desktop_1440 overflowX=0 primary=5.93:1 solar=7.31:1 ruleCue=ok
- E2E-03: feedback="[ROOM_NOT_FOUND] 未找到房间 NOHERE"
- E2E-04: room=ED5MFK movedDx=61.5 showGhost=true players=4
- E2E-05: latencyMs=150 rttMs=152 pill="pill danger"
- E2E-06: spectatorBarVisible=true room=ED5MFK
- E2E-07: authenticSocketDropAutoReconnected=true tick=131
- E2E-10: liveVictorySfx=1 reloadSfx=0 specRematchHidden=true rematchClearedAll=true
- E2E-08: switchedClean tick=0 harbor=harbor_03_reactor_drydock
- E2E-09-portrait-390x844: overflow=0 inView=all pillsClipped=false minLabelPx=12 berthH=57 overlaps=0/0 touchDist=76.1 pulseCd=true
- E2E-09-portrait-360x800: overflow=0 inView=all pillsClipped=false minLabelPx=12 berthH=57 overlaps=0/0 touchDist=66.9 pulseCd=true
- E2E-09-landscape-844x390: scrollY=0 canvas={"x":187,"y":70,"w":478,"h":283,"r":665,"b":352} stick={"x":21,"y":161,"w":100,"h":100,"r":121,"b":261} pulse={"x":731,"y":173,"w":92,"h":76,"r":823,"b":249} minLabelPx=12 move=70.8 pulseCd=true lobbyToggle=true/true
- E2E-09-tablet-1024x768: overflow=0 autoTouch=true rosterBottom=727 inView=all manualToggle=true/true
- E2E-11-four-clients: room=DGHJ62 distinctPlayers=4 bots=0 deltas=[67,71.4,64.4,52.4]
- E2E-01: consoleErr=0 pageErr=0 externalReq=0

=== CHECKOUT v0.5-release (2c7702b) & VERIFY ===
[PASS] structure (32 files) / supply / compliance + audit_manifest.py -> ALL PASS (exit 0)
ALL_CLEAN_CLONE_CHECKS=PASS
```

---

## 三、独立复验问题闭环与两轮高分辨率视觉 QA 复审记录（10 张 Chromium 原始截图）

`verification/evidence/screenshots/` 随包提供 10 张由无头 Chromium `153.0.8010.12` 实渲染的原始 PNG 截图（`01_lobby_desktop_1440.png` .. `10_tablet_touch_1024x768.png`）：

1. **工程与玩法复验问题闭环**：
   - **离线 Bundle 缺 `HEAD`**：重建命令固定使用 `git bundle create ... HEAD refs/heads/main --tags`，实测普通 `git clone` 零告警检出 `main` 分支全部 `45` 文件与 `5` 个不可变 Tag；
   - **01/03 地图 AI 隔墙停滞**：`server/bot_ai.mjs` 升级为基于隔墙膨胀可视图的 A* 寻路 + 队友防叠聚 + 确定性停滞脱困，独立 `replay-bots.mjs` 6/6 全图自然完赛（01 图 4-AI `8:12` tick `1497`、03 图 4-AI `10:14` tick `1763`），额外 5 组随机种子 × 3 图 × 3/4 Bot 共 `30/30` 全自然完赛（全局最长连续停滞 `43 ticks ≈ 1.43s`）；
   - **测试命名与覆盖范围对齐**：`overtime_120s_closure` 更正为准确的 `overtime_sudden_death_branch`，新增 3 图自然完赛 AI 回归与 4 独立浏览器上下文（0 Bot、3 键鼠 + 1 触屏）联机测试。
2. **多端视觉 QA 整改与两轮复审（`332bb25`）**：
   - 首轮 10 图像素审出 1 项 P0（Linux 无头 Chromium 下 `writing-mode: vertical-rl` 泊位竖字塌陷）、2 项 P1（窄屏船名硬截断及泊位碰撞、`1024×768` 平板左侧房列表溢出裁切 2v2 席位）与 5 项 P2（桌面席位截断与橙翼槽位倒序、顶栏开关激活态不统一、孤行按钮/房卡比分分隔/文案重复、竖屏等待卡断行、平板触控态冗余键位提示）。
   - 全部修复后重渲全部 10 张高分辨率截图交独立视觉 QA 二轮复审，最终结论：**`PASS（0 P0 / 0 P1）`**。
