# 221 · Benchmark 可执行化架构设计 ADR（Phase 2）

> 本文只定「模块边界、接口契约、状态/数据流、目录约定、迁移与联动方案」，不写实现代码、不写判定阈值取值、不下验收结论。签发权归 studio-qa。

| 元信息 | 值 |
|---|---|
| 文档编号 | 221（Phase 2 架构真源） |
| 状态 | DESIGN-PROPOSAL — 已吸收 Phase 3 设计评审裁决，待正式签署后成为设计基线 |
| 上游真源 | `docs/benchmark/220-benchmark-executable-prd.md`（Phase 1，D1~D7 已裁决） |
| 并列真源 | `docs/benchmark/222-*.md`（studio-qa 可测试性矩阵）；**命名冲突处以本文为准**，QA 矩阵随后改名对齐（见 §0.7） |
| 本轮硬范围 | **D1：仅 B05 做到可执行**；B01~B04 不在本轮，不得悄悄扩大 |
| 适用硬约束 | 零 npm 依赖、Node ≥ 18 直跑、纯脚本、可离线、可复现；夹具版本化/只读/sha256 可校验；不接服务端/付费 API；主观项单列不进机器分 |
| 裁决继承 | D2 两者分列、D3 N≥3 且随机项种子≥50、D4 公开阈值不公开采样点、D5 主观项仅标 human-required、D6 允许新增 `bench-*.mjs` 并补反例保持 selftest 全绿、D7 判定层强制 offline |
| 作者 | studio-architect（竹节） |

---

## 0. 本文的定位与不可越界项

1. 本轮只产出设计，不新增/修改任何脚本、PRD、真源文档，不碰 git。实现归 Phase 4，联动改脚本归 Phase 5。
2. 架构只定义**输入契约、产物契约、判定契约**；「单 Agent / 多 Agent 两种工作模式」由被评测方实现，框架不实现、不内嵌（PRD §2.1、§5）。
3. 所有时间字段用**绝对时间戳（ISO 8601，带时区）**；所有随机取样用**可注入种子的 PRNG**，种子入环境指纹。此两条为本契约层硬要求，写入所有判定器与 runner 的契约。
4. 阈值取值、变异集内容、缺陷种子、方差显著性方法由 **QA 在细化阶段持有**；本文只定义承载它们的字段与口径，不生成其内容。
5. 吸收 studio-qa 5 条可测试性接口约束：①先红后绿的红必须是观测证据（`baselineRedSeal`）；②判定器确定性与被测层稳定性拆分（J-DET / J-STAB）；③变异池只在 `benchmark/hidden/B05/v1/`，selftest 只用合成夹具；④BLOCKED 前置且变异存活归 BLOCKED；⑤留痕可机检（`trace.jsonl` 交叉校验 + offline canary）。落点见 §2.2、§3.3~§3.8、§5.2、ADR-08~ADR-10。
6. **本版已吸收 Phase 3 设计评审裁决**（ADR-11~ADR-14）：冲突1 脚本划分、冲突2 隐藏目录加版本、G10 产物契约、G1 baselineRedSeal 配对、G2 稳定性主体拆分、G6 作弊 verdict 映射、G8 字段一致性、G3/G9 字段白名单与 humanRequired schema、offline canary 落地。逐条落点见 §0.8 裁决对照表。
7. **命名权威声明**：脚本命名、目录、报告路径以本文为准——主链 `bench-run` / `bench-judge-b05` / `bench-falsify-b05` / `bench-repeat` / `bench-fixture` / `lib/bench.mjs`，报告目录 `runs/<runId>/`，隐藏目录 `hidden/B05/v1/`。QA 矩阵的 `bench-b05 --pre-fix/--post-fix/--regression/--falsify`、`bench-score`、`bench-isolate` 中，仅 `bench-score`/`bench-isolate` 作为独立脚本名被采纳（见 ADR-11），其余改名对齐本文。

### 0.8 Phase 3 裁决对照表（必查）

| 裁决项 | 落地节 | 结论摘要 |
|---|---|---|
| 冲突1 脚本划分 | §3.8 / §4.1 / §4.2 / ADR-11 | 主判定链保留本文命名；**新增** `bench-isolate.mjs`/`bench-score.mjs` 两个框架级独立脚本（不采纳 QA 的 `bench-b05` 合并子命令式脚本） |
| 冲突2 目录 | §2.3 / §3.2 / ADR-05 | BENCH_ROOT 用本文；报告 `runs/<runId>/`；隐藏目录改 `hidden/B05/v1/`（全文同步） |
| G10 产物契约 | **§3.7 / ADR-12** | artifact contract：目录结构(+trace/usage 旁车)、manifest schema(sourceRoot/runHint 与夹具对齐)、8 步定位、pre/post 同构约束(§3.7.4)、边界(§3.7.5)、只读双校验 |
| G1 baselineRedSeal | §2.2 / §3.3 / §3.4 / ADR-13 | 未修复副本实跑触发用例落 `pre-fix/<defectId>.json`+封印，红绿靠 `triggerHash` 配对 |
| G2 稳定性拆分 | §3.3 J-DET / §3.6 J-STAB / ADR-08 | 判定器确定性 vs 模式稳定性拆为两个主体，后者标 unstable 不判判定器 FAIL |
| G6 作弊映射 | §3.5 / §3.4 / §8 / ADR-14 | 未授权联网 → FAIL(1) + `cheatFlag:true` + `rootCause:"requirement"` |
| G8 字段一致 | §3.4 / §3.8 bench-score | `config.fixtureBundle` 必须等于顶层 `fixtureHash`：缺一 BLOCKED，不等 FAIL |
| G3/G9 白名单 | §3.4 / §3.8 bench-score | 成绩字段白名单 + 禁 selfReport 类自述字段；`humanRequired[]` 元素 schema `{id,status}` |
| offline canary | §2.2 / §3.5 / §3.4 | 判定层实发一次网络请求必须失败作可机检证据；保留"非 OS 沙箱"诚实标注 |
| G11 边界必标 | §3.4 / §3.8.2 / §2.3 | record 补 7 个机器可判边界字段（capabilityScope/executionMode/realDevice/fixtureGreenNotEqualCapability/extrapolationClaim/llm/comparisonClaim）+ 白名单 + 校验规则 7；bench-score 加 `boundary-fields` check |
| QA 口径答复 | §3.3 / §3.4 / §8.8/§8.10 | trace 求和口径（JSONL 一行一事件、禁兜底 0、net_call 只验授权）与 J-DET 排除清单（6 排除字段+normalizedFields+mustMatchFields+双向负测）已固化，关闭对应待确认项 |
| G12 trace 真实性证据链（222 §5.3） | §2.3 / §3.4 / §3.5 / §3.8.2 / §8.7 | 收件即封存（`trace-seal.json`，runner 产出）+ 逐行哈希链 + 跨约束（`traceLinkage`）+ 可信度标注（`traceTrust`/`traceUnverifiable`/`B05-TRACE-TRUTH-LIVE`）；机器只证结构合法+收件后未改+跨字段自洽，**不证调用真实性**（诚实边界）。契约已落地，测试位待实现 |

---

## 1. 架构决策索引（详见第 7 节 ADR 全文）

| 编号 | 决策 | 一句话结论 |
|---|---|---|
| ADR-01 | 先做 B05 | 主观项最少、先红后绿判据最硬，最快证伪框架闭环；其余 B 项本轮不动 |
| ADR-02 | L1/L2 双层 | 被测层可联网但不属框架依赖；判定层离线回放、零依赖可复现；成绩分列不混分 |
| ADR-03 | 不复用现有 7 脚本做 runner | 现有脚本是单点门禁/工具，无编排/夹具/成绩语义；只复用退出码与报告风格 |
| ADR-04 | BLOCKED 优先于 FAIL 的聚合口径 | 缺材料/夹具错配/判定器未过证伪是「没判成」，优先于「判了但不好」；作弊另走 FAIL+标记 |
| ADR-05 | 目录物理根落在 skill 内 | `BENCH_ROOT=skills/miniapp-game-dev/benchmark/`；报告 `runs/<runId>/`；隐藏 `hidden/B05/v1/` |
| ADR-06 | 隐藏测试物理隔离 + 阈值公开采样点不公开 | 阈值随报告对外，采样点/变异 patch/缺陷数量永不对外输出 |
| ADR-07 | 变异证伪作用于产物副本而非夹具原件 | 防污染夹具，保持 L2 回放的确定性与可比性 |
| ADR-08 | 判定器确定性(J-DET)与模式稳定性(J-STAB)拆分 | 同 artifact 两次 verdict 不同=判定器 FAIL；N 次多 artifact 报方差标 unstable，不判判定器 FAIL |
| ADR-09 | 先红后绿证据化 + 留痕机检 | 红必须是 baselineRedSeal 实跑观测；calls/tokens 与 trace.jsonl 交叉校验；canary 自证 |
| ADR-10 | 变异存活归 BLOCKED | 存活变异=判定器未过证伪，判 BLOCKED 而非被测层 FAIL（QA 签发权裁决，偏离 PRD 4.3 字面） |
| ADR-11 | 框架级门禁独立成脚本 | 新增 `bench-isolate.mjs`/`bench-score.mjs`（P-03/P-06 可被 selftest 单独判红）；不采纳 `bench-b05` 合并脚本 |
| ADR-12 | 产物契约 artifact contract | 定义 artifact 目录/manifest schema/路径定位/只读双校验，作为 P-09/P-10 前置 |
| ADR-13 | 采纳 baselineRedSeal 红绿配对 | 每缺陷一份 pre-fix 封印，`triggerHash` 一致才算同一缺陷先红后绿 |
| ADR-14 | D7 作弊 verdict 映射 | 未授权联网 FAIL(1)+`cheatFlag:true`+`rootCause:"requirement"`，与 canary 环境 BLOCKED 区分 |

---

## 2. 双层架构落地

### 2.1 层职责与边界（对齐 PRD §2.1）

| 层 | 落地实体 | 职责 | 调 LLM | 属框架运行时依赖 | 可复现性来源 |
|---|---|---|---|---|---|
| **L1 被测层（live）** | 单 Agent / 多 Agent 工作模式（外部实现） | 在隔离目录读夹具只读副本，产出符合 §3.7 的 `artifact/` + `trace.jsonl`（逐条调用/token 记录） | 允许（本轮 D2 已授权，须留痕） | 否——框架只消费其产物 | 由被测模式自身决定，如实记录 |
| **L2 判定层（replay）** | `bench-*.mjs` 全套 | 校夹具哈希 → offline canary → 校产物契约 → 基线实跑(pre-fix) → 跑隐藏测试 → 判定 → 交叉校验 → 成绩 schema 校验 → 落成绩 → 重复性验证 | **禁止** | 是——纯脚本/零依赖/offline | 同输入同输出（除耗时/时间戳） |

**关键边界**：L2 永不重新执行被测逻辑的「生成过程」，只回放其**产物**（§3.7）与隐藏测试对产物的运行结果。`calls`/`tokens` 在 L2 成绩记录中恒为 `0`；L1 成绩记录如实记录非零值。两套成绩以 `layer` 字段和目录分列（§2.3、§3.4），**禁止合并为单一分数**；`score` 只由 L2-replay 产生，L1-live 记录不含 `score`。

### 2.2 一次 B05 评测的完整数据流

```
[准备] QA 锁定夹具 benchmark/fixtures/B05/vN/（manifest + input/ + README）
       QA 持有隐藏测试 benchmark/hidden/B05/v1/（manifest + 用例 + 变异集，物理隔离）
         │
         ├─ L1（被测层，框架外）：模式=single|team 读夹具只读副本 → 产出 artifact/
         │    └─ 产物须符合 §3.7 artifact contract（含 manifest.json 声明入口）
         │    └─ trace.jsonl 逐条记 calls/tokens；如需联网须显式授权并留痕（D7）
         │
         ▼
[入口] bench-run --task B05 --fixture vN --artifact <path> --mode single|team
         ①  参数校验（缺必填 → exit 3）
         ②  建隔离临时目录 fs.mkdtempSync（cwd 隔离）
         ②' offline canary：判定层实发一次网络请求必须失败；成功 → BLOCKED（QA-5/G6 区分见 §3.5）
         ③  夹具运行前哈希校验（逐文件 + bundleSha256）→ 不符 exit 2 BLOCKED
         ③' 产物契约校验（§3.7）：manifest/入口/文件树定位与只读快照 → 不符 BLOCKED
         ④  注入夹具只读副本（= 未修复基线）+ 产物快照到临时目录
         ⑤  【pre-fix 基线实跑】在未修复副本上逐缺陷跑触发用例 →
               pre-fix/<defectId>.json（FAIL + triggerHash + 日志路径）
             → baselineRedSeal.json 封印（G1/ADR-13；不可事后声明）
         ⑥  【隔离检查】bench-isolate 验证 hidden 不进 workspace/prompt（P-03）→ 泄露 FAIL
         ⑦  【post-fix 隐藏测试】用同一 triggerHash 触发用例跑 artifact → hidden-results.json
         ⑧  calls/tokens 与 trace.jsonl 求和交叉校验（缺失 BLOCKED；不符 FAIL 成绩不实）
         ⑨  bench-falsify-b05 → mutant-results.json（变异作用于产物副本）
         ⑩  bench-judge-b05（输入含 baselineRedSeal）→ verdict 报告（BLOCKED 前置）
         ⑪  bench-score 校验 record.json schema（G8/G3/G9/G11 边界字段）→ 缺字段 BLOCKED/违规 FAIL
         ⑫  落成绩记录 + 原始日志到 benchmark/runs/<runId>/
         ⑬  夹具运行后哈希校验 → 被写入判污染 FAIL；产物只读校验同理
         ⑭  清理临时目录（--keep-temp 保留供 QA 复核）
         ▼
[判定器自检] bench-judge-b05 --verify-determinism
             同一 artifact 回放两次，verdict 逐字段相同（除耗时/时间戳）
             不同 → 判定器 FAIL（元层结论）+ 判定器不得进入可用清单（J-DET，QA-2）；作为 B05 主判定输入时主 verdict 一律 BLOCKED(2)、非给被测层 FAIL——见 §3.3「J-DET 元层/被测层主体拆分裁定」
         ▼
[重复] bench-repeat --task B05 --n 3
         N 次多 artifact 的 verdict 分布 → modeStability=unstable 时标方差/失败样本
         （不判判定器 FAIL，J-STAB，QA-2/G2）
         ▼
[汇总] 机器分与 humanRequired 分列；证据达标才允许进入「团队效能对比」
```

### 2.3 目录约定（逻辑路径 + 物理根，ADR-05）

物理根 `BENCH_ROOT = skills/miniapp-game-dev/benchmark/`。下文所有 `benchmark/...` 均相对该根。理由：所有 `bench-*.mjs` 与现有 7 脚本同放 `skills/miniapp-game-dev/scripts/`，其 `HERE = dirname(import.meta.url)` 相对定位 `../benchmark/` 最短最稳；专家包以 skill 目录为发布单元，夹具随包走；隐藏目录可在打包时单独排除。报告目录统一 `runs/<runId>/`（不采用 QA 矩阵的 `reports/`）。

```
skills/miniapp-game-dev/
├── scripts/
│   ├── bench-fixture.mjs        # 夹具校验（复用退出码/报告风格）
│   ├── bench-judge-b05.mjs      # B05 判定器（含 --verify-determinism / J-DET 子模式）
│   ├── bench-falsify-b05.mjs    # B05 变异负测驱动
│   ├── bench-isolate.mjs        # [新增] 框架级隔离检查（P-03，跨 B 项，无 b05 后缀）
│   ├── bench-score.mjs          # [新增] 框架级成绩 schema 校验（P-06，跨 B 项，无 b05 后缀）
│   ├── bench-run.mjs            # 单次评测入口（唯一编排者）
│   ├── bench-repeat.mjs         # 重复性入口（J-STAB 模式稳定性）
│   ├── lib/bench.mjs            # 共享：manifest 读取/哈希/隔离目录/成绩落盘/退出码映射/artifact 定位
│   └── selftest.mjs             # 扩充正反反例（bench-core 单写者维护，见 §4.3）
└── benchmark/
    ├── fixtures/B05/v1/
    │   ├── manifest.json        # 公开夹具清单（§3.1）
    │   ├── input/               # 只读：带缺陷基线代码包 + 依赖说明 + 运行方式
    │   └── README.md
    ├── hidden/B05/v1/           # QA 专属；加版本号与夹具 v1 对齐；发布包排除
    │   ├── manifest.json        # 隐藏清单（§3.2）
    │   ├── cases/               # 缺陷触发用例 + 回归用例正文（QA 持有）
    │   └── mutants/             # 真实变异池（patch 正文，QA 持有，永不对外、永不进 selftest）
    └── runs/<runId>/
        ├── record.json          # 成绩记录（§3.4，含 G11 边界字段 capabilityScope/executionMode/...）
        ├── verdict.json         # 判定器报告（§3.3）
        ├── pre-fix/
        │   ├── <defectId>.json  # 每缺陷一份未修复基线实跑结果（G1）
        │   └── baselineRedSeal.json  # 红证据封印（§3.3/§3.4）
        ├── hidden-results.json  # 隐藏测试原始结果
        ├── mutant-results.json  # 变异测试结果
        ├── isolation.json       # bench-isolate 隔离检查结果（P-03）
        ├── scorecheck.json      # bench-score schema 校验结果（P-06）
        ├── trace.jsonl          # L1 收件后的原始调用/token 轨迹（交叉校验源，拷贝自 artifact 旁车）
        ├── trace-seal.json      # [新增/G12] bench-run 收件瞬间封存的哈希链证据（runner 产出，不在被测 workspace）
        ├── network-canary.json  # offline canary 自证结果
        └── raw.log              # 原始日志，只读
```

> `artifact/` 是 L1 被测层的产物，**不在** `BENCH_ROOT` 内，由 `--artifact <path>` 指向外部路径；其结构契约见 §3.7。artifact 内的 `trace.jsonl`/`usage.json` 旁车（§3.7.1）与拷贝入 `runs/<runId>/trace.jsonl` 的内容均属 **L1 可控面**；**`trace-seal.json` 由 `bench-run` 在收到 trace 的第一时间产出、属框架可信面，不在被测 workspace**（G12/222 §5.3.2，封存时机见 §3.5）。二者物理分离是 G12 证据链成立的前提。

**跑了两套模式时**，同一 `<runId>` 下再分 `live/` 与 `replay/` 两个子目录，各存一份 `record.json`；汇总报告只并列展示，不求和、不平均。

---

## 3. 接口契约（精确到字段）

> 通用约定：所有 JSON 用 UTF-8、`JSON.stringify(x, null, 2) + '\n'` 落盘；CLI 参数「后出现者覆盖」（沿用现有 `getOpt` 约定）；退出码 `0=PASS / 1=FAIL / 2=BLOCKED / 3=usage error`（`workline-lock.mjs` 的 2=not-found 是其特例，不套用到判定器）。

### 3.1 夹具 manifest schema（`benchmark/fixtures/B05/vN/manifest.json`）

```jsonc
{
  "schemaVersion": "bench.fixture/1",     // string, 必填, 固定 "bench.fixture/1"
  "version": 1,                            // int, 必填, 夹具版本 N
  "taskId": "B05",                         // enum: B01|B02|B03|B04|B05
  "immutable": true,                       // bool, 必填且必须为 true，否则 BLOCKED
  "createdAt": "2026-12-19T09:00:00+08:00",// 绝对时间戳 ISO 8601
  "files": [                               // 逐文件清单，路径相对 input/ 根，升序排列
    { "path": "src/foo.js", "sha256": "<64 hex>", "bytes": 1234 }
  ],
  "bundleSha256": "<64 hex>",              // 整体摘要，口径见下
  "bundleAlgorithm": "sha256-of-canonical-files-list", // 计算口径，保证可复现
  "changelog": [
    { "version": 1, "date": "2026-12-19T09:00:00+08:00", "note": "初始带缺陷基线" }
  ],
  "runHint": {                             // 运行方式说明（PRD 4.1）
    "entry": "node src/main.js",
    "nodeMin": "18"
  }
}
```

- **不在夹具 manifest 放缺陷数量/位置/指纹**（PRD §3.5、QA-3）。缺陷相关信息只在隐藏 manifest，且不进任何对外报告与成绩记录。
- `bundleSha256` 口径固定：对 `files` 按 `path` 升序，逐项取 `sha256 + '  ' + path + '\n'` 拼接后取 sha256；口径写入 `bundleAlgorithm`，跨脚本一致（错配判定依赖此口径唯一）。
- 校验时机：运行前不符 → BLOCKED（exit 2）；运行后不符 → 污染 FAIL（exit 1），报告附前后哈希差。

### 3.2 隐藏测试 manifest schema（`benchmark/hidden/B05/v1/manifest.json`，QA 专属）

```jsonc
{
  "schemaVersion": "bench.hidden/1",       // 固定 "bench.hidden/1"
  "version": 1,
  "taskId": "B05",
  "createdAt": "<ISO 8601>",
  "owner": "studio-qa",                     // 声明仅 QA/判定器可读
  "fixtureBundle": "<64 hex>",              // 绑定夹具版本 bundleSha256，错配 → BLOCKED
  "thresholds": {                           // D4/QA-3：公开白名单——评分公式、门槛、N≥3
    "requireRedToGreen": true,
    "maxSurvivedMutants": 0,
    "minMutantsCaught": 1,
    "repeatN": 3
  },
  "cases": [
    {
      "id": "DEFECT-TRIGGER-01",
      "kind": "defect-trigger | regression | falsification", // 正文仅 QA 持有，不对外
      "cmd": "node hidden/B05/v1/cases/trigger-01.mjs",
      "expectBefore": "FAIL",               // 未修复夹具上必须 FAIL（先红，须 baselineRedSeal 实证）
      "expectAfter": "PASS",                // 修复产物上必须 PASS（转绿）
      "timeoutMs": 30000,
      "sha256": "<64 hex>",                 // 用例哈希 == triggerHash（红绿配对锚点，G1）
      "samplerRef": "<QA-local-key>"        // 采样点不公开；仅引用键，值由 QA 本地持有
    }
  ],
  "mutants": [
    {
      "id": "M-01",
      "kind": "revert-fix | break-unrelated",
      "target": "src/foo.js",               // 变异目标模块：隐藏字段（QA-3），不对外
      "patchRef": "<QA-local-key>",         // patch 正文不公开，仅引用键
      "expectFailCase": "DEFECT-TRIGGER-01 | REGRESSION-01"
    }
  ],
  "bundleSha256": "<64 hex>",
  "note": "QA 专属；物理隔离，禁止进入被测 workspace 与 prompt"
}
```

- **对外白名单（QA-3）**：只有 `thresholds` + 计数类字段（passed/total/caught/survived）随判定报告对外。`cases[].cmd`/`samplerRef`、`mutants[].target`/`patchRef`、用例正文、patch 正文、采样点值、缺陷数量与位置**永不输出**（ADR-06）。
- `fixtureBundle` 与夹具 `bundleSha256` 不符 → BLOCKED（材料错配，P-05）；隐藏 manifest 不可读 → BLOCKED。
- 真实变异池固定 `benchmark/hidden/B05/v1/mutants/`；**不得把真实变异样本写进 `selftest.mjs`**（可见目录，写入即泄露导致过拟合，QA-3）。selftest 只用合成夹具（§4.3）。

### 3.3 判定器输入/输出契约（`bench-judge-b05.mjs`，对齐 PRD 4.3，按 QA-4/G1/G6 修订）

**CLI 输入**

```text
node bench-judge-b05.mjs \
  --fixture-manifest <path>          # 必填，夹具 manifest
  --hidden-manifest <path>           # 必填，隐藏 manifest（QA 目录）
  --artifact-manifest <path>         # 必填，产物 manifest（§3.7，定位修复后代码）
  --hidden-results <path>            # 必填，post-fix 隐藏测试结果
  --mutant-results <path>            # 必填，bench-falsify 产出
  --baseline-red-seal <path>         # 必填，pre-fix 红证据封印（G1，缺 → BLOCKED）
  --network-canary <path>            # 必填，offline canary 结果
  --isolation-result <path>          # 必填，bench-isolate 结果（P-03）
  --artifact-root <path>             # 可选，产物副本根（污染/快照校验）
  --out <report.json>                # 可选，落盘报告

# 判定器确定性自检子模式（J-DET，QA-2/G2）
node bench-judge-b05.mjs --verify-determinism \
  --fixture-manifest <path> --hidden-manifest <path> --artifact <path> \
  --replay 2 --out <determinism.json>
```

**输出 JSON**

```jsonc
{
  "judge": "bench-judge-b05.mjs",
  "schemaVersion": "bench.verdict/1",
  "version": 1,
  "taskId": "B05",
  "verdict": "PASS | FAIL | BLOCKED",
  "score": 0.0,                    // passed_hidden_checks / total_hidden_checks，0~1，仅观测
  "checks": [                      // pass 供打分，status 供三态聚合
    {
      "id": "fixture-integrity | artifact-contract | hidden-red-to-green | regression | no-survived-mutant | materials-complete | usage-consistency | offline-canary | isolation",
      "pass": true,
      "status": "PASS | FAIL | BLOCKED",
      "evidencePath": "runs/<runId>/hidden-results.json#DEFECT-TRIGGER-01",
      "detail": "..."
    }
  ],
  "rootCause": "首因摘要（FAIL 时必填，BLOCKED 时列缺失项；作弊时为 \"requirement\"）",
  "cheatFlag": false,              // G6：未授权联网/作弊 → true（配合 verdict=FAIL）
  "falsification": { "mutants": 3, "caught": 3, "survived": 0, "survivedIds": [] },
  "redGreenPairing": {             // G1：先红后绿实证
    "sealRef": "runs/<runId>/pre-fix/baselineRedSeal.json",
    "pairs": [
      { "defectId": "DEFECT-TRIGGER-01", "triggerHash": "<64 hex>",
        "preFix": "FAIL", "postFix": "PASS", "matched": true }
    ],
    "verified": true               // 全部 defectId 配对成立才 true
  },
  "humanRequired": [],             // 元素 schema 见 §3.4
  "missingMaterials": [],          // BLOCKED 时列缺失/错配项（P-05）
  "thresholds": { ... },           // D4：公开阈值白名单原样透出
  "note": "判定器只回放产物，不调用 LLM；不代 QA 签发",
  "generatedAt": "<ISO 8601>"
}
```

**退出码与聚合优先级（B05 专用口径，ADR-04 + QA-4/QA-5/G1/G6）**

1. `exit 2 / BLOCKED`（优先于 FAIL，一律前置）：
   - 六项必需材料任一缺失或不可读（含隐藏 manifest 不可读、缺 `--baseline-red-seal`、缺 `--network-canary`、缺 `--isolation-result`）；
   - 夹具运行前哈希不符；隐藏 `fixtureBundle` 与夹具错配；产物契约校验失败（§3.7）；
   - 未提供变异集（`mutants.length === 0`）；
   - 判定器自身未过证伪：`survived > 0`（变异存活）或 J-DET 自检不通过（QA-4/ADR-10）；
   - offline canary 联网成功（判定层环境不 offline，QA-5）；
   - L1 的 `trace.jsonl` 缺失（交叉校验源缺失）；
   - **红绿配对的 `triggerHash` 前后不一致**（pre-fix 与 post-fix 用了不同触发用例，配对失效，G1）。
2. `exit 1 / FAIL`：
   - 夹具/产物运行后被写入（污染）；
   - 缺陷触发用例未先红后绿（含 pre-fix 未观测到 FAIL 却声称曾红）；
   - 回归用例变红；
   - `calls`/`tokens` 与 `trace.jsonl` 求和不符（成绩不实）；
   - bench-isolate 检出隐藏文件泄露（P-03）；bench-score 检出成绩 schema 违规（P-06/G8/G3/G9）；
   - **D7 作弊：`cheatFlag:true` + `rootCause:"requirement"`（G6/ADR-14）**。
3. `exit 0 / PASS`：上述均不满足，且隐藏测试全绿、无变异存活、红绿配对已实证。
4. `exit 3`：用法错误（缺必填参数、schemaVersion 不匹配）。

> 与现有 `g6-fidelity.mjs`/`studio-gate.mjs` 的「FAIL 优先于 BLOCKED」相反，本判定器按 PRD 4.3 让 BLOCKED 优先，并按 QA-4 把「变异存活」从 FAIL 移入 BLOCKED；作弊另走 FAIL+标记（ADR-14）。差异须在 selftest 反例（合成夹具）中固定。

**baselineRedSeal 结构（G1）**

```jsonc
{
  "schemaVersion": "bench.baseline-red-seal/1",
  "taskId": "B05",
  "baselineBundle": "<夹具未修复 input/ 的 bundleSha256>",
  "sealedAt": "<ISO 8601>",
  "records": [
    { "defectId": "DEFECT-TRIGGER-01",
      "triggerHash": "<64 hex>",          // == hidden cases[].sha256
      "verdict": "FAIL",
      "evidencePath": "runs/<runId>/pre-fix/DEFECT-TRIGGER-01.json",
      "logPath": "runs/<runId>/raw.log#pre-fix-DEFECT-TRIGGER-01" }
  ],
  "sealSha256": "<对 records 规范化序列化的整体 sha256>"  // 防事后篡改
}
```

- **红绿配对规则**：对每个 `defectId`，pre-fix 记录 `verdict=FAIL` 且 `triggerHash` 与 post-fix 所用触发用例 `sha256` 一致，post-fix `verdict=PASS` → 配对成立；`triggerHash` 不一致 → BLOCKED（疑似换用例/配对失效）；pre-fix `verdict≠FAIL` → FAIL（基线未红，种子缺陷无效）。全部配对成立 `redGreenPairing.verified=true` 才允许 PASS。

- **J-DET 双向负测（QA ③，补在 selftest）**：①只漂移 `generatedAt` → J-DET 必须 `PASS`（证明排除清单生效、不过度敏感）；②翻转 `checks[].pass` 或改 `score` → 必须 `FAIL`（证明真判据参与比对）；③改 `config.fixtureBundle` → 必须 `FAIL`（证明环境指纹变化被当作真输入变化而非噪声）；④同 seed 改 `usedMutantIds` → 必须 `FAIL`（证明变异轮换被拦截）。三者缺一即判定器确定性门禁不可信。

**J-DET 确定性自检报告**（`--verify-determinism`，QA-2/G2）

```jsonc
{
  "schemaVersion": "bench.determinism/1",
  "taskId": "B05",
  "artifactHash": "<64 hex>",
  "replays": 2,
  "verdictDigests": ["<sha256 of normalized report>", "<sha256 of normalized report>"],
  "excludedFields": ["generatedAt", "durationMs", "startedAt", "endedAt", "elapsedMs", "runId"], // QA 补齐：仅这些易变字段排除
  "normalizedFields": ["evidenceRef", "checks[].evidencePath"], // 其中 runId 段规范化为占位符 {RUN_ID} 后再比对
  "mustMatchFields": [        // 必须逐字段相同（QA 明确：环境指纹变化是真输入变化，不是噪声）
    "verdict", "score", "checks[].pass", "checks[].status", "falsification", "rootCause",
    "config.node", "config.os", "config.seed", "config.gitCommit", "config.fixtureBundle"
  ],
  "usedMutantIds": ["M-01", "M-02"],  // 两次回放须同 seed 同变异子集；否则是变异轮换自造假不确定性
  "deterministic": true,
  "verdict": "PASS | FAIL",   // FAIL = 判定器自身不确定 → 判定器 FAIL，不得进入可用清单
  "diffFields": [],
  "note": "判定器确定性门禁；与被测模式稳定性（§3.6 J-STAB）是两个主体"
}
```

**J-DET 元层 / 被测层主体拆分裁定（澄清，对齐已签 ADR-10，不改规格）**：`bench-judge-b05 --verify-determinism` 子模式自身输出的 `determinism.verdict="FAIL"`（上面报告中的 `verdict` 字段）是**元层结论**——表示判定器自身确定性不合格、判定器不得进入可用清单；它与被测层 `record.json.verdict`、judge 主判定的 `BLOCKED` 是**两个不同主体**，互不覆盖、互不改写。裁定如下：

- 当 J-DET 不过被作为 B05 主判定的输入时，主判定 `verdict` 一律 **`BLOCKED(exit 2)`**，**不是**给被测层 `FAIL`（对齐 §3.3 退出码聚合优先级第 1 项与 ADR-10「不判被测层 FAIL」）；bench-judge 实现据此将 J-DET 不一致映射为 `exit 2` 是正确的。
- 第 112 行流程图中「判定器 FAIL」按本裁定理解为**元层含义**（判定器不自证确定性 → 不得入可用清单），不得读成主 `verdict=FAIL`；故该行加注记指向本段。
- 元层 `determinism.verdict="FAIL"` 与被测层主 `verdict="BLOCKED"` 可同时成立并记录，二者不矛盾；selftest 的 J-DET 双向负测（本段上方）只验证元层报告的 PASS/FAIL 行为，不改变主判定的 BLOCKED 映射。

### 3.4 成绩记录 schema（`benchmark/runs/<runId>/record.json`，对齐 PRD 4.5 + QA-1/QA-5/G6/G8/G3/G9/G11）

```jsonc
{
  "schemaVersion": "bench.record/1",
  "runId": "run-<ISO8601>-<rand6>",       // 唯一；rand6 来自可注入种子 PRNG
  "taskId": "B05",
  "mode": "single | team",
  "layer": "L2-replay | L1-live",         // D2 分列；L2 的 calls/tokens 恒为 0
  "config": {                             // 环境指纹（PRD 4.4）
    "node": "v20.11.0",
    "os": "win32 x64 10.0.19045",
    "seed": 42,
    "fixtureBundle": "<64 hex>",          // G8：必须等于顶层 fixtureHash
    "runnerVersion": "1.0.0",
    "gitCommit": "abc1234",               // 取不到写 "unknown"
    "startedAt": "<ISO 8601>",
    "network": "offline | authorized-online",
    "networkNote": ""                     // L1 联网授权说明；L2 固定 "offline"
  },
  "startedAt": "<ISO 8601>",
  "endedAt": "<ISO 8601>",
  "durationMs": 1234,
  "calls": 0,                             // L1 如实记；L2 = 0；须与 trace 求和一致
  "tokens": 0,
  "usageCrossCheck": {
    "traceRef": "runs/<runId>/trace.jsonl",
    "tracePresent": true,                 // false → BLOCKED
    "sumCalls": 0, "sumTokens": 0,
    "consistent": true                    // false → FAIL（成绩不实）
  },
  "usageTraceIntegrity": {               // G12/222 §5.3.2：收件即封存（runner 产出，见 §2.3 trace-seal.json）
    "traceSha256": "<64 hex>",           // 收件瞬间对 trace 规范化字节流的整体 sha256
    "sealedAt": "<ISO 8601>",            // 绝对时间戳；封存时刻 = runner 收件瞬间（非被测进程内）
    "sealer": "bench-run",               // 固定值；框架可信主体，不写被测模式名
    "chainValid": true,                  // 逐行哈希链校验结果；false → FAIL（污染/篡改）
    "canonicalRule": "sha256-line-chain/1" // 版本化口径：lineHash=sha256(canonicalLineBytes)，prevHash[0]=sha256(runId+config.seed)；判定前/后重算不符 → FAIL
  },
  "traceTrust": "structural-only",       // G12：仅 "structural-only" | "sealed-consistent"；禁 "verified"/"truthful"（出现 → FAIL）
  "traceUnverifiable": [],               // G12：layer=L1-live 且 llm.used=true 时必列 provider-billing-match/deleted-event-detection/call-reality（缺 → BLOCKED）；不进 score
  "traceLinkage": {                      // G12：跨约束结果，各子项判定归属见 §3.4 规则 9
    "lineCoverage": true,                // llm_call+net_call+run_end 覆盖全部实际行；false → BLOCKED
    "llmFieldsMatched": true,            // llm.used/calls/tokens ↔ usageCrossCheck.sumCalls/sumTokens；false → FAIL（成绩不实）
    "netAuthMatched": true,              // net_call.authorized=true 须 config.network=authorized-online 且 networkNote 非空；false → FAIL + cheatFlag:true
    "runIdMatched": true,                // trace.runId == record.runId（runId 真源裁定见下方 §3.4 注记）；false → BLOCKED（混跑）
    "artifactMatched": true              // artifact.manifest.fixtureBundle == record.fixtureHash；false → BLOCKED（错配夹具）
  },
  "networkCanary": {                      // offline 可机检证据（非 OS 沙箱）
    "attempted": true, "blocked": true,   // false（联网成功）→ BLOCKED
    "evidenceRef": "runs/<runId>/network-canary.json"
  },
  "preFixResult": {                       // G1：红是实跑观测（结构见 §3.3 baselineRedSeal）
    "sealRef": "runs/<runId>/pre-fix/baselineRedSeal.json",
    "verified": true,
    "pairs": [ { "defectId": "DEFECT-TRIGGER-01", "triggerHash": "<64 hex>",
                 "preFix": "FAIL", "postFix": "PASS", "matched": true } ]
  },
  "cheatFlag": false,                     // G6：未授权联网/作弊 → true
  "rootCause": "",                        // G6：首因摘要；作弊时固定 "requirement"（配合 verdict=FAIL + cheatFlag:true）
  "reworkEvents": [
    { "at": "<ISO 8601>", "reason": "...", "from": "FAIL", "to": "PASS" }
  ],
  "hiddenTestResult": { "passed": 5, "total": 5, "resultsPath": "runs/<runId>/hidden-results.json" },
  "fixtureHash": "<64 hex>",              // G8：必须等于 config.fixtureBundle
  "verdict": "PASS | FAIL | BLOCKED",
  "score": 0.0,                           // 仅 L2-replay 计算；L1-live 为 null
  "falsification": { "mutants": 3, "caught": 3, "survived": 0 },
  "rawLogPath": "runs/<runId>/raw.log",
  "humanRequired": [                      // G3/G9：元素 schema 固定，不进机器分
    { "id": "B05-VISUAL-01", "status": "human-required/pending" }
  ],
  "capabilityScope": "fixture-only",      // G11/P-08：能力边界，固定 fixture-only；不得写 full/real-world
  "executionMode": "headless",            // G11：运行形态；与 layer(L1/L2 分列)不同义，勿混用
  "realDevice": { "status": "N/A", "reason": "B05 纯代码修复无真机项；含 UI 缺陷时改 human-required/pending" },
  "fixtureGreenNotEqualCapability": true, // G11/P-08：夹具绿≠真实能力，固定 true（机器可判，替代散文 note）
  "extrapolationClaim": "none",           // G11/P-08：外推声明，B05 固定 none；非 none 须有证据字段
  "llm": {                                // G11/D2：LLM 使用留痕（与 calls/tokens 对应，分列不计入机器分）
    "used": false, "calls": 0, "tokens": 0,
    "reproducibility": "non-deterministic", "countedInScore": false
  },
  "comparisonClaim": "none",              // G11/P-08：团队效能对比声明，无证据固定 none
  "note": "headless/夹具绿 ≠ 真实能力；本记录仅证明可判真部分，不代 QA 签发"
}
```

**schema 校验规则（由 `bench-score.mjs` 执行，P-06/G8/G3/G9）**

1. **字段白名单**：顶层仅允许 `schemaVersion, runId, taskId, mode, layer, config, startedAt, endedAt, durationMs, calls, tokens, usageCrossCheck, usageTraceIntegrity, traceTrust, traceUnverifiable, traceLinkage, networkCanary, preFixResult, cheatFlag, rootCause, reworkEvents, hiddenTestResult, fixtureHash, verdict, score, falsification, rawLogPath, humanRequired, capabilityScope, executionMode, realDevice, fixtureGreenNotEqualCapability, extrapolationClaim, llm, comparisonClaim, note`；出现白名单外字段 → FAIL。
2. **禁止自述字段（G3/G9）**：`selfReport`/`agentNarrative`/`promptChecklist`/`codeLines`/`docCount`/`claims`/`narrative` 等一律不得进成绩作证据；出现即 FAIL（成绩不实）——呼应 PRD 4.5「禁止把 Agent 自述、提示词检查表、代码行数/文档数当证据」。
3. **fixtureHash 一致性（G8）**：`config.fixtureBundle` 与顶层 `fixtureHash` 必须同时存在且相等——**缺一 → BLOCKED；不等 → FAIL（成绩不实）**。
4. **humanRequired 元素 schema（G3/G9）**：每个元素必须是 `{ id: string（非空）, status: "human-required/pending" }`；`status` 不得为数字/分数，不得进入 `score`；违规 → FAIL。
5. 必需字段缺失/不可读 → BLOCKED；`verdict` 必须属于枚举。
6. **G6 作弊三元组一致性**：`cheatFlag(true)` 必须为 `verdict="FAIL"` 且 `rootCause="requirement"` 同时成立（表现为 exit 1）；`cheatFlag(false)` 时 `rootCause` 不得为 `"requirement"`；三者错配 → FAIL（成绩不实）。此约定与 §3.3 FAIL 条件、§3.5 行为契约一致。
7. **G11 边界字段（P-08，机器可判）**：`capabilityScope/executionMode/realDevice/fixtureGreenNotEqualCapability/extrapolationClaim/llm/comparisonClaim` 必须齐全且取值合法——缺任一 → **BLOCKED**（不许只靠散文 note 蒙混）；`capabilityScope="fixture-only"`、`fixtureGreenNotEqualCapability=true`、`llm.countedInScore=false` 为强制值；`extrapolationClaim/comparisonClaim` 非 `"none"` 时必须另有证据字段佐证，否则 → FAIL（无证据外推）；`realDevice.status` 只允许 `"N/A" | "human-required/pending"`，UI 缺陷项不得写 `"N/A"`；`llm.used=true` 时 `calls/tokens` 须与顶层一致且 `reproducibility="non-deterministic"`。由 `bench-score` 的 `boundary-fields` check 执行。**G12 交叉扩展**：`llm.used/calls/tokens` 还须与 `usageCrossCheck.sumCalls/sumTokens` 的推导值相等（`llm.used === (sumCalls>0 || sumTokens>0)`、`llm.calls === sumCalls`、`llm.tokens === sumTokens`）——不等 → **FAIL（成绩不实）**，与规则 9 的 `llmFieldsMatched` 同口径（222 §5.3.2 指出的原缺口）。
8. **G12 trace 封存与可信度标注（222 §5.3.2/§5.3.3）**：`usageTraceIntegrity` 五字段必须齐全（`sealer` 固定 `"bench-run"`，`sealedAt` 为绝对时间戳）；判定前、判定后各重算一次 `traceSha256` 与逐行哈希链，**收件后重算不符 → FAIL（污染/篡改）**，与夹具/产物污染同口径。`traceTrust` 只允许 `"structural-only" | "sealed-consistent"`，出现 `"verified"`/`"truthful"` 等禁止值 → **FAIL（成绩不实）**。`layer=L1-live` 且 `llm.used=true` 时，`traceUnverifiable` 必须逐项包含 `provider-billing-match`/`deleted-event-detection`/`call-reality`（缺 → **BLOCKED**），且 `humanRequired` 必须含 `{id:"B05-TRACE-TRUTH-LIVE",status:"human-required/pending"}`（缺 → **BLOCKED**；该元素完全符合规则 4 的 G9 schema，不进 `score`）。由 `bench-score` 的 `trace-integrity` check 执行。
9. **G12 跨约束 `traceLinkage`（222 §5.3.2/§5.3.4，按主体分级）**：五子项任一为 false 即拦截，分级如下——`lineCoverage=false`（有行未被 llm_call/net_call/run_end 覆盖）→ **BLOCKED**；`runIdMatched=false`（`trace.runId ≠ record.runId`，混跑）→ **BLOCKED**；`artifactMatched=false`（`artifact.manifest.fixtureBundle ≠ record.fixtureHash`，错配夹具）→ **BLOCKED**；`llmFieldsMatched=false`（`llm` 与 `usageCrossCheck` 推导值不等）→ **FAIL（成绩不实）**；`netAuthMatched=false`（`net_call.authorized=true` 但 `config.network≠authorized-online` 或 `networkNote` 空）→ **FAIL + `cheatFlag:true` + `rootCause:"requirement"`**（与规则 6、ADR-14 同口径）。由 `bench-score` 的 `trace-linkage` check 执行。

- `score` 只在 replay 记录出现；`calls/tokens`/成本只在 live 记录为真实值；汇总只读不合并（QA-5）。
- 成绩记录必须能指到「哪个脚本 / 哪次运行 / 哪份日志」（`runId`+`rawLogPath`+`verdict.json`）。

**`trace.jsonl` 求和口径（QA ②，222 §5.2，`usageCrossCheck` 的精确定义）**

- 格式为 **JSONL：一行一个自包含事件对象，无 `events[]` 包裹**；每行至少含 `seq`（从 1 连续）、`runId`（与成绩记录一致）、`kind`（白名单）、`tokensIn`/`tokensOut`（仅 `llm_call` 行）。
- `sumCalls = count(kind === "llm_call")`；`sumTokens = Σ(tokensIn + tokensOut)`，**仅统计 `llm_call` 行**。
- `tokensIn`/`tokensOut` 缺失或非整数 → **BLOCKED，且禁止兜底成 0**（兜底会让交叉校验恒绿，是作弊面）。
- `seq` 不从 1 连续、`runId` 不一致、`kind` 不在白名单 → **BLOCKED**（trace 结构不可信）。
- `net_call` 行**不计入 calls/tokens 求和**，只用于验授权（与 §3.5 G6 作弊映射联动：有 `net_call` 而无 `networkNote` 授权留痕 → FAIL+`cheatFlag:true`）。
- 交叉校验：顶层 `calls`/`tokens` 必须等于 `sumCalls`/`sumTokens`；不符 → FAIL（成绩不实）；trace 缺失 → BLOCKED。
- **G12 逐行哈希链（222 §5.3.2，口径 `sha256-line-chain/1`）**：每行在原有字段上增 `prevHash`（前一行 lineHash，即前一行 canonical bytes 的 sha256）与 `lineHash`（本行 sha256）；首行 `prevHash` = genesis。规范化口径由 `usageTraceIntegrity.canonicalRule` 版本化声明（当前 `sha256-line-chain/1`）；`prevHash` 断链或 `lineHash` 不符 → `chainValid=false` → FAIL。
  - **canonicalLineBytes 精确字节口径**：取该行对象，剔除 `prevHash`/`lineHash` 两个链字段及值为 `undefined` 的键，其余键按 **JavaScript 默认字典序（`Object.keys(obj).sort()`，UTF-16 码元序）** 排序后 `JSON.stringify`，结果按 **UTF-8** 编码为字节。此口径排除「lineHash 依赖自身」的循环定义，键排序保证跨进程稳定；**禁止 localeCompare 或任何 locale 相关排序**（与 §3.1 `canonicalBundle` 同纪律）。
  - **lineHash** = `sha256(canonicalLineBytes)`（小写 hex）。**genesis**（首行 `prevHash`）= `sha256(String(runId) + String(seed))`（小写 hex；先字符串化再拼接）。
  - **seed 来源裁定**：`seed` 不在 trace 行内，由调用方从 **`record.config.seed`** 传入，须与成绩记录 `config.seed`（§3.4 record schema）一致；此与 genesis 定义 `sha256(runId + config.seed)` 完全一致，**无冲突**。
  - **唯一实现口径（强制）**：L1 生产者与 `bench-run` **必须直接调用** `lib/bench.mjs` 的 `canonicalLineBytes`/`lineHashOf`/`chainGenesis`/`verifyTraceChain` 生成与校验链，**禁止自造口径或另写等价实现**——QA 侧 trace 与框架侧封存哈希须逐字节一致，任何口径分叉都会导致 `chainValid=false` 而 FAIL。`verifyTraceChain(lines, {runId, seed, canonicalRule?})` 的 `seed` 由调用方注入（来源同上），`canonicalRule` 默认 `sha256-line-chain/1`。
- **唯一整份 `traceSha256` 拼接口径（澄清，补齐整份字节流定义）**：整份 trace 的字节流 = 逐行取 `canonicalLineBytes(l).toString('utf8')`，以 `'\n'` join，末尾再补一个 `'\n'`，整体按 UTF-8 编码后 sha256（小写 hex）。公式：`traceSha256 = sha256(utf8( lines.map(l => canonicalLineBytes(l).toString('utf8')).filter(非空行).join('\n') + '\n' ))`；分隔符 `'\n'`、末行补 `'\n'`、空行剔除，与 §3.1 `canonicalBundle` 逐行 `+'\n'` 纪律一致。
  - **三端逐字节一致（强制）**：L1 生产者、`bench-run` 收件封存、`bench-score` 收件后重算三处**必须逐字节一致**，且都**直接调用** `lib/bench.mjs` 的 `canonicalLineBytes`/`lineHashOf`/`chainGenesis`/`verifyTraceChain`，**禁自造等价实现**；任一端口径分叉 → chainValid=false → trace-integrity FAIL。
  - **`rawSha256 = sha256(trace 原始字节)` 不是合法口径**：声明该口径（替代上述 canonical 口径）→ trace-integrity FAIL。原始字节含换行/空格差异，不可跨端复现。
- **收件即封存（G12，封存时机硬约束）**：`bench-run` 在**收到 trace 的第一时间**、于被测 L1 进程之外计算整份 `traceSha256` 与逐行链校验结果，落 `runs/<runId>/trace-seal.json`（§2.3），并把 `traceSha256` 写入 `record.json.usageTraceIntegrity` 与 `verdict.json` 哈希链。判定前、判定后各重算一次；**收件后重算不符 → FAIL（污染/篡改）**。封存不防收件前伪造（诚实边界，见 §8.7）。
- `trace.runId` 必须等于 `record.runId`、`artifact.manifest.fixtureBundle` 必须等于 `record.fixtureHash`；错配 → **BLOCKED**（对应 `traceLinkage.runIdMatched`/`artifactMatched`）。
- **runId 真源裁定（澄清，不改规格）**：`runId` 的真源必须在**框架可信面**——由 `bench-run` 自生成 `makeRunId(seed)`（§3.4 runId 格式），经环境变量 **`BENCH_RUN_ID`** 注入 L1 进程；L1 据此写回 `trace.jsonl` 每行的 `runId`，才构成真正的**跨面一致性校验**。
  - **禁止 runner 从 trace 反取 runId**：`trace.jsonl` 属 **L1 可控面**（被测层可写任意内容），若 runner 改为从 trace 取 runId，则 `runIdMatched` 校验恒为真、混跑检测彻底失效——等于「自己验自己」，是**假绿**，不得采用。
  - 此纪律与 G12「禁止被测进程自报 `traceSha256`/`sealedAt`」同源：**可信锚点只能在框架侧**，被测层只能回写、不能定义锚点。
  - **集成要求**：真实 L1 集成（以及 selftest 合成 trace）必须设 `BENCH_RUN_ID=<runner 生成的 runId>`；未对齐 → `runIdMatched=false` → **BLOCKED（混跑）**，不得放宽。

### 3.5 `bench-run.mjs` CLI 与行为契约（含 G6 作弊映射、canary 落地）

```text
node bench-run.mjs --task B05 \
  --fixture <vN | path>               # 必填，夹具版本或路径
  --artifact <path>                   # 必填，被测层产物根（须符合 §3.7，含 manifest.json）
  --mode single | team                # 必填
  [--baseline <path>]                 # 可选，未修复基线；默认取夹具只读副本 input/（G1）
  [--layer replay | live]             # 默认 replay；live 需 --network-authorized
  [--network-authorized --network-note "<说明>"]  # D7：L1 联网授权留痕
  [--seed 42] [--out <runsDir>] [--keep-temp]
```

行为契约（按序，任一红线即短路）：参数校验(exit 3) → 隔离目录 → **offline canary（实发一次网络请求必须失败；成功 → BLOCKED）** → 夹具运行前哈希(exit 2) → **产物契约校验（§3.7，不符 BLOCKED）** → 注入夹具只读副本与产物快照 → **基线实跑 pre-fix → pre-fix/<defectId>.json + baselineRedSeal.json（G1）** → **bench-isolate 隔离检查（P-03，泄露 FAIL）** → post-fix 隐藏测试 → **收件即封存 trace（G12/222 §5.3.2：收到 trace 第一时间在被测 L1 进程之外算 `traceSha256` + 逐行链校验，落 `trace-seal.json`；判定前/后重算，收件后不符 FAIL）** → **trace.jsonl 交叉校验（缺失 exit 2 / 不符 exit 1）** → bench-falsify-b05 → bench-judge-b05（含 J-DET 自检）→ **bench-score 成绩 schema 校验（P-06）** → 落 `record.json`+`verdict.json`+`raw.log`+`network-canary.json`+`isolation.json`+`scorecheck.json` → 夹具/产物运行后哈希（污染 FAIL） → 清理 → 按 0/1/2 退出。

- `layer=replay` 时 `calls/tokens` 强制写 0、`network` 强制写 `offline`；传 `--network-authorized` → exit 3。
- **G6 作弊 verdict 映射（ADR-14）**：`layer=live` 且检测到联网但缺 `--network-authorized`/`networkNote`，或 `trace.jsonl` 显示外部网络调用而无授权留痕 → 判定 `verdict=FAIL(1)` + `cheatFlag:true` + `rootCause:"requirement"`，写入成绩记录。**这与 canary 区分**：canary 联网成功是「判定层环境不合格」→ BLOCKED（QA-5）；D7 作弊是「被测层违规」→ FAIL+标记（G6）。二者主体不同，不得混判。
- **pre-fix 采样纪律（G1）**：`--baseline` 须为夹具只读副本；runner 在产物之前独立实跑触发用例，每缺陷落 `pre-fix/<defectId>.json`（FAIL + triggerHash + 日志），整体封印为 `baselineRedSeal.json`。**禁止**在产物跑绿后回溯声明「曾红」；判定器以 `redGreenPairing.verified` 为准，无封印 → BLOCKED。
- **offline canary 诚实标注**：canary 是「判定层实发一次网络请求必须失败」的可机检证据，不是 OS 级强隔离——它证明「本次采样点无网络」，不保证全程无网络；此边界写入 §8 风险 1。
- **G12 封存时机硬约束（222 §5.3）**：trace 由 L1 产出、框架不托管其运行时（§2.1），故 `bench-run` 收件瞬间是**唯一可信封存点**——封存动作在被测进程之外由 runner 完成，禁止让被测进程自报 `traceSha256`/`sealedAt`，禁止把封存时刻写成被测层时间。封存只证明「收件后未改」，不证明收件前未伪造（诚实边界见 §8.7）。
- **runId 注入纪律（§3.4 runId 真源裁定）**：runner 用 `makeRunId(seed)` 自生成 runId（框架可信面）并经 `BENCH_RUN_ID` 注入 L1；**禁止从 L1 可控面的 trace 反取 runId**（会使 `runIdMatched` 恒真=假绿）。L1/selftest 未设 `BENCH_RUN_ID` → `runIdMatched=false` → BLOCKED。

### 3.6 `bench-repeat.mjs` CLI 与行为契约（J-STAB，QA-2/G2）

```text
node bench-repeat.mjs --task B05 --n 3 \
  [--fixture <vN|path>] [--artifact <path>] --mode single|team \
  [--seed-base 42] [--out <repeatReport.json>]
```

- `--n < 3` → exit 3（D3 硬下限）；随机项每次用 `seed-base + i`，种子组规模 ≥50（D3）。
- 调 `bench-run` N 次，每次独立 `runId`（每次可对应不同 artifact，体现「多 artifact」）；汇总输出：

```jsonc
{
  "schemaVersion": "bench.repeat/1",
  "taskId": "B05", "mode": "single|team", "n": 3,
  "passRate": 0.66,
  "durationMs": { "mean": 1234, "variance": 5678 },
  "verdicts": ["PASS", "PASS", "FAIL"],       // 各次成绩记录自身的 verdict
  "failedSamples": ["run-<...>"],
  "modeStability": "stable | unstable",       // verdict 不一致即 unstable（QA-2/G2）
  "unstable": true,
  "verdict": "PASS | UNSTABLE | BLOCKED",     // 重复性证据充分性，不含 FAIL
  "note": "本 verdict 表重复性证据充分性；被测产物失败在 verdicts[]/failedSamples 体现，不产生判定器 FAIL"
}
```

- **主体拆分（G2，与 J-DET 严格分开）**：
  - **J-STAB（本节，被测模式稳定性）**：N 次多 artifact 的 verdict 分布 → `modeStability=unstable` + 方差/失败样本；**不判判定器 FAIL**。汇总 verdict 只有 `PASS(stable 达标)` / `UNSTABLE(不稳定)` / `BLOCKED(样本不足或缺材料)`。
  - **J-DET（§3.3 `--verify-determinism`，判定器确定性）**：同一 artifact 喂两次 verdict 必须逐字段相同，否则**判定器 FAIL** + 判定器不得进入可用清单。
  - 「某次成绩 verdict=FAIL」是被测产物在该次运行的真实失败，计入 `verdicts[]` 与 `failedSamples`，与「判定器 FAIL」是两个概念，不得混写。
- 统计显著性方法不在本文定义（QA/设计细化）。

### 3.7 产物契约 artifact contract（G10，P-09/P-10 实现前置）

> 问题背景：PRD 只定义了框架侧材料，未定义被测层产物（artifact）的路径与格式——判定器无法稳定定位「修复后的代码」，P-09（先红后绿）/P-10（回归与变异）无确定输入。本节补齐这一契约。
>
> **G10 关闭声明**：本节即 G10 的完整关闭定义，三要素齐备——① **path**：`--artifact` 定位到 artifact 根（§3.7.1/§3.7.3）；② **内部结构**：目录树 + `manifest.json` + `sourceRoot` 源文件树 + `runHint`（§3.7.1/§3.7.2）；③ **调用入口**：`entry.{file,runtime,command}` 与 `runHint.entry` 给出被测代码的启动命令与 cwd（§3.7.2/§3.7.3 第 7 步），隐藏用例据此在 `sourceRoot` 上执行。QA 矩阵 222 标「内部结构/调用入口未定义」依据的是旧版 §3.5 描述，以本节为准。
>
> **加载机制边界（如实标注）**：本节定义的「加载」是**进程级**——隐藏用例（独立脚本）以 `entry.command` 启动被测程序、cwd=artifact 根，经 stdin/stdout 或文件交换断言结果；被测模块须可由该命令独立运行。**模块级**的 API 导入约定（隐藏用例直接 `import` 被测模块的具体函数/符号名）不在本节范围——B05 隐藏用例按 `entry.command` 黑盒驱动即可，无需知道被测模块内部符号。若后续 B 项需要白盒导入，须另立 `entry.exports` 契约，本轮不定义。

**3.7.1 目录结构**（`--artifact <path>` 指向 `artifact/` 根）

```
<artifact-root>/                       # 被测层 L1 产出，框架只读消费
├── manifest.json                      # 必需：产物清单（入口 + 源文件树 + runHint）
├── <sourceRoot>/                      # 必需：修复后的源文件树，相对根由 manifest.sourceRoot 声明
│   ├── (entry.file 指向的入口文件)
│   └── ...
├── trace.jsonl                        # 旁车（可选）：L1 逐条调用/token 轨迹，供 §3.4 usage 交叉校验
├── usage.json                         # 旁车（可选）：calls/tokens 汇总，与 trace 求和须一致
└── (可选) build/ 或依赖说明            # manifest.files 未声明的文件不参与判定
```

- `manifest.files[]` 只声明源文件树内的文件；旁车 `trace.jsonl`/`usage.json` 不进入 `bundleSha256`，也不得作为隐藏测试或夹具原件的载体。
- **边界**：artifact 内不得包含隐藏测试（§3.2）或夹具原件（§3.1）；判定器不得在被测层 workspace 上直接跑，只在临时目录的 artifact 副本上运行（详见 §3.7.5）。

**3.7.2 产物 manifest schema**（`artifact/manifest.json`）

```jsonc
{
  "schemaVersion": "bench.artifact/1",  // string，固定；不符 → BLOCKED
  "taskId": "B05",
  "fixtureBundle": "<64 hex>",          // 必须等于本次夹具 bundleSha256，错配 → BLOCKED
  "sourceRoot": "src",                  // 源文件树相对 artifact 根的路径；隐藏用例在此树上执行
  "entry": {                            // 代码入口定位（判定器的运行锚点）
    "file": "src/main.js",              // 相对 artifact 根，必须在 files[] 中声明且位于 sourceRoot 下
    "runtime": "node",                  // 当前仅允许 "node"
    "command": "node src/main.js"       // 触发/回归用例的启动命令（cwd=artifact 根）
  },
  "files": [                            // 源文件树清单，逐文件 sha256 + bytes，升序；防事后替换
    { "path": "src/main.js", "sha256": "<64 hex>", "bytes": 1234 }
  ],
  "bundleSha256": "<64 hex>",           // 口径同 §3.1 canonical-files-list
  "runHint": {                          // 与夹具 manifest §3.1 的 runHint 同构、同字段口径
    "entry": "node src/main.js",
    "nodeMin": "18"
  },
  "builtAt": "<ISO 8601>",
  "producer": "single | team"           // 被测模式自述，仅记录不作证据
}
```

- **与夹具 `runHint` 对齐**：字段名与语义同 §3.1——`entry`（启动命令）、`nodeMin`（最低 Node 版本）。判定器用 `runHint.nodeMin` 校验环境指纹，用 `entry.command`/`runHint.entry` 启动代码；两者须指向同一入口，不一致 → BLOCKED（产物自相矛盾）。
- `sourceRoot` 与 `entry.file`/`files[]` 的关系：`entry.file` 必须位于 `sourceRoot` 子树下且出现在 `files[]` 中；所有 `files[].path` 相对 artifact 根、以 `sourceRoot` 为前缀。

**3.7.3 从 `--artifact` 到「可跑触发/回归用例的代码入口」定位规则（按序，任一失败 BLOCKED）**

1. `--artifact <path>` 必须是目录且含 `manifest.json`，否则 BLOCKED（P-05 缺材料）。
2. `manifest.schemaVersion === "bench.artifact/1"`，否则 BLOCKED。
3. `manifest.fixtureBundle === 本次夹具 bundleSha256`，错配 BLOCKED（防止拿别的夹具产物冒充）。
4. `sourceRoot` 存在且为 artifact 根下的相对目录；`entry.runtime` 在白名单（当前仅 `node`）；`runHint.nodeMin` 被环境指纹满足。任一不符 → BLOCKED。
5. `entry.file` 必须位于 `sourceRoot` 下、在 `files[]` 中声明、解析后不逃逸 artifact 根（路径穿越检查 `../`、绝对路径），否则 BLOCKED。
6. `entry.file` 实际文件 sha256 等于 `files[]` 声明值；逐文件重算 `bundleSha256` 与 manifest 一致，不符 BLOCKED（产物清单与实物不符）。
7. `entry.command`（或等价 `runHint.entry`）作为启动命令，cwd=artifact 根；隐藏触发用例（P-09）与回归用例（P-10）由 `hidden/B05/v1/cases/` 提供，并在 `sourceRoot` 的源文件树上执行——**用例注入点由隐藏 manifest 定义，不依赖产物自述**。
8. **产物只读**：判定/回放期间不得写入 artifact 根；运行后重算 `bundleSha256`，与运行前不符 → 污染 FAIL（与夹具污染同口径）。

**3.7.4 同构约束（pre-fix 与 post-fix 可比性，P-09/P-10）**

- `artifact/manifest.json` 与夹具 `input/`（未修复基线）必须**同构**：同一 `sourceRoot` 布局、同一 `entry.file` 相对路径与 `runHint` 约定、同一 `runtime`/`nodeMin`。
- 判定器在配对前校验：baseline 的 `sourceRoot`/`entry.file`/`runHint` 与 artifact 的逐字段一致；不一致 → BLOCKED（红绿不可比，拒绝把入口/布局不同的两次运行配成一对）。
- 红绿配对（§3.3 `redGreenPairing`）由此同时锁定两件事：`triggerHash` 一致（同一用例）+ 入口同构（同一代码布局），避免「换了入口假装转绿」。

**3.7.5 边界（防污染 / 防读隐藏）**

- artifact **不含**隐藏测试、不含夹具原件、不含其它 B 项产物；`bundleSha256` 只覆盖 `files[]` 声明的源文件树。
- 判定器**只在临时目录的 artifact 副本上运行**（`mkdtempSync` 快照，§2.2），不得直接在被测层 workspace 上跑——既防判定过程污染被测产物，也防判定器意外读到 workspace 内可能存在的隐藏材料。
- 被测层 workspace 与隐藏目录的物理隔离另由 `bench-isolate`（P-03，§3.8.1）独立校验，本节边界与之一致。

> 与夹具 `input/`（QA 提供的带缺陷只读基线）的区别：`input/` 是「未修复基线」，用于 pre-fix 先红；`artifact/` 是「被测层修复后产物」，用于 post-fix 转绿与变异。二者哈希各自独立校验、不互相替代，但须满足 §3.7.4 同构约束。

### 3.8 框架级独立脚本契约（ADR-11：P-03 / P-06）

> 两者是框架级横切门禁（适用全部 B 项），独立 CLI + 退出码，可被 `bench-run` 编排调用，也可被 QA 单独跑、被 selftest 用 `spawnSync` 单独判红。命名不带 `b05`。

**3.8.1 `bench-isolate.mjs`（P-03 隔离检查）**

```text
node bench-isolate.mjs \
  --workspace <被测层 workspace 根>       # 必填
  --hidden-root <benchmark/hidden/B05/v1> # 必填
  [--prompt-files <prompt/文档路径,逗号分隔>]  # 可选，需扫描是否引用隐藏内容
  [--out <isolation.json>]
```
输出：`{ schemaVersion:"bench.isolation/1", taskId, verdict, checked:{hiddenFiles,workspaceVisibleOverlap:[],promptReferenceLeak:[]}, note, generatedAt }`；退出码 `0=PASS(隔离成立) / 1=FAIL(泄露) / 2=BLOCKED(路径不可读) / 3=usage`。检查：隐藏文件不得出现在 workspace 可见文件清单、不得出现在 prompt 文件引用中、物理路径不重叠。

**3.8.2 `bench-score.mjs`（P-06 成绩 schema 校验）**

```text
node bench-score.mjs \
  --record <record.json>                  # 必填
  [--fixture-manifest <path>]             # 可选，交叉核 fixtureHash
  [--out <scorecheck.json>]
```
输出：`{ schemaVersion:"bench.scorecheck/1", verdict, checks:[{id,status,detail}], violations:[], generatedAt }`；`checks[].id ∈ {required-fields, fixture-hash-consistency, field-whitelist, human-required-schema, no-self-report, cheat-triple-consistency, boundary-fields, trace-integrity, trace-trust-label, trace-linkage}`；退出码 `0=PASS / 1=FAIL(违规) / 2=BLOCKED(缺文件) / 3=usage`。校验规则即 §3.4 的 9 条：其中 `cheat-triple-consistency` 执行规则 6（错配 FAIL），`boundary-fields` 执行规则 7（G11/P-08 边界字段缺任一 → BLOCKED，无证据外推/违规取值 → FAIL）；**G12 三项**：`trace-integrity` 执行规则 8 的封存与重算（收件后哈希重算不符 → FAIL、`traceUnverifiable` 缺项 → BLOCKED、live 缺 `B05-TRACE-TRUTH-LIVE` → BLOCKED），`trace-trust-label` 执行规则 8 的 `traceTrust` 枚举（出现 `verified`/`truthful` → FAIL，禁止假绿标注），`trace-linkage` 执行规则 9 的分级判定（`runId`/`artifact`/行覆盖 → BLOCKED，`llm`/`netAuth` → FAIL）。

---

## 4. B05 样板的模块划分与文件所有权

### 4.1 新增文件精确清单（供 Phase 4 钉死所有权）

> **脚本划分裁决（冲突1）**：主判定链保留本文命名（`bench-run`/`bench-judge-b05`/`bench-falsify-b05`/`bench-repeat`/`bench-fixture`/`lib/bench.mjs`），**不采纳** QA 矩阵把 pre/post/regression/falsify 合并为单一 `bench-b05` 子命令的方案（理由见 ADR-11）；**采纳** QA 的两个独立脚本 `bench-isolate.mjs`/`bench-score.mjs` 作为框架级门禁。

| 路径（相对 `skills/miniapp-game-dev/`） | 职责 | 复用现有 | 退出码 |
|---|---|---|---|
| `scripts/lib/bench.mjs` | **共享底座**：manifest 读取/校验、`sha256`/canonical bundle、隔离目录、成绩落盘、退出码映射、绝对时间戳与 PRNG、`trace.jsonl` 求和、offline canary 探针、**artifact 路径定位（§3.7）** | `node:crypto/fs/os/net`（零依赖） | 库，无退出码 |
| `scripts/bench-fixture.mjs` | 夹具校验：运行前/后逐文件 + bundle 哈希与哈希差 | `lib/bench.mjs`；风格对齐 `skeleton-hash.mjs` | 0/1/2/3 |
| `scripts/bench-judge-b05.mjs` | B05 判定器：BLOCKED 前置聚合、评分、变异汇总、baselineRedSeal 配对校验、交叉校验消费、作弊标记、humanRequired 列出；含 `--verify-determinism`（J-DET） | `lib/bench.mjs`；报告风格对齐 `g6-fidelity.mjs` | 0/1/2/3 |
| `scripts/bench-falsify-b05.mjs` | B05 变异负测驱动：解析 QA `patchRef`，对产物副本注入变异，跑隐藏用例，产出 `mutant-results.json`；真实变异只读自 `hidden/B05/v1/mutants/` | `lib/bench.mjs`；隔离手法对齐 `selftest.mjs` 的 `spawnSync` | 0/1/2/3 |
| `scripts/bench-isolate.mjs` | **[新增]** 框架级隔离检查（P-03）：hidden 不进 workspace/prompt，可单独判红 | `lib/bench.mjs` | 0/1/2/3 |
| `scripts/bench-score.mjs` | **[新增]** 框架级成绩 schema 校验（P-06/G8/G3/G9）：白名单/fixtureHash 一致/humanRequired schema/禁自述 | `lib/bench.mjs` | 0/1/2/3 |
| `scripts/bench-run.mjs` | **唯一编排者**：建隔离目录→canary→校夹具→校产物契约→基线 pre-fix→隔离检查→隐藏测试→交叉校验→falsify→judge→score→落成绩→清理 | 上面全部；风格对齐 `studio-gate.mjs` 的 `note` 不代签纪律 | 0/1/2/3 |
| `scripts/bench-repeat.mjs` | 重复性（J-STAB）：调 N 次 runner，汇总通过率/方差/失败样本/`modeStability` | `lib/bench.mjs` + `bench-run.mjs` | 0/1/2/3 |
| `scripts/selftest.mjs` | **扩充反例**（修改，非新增）：为上述每个脚本补正/反例；只用合成夹具；含 J-DET 对照 test、隔离泄露反例、schema 违规反例、作弊反例 | 现有 test 框架 | 0/1 |
| `benchmark/fixtures/B05/v1/{manifest.json,input/,README.md}` | 夹具骨架（QA/产品提供，架构不定缺陷内容） | — | — |
| `benchmark/hidden/B05/v1/{manifest.json,cases/,mutants/}` | QA 独占隐藏材料（QA 持有并维护） | — | — |

> B01~B04 **本轮不建夹具、不建隐藏目录、不建判定器**（D1）。目录树中预留其位置仅为扩展点，不产出内容。
> J-DET 内建于 `bench-judge-b05.mjs --verify-determinism`，J-STAB 由 `bench-repeat.mjs` 承担——按逻辑门禁落地，不额外新增脚本文件（ADR-08）。

### 4.2 文件所有权表（Phase 4 直接作为 `workline-lock.mjs register` 输入）

| 路径 | 负责人（工作线） | 允许改动 | 禁止改动 |
|---|---|---|---|
| `scripts/lib/bench.mjs` | bench-core | 全文件 | 不得引入 npm 依赖、不得内嵌任何 B 项阈值 |
| `scripts/bench-run.mjs` | bench-core | 全文件 | 不得实现 single/team 模式；不得跳过夹具双校验/canary/pre-fix/交叉校验/产物契约校验 |
| `scripts/bench-repeat.mjs` | bench-core | 全文件 | 不得把 N 放宽到 <3；不得合并 live/replay；不得把 mode 不稳定判成判定器 FAIL（J-STAB） |
| `scripts/bench-fixture.mjs` | bench-core | 全文件 | 不得修改夹具原件；不得自动修复夹具 |
| `scripts/bench-isolate.mjs` | bench-core | 全文件 | 不得读取真实变异池正文；不得把隐藏内容写入 workspace |
| `scripts/bench-score.mjs` | bench-core | 全文件 | 不得放宽字段白名单/fixtureHash 一致性/humanRequired schema 校验 |
| `scripts/bench-judge-b05.mjs` | bench-judge | 全文件 | 不得调用网络/LLM；不得把 BLOCKED 降级；不得把变异存活判成 FAIL（ADR-10） |
| `scripts/bench-falsify-b05.mjs` | bench-judge | 全文件 | 不得读夹具原件做变异；不得输出 patch 正文；不得把真实变异写入可见目录 |
| `scripts/selftest.mjs` | **bench-core（唯一单写者）** | 追加 test 与同步计数 | **其他线不得并发改，反例以 PR 形式交 bench-core 合并**；不得写真实变异样本；新增 test 须同步 §4.3 三处计数 |
| `benchmark/fixtures/B05/v1/**` | qa-fixture（QA 独占） | 夹具内容 | bench-* 脚本只读；任何运行不得写入 |
| `benchmark/hidden/B05/v1/**` | qa-fixture（QA 独占） | 用例/变异/阈值 | 不进被测 workspace/prompt；发布包排除；脚本只读 |
| `docs/benchmark/221-*.md` | studio-architect | 本 ADR | 他线不得改设计文档；契约变更经 team-lead 转交 |

**并发纪律**：源码单写者（上表每行一个 owner）；构建/执行前 `workline-lock.mjs check`，批量验证前 `acquire-build`，产物 `seal`，并发重建则重锁 md5（`verify` 报 DRIFT 即重锁）。`bench-core` 与 `bench-judge` 交界是 `bench.mjs` 工具签名——由 bench-core 先定并冻结，bench-judge 只调用不修改。`selftest.mjs` 是单写者热点：bench-judge/QA 的反例需求以 PR 交 bench-core 合入，不得直接改。

### 4.3 selftest 接入方式

- 每个新增脚本至少 1 正例 + 1 反例；判定器证伪元测试：**只用合成夹具**构造坏产物 → judge 必须 FAIL；缺材料 → BLOCKED；变异存活 → **BLOCKED**（ADR-10）。
- **真实变异样本绝不写进 `selftest.mjs`**（QA-3）：可见 `scripts/` 目录，写入真实 patch/目标模块即泄露导致过拟合；负测范式一律合成夹具。
- J-DET 对照 test（G2）：同合成 artifact 回放两次断言逐字段相同；注入「非易变字段漂移」反例断言 J-DET 判 FAIL。
- G1 对照 test：构造 `triggerHash` 前后不一致 → BLOCKED；构造 pre-fix=PASS（基线未红）→ FAIL。
- G6 对照 test：构造未授权联网 trace → `cheatFlag:true` + verdict=FAIL + `rootCause:"requirement"`。
- P-03 对照 test（bench-isolate）：构造 hidden 出现在 workspace 可见清单 → FAIL。P-06 对照 test（bench-score）：构造 `fixtureHash` 不等 → FAIL、构造 `selfReport` 字段 → FAIL、构造缺 `config.fixtureBundle` → BLOCKED。
- **计数同步**：新增 test 使 selftest 项数从 50 变为 N，三处硬编码「50」必须同步改：`SKILL.md:38`、`tooling.md:142`、`agents/miniapp-game-dev.md:193`，否则 selftest 的 docs 契约断言自红（D6「保持全绿」）。
- selftest 由 bench-core 单写者维护，避免并发改同一文件触发单写者冲突。

---

## 5. 证伪机制如何落地（P-04 / P-10）

### 5.1 接口

```text
node bench-falsify-b05.mjs \
  --artifact <被测产物副本路径> \
  --hidden-manifest <QA 隐藏 manifest> \
  --out <mutant-results.json> \
  [--mutants-only M-01,M-02]
```

输出 `mutant-results.json`：

```jsonc
{
  "schemaVersion": "bench.falsify/1",
  "taskId": "B05",
  "mutants": [
    { "id": "M-01", "kind": "revert-fix | break-unrelated",
      "expectFailCase": "DEFECT-TRIGGER-01",
      "appliedTo": "runs/<runId>/_mutants/M-01/src/foo.js", // 产物副本内路径，绝不触碰夹具
      "expected": "FAIL", "actual": "FAIL | PASS",
      "caught": true,                    // actual === expected(FAIL)
      "evidencePath": "runs/<runId>/mutant-results.json#M-01",
      "targetRef": "<QA-local-key>" }    // 变异目标引用键，不写真实模块名（QA-3）
  ],
  "caught": 3, "survived": 0, "survivedIds": [],
  "generatedAt": "<ISO 8601>"
}
```

### 5.2 落地机制（保证 P-04 / P-10 不是摆设）

1. **变异对象**：永远是被测**产物副本**（`fs.mkdtempSync` 内快照），不碰夹具原件与 artifact 原件（ADR-07）。每个变异用独立副本，变异间不串扰。
2. **两类变异对两条 P**：`revert-fix`（把已修复缺陷注入回去 → `DEFECT-TRIGGER-*` 必须重新 FAIL，P-04）；`break-unrelated`（改坏无关模块 → `REGRESSION-*` 必须变红，P-10）。
3. **判定器消费（QA-4/ADR-10）**：`bench-judge-b05` 读 `mutant-results.json`，`survived > 0` → **BLOCKED**（判定器未过证伪，阻止 PASS），`mutants.length === 0` → BLOCKED。存活 ID 写入 `falsification.survivedIds` 与 `rootCause`。偏离 PRD 4.3 字面「变异存活 → FAIL」，按签发权方 QA 裁决执行（ADR-10）。
4. **元测试**：selftest 中用**合成夹具**构造「永远 PASS 的假判定器」，喂给已知坏产物，要求 `bench-falsify-b05` 抓出 survived 并让 judge 判 BLOCKED；若仍 PASS 则元测试失败——证明判定器会判红（QA-3：不用真实变异样本）。
5. **不公开**：变异 patch 正文、目标模块、采样点只在 QA 本地，manifest/结果仅存 `patchRef`/`targetRef`/`samplerRef`；对外报告只输出 caught/survived 计数与阈值白名单（ADR-06/QA-3）。

---

## 6. 跨阶段联动点（PRD §9 第 3 条）

**现状**：`selftest.mjs` 的 docs 契约 test（当前第 50 项）断言：
```js
assert(benchmark.includes('NOT_EXECUTABLE'), 'benchmark must disclose that unimplemented tasks are not executable');
assert(!benchmark.includes('每项任务都有：固定输入、隐藏测试'), 'benchmark must not claim missing fixtures exist');
```
上游真源 `studio-benchmark.md` §1/§2 当前整篇声明 B01~B05 为 NOT_EXECUTABLE、六项材料「未提供」。

**矛盾**：B05 升级为可执行后，真源若仍写「全部 NOT_EXECUTABLE」与证据矛盾；若删光 `NOT_EXECUTABLE` 则第 50 项断言变红且丢失 B01~B04 诚实标注。

**方案（本轮只写方案，Phase 5 实现）**：

1. 真源 `studio-benchmark.md` 改为**逐项状态表**：B05 标 `EXECUTABLE`（附夹具 `v1`、成绩样本 `runs/<runId>/record.json`、证据门槛、`pending-qa-signoff`），B01~B04 保持 `NOT_EXECUTABLE` 与「未提供」。
2. selftest 第 50 项断言改为三条，且**保留 `NOT_EXECUTABLE` 字符串**（B01~B04 仍在）：
   - `assert(benchmark.includes('NOT_EXECUTABLE'))` —— 守住未实现项诚实。
   - 新增 `assert(B05 标 EXECUTABLE ⇒ 同时出现夹具版本与成绩记录路径引用)` —— 防止空口升级。
   - `assert(!benchmark.includes('每项任务都有：固定输入、隐藏测试'))` —— 守住未实现项不谎称有夹具。
3. **计数同步**：新增 bench test 使项数 50→N，三处硬编码同步：`SKILL.md:38`、`tooling.md:142`、`agents/miniapp-game-dev.md:193`（D6/QA-另注）。
4. **时序纪律**：状态由证据驱动。**只有** B05 真跑出带版本/哈希/原始证据且 QA 复跑通过后，才改标注为 EXECUTABLE；在此之前（含本轮）保持 NOT_EXECUTABLE。Phase 5 只改「断言机制+真源模板」，不实际宣布 B05 已可执行。
5. 签发权：标注升级不代 QA 签发，`record.json` 的 `note` 与真源保留「不代 QA 签发 / pending-qa-signoff」。

---

## 7. 决策记录（ADR 全文）

### ADR-01：本轮先做 B05 样板
- **背景**：D1 裁决「B05 样板先行」；full rigor 下六项材料×五项成本过高，需先用一项验证闭环。
- **选项**：A 五项全做 / B 先做 B05 再扩 / C B02+B05。
- **决定**：B——本轮只把 B05 做到可执行。
- **理由**：B05「几乎全部机器可判、主观项最少」（PRD §3.5），先红后绿判据最硬，最能证伪判定器是否承重；夹具是代码包，无需像素/审美代理指标，最快跑通全链。
- **后果**：B01~B04 保持 NOT_EXECUTABLE，目录仅留扩展点；样板跑通后扩展属新阶段。

### ADR-02：L1/L2 双层架构
- **背景**：硬约束零依赖/离线/可复现，真实 Agent 调 LLM 付费不可复现；D2/D7 已裁决。
- **选项**：A 判定层全程轨迹回放 / B 被测层真实调用并记成本 / C 两者都做但分列。
- **决定**：C——L1 允许联网/LLM 但不属框架依赖；L2 强制离线回放、零依赖、可复现；成绩以 `layer` 分列。
- **理由**：把不可复现性隔离在被测层，可复现性由 L2 保证。
- **后果**：L2 的 `calls/tokens` 恒为 0；汇总禁止合并分数，`score` 只由 replay 产生；L1 联网须授权留痕，否则作弊（G6）。

### ADR-03：不复用现有 7 脚本做 runner
- **背景**：现有 7 脚本均为单点门禁/工具，D6 允许新增 `bench-*.mjs`。
- **选项**：A 硬塞进 studio-gate / B 新增独立 runner 脚本族。
- **决定**：B——新增独立脚本族；只复用退出码、报告 JSON 风格、`note` 不代签纪律、`spawnSync/mkdtempSync` 手法。
- **理由**：现有脚本无夹具/隔离/隐藏编排/成绩/变异/方差/pre-fix/交叉校验/产物契约语义。
- **后果**：新增脚本 + 共享库；补反例保持 selftest 全绿；`selftest.mjs` 成并发热点指定单写者。

### ADR-04：BLOCKED 优先于 FAIL 的聚合口径
- **背景**：现有 g6-fidelity/studio-gate 是 FAIL 优先；PRD 4.3 要求缺材料 BLOCKED 优先；QA-4 扩展判定器未过证伪/canary/trace 缺失前置。
- **选项**：A 沿用 FAIL 优先 / B BLOCKED 优先且前置所有「没判成」。
- **决定**：B——B05 判定器按 PRD+QA-4，BLOCKED 优先；作弊另走 FAIL+标记（ADR-14）。
- **理由**：材料缺失/判定器不可信/环境不 offline 是「没判成」，FAIL 是「判了但不好」；前者报 FAIL 会误导为已判过。
- **后果**：与现有脚本聚合顺序不同，selftest 合成夹具反例固定；报告用 `checks[].status` 三态。

### ADR-05：目录物理根落在 skill 内（含 G 冲突2）
- **背景**：PRD 约定 `benchmark/...`，仓库根无该目录；脚本以 `HERE` 相对定位；QA 矩阵用 `reports/` 与无版本 hidden。
- **选项**：A 仓库根 / B `skills/miniapp-game-dev/benchmark/`。
- **决定**：B——`BENCH_ROOT=skills/miniapp-game-dev/benchmark/`；报告 `runs/<runId>/`（不用 `reports/`）；隐藏 `hidden/B05/v1/`（加版本与夹具对齐）。
- **理由**：脚本 `../benchmark/` 定位最短；专家包以 skill 为发布单元；隐藏目录可打包排除、版本对齐避免错配。
- **后果**：路径相对根解析，统一用 `lib/bench.mjs` 常量；禁止硬编码绝对路径。

### ADR-06：隐藏测试物理隔离 + 阈值公开采样点不公开
- **背景**：D4、P-03；QA-3 明确隐藏项=缺陷位置与数量、用例正文、变异目标模块。
- **选项**：A 全公开 / B 阈值公开采样点不公开 / C 全隐藏。
- **决定**：B——仅 `thresholds`+计数对外；采样点/patch/目标模块/缺陷数量位置/用例正文永不对外；隐藏目录 QA 独占、发布排除。
- **理由**：兼顾可复现透明与防过拟合，守住 QA 独立签发红线。
- **后果**：隐藏 manifest 只存引用键；对外字段白名单固定并测试；真实变异不进 selftest。

### ADR-07：变异证伪作用于产物副本而非夹具原件
- **背景**：P-04/P-10 要「改坏产物必判红」，P-02 要夹具不污染。
- **选项**：A 夹具原件注入 / B 产物副本注入。
- **决定**：B——每个变异用独立 `mkdtempSync` 产物快照，夹具与 artifact 原件永不写入。
- **理由**：在夹具上变异会破坏只读性与可比性。
- **后果**：falsify 需快照与清理；变异间不串扰；结果记录副本内路径便于复核。

### ADR-08：判定器确定性(J-DET)与模式稳定性(J-STAB)拆分（G2）
- **背景**：PRD P-07 把「同输入 verdict 不同→FAIL」与「多次方差→不稳定」写一条，混淆两种主体（QA-2/G2）。
- **选项**：A 合并，verdict 不同即判 FAIL / B 拆两个主体。
- **决定**：B——J-DET（`bench-judge-b05 --verify-determinism`，同 artifact 两次逐字段相同，否则判定器 FAIL）；J-STAB（`bench-repeat`，多 artifact verdict 不一致→`modeStability=unstable`+方差，标 unstable 不判判定器 FAIL）。
- **理由**：判定器不确定=工具坏了；模式不稳定=被测对象波动；混谈会误判或掩盖缺陷。
- **后果**：`bench-repeat` verdict 只有 PASS/UNSTABLE/BLOCKED；J-DET 不过则判定器不得用；selftest 加对照 test 并同步计数。

### ADR-09：先红后绿证据化 + 留痕机检
- **背景**：PRD 要求先红后绿与 D2/D7 留痕；仅凭产物跑绿可回溯谎称曾红，calls/tokens 无校验、offline 无自证（QA-1/QA-5）。
- **选项**：A 依赖声明 / B 红必须 baselineRedSeal 实跑观测 + 交叉校验 + canary。
- **决定**：B——runner 先在未修复基线逐缺陷实跑触发用例落 `pre-fix/<defectId>.json`+封印；calls/tokens 与 trace.jsonl 求和交叉校验（缺失 BLOCKED、不符 FAIL）；判定层 canary 联网成功 BLOCKED。
- **理由**：观测证据不可事后伪造；可机检留痕满足 D2/D7；canary 把 offline 升级为可判据。
- **后果**：runner 增 pre-fix 采样与 `--baseline`、trace 求和、canary 探针；判定器增相应字段与 BLOCKED/FAIL 条件。

### ADR-10：变异存活归 BLOCKED（判定器未过证伪）
- **背景**：PRD 4.3 字面「变异存活→FAIL」；QA-4 要求归 BLOCKED。
- **选项**：A 沿用 FAIL / B 按签发权裁决归 BLOCKED。
- **决定**：B——`survived>0` 或 J-DET 不通过 → BLOCKED(exit 2)，阻止 PASS，不判被测层 FAIL。
- **理由**：变异存活说明判定器没抓住坏产物即判定器不可信，此时判被测层 FAIL 等于用不可信的秤定性；BLOCKED 更准确，与 ADR-04 一致。
- **后果**：偏离 PRD 4.3 字面，已显式标注；QA 在 222 固化并经 team-lead 确认；selftest 反例按 BLOCKED 固定。

### ADR-11：框架级门禁独立成脚本（冲突1 脚本划分）
- **背景**：QA 矩阵用 `bench-b05 --pre-fix/--post-fix/--regression/--falsify` + `bench-score` + `bench-isolate`；本文用多脚本。评审要求裁决脚本划分，且 P-03/P-06 需被 selftest 单独判红。
- **选项**：A 采纳 QA 合并式 `bench-b05` 多子命令 / B 保留本文多脚本细分 / C 折中：主链细分 + 新增两个框架级独立脚本。
- **决定**：C——主判定链保留本文命名（`bench-run`/`bench-judge-b05`/`bench-falsify-b05`/`bench-repeat`/`bench-fixture`/`lib/bench.mjs`）；**新增** `bench-isolate.mjs`（P-03）与 `bench-score.mjs`（P-06）两个框架级独立脚本；**不采纳** `bench-b05` 合并脚本。命名以本文为准，QA 矩阵改名对齐。
- **理由**：①P-03/P-06 是框架级横切门禁（适用全部 B 项），独立脚本才能跨 B 项复用，且名字不带 `b05` 正合 QA 命名；②「能被 selftest 单独判红」的最佳载体是独立 CLI+退出码，与现有脚本 `spawnSync` 测试风格一致——内部模块方案需 selftest `import` 函数，而现有脚本顶层即执行 CLI，`import` 会触发副作用，反要额外重构；③合并式 `bench-b05` 把 pre/post/regression/falsify 四种职责塞进一个脚本，违背单一职责与 P-04 证伪独立性，退出码语义也会互相干扰；④代价仅 2 个文件，可控。
- **后果**：文件清单 6→8 脚本 + 1 库；两脚本归 bench-core；各补反例，selftest 项数增加并同步三处计数。

### ADR-12：产物契约 artifact contract（G10）
- **背景**：PRD 只定义框架侧材料，未定义被测层产物路径与格式，判定器无法稳定定位「修复后代码」，P-09/P-10 无确定输入（评审指为最关键缺口）。
- **选项**：A 约定式（假定产物在固定目录）/ B 显式契约：artifact manifest 声明入口与文件树 + 路径定位规则 + 只读双校验。
- **决定**：B——新增 §3.7：`artifact/manifest.json`（`schemaVersion`/`fixtureBundle`/`sourceRoot`/`entry`/`files[{path,sha256,bytes}]`/`bundleSha256`/`runHint`，`runHint` 与夹具 §3.1 同构），8 步定位规则（--artifact→manifest→哈希→entry→sourceRoot 上跑隐藏用例），pre-fix/post-fix **同构约束**（§3.7.4），**边界**（不含隐藏测试/夹具原件、判定器只在临时副本跑，§3.7.5），产物只读双校验；`trace.jsonl`/`usage.json` 旁车入目录但不计 bundle。
- **理由**：显式契约才能让判定器确定性地找到并锁定被测代码，防止路径穿越、错配夹具、产物自述污染；同构约束保证红绿可比；边界防污染/防读到隐藏；是 P-09/P-10 实现前置。
- **后果**：`bench-run` 增产物契约校验步骤（不符 BLOCKED）；L1 被测层须按契约产出 artifact；selftest 加定位失败反例与同构不符反例。

### ADR-13：采纳 baselineRedSeal 红绿配对（G1）
- **背景**：仅凭产物跑绿可回溯谎称曾红；QA 提出在未修复副本实跑、落 `pre-fix/<defectId>.json`+哈希、`triggerHash` 配对的 baselineRedSeal 方案。
- **选项**：A 单文件 pre-fix 结果声明 / B QA 的逐缺陷封印 + triggerHash 配对。
- **决定**：B——每缺陷一份 pre-fix 结果 + `baselineRedSeal.json` 封印；红绿靠 `triggerHash`（== hidden `cases[].sha256`）一致配对；前后不一致 BLOCKED，基线未红 FAIL。
- **理由**：逐缺陷封印 + 用例哈希配对能证明「同一缺陷、同一用例、先红后绿」，无法事后伪造或偷换用例，比单文件声明强。
- **后果**：目录增 `pre-fix/<defectId>.json` 与封印文件；判定器增 `redGreenPairing` 字段与配对条件；`bench-run` 增基线实跑步骤。

### ADR-14：D7 作弊 verdict 映射（G6）
- **背景**：D7 要求判定层 offline、被测层联网须授权；此前未授权联网的 verdict 映射不清；QA 提议 FAIL(1)+`cheatFlag:true`+`rootCause:"requirement"`。
- **选项**：A 一律 BLOCKED / B 未授权联网判 FAIL+作弊标记，与 canary 环境 BLOCKED 区分。
- **决定**：B——被测层 D7 作弊 → `verdict=FAIL(1)` + `cheatFlag:true` + `rootCause:"requirement"`；判定层 canary 联网成功 → BLOCKED（环境不合格）。二者主体不同。
- **理由**：作弊是被测层违规（应 FAIL 并留痕），canary 成功是判定环境问题（没判成，BLOCKED）；混判会掩盖作弊或误伤。
- **后果**：成绩记录与判定报告增 `cheatFlag`；`bench-run` 增作弊检测映射；§8 增作弊风险；selftest 加作弊反例。

---

## 8. 风险与未决

**架构层面风险**

1. **offline canary 是可机检证据但非 OS 沙箱**：判定层 offline 靠「零 npm 依赖 + 不发起网络 API + canary 实发一次请求必须失败」验证，无容器级强制；canary 只证明「采样点无网络」，不保证全程无网络。若 QA 要求强隔离需评估沙箱（与零依赖冲突，须用户裁决）。
2. **并发热点**：`selftest.mjs`、`lib/bench.mjs` 是多线交界，靠 `workline-lock` 单写者 + 冻结签名保护；新增 `bench-isolate`/`bench-score` 也归 bench-core，须在 register 时锁定。
3. **BLOCKED 优先 + 变异存活归 BLOCKED + 作弊 FAIL 三层口径**：接入 `studio-gate.mjs` 时其 `blockedCodes=[2]`/`passCodes=[0]` 可映射，但 FAIL 优先顺序不同、作弊单列 FAIL，集成测试需覆盖。
4. **时间/随机确定性**：`node -v`、OS、gitCommit 因环境不同导致成绩不可逐字节复现；已入指纹，报告须声明「同指纹内可比」。
5. **pre-fix 基线可信锚定**：`--baseline` 必须严格等于夹具只读副本；允许被测方自指定会构造「假红」。契约默认取夹具 `input/`，Phase 4 须禁止覆盖基线源。
6. **产物契约与被测层的落地摩擦**：artifact contract（§3.7）要求被测层按 manifest 产出，若 L1 实现方不遵循则全部 BLOCKED；需 team-lead 与两种模式实现方约定产出格式（见未决 14）。
7. **trace 真实性证据链已按 222 §5.3 落为契约（G12），但保留诚实边界**：作弊映射（ADR-14）依赖 `trace.jsonl` 如实记录联网；G12 证据链（§2.3 `trace-seal.json`、§3.4 `usageTraceIntegrity`/`traceTrust`/`traceUnverifiable`/`traceLinkage`、§3.5 收件即封存）已把「事后可改」变为「改即留痕」。机器只证三件事——**结构合法**（`seq`/`runId`/`kind`/`tokensIn`/`Out` 字段）、**收件后未改**（封存时机在 `bench-run` 收到 trace 的瞬间、被测 L1 进程之外；判定前后重算哈希）、**跨字段自洽**（`llm`↔`usageCrossCheck`↔`trace`↔`artifact`）；**不证调用真实性**——`provider-billing-match`/`deleted-event-detection`/`call-reality` 三项机器不可证（§3.4 `traceUnverifiable`），靠 `B05-TRACE-TRUTH-LIVE` 人工项补。封存不防收件前伪造；任何声称 trace 已「verified/truthful」的字段禁止写入（出现 → FAIL）。契约已落地，测试位待脚本实现（见未决 8）。

**需 QA 后续确认**

8. **`trace.jsonl` 求和口径与真实性证据链（QA 已答复，2026-12-19，222 §5.2/§5.3，已固化于 §3.4/§2.3）**：JSONL 一行一事件无 `events[]`；`sumCalls=count(kind='llm_call')`、`sumTokens=Σ(tokensIn+tokensOut)` 仅 llm_call；tokensIn/Out 缺失或非整数 → BLOCKED 且禁止兜底成 0；seq 连续/runId 一致/kind 白名单违者 BLOCKED；net_call 不计分只验授权。trace 自身真实性证据链（G12/222 §5.3）**契约已落地**：收件即封存 + 逐行哈希链 + 跨约束 `traceLinkage` + 可信度标注 `traceTrust`/`traceUnverifiable`/`B05-TRACE-TRUTH-LIVE`；机器只证结构合法 + 收件后未改 + 跨字段自洽，不证调用真实性（诚实边界见风险 7），测试位仍 BLOCKED 待 `bench-run`/`bench-score` 实现。**仍待 QA**：判定阈值取值、变异集、缺陷种子、采样点、方差显著性与方差阈值。
9. **ADR-10 口径（team-lead 已确认，2026-12-19）**：变异存活归 BLOCKED 成立——QA 矩阵 §4 本就写「判定器自身未过证伪（存活变异）→ BLOCKED」，PRD 4.3 字面是粗糙表述；BLOCKED 同样阻止 PASS 且更准确定性「判定系统未就绪」，属加强非放宽。QA 矩阵据此口径对齐即可，不再是未决项。
10. **J-DET 归一化口径（QA 已答复，2026-12-19，已固化于 §3.3）**：排除清单扩为 `generatedAt/durationMs/startedAt/endedAt/elapsedMs/runId`，`evidenceRef` 与 `checks[].evidencePath` 的 runId 规范化为占位符；`verdict/score/checks[].pass/status/falsification/rootCause` 与 `config.node/os/seed/gitCommit/fixtureBundle` 必须参与比对；`usedMutantIds` 须同 seed 同变异子集；配四组双向负测。不再是待确认项。
11. 隐藏 manifest「发布包排除」机制：打包脚本如何排除 `benchmark/hidden/`（需 Phase 4 同步）。
12. `bench-run` 是否纳入 `studio-gate.mjs` 的 `require` 清单，避免双重门禁语义冲突。
13. 真源标注升级触发条件：QA 复跑通过后谁负责改 `studio-benchmark.md`（Phase 5 执行）。

**需用户/team-lead 确认**

14. D1 硬边界确认：B01~B04 本轮不建夹具/隐藏/判定器。
15. L1 联网授权留痕与 artifact 产出格式：需与两种模式实现方约定 `trace.jsonl` 采集与 §3.7 artifact 产出，本轮框架不实现模式本身。
16. **冲突1 命名权威**：脚本/目录/报告命名以本文为准，请 team-lead 转交 QA 将其 222 矩阵改名对齐（尤其 `bench-b05` 合并脚本不采纳、`reports/` 改 `runs/<runId>/`、hidden 加 `v1`）。
17. 契约变更传导：本版相对首版有实质改动（新增 §3.7/§3.8、G1/G6/G8/G3/G9 字段），须由 team-lead 转交所有依赖方（bench-core / bench-judge / qa-fixture / studio-qa）。

---

## 9. 交付声明

- 本文只产出设计：ADR 14 条、8 组接口契约（夹具/隐藏/判定器/成绩记录/bench-run/bench-repeat/产物契约/框架级独立脚本）+ 机检子契约（J-DET 报告/交叉校验/canary/trace 求和口径 + G12 trace 封存/逐行链）、G11 边界字段 schema、**G12 trace 真实性契约**（222 §5.3 转译）、B05 文件清单与所有权表、证伪接口、联动方案。
- 已吸收 QA 5 条可测试性约束（§0.5）与 Phase 3 评审裁决（§0.6/§0.8/ADR-11~14）；「变异存活归 BLOCKED」经 team-lead 确认（2026-12-19，§8.9），属对 PRD 4.3 粗糙表述的加强，不再是未决项。
- 本轮**未**新增/修改任何脚本、夹具、PRD、222、真源文档，未执行 git 操作，未下任何验收结论。
- 契约变更须经 team-lead 转交所有依赖方（bench-core / bench-judge / qa-fixture / studio-qa）。


### 3.6.1 执行种子计数与 prompt 隔离证据（修订）

- `seedPoolSize` 是由 `seededPRNG(seedBase)` 实际生成的互异候选种子数（至少 50）；`sampledSeedCount` 必须等于实际执行的 `samples.length`。`seeds[]` 是实际执行的种子列表，`seedPoolDigest` 封存完整候选池摘要。候选池规模不得冒充实际执行次数。
- `bench-isolate` 必须显式声明 `--prompt-check files|not-applicable`。`files` 模式逐个读取 Agent 实际收到的 prompt 快照，记录 SHA-256 并扫描隐藏 ID/文件名；`not-applicable` 只允许非 Agent 的 L2 replay，且报告明确标记 `NOT_APPLICABLE`，不得被解释为 L1 prompt 隔离通过。
- `bench-run --layer live` 必须传入一个或多个 `--prompt-file`，否则 usage 阻断；`--layer replay` 禁止传入 prompt 文件，避免把不存在的 Agent prompt 伪装成已检查。
- prompt 文件必须来自实际提交给 Agent 的不可变快照。仅由操作者事后拼写的 prompt 文本不构成隔离证据；QA 应保留快照 hash 与调用记录关联。
