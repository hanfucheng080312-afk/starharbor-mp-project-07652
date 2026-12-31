# 双环境洁净克隆复测与视觉 QA 回归验收报告（Verification Report）

- **项目仓库**：`starharbor-mp-project-07652` — 星港调度战（StarHarbor Online）（公开仓库：https://github.com/hanfucheng080312-afk/starharbor-mp-project-07652）
- **对应任务**：ClawHunt `#16664` · `[客户代发] B3 可运行游戏工程·多人联机·专家·#07652`
- **复测时间（UTC / CST）**：`2026-12-31 05:37:37 UTC`（`2026-12-31 13:37:37 CST`）
- **核心代码提交（`main` 二次独立复验闭环版）**：`18971c0f6504ecf5cee04fe084979a703d426e75`（完整保留原 5 个不可变历史 Tag `v0.1-dock-protocol` .. `v0.5-release` 纹丝不动；发布前仅于文档层填入公开仓库 URL、同步 `DELIVERY_SPEC.md` `15 项断言` 描述并刷新 `sha256_manifest.json`，零运行时与测试代码改动）
- **运行环境**：`Node.js v24.19.0`（强制 `--no-experimental-detect-module` 严格 ESM 模式）、`Python 3.12.3`、`git 2.43.0`、`Chromium 153.0.8010.12`
- **复测范围与版本口径**：在全新 `mktemp -d` 临时隔离目录使用含显式 `HEAD` 的 Git Bundle 执行**普通 `git clone`**（不加 `-b main`），按版本分别实测验证：**`main` 浏览器套件 `15/15` 全绿**（含 Node `--all` 5 组与 Python 交叉审计）；**历史标签 `v0.5-release`（`2c7702b`）自带浏览器套件 `11/11` 全绿**（含其自身结构/合规/Python 审计）；**5 个历史标签（`v0.1`–`v0.5`）另行逐版 `git archive` 导出启动实测全绿**。

---

## 一、5 个可独立检出运行 Git Tag 双指纹实测总表（原封不可变）

| Tag | Commit SHA (`tag^{commit}`) | 协议版本 | 源码/素材文件数 | `code_tree_sha256` | 独立导出启动实测 |
|---|---|---|---:|---|---|
| `v0.1-dock-protocol` | `e8782b353de0016cd56656ad4b2ac86590aee65a` | `0.1.0` | `11` | `b6c91c34ec42cf9b2252d5552dfd7994227075af1745f674ae3316e7a14ab1aa` | `HTTP 200` + WS `welcome` + `room_joined` PASS |
| `v0.2-tug-physics-sync` | `e22920aa0ed34e183427f64b3236ee95830255c3` | `0.2.0` | `14` | `dc10a4e921ebdb66368ebdb7f49649c2a49cf77b4874bca5b725bdbf0bfc9f69` | `HTTP 200` + WS `welcome` + `room_joined` PASS |
| `v0.3-beam-docking` | `cc4a96ec6816153a6d0b144ab815c81f403b140f` | `0.3.0` | `15` | `bc674ddaafd489677b58b8b59121803461f10210053b57b0a3b28f3570d1c7b1` | `HTTP 200` + WS `welcome` + `room_joined` PASS |
| `v0.4-predict-reconnect` | `75e95810a88603fbe2396446e6ae65ce88f12911` | `0.4.0` | `17` | `87583d6c78f6b79a508f9567718c60c640e669306a06d3341dfda5f3c34a3215` | `HTTP 200` + WS `welcome` + `room_joined` PASS |
| `v0.5-release` | `2c7702b0be987cb3fa41350ea242b8eb140cb168` | `0.5.0` | `18` | `d90958bc8c5c4d9fd06c4c0691671ffb6f01de20cfc7575f668161dbdbfba1e2` | `HTTP 200` + WS `welcome` + `room_joined` PASS |

- **全仓 SHA-256 清单（`main` 最终发布态）**：`45` 个纳入哈希清单文件，`tree_sha256 = b654b063245dd4de108e54d32ae429876931b172632c1c566a6a804c33162ce1`（不含自指文件 `verification/sha256_manifest.json` 与本报告 `verification/verification_report.md`，全仓共 `47` 文件；下方代码提交 `18971c0` 洁净复测时的前置文档树指纹为 `0ff034cb9a244a6eb8525a25ccba3fb3bcd43eb1aff15daea046f11f6543c8d9`，发布态仅更新 `README.md` 公开仓库链接与 `DELIVERY_SPEC.md` 15 项断言字样）。

---

## 二、洁净临时目录（`mktemp -d`）未省略实测原始日志

```text
=== CLEAN CLONE VERIFY (StarHarbor #16664 · Post-Review-2 Fix) ===
2026-12-31 05:37:37 UTC (+0000)
2026-12-31 13:37:37 CST (+0800)
CODE_HEAD: 18971c0f6504ecf5cee04fe084979a703d426e75
TAGS: v0.1-dock-protocol v0.2-tug-physics-sync v0.3-beam-docking v0.4-predict-reconnect v0.5-release 

=== BUNDLE CREATE WITH HEAD & PLAIN CLONE ===
18971c0f6504ecf5cee04fe084979a703d426e75 HEAD
18971c0f6504ecf5cee04fe084979a703d426e75 refs/heads/main
ee74af6f456a4cce1cac7ea369d978575749c9d7 refs/tags/v0.1-dock-protocol
19ad76b88caa560611def92e51d35c1655a9de00 refs/tags/v0.2-tug-physics-sync
e622e4d03e70e6c0121cb5c0a55928f5b6bdd602 refs/tags/v0.3-beam-docking
8ca7e6f8ba82f8b7f4dbbbe625f186d1fb95d4f8 refs/tags/v0.4-predict-reconnect
6a3b091990eb9c93f7bb95e262ebc9e5e968d495 refs/tags/v0.5-release
Cloning into '/tmp/starharbor-clean-r2.NSvowj/review'...
checked_out_branch=main
checked_out_head=18971c0f6504ecf5cee04fe084979a703d426e75
checked_out_files=47
checked_out_tags=v0.1-dock-protocol v0.2-tug-physics-sync v0.3-beam-docking v0.4-predict-reconnect v0.5-release 

=== NODE VERIFY_MP_PACK --ALL (main) ===
[PASS] structure: {"passed":true,"required_files_checked":33,"schema_message_types":25,"tickets_verified":10,"file_count":45,"tree_sha256":"0ff034cb9a244a6eb8525a25ccba3fb3bcd43eb1aff15daea046f11f6543c8d9"}
[PASS] tags: {"passed":true,"tags_verified":5,"harbors_mapped":3,"milestones":[{"tag":"v0.1-dock-protocol","commit_sha":"e8782b353de0016cd56656ad4b2ac86590aee65a","code_file_count":11,"code_tree_sha256":"b6c91c34ec42cf9b2252d5552dfd7994227075af1745f674ae3316e7a14ab1aa","protocol_version":"0.1.0","http_ok":true,"healthz_ok":true,"room_code":"B3U6AY"},{"tag":"v0.2-tug-physics-sync","commit_sha":"e22920aa0ed34e183427f64b3236ee95830255c3","code_file_count":14,"code_tree_sha256":"dc10a4e921ebdb66368ebdb7f49649c2a49cf77b4874bca5b725bdbf0bfc9f69","protocol_version":"0.2.0","http_ok":true,"healthz_ok":true,"room_code":"LDSM6F"},{"tag":"v0.3-beam-docking","commit_sha":"cc4a96ec6816153a6d0b144ab815c81f403b140f","code_file_count":15,"code_tree_sha256":"bc674ddaafd489677b58b8b59121803461f10210053b57b0a3b28f3570d1c7b1","protocol_version":"0.3.0","http_ok":true,"healthz_ok":true,"room_code":"DWXR9L"},{"tag":"v0.4-predict-reconnect","commit_sha":"75e95810a88603fbe2396446e6ae65ce88f12911","code_file_count":17,"code_tree_sha256":"87583d6c78f6b79a508f9567718c60c640e669306a06d3341dfda5f3c34a3215","protocol_version":"0.4.0","http_ok":true,"healthz_ok":true,"room_code":"XQRTWB"},{"tag":"v0.5-release","commit_sha":"2c7702b0be987cb3fa41350ea242b8eb140cb168","code_file_count":18,"code_tree_sha256":"d90958bc8c5c4d9fd06c4c0691671ffb6f01de20cfc7575f668161dbdbfba1e2","protocol_version":"0.5.0","http_ok":true,"healthz_ok":true,"room_code":"ED498F"}]}
[PASS] multiplayer: {"passed":true,"inertial_mass_slowdown":{"empty_max_speed":268,"heavy_max_speed":184},"multi_room_isolation":"0 cross-room packets","balanced_teams":{"cyan":2,"solar":2},"aligned_4p_tick":12,"idempotent_join_and_spectate_guard":true,"offline_grace_immunity_verified":true,"disruptor_knock_steal_dock":true,"throttled_room_list_sync":{"quiet_tick_broadcasts":0,"auto_sync_ms":137},"latency_150ms_measured_rtt_ms":151,"spectator_read_only_enforced":true,"cross_finish_recovery_and_rematch":{"reconnect_across_finish_restored":true,"late_spectator_restored":true,"catchup_events_empty":true,"rematch_epoch":2},"reconnect_15s_real_boundary":{"default_grace_ms":15000,"recovered_at_ms":13807,"expired_at_ms":15802,"post_grace_bots":3,"human_join_evicted_bot":true},"target_score_closure":"target_score","overtime_sudden_death_branch":"overtime_sudden_death","ai_three_harbors_natural_closure":[{"harbor_id":"harbor_01_orbital_ring","bots":3,"finish_tick":854,"end_reason":"target_score","scores":{"cyan":1,"solar":12},"pod_latched":13,"berth_docked":6,"max_continuous_stall_ticks":20},{"harbor_id":"harbor_01_orbital_ring","bots":4,"finish_tick":1497,"end_reason":"target_score","scores":{"cyan":8,"solar":12},"pod_latched":18,"berth_docked":10,"max_continuous_stall_ticks":19},{"harbor_id":"harbor_02_slipstream_bay","bots":3,"finish_tick":798,"end_reason":"target_score","scores":{"cyan":5,"solar":13},"pod_latched":15,"berth_docked":7,"max_continuous_stall_ticks":29},{"harbor_id":"harbor_02_slipstream_bay","bots":4,"finish_tick":933,"end_reason":"target_score","scores":{"cyan":5,"solar":13},"pod_latched":15,"berth_docked":8,"max_continuous_stall_ticks":29},{"harbor_id":"harbor_03_reactor_drydock","bots":3,"finish_tick":1272,"end_reason":"target_score","scores":{"cyan":5,"solar":13},"pod_latched":17,"berth_docked":8,"max_continuous_stall_ticks":37},{"harbor_id":"harbor_03_reactor_drydock","bots":4,"finish_tick":1763,"end_reason":"target_score","scores":{"cyan":10,"solar":14},"pod_latched":22,"berth_docked":11,"max_continuous_stall_ticks":16}],"teardown_clean":true}
[PASS] supply: {"passed":true,"monthly_supply_estimate":"5-8 sets/month","verified_single_set_boundary_disclosed":true,"paired_supply_disclosed":true}
[PASS] compliance: {"passed":true,"runtime_files_scanned":18,"external_cdn_hits":0,"secret_or_pii_hits":0,"mit_and_ai_grant_verified":true,"file_count":45,"tree_sha256":"0ff034cb9a244a6eb8525a25ccba3fb3bcd43eb1aff15daea046f11f6543c8d9"}

=== PYTHON AUDIT_MANIFEST (main) ===
{"manifest":{"file_count":45,"tree_sha256":"0ff034cb9a244a6eb8525a25ccba3fb3bcd43eb1aff15daea046f11f6543c8d9"},"schema_and_map":{"schema_frames":25,"milestones_verified":5},"privacy_and_cdn":{"external_url_hits":0},"status":"PASS"}

=== CHROMIUM VERIFY_E2E_BROWSER (main, 15/15 assertions, Chromium 153.0.8010.12) ===
assertions_passed: 15/15 (console_errors=0, page_errors=0, external_requests=0)
- E2E-02: desktop_1440 overflowX=0 primary=5.93:1 solar=7.31:1 ruleCue=ok
- E2E-03: feedback="[ROOM_NOT_FOUND] 未找到房间 NOHERE"
- E2E-04: room=KZ7SGM movedDx=61.5 showGhost=true players=4
- E2E-05: latencyMs=150 rttMs=152 pill="pill danger"
- E2E-06: spectatorBarVisible=true room=KZ7SGM
- E2E-07: authenticSocketDropAutoReconnected=true tick=140
- E2E-10: liveVictorySfx=1 reloadSfx=0 specRematchHidden=true rematchClearedAll=true
- E2E-08: switchedClean tick=0 harbor=harbor_03_reactor_drydock
- E2E-09-portrait-390x844: overflow=0 aspect=1.69 inView=all pillsClipped=false minLabelPx=12 berthH=57 overlaps=0/0 touchDist=50.5 pulseCd=true touchEv=["touch:touchStick","touch:touchPulseBtn"]
- E2E-09-portrait-360x800: overflow=0 aspect=1.68 inView=all pillsClipped=false minLabelPx=12 berthH=57 overlaps=0/0 touchDist=46.1 pulseCd=true touchEv=["touch:touchStick","touch:touchPulseBtn"]
- E2E-09-landscape-844x390: scrollY=0 aspect=1.69 canvas={"x":189,"y":71,"w":474,"h":280,"r":663,"b":351} stick={"x":21,"y":161,"w":100,"h":100,"r":121,"b":261} pulse={"x":731,"y":173,"w":92,"h":76,"r":823,"b":249} minLabelPx=12 move=48.1 pulseCd=true touchEv=["touch:touchStick","touch:touchPulseBtn"] lobbyToggle=true/true
- E2E-09-landscape-matrix: cliff520to521DeltaPx=1 cases=[{"size":"960x520","aspect":1.69,"stickY":226,"lobbyR":943,"clipped":0,"pass":true},{"size":"960x521","aspect":1.69,"stickY":227,"lobbyR":943,"clipped":0,"pass":true},{"size":"960x540","aspect":1.69,"stickY":236,"lobbyR":943,"clipped":0,"pass":true},{"size":"900x600","aspect":1.69,"stickY":266,"lobbyR":883,"clipped":0,"pass":true},{"size":"1024x600","aspect":1.69,"stickY":266,"lobbyR":1007,"clipped":0,"pass":true},{"size":"640x360","aspect":1.69,"stickY":154,"lobbyR":623,"clipped":0,"pass":true},{"size":"600x360","aspect":1.69,"stickY":154,"lobbyR":583,"clipped":0,"pass":true},{"size":"568x320","aspect":1.69,"stickY":134,"lobbyR":551,"clipped":0,"pass":true}]
- E2E-09-tablet-1024x768: overflow=0 topbarH=52 aspect=1.69 autoTouch=true rosterBottom=697 move=44.5 touchEv=["touch:touchStick","touch:touchPulseBtn"] manualToggle=true/true
- E2E-11-four-clients: room=XLM6R3 distinctPlayers=4 bots=0 deltas=[81.1,74.4,74.4,75.3]
- E2E-01: consoleErr=0 pageErr=0 externalReq=0

=== CHECKOUT v0.5-release (2c7702b0be987cb3fa41350ea242b8eb140cb168) & VERIFY OWN SUITE (11/11) ===
[PASS] structure (32 files, tree_sha256=4264261469e7fbc901208079fc139ca278132ef1e95f6c30fd7cf405bec74325) / supply / compliance
[PASS] audit_manifest.py (32 files, 25 schema frames, 5 milestones, 0 external urls)
[PASS] verify_e2e_browser.mjs (v0.5-release own suite): 11/11 PASS (consoleErr=0, pageErr=0, externalReq=0)
ALL_CLEAN_CLONE_CHECKS=PASS
```

---

## 三、两轮独立复验问题闭环与高分辨率视觉 QA 复审记录（12 张 Chromium 原始截图）

`verification/evidence/screenshots/` 随包提供 12 张由无头 Chromium `153.0.8010.12` 实渲染的原始 PNG 截图（`01_lobby_desktop_1440.png` .. `12_narrow_landscape_568x320.png`）：

1. **一轮独立复验问题闭环（`332bb25`）**：
   - 离线 Bundle 补齐 `HEAD`（普通 `git clone` 零告警检出 `main` 与 5 个原 Tag）；
   - `server/bot_ai.mjs` 升级为隔墙膨胀可视图 A* 寻路 + 队友防叠聚 + 确定性停滞脱困，三图 × 3/4 Bot 及多组随机种子全自然完赛无停滞；
   - 独立 CSS 像素标签层（`>=12 CSS px`、显式纵向汉字栈与防重叠错位）、常驻得分引导与 4 独立浏览器真联机 E2E。
2. **二轮独立复验与像素级视觉 QA 闭环（`18971c0`）**：
   - **消除 `520→521px` 横屏高度断崖**：以确定性高度预算函数 `computeResponsiveMode()` + `syncFlankingArenaSize()` 取代固定 `max-height: 520px` 媒体查询，实测 `960×520`（`stickY=226`）→ `960×521`（`stickY=227`）跳变降至 **`1px`**，`960×540`、`900×600`、`1024×600` 全部首屏左右分置且零滚动；
   - **窄横屏顶栏分级优先收口与精确 `1080:640` 比例**：`<=820px` / `<=720px` / `<=640px` 依次隐藏次要状态与品牌标，保证比分、音效、触控与大厅按钮在 `640×360`、`600×360`、`568×320` 全程严格落于 `[0, vw]` 且零重叠；精确拟合内框尺寸使全部 11 组桌面/平板/横竖屏视口实测画布宽高比稳定保持 `1.68–1.69`（理想 `1080/640 = 1.6875`）；
   - **真实双指多点触控回归、结算层防穿透与 `1024×768` 侧栏齐平**：E2E 升级为 CDP `Input.dispatchTouchEvent` 同时按住摇杆与点击脉冲并校验 `pointerType=touch`；结算遮罩开启时同步淡化底层标签防文字碰撞；`1024×768` 顶栏收口单行（`52px`）、房列表精确齐平 2 张整卡高度且 2×2 席位双行等高（`rosterBottom=697px <= 768px`）。
   - **独立视觉 QA 像素终检**：覆盖 `1440×900`、`1280×800`、`1024×768`、`960×540`、`844×390`（对战与结算）、`568×320`、`390×844`，终审结论 **`PASS（0 P0 / 0 P1）`**。
