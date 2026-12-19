---
name: miniapp-game-dev
description: 小程序 / 小游戏（H5、微信小游戏、Telegram mini-app）从 0 到上线的完整开发方法，含可直接运行的骨架、状态架构、经济数值表、竖屏布局规范、平台 API 代码、测试与上线清单，并含九角色多 Agent 研发工作室的协作、质量门禁与 Benchmark 体系。用户提到 小游戏 / 小程序 / miniapp / H5 游戏 / 休闲游戏 / 放置 / 合成 / 卡牌 / 跑酷 / 塔防 / 多 Agent 游戏研发 时使用。
---

# 小程序 / 小游戏开发

一句话：**玩法可以简单，状态必须明确。**
明确的状态让玩家看得懂，也让测试、脚本、未来的你都能验证它。

本 skill 服务两种模式：
- **单 Agent / 个人开发**：按 §2 五阶段 + §4 八步顺序，用单人方法论。
- **多 Agent 团队协作**（竹林合灵游戏研发工作室）：按 §17 八阶段 + 七级门禁（G0~G6），主理人调度 8 个成员，QA 独立签发。

本 skill 的结构：

```
SKILL.md                       ← 你正在读：流程、决策、验收
references/process-flow.md     ← 五阶段流程门控 + WBS 任务分解（单 Agent）
references/architecture.md     ← 状态/场景/主循环/存档，含完整代码
references/economy.md          ← 游戏内经济：数值公式 + 20 级实算表 + 投放/回收设计
references/monetization.md     ← 商业化变现：Stars 结算规则 + 变现漏斗 + 定价 + 支付合规门禁
references/economy-migration.md ← 改增长参数时的存档迁移：产出等价映射 + 部署竞态
references/doc-governance.md   ← 设计文档治理：机器差集审计 + 一致性 + 执行产物不伪造
references/ui-layout.md        ← 竖屏栅格、安全区、点击热区、动效、空态
references/state-icons-and-narrow-ui.md ← 状态图标：文字+形状+颜色、内联 SVG、320 窄屏防溢出与审计
references/art-pipeline.md     ← AI 生图→色度键扣图→WebP→base64 内联
references/multiplayer.md      ← P2P 信令对接 + 本地权威 + 事件广播
references/platform-apis.md    ← 微信/Telegram/H5 的登录支付广告存档代码
references/testing.md          ← 不变量、快照接口、事件流、Playwright 冒烟
references/deploy-sop.md       ← 单文件构建 + Cloudflare + 部署 + 回滚 + 环境坑
references/studio-workflow.md  ← 【团队】八阶段 SOP + 任务状态机 + 结构化任务契约 + 四期路线
references/quality-gates.md    ← 【团队】七级门禁 G0~G6 + 游戏专项指标 + 独立验证 + 负面测试
references/reference-alignment.md ← 【团队】参考对齐与差距清单：参考锚定 / 骨架级 vs 皮肤级 / 换皮判定 / 目标>约束冲突升级 / parity 表 / G6 体验与保真门禁
references/studio-collaboration.md ← 【团队】五种协作机制 + 唯一事实源 + 调度铁律 + 任务/推理解耦
references/studio-benchmark.md ← 【团队】B01~B05 能力基准 + 研发效能看板 + 先审计再动手
references/rigor-modes.md      ← 【团队】流程重量档位（minimal/standard/full）+ 正交的 automation 三模式 + 三条不可降红线（MIT，来源见 THIRD_PARTY.md）
references/tooling.md          ← 【工具】可执行门禁：g6-fidelity（G6 主门禁）/ probe-skeleton + skeleton-hash（换皮检测）/ workline-lock（单写者+构建锁+md5 封存）/ selftest（74 项正反自测）
references/thirdparty/level-design.md      ← 【能力】关卡：真实度量→灰盒→房间图→节奏与可达性检查（Apache-2.0，来源见 THIRD_PARTY.md）
references/thirdparty/game-feel.md         ← 【能力】手感：trauma 震动/命中停顿/挤压回弹 + 反馈通道断言（Apache-2.0）
references/thirdparty/create-game-assets.md ← 【能力】美术：风格圣经/资产清单/栅格 QA/许可记账（Apache-2.0）
references/thirdparty/balance-check.md     ← 【能力】平衡：四域检查 + `NOT ASSESSED` 判据（MIT）
assets/skeleton.html           ← 能直接打开就玩的完整骨架（含离线收益/升级/调试）
assets/ui-kit/                 ← 【起步引擎】ui-kit.css（--se-* DUCK 采样 token + 零滚动 shell + 基础原语 + DUCK 派生 8 页骨架样式）+ ui-kit.js（StudioUI：基础原语 + 16 个 DUCK 派生组件（含 TaskGroup 扩展式分组）+ pages.{home,eggs,market,tasks(含挑战/好友子页),collections,pass,race,goos} + Toast 优先级双通道/fx/probe/audit）+ demo.html（8 屏）
scripts/                       ← 可执行门禁（零依赖 Node）：g6-fidelity.mjs / probe-skeleton.js / skeleton-hash.mjs / workline-lock.mjs / studio-gate.mjs（约束引擎 runner）/ selftest.mjs
```

> `references/thirdparty/` 是**引入的外部能力**，每份都带 `source` / `license` / `fetched` 与「移植说明」；
> 台账与许可义务见插件根目录 `THIRD_PARTY.md`。这些是「怎么做」，本项目的门禁是「怎么判」，两者不可互相替代。

---

## 1. 开工前：三个决定 + 一张纸

### 1.1 平台

| 平台 | 入口 | 关键 API | 注意 |
|---|---|---|---|
| 微信小游戏 | 微信内 | `wx.login` `wx.createRewardedVideoAd` `wx.setStorage` | 需类目资质；虚拟支付受限 |
| 微信小程序 webview | 微信内 H5 | 同上（部分经 `jweixin`） | 体验略差，审核宽松 |
| Telegram mini-app | Telegram | `Telegram.WebApp.initData` `CloudStorage` `Stars` | 需 HTTPS；`initData` 必须校验 |
| 独立 H5 | 浏览器 | localStorage / IndexedDB / 自建后端 | 分发最难，适合 Demo |

**先写 `platform.js` 适配层**，业务只调 `login/pay/ad/share/saveCloud`。
换平台时只改这一个文件，而不是满项目搜 `wx.`。

### 1.2 一句话玩法

模板：`<谁> 在 <限制> 下，通过 <操作> 获得 <成长>`。

- ✅ "一只鸭子，在 5×5 棋盘上用合并腾出空间，升级后繁殖更多鸭子"
- ❌ "一个很好玩的养成游戏"

写不出来 = 还没想清楚，先别写代码。

### 1.3 第一分钟

打开后 30 秒内必须发生：**一次操作 → 一次可见收益 → 一次"再来一次"的诱惑**。
如果前 30 秒是教程轮播，留存会崩。教程要"做中学"（高亮 + 手指动画 + 只允许下一步）。

**可理解性优先于教程**（2.7.0 用户裁决）：「玩不明白」是游戏设计问题，不是引导问题，也不是术语问题——**游戏没有文案也照样能玩明白**。先做**去文案测试**：把文案全部拿掉，玩家仍看得懂「下一步能做什么、做了会得到什么、现在卡在哪」；过不了就改结构/布局/反馈（把玩法收敛、把信息放到对象上、把收益亮出来），不是加教程轮播或说明文字。详见 `references/quality-gates.md` §13。

### 1.4 一张纸（写进 README 再动手）

```
核心动词：点击 / 拖拽 / 合成 / 放置
一次循环：___ 秒
产出：___/分钟（初始）
消耗点：升级、槽位、加速、门票
第一次升级：需要 ___ 秒
第一次"卡住"：___ 分钟（要在这里给一个爽点）
```

---

## 2. 五阶段流程门控（先设计后实现，不可跳）

> 实战中反复出现「先写代码后补设计」导致返工。这套门控把设计真源和实现顺序锁死。

```
① 概念  →  ② GDD  →  ③ 技术设计  →  ④ 原型实现  →  ⑤ 验收发布
```

每阶段有产物和验收标准，**上一阶段未完成不得进入下一阶段**。详见 `references/process-flow.md`。

- **概念**：一句话玩法 + 核心节奏纸 + 美术风格圣经（配色 + S/V 量化区间）
- **GDD**：20 级实算表 + 关卡表 + 经济平衡 + 随机保底 + 美术需求清单
- **技术设计**：state 形状 + 文件结构 + platform.js 方案 + 存档策略 + 测试计划
- **原型实现**：按八步顺序（见下文 §3），美术管线并行
- **验收发布**：不变量 + 冒烟 + 真机 + 单文件部署 + WBS 逐条核验

**补齐流程**：如果已经先写了代码，必须补齐设计文档，标注「后补」，以 GDD/技术设计为唯一真源回头改代码。
后补后必须跑跨文档一致性审计（值/编号/引用/状态），并把规范章节映射成校验脚本——人工审计连续漏项是实战验证过的。
**规范覆盖完整 ≠ 文档逻辑自洽 ≠ 实现完成 ≠ 验收通过**，汇报时说清站在哪一层。详见 `references/doc-governance.md`。

---

## 3. 技术选型

| 规模 | 方案 | 判据 |
|---|---|---|
| 原型 / 一次性 / 玩法验证 | **单文件 `index.html`** | < 3000 行、无美术管线、无多人 |
| 中轻度（精灵动画、粒子） | Phaser 3 / PixiJS | 需要逐帧渲染、物理 |
| 中重度 / 长线 | Cocos Creator / Laya | 需要编辑器、多端发布、热更 |

单文件也能上线，但**从第一天就按模块写**（即使在一个文件里用注释分区），
超过 3000 行立刻拆 `src/{scenes,ui,data,platform,utils}` + esbuild 打包。

**通用工程规矩**

- 设计宽 `390`，等比缩放；`viewport-fit=cover` + `env(safe-area-inset-*)`。
- 时间：**绝对时间戳**。禁止 `setInterval` 累加计时（切后台必漂）。
- 随机：可注入种子的 PRNG（`mulberry32`），bug 可复现、可做回放。
- 输入：统一成"意图"（`intent = {type, payload}`），鼠标/触摸/键盘都映射到同一套。
- 渲染：`render(state)` 只读；不要在下标里改 state。
- 资源：首屏只加载首屏；图片图集化；音频首次交互后再解锁。

---

## 4. 开发顺序（每步都能独立验收）

1. **骨架**：一个格子能点、能加钱、能存档（`assets/skeleton.html` 就是这步的完成态）。
2. **核心循环**：加"升级"，让收益可见地变快。
3. **经济**：套 `references/economy.md` 的公式，算出前 10 分钟的节奏。
4. **布局**：套 `references/ui-layout.md` 的规范，把按钮放到拇指区。
5. **存档**：版本迁移 + 离线收益 + 时间回拨检测。
6. **平台**：接 `platform.js`（登录/广告/分享）。
7. **测试**：不变量 + 冒烟脚本（`references/testing.md`）。
8. **打磨**：音效、飘字、连击、空态、加载态。

> 每一步都把"验收标准"写下来（见 §7），否则会无限打磨第一步。

---

## 5. 状态与主循环（摘要，完整代码见 references/architecture.md）

```
输入 → intent → reducer → state → render
                        ↘ events（分析/存档/排障）
```

- `state` 必须可 JSON 序列化（只放数据，不放 DOM/函数/循环引用）。
- 场景用**栈**：`push(scene)` / `pop()`；弹窗也是场景，返回键 = pop。
- 固定步长逻辑（`1/60`）+ 累加器；渲染可以丢帧，结算不能丢。
- 所有"时间相关"都存**结束时间戳**，渲染时算剩余：

```js
// ✅
node.readyAt = Date.now() + 4000;
// ❌
node.timer -= dt;   // 切后台就停了
```

- 事件流：`{ts, action, ...}`，内存环形缓冲 500 条 + 关键事件上报。

---

## 6. 经济数值（摘要，20 级实算表见 references/economy.md）

三件事：**产出（source）— 消耗（sink）— 时间门（gate）**。

- 产出：`base × growth^(lv-1)`，growth `1.15–1.4`（休闲偏高，放置偏低）。
- 成本：`升级成本 ≈ 产出增量 × 回本时间`，回本时间从 2 分钟拉到 2 小时。
- **止损线**：任何无限投入都要有上限（单价上限 / 槽位上限 / 并行上限）。
- 随机：概率可见 + 保底（如 10 次必出）。
- 通胀：每加一种货币，就加一个只进不出的消耗点。
- 离线收益：回来给一笔（上限 8 小时），这是放置类的留存钩子。
- **多个加成源必须走加法统一引擎**：只有一个 `yieldBonuses()` 真源，`T = base + Σbonus`，各项各自 `round` 后相加，
  **禁止乘算**；UI 只展示分解、不重复入账；离线硬顶独立于加成。详见 `references/economy.md` §9。
- **负结果要留证**：审计得出「满级回本 41.66h > 8h 离线上限」这类结论时，保留 `FAILED` + 裁决理由，
  不要删掉它让文档好看。详见 `economy.md` §10。

自查：把"每分钟净收益"画出来，**由正转负的点就是流失点**。

**改参数不是调数字**：改 `yieldGrowth`/`costGrowth`/`gardenMax` 属于改语义，直接改会让老档产出暗降（实例 Lv8 −42.9%）。
必须升 `currentV` + 产出等价映射 `m = round(1 + (n-1)×ln(old)/ln(new))`，偏差 ≤10%，并防旧客户端把新档截断。
详见 `references/economy-migration.md`。

**两个「经济」别混**：本章是玩家的游戏内资源循环；「你的收入从哪来」是商业化变现，见 `references/monetization.md`（Telegram 数字商品只能用 Stars/XTR，无官方广告分成）。会算金币 ≠ 会算收入。

---

## 7. UI 规范（摘要，详细规则见 references/ui-layout.md）

- 一屏一个主操作；顶部货币栏、底部导航固定，不随内容滚动。
- 关键列表**全量可见**；放不下就分页 + 页码，不要惯性滚动。
- 可点目标 ≥ 44×44，间距 ≥ 8；主按钮在下 1/3 拇指区。
- 状态三重表达：**文字 + 形状 + 颜色**（暗色/色弱都不能失效）。
- 状态图标优先内联 SVG，不用 emoji/生成图；色值绑定单一真源（如 `SEASONS.tint`），UI 用 `data-*` 探针对齐。
- 320 窄屏必须量 `scrollWidth/clientWidth`：两列网格写 `minmax(0,1fr)`，主状态文字不可省略；注意 `.btn::before{inset:-6px}` 热区外扩会造成假横向溢出。详见 `references/state-icons-and-narrow-ui.md`。
- 数字：`1.2K / 3.4M` 缩写，精确值放详情；货币变化要有飘字。
- **零滚动条是硬约束**：根链路逐层 `overflow:hidden`，唯一可滚容器隐藏滚动条 + `overscroll-behavior:contain`。
  「首屏可见」≠「无滚动条」，布局/首屏/零滚动三条审计必须并跑；安全区回归只比「文案档位」，禁止用裸视口高度区间判。详见 `references/ui-layout.md` §11。
- **标题不要放进顶部胶囊带**：胶囊会盖住左上角。留空占位带（`aria-hidden`）+ 品牌标识挪到 hero 角落（absolute），净垂直占用 0；
  任何 `margin-top` / 额外顶部 padding 都会吃掉主内容余量，先算账再改。
- 文案禁词（单人产品禁「模式/房间/联机/重连/在线/竞速/胜负/排名/对手」等）由**一个脚本**持有，文档只引用不复写。详见 `ui-layout.md` §12。
- 动效 ≤ 250ms，禁止"必须等动画结束才能点"。
- 危险操作二次确认，确认按钮**不放在原按钮位置**。

---

## 8. 可测性契约（低成本，高回报）

1. 一张卡片只描述一个对象（别把别的对象的状态语渲染上来）。
2. 一个状态一个唯一短语（`可领取` / `冷却中` / `已满级`），禁止复用。
3. 数量直接写文本（`可领取 6`），不要只画图标。
4. 计时写绝对时间或"还剩 2h13m"，不要只画进度条。
5. 关键对象同时展示：名称 + 等级 + 价格/收益 + 状态。
6. 保持固定几何：导航/卡片区不随内容高度移动。
7. 每个弹层都有出口（X / 返回 / 点遮罩）。
8. `?debug=1` 显示坐标网格、热区、状态机、FPS。
9. 只读快照接口：

```js
window.__debug = {
  snapshot: () => JSON.parse(JSON.stringify(state)),
  counts: () => ({ claimable: state.nodes.filter(n => n.ready).length }),
  seed: (s) => { rng = mulberry32(s); },
};
```

10. 事件流落盘（或上报），排障时比截图有用。

---

## 9. 存档与反作弊

- 存档带 `v`，写迁移表 `migrate[v]`，逐级升级；迁移失败要能降级到"新档 + 保留货币"。
- 写入节流 1–2s，并在 `visibilitychange`/`pagehide` 强制写一次。
- 云存档冲突：按"最后写入 + 校验和"，给玩家二选一，别静默覆盖。
- 最低反作弊：时间回拨检测（`now < lastSeen` → 冻结离线收益）、数值上下界、
  关键结算尽量放服务端。
- 关键操作（花高级货币、重置）写事件，带前后余额。

---

## 10. 平台接入（代码见 references/platform-apis.md）

统一适配层：

```js
// platform.js
export const P = {
  login: () => {},        // 返回 {uid, token}
  pay: (sku) => {},       // 返回 {ok, orderId}
  ad: (placement) => {},  // 返回 {ok, rewarded}
  share: (payload) => {},
  save: (data) => {},
  load: () => {},
};
```

| 能力 | 微信小游戏 | Telegram | H5 |
|---|---|---|---|
| 用户 | `wx.login` → 后端换 openid | `initData` 服务端校验 | 自建/匿名 |
| 广告 | `wx.createRewardedVideoAd`（需预加载 + 失败兜底） | 平台广告位 | AdSense 等 |
| 支付 | 虚拟支付（资质） | Stars 发票 | 第三方 |
| 分享 | `onShareAppMessage` + 自定义图 | `switchInlineQuery` | Web Share API |
| 存档 | `wx.setStorage` / 云开发 | `CloudStorage` | localStorage / 后端 |

广告必做三件事：**预加载**、**onError 兜底**（不给广告也要给奖励或提示）、**频控**（同一广告位冷却）。

---

## 11. 测试与上线

**必测**（详细用例见 references/testing.md）：

- 冷启动 < 1.5s；375 宽不横向溢出；刘海屏不遮挡。
- 断网/弱网有提示；切后台回来计时正确、不重复结算。
- 存档/读档 3 次一致性；旧版本存档能迁移。
- 货币不为负；关键操作有确认；所有弹层有出口。
- 广告失败仍能继续玩（不能卡死）。

**冒烟脚本**（Playwright）：

```js
test('首屏可交互且能赚到第一笔钱', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#coin')).toHaveText('0');
  await page.locator('.cell.ready').first().click();
  await expect(page.locator('#coin')).not.toHaveText('0');
});
```

**上线清单**：见 `references/testing.md` 末尾的 checklist（含分享卡、隐私政策、权限申请）。

---

## 12. 常见坑（抽象版）

| 坑 | 症状 | 正确做法 |
|---|---|---|
| 坐标写死 | 换设备/缩放后全错位 | 相对布局 + 容器，不存绝对像素 |
| 列表滚动 | "第 N 个"失去意义 | 固定格数/分页；关键列表全量可见 |
| 只靠颜色区分状态 | 暗色皮肤/色弱下失效 | 文字 + 形状 + 颜色 |
| 两列网格写 `1fr` | 按钮最短内容把列撑宽，320 横向溢出 | `repeat(2, minmax(0,1fr))` + 按钮可折行 |
| 状态文字被省略 | 徽章+文字挤在一行，等级变「Lv...」 | 等级 `flex:0 0 auto`，辅助后缀才允许省略 |
| `::before` 热区外扩 | 卡片 `scrollWidth` 比 `clientWidth` 大 6px | 满宽按钮 `::before{inset:0}` |
| 卡片串味 | 把 A 的提示语印在 B 上 | 一张卡只描述一个对象 |
| 计时用 interval | 切后台漂移 | 存结束时间戳 |
| 弹层无出口 | 卡死 | 每个弹层都有 X / 返回 |
| 资源分配只看顺序 | 后面永远轮不到 | 每份留底 + 轮换 |
| 广告无兜底 | 加载失败就卡住 | onError 也推进流程 |
| 存档每帧写 | 掉帧/写坏 | 节流 + 强写时机 |
| 概率不透明 | 玩家不信、脚本没法验 | 显示概率与保底，写进事件流 |
| 回本用当前产出算 | 假报"超 8h 上限" | 用 `yield(lv+1)`，见 `economy.md` §1.3 |
| 改增长参数不迁档 | 老玩家产出暗降 43% | 升版本 + 产出等价映射，见 `economy-migration.md` |
| 迁移常量读新配置 | 映射静默失效 | 历史增长比硬编码 + 警示注释 |
| 审计脚本不做负面测试 | 全程绿灯但什么都没查 | 故意注入错误，必须非零退出 |
| 人工做文档差集 | 每轮都声称读全、每轮都漏项 | 机器逐节映射 + 动态核对规范章节数 |
| 夹具跨日日期写死 | "字段原样保留"假失败 | 用 `dailyKey(now)` 算，别写死字符串 |
| Chrome 随机端口撞黑名单 | `ERR_UNSAFE_PORT` 像产品挂了 | 端口分配器过滤屏蔽端口表 |
| 首屏审计绿就当无滚动 | 用户还能拖动整页 | 零滚动审计单跑，布局/首屏/零滚动三条并跑（`ui-layout.md` §11） |
| 安全区回归用视口高度区间 | 一改安全区红一片，越改越坏 | 只比「规范文案档位 vs 实际文案档位」 |
| 用 `addStyleTag` 验证自适应 | 注入样式 ≠ 构建产物，假绿 | 验证构建产物本身 |
| 标题塞进顶部胶囊带 | 被关闭按钮盖住，或吃掉内容余量 | 空占位带 + 品牌挪 hero 角落，净占用 0 |
| 用 `location.hash` 做路由 | Telegram `initData` 被冲掉，鉴权全挂 | `?scene=` + `pushState`（`platform-apis.md` §2.4） |
| 多加成各自乘算 | 数值爆炸、UI 分解与实发对不上 | 加法统一引擎（`economy.md` §9） |
| 对着生产 dist 跑 e2e | `__debug` 未注入，30s 超时 | 先 `build:qa`（`testing.md` §3.1） |
| 消毒/reducer 只写用例 | 单测全绿、真存档一进来就崩 | 固定种子 fuzz，实战抓过 3 个漏网缺陷（`testing.md` §3.2） |
| 靠「看到新样式」判线上版本 | 边缘缓存内看到的是旧版 | 源站两路 md5（`deploy-sop.md` §5.1） |
| 回滚点只记时间戳 | 三天后不知道回哪一版 | 台账记 md5，回滚后也取一次 md5 验收 |
| 门禁只报通过数 | 分不清「代码好」和「门禁松」 | 跑证伪测试，报变异抓到/存活（`quality-gates.md` §9） |

---

## 13. 美术管线（摘要，完整流程见 references/art-pipeline.md）

> **核心教训**：ImageGen 的 `transparent` 参数会失效，改用纯白底生成 + 色度键扣图。

```
ImageGen 纯白底 (#FFFFFF, opaque)
  → 验背景纯度（RGB 253-255）
  → 色度键扣白（阈值 BG_BRIGHT=245 / BG_SAT=12）
  → PNG colorType=6 透明通道
  → WebP 压缩（角色 180×180 q80，底图 720w q45）
  → base64 内联进单文件
```

- **纯白底是扣图成功前提**：提示词强制 "pure white background exactly #FFFFFF"，不用 transparent 参数。
- **底图转 WebP q45**：JPEG 底图 base64 后 gzip 压不动（141KB），转 WebP 720w q45 降到 15-17KB，单文件 HTML 145KB→75KB gzip。
- **分享卡零积分方案**：1200×630 用 headless Chrome 渲染 HTML 合成，避开 ImageGen 中文乱码。
- **CSS/SVG 态**：等级色条、飘字、赠礼光效、按下态、SVG sprite（7 symbol）用代码实现，不生图。
- **风格量化**：莫兰迪五色 S 0.10-0.32 / V 0.55-0.88，超区间即风格偏移；用 Chrome canvas 读像素统计过曝/死黑比例。

---

## 14. 多人游戏架构（可选分支，仅明确要求时查阅；完整代码见 references/multiplayer.md）

> **绝大多数小游戏是单人的，本章默认不适用**。只有用户明确要求同房互动/竞速/对战时才读这一章。单人游戏用 §5 状态架构即可，不要引入 P2P 信令、成员管理等无关复杂度。
>
> 多人场景核心教训：信令漏接 `case 'signal'` 会导致房间在线但 P2P linked=0。

- **本地权威**：各自棋盘由自己的 reducer 管理，不接收外部写操作；只经信令广播公开事件（战绩 `g-state`、赠礼 `g-gift`），不做共享棋盘写冲突（CRDT 留下一阶段）。
- **信令必接**：`case 'signal': mesh.handleSignal(msg.from, msg.data)`，否则 DataChannel 永远建不起来。排查：在 onMessage 里 log `msg.t` 看 signal 是否被丢弃。
- **成员判断**：`members` 只存对端（不含自己），判「有人」用 `size >= 1`，判「只有自己」用 `size < 1`；误写 `<= 1` 会在有 1 个对端时错误禁用功能。
- **丢包链路**：固有约 20% 丢包（运营商层面，代码无解），广播消息要幂等，关键事件容忍丢失或加确认。
- **HUD 状态**：区分「信令在线」（信令服务器连着）与「P2P linked」（DataChannel 真建立），前者 true 后者 false = 信令接错了。

---

## 15. 单文件构建与部署（摘要，完整 SOP 见 references/deploy-sop.md）

> **核心教训**：多文件构建在弱网链路丢包失败率翻倍。单文件 = 1 请求 = 最稳。

- **禁用 `npm run build`（多文件），只用 `npm run build:single`**。
- Windows/Git Bash 环境：`CODEBUDDY_SAFE_DELETE_ENABLED=0 SAFE_DELETE_ENABLED=0 npm run build:single`（绕过 safe-delete shim 拦 `fs.rmSync`）。
- **e2e 会污染 dist**：e2e 内部跑多文件 build，跑过 e2e 后上传前必须重新 `build:single` 并确认 index.html ~700KB / 单 script 标签。
- **四步发布**：npm test → build:single → 备份 dist.bak 后上传 → curl healthz + 真浏览器 HUD 确认。
- **Cloudflare 两开关**：① 关 HTTP/3（QUIC 丢包卡 30s）；② Cache Rule 主机名匹配 + Edge TTL 60s（免费版默认不缓存 HTML）。
- **隧道路由不在服务器改**：cloudflared 远程托管，在 Zero Trust → Tunnels → Public Hostname 配。
- **回滚**：ssh 上去 `rm -rf dist && mv dist.bak.<timestamp> dist`，静态文件替换不需重启。

---

## 16. 环境坑清单（Windows / Git Bash）

| 坑 | 症状 | 对策 |
|---|---|---|
| safe-delete shim | `fs.rmSync(dist)` 被拦 | `CODEBUDDY_SAFE_DELETE_ENABLED=0 SAFE_DELETE_ENABLED=0` 前缀 |
| python http.server 占句柄 | EBUSY: resource busy | 先停掉进程再构建 |
| bpy 装不上 | 官方源慢、镜像 502 | 用便携版 Blender exe 无头运行（如 `D:/work/tools/blender-*`）|
| e2e 污染 dist | 上传成多文件版 | 跑过 e2e 后重新 build:single |
| Chrome 禁用端口 | `net::ERR_UNSAFE_PORT` | 端口分配器过滤 Chromium 屏蔽表（如 1719），别只重跑碰运气 |
| Vite HMR 不生效 | 改文件没反应 | build + 静态服务验证 |
| 时间戳格式串 | `%Y%m%d%H%M` 被误判 | PowerShell: `Get-Date -Format yyyyMMddHHmm` |
| 找工具漏搜子目录 | 误判「本机没有 Blender」 | 搜工具要覆盖 `D:/work/tools` 等子目录 |

---

## 17. 多 Agent 研发工作室（竹林合灵，团队协作模式）

> 当任务涉及跨角色协作、独立验收、研发体系审计或「验证多 Agent 是否真的更强」时，走本章；单 Agent 直调仍用 §1~§16。

**一个研发指挥中心 + 专业 Agent 团队 + 独立质量验证系统**。不是多个 AI 各写各的代码，而是一个可持续交付游戏的虚拟工作室。当前问题往往不是单个 Agent 不够聪明，而是缺少约束、协调和验证 Agent 的生产体系。

**9 核心角色**：Director（主理人，编排）/ Product（PRD）/ Game Designer（GDD+数值）/ **Level Designer（结构/节奏/可达性）** / Architect（ADR+契约）/ Gameplay（实现）/ Art&Content（资源）/ QA（独立验证）/ Release（构建交付）。QA 不归属任何开发 Agent，主理人也不能绕过门禁。

**三目标**：设计能力（完整/合理/有趣/可落地）、研发能力（方案到代码/资源/构建）、交付能力（提供可重复验证的证据，而非自称完成）。

**快速索引**：
- 八阶段 SOP + 状态机 + 任务契约 + 四期路线 → `references/studio-workflow.md`
- 七级门禁 G0~G6 + 游戏专项指标 + 独立验证 + 负面测试 + **证伪测试（变异）** + 结论冲突不代签 + 真实运行三重伪装（假 SDK/坐标表/账本）+ 可理解性设计门禁 → `references/quality-gates.md`
- **参考对齐与差距清单**（参考锚定 / 骨架级 vs 皮肤级 / 换皮判定 / 目标>约束冲突升级 / parity 表 / G6 体验与保真 / 交付差距清单四问）→ `references/reference-alignment.md`
- **可执行门禁工具**（`scripts/studio-gate.mjs` 约束引擎统一入口、`g6-fidelity.mjs` G6 主门禁、`probe-skeleton.js`+`skeleton-hash.mjs` 换皮检测、`workline-lock.mjs` 单写者/构建锁/md5 封存、`selftest.mjs` 74 项正反自测）→ `references/tooling.md`。**提示词只能建议，脚本才能拦住**：报 G6 结论必须贴脚本输出，未跑脚本视为 BLOCKED；交付必须附 `studio-gate` 的 JSON 报告。
- **UI 起步引擎**（`assets/ui-kit/`：`--se-*` DUCK 采样 token + 零滚动 app shell + 基础原语 + **DUCK 派生 16 组件与 8 页面骨架** `pages.{home,eggs,market,tasks,collections,pass,race,goos}`（任务页为扩展式：`TaskGroup` 受控 accordion，折叠显示前 maxRows 行 + 「+N」，点开显示全部；顶部子 tab/分类胶囊/市场筛选/PASS 三档/GOOS 分段都可点并切状态；无回调按钮统一标 `data-inert`，不留死控件） + Toast 优先级队列与里程碑独立通道 + `StudioUI.probe()`/`audit()` 自证）→ `references/ui-kit.md`。骨架级差距优先用它重排，不要继续给表格加圆角；只抽结构/比例/token/交互骨架，参考的美术素材、叙事文案、经济数值不得照搬（占位标签与占位块必须替换）。
- 五种协作机制 + 唯一事实源 + 调度铁律 + 任务/推理解耦 + 收口四件套与调度故障处置（resume / 429 / 中断恢复）+ **工作线治理与产物单写者** → `references/studio-collaboration.md`
- B01~B05 能力基准 + 效能看板 + 先审计再动手 → `references/studio-benchmark.md`
- **流程重量档位** minimal/standard/full（默认 minimal）+ 正交 automation 三模式 + 单系统提级 → `references/rigor-modes.md`（**开工前定档**，三条红线任何档位不可降）
- 商业化变现：Stars 结算 + 变现漏斗 + 支付合规 → `references/monetization.md`（Product 设计 / QA 做 G5 门禁）
- **外部能力来源 + 许可台账** → 插件根目录 `THIRD_PARTY.md`（含「为什么只引这 5 份」的否决记录）

**十三条硬纪律**：
1. 开发者负责实现，验证者负责判断，**只有 QA 能签发验收**。
2. 每级门禁输出机器可读 `PASS / FAIL / BLOCKED`，禁止「基本完成」。
3. 状态由真实事件驱动，禁止 Agent 自行改成 ACCEPTED。
4. 所有跨成员信息流经主理人中转，成员不直连、主理人不代写。
5. 规范覆盖 / 文档自洽 / 实现完成 / 验收通过四层不可混淆。
6. **开工前定 rigor 档位**（默认 minimal），写进设计基线；档位只调证据详略，不调判定权与证伪纪律（详见 `references/rigor-modes.md` §3）。
7. **设计位先于执行位**：门禁全绿 ≠ 玩家体验正确；动玩家可见反馈前先问「玩家此刻看什么、与既有反馈谁优先」，同一节点多反馈必须验共存（详见 `quality-gates.md` §11）；判据陈旧按「加强而非放宽」修订，不得删断言换绿。
8. **可理解性是设计问题，不是引导/术语问题**：零文案自解释是硬判据（去文案测试）；过不了改结构/布局/反馈，不加教程（详见 `quality-gates.md` §13）。
9. **收口四件套**：代码落盘 ≠ 收口——新测试接进 `npm test`（精确清单）+ 门禁/夹具/锚点重锁 + 日志证据齐；中断恢复先实测源码状态；恢复暂停成员用 Agent `resume`，不用 SendMessage 唤醒（详见 `studio-collaboration.md` §8）。
10. **真证据三不认**：假 SDK 绿不认真机、坐标表绿不认画面对（看真实截图）、账本写入不认权威状态（资源真变才算功能）；验收期代码/产物变了，对最终产物重跑审计（详见 `quality-gates.md` §12、`testing.md` §3.4）。
11. **目标 > 约束**：用户硬约束（零新增 DOM/零新图/零滚动余量/冻结文案…）与用户目标（对齐参考/重做/缩小差距）冲突时必须停手，出「约束×目标」冲突表与选项交用户裁决；禁止用「合规」替代「达成」，禁止在约束内默默把重做降级成换皮（详见 `reference-alignment.md` §5）。
12. **体验与保真门禁（G6）+ 差距清单**：对齐/复刻/重做类任务必须并排真截图对比 + 骨架级/皮肤级判定 + parity 表；DOM 骨架不变只改色值/圆角/阴影 = 换皮，不得称对齐完成；过程门禁全绿不能抵消 G6 FAIL；任何交付必带差距清单四问，禁止只报门禁通过数/测试数/文档数当进度（详见 `reference-alignment.md` §7/§8）。
13. **纪律必须落到可执行脚本**：统一入口 `node scripts/studio-gate.mjs --manifest .studio-gates.json --out reports/gates.json`（缺必需门禁/超时/非零退出即 FAIL/BLOCKED，交付必附报告）；G6 跑 `node scripts/g6-fidelity.mjs --claim ...`（输出 verdict + 各 check + 指标，未跑脚本的 G6 结论视为 BLOCKED）；换皮判定用 `probe-skeleton.js` 采指纹 + `skeleton-hash.mjs` 比较；并行线用 `workline-lock.mjs` 登记单写者/拿构建锁/seal/verify；脚本改动必须跑 `node scripts/selftest.mjs`（73 项）且新增判定补反例；**脚本只能拒绝假完成，不能签发审美通过**（`aestheticSignoff: human-required`）（详见 `tooling.md`）。

**世界观真源**：Bibi 与 Bobo 是因自然灵气汇聚而生的妖精，不是普通聊天角色。所有玩法、成长、关系、世界扩展围绕此设定。

**先审计再动手**：先检查现有仓库与技术栈，做能力差距分析，再落地 Agent 契约，最后用 Benchmark 实测验证——没有证据的「升级」只是增加协作开销。

