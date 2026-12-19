# 美术管线：从 AI 生图到游戏内可用资产

> **核心教训**：ImageGen 的 `transparent` 参数会失效，改用纯白底生成 + 色度键扣图。

---

## 完整链路

```
ImageGen 纯白底生成
  → 验背景纯度（纯白 255）
  → 色度键扣白底（阈值 245/12）
  → PNG colorType=6 透明通道
  → 缩放到目标尺寸（角色 180×180，图标 44-64px）
  → WebP 压缩（角色 q80，底图 q45@720w）
  → base64 内联进单文件 HTML
```

---

## 1. ImageGen 生成

**关键参数**：
- 背景：**纯白底 #FFFFFF**，不要用 `transparent`（会失效或出渐变残留）
- 模式：`opaque` + 提示词强制 "pure white background, exactly white"
- 风格：水彩笔触、圆润 Q 版、低饱和

**提示词模板**（角色/灵兽）：
```
[角色名]，[描述]，水彩风格，圆润可爱，低饱和莫兰迪色调，
pure white background exactly #FFFFFF，居中构图，全身可见，
no shadow，no gradient on background
```

**验证背景纯度**：
```js
// 读取像素，确认背景区域 RGB 全部 253-255
const bg = ctx.getImageData(0, 0, w, 1).data;
// 如果有渐变，色度键会扣不干净
```

---

## 2. 色度键扣白底

```js
// Node.js + canvas
const BG_BRIGHT = 245;  // RGB 任一通道 >= 245 视为背景
const BG_SAT = 12;      // 饱和度 <= 12 视为背景（低饱和的近白色）

function chromaKey(img) {
  const out = ctx.createImageData(w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const [r, g, b] = [img.data[i], img.data[i+1], img.data[i+2]];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    if (max >= BG_BRIGHT && sat <= BG_SAT) {
      out.data[i+3] = 0;  // 透明
    } else {
      out.data[i] = r; out.data[i+1] = g; out.data[i+2] = b;
      out.data[i+3] = 255;
    }
  }
  return out;
}
```

**验证扣图质量**：
- 透明像素占比 50-80%（说明扣掉了大部分背景）
- 44px 缩图后轮廓清晰可辨
- 边缘无白线残留（此尺寸下不可见即达标）

---

## 3. WebP 压缩

| 资产类型 | 尺寸 | 质量 | 体积 |
|---|---|---|---|
| 角色/灵兽 | 180×180 | q80 | 8-15KB |
| 底图/棋盘背景 | 720w | q45 | 15-17KB |
| Logo | 128×128 | q80 | 4-8KB |
| 分享卡 | 1200×630 | 不压缩 | 由渲染器生成 |

**为什么底图用 q45**：JPEG 底图 base64 后 gzip 压不动（141KB → gzip 几乎不缩），转 WebP q45 720w 后 15-17KB，肉眼看不出差别，**单文件 HTML 从 145KB gzip 降到 75KB gzip**。

---

## 4. base64 内联

```js
// 把 WebP 读成 base64 ES 模块
import fs from 'fs';
const data = fs.readFileSync('beast-lv1.webp');
const b64 = data.toString('base64');
// 写成 JS 模块
fs.writeFileSync('beast-data.js',
  `export const BEASTS = { lv1: "data:image/webp;base64,${b64}", ... };`
);
```

单文件构建时，Vite 会把 base64 内联进 HTML，最终一个 HTML 文件包含所有图片。

**体积预算**：
- 角色图 6 只 × 12KB ≈ 72KB（base64 后 ~96KB）
- 底图 2 张 × 16KB ≈ 32KB（base64 后 ~43KB）
- 总增量 ~140KB raw / ~80KB gzip，单文件 HTML 控制在 100KB gzip 以内

---

## 5. 分享卡（零积分方案）

ImageGen 对中文支持差（会乱码）。分享卡用 **headless Chrome 渲染 HTML** 合成：

```js
// 用代码生成 1200×630 的 HTML，真六只 WebP + 中文标题
const html = `<div style="width:1200px;height:630px;background:...">
  <h1>竹林合灵</h1>
  <img src="data:image/webp;base64,${lv1}" />
  ...
</div>`;
// headless Chrome 截图
await page.setContent(html);
await page.screenshot({ path: 'share-card.png' });
```

**优点**：零 ImageGen 积分、中文不乱码、布局精确可控。

---

## 6. CSS/SVG 态（不生图的动效）

不是所有视觉表现都需要位图。以下用 CSS/SVG 实现：

| 元素 | 实现 |
|---|---|
| 等级色条 | CSS `linear-gradient` + CSS 变量 `--l1`~`--l6` |
| 飘字 | CSS `@keyframes` 向上飘 + opacity 淡出 |
| 赠礼光效 | CSS `.gift` class + `box-shadow` 脉冲 |
| 胜利庆祝 | CSS `.win` class + `transform` 缩放弹跳 |
| 按下态 | CSS `:active` + `transform: scale(0.94)` |
| 引导层 | 半透明遮罩 + `pointer-events: none`（否则挡拇指区按钮） |
| 灵兽图标 | 内联 SVG `<symbol>` sprite（7 个 symbol，`<use>` 引用） |

---

## 7. 美术风格圣经（配色量化）

**莫兰迪五色示例**（罗小黑风格）：

| 色 | HEX | 用途 | S | V |
|---|---|---|---|---|
| 竹绿 | #7E9B86 | 主色/竹丛/植被 | 0.21 | 0.61 |
| 雾蓝 | #A8C4CC | 溪水/天空 | 0.17 | 0.80 |
| 米白 | #E0DAC9 | 地面/卡片底 | 0.07 | 0.88 |
| 暖棕 | #BFA98F | 木桥/卵石 | 0.27 | 0.75 |
| 雾紫 | #ADA6BE | 远景/阴影 | 0.11 | 0.75 |

**量化区间**：S 0.10-0.32 / V 0.55-0.88（HSV）。超出区间 = 风格偏移。

**自查方法**：
```js
// 用 Chrome canvas 读像素统计
const stats = { s: [], v: [] };
for (let i = 0; i < data.length; i += 4) {
  const [h, s, v] = rgb2hsv(data[i], data[i+1], data[i+2]);
  stats.s.push(s); stats.v.push(v);
}
// 检查过曝（V>0.95）和死黑（V<0.05）比例
const overexposed = stats.v.filter(v => v > 0.95).length / stats.v.length;
```

---

## 8. 真浏览器验收

不要只靠构建通过。用 headless Chrome + CDP 注入测试存档：

```js
// 注入 6 级测试档，断言灵兽图片全部加载
await page.evaluate(() => {
  window.__debug.seed(42);
  window.__debug.loadSave(TEST_SAVE_6LEVELS);
});
// 断言
const imgs = await page.locator('.beast-img').all();
for (const img of imgs) {
  await expect(img).toHaveJSProperty('naturalWidth', { not: 0 });
}
// 明暗双主题截图
await page.screenshot({ path: 'merge-light.png' });
await page.evaluate(() => document.documentElement.classList.add('dark'));
await page.screenshot({ path: 'merge-dark.png' });
```

**关键断言**：
- 25 格全渲染
- 6 只灵兽 `<img>` 全部 `naturalWidth > 0`
- board-bg 命中
- console 零异常
- 明暗双主题各截图
