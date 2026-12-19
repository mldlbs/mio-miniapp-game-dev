# 225 · B05 可执行 Benchmark 独立 QA 签发报告（T8）

> 判定主体：**studio-qa（独立验证工程师「灵鉴」）**。本人未参与 T1~T7 任何脚本/夹具/隐藏材料实现，本报告全部结论来自本人**亲自实跑**的命令输出，不采信任何开发者自述、日志结论或 selftest 内部断言。
>
> 本轮权限：**只读 + 仅写本报告**。未修改任何脚本/夹具/hidden/docs(除本报告)/selftest/git。
>
> 判定口径：**只认运行证据，不认总结**。每项贴命令 + exit code + 关键输出。

---

> **证据可复核性补充（2026-12-19）**：本报告记录了独立 QA 的命令与摘要，但仓库未随报告保存对应原始 stdout/stderr、driver 源码及逐项机器结果文件；hidden 用例正文按设计不公开。故第三方仅凭仓库内容**不能独立重放并验证本报告的 5/5、8/8、3/3 结果**。`LOCAL-PASS` 是签发时 QA 的历史结论，不等于当前仓库内存在完整证据包。后续签发必须附带脱敏的机器证据索引（文件 SHA-256、命令、exit code、工具/commit 指纹），原始 hidden 内容留在受控 QA 存储中。

## 一、总判定

| 项 | 结论 |
|---|---|
| **签发 verdict** | **LOCAL-PASS（实现层可证）** |
| **对外口径** | **BLOCKED** —— 真机 G5/G6 未验、审美未签、未上真 Mini App；**不得宣称「B05 已可执行 / 已验收 / 通过玩家验证」** |
| 门禁通过数 | 5/5 实跑项全绿（md5 对账 / selftest / 反例判红 / 证伪纪律 / 隔离红线） |
| 变异（证伪）结果 | **3/3 输入层变异被抓**（强制值违规→FAIL、分级 BLOCKED 项→BLOCKED、缺字段→BLOCKED）；反例基线 8/8 承重 |
| G6 结论 | **G6=N/A（非对齐任务）** —— 本轮对象是 benchmark 判定器工具链的可执行化，不是对参考游戏的对齐/复刻/重做；故无骨架/换皮/parity 可比。真机体验与审美仍属 human-required，见对外 BLOCKED 清单 |
| note 声明 | 成绩记录 `note:"不代 QA 签发"` 仅是字段纪律；`no-self-report` check 禁止自述字段进入成绩。**本报告才是签发主体**，任何脚本输出的 PASS 都不等于 QA 功能验收 |

---

## 二、实跑项 1：md5 对账（防验收后偷改）

命令：`md5sum <8 脚本> <5 文档>`（工作根 `.../miniapp-game-dev`）。全部实测值与 team-lead 给定期望值逐位一致，**无 DRIFT**。

| 文件 | 期望 md5 | 实测 md5 | 判定 |
|---|---|---|---|
| bench-falsify-b05.mjs | c4af09626c206a064ea91c9725c9308b | c4af09626c206a064ea91c9725c9308b | ✅ |
| bench-fixture.mjs | 8a6a10c6165b0ff0a14473bd7ab602be | 8a6a10c6165b0ff0a14473bd7ab602be | ✅ |
| bench-isolate.mjs | 02a5428227aaa46fdd9a76fb744a9e38 | 02a5428227aaa46fdd9a76fb744a9e38 | ✅ |
| bench-judge-b05.mjs | 5b41b48ebba2fd673f74d3642bc6bf2d | 5b41b48ebba2fd673f74d3642bc6bf2d | ✅ |
| bench-repeat.mjs | 5a6dc5698b62afbc0072d69c8cc8db51 | 5a6dc5698b62afbc0072d69c8cc8db51 | ✅ |
| bench-run.mjs | f69cb5c927aba9d7726597762f9c73e5 | f69cb5c927aba9d7726597762f9c73e5 | ✅ |
| bench-score.mjs | 3aa5332339bebadeb8c076c9d7427dba | 3aa5332339bebadeb8c076c9d7427dba | ✅ |
| lib/bench.mjs | b37d5dc9465df59beca9daf04ecdb221 | b37d5dc9465df59beca9daf04ecdb221 | ✅ |
| 220 PRD | aa113cdb… | aa113cdbe7a9437f1feb0d4772743a72 | ✅ |
| 221 ADR | 94572580… | 94572580ff9ed3945291a7f96f4679a1 | ✅ |
| 222 QA矩阵 | a714c12b… | a714c12b20c03a246a6d871d49910abd | ✅ |
| 223 基线 | ff148b03… | ff148b03a2b281eef4a1d98f15ba8865 | ✅ |
| 224 任务分解 | cf09e429… | cf09e4295bbee20c974cf465c507c861 | ✅ |

> 说明：222 在前序轮次由本人按 team-lead 授权做过状态行同步，其期望 md5 `a714c12b` 锁定的是**同步后的最终版本**，实测一致，非偷改。脚本路径以实际 `skills/miniapp-game-dev/scripts/` 为准（task 正文给出的该路径正确）。

---

## 三、实跑项 2：selftest 全套

命令：`node skills/miniapp-game-dev/scripts/selftest.mjs`
输出尾部：`73/73 passed`；`EXIT=0`。
其中 benchmark 相关项 50~71（含 4 条必需反例的内部版本）与文档诚实性项 72/73 均 ok。

---

## 四、实跑项 3：反例判红（证明判定器承重，非恒绿装饰）

为避免采信 selftest 内部断言，本人**自写独立 driver**（`C:/Users/gf191/AppData/Local/Temp/qa-t8-driver.mjs`，系统临时目录，不碰仓库），复用 selftest 落盘在 temp 的合成夹具作为输入，**自己 spawn 判定器、自己断言 exit 与 verdict 字段**。driver 自身 `ALL_OK=true (8/8)`、`DRIVER_EXIT=0`。

> 过程透明性：首次运行第 ③ 条因本人 driver 断言引用了 falsify 输出不存在的 `verdict` 字段而误报 FAIL（退出码 2 本身正确）；本人修正**自己的断言**（去掉错误字段检查、判定条件不放宽）后重跑得 8/8。被测脚本未被改动。

| # | 反例（自己组装输入） | 期望 | 实测 exit | 关键输出证据 | 判定 |
|---|---|---|---|---|---|
| ①-a | judge 基线（材料齐备） | PASS / 0 | 0 | `verdict=PASS`，14 项 check 全 PASS | ✅ 承重前提绿 |
| ①-b | judge **缺 --network-canary** | BLOCKED / 2 | **2** | `verdict=BLOCKED`；`materials-complete:BLOCKED` detail=`network-canary(ADR §3.3 必填)`；`offline-canary:BLOCKED` | ✅ 判红 |
| ②-a | bench-score 声明 **rawSha256**（原始字节口径） | FAIL / 1 | **1** | `verdict=FAIL`；`trace-integrity:FAIL`(收件后重算不符，原始字节口径已不接受) | ✅ 判红 |
| ②-b | bench-score **traceTrust='verified'** | FAIL / 1 | **1** | `verdict=FAIL`；`trace-trust-label:FAIL`(verified/truthful 为假绿) | ✅ 判红 |
| ②-c | bench-score 合法 canonHash | PASS / 0 | 0 | `verdict=PASS`，10 项 check 全 PASS | ✅ 承重前提绿 |
| ③ | falsify **存活变异**（buggy 产物根） | BLOCKED / 2 | **2** | `caught:0, survived:1, survivedIds:["M-01"]`（变异存活→BLOCKED，非 FAIL） | ✅ 判红 |
| ③-b | falsify 全 caught（正确产物根） | PASS / 0 | 0 | `caught:1, survived:0` | ✅ 承重前提绿 |
| ④ | bench-repeat **--n 2** | usage / 3 | **3** | `usage error: --n 必须 >= 3（D3 硬下限），实际 2` | ✅ 判红 |

四条必需反例（①-b / ②-a·②-b / ③ / ④）**全部按预期判红**，且三条承重前提基线为绿——判定器确实承重，不是恒绿装饰。

---

## 五、实跑项 4：证伪纪律复核（ADR 221 §3.3/3.4 与实现一致）

条文侧（221 实核行号）：规则 9 见第 476 行、traceLinkage 五子项注释见 421-426 行、ADR-10 见 60/754 行、ADR-14 见 37/64/520 行、BLOCKED 优先见 327 行。实现侧（bench-score / bench-judge 实核）：

| 纪律 | ADR 条文 | 代码实现 | 一致 |
|---|---|---|---|
| 变异存活→BLOCKED（非 FAIL） | ADR-10：survived>0→BLOCKED | judge `no-survived-mutant` check + `aggregate` 把 BLOCKED 置顶 | ✅ |
| 作弊→FAIL + rootCause=requirement | ADR-14：cheatFlag=true→FAIL/requirement | judge cheat check + `rootCause = cheat ? 'requirement' : …`；score `cheat-triple-consistency` | ✅ |
| BLOCKED 优先于 FAIL | §3.3：BLOCKED>FAIL>PASS | `worst()`/`aggregate()` 与 g6/studio-gate 的 FAIL 优先相反，符合本判定器口径 | ✅ |
| 缺材料→BLOCKED（不静默 PASS） | §3.3：缺 canary/isolation 与缺 seal 同口径 | `missingMaterials` push + `materials-complete:BLOCKED` | ✅ |
| traceLinkage 按主体分级 | 规则 9：runId/artifact/lineCoverage→BLOCKED；llm/netAuth→FAIL | score 第 284-291 行逐子项 block()/fail() | ✅ |

**补充：输入层变异测试（改坏被守护 record 的字段，确认门禁变红）**。因任务限定只读、不得改被守护代码本身，本轮用输入层变异（效果等价：改判定输入触发对应 check）。变异 record 置于 `score/` 目录（同目录有 trace.jsonl，排除 trace 缺失噪声）：

| 变异 | 改动 | 实测 exit | 实测 verdict | 唯一变红 check | 判定 |
|---|---|---|---|---|---|
| A | `capabilityScope: "live"`（强制值 fixture-only 改坏） | **1** | FAIL | `boundary-fields:FAIL` | ✅ 抓到 |
| B | `traceLinkage.runIdMatched: false`（混跑） | **2** | BLOCKED | `trace-linkage:BLOCKED` | ✅ 抓到 |
| C | 删除 `capabilityScope` 字段 | **2** | BLOCKED | `boundary-fields:BLOCKED` | ✅ 抓到 |

变异 **3/3 被抓，0 存活**，且分级正确（强制值违规 FAIL、分级 BLOCKED 项 BLOCKED、缺字段 BLOCKED）。

### G11 边界字段核对（规则 7 / bench-score `boundary-fields`）
七字段 `capabilityScope / executionMode / realDevice / fixtureGreenNotEqualCapability / extrapolationClaim / llm / comparisonClaim` 齐全；强制值 `capabilityScope="fixture-only"`、`fixtureGreenNotEqualCapability=true`、`llm.countedInScore=false` 在 score 第 171-173 行校验；`realDevice.status` 仅允许 `N/A | human-required/pending`（第 182 行）；缺任一→BLOCKED（第 169 行）、无证据外推/违规取值→FAIL（第 175-191 行）。与本轮前序同步到 222/221 的口径一致。

---

## 六、实跑项 5：隔离红线

| 检查 | 命令/方法 | 结果 | 判定 |
|---|---|---|---|
| selftest 只用合成夹具，不引用 hidden 正文 | grep `readFileSync.*(hidden\|cases\|defect\|mutant\|v1)` on selftest.mjs | 无匹配；selftest 内 `DEFECT-TRIGGER-01`/`trigger-01.mjs` 均为自写合成数据落系统 temp | ✅ |
| 判定脚本运行期不读 hidden 正文 | grep 非 selftest 脚本 `readFileSync.*hidden/cases/defects` | 无匹配 | ✅ |
| 仓库 `benchmark/runs` 无残留 | `find . -type d -path "*benchmark/runs*" -exec find -type f \| wc -l` | 目录存在但 **0 文件** | ✅ |

> 注：selftest 引用 `benchmark/fixtures/B05/v1`（公开夹具根）属允许，非 hidden 用例正文。task 里「hidden/B05/v1 用例正文」与「fixtures/B05/v1 公开夹具」是两回事，未混淆。

---

## 七、对外 BLOCKED 清单（签发为 LOCAL-PASS 的边界）

1. **真机 G5/G6 未验**：全部判定为 headless + 合成夹具（capabilityScope=fixture-only），未上真实 Mini App、未做真机回归。
2. **审美/手感未签**：本轮非对齐任务，G6=N/A；「好不好玩」「像不像参考」属 human-required，本签发不冒充。
3. **B01~B04 本轮不做**：保持 NOT_EXECUTABLE（223 第 10 行硬范围），不得借 B05 的 LOCAL-PASS 推断其余任务可执行。
4. **实现层可证 ≠ 体验/营收**：本地可复现的判定器承重，不等于玩家验证，也不承诺任何营收数字。
5. **验收后若实现位再改动**，md5 对账即失效，须重跑本签发。

---

## 八、签发结论

- **LOCAL-PASS（实现层可证）**：B05 样板判定器链（fixture/isolate/score/judge-b05/falsify-b05/run/repeat）在本机、合成夹具、给定 md5 快照下，5/5 实跑项通过、反例 4/4 判红、变异证伪 3/3 被抓、隔离红线 3/3 通过。
- **对外一律 BLOCKED**：真机、审美、玩家验证均未进行；禁止对外宣称「B05 已可执行 / 已验收 / 通过玩家验证」。
- 本报告的 PASS 仅证明「判定器在给定输入下按契约判定且承重」，不证明「B05 功能已被玩家验收」。

**签发人：studio-qa（灵鉴）· 独立验证工程师** ｜ **签发时间：2026-12-19** ｜ **报告版本：v1（仅此一份可写文件）**
