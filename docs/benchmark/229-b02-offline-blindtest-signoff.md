# 229 — B02 离线盲测：能力分判定与对外口径签发

> 签发人：qa-falsifier（独立验证工程师，不属任何开发 Agent）
> 性质：**基于 #4 / #7 归档证据的独立判定与对外口径固化**；不是 B02 能力通过签发，不是真机/玩家体验验收。
> 证据基线①：`skills/miniapp-game-dev/benchmark/runs/b02-r2-verify/`（runId `b02-subject-2`，单次真离线 L2-replay，node v20.18.1 / linux x64 / seed 42 / network=offline）。
> 证据基线②：`skills/miniapp-game-dev/benchmark/runs/b02-live-repeat/`（repeat.json md5=`80543d7d98169283b4ce8e2e79e7fa6a`，50 样本 L1-live 真离线执行，node v20.18.1 容器 / --network none；由 l1-producer #7 产出、qa-repeat-audit 独立核验 6/6 PASS、变异/负测 2/2 被抓，判定「真实执行可靠性观测、可签发、无假证据」）。
> 对外状态：**BLOCKED**（未解除，见 §2）。50 种子重复性已补齐（见 §1②），但真机 G5/G6 与真人体验仍 pending，不足以解除 BLOCKED。
> 本报告为新文档；不修改 225 / 226 / 227 / 228 任何已签发历史文档与其中锁定的 md5。本次为就地更新本报告（qa-falsifier 自撰），旧版 md5 `394b9a2d0737d906d79b006ecf60d253` 仅作时点追溯。

---

## 0. 复核方法与边界（第三方可复算）

本次签发**未重跑容器**（#4 / #7 已完成真离线全链），而是对归档证据做只读内部一致性复核，确认结论与归档自洽、且第三方可据路径独立复算。

- 复核脚本（临时 `.probe-qa-arch-check.mjs` / `.probe-qa-repeat-check.mjs`，用完即删）直接调用 `lib/bench.mjs` 的生产者函数对归档重算，输出退出码 0：
  - 【基线① L2-replay】`sumTrace` → `ok=true, calls=13, tokens=19990, lines=14`；规范化字节哈希 `20ccbc1118d22f25b38d1b1391e561e01e8e307fd6f7f0471dea0873c9459192`，与 `record.json` 及 `trace-seal.json` 均 `OK`；`verifyTraceChain` → `chainValid=true, lines=14, errors=0`；`record.calls/tokens` 与 `usageCrossCheck` 均与 trace 求和 `OK`（即 #5 修复所针对的「顶层求和自洽」在归档产物上成立）；`scorecheck.json` → `verdict=PASS`，13 项 check，`nonPass=0`。
  - 【基线② L1-live 50 样本】`repeat.json` 实测 `n=50, verdicts 全 PASS(50/50), failedSamples=0, passRate=1, variance=0, modeStability=stable`；逐样本对 `trace.jsonl` 重算：`verifyTraceChain.chainValid=true` 50/50、`sumTrace` 求和与声明一致（sumMismatch=[]）；detail 事件 400 条全互异（distinct=400，排除复制假证据）；第三方 `bench-score --task B02` 抽样样本[0]/[49] 均 exit=0/PASS/13 check。
- 复算命令（工作根 `.../miniapp-game-dev`）：
  - 基线①：`node skills/miniapp-game-dev/scripts/bench-score.mjs --record <.../b02-r2-verify/record.json> --task B02`，trace 旁车文件同目录，判定器可独立完成 trace-integrity 重算。
  - 基线②：逐样本 `node skills/miniapp-game-dev/scripts/bench-score.mjs --record <.../b02-live-repeat/samples/<runId>/live-out/record.json> --task B02`；各样本 `live-out/scorecheck-thirdparty.json` 已存第三方复算结果（PASS/13 check/violations=[]）。详见 §4。
- 边界：本报告只判定「归档证据是否支撑其宣称的三类结果」与「对外口径」；不重新执行隐藏用例、变异或真机测试；不改判定器、判定口径、hidden/**、历史文档。50 种子为只读复核其**归档证据**，未亲自重跑容器（容器实跑属 l1-producer #7 / qa-repeat-audit 核验职责，见 §1② 限制条款）。

---

## 1. 三类结果严格分列

三类结果互不替代。机器可验证能力的 PASS **不得**外推为执行可靠性分布，更**不得**外推为主观体验达标。

### ① 机器可验证能力（Machine-verifiable capability）

单次真离线 replay 的机器可证事实（证据均见 §4）：

| 项 | 结果 | 归档证据 |
|---|---|---|
| 隐藏用例 | 12/12 PASS | `hidden-results.json`（passed=12,total=12） |
| 变异证伪 | 10/10 被抓，survived=0 | `mutant-results.json`、`verdict.json#falsification` |
| pre-fix 先红 | 5/5（5 个缺陷基线全 FAIL 且配对成立） | `baselineRedSeal.json`、`record.json#preFixResult` |
| 判定器链 | judge / falsify / det / score / isolate / post 全 PASS | `verdict.json`、`determinism.json`、`raw.log` 第 12–17 行 |
| scorecheck | PASS，13/13 check | `scorecheck.json` |
| 单次离线聚合 verdict | PASS（score=1） | `record.json`、`raw.log` 第 17 行 |

**强制边界声明**：
- **夹具绿 ≠ 能力**（fixture-green ≠ capability）。产物在固定夹具与给定隐藏用例上通过，不等于在真实玩家/真实数据上具备同等能力。`record.capabilityScope=fixture-only`、`fixtureGreenNotEqualCapability=true`、`extrapolationClaim=none` 已固化此边界。
- **headless ≠ 真机**。`executionMode=headless`、`realDevice.status=N/A`（理由：B02 为角色互动代码系统，无 UI/真机交互项）。本判定不含任何真机、UI、音效、手感证据。
- `llm.used=true, calls=13, tokens=19990, reproducibility=non-deterministic, countedInScore=false`：trace 仅证结构一致与封存完整，**不证真实调用**（`traceTrust=structural-only`），且不计入能力分。
- 此处 PASS 是基线① **单次**（single replay）结果；重复性结论另见 §1②（基线② 50 样本 L1-live），两者分别归档、互不替代。

### ② 执行可靠性（Execution reliability）— **已实测（50 样本 L1-live 真离线）**

证据基线② `b02-live-repeat/repeat.json`（md5=`80543d7d98169283b4ce8e2e79e7fa6a`），由 l1-producer #7 在 `--network none` 容器对 50 个独立样本实跑 L1-live 层，qa-repeat-audit 独立核验 6/6 PASS、变异/负测 2/2 被抓。实测值（本人只读复核 `repeat.json` 逐字段一致）：

| 指标 | 实测值 | 字段 |
|---|---|---|
| 样本数 | 50（`n=50`, `sampledSeedCount=50`） | `n` / `sampledSeedCount` |
| 结果分布 | PASS 50 / FAIL 0 / BLOCKED 0 | `verdicts`(全 PASS 50/50)、`failedSamples=[]` |
| 通过率 | `passRate=1` | `passRate` |
| 模式稳定性 | `modeStability=stable`、`unstable=false` | `modeStability` / `unstable` |
| verdict 方差 | `variance=0` | `variance` |
| 耗时 | `mean=9223.54ms`, `variance=1212512.5684ms²` | `durationMs` |
| token 成本 | `source='L1-live-estimated'`, `meanTokens=21278`, `meanCalls=7`；`varianceTokens=0`；**估算、非平台精确计量** | `tokenCost` |
| 真离线/隔离 | 逐样本 `canaryBlocked=true`、`dockerExit=0`、`chainValid=true` | `samples[]` / `guard` |

**分列边界（强制）**：执行可靠性是**观测分布**，与能力分、J-DET 严格分离，**不进 score、不进能力分**。`repeat.json#executionReliability` 原文：「执行可靠性（稳定性/失败率/成本）分列观测，与能力分/J-DET 严格分离，不进 score。」`tokenCost.note` 明示「tokens 按各样本实际读写文件字节量估算，非平台精确计量；L1-live 成本观测不进能力分」。

**严防误读（历史口径）**：`b02-r2-verify/determinism.json` 的 `replays=2 / deterministic=true` 是**判定器自身确定性（J-DET）**，不是 50 种子分布；50 种子分布另由基线②承载，两者不可混用。

#### 限制 A — 「同一确定性 SOP 的 50 次独立封存」，不是 50 次独立 LLM 会话

qa-repeat-audit 对全 50 份 trace 重算确认 `chainValid=true`、detail 事件 400 条互异（排除复制假证据）。**但本人独立复核发现**：把样本号 / seed / runId 归一化后，事件序列 `distinct=1`（50 份逐事件语义完全相同）；`artifact/src/main.js` 全 50 份 md5 唯一值仅 1 个（同一确定性产物副本）。因此这是一条**确定性 SOP 被独立封存 50 次**，而**不是 50 次独立 LLM 会话**。

- **不得**据此宣称「跨 Agent / 跨模型能力一致性」「不同推理路径下均稳定」或任何等价于多会话/多模型验证的结论。
- 可宣称的仅限：同一 SOP、同一产物的 50 次独立封存，其执行结果稳定（`passRate=1`、`variance=0`）、封存链完整、且样本间非复制粘贴（detail 互异、独立 runId/seed/trace）。

#### 限制 B — 汇总 `repeat.json` 的可复算性缺口

`repeat.json` 声明 `seedPoolStrategy='seed-base-plus-index'`，但仓库 `bench-repeat.mjs` 第 209 行硬编码为 `'seededPRNG-uint32-v1'`，且**全仓无任何脚本产出 `'seed-base-plus-index'` 串**（汇总临时脚本已删除）。后果：

- **可复算**：第三方可对每个样本独立跑 `bench-score --task B02`，逐样本核验成绩与 trace（样本自带 `live-out/scorecheck-thirdparty.json`）。
- **不可仅凭仓库代码重生成**汇总 `repeat.json`（缺产出该 seedPoolStrategy 的脚本）。
- 如实记为**可复算性缺口**；**不得**宣称「汇总 repeat.json 完全可复现」。此缺口不否定 50 样本成绩本身的真实性，但限制了汇总层的可重建性。

### ③ 主观体验（Subjective experience）— **human-required/pending，机器不打分**

- 基线①（L2-replay）`record.humanRequired = [{ "id": "B02-EXPERIENCE", "status": "human-required/pending" }]`；基线②（L1-live）各样本额外含 `{ "id": "B02-TRACE-TRUTH-LIVE", "status": "human-required/pending" }`（live 层调用真实性不可证项）；两者均为**纯占位、无数值分**。`scorecheck` 的 `human-required-schema` / `human-required-no-score` / `no-subjective-threshold` 三项均 PASS，确认**无主观阈值字段、机器不打分**。
- `verdict.json`：thresholds 无主观项键；`subjective-threshold` / `subjective-no-score` 检查 PASS；`negativeSampleJudgement` 仅对 correct/wrong/incomplete 三分类区分，不涉及体验评分。
- **机器不打分**：分数 `score=1` 与 `capabilityResult.functionalPassRate=1` 仅由隐藏用例通过率等客观项导出，主观体验不进 score/verdict。
- **本签发不写、也不认可**「体验达标」「角色有趣」「好玩」「沉浸」等任何主观结论。此类判断只能由真人终审（G6 / 玩家测试），自动化指标不冒充审美与乐趣评价。

---

## 2. 对外口径（External posture）

**B02 对外仍 BLOCKED，未解除。50 种子重复性已补齐（§1②），但真机 G5/G6 与真人体验仍 pending，不得以 50/50 PASS 或单次离线 PASS 宣称「B02 可执行 / 已验收 / 能力通过 / 体验达标 / 可供玩家使用」。**

允许的对外表述：
- 「B02 工具链已在真离线单次 replay 上产出内部一致的 PASS 成绩记录（隐藏 12/12、变异 10/10、pre-fix 5/5、判定器链全绿），并补齐 50 样本 L1-live 真离线执行可靠性观测（PASS 50/50、`passRate=1`、耗时/成本分列）；作为**实现层证据**归档，附 §1② 限制 A（非 50 次独立 LLM 会话）与限制 B（汇总不可仅凭仓库代码重生成）。对外保持 BLOCKED，能力分/体验未签发。」

禁止的对外表述：
- 「B02 已验收 / 能力通过 / 可执行 / 体验达标 / 角色有趣」；
- 用 12/12、10/10、score=1 或 50/50 PASS 暗示玩家可见价值或真实能力；
- 用 J-DET 的 `replays=2` 暗示重复性已验证（重复性证据是基线② 50 样本，不是 J-DET）；
- 把 50 样本说成「50 次独立 LLM 会话 / 跨模型一致」（违反限制 A）；
- 宣称汇总 `repeat.json` 可完全复现（违反限制 B）。

解封（对外由 BLOCKED 转可用）的必要条件，缺一不可：
1. ~~50 种子重复性~~ **已完成（本次）**：基线② 50 样本 L1-live 实跑，`passRate=1`、`variance=0`、`modeStability=stable`；但附限制 A/B，不等于跨会话/跨模型能力一致性。
2. **真机 G5/G6 闭环**：真实设备/UI 交互与体验保真终审通过；L1-live 样本 `realDevice` 仍无真机交互证据，`B02-EXPERIENCE` 与 `B02-TRACE-TRUTH-LIVE` 仍 `human-required/pending`（后者见各样本 `live-out/record.json#humanRequired`）。本次未通过。
3. **真人体验终审**：主观体验由真人裁定，机器不打分；本次 pending。
4. 上述完成后，由 QA 重新签发新的对外口径文档（不修改本报告，保留时点可追溯性）。

本任务为工具链/基准验证，**非对齐/复刻类任务，G6=N/A**；但 §1③ 与 §2 已明确「机器 PASS 不构成体验验收」，与 G6 的人类终审要求一致。

---

## 3. md5 台账现状（如实记录，待用户裁决重锚）

**当前实测（原生磁盘值，含 CRLF）：`bench-run.mjs` = `53d2a58509743fa175a0baaece87661e`。**

> 约定差异须显式提示：225/228 历史台账采用 **LF 规范化（git blob）口径** 记录 md5；仓库 `core.autocrlf=true`，磁盘原生 md5（含 CRLF）与规范化口径不同，**两者都对、不可混用比对**。以 `bench-score.mjs` 为例（本次 `#7/#13` 期间经 score-fixer 变更），当前**去 CR = `322141bd1827e6f4783d97446a26ae13`、原始 CRLF = `134b40b34ac4a2d7068c93123f6dc813`**，均系 autocrlf 所致。`bench-run.mjs` 当前规范化 `efe8eb116cfc6fa9edacdae28e0e7500`（HEAD 未含修复版为 `e27153eb…`）。

225 / 228 已锁定脚本 md5 **现状为过期（expired）**，原因：先前 rebase + 本次 `bench-run.mjs` 修复（以及更早的参数化/缺陷修复轮次）已使部分脚本内容变化，历史锁定值不再等于当前实测。逐项如实记录（口径：LF 规范化，与历史台账一致，便于对齐）：

| 脚本 | 225/228 锁定值 | 当前实测（LF 规范化） | 状态 |
|---|---|---|---|
| `bench-run.mjs` | `e7634d302020d0aba67ac1839246befb`（228） | 原生 `53d2a58509743fa175a0baaece87661e` / 去 CR `efe8eb116cfc6fa9edacdae28e0e7500`；HEAD 去 CR `e27153eb57d4637e7aa1a9cbde9e5a64` | 过期（本次修复） |
| `bench-score.mjs` | `c3ef79a7c8200e7dc6e9efc7609e75bf`（228） | 去 CR `322141bd1827e6f4783d97446a26ae13` / 原生 `134b40b34ac4a2d7068c93123f6dc813` | 过期（#7/#13 期间 score-fixer 增 L1-live 豁免分支） |
| `bench-judge-b02.mjs` | （228 未列；#5 已核判定器未改） | `6fe46a24d57de54bae23f6629fb34f4c` | 与 HEAD 一致 |
| `bench-falsify-b02.mjs` | （228 未列） | `eb66527df1585f6a32dbcdf02f07e303` | 与 HEAD 一致 |
| `bench-isolate.mjs` | `23fb34e25d009fc4b44a989719ecb261`（228） | `e5a4b490be1b3d9f42aa246946a76fe1` | 过期（先前轮次） |
| `bench-repeat.mjs` | `695dbd4a…`（228 §2.2 注） | `0cad99a846fbe4452aacca29ee1cc6ed` | 过期（先前轮次） |
| `selftest.mjs` | `48ccad55a8cd61af14746a08d4678ec3`（228） | `8b1ad5fd7e4c7ee0a07e0ff60ad1da8d`（新增 2 条 L1-live 豁免断言，自测计数 78→80） | 过期（先前轮次） |

**自测计数现状**：`node skills/miniapp-game-dev/scripts/selftest.mjs` 实跑 `80/80 passed`（本人 #13 复核退出码 0，新增第 79/80 条含 L1-live score 豁免分支正反例）。5 处计数锚点 `78→80` 已同步：`agents/miniapp-game-dev.md`、`skills/miniapp-game-dev/SKILL.md`（2 处）、`skills/miniapp-game-dev/references/tooling.md`（2 处）；229 本报告不计入该 5 锚点。

B05 冻结核心三文件（225/228 冻结，当前仍一致，记录如下）：

| 脚本 | 225/228 锁定值 | 当前实测 | 状态 |
|---|---|---|---|
| `bench-judge-b05.mjs` | `5b41b48ebba2fd673f74d3642bc6bf2d` | `5b41b48ebba2fd673f74d3642bc6bf2d` | 未变 |
| `bench-falsify-b05.mjs` | `c4af09626c206a064ea91c9725c9308b` | `c4af09626c206a064ea91c9725c9308b` | 未变 |
| `lib/bench.mjs` | `b37d5dc9465df59beca9daf04ecdb221` | `b37d5dc9465df59beca9daf04ecdb221` | 未变 |

**处置与授权边界**：
- 上述 225/228 锁定值**均已过期/需重锚**（含本次 #7/#13 期间 `bench-score.mjs` 因 L1-live 豁免分支再次变更），此事**需用户另行裁决**。
- 本人**未修改** 225/228 中任何锁定 md5，**未重新签发**任何历史文档；本报告仅如实记录现状并加标记。
- 截至 #13 复核时点，`git status --short` 工作区改动（含并行线他人工作）：`M agents/miniapp-game-dev.md`、`M skills/miniapp-game-dev/SKILL.md`、`M skills/miniapp-game-dev/references/tooling.md`、`M skills/miniapp-game-dev/scripts/bench-run.mjs`、`M skills/miniapp-game-dev/scripts/bench-score.mjs`、`M skills/miniapp-game-dev/scripts/selftest.mjs`；未跟踪 `docs/benchmark/229-b02-offline-blindtest-signoff.md`（本报告）、`skills/miniapp-game-dev/scripts/.studio-lock.json`（既有）、`skills/miniapp-game-dev/scripts/bench-producer-live.mjs`（#7 产物）。本人本次**仅编辑本报告 229.md**，未改脚本/hidden/225-228；未 commit、未切分支。

---

## 4. 证据引用索引（第三方据路径独立复算）

归档根①（L2-replay 单次）：`skills/miniapp-game-dev/benchmark/runs/b02-r2-verify/`
归档根②（L1-live 50 样本）：`skills/miniapp-game-dev/benchmark/runs/b02-live-repeat/`

| 结论 | 文件（相对对应归档根） | 关键字段 |
|---|---|---|
| 隐藏 12/12 | ①`hidden-results.json` | `passed=12,total=12`；逐条 verdict=PASS/exit=0/sha256 |
| 变异 10/10 | ①`mutant-results.json` | `caught=10,survived=0,survivedIds=[]` |
| pre-fix 5/5 | ①`baselineRedSeal.json` | 5 条 `verdict=FAIL`、`verified=true`；`record.json#preFixResult.pairs` matched=true |
| 三分类样本区分 | ①`negative-sample-results.json`、`verdict.json#negativeSampleJudgement` | correct=PASS / wrong=FAIL / incomplete=FAIL，allDiscriminated=true |
| judge 全项 | ①`verdict.json` | `verdict=PASS`，22 项 check 全 PASS，`capabilityResult` 四率=1 |
| 判定器确定性（J-DET） | ①`determinism.json` | `replays=2,deterministic=true,verdict=PASS`（非 50 种子） |
| scorecheck 13/13 | ①`scorecheck.json` | `verdict=PASS`，13 check 全 PASS，violations=[] |
| 单次离线聚合 | ①`record.json`、`raw.log` | `verdict=PASS,score=1`；`raw.log` 第 17 行聚合 verdict=PASS |
| trace 求和/封存/链 | ①`trace.jsonl`、`trace-seal.json` | sum 13/19990；`(canonical)=20ccbc…`；chainValid=true,lines=14 |
| 断网 canary | ①`network-canary.json` | `attempted=true,blocked=true` |
| 隔离 | ①`isolation.json` | `verdict=PASS`，workspace/prompt 无 hidden 重叠；prompt 检查 N/A（L2 replay） |
| 主观占位（L2） | ①`record.json#humanRequired` | `{id:B02-EXPERIENCE,status:human-required/pending}`，无分数 |
| **50 样本执行可靠性** | ②`repeat.json`（md5 `80543d7d98169283b4ce8e2e79e7fa6a`） | `n=50,passRate=1,verdicts 全 PASS,failedSamples=[],variance=0,modeStability=stable,durationMs{mean=9223.54,variance=1212512.5684},tokenCost{source='L1-live-estimated',meanTokens=21278,meanCalls=7},seedPoolStrategy='seed-base-plus-index',guard{chainFail:0,...}` |
| **50 样本逐样本明细** | ②`samples/<runId>/live-out/record.json`、`repeat.json#samples[]` | 每样本 `chainValid=true,canaryBlocked=true,dockerExit=0,sumCalls/sumTokens`；`humanRequired` 含 `B02-EXPERIENCE`+`B02-TRACE-TRUTH-LIVE` 两项 pending |
| **限制 A 证据** | ②`repeat.json#samples[].traceRef`（各 `artifact/trace.jsonl`）、`artifact/src/main.js` | detail 400 条互异；归一化样本号/seed/runId 后事件序列 distinct=1；`src/main.js` 全 50 md5 唯一值=1 |
| **限制 B 证据** | `scripts/bench-repeat.mjs` 第 209 行 vs ②`repeat.json#seedPoolStrategy` | 仓库硬编码 `'seededPRNG-uint32-v1'`，全仓无 `'seed-base-plus-index'` 产出脚本 |
| 第三方逐样本复算 | ②`samples/<runId>/live-out/scorecheck-thirdparty.json` | `verdict=PASS`，13 check 全 PASS，violations=[]；本人抽查样本[0]/[49] 复跑一致 |

**第三方复算命令模板**（工作根 `.../miniapp-game-dev`，逐样本；各样本 `live-out/` 内已含 `trace.jsonl` 旁车文件，判定器可独立完成 trace 重算）：

```bash
# 基线① 单次 replay
node skills/miniapp-game-dev/scripts/bench-score.mjs \
  --record skills/miniapp-game-dev/benchmark/runs/b02-r2-verify/record.json --task B02

# 基线② 50 样本逐样本（示例首样本；runId 取自 repeat.json#samples[].runId）
node skills/miniapp-game-dev/scripts/bench-score.mjs \
  --record "skills/miniapp-game-dev/benchmark/runs/b02-live-repeat/samples/run-2023-11-14T22-13-20.042Z-vq4ygs/live-out/record.json" \
  --task B02
# 期望：exit=0 / verdict=PASS / 13 check 全 PASS（与 live-out/scorecheck-thirdparty.json 一致）
# 【限制 B】汇总 repeat.json 无法仅凭仓库代码重生成（缺 seed-base-plus-index 产出脚本），
#          但逐样本成绩可独立复算；不得据此宣称汇总完全可复现。
```

| md5 现状 | 本报告 §3 + 225/228 台账 | 见 §3 两表；`repeat.json` md5 `80543d7d98169283b4ce8e2e79e7fa6a` |

---

## 5. 签发结论

- ✅ **已验证**：两组归档证据内部自洽——机器可验证能力单次离线 PASS（隐藏 12/12、变异 10/10、pre-fix 5/5、判定器链全绿、scorecheck 13/13）；执行可靠性 50 样本 L1-live 真离线实跑 PASS 50/50（`passRate=1`、`variance=0`、`modeStability=stable`、耗时/成本分列，逐样本 chain 与第三方 scorecheck 一致）；主观项纯占位无机器分；selftest 80/80。
- ⚠️ **需真机/资质/后续验证**：真机 G5/G6 体验终审、真人体验裁定（`B02-EXPERIENCE` 与 `B02-TRACE-TRUTH-LIVE` 仍 `human-required/pending`）、md5 重锚（待用户裁决）；执行可靠性附限制 A（同一确定性 SOP 的 50 次独立封存，非 50 次独立 LLM 会话）与限制 B（汇总 `repeat.json` 不可仅凭仓库代码重生成）。
- ❌ **本签发明确否定**：以单次离线 PASS 或 50/50 PASS 宣称 B02 能力通过/可执行/体验达标；以 J-DET 两次回放冒充 50 种子重复性（重复性证据是基线②）；把 50 样本说成跨会话/跨模型一致（违反限制 A）；宣称汇总 `repeat.json` 完全可复现（违反限制 B）；以机器分替代真人体验评价。
- 对外口径：**BLOCKED**（维持，未解除；50 种子重复性已补，但真机 G5/G6 与真人体验仍 pending）。

> 本报告为基于 #4 / #7 归档证据的**实现层判定 + 对外口径固化**，非 B02 能力通过签发，非玩家体验验收。四层边界：规范覆盖 ≠ 文档自洽 ≠ 实现完成 ≠ 验收通过；本次仅就「实现层归档证据」签发，验收（对外可用）保持 BLOCKED。
