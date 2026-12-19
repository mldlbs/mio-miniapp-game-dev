# 竹林合灵游戏研发工作室（Bamboo Spirit Game Studio）

多 Agent 游戏研发团队：一个研发指挥中心 + 专业 Agent 团队 + 独立质量验证系统。按八阶段流程协作，七级质量门禁（G0~G6，含体验与保真）把控，QA 独立签发验收，覆盖设计、编码、美术、测试到版本交付。

## 类型

Team 型（专家团，9 核心角色），分类 `03-GameSpatial`（游戏空间）。

## 团队成员

| Agent ID | 名字 | 职业 | 分组 |
|----------|------|------|------|
| `miniapp-game-dev` | 竹枢 | 研发总指挥（主理人） | 指挥 |
| `studio-product` | 竹语 | 产品策划 | 产品设计组 |
| `studio-game-designer` | 灵犀 | 游戏设计师 | 产品设计组 |
| `studio-level-designer` | 竹径 | 关卡设计师 | 产品设计组 |
| `studio-architect` | 竹节 | 技术架构师 | 技术研发组 |
| `studio-gameplay` | 笋生 | 玩法工程师 | 技术研发组 |
| `studio-art-content` | 竹墨 | 美术内容 | 内容生产组 |
| `studio-qa` | 灵鉴 | 独立验证工程师 | 质量保障组（独立） |
| `studio-release` | 竹匣 | 发布交付工程师 | 交付 |

**独立红线**：QA 不归属任何开发 Agent，也不接受主理人代签结论；只有 QA 用运行证据签发的验收才算通过。

## 功能

- **五阶段流程门控**：概念 → GDD → 技术设计 → 原型实现 → 验收发布，上一阶段未完成不得进入下一阶段，杜绝「先写代码后补设计」返工；配套 WBS 任务分解方法。
- **三个决定 + 一张纸**：选平台、把玩法收敛成一句话、定义第一分钟节奏。
- **八步开发顺序**：骨架 → 核心循环 → 经济 → 布局 → 存档 → 平台 → 测试 → 打磨，每步独立验收。
- **状态架构**：可序列化 state、单向数据流、场景栈、固定步长主循环、绝对时间戳、存档迁移、离线收益、事件流与调试快照。
- **经济数值**：产出/成本/回本公式、20 级实算表、回收渠道、随机保底、三张自查曲线，改数值必重跑种子实算；多加成源走**加法统一引擎**（单一 `yieldBonuses()` 真源，禁乘算），负结果（如满级回本超离线上限）保留 `FAILED` 证据不删。
- **质量门禁与证伪**：G0~G6 七级门禁（`PASS/FAIL/BLOCKED` 机器可读；G6 体验与保真=对齐类必判）+ 负面测试 + **变异证伪**（改坏被守护代码，门禁必须变红）+ 结论冲突时主理人不代签；**假绿六形态**复核（接线缺口 / 硬编码锚点 / 夹具日期漂移 / 夹具过配 / 假 SDK 缺 undefined / 探针口径错配）+ **收口四件套**（代码 + 测试接线 + 门禁重锁 + 日志证据）。
- **参考对齐与差距清单**（2.8.0）：参考锚定表（固定视口真截图 + 像素采样 token + 目标骨架形态）、差距四层（骨架级 / 皮肤级 / 内容量级 / 手感级）、**换皮禁令**（只改色值/圆角/阴影不得叫重做/对齐完成）、**目标 > 约束**（约束与目标冲突停手出冲突表交用户裁决）、内容量 parity 表（have/partial/missing/non-goal）、**G6 体验与保真门禁**、交付差距清单四问；配套工作线治理（并行线登记、源码单写者、构建锁、并发即重锁 md5）。
- **可理解性优先于教程**：零文案自解释是硬判据——拿掉文案玩家仍看得懂下一步与收益；过不了改结构/布局/反馈，不加教程或说明文字。
- **美术管线**：ImageGen 纯白底生成 → 色度键扣图（245/12）→ PNG colorType=6 → WebP 压缩 → base64 内联；分享卡用 headless Chrome 渲染（避开中文乱码）。
- **单人优先 + 多人可选**：绝大多数场景按单人设计；仅明确要求同房互动时才启用 P2P 本地权威 + 事件广播（信令必接 `case 'signal'`、成员判断用 `size < 1`）。
- **竖屏 UI 与状态图标**：390 设计宽、安全区、拇指区热区、状态三重表达、可测性契约；状态图标优先内联 SVG，含 320 窄屏 `scrollWidth` 防溢出与假热区外扩审计；**零滚动条是硬约束**（布局/首屏/零滚动三审计并跑，安全区回归只比文案档位）；顶部胶囊带不放标题。
- **平台接入**：微信小游戏 / Telegram mini-app / 独立 H5 统一 `platform.js` 适配层，含广告兜底与 `initData` 校验；**路由绝不用 `location.hash`**（Telegram `initData` 就在 hash 里），改用 `?scene=` + `pushState`。
- **单文件构建与部署**：`build:single` 单文件路线、四步发布、Cloudflare HTTP/3 + Cache Rule 两开关、回滚备胎、Windows/Git Bash 环境坑清单；**版本判定只认源站 md5**（判上传成功也只认源站 md5，不信 shell `$?`），部署前重测线上 md5，回滚点台账必须记 md5。
- **内置 Skill**：`skills/miniapp-game-dev/` 完整收录方法论、25 份 references（含 process-flow / art-pipeline / state-icons-and-narrow-ui / multiplayer / deploy-sop / quality-gates / rigor-modes / reference-alignment / tooling / ui-kit，以及 `thirdparty/` 下 4 份外部能力正文）、可运行的 `skeleton.html` 骨架、`assets/ui-kit/` UI 起步引擎与 `scripts/` 可执行门禁（零依赖 Node）。
- **能力层（第三方）**：关卡设计、手感/反馈、美术资产 QA、数值平衡四类能力取自开源仓库（Apache-2.0 / MIT），正文逐字引入并附「移植说明」；流程重量档位为摘录 + 移植裁决。台账与许可义务见 `THIRD_PARTY.md`。**组织层与门禁仍全部自有**，不引入任何上游角色架构。

## 版本

### 2.8.7（2026-12-17）

**真实页面竖切原型回写：ui-kit 主页骨架补 3 个口子**（在 p2p 项目里用 `assets/ui-kit/` 渲染真实《竹林合灵》主界面竖切原型，见 `prototype/duck-home/`；暴露的缺口回写 kit）。

- `ui-kit.js`：`DuckHero` / `pages.home` 新增 `art`（真实立绘 `<img>` 进 `.se-duck-art`）、`levelLabel`、`rarityLabel`（中文本地化标签）；不传时回退 `LVL n` + 英文大写稀有度（旧行为不变）。`StudioUI.version` 仍为 `2.2.0`（向后兼容增量）。
- `ui-kit.css`：`.se-app { max-width: 430px }` 改为 `var(--se-max-w)`（默认 430px，宽窗口可覆写填满 502）；`.se-duck-art` 加 `pointer-events:none` 与 `img` 尺寸规则。
- `ui-kit.css`：主页竖向节奏修正——`.se-duck-hero-wrap` 不再 `flex:1`、`.se-home-center` gap 改 `clamp(8px,2vh,16px)`、`.se-hero-value` 字号 `clamp(30px,8.4vw,42px)`：立绘卡/点阵/进度行紧凑成簇居中，修掉 390×844 与 502×889 下卡与点阵间 ~180px 死带（kit 自带 demo 同修，五屏 audit 在 390×844 / 320×568 仍全 `ok:true`）。
- **自测扩到 49/49 passed**：新增 1 项——`pages.home` 透传 `art` / `levelLabel` / `rarityLabel`，不传回退旧默认，CSS 含 `.se-duck-art img`。
- 边界：只改专家包 + p2p 项目新增 `prototype/duck-home/`（不接构建/部署/门禁）；原型未改 `client/merge.html`、`client/src/*`、`client/dist*`；真浏览器只测 502×889 / 502×714 / 390×844 / 320×568 四档 headless。

### 2.8.6（2026-12-16）

**修「顶部锚点点击无效」——不许有死控件**（用户反馈：demo 里任务页顶部 TASKS/CHALLENGE/FRIENDS 子 tab 点了只弹 toast 不切状态；市场顶部 DUCKS/GODS 大 tab、稀有度筛选、顶栏相机、主页侧牌、PASS 三档全都没接回调）。

- `ui-kit.js`：所有导出组件与页面统一包一层 `inertable`——渲染时任何没有 click 回调的 `<button>` 自动加 `data-inert="1"` + `aria-disabled="true"`（死控件一眼可见，不再静默吞点击）。`StudioUI.version = '2.2.0'`。
- `ui-kit.js`：`pages.tasks` 支持 `activeSub` 子页——`1` 渲染挑战榜骨架（`ChallengeBoard`：名次行 + `↓ 6-100 ↓` + 个人奖章行）、`2` 渲染好友骨架（`FriendsPanel` + 好友列表 + 推荐人）；分类胶囊改成真 `<button>` + `onPill(idx)` + `data-active`，并按 `tag` 过滤分组（`activePill=0` 不过滤）。
- `ui-kit.js`：补回调入参——`pages.home` 的 `onCrate`、`pages.eggs` 的确认钮改 `<button>` + `onConfirm`、`pages.pass` 的 `onTier`、`pages.goos` 的 `onSeg`（分段项改 `<button>`）。
- `ui-kit.css`：新增 `button[data-inert="1"]`（半透明 + cursor default）、挑战榜/好友子页样式；胶囊/分段/确认钮/ PASS 三档/侧牌/气泡等热区统一 ≥44px（用 `::before` 伪元素保视觉高度）。
- `demo.html`：`state` 增加 `activeSub / taskPill / marketTab / marketFilter / passTier / goosSeg`；任务子 tab 真的切换子页（不再用 toast 冒充）、胶囊真的过滤分组、市场大 tab 与稀有度筛选真的换卡片数据、PASS 三档换权益卡、GOOS 分段换标题、相机/宝箱/确认钮弹 toast。
- **自测扩到 48/48 passed**：新增 5 项——无回调按钮标 inert（有回调则无 inert 且可点）、子 tab 切挑战/好友骨架、胶囊点击 + 按 tag 过滤、pass tier / goos seg / egg confirm 可点、demo 12 个 `on*` 接线文本检查（且不再出现 `toasts.show('TAB '`）。
- **真浏览器验证**（headless Chrome 390×844）：任务子 tab `data-sub` 0→1→2 且 `data-active` 同步（挑战 5 行 / 好友 3 行）；胶囊点 PACK 后分组从 3 变 1（只剩 PACK）；市场 `DUCK UNCOMMON 45` → 点 GODS → `GOD UNCOMMON 50` → 点 EPIC → `GOD EPIC 260`；PASS tier 1 → `KING PASS`；GOOS seg 0 → `TREASURE HUNT`；相机/宝箱/确认 toast 均弹出；8 个屏幕/子页 `audit().ok` 全 true；无 console/page 错误；挑战/好友截图亲看过。
- 边界：只改专家包；未在 p2p 项目落地；真浏览器仅 390×844 单视口 demo；子页数据为占位内容（非参考真实数值）。

### 2.8.5（2026-12-16）

**任务页改为扩展式（受控 accordion 分组卡片）**（用户反馈「任务页应该是扩展式的」；对照参考 `11_tasks_full.png` 510×6411 长图——15 个分组卡片，每组标题 + chevron，折叠只露前几行）。

- `ui-kit.js`：新增 `TaskGroup(o)` 组件（`StudioUI.components.TaskGroup`）——标题行 `<button>` + chevron（`aria-expanded`，展开时翻转）+ 可选描述 + 前 `maxRows`（默认 2）行 + 折叠溢出时行区渐隐（`data-clipped="1"`）与「+N」按钮；`data-expanded` / `data-overflow` 标记；受控（`expanded` 由调用方传，`onToggle(next)` 回调，不内置状态）。
- `ui-kit.js`：`pages.tasks` 改为渲染 `groups[{id,title,desc,rows,expanded,maxRows}]` + `onToggle(id,next)`；旧入参 `rows[]` 兼容为单个默认展开分组。`StudioUI.version = '2.1.0'`。
- `ui-kit.css`：新增扩展式分组样式（`.se-task-groups` / `.se-task-group` / `.se-task-group-head` / `.se-chevron` / `.se-task-group-desc` / `.se-task-group-body[data-clipped="1"]` mask 渐隐 / `.se-task-group-more`）；`.se-tasks` 自身 `overflow-y:auto`（隐藏滚动条，列表内滚，页面仍零滚动）。
- `ui-kit.css`：修热区——`.se-cam` / `.se-subtab` / `.se-task-btn` / `.se-task-group-more` / `.se-back-btn` / `.se-rail-btn` / `.se-bubble` / `.se-market-tab` / `.se-rarity-filter-item` 全部提到 ≥44px，`StudioUI.audit()` 在 demo 五个 tab 全部 `ok:true`。
- `demo.html`：任务屏改为 3 个分组（每日任务折叠 / PACK 展开 / 游戏成就折叠），`state.taskExpanded` + `onToggle` 重渲染。
- **自测扩到 43/43 passed**：新增 4 项——`TaskGroup` 折叠态（行数/渐隐/「+N」/aria）、展开态（全部行/无「+N」/aria）+ 溢出边界、标题行与「+N」都触发 `onToggle(next)`、`pages.tasks` 分组渲染 + `onToggle(id,next)` 透传 + 旧 `rows` 兼容、demo 任务屏与 CSS accordion 规则。
- **真浏览器验证**（headless Chrome，390×844，`playwright-core`）：5 个 tab `audit().ok` 全 true（溢出 0/0）；任务页折叠 3 组为 `[0,1,0]` 行数 `[2,3,2]`、点第一组标题后 `[1,1,0]` 行数 `[4,3,2]`、再点回 `[0,1,0]`；`aria-expanded` 同步；文档级 `scrollHeight=844=clientHeight`（零滚动），列表内滚 `981→1079 / 690`；`probe()` 前后 `treeHash` 变化（`7fb7dfcc`→`f3e977d1`）；无 console/page 错误。
- **文档/提示词**：`references/ui-kit.md`（新增 §4.1 扩展式任务页规则 + 组件/页面表更新 + 自测 43 项）；SKILL.md（16 组件、43 项、任务页扩展式）；tooling.md 43 项；`studio-gameplay` 能力 9（任务页必须扩展式，禁止平铺固定行）；plugin.json 2.8.5。
- 边界：只改专家包；未在 p2p 项目落地；参考的 15 个分组只抽骨架，不抄其分组文案/数值；真浏览器验证只覆盖 demo 与 390×844 单视口（未测 320 窄屏与真机）。

### 2.8.4（2026-12-16）

**把 DUCK × MY × DUCK 的界面骨架直接抽成 ui-kit 组件与页面**（用户反馈「只有通用原语不够，直接把 DUCK 抽成 ui-kit」）。

- **来源**：DUCK 真机截图（`game-shots/duck-20261213/`，41 张 502×889）+ 项目内 178 视觉规范采样 token（主底 `#0a0a0f`、头区 `#12121b`、卡片 `#1c1c29`、主金 `#f0c651`、操作金 `#f9cd17`、蓝 `#66ccff`、红角标 `#e00c3f`、蛋页紫夜 `#292365→#0d0b33`、绿框 `#3c641d`、稀有度紫/粉/金 `#8c29cd/#ff6fa8/#fee56c`、圆角 16/18px）。
- **只抽四样**：布局结构 / 尺寸比例 / 色值 token / 交互骨架（选中态、红点角标、绿框选中、按钮禁用、弹层开关）。**不抽**：参考美术素材与立绘（占位块 `.se-duck-silhouette` / `.se-art-blob`）、叙事文案与品牌名（`PASS`/`DUCKS`/`CONFIRM` 等仅作可覆盖的占位标签）、经济数值（占位数字）。
- `assets/ui-kit/ui-kit.css`：token 改为 DUCK 采样值；新增 DUCK 派生段（顶栏 / 5 tab 底栏 / 主页 / 蛋页 / 市场 / 任务 / 收藏册 / PASS / RACE / GOOS / 物品弹层样式，含 reduced-motion）。
- `assets/ui-kit/ui-kit.js`（`StudioUI.version = '2.0.0'`）：
  - 15 个 DUCK 派生组件：`DuckTopBar`、`DuckTabBar`（`data-tone` + 红角标）、`DuckHero`（大数字 + 立绘卡 + LVL/稀有度 + 气泡）、`DuckDots`、`DuckProgress`、`EggGrid`（5×5 空格/宝石/选中绿框 + 稀有度）、`MarketTabs`、`RarityFilter`、`MarketCard`、`CountdownRow`、`TaskRow`、`CollectionCard`、`PassCard`、`RaceTrack`、`InventorySheet`。
  - 8 个页面骨架：`pages.home` / `pages.eggs` / `pages.market` / `pages.tasks` / `pages.collections` / `pages.pass` / `pages.race` / `pages.goos`（纯骨架，事件全走入参回调，占位标签可覆盖）。
  - 保留基础原语（`Hero`/`Grid`/`CTA`/`TabBar`/`StatChip`）、`createToasts`、`fx`、`probe()`、`audit()`。
- `assets/ui-kit/demo.html`：重写为 8 屏 DUCK 派生 demo（顶栏 + 5 tab 底栏 + 市场/蛋/鸭子主页/GOOS/任务 + PASS/RACE/收藏册 overlay + 双通道 toast），暴露 `window.__uiKitDemo`。
- **自测扩到 39/39 passed**：新增 8 项 DUCK 派生（`pages.home` 骨架、`pages.eggs` 25 格 + 点击、`pages.market` 筛选/卡片/倒计时、`pages.tasks` 子 tab 红点/槽位/任务行、`pages.collections` 4 收藏家/2 列卡、`pages.pass/race/goos` + `InventorySheet`、`DuckTabBar` 5 tab、demo 8 屏接线与 token 存在性）。
- **文档/提示词**：`references/ui-kit.md` 重写（来源与边界、8 页面表、15 组件表、基础原语、规则含「占位标签必须替换」、自测覆盖）；SKILL.md 结构树/索引/硬纪律第 13 条 selftest 39 项；`tooling.md` selftest 39 项；`studio-gameplay` 提示词接入 pages/components。
- 边界：只改专家包；未在 p2p 项目落地；未做真浏览器截图验收（Node 假 DOM 覆盖结构/属性/事件，真渲染与像素对比需在项目内 Playwright 同视口再验）；参考美术素材/叙事文案/经济数值未抄入；不是游戏引擎。

### 2.8.3（2026-12-16）

**新增 UI 起步引擎 `assets/ui-kit/`**（用户选 A：提高「像参考」的上限；零依赖纯 DOM/CSS，兼容现有 DOM 门禁）。

- `assets/ui-kit/ui-kit.css`：`--se-*` 主题 token（色/圆角 ladder/间距/字号/阴影/z 层）+ 零滚动 app shell（`.se-app` `100dvh` + 安全区 + `overflow:hidden`）+ 组件样式（Hero 主视觉卡 + 稀有度 / Grid 正方格三态 / CTA 54px 厚按钮 / TabBar 5 列 + 红点 / StatChip / Card / Sheet / Toast / Milestone / Float）。
- `assets/ui-kit/ui-kit.js`：`window.StudioUI` — `h`/`render`；`components.{Hero, Grid, CTA, TabBar, StatChip}`；`createToasts`（优先级 0~3 队列：高抢占低、被抢占回队列头；**priority≥3 走 milestone 独立通道，与 toast 互不覆盖**，`schedule` 可注入）；`fx.{pulse, shake, floatText}`（尊重 reduced-motion）；`probe()`（与 `probe-skeleton.js` **逐字段一致**）；`audit()`（零滚动 + 44px 热区检查）。
- `assets/ui-kit/demo.html`：可跑示例（顶栏数值 + 大立绘卡 + 合灵 CTA + 5×5 网格 + 5 tab + 双通道反馈），暴露 `window.__uiKitDemo`。
- **自测扩到 31/31 passed**：新增 5 项 ui-kit（DOM 结构与事件、toast 抢占/回队列/里程碑独立通道、audit 抓溢出与小热区、`StudioUI.probe()` 与 `probe-skeleton.js` 输出全等、CSS token/双通道/demo 接线）。
- **文档/提示词**：新增 `references/ui-kit.md`（文件、用法、Toast 优先级表、规则、与门禁接线）；SKILL.md 结构树与索引；`reference-alignment.md` §3 指向骨架原语；`studio-gameplay`（优先用 ui-kit + audit/probe 自证）、`studio-art-content`（视觉规范落 `--se-*` token）提示词接入；`verify-pack.mjs` 检查 ui-kit 三文件。
- 边界：只改专家包；ui-kit 未在 p2p 项目落地、未做真机/浏览器截图验收（Node 假 DOM 自测覆盖逻辑与结构，真浏览器渲染需在项目中用 Playwright + 同视口截图再验）；不是游戏引擎（无物理/渲染循环/存档/平台 API）。

### 2.8.2（2026-12-16）

**补「约束引擎」统一入口**（用户追问「引擎呢」——脚本是零件，引擎是不可绕过的执行入口）。

- **新增 `skills/miniapp-game-dev/scripts/studio-gate.mjs`**：按 `.studio-gates.json` manifest 串行执行全部门禁（`npm test` / `g6-fidelity` / `workline-lock verify` / 自定义审计），逐项捕获退出码、耗时、`timedOut`、输出尾部，写 JSON 报告（`verdict` / `gates[]` / `missingRequired`）；退出码映射 `passCodes`(默认 0)→PASS、`blockedCodes`(默认 2)→BLOCKED、其余/超时→FAIL；**`require` 里缺失的门禁自动补 BLOCKED，整体永不 PASS**；整体 verdict 任一 FAIL→FAIL、否则任一 BLOCKED→BLOCKED、否则 PASS；exit 0/1/2/3。
- **自测扩到 26/26 passed**：新增 studio-gate 全绿 PASS+报告、单门禁 FAIL 其余仍执行、blocked code→BLOCKED、缺必需门禁→BLOCKED、超时→FAIL(timedOut)、坏 manifest→exit 3。
- **文档/提示词**：`tooling.md` 新增 §6 约束引擎（manifest 格式与语义）；SKILL.md 硬纪律第 13 条改为统一入口 `studio-gate.mjs` + 交付必附报告；主理人协作规则第 12 条、QA、Release 提示词接入；`verify-pack.mjs` 检查 6 个脚本。
- **边界**：runner 只汇总执行，不替代 QA 签发；门禁清单（`.studio-gates.json`）需按项目配置，不随包分发；未在 p2p 项目内落 manifest/改源码。

### 2.8.1（2026-12-16）

**把 2.8.0 的文字纪律落成可执行脚本**（用户裁定「只有提示词根本约束不住，还是需要工具或者脚本或者引擎」）。零 npm 依赖，Node ≥ 18 直跑。

- **新增 `references/tooling.md`** + **`skills/miniapp-game-dev/scripts/`**：
  - `g6-fidelity.mjs`：G6 体验与保真主门禁。五项检查（`pixel` 同视口像素指标 / `skeleton` 换皮检测 / `anchor` 参考锚定表 / `parity` 内容量对照 / `gap` 差距清单四问）；`--claim alignment|remake|polish|none`；退出码 0 PASS（provisional）/ 1 FAIL / 2 BLOCKED；`--out` 写 JSON 报告（含 `aestheticSignoff: human-required`）。视口不一致、换皮（RESKIN）、无变化（NO_CHANGE）、missing 无处置、层级非法、截图不存在、差距清单缺问均 FAIL。
  - `probe-skeleton.js`（浏览器 IIFE：DOM 骨架 / 4px 粗几何 / 计算样式三指纹）+ `skeleton-hash.mjs`（probe 模式与静态 HTML 兜底；输出 `SKELETON_CHANGED / RESKIN / NO_CHANGE / SUSPECT_SKELETON_UNCHANGED`）。
  - `workline-lock.mjs`：`register/unregister/check`（文件单写者，支持 glob 重叠判定）、`acquire-build/release-build`（独占构建锁，默认 10 分钟超时接管）、`seal/verify`（产物 md5 封存与 DRIFT 检测，seal 需持锁）、`status`。
  - `selftest.mjs`：**20 项正反自测全部通过**（含真实 IIFE 在假 DOM 上判 RESKIN/SKELETON_CHANGED、单写者冲突、构建锁独占/接管、seal 需持锁、DRIFT 抓取、缺产物 exit 2 等）。
  - `lib/png.mjs`（零依赖 PNG 编解码）、`lib/md.mjs`（表格解析）、`lib/skeleton.mjs`（指纹比较）。
- **真实截图试跑**：`g6-fidelity.mjs` 跑 DUCK 参考 `00_current.png`(502×889) vs 当前实现 `after-std.png`(780×1688) → `FAIL viewport mismatch`；跑 art-redesign 前后 `before-std.png` vs `after-std.png`（同 780×1688）→ `diffRatio 0.5209`、`histSim 0.7464`、`gridDiff 0.2969`（配色大变而 8×8 宏观构图基本未变，与「只改皮肤」一致）。
- **纪律接入**：SKILL.md 硬纪律十二条 → **十三条**（第 13 条：纪律必须落到可执行脚本）+ §17 索引；`reference-alignment.md` §7 未跑脚本的 G6 结论视为 BLOCKED；`studio-workflow.md` Workflow F 与 `studio-collaboration.md` §9 加可执行化指引；主理人协作规则第 12 条；`studio-qa`（G6 必跑脚本贴输出）、`studio-release`（acquire/seal/verify + 附 g6-report）、`studio-gameplay`（check/acquire/seal + 指纹）、`studio-architect`（register/check/锁）提示词。
- **包级自检** `scripts/verify-pack.mjs`：settings.json 在位 + plugin.json/agents 完整 + 5 脚本在位 + selftest 20/20；因 `register_expert.py` 在 validate 失败时仍可能 exit 0，不能只看其退出码。
- 边界：脚本只负责**拒绝假完成**（换皮/缺证据/不同视口/产物漂移），`aestheticSignoff: human-required`，不能签发审美或「好玩」；像素指标是代理指标，阈值只准收紧或说明理由后调整。

### 2.8.0（2026-12-16）

**沉淀 12-16 用户裁定「做出来的差距太大」教训（DUCK 重做线只落皮肤级改动 / 换皮 / 约束与目标冲突 / 并行线重建产物）**。只改方法论与角色提示词，不新增角色、不新增外部来源、不改接口契约。

- **新增 `references/reference-alignment.md`**（核心新文档）：§2 参考锚定表（固定视口真截图 + 像素采样 token + 目标骨架形态 + 现状 + 差距层级）；§3 差距四层（骨架级不能靠改色解决 / 皮肤级 / 内容量级 / 手感级）；§4 换皮定义与禁令（DOM 骨架不变只改色值/圆角/阴影 = 换皮，不得叫重做/对齐完成，QA G6 判 FAIL）；§5 目标 > 约束（硬约束与用户目标冲突必须停手、出冲突表、给 A/B/C 选项交用户裁决，合规 ≠ 达成，判据陈旧「加强而非放宽」不适用于目标约束冲突）；§6 内容量 parity 表（have/partial/missing/non-goal，missing 不得默认忽略）；§7 **G6 体验与保真门禁**（并排真截图 / 骨架级差距清单 / 换皮检测 / parity 表 / 首屏手感 / 交付差距清单；过程门禁全绿不能抵消 G6 FAIL；审美只能真人终审；G6=BLOCKED 按 BLOCKED 口径；G5 报告须引用 G6）；§8 交付差距清单四问（还差什么 / 哪项玩家可见变好 / 哪些绿门禁不能证明体验 / 下一步补齐顺序；禁止只报门禁数/测试数/文档数当进度）。
- **七级门禁**（`quality-gates.md` 标题与 §1 表新增 G6 行 + §14 六条；`SKILL.md` §17 六级 → 七级门禁 G0~G6）。
- **Workflow F：参考对齐 / 复刻**（`studio-workflow.md` §8）：Phase 1 parity 表 → Phase 2 视觉规范/参考系统拆解/硬约束可行性 → Phase 3 判差距层级 + 约束×目标冲突停手上报 → Phase 5 先骨架再内容再皮肤/手感 → Phase 6/7 跑 G6 → Phase 8 差距清单四问。
- **工作线治理与产物单写者**（`studio-collaboration.md` §9）：并行线登记（外部变更）、源码单写者 + 构建锁、产物失效判据、并发即重锁 md5、交付声明产物包含哪些工作线改动。
- **硬纪律扩为十二条**（`SKILL.md` §17）：新增第 11 条「目标 > 约束」、第 12 条「G6 + 差距清单」。
- 落点：主理人 MD（description、成员表、Phase 1/7/8）、`studio-qa.md`（description、能力 1 七级、能力 10 G6 与换皮检测、输出规范、工作流程、专业知识）、`studio-product.md`（能力 7 参考锚定与 parity + 注意事项）、`studio-art-content.md`（能力 6 参考对齐视觉规范）、`studio-gameplay.md`（能力 7 骨架级改动与差距分层 + 注意事项）、`studio-architect.md`（能力 7 硬约束可行性评估与工作线治理）、`studio-game-designer.md`（能力 7 参考系统拆解与 parity）、`studio-release.md`（能力 7 交付差距清单与产物工作线声明 + 工作流程/输出规范/注意事项）、`plugin.json`（version 2.8.0 + description 追加 + displayDescription/quickPrompts 六级 → 七级）。
- **settings.json 再次消失**：校验前复核发现缺失，按模板恢复 `{"agent": "miniapp-game-dev"}` 并 validate + register + ls 复核。
- 边界：只改方法论文档与角色提示词，未动游戏代码/门禁脚本/产物；G6 不替代真人审美终审，不放宽 G0~G5；纪律不替代 QA 签发。

### 2.7.0（2026-12-16）

**沉淀 12-12 ~ 12-16 实战教训（M1 重构 / 统一图鉴 / 活动引擎 / 市场交易 / DUCK 重制 / C 方案收口）**。只改方法论与角色提示词，不新增角色、不新增外部来源、不改接口契约。

- **假绿六形态**（`testing.md` §3.4 + `quality-gates.md` §9/§12）：接线缺口（新测试未进 `npm test` = 对新代码零覆盖）、硬编码锚点漂移（`currentV`/旧窗口常量/旧函数签名）、夹具日期漂移（未显式传 NOW）、夹具过配（撞 8KB 误判阻塞）、假 SDK 缺 `undefined` 分支（真机 onload 竞态）、探针口径错配（坐标表绿 ≠ 画面对）。配套：接线变异、竞态负测先红后绿、对最终产物重跑审计。
- **真实运行的三重伪装**（`quality-gates.md` §12）：假 SDK 绿不认真机、坐标表绿不认画面对（签字看真实截图）、账本写入不认权威状态（只写 transfer 不改 profile = 假功能）；服务端权威写需单调水位防客户端旧档覆盖；配置窗口过期检查。
- **可理解性是设计门禁**（`quality-gates.md` §13 + `SKILL.md` §1.3/§17 + 设计师/产品提示词）：用户裁决「玩不明白是设计问题不是引导/术语问题」；**零文案自解释（去文案测试）为硬判据**，过不了改结构/布局/反馈，不加教程；G5 理解度仍只能真机/真人。
- **收口四件套与调度故障处置**（`studio-collaboration.md` §8 + `studio-workflow.md` §7）：代码落盘 ≠ 收口（+测试接线 +门禁重锁 +日志证据）；恢复暂停成员用 Agent `resume` 不用 SendMessage 唤醒；429 中断先实测落盘状态；中断恢复先 grep 实测源码；主理人可代行实现绝不代签；「已派」必须真实派单留证；并行 worker 所有权无重叠、浏览器门禁串行。
- **部署核验补强**（`deploy-sop.md` §2/§8 + `studio-release.md`）：判上传成功只认源站 md5 不看 shell `$?`（`scp | grep` 退出码是 grep 的）；部署前重测线上 md5；可复现构建（重复 build 同 md5）；只部署已验证产物。
- **字面过期 / 设计失效 / 证据链作废三分**（`doc-governance.md` §8）：字面过期只校正字面不重开裁决；证据链作废要重新签发同值，不写成「旧结论不成立」。
- 落点：主理人 MD 协作规则第 9~11 条 + 严禁行为 1 条、`studio-qa.md` 核心能力第 9 条、`studio-gameplay.md` 能力第 6 条、`studio-game-designer.md` 能力第 6 条、`studio-product.md` 注意事项、`studio-architect.md` 能力第 6 条、`studio-release.md` 能力第 6 条、`SKILL.md` §17 硬纪律扩为十条、plugin.json `version` + `description`（并修正 `displayDescription.en` 的 eight-role → nine-role 笔误）。
- **settings.json 再次消失**：校验报 `Team type must have settings.json`，按模板恢复 `{"agent": "miniapp-game-dev"}` 并 validate + register + ls 复核。
- 边界：只改方法论文档与角色提示词，未动游戏代码/门禁脚本/产物；纪律不替代 QA 签发，不放宽 G5。

### 2.6.0（2026-12-11）

- **新增 `references/quality-gates.md` §11「设计位先于执行位」**：来源 F1~F3 收藏反馈实战——三处文案自身全绿、十几个门禁全绿、独立探针全绿，QA 仍抓到「新反馈 toast 覆盖里程碑入账横幅、玩家丢失经济读数」的集成回归。根因不是某个 API 写错，而是主理人把自己放在执行位：把「不刷屏 / DOM 零新增 / 门禁别红」当目标，没先问「玩家在高光那刻最该看到什么」。
- **三条纪律**：① 动玩家可见反馈前先写「玩家此刻看什么、与既有反馈谁优先」再谈实现与门禁；② 同一展示节点（如 `#toast`）多处写入必须做**共存判据**并配负测（把共存改回覆盖必须抓红，落例 `audit-toast-banner.mjs`），单测全绿 ≠ 共存正确；③ 判据陈旧时**加强而非放宽**（冻结通道隔离零写 / 非冻结路径断言精确归因值 / 时序断言移到有效采样窗），由红转绿必须同时说明为何更严。
- 落点：主理人 MD 协作规则第 8 条、`studio-qa.md` 核心能力第 8 条、`SKILL.md` §17 硬纪律第 7 条（并把标题笔误「五条」修正为「七条」）。**新增 0 角色、0 外部来源**：`game-feel.md` 于 2.3.0 已引，本轮补的是项目自有判据，不造第二真源。
- 边界：只改方法论文档与角色提示词，未动游戏代码/门禁脚本/产物；三条纪律不替代 QA 签发，不因「设计位自洽」放宽 G5。

### 2.5.0（2026-12-10）

- **新增 `references/rigor-modes.md`（P4 收口）**：流程重量档位 `minimal`（默认）/ `standard` / `full`，是六个旋钮（设计基线要求 / 文档密度 / 证据详略 / 任务粒度 / 评审深度 / 调度人数）的单一前门；另立**正交**的 automation 三模式（collaborative / guided / autonomous），两者互不推导。
- **采信上游一手实测**：minimal 在写第一行代码前 1 份文档、standard 30 份（58 分钟），三份都跑起来了，但两个盲审 + 真人试玩把 standard 排最后——多出的 29 份买的是可追溯性，不是更好的游戏。**不设文档数 KPI，不把产出文档当进度。**
- **三条不可降红线**（任何档位含 minimal）：QA 独立签发权、证伪测试必备（报通过数必配变异/存活数）、headless≠真机且夹具路径≠玩家路径。**不照搬上游「minimal 豁免自动化测试」**——本项目证伪已脚本化，豁免只损失防假绿能力。
- 两个逃生舱：`system_overrides`（支付/数值/真机/存档迁移单系统提级）、`testing.strict`（分类型声明缺证据是阻塞还是警告）；后者可避免 G5 口径张力类作用域冲突，但**明确不是对 56/78/81/89 号既有裁决的追改**。
- 主理人 MD 的 Phase 1 增加「开工前定档」职责，SKILL.md §17 增加第 6 条硬纪律；第 5 份第三方来源（CCGS README + automation-modes.md，MIT，摘录+移植裁决）入账 `THIRD_PARTY.md` 与许可台账。
- 边界：**只改方法论文档与角色提示词**，未动游戏代码、未部署、未签发 G5。

### 2.4.0（2026-12-09）

- **新增第 9 个角色 `studio-level-designer`「竹径」（关卡设计师）**，补齐 8 类能力中的最后一个真空缺：结构、关键/黄金路径、节奏曲线、门控可达性与软锁检查、playtest 问题设计。
- **边界明确**：不出经济公式（灵犀负责）、不改实现（笋生负责）、不签验收（灵鉴负责）。产物是「结构真源」：节点图 + 节奏表 + 门控清单 + 可达性三态判定。
- 核心判据来自 `thirdparty/level-design.md`：**灰盒未验证前不许美术介入**、**度量先于几何**、**连通性 ≠ 可达性**（必须带持有钥匙状态搜索）、**`NOT ASSESSED — NO DATA` 是合法结论**。
- 同步更新 `agents/miniapp-game-dev.md` 成员表与调度依据、`SKILL.md` §17 角色清单、plugin.json `agents`/`members`/`teamInfo`、9 位成员头像表（新头像同为治愈系竹林妖精风格，512×512 / 422KB，手持地图卷轴）。
- 仍**未新增数值平衡官**——经济真源必须在灵犀、判定必须在灵鉴，插第三个角色会造出第三个真源（R-003 教训）。

### 2.3.0（2026-12-09）

**补「能力层」：引入 4 份开源方法论正文，补齐关卡 / 手感 / 资产 / 平衡四类能力。**组织层不变（仍 8 角色），只加能力不加人设。

- 新增 `references/thirdparty/`：`level-design`（关卡：真实控制器度量 → 灰盒 → 房间图 → 节奏 beats 检查 → 可达性/软锁检查，Apache-2.0）、`game-feel`（手感：trauma 衰减震动、命中停顿、挤压回弹、反馈分级表、WCAG 闪光限制，Apache-2.0）、`create-game-assets`（美术：技术框架锁定 → 风格系统 → 资产清单 → 栅格 QA → 许可记账，Apache-2.0）、`balance-check`（平衡：六阶段 + **`NOT ASSESSED — NO DATA` 判据** + 四态结论枚举，MIT）。
- 每份都追加「移植说明」：把 Godot/Unity 概念映射到本项目（单文件 H5 / Telegram）的等价物，并注明**不要照搬**的部分。
- 新增插件根目录 `THIRD_PARTY.md`：来源 / 许可 / 抓取日期台账、**「为什么只引这 4 份」的否决记录**（CCGS 组织层不引、50 个引擎技能不引、`game-ui-ux` 不引因会造成双真源）、Apache-2.0 分发义务与打包前检查清单。（2.3.0 时点；2.5.0 增至 5 份，见本文件顶部 changelog）
- 新增 `licenses/`：上游 NOTICE 与 MIT 全文随包。
- **判断依据**：只引「可执行的方法与判据」，不引「角色人设」。没有判定器的能力不算能力。

### 2.2.0（2026-12-09）

**把 12-05 之后实战踩到的硬经验写进方法论**（来源：v4「双灵相处态」上线前后四轮迭代）。全部为「判据 / 陷阱 / 纪律」级改动，不新增成员、不改接口契约。

- `ui-layout.md` 新增 §11「零滚动与安全区」：**「首屏可见」≠「无滚动条」**（三条审计必须并跑）；零滚动实现骨架（逐层 `overflow:hidden` + 唯一可滚容器隐藏滚动条 + `overscroll-behavior:contain` + `[hidden]{display:none}` 不可删）；多视口 × 多界面审计矩阵 + 变异负测；**安全区真回归判据只比「规范文案档位 vs 实际文案档位」，禁止用裸视口高度区间**（会误伤安全区、越改越坏）；禁用 `addStyleTag` 验证自适应；胶囊带不放标题（空占位带 + 品牌挪 hero 角落，净垂直占用 0，并记录 88px 横移补丁已被否决）；主视觉尺寸（84px / nano 44px）单列回归。
- `ui-layout.md` 新增 §12「文案禁词表唯一真源」：单人产品禁词由**一个脚本**持有，文档只引用不复写。
- `quality-gates.md` §7 补四条口径混淆（文档覆盖→实现完成、实现审计→真机、单项绿→整包 done、已部署→验收通过）与「打勾游戏」反模式；新增 §9「**证伪测试**」（负面测试 / 变异测试 / 变异存活审计，门禁恒绿 = 没有门禁）；新增 §10「结论冲突时主理人不得代签」（降级裁决不自动覆盖后加项、张力必须书面化、对外取保守值）。
- `platform-apis.md` 新增 §2.4「路由绝不用 `location.hash`」：Telegram `tgWebAppData` 在 hash 里，用 hash 做路由会冲掉鉴权数据；改 `?scene=` + `pushState`；`[hidden]` 面板、z-index 定档、BotFather 菜单不带 `?start=`。
- `economy.md` 新增 §9「加法统一引擎」：单一 `yieldBonuses()` 真源，`T = base + Σbonus`，各项各自 `round` 后相加，禁乘算，UI 只发说明不重复入账，离线硬顶独立；新增 §10「负结果必须留证」（`FAILED` 是合法结论，冻结要写理由，已决不再提「待裁」）。
- `testing.md` 新增 §3.1「调试快照与 QA 构建产物六个坑」（`__debug` 只在 QA 构建、`[...Map]` 序列化结构、异步成员状态、断连延时、自写 assert 遮蔽、探针脚本清理）与 §3.2「存档消毒 fuzz」（固定种子随机变异，实战抓出 3 个单测漏网缺陷）、§3.3「服务端节流静默丢写，只能读落盘文件」。
- `deploy-sop.md` 新增 §5.1「版本判定只认 md5」+ §5.2「回滚点台账必须记 md5」；HTTP/3 关闭后要复查 `alt-svc: h3` 是否重现；上线清单补 md5 / 台账 / 回滚后验收三项。
- `doc-governance.md` §1「三层」升为「**四层**」（规范覆盖 / 文档自洽 / 实现完成 / 验收通过），与 `quality-gates.md` 口径对齐；新增 §7「裁决文本要有作用域」（后加项不自动继承降级）。
- `SKILL.md` 修正「§17 四级门禁」笔误为六级；§6/§7 补加法引擎与零滚动摘要；§12 常见坑表补 13 条新坑。

### 2.1.1（2026-12-05）

- 修正广告变现口径（2.1.0 说得太绝对）：Telegram **无官方广告分成**，但**可接第三方广告网络**（Monetag/RichAds/PropellerAds，含奖励广告）；`monetization.md` §2.3 补三条路线对照、IVT 扣款/封号风险、广告密度与去广告选项。`economy.md` §4 警示同步。

### 2.1.0（2026-12-05）

- **补上商业化变现缺口**（此前只算玩家金币、不算开发者收入）。新增 `references/monetization.md`：Telegram Stars(XTR) 结算规则、变现漏斗、付费点设计、定价边界、支付合规 G5 子项与负面测试。
- 职责并入现有角色（不新增成员）：`studio-product` 加商业化设计与变现漏斗；`studio-qa` 加支付合规门禁；主理人成员表与路由表同步。
- 修正 `economy.md` §4：明确 Telegram Mini App 无官方广告分成，「激励视频看广告得奖励」不是现成通路；付费点改用 Stars，并指向 `monetization.md`。
- 变现口径：**有付费按钮 ≠ 能收款 ≠ 结算到手 ≠ 达到收入目标**；具体 Stars 抽成比例官方页面未给出，不编数字。

### 2.0.0（2026-12-05）

- **重大改造：Agent 型 → Team 型专家团**。按《竹林合灵：多 Agent 游戏研发体系改造方案》升级为 8 核心角色研发工作室，主理人 `miniapp-game-dev` + 7 成员，QA 独立签发。
- 新增八阶段 SOP（需求→设计→评审→分解→研发→集成→验收→交付）、任务状态机（BACKLOG→…→RELEASED + 异常态）、结构化任务契约、四期实施路线，见 `references/studio-workflow.md`。
- 新增六级质量门禁 G0~G5（`PASS/FAIL/BLOCKED` 机器可读）、游戏专项指标（规则完整率/状态可达率/经济模拟等）、独立验证原则与负面测试契约，见 `references/quality-gates.md`。
- 新增五种协作机制、唯一事实源目录、4 正则 5 红线、任务调度与 Agent 推理解耦，见 `references/studio-collaboration.md`。
- 新增 B01~B05 能力基准与研发效能看板，强调「先审计再动手、只替换有证据更好的环节」，见 `references/studio-benchmark.md`。
- 保留全部单人方法论（12 份原 references + skeleton.html）；单人直调仍用五阶段 + 八步顺序，团队协作用八阶段。
- 保留不可改标识：`name` / `agentName` = `miniapp-game-dev`，目录名不变。

### 1.3.0（2026-12-05）

- 新增 `references/state-icons-and-narrow-ui.md`：状态图标的内联 SVG、文字+形状+颜色三重表达、`data-*` 探针、320 窄屏 `scrollWidth` 审计、`1fr` min-content 与 `.btn::before` 假溢出陷阱、负面测试契约。
- Agent 能力与 `SKILL.md` 同步补充状态图标/窄屏门禁；新增「两列网格写 1fr」「状态文字被省略」「热区外扩」三个常见坑。
- 来源于《竹林合灵》I-07 亲和等级徽章（13/13）与 I-08 林相季相图标（12/12）的真实实现与回归。

## 使用示例

- 我想做一款合成类小游戏，按五阶段流程从一句话玩法设计到可运行骨架。
- AI 生成的角色图怎么用色度键扣成透明底，再内联进单文件小游戏？
- 小游戏切后台回来计时错乱，帮我排查状态管理与存档迁移问题。

## 头像

9 位成员头像已生成在 `avatars/`，统一为治愈系竹林妖精风格、莫兰迪配色、半身像，各带职能符号（罗盘/透镜/骰子/地图卷轴/蓝图/齿轮/画笔/放大镜/印章）：

| 文件 | 角色 |
|------|------|
| `avatars/miniapp-game-dev.png` | 竹枢（主理人，兼专家团整体头像） |
| `avatars/studio-product.png` | 竹语 |
| `avatars/studio-game-designer.png` | 灵犀 |
| `avatars/studio-level-designer.png` | 竹径（关卡设计师，手持地形图卷轴） |
| `avatars/studio-architect.png` | 竹节 |
| `avatars/studio-gameplay.png` | 笋生 |
| `avatars/studio-art-content.png` | 竹墨 |
| `avatars/studio-qa.png` | 灵鉴 |
| `avatars/studio-release.png` | 竹匣 |

规格：512×512 px、PNG、单张 ≤500KB。`avatars/expert.png` 为旧版保留，不再引用。如需替换为自定义头像，遵守同样规格。

## 安装

专家包已放在专家目录下：

```
C:\Users\gf191\.workbuddy-ai\plugins\marketplaces\my-experts\plugins/miniapp-game-dev/
```

注册后即可在【专家中心 - 我的专家】看到：

```bash
python3 scripts/register_expert.py <expert-dir>
```

## 打包分享

```bash
python3 scripts/package_expert.py <expert-dir>
```
