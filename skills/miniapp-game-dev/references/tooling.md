# 可执行门禁工具（scripts/）

> 2.8.1 新增。**提示词只能建议，脚本才能拦住。** 本目录把 `reference-alignment.md`（G6 / 换皮 / parity / 差距清单）与 `studio-collaboration.md` §9（工作线单写者 / 构建锁 / 产物 md5）里能机器判定的部分落成零依赖 Node 脚本：有退出码、有正反自测、有 JSON 报告。
> 不能机器判定的部分（审美、好不好玩、目标是否值得）仍归真人终审——脚本的职责是**拒绝假完成**，不是签发通过。

---

## 1. 文件清单

| 文件 | 作用 |
|---|---|
| `scripts/g6-fidelity.mjs` | **G6 体验与保真门禁主脚本**：像素对比（视口/差异/网格/直方图）+ 换皮检测（DOM 骨架指纹）+ 参考锚定表校验 + parity 表校验 + 差距清单四问校验；输出 JSON 报告 |
| `scripts/probe-skeleton.js` | 浏览器内探针（IIFE）：采集 DOM 骨架 / 4px 粗几何 / 计算样式三个指纹，供换皮检测用 |
| `scripts/skeleton-hash.mjs` | 换皮检测独立 CLI：比较两份 probe JSON（或静态 HTML 标签树），输出 `SKELETON_CHANGED / RESKIN / NO_CHANGE` |
| `scripts/workline-lock.mjs` | 工作线治理：文件单写者登记与冲突检查、构建锁（含超时接管）、产物 md5 封存与漂移检测 |
| `scripts/studio-gate.mjs` | **约束引擎（runner）**：按 manifest 统一执行全部门禁（npm test / g6-fidelity / workline-lock / 自定义审计），汇总 PASS/FAIL/BLOCKED 与 JSON 报告；缺必需门禁/超时/非零退出一律拦截 |
| `scripts/lib/png.mjs` | 零依赖 PNG 编解码（8-bit，非隔行，colorType 0/2/3/4/6） |
| `scripts/lib/md.mjs` | Markdown 表格解析（锚定表 / parity 表） |
| `scripts/lib/skeleton.mjs` | 指纹比较与静态 HTML 标签树指纹 |
| `scripts/selftest.mjs` | 正反自测（78 项，含 ui-kit 组件/Toast 优先级/audit/probe 一致性 + DUCK 派生 8 页面骨架 + 扩展式任务页 TaskGroup + 死控件 inert 检查 + 真实页面竖切透传 art/本地化标签 + 基准离线 canary/隔离 samples 豁免/B02 参数化负测），**任何脚本改动必须保持全绿并补反例** |

全部零 npm 依赖，Node ≥ 18 直跑：`node scripts/<name>.mjs ...`。

---

## 2. G6 主门禁 `g6-fidelity.mjs`

### 2.1 典型调用（对齐 / 重做类交付，QA 必跑）

```bash
node scripts/g6-fidelity.mjs --claim alignment \
  --ref reference/00_home.png \
  --impl screenshots/after-home.png \
  --skeleton-before probes/before-home.json \
  --skeleton-after probes/after-home.json \
  --anchor docs/178-reference-anchor.md \
  --parity docs/179-prd.md \
  --gap docs/delivery-gap.md \
  --out reports/g6-report.json
```

### 2.2 参数

| 参数 | 说明 |
|---|---|
| `--claim alignment\|remake\|polish\|none` | 默认 `alignment`。`alignment/remake` 五项必查（缺项 BLOCKED）；`polish` 只查 pixel + gap，换皮不算 FAIL（但只准称「调色/打磨」）；`none` 只跑给了输入的项 |
| `--ref` / `--impl` | 同视口同尺寸真截图 PNG。**尺寸不一致直接 FAIL（viewport mismatch）** |
| `--skeleton-before` / `--skeleton-after` | 两次 `probe-skeleton.js` 的 JSON |
| `--anchor` | 参考锚定表 Markdown：必须含「参考截图」「差距层级」列；层级只能是 骨架级/皮肤级/内容量级/手感级；截图路径必须真实存在 |
| `--parity` | parity 表 Markdown：状态只能是 `have/partial/missing/non-goal`；`missing` 必须有非占位处置（如 `backlog: P-12`） |
| `--gap` | 交付差距清单 Markdown：必须含四问（还差什么 / 玩家可见变好 / 绿门禁不能证明体验 / 下一步补齐顺序） |
| `--out` | 写机器可读 JSON 报告（含 `verdict`、`checks[]`、`metrics`、`aestheticSignoff: human-required`） |
| `--max-diff-ratio`（0.35）`--max-grid-diff`（0.30）`--min-hist-sim`（0.75）`--pixel-threshold`（24）`--grid`（8）`--block-threshold`（32） | 像素阈值。**只准收紧或说明理由后调整，禁止为了变绿放宽** |

### 2.3 判定项与退出码

| 检查 | PASS 条件 | FAIL 条件 |
|---|---|---|
| `pixel` | 同尺寸且 diffRatio ≤ 阈值、gridDiff ≤ 阈值、histSim ≥ 阈值 | 尺寸不一致 / 任一指超标 |
| `skeleton` | `SKELETON_CHANGED`（树或几何变了）；`claim=polish` 时 `RESKIN` 也算 PASS（附注只准称打磨） | `RESKIN`（DOM 骨架+几何未变仅样式变 = 换皮）/ `NO_CHANGE`（什么都没变） |
| `anchor` | 表存在、≥1 行、层级合法、每行截图文件存在 | 缺表 / 层级非法 / 截图不存在 |
| `parity` | 表存在、状态合法、missing 有处置 | 缺表 / 状态非法 / missing 无处置 |
| `gap` | 四问齐全 | 缺任一问 |

退出码：`0` PASS（**provisional**，仍需真人审美终审）｜`1` FAIL｜`2` BLOCKED（缺输入/文件读不了）｜`3` 用法错误。

> 报告里固定写 `aestheticSignoff: "human-required"`：脚本 PASS 不等于「体验通过」，只等于「没有抓到换皮/缺证据/不同视口」。

### 2.4 像素指标怎么读（诚实边界）

- `diffRatio`：单像素 RGB 最大差 > `pixel-threshold` 的占比。改配色就会高——**高不一定是坏事**（不同美术资产），低才是强约束。
- `gridDiff`：8×8 块平均色差 > `block-threshold` 的块占比。**宏观构图代理**：骨架级重做通常 `gridDiff` 明显高；只改配色/圆角/阴影则 `gridDiff` 低（12-16 art-redesign 前后实测 0.2969，而 `diffRatio` 高达 0.5209 —— 配色变了、宏观构图没变）。
- `histSim`：4×4×4 颜色直方图交集。整体色系相似度代理。
- 这些是**代理指标不是审美**；脚本只能拦截「明显不同视口 / 明显没动 / 明显构图不一致」，最终「像不像参考」仍由真人与并排截图终审。

---

## 3. 换皮检测：`probe-skeleton.js` + `skeleton-hash.mjs`

### 3.1 采集（真浏览器，Playwright 示例）

```js
import fs from 'node:fs';
const probe = fs.readFileSync('scripts/probe-skeleton.js', 'utf8');
const before = await page.evaluate(probe); // 改动前（或上一版产物）
// ... 改动并重建 ...
const after = await page.evaluate(probe);
fs.writeFileSync('before.probe.json', JSON.stringify(before));
fs.writeFileSync('after.probe.json', JSON.stringify(after));
```

固定视口（与截图一致）下采集。探针忽略 class、文本、`data-*`；几何按 4px 取整；样式只覆盖 `backgroundColor / color / borderRadius / boxShadow / fontSize / backgroundImage`。

### 3.2 判定

```bash
node scripts/skeleton-hash.mjs --before before.probe.json --after after.probe.json --json
# exit 0 SKELETON_CHANGED（骨架或几何变了）
# exit 1 RESKIN（树+几何完全一致，只有样式变 = 换皮）| NO_CHANGE（三指纹全同）
# exit 2 BLOCKED
```

静态 HTML 兜底（无浏览器）：`--before-html a.html --after-html b.html`，只比标签树；标签树一致时输出 `SUSPECT_SKELETON_UNCHANGED`（exit 1）——静态模式**不能**证明只是换皮，必须用浏览器探针补证。

---

## 4. 工作线治理：`workline-lock.mjs`

锁文件默认 `./.studio-lock.json`（`--lock <path>` 覆盖）。退出码：`0` ok｜`1` 冲突/被拒/漂移｜`2` 未找到/用法错误。

```bash
# 1) 开工登记（文件所有权；与其他工作线重叠即拒绝）
node scripts/workline-lock.mjs register --line duck-redesign --file src/art-theme.css,src/merge.css
# 2) 改文件前检查
node scripts/workline-lock.mjs check --line duck-redesign --file src/merge.css
# 3) 构建前拿构建锁（独占；默认 10 分钟超时可 --stale-ms 调）
node scripts/workline-lock.mjs acquire-build --line duck-redesign
# 4) 构建后封存产物 md5
node scripts/workline-lock.mjs seal --line duck-redesign --artifact dist/index.html
node scripts/workline-lock.mjs release-build --line duck-redesign
# 5) 上传/交付前核验产物未被并行线重建（DRIFT 即重锁并声明）
node scripts/workline-lock.mjs verify --artifact dist/index.html
# 6) 其他
node scripts/workline-lock.mjs unregister --line <name>
node scripts/workline-lock.mjs status
```

约束语义：
- **单写者**：同一文件（支持 `*`/`**` glob）只能登记给一条工作线；`check` 拦截越权修改。
- **构建锁**：独占，非持有者 `seal` 被拒；持有者超时未释放可被接管（输出 stale 警告留痕）。CLI 进程短命，故存活判据是时间戳不是 pid。
- **md5 封存/核验**：`seal` 需持锁；`verify` 发现 md5 变化直接 exit 1 报 `DRIFT`，并显示封存时的 md5/时间/工作线；同一产物重复 seal 保留最近 20 条 history。
- 锁文件是协作记录，不是安全边界——**不提交进产物、不当作验收证据本身**；它防的是并行线互相踩产物，交付声明仍须写清产物包含哪些工作线改动。

---

## 5. 自测（负测是硬要求）

**CI 接线**：`.github/workflows/expert-pack-selftest.yml` 在涉及 `skills/miniapp-game-dev/**` 的 Pull Request 与 `main` 推送时，使用 Node 20 执行 `node scripts/selftest.mjs`；该工作流只负责可重复的脚本回归，不替代真机、视觉体验或 QA 独立验收。


```bash
node scripts/selftest.mjs   # 期望 78/78 passed
```

覆盖：PNG 编解码往返；g6 正例 PASS+报告落盘；换皮 FAIL、无变化 FAIL、polish 豁免；视口不一致 FAIL、像素明显不同 FAIL；锚定表非法层级/缺截图 FAIL；parity missing 无处置 FAIL；差距清单缺问 FAIL；缺输入 BLOCKED；skeleton-hash 三种 verdict；**probe-skeleton.js 真实 IIFE 在假 DOM 上判 RESKIN/SKELETON_CHANGED**；单写者冲突、构建锁独占/释放/超时接管、seal 需持锁、verify 抓 DRIFT、缺产物 exit 2；studio-gate 全绿 PASS、单门禁 FAIL 其余仍执行、blocked code 2 → BLOCKED、缺必需门禁 → BLOCKED（永不 PASS）、超时 → FAIL(timedOut)、坏 manifest → exit 3。

纪律：
- 任何脚本/阈值/判定逻辑改动必须同时跑 `selftest.mjs`，**新增判定必须新增反例**；反例不红说明门禁是装饰。
- 改默认阈值视为改判据：按 `quality-gates.md` §11「加强而非放宽」，并在变更记录写明理由。
- 报 G6 结论必须贴脚本输出（verdict + 各 check 状态 + 指标数字）；未跑脚本的 G6 结论一律视为无证据 → BLOCKED。

**包级自检**：`node scripts/verify-pack.mjs`（插件根目录）检查 settings.json 在位、plugin.json 与 agent 文件完整、脚本在位、selftest 全绿——因为 settings.json 已四次消失，且官方 `register_expert.py` 在 validate 失败时仍可能 exit 0 打印 registered，不能只看它的退出码。

---

## 6. 约束引擎：`studio-gate.mjs`（统一入口）

单个脚本只是零件；`studio-gate.mjs` 把全部门禁收进一个**不可绕过的执行入口**：项目 `npm test`、`g6-fidelity`、`workline-lock verify`、自定义审计，一次跑完并产出机器可读报告。agent 不得自行挑着跑或口头总结。

### 6.1 manifest（`.studio-gates.json`，放项目根目录）

```json
{
  "version": 1,
  "project": "bamboo",
  "timeoutMs": 300000,
  "require": ["G2", "G4", "G6", "WL"],
  "gates": [
    { "id": "G2", "name": "unit tests", "cmd": "npm test" },
    { "id": "G4", "name": "build", "cmd": "npm run build:single" },
    { "id": "G6", "name": "fidelity", "cmd": "node scripts/g6-fidelity.mjs --claim alignment --ref ... --impl ... --skeleton-before ... --skeleton-after ... --anchor ... --parity ... --gap ... --out reports/g6-report.json", "timeoutMs": 120000 },
    { "id": "WL", "name": "workline verify", "cmd": "node scripts/workline-lock.mjs verify --artifact dist/index.html" }
  ]
}
```

### 6.2 执行与语义

```bash
node scripts/studio-gate.mjs --manifest .studio-gates.json --out reports/gates.json
# 可选：--only G2,G6（注意：require 里被 --only 排除的门禁会被判 BLOCKED）--cwd <dir>
```

- 退出码映射：`passCodes` 默认 `[0]` → PASS；`blockedCodes` 默认 `[2]`（或 manifest 级 `blockedCodes`）→ BLOCKED；其余 / 超时 → FAIL。可逐门禁用 `passCodes`/`blockedCodes`/`timeoutMs` 覆盖。
- **必需门禁缺失（或未在 manifest 出现）→ 自动补一条 BLOCKED，整体永不 PASS**。
- 逐门禁串行执行并捕获输出尾部（2000 字符）、退出码、耗时、`timedOut`；写 `--out` JSON 报告（`verdict` / `gates[]` / `missingRequired`）。
- 整体 verdict：任一 FAIL → FAIL；否则任一 BLOCKED → BLOCKED；否则全 PASS → PASS。退出码 0/1/2；manifest 非法 → 3。
- runner 只汇总执行，**不替代 QA 签发**；交付必须附 `reports/gates.json`，只报「门禁全绿」不贴报告视为无证据。

