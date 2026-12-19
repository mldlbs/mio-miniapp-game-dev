# UI 起步引擎（assets/ui-kit/）

> 2.8.3 起：主题 token + 游戏化布局原语 + 反馈通道（含共存）+ 探针与自审。零依赖、纯 DOM/CSS，兼容现有 DOM 门禁（零滚动 / DOM 计数 / 文案冻结 / 可理解性探针）。
> **2.8.4 起：把 DUCK × MY × DUCK 的界面骨架直接抽成组件与页面**（`StudioUI.components.*` 16 个 DUCK 派生组件 + `StudioUI.pages.*` 8 个页面骨架），解决「只有通用原语，还是得从零摆布局」的问题。
> **2.8.5 起：任务页改为扩展式**——`TaskGroup` 受控 accordion：分组卡片折叠只显示前 `maxRows`（默认 2）行 + 渐隐 + 「+N」，点标题行或「+N」展开全部行，chevron 翻转。
> **2.8.6 起：不许有死控件**——顶部子 tab（任务/挑战/好友，含挑战榜/好友子页骨架）、分类胶囊、市场大 tab、稀有度筛选、GOOS 分段、PASS 三档、蛋页确认钮、顶栏相机、主页侧牌全部可点并真的切状态；无回调的按钮统一标 `data-inert=1` + `aria-disabled=true`。
> **2.8.7 起：真实页面竖切补的 3 个口子**——`pages.home`/`DuckHero` 可传 `art`（真实立绘，配 `.se-duck-art img` 尺寸）与 `levelLabel`/`rarityLabel`（中文本地化标签，不传回退旧行为）；`.se-app` 的 430px 宽上限改为 `--se-max-w` token（502 宽窗口可覆写填满）；主页「大数字 + 立绘卡 + 点阵 + 进度行」改为紧凑一簇居中（修 390×844 / 502×889 下立绘卡与点阵之间 ~180px 死带，kit 自带 demo 同修）。

## 1. 文件

| 文件 | 作用 |
|---|---|
| `assets/ui-kit/ui-kit.css` | ① 主题 token（`--se-*`，色值采样自 DUCK 真机截图 / 178 规范）② 基础原语样式（`.se-app` / `.se-main` / `.se-topbar` / hero / grid / cta / tabbar / chip / card / sheet / toast / milestone）③ **DUCK 派生段**：顶栏 / 5 tab 底栏 / 主页 / 蛋页 / 市场 / 任务 / 收藏册 / PASS / RACE / GOOS / 物品弹层 |
| `assets/ui-kit/ui-kit.js` | `window.StudioUI`（`version: '2.2.0'`）：`h` / `render` / `components`（5 基础原语 + 16 DUCK 派生组件，含 `TaskGroup`）/ `pages`（8 页面骨架，任务页含挑战/好友子页）/ `createToasts` / `fx` / `probe` / `audit` |
| `assets/ui-kit/demo.html` | 单页可跑示例：8 屏 DUCK 派生骨架（市场 / 蛋 / 鸭子主页 / GOOS / 任务 + PASS / RACE / 收藏册 overlay），带顶栏、5 tab 底栏、toast/里程碑双通道，暴露 `window.__uiKitDemo = { state, probe, audit, toasts, pages }` |

引入方式（单文件产物直接内联两份文件即可）：

```html
<link rel="stylesheet" href="ui-kit.css">
<script src="ui-kit.js"></script>
```

## 2. 来源与边界（必须遵守，否则就是抄袭/换皮）

- **来源**：DUCK 真机截图（`game-shots/duck-20261213/`，41 张 502×889）+ 项目内 178 视觉规范采样 token。
- **只抽这四样**：布局结构（谁在谁上面 / 几列几行 / 固定还是弹性）、尺寸比例（顶栏高度、底栏 5 列、蛋格 5×5、卡片圆角 16/18px、热区 ≥44px）、色值 token（`--se-*`）、交互骨架（选中态、红点角标、绿框选中、按钮禁用、弹层开关、页面切换）。
- **不抽**：参考的美术素材与角色立绘（全部用 `.se-duck-silhouette` / `.se-art-blob` 占位块）、参考的叙事文案与品牌名（页面里的 `PASS` / `DUCKS` / `CONFIRM` 等只是**结构占位标签**，一律可通过入参覆盖，交付时必须换成自己的文案）、参考的数值与经济含义（`429.43` / `45` / `325.5K` 全是占位数字）。
- **判断标准**：把 token 换掉、占位文案换掉、占位块换成立绘，骨架仍然成立且不是参考的复刻——这就是本 kit 的合法用法。若只换 token 不换骨架，按 `reference-alignment.md` 的换皮禁令判 FAIL。

## 3. DUCK 派生页面（`StudioUI.pages`，2.8.4）

每个 `pages.*(state)` 返回一个 `.se-page` 根节点（纯骨架，无状态机、无数据源，事件全部走入参回调）：

| 页面 | 结构骨架 | 关键入参 |
|---|---|---|
| `pages.home(s)` | 左右竖排小牌（PASS / DAILY / RACE / crate）+ 中央 `DuckHero`（大数字 + 立绘卡 + LVL/稀有度标签 + 白色气泡）+ `DuckDots` 等级点阵 + `DuckProgress`（徽章 + 金色进度条 + 宝石 + 胶囊） | `level, rarity, value, bubble, dots[], badge, progress, pills[], labels{}, onPass/onDaily/onRace/onFeed` |
| `pages.eggs(s)` | 紫夜横幅（chip + CONFIRM 金钮）+ `EggGrid` 5×5 蛋格（空格 / 宝石蛋 / 选中绿框勾，按稀有度着色）+ 底部小鸭 + 自动合并钮 | `chip, confirm, autoLabel, cells[{state,rarity,label}], onTap(i), onAuto` |
| `pages.market(s)` | 头横幅 + 大 tab（`MarketTabs`）+ 稀有度筛选（`RarityFilter`）+ `MarketCard`（绿底卡 + 价格）+ `CountdownRow`（倒计时 + 刷新方钮 + 两个金钮） | `tabs[], activeTab, filters[{label,tone}], activeFilter, card{tone,price,title,seller}, countdown{time,price,buyLabel,altLabel,onRefresh,onBuy,onAlt}` |
| `pages.tasks(s)` | 子 tab（含红点，可点切换）+ 子页：`activeSub=0` 分类胶囊（可点过滤）+ 「我的物品」卡 + **扩展式分组列表** `TaskGroup`；`activeSub=1` 挑战榜骨架（名次行 + `↓ 6-100 ↓` + 个人奖章）；`activeSub=2` 好友骨架（收益两列 + 邀请钮 + 好友列表 + 推荐人） | `subtabs[], activeSub, onSub(i), pills[], activePill, onPill(i), itemsTitle, slots[{tone,count}], viewItemsLabel, groups[{id,title,desc,tag,rows[],expanded,maxRows}], onToggle(id,next), challenge{title,desc,countdown,rows[{rank,name,score,reward}],moreLabel,me{title,value,actionLabel,onAction}}, friends{panel{title,desc,cols[{value,label}],inviteLabel,onInvite},listTitle,rows[{name,score}],referrerTitle,referrerDesc}, onViewItems`（旧入参 `rows[]` 兼容为单个默认展开分组） |
| `pages.collections(s)` | 顶级收藏家 4 圆卡 + 所有系列 2 列大卡（立绘 + 名称 + 点阵 + 收益数字，未收集灰化） | `collectors[{name,score}], cards[{tone,name,dots[],rewards[{kind,value}],locked,redDot}]` |
| `pages.pass(s)` | ticker 条 + 三档皇冠 tier + 绿框 `PassCard`（标题 + 勾选权益列表 + 金 CTA） | `ticker, tiers[], activeTier, card{tier,title,perks[],ctaLabel,onCta}` |
| `pages.race(s)` | 页头（返回 + 斜体标题 + 副标题）+ `RaceTrack`（PACK 卡 + chip + 蛇形节点轨 + 白色 CTA） | `title, sub, onBack, track{title,sub,chip,nodes[{value,label,active}],ctaLabel,onCta}` |
| `pages.goos(s)` | 分段条 + Time left/计数 + 大标题/副标题 + 绿框卡（`pill`/`cost`）+ 白色 CTA | `segs[], activeSeg, timeLeft, count, title, sub, tone, pill, cost, ctaLabel, onCta` |

## 4. DUCK 派生组件（`StudioUI.components`，2.8.4）

| 组件 | 骨架 | 主要入参 |
|---|---|---|
| `DuckTopBar(o)` | 头像 + 群名胶囊（可带红点）+ 相机 + 钱包两项（玉米/星，`data-kind`） | `player, group, groupDot, corn, stars, onCam` |
| `DuckTabBar(o)` | 5 列底 tab，`data-tone` 区分色调，选中金，可带红角标 | `tabs[{label,tone:'orange'\|'shell'\|'gold'\|'gray'\|'red',badge}], active, onSelect` |
| `DuckHero(o)` | 大数字 + 立绘卡（`data-rarity`）+ LVL 标签 + 稀有度标签 + 白色气泡 | `level, rarity, value, art, bubble, onFeed` |
| `DuckDots(o)` | 等级点阵（`data-state: done\|current\|locked`） | `dots[]` |
| `DuckProgress(o)` | 徽章 + 进度条（`progress` 0..1）+ 宝石 + 胶囊列表 | `badge, progress, pills[]` |
| `EggGrid(o)` | 5×5 蛋格；`data-state: empty\|gem\|selected`，`data-rarity` 着色 | `cells[{state,rarity,label}], onTap(i, cell)` |
| `MarketTabs(o)` | 大 tab（选中态下划线） | `tabs[], active, onSelect` |
| `RarityFilter(o)` | 稀有度筛选条 | `items[{label,tone}], active, onSelect` |
| `MarketCard(o)` | 市场卡（立绘占位 + 标题 + 价格 + 卖家） | `tone, price, title, seller` |
| `CountdownRow(o)` | 倒计时 + 价格 + 刷新方钮 + 两个金钮 | `time, unit, price, buyLabel, altLabel, onRefresh, onBuy, onAlt` |
| `TaskRow(o)` | 任务行（图标 + 标题 + 进度条 + 按钮，`data-state: done`） | `title, tone, progress, progressText, state, actionLabel, onClaim` |
| `TaskGroup(o)` | **扩展式任务分组（受控 accordion）**：标题行 + chevron（`aria-expanded`，展开时翻转）+ 可选描述 + 前 `maxRows` 行（折叠时 `data-clipped="1"` 渐隐）+ 折叠溢出时「+N」钮 | `title, desc?, rows[], expanded, maxRows?=2, onToggle(next)` |
| `CollectionCard(o)` | 收藏册卡（2 列；点阵 + 收益；`data-locked` 灰化；可带红点） | `tone, name, dots[], rewards[{kind,value}], locked, redDot` |
| `PassCard(o)` | 绿框通行证卡（标题 + 勾选权益列表 + 金 CTA） | `tier, title, perks[], ctaLabel, onCta` |
| `RaceTrack(o)` | 蛇形节点轨（`data-dir` 换向，节点 `data-active`）+ 白色 CTA | `title, sub, chip, nodes[{value,label,active}], ctaLabel, onCta` |
| `InventorySheet(o)` | 物品弹层（`data-open`）+ 图标/标题/明细行 + 操作按钮（可禁用） | `open, title, lines[], actions[{label,disabled,onClick}]` |

## 4.1 扩展式任务页规则（2.8.5，必须按此实现）

- **形态**：任务页 = 顶部分类（子 tab + 胶囊）+ 物品卡 + 一列**分组卡片**（对照参考 `11_tasks_full.png` 510×6411 长图：15 个分组，每组一张卡）。
- **折叠态（默认）**：卡片只显示标题行 + chevron（`∨`）+ 可选描述 + 前 `maxRows`（默认 2）条任务行；若还有更多行，行区底部渐隐（`data-clipped="1"`）并出现「+N」按钮（N = 未显示行数）。
- **展开态**：显示全部行，chevron 旋转为 `∧`（`data-expanded="1"`），「+N」消失，`aria-expanded="true"`。
- **可点区域**：标题行整行是 `<button>`（min-height 44px）；「+N」也是按钮（min-height 44px）；两处都触发同一个 `onToggle(next)`。
- **受控**：组件不持有状态，`expanded` 由调用方传入、`onToggle(next)` 回调后由调用方重渲染（demo：`state.taskExpanded[id]`）；`pages.tasks` 的 `onToggle(id, next)` 会带上分组 id。
- **列表内滚，页面不滚**：`.se-tasks` 自身 `overflow-y:auto`（隐藏滚动条），`.se-app` 仍是零滚动 shell；展开后列表变长只在任务页内部滚动，文档级 `scrollHeight` 不变。
- **反馈优先级**：展开/收起不弹 toast（不刷屏），不占里程碑通道；只有领取/前往等动作才走 `toasts.show`。
- **禁止**：把长任务列表平铺成固定行（无分组 / 无折叠）；折叠时用 `display:none` 藏整组（玩家看不到「还有内容」）；用 toast 提示「已展开」。

## 4.2 点击必须有反馈：不许有死控件（2.8.6）

- **交互元素必须是真 `<button>` 且有回调**：顶部子 tab（任务/挑战/好友）、分类胶囊、市场大 tab、稀有度筛选、GOOS 分段、PASS 三档、蛋页确认钮、顶栏相机、主页侧牌、任务行按钮、分组标题与「+N」——全部走 `on*` 回调。
- **切换类控件必须真的切状态**：切 tab / 切筛选 / 切档位后 `data-active` 与内容一起变（受控：调用方更新 state 后重渲染）；**禁止用 toast 代替状态切换**（点 tab 只弹「TAB 1」= 点击无效）。
- **无回调 = inert**：`StudioUI` 导出的组件与页面统一包一层 `inertable`——渲染时任何没有 click 回调的 `<button>` 自动加 `data-inert=1` + `aria-disabled=true`（CSS：半透明 + cursor default）。这样骨架里不会出现「看起来能点、点了没反应」的死控件，缺接线一眼可见。
- **自证**：真浏览器里逐个点顶部锚点/筛选/分段/档位，断言 `data-active` 与内容真的变了（Node 假 DOM 只能验结构，点击有效性要在浏览器里点一遍）。

## 5. 基础原语（2.8.3，仍在）

- `h(tag, props, ...children)`：`props = { class, id, text, attrs, style, on }`；文本一律 `textContent`，不拼 innerHTML。
- `components.Hero({ level, progress, rarity, art?, label? })` / `Grid({ cols, cells, onTap })` / `CTA({ label, sub?, disabled?, onClick })` / `TabBar({ tabs, active, onSelect })` / `StatChip({ kind, value })`。
- `createToasts({ root, milestoneRoot, duration, schedule? })` → `{ show(text, { priority: 0..3, duration }), activeInfo(), dispose() }`；`schedule` 可注入（测试用假时钟）。
- `fx.pulse(el)` / `fx.shake(el)` / `fx.floatText(container, '+12', x, y)`：尊重 `prefers-reduced-motion`。
- `probe()` → `{ version, elements, visible, treeHash, geomHash, styleHash }`（与 `scripts/probe-skeleton.js` 完全一致）。
- `audit({ root?, minTap? })` → `{ ok, issues:[{code:'scroll-x'|'scroll-y'|'tap-target', detail}], overflowX, overflowY, tapChecked }`。

## 6. 为什么它能让「像参考」变便宜

- **骨架先对**：`.se-app` 是零滚动 app shell（`100dvh` + 安全区 + `overflow:hidden`），`.se-main` 弹性填满；DUCK 派生页面直接给出「顶栏 + 主区 + 5 tab 底栏」和「主页 / 蛋页 / 市场 / 任务 / 收藏 / PASS / RACE / GOOS」的骨架布局，不再从表格起步。
- **token 化皮肤**：颜色/圆角/间距/阴影/字号全走 `--se-*`（色值已对齐 DUCK 采样）；改皮肤只改 `:root`，不会散落魔法值。
- **反馈有秩序**：`createToasts` 是**优先级队列 + 双通道**——普通 toast 走 `.se-toast-layer`，里程碑走 `.se-milestone-layer`（独立节点，互不覆盖）；高优先级抢占低优先级时，被抢占的消息回队列头不丢。直接落实 `quality-gates.md` §11「同一展示通道多处写入必须验共存」。
- **自证可测**：`StudioUI.probe()` 与 `scripts/probe-skeleton.js` **同算法同输出**（selftest 校验一致），可直接喂给 `g6-fidelity` / `skeleton-hash`；`StudioUI.audit()` 返回零滚动与 44px 热区问题清单。

## 7. 用法骨架

```js
const UI = StudioUI, H = UI.h;
const toasts = UI.createToasts({
  root: document.getElementById('toastLayer'),
  milestoneRoot: document.getElementById('milestoneLayer'),
});

function view(state) {
  const page = state.tab === 2 ? UI.pages.home({
      level: state.level, rarity: state.rarity, value: state.value,
      bubble: state.feedHint, dots: state.dots, badge: state.badge,
      progress: state.progress, pills: state.pills,
      labels: { pass: '通行证', daily: '每日', race: '竞速' },   // 占位标签必须换成自己的文案
      onFeed: () => dispatch({ type: 'FEED' }),
    })
    : state.tab === 1 ? UI.pages.eggs({ cells: state.cells, onTap: onTapEgg, autoLabel: '自动合并' })
    : state.tab === 0 ? UI.pages.market({ filters: state.filters, activeFilter: state.filter, card: state.card, countdown: state.countdown })
    : state.tab === 3 ? UI.pages.goos({ segs: state.segs, title: state.goosTitle, pill: state.pill, cost: state.cost, ctaLabel: '获取' })
    : UI.pages.tasks({ itemsTitle: '我的物品 (27)', slots: state.slots, rows: state.rows });

  return H('div', { class: 'se-app' },
    UI.components.DuckTopBar({ player: state.player, group: state.group, corn: state.corn, stars: state.stars }),
    H('main', { class: 'se-main' }, page),
    UI.components.DuckTabBar({ tabs: state.tabs, active: state.tab, onSelect: onTab }));
}
UI.render(appRoot, view(state));          // 状态变 → 重渲染
toasts.show('+12', { priority: 1 });      // 普通反馈
toasts.show('Lv.4', { priority: 3 });     // 里程碑 → 走独立通道
```

## 8. Toast 优先级规则（必须按此实现，别在业务里另写一套）

| priority | 用途 | 通道 | 行为 |
|---|---|---|---|
| 0 | 低（背景提示） | toast | 有空位才显示，可被更高优先级抢占 |
| 1 | 普通（+12 / 短提示） | toast | FIFO；被高优先级抢占时**回队列头**，不丢 |
| 2 | 高（错误 / 重要） | toast | 抢占 ≤1；被 ≥2 排在后面；`data-priority="2"` 金色描边 |
| 3 | 里程碑（升级 / 达成） | **milestone 独立通道** | 不与 toast 共用节点，互不覆盖；时长独立（默认 2600ms） |

禁止：同一时刻把里程碑写进 toast 节点；高优先级被低优先级覆盖；删除低优先级消息（除非显式 `dispose`）。

## 9. 规则（用这个底座时）

1. **骨架级差距优先用页面/组件重排**：参考是「大立绘卡 + 点阵 + 网格 + 底 tab + 厚 CTA」，直接用对应 `pages.*` 或 `DuckHero` / `EggGrid` / `DuckTabBar`，不要继续给表格加圆角。若用户硬约束禁止新增 DOM，先按 `reference-alignment.md` §5 停手出冲突表交用户裁决。
2. **零文案自解释**：组件不内置说明文字；界面靠结构 / 形状 / 数字 / 高亮表达「下一步点哪、点了得到什么」。不要为了「讲清楚」往 UI 里塞教程文案。
3. **占位标签必须替换**：`PASS` / `DUCKS` / `CONFIRM` 等来自参考的结构标签只作默认值，交付版本要换成自有文案（通过 `labels` / `tabs` / `subtabs` / `confirm` 等入参）；占位立绘（`.se-duck-silhouette` / `.se-art-blob`）要换成自有美术资源。
4. **token 单一真源**：颜色 / 圆角 / 间距只写 `--se-*`；新增语义色先加 token 再引用，不写魔法值。
5. **改完必须自证**：`StudioUI.audit()` 返回 `ok:true`（零滚动 + 热区 ≥44）；改动前后各调一次 `StudioUI.probe()` 存 JSON，交 `g6-fidelity.mjs --skeleton-before/--skeleton-after` 判是否只是换皮；`g6-fidelity --ref/--impl` 仍需同视口真截图。
6. **它不是游戏引擎**：不管物理、渲染循环、存档、经济、平台 API（那些归 `architecture.md` / `economy.md` / `platform-apis.md`）；也不替代 QA 签发。

## 10. 与门禁的接线

```bash
# 浏览器里：page.evaluate(() => StudioUI.probe()) 存成 before/after.probe.json
node scripts/g6-fidelity.mjs --claim alignment \
  --ref ref-home.png --impl impl-home.png \
  --skeleton-before before.probe.json --skeleton-after after.probe.json \
  --anchor anchor.md --parity prd.md --gap gap.md --out g6-report.json
```

`StudioUI.probe()` 与 `probe-skeleton.js` 输出逐字段一致（selftest 有对照断言）；`StudioUI.audit()` 可写进项目自己的 `npm test` 或 `studio-gate` manifest 作为一道门禁（非零退出）。

## 11. 自测覆盖（`scripts/selftest.mjs`，49 项）

ui-kit 相关 17 项（27~43）：基础原语 DOM/事件、toast 抢占/回队列/里程碑独立通道、audit 抓溢出与小热区、`probe()` 与 `probe-skeleton.js` 全等、CSS token/双通道/demo 接线、**DUCK 派生 8 项**——`pages.home`（hero 卡/标签/气泡/点阵/胶囊/侧牌）、`pages.eggs`（25 格 + 稀有度/状态 + 点击选中）、`pages.market`（大 tab/筛选/卡片/倒计时）、`pages.tasks`（子 tab 红点/4 槽/任务行进度与完成态）、`pages.collections`（4 收藏家/2 列卡/点阵/收益/锁定）、`pages.pass/race/goos` + `InventorySheet`（tier/节点轨/分段/弹层与禁用按钮）、`DuckTabBar` 5 tab（标签/色调/角标/选中）、demo 8 屏接线与 token 存在性、**扩展式任务页 4 项**——`TaskGroup` 折叠态（前 `maxRows` 行 / `data-clipped` / 「+N」/ `aria-expanded=false`）、展开态（全部行 / chevron 翻转 / 无「+N」）、溢出边界（行数 ≤ `maxRows` 无「+N」）、标题行与「+N」都触发 `onToggle(next)`、`pages.tasks` 分组渲染与 `onToggle(id,next)` 透传 + 旧 `rows` 入参兼容、demo 任务屏 `taskGroups()`/`taskExpanded` 与 CSS accordion 规则存在性。

**点击有效性 5 项（44~48）**：无回调按钮标 `data-inert=1` + `aria-disabled=true`（有回调则无 inert 且可点）、`pages.tasks` 子 tab 切到挑战榜/好友骨架（行数/分隔/奖章行/好友列）、分类胶囊可点并按 `tag` 过滤分组（`activePill=0` 不过滤）、`pages.pass` tier / `pages.goos` seg / `pages.eggs` 确认钮均可点触发回调、demo 接线文本检查（12 个 `on*` 回调 + 不再用 toast 代替切 tab）。

**真实页面竖切 1 项（49）**：`pages.home` 透传 `art`（真实 `<img>` 进 `.se-duck-art`）与 `levelLabel` / `rarityLabel`（中文本地化标签），不传时回退 `LVL n` + 英文大写稀有度；CSS 含 `.se-duck-art img` 尺寸规则。
