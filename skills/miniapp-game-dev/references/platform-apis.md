# 平台接入：微信小游戏 / Telegram mini-app / H5

目标：业务代码只调 `platform.js`，换平台只改一个文件。

```js
// platform.js —— 统一接口
export const P = {
  ready: () => {},                 // 初始化（登录前）
  login: async () => ({ uid, token }),
  pay: async (sku) => ({ ok, orderId }),
  ad: async (placement) => ({ ok, rewarded }),
  share: async (payload) => ({ ok }),
  save: async (data) => {},
  load: async () => data,
  haptic: (type) => {},
};
```

---

## 1. 微信小游戏

### 1.1 初始化与登录

```js
// game.js（入口）
wx.onShow(() => { /* 从后台回来 */ });
wx.login({
  success: ({ code }) => {
    // 把 code 发到自己服务器换 openid + session_key
    wx.request({ url: 'https://api.example.com/login', method: 'POST',
                 data: { code }, success: (r) => setToken(r.data.token) });
  },
  fail: () => showOfflineMode(),
});
```

- `code` 只能换一次，且 5 分钟有效；服务器换 openid，**不要**在客户端拼 openid。
- 拿不到登录态要有离线模式（本地存档），不要白屏。

### 1.2 激励视频（必须预加载 + 兜底）

```js
let ad = null;
function initAd() {
  if (!wx.createRewardedVideoAd) return;
  ad = wx.createRewardedVideoAd({ adUnitId: 'adunit-xxxx' });
  ad.onError((e) => { logEvent('ad_error', e); });
  ad.load().catch(() => {});
}

async function showRewarded(placement) {
  if (!ad) return { ok: false, rewarded: false };
  try {
    await ad.show();
  } catch {
    try { await ad.load(); await ad.show(); }
    catch { return { ok: false, rewarded: false }; }   // 调用方给兜底奖励
  }
  return new Promise((resolve) => {
    const onClose = (res) => {
      ad.offClose(onClose);
      resolve({ ok: true, rewarded: res && res.isEnded === true });
    };
    ad.onClose(onClose);
  });
}
```

**兜底原则**：广告失败也要推进流程（给提示或给小额奖励），绝不能卡在"看广告"。

### 1.3 存档

```js
wx.setStorage({ key: 'save', data: JSON.stringify(state) });
wx.getStorage({ key: 'save', success: (r) => { /* JSON.parse */ } });
// 更大数据 / 跨设备：wx.cloud 或自建后端
```

### 1.4 分享

```js
wx.shareAppMessage({
  title: '我在玩…',
  imageUrl: 'https://cdn.example.com/share.png',   // 5:4，建议 500×400
  query: 'from=share&uid=123',
});
```

- 默认截图分享效果很差，一定要自定义图。
- `query` 里带来源，用于统计与邀请奖励。

---

## 2. Telegram mini-app

### 2.1 初始化

```html
<script src="https://telegram.org/js/telegram-web-app.js"></script>
<script>
Telegram.WebApp.ready();
Telegram.WebApp.expand();                 // 全屏
const initData = Telegram.WebApp.initData; // 必须发给服务端校验
</script>
```

服务端校验（Node 示例）：

```js
import crypto from 'node:crypto';
function verify(initData, botToken) {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  params.delete('hash');
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calc = crypto.createHmac('sha256', secret).update(dataCheckString).digest('hex');
  return calc === hash;
}
```

- **绝不相信客户端传来的 user id**，必须校验 `hash`。
- `initData` 有时效（一般 24h），过期要求重新打开。

### 2.2 触感与主题

```js
Telegram.WebApp.HapticFeedback.impactOccurred('light');
Telegram.WebApp.setHeaderColor('#12111a');
Telegram.WebApp.BackButton.show();
Telegram.WebApp.BackButton.onClick(() => pop());
```

### 2.3 云存档

```js
Telegram.WebApp.CloudStorage.setItem('save', JSON.stringify(state), (err, ok) => {});
Telegram.WebApp.CloudStorage.getItem('save', (err, value) => {});
```

限制：单 key ≤ 4096 字节，总计 ≤ 1024 个 key。大存档放后端。

### 2.4 路由：**绝对不要碰 `location.hash`**

这是 Telegram mini-app 最容易埋的雷。启动链接长这样：

```
https://example.com/app?tgWebAppStartParam=xxx#tgWebAppData=query_id%3D...%26hash%3D...
```

`tgWebAppData`（服务端校验用的 `initData`）就放在 **hash** 里。所以：

| 做法 | 后果 |
|---|---|
| 用 `location.hash = '#/scene'` 做路由 | 直接覆盖掉 `tgWebAppData`，鉴权数据丢失，服务端校验必挂 |
| 用 `?scene=xxx` + `history.pushState` | 不动 hash，鉴权数据完好，支持返回 |
| 用 `history.replaceState` 改 query | 同上，但会污染「首次进入参数」的语义，谨慎 |

```js
// ✅ 场景路由
const url = new URL(location.href);
url.searchParams.set('scene', 'garden');
history.pushState({ scene: 'garden' }, '', url);   // 不产生 hash 变化

// ❌ 会清空 tgWebAppData
location.hash = '#garden';
```

配套三条：

1. **读 `initData` 优先用 SDK**（`Telegram.WebApp.initData`），需要自己解析 hash 时记得它是一段
   URL-encoded 的 query string，不是裸 JSON。
2. **`[hidden]` 面板必须真的 `display:none`**。多面板（主界面/场景/图鉴）共存时，
   靠 `hidden` 属性切换，CSS 里要显式写 `.panel[hidden]{display:none}` 防止被 flex/grid 规则覆盖——
   否则隐藏面板继续占高度，把零滚动顶破（见 `ui-layout.md` §11）。
3. **层级要定档，不要临时调**：底栏 > 场景面板 > 新手引导，写死 z-index 常量。
   临时加 `z-index: 999` 是后续「弹窗被底栏盖住」的源头。
4. **BotFather 菜单链接不要带 `?start=`**：菜单项直接指向目标页面 + 自己的 query 参数
   （如 `https://example.com/merge.html?room=lobby`），别和平台保留参数混用。

---

## 3. 独立 H5

- 存档：`localStorage`（≤ 5MB）；更大用 IndexedDB（`idb-keyval`）。
- 分享：`navigator.share({ title, text, url })`，不支持时复制链接。
- 音频自动播放被拦：首次 `pointerdown` 时 `audioContext.resume()`。
- 防刷新丢失：`beforeunload` / `pagehide` 强制存一次。

---

## 4. 跨平台注意

| 问题 | 处理 |
|---|---|
| 安全区 | `env(safe-area-inset-*)`；微信内也有刘海 |
| 键盘弹起 | 输入框用 `position: fixed` + `visualViewport` 监听，否则布局跳动 |
| 音频 | 首次交互后解锁；切后台暂停 |
| 字体 | 系统字体优先，别加载大字体文件 |
| 时间 | 一律 `Date.now()`；服务器时间用于对账 |
| 网络 | 所有请求带超时 + 重试 1 次；失败要有离线路径 |
| 分享图 | 5:4（微信）/ 1:1（Telegram），提前准备 |

---

## 5. 上线前的平台检查

**微信**

- [ ] 类目与资质匹配（游戏类目需版号/备案，按当前政策）
- [ ] 隐私协议 + 用户信息授权弹窗
- [ ] 广告位已创建并填进配置
- [ ] 分享图与文案
- [ ] 体验版真机跑一遍（iOS + Android）

**Telegram**

- [ ] HTTPS + 有效证书
- [ ] `initData` 服务端校验
- [ ] 深色/浅色主题都正常
- [ ] 返回按钮行为正确

**H5**

- [ ] 首屏 < 1MB，LCP < 2.5s
- [ ] 移动端 100dvh 不溢出
- [ ] 分享链接可预览（og:title/og:image）
