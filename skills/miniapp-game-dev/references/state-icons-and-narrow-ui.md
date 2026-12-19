# 状态图标与窄屏 UI 审计

适用：图鉴等级、季相、锁定态、货币、任务角标等「一个状态要一眼看懂」的界面。
核心原则：**文字 + 形状 + 颜色三重表达；颜色有单一真源；窄屏用真实 `scrollWidth` 证明不溢出。**

---

## 1. 为什么优先内联 SVG

- 零额外请求：单文件小游戏不能再为几个图标增加 HTTP 请求。
- 跨端一致：Telegram / 微信 / 浏览器不会像 emoji 那样各端字形不同。
- 体积小：几枚 24×24 symbol 通常只增加 1–3KB gzip。
- 可审计：`id`、`data-*`、`fill` 都能被脚本静态解析。

不要用生成图做 14–30px 的状态图标：缩放糊、体积大、状态色难统一。
也不要只靠 emoji：不同平台字重、颜色、基线都不可控。

---

## 2. 状态三重表达

| 通道 | 作用 | 例子 |
|---|---|---|
| 文字 | 色弱/暗色/审计通道 | `亲和 Lv3`、`夏·繁叶` |
| 形状 | 不依赖颜色也能分级 | 单星盾 / 双星盾 / 皇冠 / 宝石 / 星芒环 |
| 颜色 | 快速扫视 | 铜 / 银 / 金 / 紫 / 光；春绿 / 夏深绿 / 秋黄 / 冬蓝 |

实现要求：

1. 颜色只从单一真源取，不在 UI 里再写一套。
   - 亲和等级色：图标 symbol 内固定，UI 用 `data-affinity-level` 对齐。
   - 季相色：直接绑定 `SEASONS.tint`，不要在 CSS 里重复写十六进制。
2. 每张卡/每个状态都有可读探针：
   ```html
   <div data-beast="3" data-affinity-level="3">
     <svg class="v2-aff-badge" data-aff-badge="3"><use href="#i-aff-3"/></svg>
     <small class="v2-aff-line"><span>亲和 Lv3</span><span class="v2-aff-found"> · 已发现</span></small>
   </div>
   ```
3. 文字是业务真值，不能被状态后缀挤成省略号。
   - 等级文字 `flex: 0 0 auto`；
   - 「已发现/未发现」可省略；
   - 极窄屏可隐藏状态后缀，但不能隐藏等级。

---

## 3. 代码骨架

### 3.1 Sprite

```html
<svg class="icon-sprite" aria-hidden="true">
  <symbol id="i-aff-1" viewBox="0 0 24 24">...</symbol>
  <symbol id="i-aff-5" viewBox="0 0 24 24">...</symbol>
  <symbol id="i-season-spring" viewBox="0 0 24 24">...</symbol>
  <symbol id="i-season-winter" viewBox="0 0 24 24">...</symbol>
</svg>
```

### 3.2 UI 映射

```js
function affinityBadge(af) {
  const lv = Math.max(1, Math.min(5, Math.round(Number(af) || 1)));
  return `<svg class="v2-aff-badge" data-aff-badge="${lv}" aria-hidden="true"><use href="#i-aff-${lv}"/></svg>`;
}

function seasonIcon(id) {
  return `<svg class="v2-season-icon" data-season-icon="${id}" aria-hidden="true"><use href="#i-season-${id}"/></svg>`;
}
```

### 3.3 单行等级

```css
.v2-aff-line { display: flex; align-items: center; white-space: nowrap; }
.v2-aff-line > span:not(.v2-aff-found) { flex: 0 0 auto; }
.v2-aff-line > .v2-aff-found { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 10px; }
```

---

## 4. 320 窄屏检查清单

1. 两列网格必须写 `repeat(2, minmax(0, 1fr))`，不要写 `repeat(2, 1fr)`。
   - `1fr` 的默认 `min-width:auto` 会被按钮文字的最短内容撑宽。
2. 卡片文字容器必须有 `min-width: 0`。
3. 按钮允许折行：`white-space: normal; overflow-wrap: anywhere;`。
4. 主状态文字不能被截断；可截断的只能是辅助状态后缀。
5. 卡片底边必须 ≤ 底栏顶边：
   ```js
   card.getBoundingClientRect().bottom <= tabs.getBoundingClientRect().top
   ```
6. 内容区下滑不可靠时（Telegram `disableVerticalSwipes`），压缩头部/卡片，让核心内容首屏可见，不要假设玩家能滑。
7. 量三层宽度，不要只看文档：
   - `document.documentElement.scrollWidth <= clientWidth`
   - `sheet.scrollWidth <= sheet.clientWidth`
   - `grid.scrollWidth <= grid.clientWidth`
   - 每张卡 `right <= viewportWidth`

---

## 5. 假溢出陷阱

### 5.1 `::before` 热区外扩

```css
.btn::before { content: ''; position: absolute; inset: -6px; }
```

这会把按钮的 `scrollWidth` 撑大 6px，看起来像卡片横向溢出。
若按钮本身已经 ≥44px 且满宽，应关掉这层外扩：

```css
.v2-garden-card .btn.primary::before { inset: 0; }
```

### 5.2 不能只看 `getBoundingClientRect()`

`rect.width` 是布局宽度，不包含溢出内容。
必须同时看 `scrollWidth` / `clientWidth`，否则「卡片看起来在屏内，文字已经顶出去」查不到。

### 5.3 CSS 顺序

同优先级规则靠后者生效。窄屏压缩规则必须放在基础规则之后；若放在前面，会被后面的 `.v2-hero`、`.v2-codex-card` 等覆盖。

---

## 6. 审计脚本契约

一个状态图标门禁至少包含：

| 编号 | 断言 |
|---|---|
| A1 | N 枚 symbol 齐全，id 与业务枚举一一对应 |
| A2 | 主色互不相同；若绑定单一真源，逐项比对 |
| A3 | 形状结构互不相同（path/circle 计数或路径特征） |
| A4 | UI 使用 `#i-xxx-${id}` 映射，且有 `data-*` 探针与文字通道 |
| B1 | 初始状态图标/高亮正确 |
| B2 | 跨状态切换后图标/高亮同步 |
| B3 | 升级/操作后即时同步（不是写死装饰） |
| B4 | 320 窄屏不横向溢出，核心文字不被截断，卡片不压底栏 |
| B5 | 全程零 `pageerror` |
| N1–N4 | 删 symbol、改映射、改单行 CSS、改 `minmax`/压缩锚点，必须非零退出 |

负面测试是门禁的一部分：全程绿灯但没有负面测试，等于没检查。

---

## 7. 真实案例（2026-12-05）

### I-07 亲和等级徽章

- 5 枚 symbol：铜单星盾 / 银双星盾 / 金皇冠 / 紫宝石 / 光星芒环。
- 主色：`#b08d6a / #adb8bd / #d4af5c / #9b86b8 / #f5e9b0`。
- 抓出并修掉：
  - 「已发现」折成两行 → `white-space: nowrap`；
  - 拆两段后等级被省略 → 等级 `flex: 0 0 auto`；
  - 320 网格被按钮撑到 366>288 → `minmax(0,1fr)` + 按钮折行 + 压缩卡片。
- 门禁：13/13；六卡底边 363 ≤ 底栏顶 430。

### I-08 季相图标

- 4 枚 symbol：春芽 / 夏竹 / 秋叶 / 冬雪；主色绑定 `SEASONS.tint`。
- 主图标 + 四季刻度条随 `gardenLv` 切换，当前季相高亮。
- 320 假溢出：`.btn::before{inset:-6px}` 把灵圃卡片撑到 294>288 → `inset:0`。
- 门禁：12/12；Lv1→6→11→16 图标与高亮均同步。

---

## 8. 交付口径

- `audit:xxx` 全绿只证明该状态图标契约通过，不等于整包 done，更不等于可上线。
- QA 构建（`dist-qa`）用于审计，生产构建（`dist`）用于发布；两者都要过单文件守卫。
- 改完 UI 必须真截图看 390 与 320 两档；数据断言查不到「文字折行/视觉截断」。
- 部署是独立动作；没有用户明确授权，不要因为本地全绿就上传。
