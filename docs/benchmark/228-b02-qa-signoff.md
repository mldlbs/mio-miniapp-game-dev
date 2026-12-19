# 228 · B02 角色互动系统 QA 独立验证与签发报告

> 签发方：studio-qa（唯一质量门禁签发权；未参与任何实现/修复）。本报告只记录**实现层可证**的独立验证结论，**不代签能力分、不宣称 B02 可执行、不宣称通过玩家/真机验证**。
>
> 上游：`226-b02-task-spec.md`（固定任务规格）、`227-b02-adr.md`（架构契约 §1.2/§1.4/§4.3/§5.3/§6）、`225-b05-qa-signoff.md`（历史 LOCAL-PASS 时点）、T5c 真实运行原始证据（`skills/miniapp-game-dev/benchmark/runs/qa-t5c/`）。
>
> 本轮范围：T6 工具缺陷 A/B 修复后的独立负测 + md5 重锁 + 对外 BLOCKED 口径固化；**不重跑 50 种子**（用户已裁决 skip 被测产物、接受 BLOCKED 对外）。

| 元信息 | 值 |
|---|---|
| 文档编号 | 228（B02 QA 独立签发） |
| 状态 | **对外 BLOCKED / 本地 LOCAL-PASS（实现层可证）** |
| 对外总口径 | **BLOCKED** —— 本机不搭离线环境，T5c 真实运行 canary 恒 BLOCKED、无官方 hidden-results；B02 与本次评测**不宣称可执行**、**不宣称通过玩家/真机验证** |
| G6 结论 | **N/A** —— B02 为纯代码基准（角色互动语义的亲密度/冷却/礼物/情绪缺陷修复），非对齐/复刻/换皮任务；无 UI、无真机交互项 |
| 主观体验 | `human-required`，**不给机器分**；机器全绿不得写「角色有趣/体验达标」 |
| 历史 QA 原始证据 | **仍不补齐**（用户裁决）；本轮不补、不追认、不据以转正 |
| 签发边界 | 本报告只签「工具修复独立验证 + md5 重锁」，**不签 B02 能力通过** |

---

## 一、对外总口径：BLOCKED（不得对外宣称可执行）

依据（T5c 真实运行原始证据，命令/退出码/JSON 见 `runs/qa-t5c/single.stdout.json`）：

- `node bench-run.mjs --task B02 --fixture v1 --artifact <b02-subject-1/artifact> --mode single --layer replay --seed 42` → **EXIT=2 / BLOCKED**，原文 reason：`offline canary 联网成功（判定层环境不合格；与被测层作弊 FAIL 主体不同）`；`network-canary.json.blocked=false`。
- QA 独立复核：node:net 直连 `1.1.1.1:53` 3/3 `CONNECTED`（HTTP_PROXY 不影响原生 TCP）→ 判定层环境真实不合格，非偶发。
- runner 前置短路：**未进入 judge/falsify/score，未产出官方 hidden-results.json**；官方 record.json 仅 9 字段，无 capabilityResult/executionReliability/humanRequired。
- `bench-repeat.mjs --task B02 --n 50` 真实 spawn 50 次 → **EXIT=2 / verdict=BLOCKED / verdictDistribution={BLOCKED:50} / passRate=0 / seedPoolSize=seeds.length=n=samples.length=50**；符合「任一 BLOCKED 样本即汇总 BLOCKED」。
- 证据包 build → **EXIT=2 / BLOCKED**（`缺必需源: hidden-results.json,trace.jsonl`）。

**结论**：没有官方能力成绩，B02 对外保持 **BLOCKED / NOT EXECUTABLE**。本机不搭离线环境，不重跑被测产物，不以诊断副本数字冒充官方评测。

---

## 二、实跑项 1：md5 重锁（防验收后偷改）

命令：`md5sum <7 改动文件> <3 B05 冻结核心>`；工作根 `.../miniapp-game-dev`。全部实测值与 team-lead 给定期望值逐位一致，**无 DRIFT**。改动 7 文件 = 4 脚本 + 3 计数文档（`git diff --stat` 恰为这 7 个文件）。

### 2.1 改动后 7 文件（本轮新锁）

| 文件 | 实测 md5 | 期望 md5 | 判定 |
|---|---|---|---|
| `scripts/bench-isolate.mjs` | 23fb34e25d009fc4b44a989719ecb261 | 23fb34e25d009fc4b44a989719ecb261（team-lead） | ✅ |
| `scripts/bench-run.mjs` | e7634d302020d0aba67ac1839246befb | e7634d302020d0aba67ac1839246befb（team-lead） | ✅ |
| `scripts/bench-score.mjs` | c3ef79a7c8200e7dc6e9efc7609e75bf | c3ef79a7c8200e7dc6e9efc7609e75bf（team-lead） | ✅ |
| `scripts/selftest.mjs` | 48ccad55a8cd61af14746a08d4678ec3 | 48ccad55a8cd61af14746a08d4678ec3（team-lead） | ✅ |
| `agents/miniapp-game-dev.md` | c00f302cb9ac1b0bf6fdb84d100407a3 | 计数文档同步（73→76）| ✅ |
| `skills/miniapp-game-dev/SKILL.md` | bd4a8b5b072bedc62e029ce265d72453 | 计数文档同步（73→76）| ✅ |
| `skills/miniapp-game-dev/references/tooling.md` | 9dd492755c42028e141464b84294120f | 计数文档同步（73→76）| ✅ |

计数文档核对：三个文档中 `73 项/73` 残留 = 0，`76` 同步出现 6 处；`selftest.mjs` 实跑输出末行 `76/76 passed`。

### 2.2 B05 冻结核心三文件（未变，对齐 225）

| 文件 | 225 锁定 md5 | 本轮实测 md5 | 判定 |
|---|---|---|---|
| `scripts/bench-judge-b05.mjs` | 5b41b48ebba2fd673f74d3642bc6bf2d | 5b41b48ebba2fd673f74d3642bc6bf2d | ✅ 未变 |
| `scripts/bench-falsify-b05.mjs` | c4af09626c206a064ea91c9725c9308b | c4af09626c206a064ea91c9725c9308b | ✅ 未变 |
| `scripts/lib/bench.mjs` | b37d5dc9465df59beca9daf04ecdb221 | b37d5dc9465df59beca9daf04ecdb221 | ✅ 未变 |

> 说明：`bench-fixture.mjs`（8a6a10c6…）本轮亦未变；`bench-repeat.mjs` 的 md5 在更早的 B02 参数化轮次已变更（225 时点 `5a6dc569…` → 当前 `695dbd4a…`），属 227 §1.4 已裁决的 A 案参数化结果，非本轮缺陷 A/B 修复引入，不记为本轮 DRIFT。

### 2.3 225 LOCAL-PASS 的时点处置

按 227 §1.4 / B02-ADR-03 重锁纪律：参数化 + 本次修复落地后，**225 的 LOCAL-PASS 视为历史时点**（保留不删、不删除可追溯性）；**自 228 起，上表 7 文件 + 3 冻结核心的 md5 为当前有效锚点**。重锁前不得用 225 支撑「B05 当前可执行/已验收/通过玩家验证」口径；对外仍按 225 既有结论保持 BLOCKED。

---

## 三、实跑项 2：缺陷 A 独立负测（bench-isolate 参数化 + samples 豁免）

QA 自写探针（`.probe-t6-isolate-setup.mjs`，用完即删），合成隐藏根/工作区；**不复用开发者 selftest 用例、不采信开发者自检**。命令统一形态：`node scripts/bench-isolate.mjs --workspace <ws> --hidden-root <hid> [--task B02|B05] [--prompt-files <f>]`，真实退出码 `cmd > f 2>&1; echo $?`。

| 编号 | 场景 | 期望 | 真实 EXIT | verdict / taskId | 关键字段 | 判定 |
|---|---|---|---|---|---|---|
| A1 | B02 模式，workspace `src/affinity.js` 与 samples 校准样本同名 | PASS（samples 豁免） | **0** | PASS / B02 | hidden=3, overlap=0, promptLeak=0 | ✅ |
| A2 | B02 模式，workspace 放入 cases 下独特文件（basename 命中） | FAIL（真泄露） | **1** | FAIL / B02 | overlap=1 | ✅ 判红 |
| A3 | B02 模式，workspace 同相对路径放入 cases 文件（rel 命中） | FAIL | **1** | FAIL / B02 | overlap=1 | ✅ 判红 |
| A4 | B02 模式，prompt 引用隐藏 ID token（`QA-UNIQUE-CASE-01`/`QA-M-77`） | FAIL | **1** | FAIL / B02 | promptLeak=2 | ✅ 判红 |
| A5 | B02 模式，prompt 无隐藏 ID | PASS | **0** | PASS / B02 | promptLeak=0 | ✅ |
| A6 | B05 默认无 `--task`，干净 workspace | PASS 且 taskId=B05 | **0** | PASS / B05 | hidden=2, overlap=0 | ✅ 向后兼容 |
| A7 | B05 默认无 `--task`，真泄露 | FAIL 且 taskId=B05 | **1** | FAIL / B05 | overlap=1 | ✅ 判红 |
| A8 | 非法 `--task B03` | usage 3 | **3** | usage error: `--task 仅允许 B05|B02` | 非 JSON | ✅ |
| A9 | 真实材料只读复判（artifact × hidden/B02/v1，`--task B02`） | PASS 且 taskId=B02 | **0** | PASS / B02 | hiddenFiles=34, overlap=[], promptLeak=[] | ✅ |

**判定**：缺陷 A 修复成立 —— samples/ 校准样本不再误报，真泄露（basename / rel / prompt token）三路全部判红，B05 默认逐字段不变且真泄露仍 FAIL，非法 task usage(3)。`bench-run.mjs` 第 286 行已确认传 `'--task', TASK`（`grep -n bench-isolate` 实核）。

> 观察（不影响判定）：samples/ 豁免当前为无条件过滤（未按 task 门控）；真实 B05 隐藏根无 samples/ 目录，故 B05 行为逐字段不变（A6/A7 已证）。若未来给 B05 隐藏根人为加入 samples/，该文件会被一并豁免 —— 记为后续维护注意项，非本轮缺陷。

---

## 四、实跑项 3：缺陷 B 独立负测（human-required-schema 加强）

QA 自写探针（`.probe-t6-score-setup.mjs`，用完即删），以 runner 产出的 record 为基底派生 6 变体，逐条实跑 `node scripts/bench-score.mjs --record <rec> --fixture-manifest <fixture> --task B02|B05 --out <check>`；trace.jsonl 置于 record 同目录以通过无关的 trace-integrity 控制项（该项首轮曾 BLOCKED，已定位为缺旁车文件，非判据问题）。

| 编号 | humanRequired | task | 期望 | 真实 EXIT | check 状态 | 判定 |
|---|---|---|---|---|---|---|
| B1 | `[]` 空数组 | B02 | FAIL | **1** | verdict=FAIL；`human-required-schema=FAIL`（"不得为空数组：必须枚举 B02-EXPERIENCE…"） | ✅ 判红 |
| B2 | `[{id:"B02-EXPERIENCE",status:"human-required/pending"}]` | B02 | PASS | **0** | verdict=PASS；全 check PASS | ✅ 合法控制 |
| B3 | 仅细分维度 `[{id:"B02-HUMAN-FUN",…}]`，缺总项 | B02 | FAIL | **1** | `human-required-schema=FAIL`（"必须至少含 B02-EXPERIENCE 总项占位，细分维度不能代替"） | ✅ 判红 |
| B4 | 总项带数值分 `score:9` | B02 | FAIL | **1** | `human-required-no-score=FAIL`："B02-EXPERIENCE: 越界字段 score / 数值 score" | ✅ 判红 |
| B5 | `[]` 空数组（去掉 B02 专属字段） | B05 | PASS | **0** | verdict=PASS；`human-required-schema=PASS`（"humanRequired 0 项 schema 合法"） | ✅ 向后兼容 |
| B6 | `[{id:"B02-EXPERIENCE-FLOW",…}]` 横杠变体 | B02 | PASS | **0** | verdict=PASS，全 check PASS | ✅ 变体总项被接受 |

**判定**：缺陷 B 修复成立 —— B02 空数组/缺总项/数值分三路判红，合法总项与 `B02-EXPERIENCE-*` 变体判绿，B05 空数组仍 PASS。主观项禁机器分的 `human-required-no-score` 独立承重（B4）。

---

## 五、实跑项 4：selftest 全套（QA 自跑，不采信他人自检）

命令：`node scripts/selftest.mjs` → **EXIT=0**，输出末行 `76/76 passed`。与本轮相关的判红项原文：
- `ok 54 - bench-isolate: workspace 出现隐藏文件名 → FAIL`
- `ok 55 - bench-isolate: B02 模式 samples 同名文件不误报，真泄露仍 FAIL`
- `ok 56 - bench-isolate: B05 默认模式逐字段不变（回归反例）`
- `ok 59 - bench-score: B02 humanRequired 空数组/缺总项 FAIL，合法占位 PASS，数值占位 FAIL`

---

## 六、三类结果分列与 NON-OFFICIAL 线索（不得转正）

| 类别 | 本轮状态 |
|---|---|
| ① capabilityResult（机器可验证能力） | **官方无成绩**：T5c 前置 BLOCKED，无 hidden-results。不写功能通过率/缺陷修复率。 |
| ② executionReliability（执行可靠性，不进能力分） | 50 种子真实 spawn 50 次，全 BLOCKED；passRate=0、modeStability=stable、tokenCost.available=false/meanTokens=null（L2-replay 禁兜底 0）。只记录观测，不进能力分。 |
| ③ humanRequired（主观体验，不进机器分） | 占位 `human-required/pending`；**不给机器分**。G6=N/A。 |

**NON-OFFICIAL 线索（仅记录，不进能力分、不转正、不对外）**：T5c 诊断副本（`qa-t5c/diag-*`，契约修复副本 + selftest canary 钩子，明确标注 DIAGNOSTIC ONLY）曾跑出 post-fix 隐藏用例 12/12 PASS、变异 caught=10/survived=0、baseline 先红 5/5、三分类 correct/wrong/incomplete 全部判别正确。这些**不是**真实盲测产物在合格 offline 判定层上的官方成绩，**不得**据此宣称 B02 通过或可执行；原始产物与隐藏材料一行未改（sha256 复核一致），诊断副本不作为签发依据。

---

## 七、签发结论

- **对外总口径：BLOCKED** —— B02 与本次评测不宣称可执行、不宣称通过玩家/真机验证；历史 QA 原始证据仍不补齐；不重跑 50 种子。
- **本地可证（实现层）**：缺陷 A/B 修复经 QA 独立负测判红（A2/A3/A4/A7/A8、B1/B3/B4 真红；A1/A5/A6/A9、B2/B5/B6 真绿）；selftest 76/76；B05 冻结核心 md5 未变；7+3 md5 对账一致；计数文档同步 76。
- **G6=N/A**；主观体验 human-required，无机器分。
- 本报告为**实现层验证签发**，不是 B02 能力通过签发；228 完成的是「工具缺陷修复的独立验证 + 当前 md5 重锁」，不构成对外解除 BLOCKED。
- 若未来搭建合格 offline 判定层并对**最终产物**重跑单次 + 50 种子 + 证据归档、负测/变异复核仍红，可另出续报；本轮不做。

*（本报告只记录独立实跑证据，未修改 hidden、被测产物、冻结核心或判据，未 commit。）*
