# 素材来源、原创溯源与 AI 训练/评测授权声明（LICENSE & PROVENANCE）

- **项目名称**：星港调度战（StarHarbor Online）Node 原生 RFC 6455 WebSocket 4P 权威同步货柜抢运联机工程与 5 阶段 Git 演进包
- **仓库标识**：`starharbor-mp-project-07652`
- **对应任务**：ClawHunt `#16664` · `[客户代发] B3 可运行游戏工程·多人联机·专家·#07652`
- **声明日期**：2026-12-31

---

## 一、明确书面授权条款（覆盖 AI 模型训练、评测与改写加工）

本公开仓库及其全部 5 个 Git 历史里程碑（`v0.1-dock-protocol` 至 `v0.5-release`）与 `main` 发布分支中的全部交付内容——包括但不限于权威联机服务端代码（`server/`）、客户端预测与渲染代码（`client/`）、前后端共享惯性物理与常量模块（`shared/`）、原创程序化矢量素材（`assets/`）、WebAudio 合成音效逻辑、联机协议规范与工单 `TICKET-01..10`（`design_docs/`）、自动化校验套件与实测截图证据（`verification/`）及全部说明文档——均在 **MIT License** 下发布，并在此向委托方、平台方及其授权合作方作出如下明确、不可撤销的书面授权：

1. **允许用于 AI 模型训练与微调**：授权将本仓库全部源码、Git 演进提交历史（commit diff 与多阶段 tag）、协议 JSON Schema、设计草案、工单与测试套件用于大语言模型、代码生成模型、多智能体软件工程系统及游戏开发/评测模型的预训练、监督微调（SFT）、强化学习（RL/RLVR）、蒸馏与评测基准建设。
2. **允许自由改写、改编与二次加工**：授权对代码注入缺陷或变更需求以构造代码修复、联机同步排障与特性演进评测题、重构模块结构、翻译文档、转换数据集格式或基于本工程派生录制游玩轨迹与试玩评审材料，无需另行征得作者同意。
3. **全球、永久、免版税、不可撤销**：上述覆盖 AI 模型训练、评测与改写加工的许可在适用法律允许的最大范围内为全球性、永久性、免版税且不可撤销的授权。

### MIT License

```text
MIT License

Copyright (c) 2026 StarHarbor Online Author (ClawHunt Task #16664 / Scenario #07652)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 二、逐文件原创溯源台账

本仓库全部源码、矢量图形、合成音效算法、设计文档与自动化校验套件 **100% 由本方在本单内独立原创编写与生成**，零第三方商业游戏资产、零闭源联机 SDK、零外部 CDN 资源、零第三方 npm/pip 运行时依赖。

| 路径 | 类别 | 原创来源与生成方式 | 第三方许可 / 运行时边界 |
|---|---|---|---|
| `README.md`、`DELIVERY_SPEC.md`、`LICENSE_AND_PROVENANCE.md`、`package.json` | 交付文档与包清单 | 本单原创编写 | 无第三方依赖 |
| `assets/emblem_cyan.svg`、`emblem_solar.svg`、`cargo_pod.svg`、`harbor_blueprint.svg` | 矢量美术与星港蓝图 | 本单手工/程序化原创绘制（纯 SVG 几何图形） | 零第三方图标库或外部图床 |
| `shared/constants.mjs`、`shared/physics.mjs` | 共享常量与 2D 惯性拖船物理核 | 本单原创编写（纯 ES2022） | 无第三方依赖 |
| `server/ws_rfc6455.mjs` | RFC 6455 WebSocket 传输层 | 本单依据 IETF RFC 6455 公开标准从零原创实现 | 仅调用 Node.js 20+ 原生内置模块 |
| `server/room_sim.mjs`、`server/bot_ai.mjs`、`server/room_lobby.mjs`、`server/server.mjs` | 权威联机服务端与 9 向避障 AI Bot | 本单原创编写 | 仅调用 Node.js 20+ 原生内置模块 |
| `client/index.html`、`client/styles/starharbor.css` | 大厅、观战、延迟注入与响应式样式 | 本单原创编写（系统字体栈，零外链字体） | 零外部 CDN |
| `client/src/prediction.js`、`renderer.js`、`sfx.js`、`touch_controls.js`、`app.js` | 客户端预测、Canvas 2D 渲染、WebAudio 合成与触控 | 本单原创编写（纯浏览器原生 API） | 零外部库 / 零商业音频样本 |
| `design_docs/01..07` | 协议草案、状态机、平衡表、25 帧 JSON Schema、`TICKET-01..10` 与版本场景双指纹表 | 本单原创编写并从真实 Git 仓库计算指纹 | 无第三方内容 |
| `verification/verify_mp_pack.mjs`、`verification/audit_manifest.py` | 自动化验收与 Python 独立交叉审计套件 | 本单原创编写 | 仅使用 Node.js 20+ / Python 3 标准库 + `git` |
| `verification/verify_e2e_browser.mjs`、`verification/evidence/*` | 真浏览器多标签 E2E 脚本与实渲截图证据 | 本单原创脚本在本地无头 Chromium 实时渲染本仓库生成 | Chromium/Playwright 仅作外部测试运行器，非仓库内嵌代码 |
| `verification/sha256_manifest.json`、`verification/verification_report.md` | 完整性哈希清单与洁净复测日志 | 由校验套件实测生成 | 无第三方内容 |

---

## 三、合规、脱敏与透明边界声明

1. **零商业侵权与零受限第三方素材**：不含任何商业游戏逆向代码、商业贴图/音频、网络爬取素材或未授权开源抄袭内容。
2. **零真实生产数据、有效凭据与个人隐私（PII）**：全仓代码、Git 提交历史、测试代号及日志均不含真实姓名、手机号、个人邮箱、生产 IP、API Key、密钥或真实玩家隐私；所有 `session_token` 均在运行时经 `crypto.randomBytes(16)` 临时生成且仅驻留内存。
3. **零外部网络资源依赖**：`client/`、`assets/`、`shared/` 与 `server/` 不含任何外域 `http://` 或 `https://` 资源请求（JSON Schema 仅在元字段 `$schema` 声明标准 URI），支持完全断网离线运行。
4. **合成与自动化验证边界披露**：`verification/verify_mp_pack.mjs` 与 `verification/verify_e2e_browser.mjs` 中的 4 路并发实测与多标签页浏览器测试为自动化本地环回与 AI Bot 驱动验证，用于证明协议、权威惯性同步、重连、延迟对账与结算闭环可 100% 复现，不冒充公网大规模真实玩家压测统计。
