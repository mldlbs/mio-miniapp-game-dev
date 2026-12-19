# 224 · B05 可执行化任务分解（Phase 4）

| 元信息 | 值 |
|---|---|
| 文档编号 | 224（Phase 4 任务分解） |
| 状态 | READY — 可进入 Phase 5 并行研发 |
| 上游真源 | `223-design-baseline-signoff.md`（已 SIGNED）/ `221` §4.1 文件清单、§4.2 所有权表、§4.3 selftest 接入 |
| 本轮范围 | B05 样板；B01~B04 不在本轮（D1） |
| 工作线 | bench-core / bench-judge / qa-fixture（文件所有权互斥，见 §3） |
| 并发纪律 | 源码单写者；构建/执行前 `workline-lock.mjs check`、`acquire-build`、产物 `seal`；浏览器/构建门禁串行跑 |

## 1. 原子任务清单

每个任务含 id / owner / reviewers / inputs / outputs / constraints / acceptance / evidence。

### T1 · QA 生成隐藏材料（qa-fixture）
- **owner**：studio-qa（qa-fixture 工作线）
- **reviewers**：team-lead
- **inputs**：221 §3.2 隐藏 manifest schema、§5 证伪机制、222 §1.3 隔离机制、§3 变异清单
- **outputs**：`benchmark/hidden/B05/v1/manifest.json`、`cases/`（缺陷触发用例 + 回归用例 + 变体输入）、`mutants/`（变异池 ≥2 个互不重叠 pool）、`defects/index.json`（种子缺陷清单，QA 独占）
- **constraints**：B05 夹具包需含 1~3 个真实可触发的种子缺陷（非自述）；缺陷位置/数量/触发用例正文/变异 patch 正文永不对外；发布包排除 hidden 目录；阈值公开（写 manifest.thresholds）、采样点不公开（只存 samplerRef/patchRef 键）
- **acceptance**：每个种子缺陷在未修复基线上触发用例 FAIL（先红可观测）；至少 4 个变异负测样本就绪；hidden manifest 的 fixtureBundle 绑定夹具 bundleSha256；隐藏目录不在任何被测 workspace 可见路径
- **evidence**：`hidden/B05/v1/manifest.json` + 逐文件 sha256 清单 + 「未修复基线上各缺陷触发用例 FAIL」的运行日志

### T2 · 共享底座 lib/bench.mjs（bench-core，先定并冻结签名）
- **owner**：studio-gameplay（bench-core 工作线）
- **reviewers**：studio-architect（契约符合性）
- **inputs**：221 §3.1 夹具 manifest、§3.4 成绩 schema 与 9 条校验、§3.7 产物契约、§3.4 trace 求和口径
- **outputs**：`scripts/lib/bench.mjs`（manifest 读取/校验、sha256 + canonical bundle、mkdtempSync 隔离目录、trace 逐行哈希链求和、offline canary 探针、artifact 路径定位、成绩落盘、退出码映射、绝对时间戳 + 种子 PRNG）
- **constraints**：零 npm 依赖（仅 node:crypto/fs/os/net）；不内嵌任何 B 项阈值；工具函数签名冻结后 bench-judge 只调用不修改
- **acceptance**：夹具 manifest 逐文件/整体哈希校验正确；canonical bundle 口径与 §3.1 一致；trace 求和 `sumCalls=count(kind='llm_call')`、`sumTokens=Σ(tokensIn+tokensOut)`、缺字段 BLOCKED 禁兜底 0；导出函数签名清单落盘供 bench-judge 引用
- **evidence**：导出函数签名清单 + 自测脚本输出（哈希校验正/反例、trace 求和正/反例）

### T3 · 框架级门禁脚本（bench-core）
- **owner**：studio-gameplay（bench-core）
- **reviewers**：studio-qa
- **inputs**：T2 冻结签名；221 §3.8.1 bench-isolate 契约、§3.8.2 bench-score 契约、§4.1 bench-fixture 职责
- **outputs**：`scripts/bench-fixture.mjs`（夹具运行前/后哈希 + 哈希差）、`scripts/bench-isolate.mjs`（P-03 隔离检查）、`scripts/bench-score.mjs`（P-06 schema 校验，含规则 7/8/9）
- **constraints**：bench-isolate 不读真实变异池正文；bench-score 不放宽字段白名单/fixtureHash 一致性/humanRequired schema/边界字段/规则 7~9
- **acceptance**：三个脚本各有独立 CLI + 退出码 0/1/2/3；bench-fixture 篡改字节→BLOCKED、运行后写入→FAIL；bench-isolate 泄露→FAIL、路径不可读→BLOCKED；bench-score 缺必需字段→BLOCKED、违规取值→FAIL
- **evidence**：三个脚本各自的正/反例运行输出（含 exit code 与 JSON 报告）

### T4 · B05 判定与证伪脚本（bench-judge）
- **owner**：studio-gameplay（bench-judge 工作线）
- **reviewers**：studio-qa
- **inputs**：T2 冻结签名、T1 隐藏材料；221 §3.3 判定器契约、§5 证伪机制、ADR-10（变异存活 BLOCKED）、§3.4 规则 7~9
- **outputs**：`scripts/bench-judge-b05.mjs`（BLOCKED 前置聚合、baselineRedSeal 配对、交叉校验消费、作弊标记、humanRequired、`--verify-determinism` J-DET）、`scripts/bench-falsify-b05.mjs`（变异作用于产物副本，产出 mutant-results.json）
- **constraints**：不调用网络/LLM；不把 BLOCKED 降级；变异存活判 BLOCKED 而非 FAIL（ADR-10）；不读夹具原件做变异；不输出 patch 正文；真实变异只读 hidden/B05/v1/mutants/
- **acceptance**：先红后绿配对（triggerHash 一致 + baselineRedSeal 存在）；变异存活 → BLOCKED；缺材料 → BLOCKED；J-DET 同输入同 verdict；作弊 → FAIL + cheatFlag:true + rootCause:"requirement"
- **evidence**：判定器正/反例运行输出；至少 4 个变异负测全部判红（或存活被判 BLOCKED）的证据；J-DET 对照输出

### T5 · 编排器 bench-run.mjs（bench-core）
- **owner**：studio-gameplay（bench-core）
- **reviewers**：studio-architect + studio-qa
- **inputs**：T2/T3/T4 全部脚本；221 §2.2 数据流、§3.5 bench-run CLI 与行为契约（含 G6 作弊映射、canary 收件即封存）
- **outputs**：`scripts/bench-run.mjs`（唯一编排者：参数校验→隔离目录→offline canary→夹具运行前哈希→产物契约校验→基线 pre-fix→隔离检查→隐藏测试→收件即封存 trace→交叉校验→falsify→judge→score→落成绩→夹具/产物运行后哈希→清理）
- **constraints**：不实现 single/team 模式本身（只消费其产物）；不跳过任何红线步骤；layer=live 须 --network-authorized 留痕；不代 QA 签发（note 字段）
- **acceptance**：完整跑通一次 B05 评测，落 record.json/verdict.json/raw.log/trace-seal.json/isolation.json/scorecheck.json/network-canary.json；任一步红线短路正确；收件瞬间封存在被测进程之外
- **evidence**：一次完整 run 的全套落盘文件 + 原始日志 + runId 可追溯

### T6 · 重复性 bench-repeat.mjs（bench-core）
- **owner**：studio-gameplay（bench-core）
- **reviewers**：studio-qa
- **inputs**：T5；221 §3.6 J-STAB 契约（verdict 仅 PASS/UNSTABLE/BLOCKED）、D3 N≥3
- **outputs**：`scripts/bench-repeat.mjs`（调 N 次 runner，汇总通过率/方差/失败样本/modeStability）
- **constraints**：N<3 → exit 3；不合并 live/replay；不把模式不稳定判成判定器 FAIL（J-STAB）
- **acceptance**：同配置重复 N≥3 输出通过率/方差/失败样本；判定器对同输入不同 verdict → FAIL；模式不稳定 → UNSTABLE 而非 FAIL
- **evidence**：一次 N≥3 重复报告（含方差与失败样本清单）

### T7 · selftest 扩充与计数同步（bench-core 唯一单写者）
- **owner**：studio-gameplay（bench-core，单写者）
- **reviewers**：studio-qa
- **inputs**：T2~T6 全部脚本；221 §4.3 selftest 接入方式、222 §3 变异负测、ADR-10
- **outputs**：扩充 `scripts/selftest.mjs`（每个新脚本 1 正例 + 1 反例；判定器证伪元测试；J-DET 对照、隔离泄露反例、schema 违规反例、作弊反例）；同步三处计数（SKILL.md / tooling.md / agents/miniapp-game-dev.md）
- **constraints**：只用合成夹具；不写真实变异样本；其他线不得并发改 selftest.mjs（反例以 PR 交 bench-core 合入）
- **acceptance**：selftest 全绿（N/N passed）；新增 test 数与原数一致反映在三处文档；至少一个变异存活元测试证明判定器会判红
- **evidence**：selftest 运行输出（N/N passed）+ 三处计数文档 diff

### T8 · 集成验证与 Phase 7 独立签发
- **owner**：studio-qa（唯一签发权）；team-lead 汇编
- **inputs**：T1~T7 全部产物；222 矩阵 P-01~P-10
- **outputs**：QA 对最终产物逐条重跑 222 矩阵 + 独立失败证据 + PASS/FAIL/BLOCKED 签发；交付差距清单四问
- **constraints**：QA 不采信开发者/主理人总结，只认运行证据；验收期间产物变了须对最终产物重跑全部审计
- **acceptance**：P-01~P-10 逐条有测试位与失败证据落盘；当前测试位从 10/10 BLOCKED 转为逐条 PASS/FAIL（有证据）
- **evidence**：QA 签发报告 + 机器可读 verdict JSON + 失败证据归档

## 2. 任务依赖 DAG

```
T1 (QA 隐藏材料) ──────────────────────┐
                                        │
T2 (lib/bench.mjs 冻结签名) ──┬─────────┤
                              │         │
              ┌───────────────┼─────────┤
              ▼               ▼         │
        T3 (框架门禁)    T4 (判定证伪) ←──┘
              │               │
              └───────┬───────┘
                      ▼
                 T5 (编排器)
                      ▼
                 T6 (重复性)
                      ▼
                 T7 (selftest 单写者)
                      ▼
                 T8 (QA 独立签发)
```

- **可并行**：T1 ∥ T2（不同工作线、文件互斥）；T2 冻结后 T3 ∥ T4。
- **串行**：T5 依赖 T3+T4；T6 依赖 T5；T7 依赖全部脚本；T8 依赖 T7。
- **门禁串行**：`workline-lock` 构建锁、selftest 单写者、浏览器/构建门禁不得并发。

## 3. 文件所有权矩阵（Phase 5 派单硬边界）

| 工作线 | 独占文件 | 禁止改 |
|---|---|---|
| bench-core | `lib/bench.mjs`、`bench-run.mjs`、`bench-repeat.mjs`、`bench-fixture.mjs`、`bench-isolate.mjs`、`bench-score.mjs`、`selftest.mjs` | 不得改 bench-judge 两脚本、不得改 hidden/fixtures 内容 |
| bench-judge | `bench-judge-b05.mjs`、`bench-falsify-b05.mjs` | 不得改 lib/bench.mjs（只调用冻结签名）、不得改 selftest.mjs（反例走 PR） |
| qa-fixture | `benchmark/fixtures/B05/v1/**`、`benchmark/hidden/B05/v1/**` | 脚本只读，运行不得写入夹具/隐藏原件 |

## 4. 进入 Phase 5 的前置检查

- [x] 设计基线 223 已 SIGNED
- [x] 三份真源口径一致（220/221/222 交叉核对完成）
- [x] 文件所有权钉死无重叠（§3）
- [ ] T1/T2 派单（Phase 5 首批，可并行）
- [ ] `workline-lock.mjs register` 登记三条工作线单写者
