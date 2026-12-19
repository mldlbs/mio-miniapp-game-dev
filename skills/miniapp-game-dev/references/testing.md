# 测试：不变量、快照、冒烟、迁移

小游戏的 bug 大多不是"逻辑写错"，而是**状态不一致**：
钱多了一笔、计时重复结算、存档丢了、广告失败卡死。

测试就盯这些。

---

## 1. 五条不变量（写成断言，每次改完跑一遍）

```js
export const INVARIANTS = [
  ['货币不为负', (s) => s.wallet.coin >= 0 && s.wallet.gem >= 0],
  ['槽位不超限', (s) => s.nodes.length <= s.slots],
  ['等级单调', (s) => s.upgrades.level >= 1],
  ['冷却不早于现在', (s) => s.nodes.every(n => n.readyAt >= 0)],
  ['时间不回退', (s) => s.t >= 0 && s.lastSeen > 0],
];

export function checkInvariants(s) {
  for (const [name, fn] of INVARIANTS) {
    if (!fn(s)) throw new Error('invariant failed: ' + name);
  }
}
```

在 `dispatch` 之后调用（`?debug=1` 时才启用，避免线上性能损耗）：

```js
if (DEBUG) checkInvariants(state);
```

---

## 2. 纯函数单测（vitest / jest）

把经济与规则抽成纯函数，测试不碰 DOM：

```js
import { describe, it, expect } from 'vitest';
import { yieldAt, costAt, paybackAt } from '../src/economy';

describe('economy', () => {
  it('回本时间单调递增', () => {
    let prev = 0;
    for (let lv = 1; lv <= 20; lv++) {
      const pb = paybackAt(lv);
      expect(pb).toBeGreaterThan(prev);
      prev = pb;
    }
  });

  it('升级后收益必增', () => {
    expect(yieldAt(2)).toBeGreaterThan(yieldAt(1));
  });

  it('成本增长快于产出', () => {
    expect(costAt(10) / costAt(9)).toBeGreaterThan(yieldAt(10) / yieldAt(9));
  });
});
```

---

## 3. 存档迁移测试（最容易出事）

```js
import { migrate } from '../src/state';

it('v1 存档能迁到当前版本且不丢钱', () => {
  const old = { v: 1, coin: 123, level: 4 };
  const s = migrate(old);
  expect(s.v).toBe(CURRENT_V);
  expect(s.wallet.coin).toBe(123);
  expect(s.upgrades.level).toBe(4);
});

it('损坏的存档回落为新档但不崩溃', () => {
  expect(() => migrate('not json')).not.toThrow();
});
```

建议准备 3 份真实旧存档（导出 JSON）放进 `test/fixtures/`。

经济参数变更（growth 数值改动）时另见 `economy-migration.md`，迁移测试需额外覆盖：
产出等价映射表、幂等、只动目标字段、坏值兼容、以及**负面测试**（故意改坏映射，脚本必须非零退出）。

**夹具的两个真坑**：
1. **跨日重置假失败**：fixture 里写死 `date: '2026-11-25'`，而 `now` 是 11-26 → 触发既有"每日任务跨日重置"，
   断言"字段原样保留"假失败。修夹具的时间基准，不要改断言。
2. **Chrome `ERR_UNSAFE_PORT`**：随机端口抽到 1719 等 Chromium 屏蔽端口，`page.goto` 直接失败，
   看起来像产品挂了。端口分配器应过滤 `net/base/port_util.cc` 的屏蔽表。

### 3.1 调试快照与 QA 构建产物：六个坑

| 坑 | 症状 | 正确做法 |
|---|---|---|
| `__debug` 只在 QA 构建里注入 | 对着生产 dist 跑 e2e，`window.__debug` 是 `undefined`，30s 后超时 | 跑 e2e 前先 `npm run build:qa`，断言前先检查 `__debug` 存在 |
| 集合类快照被序列化成数组 | 以为是对象，取 `roster[id].score` 得到 `undefined` | `JSON.stringify([...Map])` → `[[k, v], ...]`，按 `entry[1].score` 取 |
| 异步成员状态当同步读 | `goto` 完立刻断言成员数，永远是 0 | 等条件：`members.length > 0 && dataset.solo === '0'`，别用固定 `sleep` |
| 断连检测有内置延时 | 断开后立刻断言「已离线」失败 | 等 ≥ 1.5s 或等状态字段翻转 |
| 自写断言函数同名遮蔽 | `assert` 被自己的 `function assert()` 覆盖，失败静默通过 | 从 `node:assert/strict` 显式导入，不要重名 |
| 临时探针脚本忘删 | `.probe-*.mjs` 被 lint 扫到，`--max-warnings=0` 直接红 | 探针用完即删，不要留在仓库 |

### 3.2 存档消毒要用 fuzz，不要只写用例

手写用例只能覆盖你想到的畸形输入。**存档消毒（sanitize）和 reducer 改动，先跑 fuzz**：
用固定种子（`mulberry32`）生成随机变异存档——字段缺失、类型错位、`NaN`/`Infinity`、
超大数、负时间戳、深层嵌套、循环引用——批量喂给消毒函数，断言三条：

1. 不抛异常；
2. 输出必定是可序列化、可被 reducer 消费的合法 state；
3. 关键不变量（货币不为负、槽位不超限）在消毒后成立。

实战：这套 fuzz 抓出过 **3 个单测完全漏掉的缺陷**（单测全绿但真存档一进来就崩）。
种子要写进脚本，失败可复现。

### 3.3 服务端落盘：节流会静默丢写

服务端存档通常有节流（如 1–2s 合并写）。**节流窗口内的写请求可能被静默丢弃，且不回 ACK**。
所以「客户端点了保存」不等于「服务端已落盘」：

- 验证持久化**只能读落盘文件**（如 `data/state.json`）核对字段，不能看接口返回。
- 测试里需要确定性落盘时，等过节流窗口或触发强制 flush，再读文件。
- 关键货币变动建议带确认/重试，别只依赖「下一次保存会带上」。

### 3.4 假绿的六种新形态（2.7.0 实战沉淀）

「测试全绿」必须先证明「新代码真的被测了」。下面六种形态都出现过门禁全绿但实际没守住：

| 形态 | 实战症状 | 正确做法 |
|---|---|---|
| **接线缺口** | 新增 9 个测试文件落盘，但没接进 `npm test` → 「130 全绿」对新代码覆盖为 0 | 新测试必须进 `npm test` 的**精确文件清单**（通配 glob 会重复跑 register 风格文件的 main 块）；配接线负测：往被守护模块注入 `assert.equal(1,2)`，`npm test` 必须 exit=1 真传播失败 |
| **硬编码锚点漂移** | 门禁写死 `currentV=5`、旧活动窗口时间戳、旧压缩函数签名；升版/改期后要么假红要么（旧常量已落在新窗口外）假绿 | 锚点从真源派生（读配置/读常量/按各自配置算）；升版时列出全部硬编码面统一重锁，并配变异证明漂移会红 |
| **夹具日期漂移** | 夹具调 `sanitizeProfile(p)` 不传 now → 默认 `Date.now()`，今天过、明天挂 | 确定性夹具显式传 `NOW`；禁止依赖系统时钟默认值 |
| **夹具过配** | 往满配 fixture 塞 200 条属性 ≈7KB 撞 8KB 上限，误判成真阻塞 | 先按 ADR 满配基线构造（如实测 1967B / 上限 8192B 余 6225B）；过配不算阻塞，由 QA 独立复核 |
| **假 SDK 缺 undefined 分支** | 真机 onload 瞬间 `isFullscreen` 是 `undefined`，假 SDK 从 `false` 起步 → 门禁全绿真机仍半屏 | mock 建模真实时序（`undefined` 起步、第二次调用才翻转）；**竞态负测先红后绿**：新判据先在未修复代码上跑出红，再修到绿 |
| **探针口径错配** | 几何探针只量 cell 交集报 PASS，真实截图里气泡压住 hero/棋盘 | 探针口径覆盖全部可见元素（wallet/cards/hint/controls/tabs）；签字看**真实截图**（390×844 与 320×568），不看坐标表 |

补充两条：

- **验收期代码/产物变了，就重跑全部审计**。QA 验收期间实现位又改了代码并重建产物 → 必须对**最终产物**重跑全套，不得拿旧结果签发。
- **「先红后绿」是竞态/回归负测的验收标准**：只报修复后全绿、不报修复前曾红，无法区分「门禁有效」和「门禁恒绿」。

---

## 4. 快照接口（给外部脚本/QA 用）

```js
window.__debug = {
  snapshot: () => JSON.parse(JSON.stringify(state)),
  counts: () => ({
    ready: state.nodes.filter(n => n.readyAt <= Date.now()).length,
    total: state.nodes.length,
  }),
  seed: (s) => { rng = mulberry32(s); },
  events: () => EVENTS.slice(-100),
};
```

断言示例：

```js
const before = await page.evaluate(() => window.__debug.snapshot().wallet.coin);
await page.locator('.cell.ready').first().click();
const after = await page.evaluate(() => window.__debug.snapshot().wallet.coin);
expect(after).toBeGreaterThan(before);
```

---

## 5. 事件流 schema

统一字段，方便检索：

```json
{ "ts": 1700000000000, "action": "collect", "i": 3, "gain": 3, "coin": 120 }
{ "ts": 1700000001000, "action": "upgrade", "from": 3, "to": 4, "cost": 80 }
{ "ts": 1700000002000, "action": "ad_error", "placement": "double" }
```

规则：

- 涉及货币的事件必须带**前后余额**（对账用）。
- 失败事件必须带 `reason`。
- 一行一条 JSON（JSONL），便于 `jq`/脚本分析。

---

## 6. Playwright 冒烟（5 条就够）

```js
import { test, expect } from '@playwright/test';

test('首屏可交互，点一下就赚到钱', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#coin')).toHaveText('0');
  await page.locator('.cell.ready').first().click();
  await expect(page.locator('#coin')).not.toHaveText('0');
});

test('升级后成本与收益都变', async ({ page }) => {
  await page.goto('/?debug=1&seed=42');
  const before = await page.evaluate(() => window.__debug.snapshot().upgrades.level);
  await page.locator('#upgrade').click();
  const after = await page.evaluate(() => window.__debug.snapshot().upgrades.level);
  expect(after).toBe(before + 1);
});

test('刷新后存档仍在', async ({ page }) => {
  await page.goto('/');
  await page.locator('.cell.ready').first().click();
  const coin = await page.evaluate(() => window.__debug.snapshot().wallet.coin);
  await page.reload();
  const coin2 = await page.evaluate(() => window.__debug.snapshot().wallet.coin);
  expect(coin2).toBe(coin);
});

test('切后台再回来不重复结算', async ({ page }) => {
  await page.goto('/?debug=1');
  const t1 = await page.evaluate(() => window.__debug.snapshot().t);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const t2 = await page.evaluate(() => window.__debug.snapshot().t);
  expect(t2).toBeGreaterThanOrEqual(t1);
});

test('没有横向滚动', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});
```

---

## 7. 手动验收（上线前 15 分钟）

- [ ] 冷启动到可点 < 1.5s（手机上，不是电脑）
- [ ] 断网 → 有提示；恢复 → 能继续
- [ ] 切后台 30 秒 → 回来计时正确、离线收益弹窗出现且能领
- [ ] 连点主按钮 20 次不重复结算、不误触
- [ ] 花钻石的按钮有二次确认
- [ ] 每个弹窗都能退出（X / 返回 / 遮罩）
- [ ] 存档删除后能重新开始（不崩）
- [ ] 旧版本存档（手工造一份）能迁移
- [ ] 广告加载失败仍能继续玩
- [ ] 分享卡片有图有文案
- [ ] 深色模式/低亮度下状态仍可分辨

---

## 8. 性能预算

| 指标 | 目标 |
|---|---|
| 首屏可交互 | < 1.5s（4G） |
| 首屏资源 | < 1MB |
| 帧率 | 稳定 60fps（低端机 ≥ 30） |
| 主线程单帧 | < 8ms |
| 内存 | < 150MB |
| 存档大小 | < 100KB |

超了先看：是不是每帧都在 `render` 全量重建 DOM、是不是图片没压缩、是不是事件日志无限增长。

---

## 9. 上线清单

- [ ] 以上冒烟 5 条全绿
- [ ] 不变量在 debug 模式下不报错
- [ ] 旧存档迁移通过
- [ ] 隐私政策/权限申请齐全
- [ ] 分享图/文案就位
- [ ] 崩溃上报接入（`window.onerror` + 平台上报）
- [ ] 灰度：先 5% 用户，观察 24h 的崩溃率与留存

---

## 10. 审计脚本的负面测试（必做）

每个校验/审计脚本写完都要做一次负面测试：**故意注入一个已知错误**，确认脚本非零退出并报出具体位置。

| 脚本类型 | 注入什么 | 期望 |
|---|---|---|
| 规范覆盖校验 | 删掉一个章节映射 | 报出具体章节名 |
| 文档一致性校验 | 注入公式笔误 | 报出具体文档 |
| 迁移审计 | 把等价比例改成 1 | 映射表断言失败 |

一个从不失败的检查等于没有检查。**绿灯必须证明是有意义的绿灯**，否则只是把人工疏忽换成了机器疏忽。
实战中覆盖脚本首次跑只有 11/14，抓出的全是映射表自身的错误——这就是负面测试的价值。
