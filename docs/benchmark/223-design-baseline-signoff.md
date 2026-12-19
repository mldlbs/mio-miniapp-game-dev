# 223 · 设计基线签署（Phase 3 收口，B05 可执行化）

| 元信息 | 值 |
|---|---|
| 文档编号 | 223（Phase 3 设计基线唯一事实源） |
| 状态 | **SIGNED** — 设计基线签署，进入 Phase 4 任务分解 |
| 签署人 | 竹枢（team-lead，主理人） |
| 签署时间 | 2026-12-19 |
| 上游真源 | `220-benchmark-executable-prd.md`（PRD，386 行）/ `221-benchmark-executable-adr.md`（ADR，903 行）/ `222-benchmark-b05-testability.md`（QA 矩阵，464 行） |
| 本轮硬范围 | D1 = B05 样板先行；B01~B04 本轮不建夹具/隐藏/判定器，保持 NOT_EXECUTABLE |
| 设计档位 | rigor=full；automation=collaborative；三红线（QA 独立签发 / 变异证伪 / headless 夹具绿≠真机）不降档 |

## 1. 签署结论

三份设计真源已逐节交叉核对，口径完全一致，**设计基线签署通过**。G0~G3 设计层门禁全部关闭；G4~G5（集成/发布）尚未开始，无任何验收签发。

## 2. 用户裁决（D1~D7，已锁定）

| 编号 | 裁决 | 落地真源 |
|---|---|---|
| D1 | B05 样板先行 | 220 §7.1 / 221 ADR-01 / 222 §0 |
| D2 | 判定层离线回放 + 被测层真实调用，成绩分列 | 221 ADR-02 / §3.4 layer 字段 |
| D3 | N≥3、随机项种子≥50 | 221 §3.6 / ADR-14 |
| D4 | 公开阈值、不公开采样点 | 221 §3.2 thresholds / ADR-06 |
| D5 | 主观项仅标 human-required 不打分 | 221 §3.4 G9 schema |
| D6 | 允许新增 `bench-*.mjs` 并补反例保持 selftest 全绿 | 221 §4.1 / ADR-03 |
| D7 | 判定层强制 offline + 被测层联网授权留痕 | 221 §3.5 / ADR-14 |

## 3. 设计评审关闭项清单（G1~G12）

| 编号 | 缺口 | 关闭位置 | 状态 |
|---|---|---|---|
| 接口冲突 | ADR 与矩阵脚本命名/目录不一致 | ADR-11：以 ADR 命名为准，矩阵改名对齐 | 已关闭 |
| G10 | 产物（artifact）路径/格式契约未定义，P-09/P-10 无输入 | 221 §3.7 五子节（manifest `bench.artifact/1` + 8 步定位 + sourceRoot + 同构约束） | 契约已关，测试位待实现 |
| G1 | 先红未要求观测落证 | 221 §2.2 baselineRedSeal + §3.3/§3.4 红绿配对 | 契约已关 |
| G2 | 判定器确定性与模式稳定性混淆 | 221 J-DET（judge --verify-determinism）/ J-STAB（repeat）拆分 | 契约已关 |
| G3/G9 | 成绩字段无白名单、humanRequired 无 schema | 221 §3.4 字段白名单 + `{id,status}` schema | 契约已关 |
| G4 | P-04/P-10 变异职责重叠 | 221 §4 注 + §5.2：判定器证伪 BLOCKED vs 被测层回归 FAIL 分主体 | 契约已关 |
| G5 | D4 未落到 B05 具体对象 | 221 §3.2 thresholds 公开 / samplerRef patchRef 不公开 | 契约已关 |
| G6 | D7 作弊无 verdict 映射 | ADR-14：FAIL + cheatFlag:true + rootCause:"requirement" | 契约已关 |
| G8 | fixtureHash 字段名两处不一致 | 221 §3.4 规则 3：缺一 BLOCKED、不等 FAIL | 契约已关 |
| ADR-10 | 变异存活 FAIL vs BLOCKED 真源偏离 | 我正式裁定成立；220 第 172/178 行 + 221 §5.2 + 222 三处口径同步 | 三份真源一致 |
| G11 | P-08 边界必标无机器可判字段 | 221 §3.4 七字段 + 规则 7 + bench-score boundary-fields | 契约已关，测试位待实现 |
| G12 | trace 可被篡改骗过作弊检测 | 221 §2.3/§3.4/§3.5/§3.8.2（usageTraceIntegrity/traceTrust/traceUnverifiable/traceLinkage + 收件即封存 + 规则 7~9）；222 §5.3 方案 | 契约已关，测试位待实现 |

## 4. 诚实边界（签署时即声明，不因后续绿灯而抹去）

1. **契约关闭 ≠ 实现完成**：上述 G1~G12 全部是"契约层已定义"；当前可执行测试位 **10/10 BLOCKED**（`bench-*.mjs` 未落盘、隐藏材料未生成）。实现落地后须逐条重跑 222 矩阵。
2. **BLOCKED 优先于 FAIL**：缺材料/夹具错配/trace 混跑等"没判成"的情形优先判 BLOCKED，与现有 7 脚本的 FAIL 优先不同，selftest 反例须固定此差异。
3. **机器不证调用真实性**：G12 证据链只证"结构合法 + 收件后未改 + 跨字段自洽"，不证 LLM 调用真实发生；`traceTrust` 禁写 `verified`/`truthful`，`B05-TRACE-TRUTH-LIVE` 人工项补。
4. **夹具绿 ≠ 真实能力 / headless ≠ 真机**：B05 成绩记录必带 `capabilityScope:"fixture-only"` 等七字段；即便全绿也不得宣称"团队更强"或真实玩家能力。
5. **本轮无验收签发**：Phase 3 只做设计评审，未跑任何验收脚本，未签发任何 G 门；最终签发在 Phase 7，由 studio-qa 依运行证据独立签发。

## 5. 签署后进入 Phase 4

任务分解见 `224-benchmark-b05-task-breakdown.md`。原子任务按 221 §4.1/§4.2 文件清单与所有权表拆分；文件所有权钉死无重叠；浏览器/构建门禁串行跑。
