---
name: rigor-modes
source: https://github.com/Donchitos/Claude-Code-Game-Studios/blob/main/README.md (Configuration) + .claude/docs/automation-modes.md
license: MIT
copyright: Copyright (c) 2026 Donchitos
fetched: 2026-12-10
handling: 摘录上游关键原文段落（逐字，见引文块）+ 本项目移植裁决；非逐字全文。上游 `effects-map.md` 为 authoring spec，运行时不读，本文件自足。
---

# 流程重量档位（rigor）与自动化档位（automation）

## 0. 为什么有这一章

主理人最常见的失效不是「漏做门禁」，而是**流程过重**：在写第一行游戏代码前堆出一摞文档，把「可追溯性」误当成「更好的游戏」。

上游 CCGS 做过一次实测（原文逐字）：

> ### Does studio mode produce games, or documents?
>
> A fair question, and the answer is a measurement. Games were built from one
> brief at different `modes.rigor` levels, and the documents each wrote
> **before its first line of game code** were counted. The lightest and the
> heaviest:
>
> | `modes.rigor` | Docs before first line of game code | Time |
> |---|---:|---:|
> | `minimal` | **1** (the one-page brief) | 0 min |
> | `standard` | 30 | 58 min |
>
> All of them produced a running, tested game. Two blind reviewers and a human
> playtest then ranked the `standard` build **last** — the extra 29 documents
> bought traceability, not a better game. That is why the light path is the
> default.

**本工作室采信这个结论**：加文档必须先证明它改变判定，否则就是仪式。不设「文档数」KPI，不把产出文档当作进度。

---

## 1. 两个正交维度，禁止混为一谈

这是最容易被误用的地方。上游 `Configuration` 原文明确把它们分开：

> `modes.automation` (how often the AI pauses to ask before it acts) sits
> outside rigor and is likewise personally overridable.

| 维度 | 取值 | 控制什么 | 作用域 | 谁定 |
|---|---|---|---|---|
| **`rigor`（流程重量）** | `minimal` / `standard` / `full` | 要交哪些设计基线、文档密度、证据详略、任务粒度、评审深度 | **团队级**，全项目共享 | 主理人在 Phase 1 与用户确认后定，写入设计基线 |
| **`automation`（自动化）** | `collaborative` / `guided` / `autonomous` | AI 在行动前多久问一次人 | **个人级**，可局部覆盖 | 每个协作者自己定，不影响 rigor |

**红线**：不得用 automation 档位去降低 rigor（`autonomous` 不等于 `minimal`），也不得用 rigor 档位去跳过该问用户的问题（`full` 不等于「凡事都要问」）。两者互不推导。

---

## 2. rigor 三档：六个旋钮

上游原文：

> The one question that matters most is **`modes.rigor`** — `minimal`, `standard`,
> or `full`. It's a single front door over six separate knobs (`workflow` —
> which GDD sections are required, `docs.density`, `qa.level`,
> `story_granularity`, `review_mode` — how many director agents review your work,
> and `team.size`), so `/start` asks it once instead of six times:
>
> - **`minimal`** (default) — the light path. No GDDs required, terse docs, minimal QA evidence, solo review.
> - **`standard`** — 5 required GDD sections, balanced doc depth, standard QA evidence, lean review.
> - **`full`** — all 8 GDD sections, thorough docs, full QA evidence on every story type, full director review.

### 2.1 本项目映射（六个旋钮 → 我们的已有概念）

| 上游旋钮 | 本项目对应物 | minimal | standard | full |
|---|---|---|---|---|
| `workflow`（必交 GDD 章节） | Phase 3 设计基线（`docs/merge-game/` 契约真源） | 一页 brief + 可测验收条件，不写 GDD | 核心基线：玩法闭环 + 数值口径 + 接口契约 + 可测试性矩阵 | 全量基线 + 每个 AC 的测试位映射 + 版本/迁移契约 |
| `docs.density` | 文档密度 | 只记裁决与边界，**不记过程** | 关键裁决留证 + 证据路径 | 逐条留证，含失败/否决记录 |
| `qa.level` | **证据详略**（见 §3 红线：不是「是否测试」） | 门禁结论行 + 退出码 | + REPORT_JSON + 失败证据原文 | + 独立复核报告 + 负测计数 + 真机记录 |
| `story_granularity` | Phase 4 任务粒度 | 一个功能一个任务 | 按模块拆，含文件所有权 | 原子任务 + 显式 DAG + reviewers |
| `review_mode` | 评审深度（我们**没有**多个 director） | 主理人自检 | 主理人 + QA 提前介入看可测试性 | 主理人 + QA 逐条对 AC |
| `team.size` | 本任务实际调度人数（团队固定 9 人，不裁人） | 1~2 人直调 | 2~4 人按单 Agent 路由表 | 按 Workflow A/B/C/D 全流程调度 |

**默认：`minimal`。** 与上游一致——不是因为「大家都这么做」，而是因为本项目的失败模式是文档堆积与流程空转（真机欠账至今未清），不是文档不足。

### 2.2 档位必须**开工前**定

rigor 在 Phase 1 随 PRD 一起定，写进设计基线。**事后调档 = 补文档表演**，不算数。中途发现档位不够用，走显式升档并记录理由，不许悄悄加要求。

---

## 3. 三条不可降红线（本项目追加，优先于上游档位）

上游 minimal 原文说「automated tests are waived」。**本工作室不照搬这一条。** 理由：上游豁免测试是因为重档「到可运行代码的成本更高且无更好结果」；而本项目的证伪测试早已脚本化（`scripts/audit-*.mjs`），边际成本接近零，豁免它们省不了什么，只损失防假绿能力。

因此，任何档位（含 minimal）都不得降低以下三条：

1. **QA 独立签发权**。`studio-qa` 不归属任何开发 Agent，不接受主理人或开发者的总结代答。档位只调证据详略，不调「谁有权下结论」。
2. **证伪测试必备**。只用「全绿通过数」报门禁是禁止的；必须同时报变异/负测结果与存活数。门禁恒绿可能只是门禁松——这一条在 P1/P2/P3 已被反复实证（每轮都有变异存活被 QA 抓出）。
3. **headless ≠ 真机，夹具路径 ≠ 玩家路径**。任何档位都不得把 headless 结果说成真机验收，不得把「已部署」说成「已验收通过」。

上游在同处其实与我们同向，可作交叉印证（原文逐字）：

> ### It runs the game and looks at it
>
> A passing test says nothing about a menu drawn off-screen, so a story that
> changes anything the player sees is not closed until the game has been
> launched, observed, and a screenshot retained in `production/qa/evidence/`.
> A parse check is not a run. This holds at every rigor level, including
> `minimal`, where automated tests are waived but the look is not.

---

## 4. 两个逃生舱（避免「一个档位管全局」）

上游原文：

> Two escape hatches keep one setting from being a blunt instrument.
> **`system_overrides`** holds a single system to a higher standard than the rest
> of the project — your combat system gets the full treatment while everything
> else stays light. **`testing.strict`** sets, per test type (logic, integration,
> visual, UI, config), whether missing evidence blocks a story or merely warns.

本项目落地：

### 4.1 `system_overrides`（单系统提级）

允许**整个项目 minimal，但某个系统 full**。本项目已知必须提级的系统：

| 系统 | 提级到 | 理由 |
|---|---|---|
| 支付 / Stars 结算 | `full` | G5 支付合规门禁是硬项，证据不可省（`monetization.md`） |
| 经济数值改动 | `standard` 起 | AP-128、R-003 都证明数值口径差一级就是不同结论；必须独立复算 |
| 真机玩法理解度 | `full` | C1~C6 至今未测，属于**未清偿欠账**，不是「可以轻」的区域 |
| 存档迁移 | `standard` 起 | 写错即丢档（`economy-migration.md`） |

其余（视觉微调、文案、图标）走 minimal 即可。

### 4.2 `testing.strict`（缺证据：阻塞还是警告）

按测试类型逐项声明，而不是笼统「严格/宽松」：

| 类型 | 本项目默认 | 说明 |
|---|---|---|
| logic / config | 阻塞 | 门禁脚本化，缺证据即 FAIL |
| integration | 阻塞 | 同上 |
| visual / UI | **视项目阶段** | 视觉重制期阻塞；稳定期可降为警告，但必须在基线里写明 |

**作用**：这条机制本可避免 G5 口径张力——56 号把 C1~C6 降为参考（警告），70 号后加 9 条真机 AC（阻塞），两者冲突且降级文本未覆盖后加项。若当时有显式 `testing.strict` 表，作用域会一目了然。

**边界**：这是**防复发的方法论**，不是对 56 / 78 / 81 / 89 号既有裁决的追改。主理人不得借本章替 QA 改写 G5 结论；张力未裁决就是未裁决（见 `quality-gates.md` §10）。

---

## 5. automation 三模式（与 rigor 正交）

上游原文表格（逐字）：

| Mode | Speed | Control | What changes |
|------|-------|---------|--------------|
| `collaborative` | Slowest | Full — every decision is the user's | Default. Q→O→D→Draft→Approval strictly followed. |
| `guided` | Balanced | High — major decisions are the user's, minor ones proceed automatically | AI states recommendation and proceeds for minor decisions. AskUserQuestion reserved for major decisions. |
| `autonomous` | Fastest | Low — AI decides, logs, and proceeds | No AskUserQuestion (except `automation_always_ask` categories). All decisions logged. |

**本项目默认 `collaborative`**，与上游一致。 Guided / autonomous 可用，但必须满足：

1. **`automation_always_ask` 默认三类不可省**：`scope_changes`（砍功能/改验收）、`file_deletions`、`schema_changes`。即使 autonomous 也要问。
2. **门禁结果永远要人看过**。上游把 `gate-check` 列为豁免 skill，永远 collaborative：

   > `gate-check` | Results must be reviewed — a gate verdict without acknowledgement defeats the purpose

   对应本项目：`studio-qa` 的 PASS/FAIL/BLOCKED 必须回传主理人与用户，不得由 autonomous 模式自行消费掉。这是「QA 唯一签发权」在 automation 层的镜像。
3. **问题被跳过 ≠ 答案**。上游原文：

   > A question that comes back **skipped, dismissed or empty is not an answer**, in every mode and on every tool.

   关掉提问框、headless 全跳过、选了但没选任何项——都不得当作用户已同意。停在原地或按保守值处理，并写明。

---

## 6. 自查（主理人开工前 60 秒）

- [ ] 本任务的 `rigor` 已定，且是**开工前**定的，写进了设计基线
- [ ] `automation` 与 `rigor` 没有互相推导
- [ ] 有没有系统需要 `system_overrides` 提级？（支付 / 数值 / 真机 / 存档迁移）
- [ ] `testing.strict` 表里，哪些缺证据是阻塞、哪些是警告，写明了吗
- [ ] 三条红线在本档位下仍成立吗（QA 独立 / 变异负测 / headless≠真机）
- [ ] 准备写的文档，能改变哪个判定？答不上来就不写

---

## 7. 一句话总结

> 档位调的是**证据详略与流程步骤**，不是**判定权与证伪纪律**。
> 少写 29 份文档可以；少跑一个变异、少问一次用户、少上一台真机，不可以。
