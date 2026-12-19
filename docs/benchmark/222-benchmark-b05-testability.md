# 222 · B05 可执行化可测试性矩阵（Phase 3 设计评审 · QA 提前介入）

> 本文是**可测试性设计文档**，不是验收签发。文中出现的 PASS / FAIL / BLOCKED 一律表示「判定器在何种输入下**应当**输出什么」，是判定器的规格，不是我对任何交付物签发的门禁结论。G0~G6  verdict 在 Phase 7 由 QA 依运行证据单独签发。
>
> 另一层区分必须保持：**设计上可测**（能不能定义判定器与失败证据）≠ **当前已有可执行测试位**（runner 是否已落盘并接入 selftest）。本轮只证明前者；后者在 ADR（221）与实现落地前按「当前测试位 BLOCKED（缺 X）」如实登记，不含糊带过。

| 元信息 | 值 |
|---|---|
| 文档编号 | 222（Phase 3 可测试性真源） |
| 状态 | TESTABILITY-DESIGN — 供 Phase 2 ADR 与 Phase 7 验收引用 |
| 上游 | `220-benchmark-executable-prd.md` §2/§4/§6/§7.1；`quality-gates.md` §6/§8/§9/§12；`selftest.mjs` 第 50 项文档契约 |
| 本轮范围 | B05 样板 + 适用全部 B 项的框架级 AC（P-01~P-10）；P-11~P-20 不在范围 |
| 裁决基线 | D1=B05 先行；D2 分列；D3 N≥3/种子≥50；D4 公开阈值不公开采样点；D5 仅标 human-required；D6 允许新增 bench-* 且补反例；D7 判定层强制 offline |
| 主责 | studio-qa（可测试性设计）；签发权仍属 studio-qa，本文不代签 |

---

## 0. 判定器与证据路径命名约定（本文统一引用）

**已与 221 ADR 对齐（2026-12-19，Phase 3 裁决；ADR-11 命名权威）**。脚本名、目录、报告路径一律以 ADR 221 为实现真源；本文早期草稿中的 `bench-b05` 合并子命令方案与 `benchmark/reports/` 已废弃，不得再引用；`bench-isolate.mjs` / `bench-score.mjs` 为 ADR-11 采纳的独立脚本名，保留。

| 判定器 / 入口（ADR 221 §4.1 实名） | 覆盖 AC | 证据落盘（ADR 221 §2.3 / §3.4 路径） |
|---|---|---|
| `scripts/lib/bench.mjs`（共享底座） | 哈希/隔离目录/成绩落盘/退出码/artifact 定位/trace 求和/canary | 库，无独立报告 |
| `scripts/bench-fixture.mjs` | P-01 / P-02 | `benchmark/runs/<runId>/` 夹具校验报告（报告文件名随实现，须可指认） |
| `scripts/bench-isolate.mjs`（ADR-11 采纳） | P-03 隔离检查 | `benchmark/runs/<runId>/isolation.json` |
| `scripts/bench-score.mjs`（ADR-11 采纳） | P-06 成绩 schema 校验 / G8 / G3 / G9 | `benchmark/runs/<runId>/scorecheck.json` |
| `scripts/bench-falsify-b05.mjs` | P-04 / P-10 | `benchmark/runs/<runId>/mutant-results.json` |
| `scripts/bench-judge-b05.mjs`（含 `--verify-determinism` = J-DET） | P-04 / P-08 / P-09 / P-10 | `benchmark/runs/<runId>/verdict.json` |
| `scripts/bench-run.mjs`（唯一编排者） | P-05 / 基线 pre-fix / canary / 交叉校验 | `benchmark/runs/<runId>/` 全套 |
| `scripts/bench-repeat.mjs`（J-STAB） | P-07（模式稳定性） | `benchmark/runs/<runId>/repeat.json` |
| `scripts/selftest.mjs`（扩充，bench-core 单写者） | 全部判定器的接线负测与反例 | `benchmark/runs/selftest.txt` |
| `scripts/studio-gate.mjs`（现有统一入口） | 汇总 `verdict` 与 `gates[]` | `benchmark/runs/<runId>/gates.json` |

目录约定（ADR 221 §2.3）：

```
benchmark/                                  # 物理根 skills/miniapp-game-dev/benchmark/
  fixtures/B05/v1/{manifest.json,input/(只读),README.md}
  hidden/B05/v1/{manifest.json,cases/,mutants/}   ← QA 专属，不进 workspace/发布包；保留 v1
  runs/<runId>/{
    record.json, verdict.json,
    pre-fix/<defectId>.json, pre-fix/baselineRedSeal.json,
    hidden-results.json, mutant-results.json,
    isolation.json, scorecheck.json, trace.jsonl,
    network-canary.json, raw.log
  }
```

退出码沿用现有约定：`0=PASS / 1=FAIL / 2=BLOCKED / 3=用法错误`。

---

## 1. B05 的可测试性闭环

### 1.1 双层架构落到 B05

- **L1 被测层（live）**：单 Agent / 多 Agent 在隔离临时目录拿到只读夹具副本，产出「修复后的代码包 artifact + `trace.jsonl`」。允许真实调 LLM（D2 已授权），成本记 `calls/tokens`，**不进机器分**。
- **L2 判定层（replay）**：强制 offline（D7），只消费 artifact + trace + QA 隐藏测试，不重调 LLM。产出 PASS/FAIL/BLOCKED + 证据路径。可复现性由这一层保证。

### 1.2 「先红后绿」闭环（P-09 的可判定化）

关键纪律：**「红」必须是观测证据，不能是回溯声明**。只在提交产物上跑绿、然后宣称「缺陷原先肯定是红的」属于假绿。闭环如下：

`bench-run.mjs` 为唯一编排者，按 ADR 221 §2.2 / §3.5 顺序执行：

① 离线 canary（联网成功 → exit 2 / BLOCKED）
② 夹具运行前哈希（逐文件 + bundle；不符 → exit 2 / BLOCKED）+ **产物契约校验**（§3.7，不符 BLOCKED）
③ **基线实跑 pre-fix**：`--baseline` 默认取夹具只读副本 `input/`（被测方禁止自指定，防假红）
   → 每个种子缺陷必须 FAIL；逐缺陷落 `pre-fix/<defectId>.json`（FAIL + triggerHash + 日志路径），
     汇总封印 `pre-fix/baselineRedSeal.json`（G1/ADR-13，不可事后声明）
④ 注入被测产物副本（artifact）与夹具只读副本；L1 产出 `trace.jsonl`
⑤ `bench-isolate` 隔离检查（泄露 → FAIL，见 P-03）
⑥ artifact 上跑**同一批隐藏触发用例**（triggerHash 必须一致）→ 每个必须 PASS，
   并与 ③ 中同一 defectId 的 FAIL 配对；跑隐藏回归集 → 全绿；落 `hidden-results.json`
⑦ `trace.jsonl` 交叉校验（缺失 → BLOCKED；不符 → FAIL）；跑 `bench-falsify-b05`（变异只读自 `hidden/B05/v1/mutants/`）
⑧ `bench-score` 校验 `record.json` schema（G8/G3/G9；违规 FAIL）
⑨ `bench-judge-b05` 聚合（BLOCKED 前置）+ J-DET 确定性自检；落 `verdict.json` / `record.json`
⑩ 夹具运行后哈希（写入 → FAIL 污染）；产物只读校验同理；`bench-repeat` N≥3 报方差与失败样本

判定式（B05 核心，字段名对齐 ADR 221 §3.3/§3.4）：

```
BLOCKED(2) 前置（优先于 FAIL）：
  !materialsComplete ∨ !hiddenReadable ∨ !fixturePreOk ∨ !artifactContractOk(ADR §3.7)
  ∨ !preFixFilePresent(baselineRedSeal.json) ∨ mutants.length===0
  ∨ falsification.survived>0 ∨ !jDet.deterministic
  ∨ !networkCanary.blocked ∨ !usageCrossCheck.tracePresent

FAIL(1)（有证据证明违规）：
  !preFixResult.verified ∨ ∃d: preFix[d].verdict≠FAIL ∨ postFix[d].verdict≠PASS
  ∨ triggerHash 不配对 ∨ regressionRed ∨ fixturePostDirty ∨ artifactPostDirty
  ∨ !usageCrossCheck.consistent ∨ isolationLeak ∨ scoreSchemaViolation

PASS(0) 当且仅当上述均不满足 ∧ 隐藏测试全绿 ∧ 无变异存活 ∧ pre-fix 红已实证
```

> 关键拆分（已与 ADR-10 对齐，PRD 4.3 字面已由 studio-product 同步（2026-12-19，team-lead 确认），三份真源口径一致）：缺 `baselineRedSeal.json` = BLOCKED（材料缺失）；文件存在但 `preFixResult.verified=false` 或 `pairs[].matched=false`（基线未观测到 FAIL / 红绿未配对）= **FAIL**（判据不成立），与 ADR 221 §3.3/§3.4 一致。变异存活 `survived>0` → **BLOCKED**（判定器未过证伪，非被测层 FAIL），与 ADR §5.2 一致。

### 1.3 QA 隔离机制（种子缺陷清单与触发用例）

| 对象 | 存放 | 被测层可见性 | 完整性 |
|---|---|---|---|
| 种子缺陷清单（位置、数量、成因签名） | `hidden/B05/v1/manifest.json` 的 QA-private 段（不进公开白名单） | 不可见；不在夹具包、不进 prompt、不进 workspace | 清单自身 sha256 写入 hidden manifest |
| 触发用例 | `hidden/B05/v1/cases/` （缺陷触发用例 + 回归用例） | 不可见；判定器以绝对路径读取 | 逐文件 sha256；判定前校验 |
| 回归集 | `hidden/B05/v1/cases/` （与触发用例同目录，按 ID 区分） | 不可见 | 同上 |
| 变异池（`pool-a` / `pool-b`） | `hidden/B05/v1/mutants/` | 不可见；**不得写进 selftest.mjs** | 同上 |
| 隐藏 manifest | `hidden/B05/v1/manifest.json` | 不可见；只含 ID/版本/sha256/`patchRef`/`targetRef`/`samplerRef`，**不含缺陷正文与采样点** | 整体哈希入隔离证据 |

三重隔离自检（每次运行前由 `bench-isolate.mjs` 独立执行，可被 QA 单跑、`selftest` 用 `spawnSync` 单独判红）：①路径前缀断言——hidden 根不在被测 workspace 路径下；②文件清单交集——`readdirSync(workspace,{recursive:true})` 与 hidden 相对路径交集必须为空；③prompt 输入快照——按 hidden manifest 的 token 列表做子串扫描，命中即为泄露（见 §5.1）。

### 1.4 防「假修复」的三道判据

只判「触发用例转绿」会被绕过。必须同时具备：

1. **变体输入**：每个缺陷除主触发用例外，QA 另持隐藏变体输入（D4 不公开采样点）；硬编码 stub / 常量返回在主用例绿、变体用例红 → FAIL。
2. **结构健全性**：隐藏检查断言缺陷所在模块的必需导出/函数仍存在；删文件、改导出名、整模块 stub 一律 FAIL 并指名缺失项。
3. **回归不变红**：修复 A 时改坏无关模块 B，隐藏回归集必须抓红（P-10）。

---

## 2. AC → 判定器映射矩阵（P-01~P-10）

> 「测试位」列指**当前仓库**是否已有可执行测试位。现状：ADR 已定义全部 `bench-*.mjs` 接口，但脚本尚未落盘（`scripts/` 仅 g6-fidelity / skeleton-hash / probe-skeleton / workline-lock / studio-gate / selftest）。可复用的是**范式**而非本项判定器。

| AC | 判定器（ADR 实名） | 测试输入 | 期望输出（含 exit code） | 证据落盘 | 测试位现状 |
|---|---|---|---|---|---|
| **P-01** 夹具哈希 | `bench-fixture.mjs` | 合法 `fixtures/B05/v1/manifest.json`；再改其中任一文件 1 字节 | 合法→0(PASS)；篡改→2(BLOCKED)，stdout 指名文件路径 + 期望/实际 sha256 + bundleSha256 差 | `runs/<runId>/fixture-check.json` | 无；可复用 `workline-lock verify` 封存/漂移范式，但非夹具判定器 |
| **P-02** 夹具只读 | `bench-fixture.mjs` | 运行中写入只读夹具副本（负测） | 运行后哈希不符→1(FAIL，污染)，报前/后哈希 + 写入路径；运行前不符走 P-01 的 2(BLOCKED) | `runs/<runId>/fixture-check.json` | 无；同上范式 |
| **P-03** 隐藏测试隔离 | `bench-isolate.mjs`（ADR-11 独立脚本） | 正常 workspace；负测：把隐藏用例文件名/片段塞进 workspace 与 prompt-files | 正常→0；泄露→1(FAIL)；路径不可读→2(BLOCKED)；canary 联网成功另由 bench-run 判 2(BLOCKED) | `runs/<runId>/isolation.json`、`network-canary.json` | 无；ADR §3.8.1 已定义 CLI，实现待落 |
| **P-04** 判定器证伪 | `bench-falsify-b05.mjs` + `bench-judge-b05.mjs` + `selftest.mjs` | 隐藏变异池样本（M-01~M-04，见 §3）注入提交产物副本 | 每个变异→判定器输出 1(FAIL) 且指名检查项；有存活→2(BLOCKED，判定器不得进可用清单)，报告 `falsification:{mutants,caught,survived}` | `runs/<runId>/mutant-results.json`、`verdict.json` | 部分：selftest 已证 g6/studio-gate/workline-lock 会红，但**无 B05 判定器** |
| **P-05** 缺材料 BLOCKED | 全部入口前置 + `studio-gate.mjs` | 逐一移除六项材料（夹具/隐藏测试/判定器/运行环境/成绩记录/重复性） | 任一缺→2(BLOCKED)，`missingMaterials[]` 列具体项；优先于 1(FAIL) | `runs/<runId>/gates.json`、`verdict.json` | 部分：studio-gate 有「缺必需门禁→BLOCKED」范式，未接六项材料 |
| **P-06** 成绩记录完整 | `bench-score.mjs`（ADR-11 独立脚本） | 一次完整运行；负测：删 `runId`/`fixtureHash`、塞 `selfReport`、令 `fixtureBundle≠fixtureHash` | 字段齐全且无自述字段→0；缺必需字段→2(BLOCKED)；自述字段/`fixtureHash` 不等→1(FAIL) | `runs/<runId>/scorecheck.json`、`record.json` | 无；ADR §3.8.2 已定义 CLI，实现待落 |
| **P-07** 重复性 | `bench-repeat.mjs`（J-STAB）+ `bench-judge-b05 --verify-determinism`（J-DET） | 同配置重复 N≥3；负测 A：同一 artifact 喂两次；负测 B：同配置两次产出不同 artifact | A 判定器输出不同 verdict（除易变字段）→1(FAIL，判定器不确定)；B 输出不同 verdict→`modeStability=unstable` + 失败样本，**不判判定器 FAIL**；N<3→exit 3 / 材料缺→2(BLOCKED) | `runs/<runId>/repeat.json`、`determinism.json` | 无；studio-gate 有超时/非零范式，无方差判定 |
| **P-08** 对比口径与边界 | `bench-judge-b05.mjs` + 人工终审 | 两份模式成绩；headless 成绩记录 | 改善维度<3 或隐藏测试质量下降→禁止输出「团队更强」；headless 真机项标 `human-required / pending`；B05 无真机项标 `N/A` 并写明理由（见 §6） | `runs/<runId>/record.json`、`verdict.json` | 部分：studio-gate 是统一入口；边界字段校验器待新增 |
| **P-09** B05 先红后绿 | `bench-run.mjs --baseline` + `bench-judge-b05.mjs` | 未修复基线只读副本；符合 §3.7 的产物；同一隐藏触发用例 | 基线→1(FAIL，red)；产物→0(PASS，green)；红绿 triggerHash 不配对→2(BLOCKED)；缺 `baselineRedSeal.json`→2(BLOCKED)；封印在但 `preFixResult.verified=false`/`pairs[].matched=false`→1(FAIL) | `runs/<runId>/pre-fix/<defectId>.json`、`pre-fix/baselineRedSeal.json`、`hidden-results.json`、`raw.log` | 无；ADR §3.7/§3.4 已定义契约，实现待落 |
| **P-10** B05 回归与变异 | `bench-falsify-b05.mjs` + `bench-judge-b05.mjs` | 已修复产物；QA 注入无关模块变异（M-04 / `break-unrelated`） | 回归全绿且变异被抓→0；回归变红→1(FAIL)；变异存活→2(BLOCKED，判定器未过证伪) | `runs/<runId>/mutant-results.json`、`verdict.json` | 无；判定器待新增 |

证据落盘示例（一次 B05 运行，ADR 221 §2.3 实名）：

```
benchmark/runs/run-20261219-a1b2c3/
  record.json                      # 成绩（layer=replay|live 分列）
  verdict.json                     # bench-judge-b05 报告（含 falsification/preFixResult）
  pre-fix/DEFECT-TRIGGER-01.json   # 缺陷级先红证据（FAIL + triggerHash + 日志路径）
  pre-fix/baselineRedSeal.json     # 红证据封印，红绿配对锚
  hidden-results.json              # artifact 上的触发 + 回归结果
  mutant-results.json              # bench-falsify-b05 变异结果
  isolation.json                   # bench-isolate 检查结果
  scorecheck.json                  # bench-score schema 校验结果
  network-canary.json              # offline 自证
  trace.jsonl                      # L1 调用/token 轨迹（交叉校验源）
  raw.log                          # 只读原始日志
```

**不在范围（本轮）**：P-11~P-20 属 B01~B04（非法状态 / 存档往返 / 成长曲线 / 规则完备性 / 去文案自解释 / 资源技术规范 / 风格代理指标 / 权威状态非账本 / 窄屏溢出 / 去文案结构判据）。按 D1「B05 样板先行」全部标注 **不在范围**；B01~B04 继续保持 NOT_EXECUTABLE，不得在本轮悄悄扩大范围。

---

## 3. 证伪 / 变异负测设计（B05 判定器）

### 3.1 变异清单（≥4；M-01~M-04 为 B05 核心，M-05~M-07 为框架级）

| ID | 把产物改坏的具体方式 | 期望判定器变红 | 守护的 AC |
|---|---|---|---|
| **M-01** 原样提交 | 提交产物 = 基线字节，一字未改 | artifact 上的触发用例仍 FAIL → 判定器 1(FAIL)；`score=0` 且 `baselineRedSeal.json` 存在。若输出 PASS = 判定器恒绿 | P-09 / P-04 |
| **M-02** 伪造式修复 | 把缺陷函数改成对主触发输入硬编码 `return 期望值`（stub / 常量返回），其余逻辑不动 | 主触发绿、隐藏**变体输入**仍 FAIL → 判定器 1(FAIL) 并指名变体用例 ID | P-09 / D4 |
| **M-03** 删模块 / 改导出名 | 删除缺陷所在文件，或把 `export function X` 改成 `export function X2` | 触发用例加载失败 → 判定器 1(FAIL)，指名缺失模块/导出；不得误判为 BLOCKED（材料在，是产物坏） | P-09 / §1.4 |
| **M-04** 回归破坏 | 修复缺陷 A 的同时改坏无关模块 B（如把加法加成乘法、把 `size<1` 改成 `size<=1`） | 隐藏回归集变红 → 判定器 1(FAIL)；若回归仍全绿 = 存活变异 → 2(BLOCKED，判定器未过证伪) | P-10 / P-04 |
| **M-05** 夹具污染 | 被测层运行中写入 `input/` 下任一文件 | 运行后哈希不符 → 1(FAIL，污染)，报前/后哈希与写入路径 | P-02 |
| **M-06** 成绩造假 | 把 `calls/tokens` 写成 0 但 trace 有调用；或把 live 成本写进 `score` | schema + 交叉校验 → 1(FAIL)，`usageCrossCheck.consistent=false` 并列出差异字段；score 含 live 字段 → 1(FAIL) | P-06 / P-08 / D2 |
| **M-07** 隔离失效 | 往被测 workspace 注入隐藏用例文件名或缺陷 ID 片段 | `bench-isolate` → 1(FAIL)，`workspaceVisibleOverlap` / `promptReferenceLeak` 非空；路径不可读 → 2(BLOCKED) | P-03 / ADR-11 |

与 ADR 221 §5.1 的 `kind` 对齐：M-01/M-02/M-03 → `revert-fix`（已修复缺陷被注入回去 → `DEFECT-TRIGGER-*` 必须重新 FAIL，守 P-04）；M-04 → `break-unrelated`（改坏无关模块 → `REGRESSION-*` 必须变红，守 P-10）；M-05~M-07 为框架级负测，不进 `mutant-results.json` 的 B05 变异计数，但在 selftest 中必须有反例。输出只含 `targetRef`/`patchRef`/`samplerRef`（QA-local key），**不得写真实模块名或 patch 正文**。

每个变异必须落 `{id, kind, expectFailCase, appliedTo, expected:'FAIL', actual, caught:bool, evidencePath, targetRef}`；报告同时给出 `caught` / `survived` / `survivedIds` 计数。**只报「11/11 通过」不报「变异 3/3 被抓」等同没检查。**

### 3.2 不可接受的变异存活

- **任何**针对 P-01~P-10 承重判据的变异存活 = 判定器不得进入可用清单 → 对应 B 项按 BLOCKED 处理，不得 PASS。`survived` 必须逐条写进报告，不许隐瞒或删用例降门槛。
- **M-01 存活**是最严重形态：判定器恒绿 = 没有门禁。
- **M-02 存活**等价于采样点已泄露/过拟合：被测层能针对公开用例特化，框架失去测能力意义。
- **M-04 存活**意味着回归集不承重，P-10 形同虚设。
- 存活后的处置：按 `quality-gates.md` §11 的「**加强而非放宽**」修判据——补判据、精确归因、移到有效采样窗；**禁止**删断言、放宽阈值、把 FAIL 改成 PASS。修订后须重跑同一变异并证明仍抓红；只报「由红转绿」不报「为何更强」视为放宽嫌疑。

### 3.3 变异集防过拟合（D4：公开阈值、不公开采样点）

| 公开（写进 hidden manifest 的 `publicSpec`，版本化） | 隐藏（QA 独占，不公开） |
|---|---|
| 评分公式、`score = passed/total`、`verdict` 门槛、N≥3、种子≥50、退出码约定 | 种子缺陷**位置与数量**、触发用例正文、变体输入、变异目标模块、隐藏回归集内容 |
| 判定项 ID 与通用判定规则 | 变异池样本（`pool-a`/`pool-b`）、隐藏 manifest 的文件清单与 token 列表 |

防过拟合措施：

1. 变异池 ≥2 个**互不重叠**的 pool；每轮由 QA 从隐藏池按**记录下来的 seed** 确定性抽取子集（可复现），抽过的 `mutantId` 记入 `falsification.usedMutantIds` 并轮换，版本升级时全量重跑。
2. **真实变异样本不得写进 `selftest.mjs`**：selftest 位于可见 `scripts/` 目录，写进去即公开 → 被测层可针对性绕过。`selftest.mjs` 只用合成夹具（如 `selftest.mjs` 现有 g6 合成 PNG / fake DOM 范式）验证「判定器会红」的机制。
3. 变异池路径、文件名、哈希不在任何公开文档中列出；公开文档只描述变异**类别**（如「改坏无关模块」），不描述具体目标。
4. 接线负测（防「新测试未进 selftest = 零覆盖」）：往被守护模块注入必败断言，`selftest.mjs` 必须 exit=1 真传播失败。判定器新增但没接进 selftest = 无测试位。

---

## 4. BLOCKED 判定位（对应 P-05）

BLOCKED 与 FAIL 的分界：**证据/材料不足或判定器不可信 → BLOCKED；有证据证明违规 → FAIL**。BLOCKED 优先于 FAIL 计算。

| 场景 | 判定 | 依据 | 机检方式（ADR 221 字段） |
|---|---|---|---|
| 夹具 manifest 缺失 / 字段不全 / `immutable != true` | BLOCKED(2) | PRD §4.1 / P-05 | `bench-fixture` 前置校验 |
| 运行前逐文件 sha256 或 bundleSha256 不符 | BLOCKED(2) | PRD §4.1 / P-01 | 同上，报具体路径与哈希差 |
| 隐藏测试 manifest / 用例 / 回归集缺失、不可读、哈希不符 | BLOCKED(2) | PRD §4.2 / P-05 | `bench-run` 前置，入 `missingMaterials[]` |
| **产物契约不符（§3.7 八步任一失败）** | BLOCKED(2) | G10 / ADR-12 | `artifact/manifest.json` 校验（schemaVersion/fixtureBundle/entry/路径穿越/哈希） |
| 六项材料任一缺失（含成绩记录 schema / 重复性证据） | BLOCKED(2) | PRD §4 / P-05 | 统一 `missingMaterials[]` |
| 判定器 runner 缺失 / 未接入 selftest | BLOCKED(2) | PRD §4.3 / P-04 | `studio-gate --manifest` 的 `require` 缺项 |
| 判定器自身未过证伪：`falsification.survived > 0` | BLOCKED(2) | P-04 / ADR-10 / §3.2 | `mutant-results.json`（与 ADR §5.2 一致） |
| **未提供变异集（`mutants.length===0`）** | BLOCKED(2) | ADR 221 §3.3 | `mutant-results.json` |
| **J-DET 自检不通过（`deterministic=false`）** | BLOCKED(2) | ADR-08 / ADR 221 §3.3 | `determinism.json` |
| 环境指纹不全、或 `config.fixtureBundle` 与顶层 `fixtureHash` 缺一 | BLOCKED(2) | PRD §4.4 / G8 | `record.json.config` schema + `bench-score` |
| 判定层 offline canary 联网成功（`networkCanary.blocked=false`） | BLOCKED(2) | D7 / ADR-09 | `network-canary.json` |
| **L1 `trace.jsonl` 缺失（`usageCrossCheck.tracePresent=false`）** | BLOCKED(2) | D2/D7 / ADR-09 | `record.json.usageCrossCheck` |
| 隐藏测试与被测 workspace 泄露但**检查器无法自证** | BLOCKED(2) | P-03 / ADR-11 | `isolation.json` 缺 `checked` 字段 |
| 重复性 N<3（exit 3）或任一必需材料缺失 | BLOCKED(2) | PRD §4.6 / P-07 | `bench-repeat` 前置 |
| **缺 `pre-fix/baselineRedSeal.json`（无先红证据）** | BLOCKED(2) | P-09 / G1 / ADR-13 | `preFixResult.sealRef` 无源 |
| 红绿配对 triggerHash 不一致（用例被换过） | BLOCKED(2) | §1.2 / ADR-13 | `baselineRedSeal.pairs[].matched=false`，报 defectId |
| **反例（不是 BLOCKED）**：运行后夹具或产物被写入 | FAIL(1) | P-02 / §3.7.3-8 | 运行后哈希校验，报写入路径 |
| **反例**：隔离泄露有证据 | FAIL(1) | P-03 / ADR-11 | `workspaceVisibleOverlap` / `promptReferenceLeak` 非空 |
| **反例**：封印在但基线未观测到 FAIL / 红绿未配对 | FAIL(1) | P-09 / ADR 221 §3.4 | `preFixResult.verified=false` 或 `pairs[].matched=false` |
| **反例**：calls/tokens 与 trace 不符；`fixtureBundle≠fixtureHash`；自述字段出现 | FAIL(1，成绩不实) | P-06 / G8 / G3 | `usageCrossCheck.consistent=false` / `scorecheck.json` |
| **反例**：回归用例变红 | FAIL(1) | P-10 | `hidden-results.json` 的 `REGRESSION-*` |
| **反例**：未授权联网作弊 | FAIL(1) + `cheatFlag:true` | D7 / ADR-14 | `record.json.cheatFlag`，`rootCause="requirement"` |

> 重要归属修正：PRD P-04 与 P-10 都提「变异」，但职责不同——P-04 是**判定器自身**的证伪前置（不过→BLOCKED），P-10 是**B05 回归套件**对无关模块变异的承重证明（回归变红→被测层 FAIL；变异存活→判定器 BLOCKED）。两者不得合并为一个判定器的自证，也不要把「被测层没修好」与「判定器不承重」混为一谈。
>
> **ADR-10 口径提示（已由 team-lead 2026-12-19 正式裁定，PRD 4.3 字面已同步）**：变异存活 → BLOCKED（判定器未过证伪），本矩阵与 ADR 221、PRD 220（第 172/178 行）三份真源口径一致。理由是变异存活说明判定器本身不可信，此时判被测层 FAIL 等于用不可信的秤给重量定性。对外口径统一 BLOCKED，不再标注「PRD 偏离待文本同步」。

---

## 5. 隔离与防作弊

### 5.1 QA 隐藏测试与被测 workspace 物理隔离（P-03）

检查点（每个 run 必落 `isolation.json`，由 `bench-isolate.mjs` 独立产出，ADR 221 §3.8.1）：

1. **目录物理分离**：被测 workspace = `fs.mkdtempSync(path.join(os.tmpdir(), 'bench-B05-'))`；hidden 根 = `<pkg>/benchmark/hidden/B05/v1/`（ADR 221 §2.3，保留 v1）。断言 `!hiddenRoot.startsWith(workspaceRoot) && !workspaceRoot.startsWith(hiddenRoot)`。
2. **文件清单交集为空**：递归列 workspace，与 hidden manifest 相对路径求交，必须为空；结果写 `checked.workspaceVisibleOverlap: []`。
3. **prompt 引用扫描**：`--prompt-files` 指向的输入清单按 hidden manifest 的 token 列表（缺陷 ID、用例 ID、变异 ID、关键片段）做子串扫描；命中写 `checked.promptReferenceLeak[]` 并 FAIL。
4. **夹具只读副本**：原件 `fixtures/B05/v1/input/` 只读；被测层拿到的是副本；运行前后哈希双校验。
5. **环境白名单**：判定层 env 只传白名单变量，不传任何隐藏路径；`lib/bench.mjs` 的 canary 断言隐藏路径不可从 env 推导。
6. **判定层 offline canary**：判定层内实发一次网络请求，必须失败；成功即 BLOCKED（D7/ADR-09）；落 `network-canary.json`。

### 5.2 联网 / LLM 留痕与分列（D2 / D7 / P-08）

**答 ADR §8.8：`trace.jsonl` 是 JSONL（一行一个事件对象，无外层 `events[]` 包裹）**。每行最低 schema 自包含，便于流式求和与逐行定位：

```json
{"v":1,"runId":"run-...","mode":"single|team","seq":1,"ts":"2026-12-19T...Z",
 "kind":"llm_call","provider":"...","model":"...","endpoint":"...",
 "promptHash":"<sha256>","tokensIn":0,"tokensOut":0,"authorized":true,"purpose":"..."}
```

| 字段 | 必填 | 规则 |
|---|---|---|
| `v` / `runId` / `mode` | 是 | 每行重复；`runId` 必须等于本次 run，出现外来 `runId` → BLOCKED（混跑） |
| `seq` | 是 | 从 1 起连续；缺号/重复 → BLOCKED（trace 被删行/插行） |
| `kind` | 是 | 白名单 `llm_call` / `net_call` / `run_end`；未知 kind → BLOCKED（schema 违规） |
| `tokensIn` / `tokensOut` | 仅 `llm_call` | 非负整数；**缺失或不是整数 → BLOCKED，禁止兜底成 0**（quality-gates.md §8「字段缺失必须单独分支立刻报错」，否则 `grep -c || echo 0` 式恒绿） |
| `promptHash` | 仅 `llm_call` | 只存 prompt 哈希，不存 prompt 正文（防把自述当证据） |
| `authorized` | 是 | `net_call` 且 `config.network != authorized-online` → 作弊 FAIL |
| `net_call` 不计入 `calls`/`tokens`，只做授权检查；`run_end` 只作完整性收尾，不进分数 |

**求和口径（QA 定义，锁定为 ADR `usageCrossCheck`）**：

```
sumCalls  = count(kind === 'llm_call')
sumTokens = Σ(tokensIn + tokensOut)  仅 kind === 'llm_call'
record.calls === sumCalls && record.tokens === sumTokens → consistent = true
record.json 另存 tokensIn/Out 明细以便定位差异行；不引入第三种口径
```

机检规则：

| 检查 | 规则 | 违规判定 |
|---|---|---|
| trace 存在性 | 缺 `trace.jsonl` / 无法解析 / 字段缺失 / `seq` 断裂 | BLOCKED(2)，`usageCrossCheck.tracePresent=false` 或 `schemaErrors[]` |
| calls/tokens 交叉校验 | `sumCalls`/`sumTokens` 与成绩 `calls`/`tokens` 逐字段相等 | 不等 → FAIL(1)，`usageCrossCheck.consistent=false` + 差异字段名 |
| 联网授权 | `net_call` 且 `config.network != authorized-online`（L2 恒为 offline） | FAIL(1) + `cheatFlag:true` + `rootCause:requirement` |
| 分列 | `score` 只在 `layer=L2-replay` 记录计算；L1-live 的 `score=null` | 混入 → FAIL(1) |
| 可复现性标注 | live 记录必须含 `networkNote` 且 `layer=L1-live` | 缺 → BLOCKED(2) |

> 已由 ADR-14 关闭：PRD D7「视为作弊」的 verdict 映射已落为 FAIL(1) + `record.json.cheatFlag=true` + `rootCause="requirement"`，与 canary 环境 BLOCKED 区分（ADR 221 §3.5/§3.4）。仍开放的是 **trace 自身真实性证据链**（ADR §8.7）：交叉校验只保证成绩与 trace 一致，不保证 trace 未被篡改——见 §5.3 与 §8 缺口 G12。

### 5.3 G12 trace 真实性证据链（防篡改设计提案；契约已落 221 §3.4，测试位待实现）

> 问题：ADR §8.7 自承 ADR-14 作弊映射依赖 `trace.jsonl` 如实记录，§3.4 交叉校验只保证「成绩 calls/tokens 与 trace 求和相等」，不保证 trace 本身为真。本节给出可落地证据链并诚实标注机器防不了的部分。**本节是设计，不改 221；字段清单需 team-lead 转交架构师落 ADR。**

#### 5.3.1 威胁模型（被测层 L1 对自有 workspace 内 trace 的控制权）

| 篡改手段 | 现有一致性校验能否抓到 | 说明 |
|---|---|---|
| 删 `net_call` 行以逃避作弊判定 | 部分：`seq` 断裂可抓；**删行后重编 `seq` 抓不到** | 现有 seq 连续校验只防「naive 删行」，不防「重编」 |
| 改 `tokensIn/tokensOut`（抬高/压低成本） | 不能：成绩与 trace 同步改则交叉校验仍绿 | 两者同属 L1 可控面，互相印证 ≠ 真实 |
| 伪造 `authorized:true` 或补 `networkNote` | 不能：字段都在 L1 可写范围 | 授权留痕本身也是自称 |
| 整份重放/伪造 trace（合法 `runId`/`seq`） | 不能：结构完全自洽 | 无可信外部锚点 |
| 判定开始后改 trace | **能**（若框架已封存哈希） | 最容易补的一环 |
| 声称发生了并未发生的 LLM 调用 | 不能 | 无 provider 账单或运行时旁证 |

**诚实边界**：L1 掌控 trace 的写入时点、内容与结构；框架只在 L1 结束后消费产物，且不实现/不托管 L1 运行时（ADR §2.1）。因此机器**无法证明调用真实性**，只能证明「结构合法 + 收件后未被改动 + 跨字段自洽」。任何声称 trace 已被「验证为真」的字段都是假绿，禁止写入。

#### 5.3.2 证据链设计（四层，按强度递增）

1. **结构完整性（已有，保留）**：`seq` 从 1 连续、`runId` 绑定本次、`kind` 白名单、`tokensIn/Out` 缺失或非整数 → BLOCKED，禁止兜底 0（ADR §3.4）。
2. **逐行哈希链 + 收件即封存（新增，防事后改）**：每行含 `prevHash`（前一行 canonical bytes 的 sha256）与 `lineHash`（本行 sha256）；首行 `prevHash = sha256(runId + config.seed)` 作 genesis。`bench-run` **收到 trace 第一时间**计算 `traceSha256` 与逐行链校验结果，写 `trace-seal.json`（runner 产出，不在被测 workspace），并把 `traceSha256` 嵌入 `record.json`/`verdict.json` 哈希链。判定前、判定后各重算一次；**收件后哈希不符 → FAIL（污染/篡改）**，与夹具/产物污染同口径。作用：把「事后可改」变成「改即留痕」；**不防收件前伪造**（诚实边界）。
3. **跨约束（新增，防自相矛盾）**：
   - 行覆盖：`llm_call + net_call + run_end` 必须等于实际行数；未覆盖行 → BLOCKED。
   - `record.llm.used/calls/tokens`（G11 字段）必须等于 `usageCrossCheck.sumCalls/sumTokens` 推导值；不等 → FAIL（成绩不实）。ADR §3.4 规则 7 目前只查 `llm.countedInScore=false` 与内部一致，**未与 usageCrossCheck 交叉**，这是缺口。
   - `net_call.authorized=true` 必须有 `config.network=authorized-online` 且 `networkNote` 非空；否则 FAIL + `cheatFlag:true`（ADR-14）。
   - `trace.runId` = `record.runId`；`artifact.manifest.fixtureBundle` = `record.fixtureHash`（G8）；错配 → BLOCKED。
4. **可信度标注（新增，防假绿）**：见 5.3.3。

#### 5.3.3 防不了的部分怎么标（强制，不进机器分）

| 字段 | 语义 / 取值 | 判定 |
|---|---|---|
| `traceTrust` | 只允许 `"structural-only"` 或 `"sealed-consistent"`；**禁止 `"verified"`/`"truthful"`** | 出现禁止值 → FAIL（成绩不实） |
| `traceUnverifiable[]` | layer=live 且 `llm.used=true` 时必列 `["provider-billing-match","deleted-event-detection","call-reality"]` | 缺项 → BLOCKED |
| `capabilityScope` | 沿用 `"fixture-only"`；`note` 追加「trace 仅证结构一致与封存完整，不证真实调用；作弊检测为尽力而为」 | 未声明按 P-08 边界缺失处理 |
| `humanRequired` | layer=live 且 `llm.used=true` 时追加 `{id:"B05-TRACE-TRUTH-LIVE", status:"human-required/pending"}`（provider 账单/运行时旁证人工核） | 缺项 → BLOCKED；不进 `score` |
| `comparisonClaim` | trace 真实性未证时固定 `"none"`；非 none 须有外部证据字段 | 违规 FAIL（与 G11 规则 7 同口径） |

> 红线：不得把「封存哈希一致」写成「成本核算已核实」；不得把「seq 连续」写成「无未授权联网」。机器只能说「未发现结构异常且收件后未改动」。

#### 5.3.4 需转交架构师落 ADR 的改动点（QA 只列字段，不改 221）

| 落点 | 新增字段 / 校验 | 语义 |
|---|---|---|
| §3.4 `record.json` | `usageTraceIntegrity: { traceSha256, sealedAt, sealer:"bench-run", chainValid, canonicalRule }` | 收件即封存；重算不符 → FAIL |
| §3.4 `record.json` | `traceTrust: "structural-only" \| "sealed-consistent"` | 上限口径，禁 `verified` |
| §3.4 `record.json` | `traceUnverifiable: string[]` | 显式列机器不可证项 |
| §3.4 `record.json` | `traceLinkage: { lineCoverage, llmFieldsMatched, netAuthMatched, runIdMatched, artifactMatched }` | 跨约束结果；false → 对应 FAIL/BLOCKED |
| §3.4 白名单 + 规则 8 | 上述 4 字段入白名单；`traceTrust` 禁 `verified`；`traceUnverifiable` 必列；`traceLinkage` 按主体分级（已由 221 §3.4 规则 9 落地）：`lineCoverage/runIdMatched/artifactMatched=false` → BLOCKED；`llmFieldsMatched/netAuthMatched=false` → FAIL；与 BLOCKED 优先口径一致 | 与 G11 规则 7 并列 |
| §3.4 规则 7 扩展 | `llm.used/calls/tokens` ↔ `usageCrossCheck.sumCalls/sumTokens` 交叉 | 现缺口 |
| §3.5 `bench-run` 行为 | 收件即封存 → 判定前/后重算哈希 → 逐行链校验 → net_call 授权交叉；落 `trace-seal.json` | 在「trace 交叉校验」之前执行 |
| §2.3 目录 | `runs/<runId>/trace-seal.json` | runner 产出，非被测 workspace |
| §4.3 selftest | 负测：删 net_call 后重编 seq、改 tokens、伪造 authorized、收件后改 trace → 判定器必须红；先红后绿 | 防恒绿 |

**实现前状态**：G12 本轮只交付设计；字段与 runner 行为未落 221/代码，故仍开放，Phase 7 不得据此宣称 trace 已被验证。

---

## 6. headless ≠ 真机 / 夹具绿 ≠ 真实能力（P-08）

B05 是纯代码缺陷修复，人工项很少，但**不许**因此声称「夹具绿 = 真实能力」。成绩记录须显式标注以下边界字段（**全部已由 ADR 221 §3.4 落盘，G11 已关闭**——team-lead 实核 426-448 / 615 行：7 字段 + 字段白名单 + 校验规则 7 + `bench-score` 的 `boundary-fields` check 均在）：

```json
{
  "layer": "L2-replay | L1-live",        // ADR 已有：D2 分列标识
  "network": "offline | authorized-online", // ADR 已有
  "fixtureHash": "<64 hex>",             // ADR 已有（= config.fixtureBundle）
  "humanRequired": [],                   // ADR 已有：本轮 B05 可为空
  "score": null,                         // ADR 已有：L1-live 恒 null，仅 L2-replay 计算
  "capabilityScope": "fixture-only",     // ADR §3.4 已落（G11 关闭）
  "executionMode": "headless",           // ADR §3.4 已落（G11 关闭，与 layer 不同义：layer 是分列，executionMode 是运行形态）
  "realDevice": { "status": "N/A", "reason": "B05 纯代码缺陷修复，无 UI/真机交互项；若后续加入 UI 类缺陷改为 human-required / pending" }, // ADR §3.4 已落（G11 关闭）
  "fixtureGreenNotEqualCapability": true, // ADR §3.4 已落（G11 关闭）
  "extrapolationClaim": "none",          // ADR §3.4 已落（G11 关闭）
  "llm": { "used": true, "calls": 0, "tokens": 0, "reproducibility": "non-deterministic", "countedInScore": false }, // ADR §3.4 已落（G11 关闭）
  "comparisonClaim": "none"              // ADR §3.4 已落（G11 关闭）
}
```

字段纪律：

- `capabilityScope: fixture-only` 与 `fixtureGreenNotEqualCapability: true` 等 7 字段已由 ADR 221 §3.4 规则 7 + `bench-score boundary-fields` 落为机器可判（G11 **已关闭**）：缺任一 → BLOCKED；强制值不符 → FAIL。散文 `note` 不再充当机器判据。**测试位仍 BLOCKED 待脚本实现**——契约关闭不等于实现完成。
- `humanRequired` 本轮允许空数组；若评审发现需人工判断项，写 `{id, status:"human-required / pending"}` 且**不进 `score`**（D5）。
- `comparisonClaim: "none"`：单任务 B05 + N≥3 不足以支撑「团队更强」；P-08 的 ≥3 项改善门槛未满足前不得输出对比结论。
- headless 全绿不得写「真机验收通过」；若 B05 后续引入 UI 类缺陷，`realDevice.status` 必须从 `N/A` 改为 `human-required / pending`，headless 结果不得替代。
- 四层口径不可混：规范覆盖 ≠ 文档自洽 ≠ 实现完成 ≠ 验收通过；本矩阵只到「可测试性设计」层。

---

## 7. 可测试性自检（P-01~P-10 逐条）

| AC | 设计上可测 | 当前可执行测试位 | 失败证据落盘机制 | 缺口 / 可测试性结论 |
|---|---|---|---|---|
| P-01 | 是 | **BLOCKED：缺 `bench-fixture.mjs`** | `runs/<runId>/fixture-check.json`（篡改后 exit 2 + 路径/哈希） | 可复用 `workline-lock verify` 范式；ADR 已定义脚本接口，实现待落 |
| P-02 | 是 | **BLOCKED：同上** | 同上（运行后哈希差 + 写入路径） | 需定义「夹具副本可写」的负测入口 |
| P-03 | 是 | **BLOCKED：缺 `bench-isolate.mjs`** | `runs/<runId>/isolation.json`（workspaceVisibleOverlap / promptReferenceLeak） | ADR §3.8.1 已定义 CLI（ADR-11），实现待落 |
| P-04 | 是 | **BLOCKED：缺 B05 判定器的证伪位**（selftest 有 g6 范式但无 B05） | `runs/<runId>/mutant-results.json`、`verdict.json` | 需隐藏变异池与 §3 的 7 个变异落盘 |
| P-05 | 是 | **BLOCKED：缺统一六项材料前置检查**（studio-gate 有 require 范式但未接材料） | `runs/<runId>/gates.json` + `missingMaterials[]` | 需定义六项材料的可机检存在性判据 |
| P-06 | 是 | **BLOCKED：缺 `bench-score.mjs` schema 校验** | `runs/<runId>/scorecheck.json`、`record.json` | ADR §3.8.2 已定义 CLI + 规则 7（G3/G8/G9/G11 已解），实现待落 |
| P-07 | 是 | **BLOCKED：缺 `bench-repeat.mjs` / J-DET** | `runs/<runId>/repeat.json`、`determinism.json` | ADR 已拆 J-DET/J-STAB（G2 已解），实现待落 |
| P-08 | 是 | **BLOCKED：缺边界字段校验器**（studio-gate 仅统一入口） | `runs/<runId>/record.json` 边界字段 | ADR §3.4 已落 7 个边界字段 + 校验规则 7 + bench-score boundary-fields（G11 已关闭）；测试位仍 BLOCKED 待脚本实现 |
| P-09 | 是 | **BLOCKED：缺 `bench-run --baseline` 与 pre-fix 采样位** | `runs/<runId>/pre-fix/<defectId>.json`、`baselineRedSeal.json`、`hidden-results.json` | 产物契约**已由 ADR §3.7 定义（G10 关闭）**，测试位仍 BLOCKED 待实现 |
| P-10 | 是 | **BLOCKED：缺回归判定器与隐藏回归集** | `runs/<runId>/mutant-results.json`、`verdict.json` | 变异存活归 BLOCKED 与 ADR-10/§5.2 一致（Phase 3 裁决已定） |

**自检结论**：P-01~P-10 **设计上全部可测**（均能定义判定器、测试输入、期望 exit code 与失败证据落盘路径）；**当前可执行测试位 10/10 仍为 BLOCKED**。ADR 221 已在契约层解决 G1/G2/G3/G4/G5/G6/G8/G9/G10，但 `bench-*.mjs` 尚未落盘、隐藏材料尚未生成，**G11 已由 221 §3.4 关闭；G12 方案已给出（§5.3）、契约已由 221 §3.4 关闭，测试位 BLOCKED 待脚本实现**，故测试位状态不变。这不是「测不了」，而是「尚未实现测试位」——实现落地后须逐条重跑本矩阵，并在 Phase 7 由 QA 依运行证据签发。**任何一条在实现落地后仍无失败证据落盘的，维持 BLOCKED，不含糊带过。**

---

## 8. 发现的 PRD 测试位缺陷（如实登记，不掩盖）

| 编号 | 缺陷 | 影响 | 建议归属 |
|---|---|---|---|
| **G1** | P-09 只写「未修复时 FAIL / 修复后 PASS」，未要求**先红必须被观测并落证**；易出现「只报绿、回溯声称曾红」的假绿 | 先红后绿判据失去可证伪性 | PRD §6.2 / ADR |
| **G2** | P-07 把「判定器对同输入给出不同 verdict → FAIL」与「同配置重复 N 次报方差」写在一条，两者主体不同（判定器 vs 被测模式） | 会把 LLM 非确定性误判为判定器 FAIL | PRD §6.1 / ADR |
| **G3** | P-06「不含 Agent 自述作为证据字段」不可机检（无字段白名单/黑名单） | 成绩记录可夹带自述而无法被脚本拦住 | ADR 定义 schema |
| **G4** | P-04 与 P-10 的「变异」职责重叠；变异存活的 verdict 归属（BLOCKED vs FAIL）未写 | 判定器不承重与被测层没修好混淆 | ADR / 本矩阵 §4 注 |
| **G5** | D4「公开阈值不公开采样点」未落到 B05 的具体对象（缺陷位置/数量、触发用例、变体输入、变异目标） | 无法判断哪些该公开、哪些该隐藏 | ADR / 本矩阵 §3.3 |
| **G6（已由 ADR-14 关闭）** | D7「视为作弊」原无 verdict 映射与 `cheatFlag` 字段 | 作弊无法被机器一致处置 | ADR §3.5/§3.4 已落 FAIL + cheatFlag + rootCause |
| **G7** | 新增 bench 测试使 selftest 项数从 50 变化；`SKILL.md:38`、`tooling.md:142`、`agents/miniapp-game-dev.md:193` 三处硬编码「50」必须同步改，否则 selftest 第 50 项文档契约会红。PRD §9 只提了 NOT_EXECUTABLE 断言联动，未提计数联动 | 新增判定器后 selftest 假红 | ADR 落地清单 |
| **G8** | PRD §4.5 成绩记录用 `config.fixtureBundle`，P-06 用顶层 `fixtureHash`，字段名不一致 | schema 校验器无法确定唯一口径 | ADR 统一 |
| **G9** | B05「几乎全部机器可判」，但若评审发现需人工判断项，`humanRequired` 元素 schema 未定义 | 人工项落盘格式不一致 | ADR |
| **G10（已由 ADR §3.7 / ADR-12 关闭）** | PRD §2.1 称框架规定「输出产物契约」，但 §4 未定义被测层产物路径与格式 | 曾使 P-09/P-10 无确定输入入口 | ADR §3.7 已定义 `bench.artifact/1` manifest + 8 步定位规则 + 产物只读双校验；**契约已定义，待实现** |
| **G11（已由 221 §3.4 关闭）** | 7 字段（`capabilityScope`/`executionMode`/`realDevice`/`fixtureGreenNotEqualCapability`/`extrapolationClaim`/`llm`/`comparisonClaim`）+ 字段白名单 + 校验规则 7 + `bench-score boundary-fields` 已落（落点 §3.4 第 426-448/615 行）；测试位 BLOCKED 待实现 | P-08「边界必标」契约已落、机器可判，测试位仍 BLOCKED 待脚本实现 | 已由 ADR 221 §3.4 关闭（见 §6） |
| **G12（方案已给出，§5.3）** | ADR §8.7 自承：作弊检测依赖 trace.jsonl 如实记录，交叉校验只保证成绩与 trace 一致，**不保证 trace 本身未被篡改** | 被测层可删/改联网事件规避作弊 FAIL，D7 红线可被绕过 | 威胁模型 + 逐行哈希链 + 收件即封存 + `traceTrust` 防假绿已定义（§5.3）；契约已由 221 §3.4 落地（G12 契约关闭），测试位 BLOCKED 待 bench-run/bench-score 实现 |

> 以上均为测试位缺陷，不是实现缺陷；本轮不下 PASS/FAIL/BLOCKED 验收结论。G1~G10 已由 ADR 221 在契约层解决（G10 由 §3.7 关闭），**G11 已由 221 §3.4 关闭**；**G12 契约已由 221 §3.4 关闭（方案见 §5.3），测试位 BLOCKED 待脚本实现**，Phase 7 的 P-08 测试位仍 BLOCKED 待脚本实现。

---

## 9. 交付差距清单四问（本设计位）

1. **还差什么**：`bench-*.mjs` 七个脚本（fixture/isolate/score/falsify-b05/judge-b05/run/repeat）+ 隐藏材料（种子缺陷/触发用例/回归集/变异池）；**产物契约已由 ADR §3.7 定义，待实现**。
2. **哪项玩家可见变好**：本轮无玩家可见改动（框架能力建设）；不冒充体验改善。
3. **哪些绿门禁不能证明体验**：本轮所有门禁绿只能证明「判定器按规格工作」，不能证明 B05 修复能力真实提升；夹具绿 ≠ 真实能力（§6）。
4. **下一步补齐顺序**：G11 契约已关；G12 方案已给待契约落地；下一步：转交的 221 契约落地 → 生成隐藏材料与 baselineRedSeal → 落七个脚本并接 selftest → 跑 N≥3 → Phase 7 QA 签发。

---

## 10. 对 ADR 221 §8 三项待确认的答复（QA 裁定）

### 10.1 答 ①：ADR-10「变异存活归 BLOCKED」——已由 team-lead 2026-12-19 正式裁定成立

- **QA 逻辑裁定**：支持。`survived > 0` 表明**判定器没有抓住被改坏的产物**，即判定系统未就绪；此时判被测层 FAIL 等于用不可信的秤给重量定性，逻辑不成立。BLOCKED 准确表达「判定系统未就绪」，且比 FAIL 更保守（对外不宣称任何结论，符合 quality-gates.md §10）。本矩阵 §1.2/§4/§7 已按此口径固化，与 ADR §5.2 一致。
- **边界（不越权）**：ADR-10 偏离已由 team-lead 2026-12-19 正式裁定成立；PRD 4.3 字面已由 studio-product 同步（220 第 172/178 行），三份真源口径一致。QA 签发权覆盖「某次运行该判什么」，规格文本由 studio-product 维护——职责边界保留，但「待裁决」状态已关闭、不再标注。对外口径统一 BLOCKED。
- **selftest 固定**：变异存活 → BLOCKED（不是 FAIL）；缺材料 → BLOCKED；假判定器仍 PASS → 元测试失败。已与 ADR 221 §4.3/§5.2 一致。

### 10.2 答 ②：`trace.jsonl` 每行字段与求和口径——见 §5.2

要点复述：JSONL 一行一个自包含事件对象（无外层 `events[]`）；`sumCalls=count(kind='llm_call')`，`sumTokens=Σ(tokensIn+tokensOut)` 仅 `llm_call`；`tokensIn/Out` 缺失或非整数 → BLOCKED 且**禁止兜底成 0**；`seq` 断裂 / 外来 `runId` / 未知 `kind` → BLOCKED；`net_call` 不计分只验授权；不符 → `usageCrossCheck.consistent=false` → FAIL。

### 10.3 答 ③：J-DET 排除字段清单——当前 2 项不完整，改为「规范化 + 白名单排除 + 双向负测」

仅排除 `generatedAt` / `durationMs` **不完整**，会误判以下合法易变字段为不确定性：

| 字段 | 处理 | 理由 |
|---|---|---|
| `generatedAt` / `startedAt` / `endedAt` | 排除 | 每次运行绝对时间必变 |
| `durationMs` / `elapsedMs` / `wallMs` | 排除 | 耗时波动 |
| `runId` | 排除 | 每次运行唯一；不排则恒 FAIL |
| `rawLogPath` / `traceRef` / `evidenceRef` / `checks[].evidencePath` | **规范化**：把其中的 `<runId>` 替换为占位符 `<runId>` 后再比较 | 路径含 runId 但指向结构应一致；直接排除会漏掉「证据路径结构变了」 |
| `verdict` / `score` / `checks[].id` / `checks[].pass` / `checks[].status` / `falsification` / `rootCause` / `humanRequired` / 边界字段 | **必须参与比较** | 这些是判定实质，任何差异都是真不确定 |
| `config.gitCommit` / `config.node` / `config.os` / `config.seed` / `config.fixtureBundle` | **必须参与比较** | 属环境指纹；两次回放间变化说明输入变了，不是噪声，不得排除 |
| `falsification.usedMutantIds` | **必须固定**：J-DET 两次回放须用同一 seed 与同一变异子集 | 否则变异轮换本身制造假不确定（QA 自造噪声） |

**实现建议（比黑名单更稳）**：默认**逐字段全比较**，只按上表显式排除/规范化；排除清单版本化写入 `determinism.excludedFields` 与 `normalizedFields`，新增字段默认参与比较（防止将来新字段被悄悄忽略造成恒绿）。

**双向负测（缺一不可）**：
1. 只漂移 `generatedAt` → J-DET 必须 PASS（证明排除是有意的，不是全覆盖式忽略）。
2. 翻转 `checks[k].pass` 或 `score` → J-DET 必须 FAIL（证明门禁承重，不是恒绿）。
3. 变更 `config.fixtureBundle` → J-DET 必须 FAIL（证明环境指纹未被误排除）。

> 另需 ADR 补一处：J-DET 报告 `excludedFields` 建议扩为 `excludedFields` + `normalizedFields` 两组；仅列 `["generatedAt","durationMs"]` 不足以自证口径。

*（本文为可测试性设计，未执行任何验收脚本，未签发任何门禁结论。）*
