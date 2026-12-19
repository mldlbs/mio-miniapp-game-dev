# 架构：状态、场景、主循环、存档

目标：**任何时刻的状态都能被序列化、复现、断言**。
下面是一套在单文件 H5 / 小程序 webview 里都跑得通的写法。

---

## 1. 数据形状

```js
const state = {
  v: 1,                       // 存档版本
  t: 0,                       // 逻辑时间（ms，累加固定步长）
  wallet: { coin: 0, gem: 0 },
  nodes: [],                  // 玩法对象：格子/角色/建筑，只放数据
  upgrades: { level: 1 },
  flags: {},                  // 一次性开关（教程、首充…）
  stats: { plays: 0, clicks: 0 },
  lastSeen: Date.now(),
};
```

规则：

1. **只放数据**。不要放 DOM 节点、函数、类实例、循环引用。
2. 容器里放 **id**，不要放对象引用（否则序列化会重复/丢引用）。
3. 所有"将来要改"的常量放 `config`，不进存档。

```js
const config = {
  cellCount: 25,
  regenMs: 4000,
  yieldPerClick: 3,
  upgrade: { cost0: 10, costGrowth: 2.0, yieldGrowth: 1.3 },
};
```

---

## 2. 单向数据流

```js
// intent: {type: 'collect', i: 3}
function reduce(state, intent) {
  switch (intent.type) {
    case 'collect': return collect(state, intent.i);
    case 'upgrade': return upgrade(state);
    case 'claimOffline': return claimOffline(state, intent.amount);
    default: return state;
  }
}

function dispatch(intent) {
  const before = state;
  state = reduce(state, intent);
  if (state !== before) {
    logEvent(intent.type, { ...intent });
    markDirty();
  }
  render();
}
```

- `reduce` 必须是**纯函数风格**：要么返回新对象，要么明确只改自己的字段（二选一，不要混）。
- 副作用（音效、动画、网络）放在 `dispatch` 之后，或在 reducer 里返回 `effects` 列表。

```js
// 带副作用的写法
const { state: s2, effects } = reduceWithEffects(state, intent);
state = s2;
effects.forEach(runEffect);   // playSound / vibrate / toast
render();
```

---

## 3. 场景栈（页面 + 弹窗）

```js
const scenes = [];        // [{name, data}]
function push(name, data = {}) { scenes.push({ name, data }); render(); }
function pop() { if (scenes.length > 1) scenes.pop(); render(); }
function top() { return scenes[scenes.length - 1]; }
```

渲染时**只画栈顶**（或栈顶 + 半透明遮罩）：

```js
function render() {
  const s = top();
  if (s.name === 'game') renderGame();
  else if (s.name === 'settings') { renderGame(); renderOverlay(settingsPanel(s.data)); }
}
```

要点：

- 弹窗也是场景 → 返回键/返回手势统一 `pop()`。
- **每个弹窗必须有出口**：X、返回、点遮罩。没有出口的弹窗是 bug。
- 弹窗不要覆盖底部导航（会让人以为卡死）。

---

## 4. 主循环：固定逻辑步长

```js
const STEP = 1000 / 60;
let acc = 0, last = performance.now();

function frame(now) {
  let dt = now - last;
  last = now;
  if (dt > 250) dt = 250;          // 切后台回来不要一次补几百秒
  acc += dt;
  while (acc >= STEP) {
    step(STEP / 1000);             // 逻辑：秒
    acc -= STEP;
  }
  render();                        // 渲染可以用插值
  requestAnimationFrame(frame);
}
```

`step(dt)` 里只做与时间有关的事：

```js
function step(dt) {
  state.t += dt * 1000;
  // 冷却用绝对时间戳，不要在这里减计时器
  // 自动产出在这里结算（按 dt 累加，掉帧不影响总量）
  const gain = state.autoYieldPerSec * dt;
  state.wallet.coin += gain;
  state._autoAcc = (state._autoAcc || 0) + gain;
  if (state._autoAcc >= 1) {         // 攒够整数再写事件，避免刷屏
    logEvent('auto_income', { amount: Math.floor(state._autoAcc) });
    state._autoAcc -= Math.floor(state._autoAcc);
  }
}
```

**切后台的处理**（很重要）：

```js
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    save(true);                      // 强制写
    state.lastSeen = Date.now();
  } else {
    applyOffline();                  // 回来结算离线
    last = performance.now();        // 重置帧时间，避免一次补太多
    acc = 0;
  }
});
```

---

## 5. 存档：节流 + 迁移 + 校验

```js
const SAVE_KEY = 'game.v1';
let dirty = false, saveTimer = 0;

function markDirty() { dirty = true; }

function save(force = false) {
  if (!dirty && !force) return;
  clearTimeout(saveTimer);
  const doSave = () => {
    state.lastSeen = Date.now();
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    dirty = false;
  };
  if (force) doSave();
  else saveTimer = setTimeout(doSave, 800);   // 800ms 节流
}

// 每 3 秒兜底一次
setInterval(() => save(), 3000);
```

迁移：

```js
const MIGRATIONS = {
  1: (s) => ({ ...s, v: 2, upgrades: { level: s.level || 1 } }),
  2: (s) => ({ ...s, v: 3, nodes: (s.cells || []).map(c => ({ ...c })) }),
};

function load() {
  let raw;
  try { raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); }
  catch { raw = null; }
  if (!raw) return freshState();
  let s = raw;
  while (s.v < CURRENT_V) {
    const m = MIGRATIONS[s.v];
    if (!m) { s = freshState(); break; }   // 迁移不了：新档（可保留货币）
    s = m(s);
  }
  return s;
}
```

要点：

- 迁移函数**只加字段、不改语义**；改语义要另开新版本。
- 迁移失败要能降级：保留货币/已购内容，其余重置。
- 云存档冲突：比 `lastSeen` + 校验和，让玩家选，别静默覆盖。

---

## 6. 离线收益

```js
const MAX_OFFLINE_MS = 8 * 3600 * 1000;
const OFFLINE_RATE = 0.5;

function applyOffline() {
  const raw = Date.now() - (state.lastSeen || Date.now());
  if (raw <= 0) { logEvent('clock_rollback', { raw }); return; }
  const ms = Math.min(raw, MAX_OFFLINE_MS);
  const gain = state.autoYieldPerSec * (ms / 1000) * OFFLINE_RATE;
  if (gain <= 0) return;
  push('offline', { ms, gain });   // 弹窗让玩家领
  logEvent('offline_ready', { ms, gain });
}
```

- 必须**打折 + 上限**，否则玩家挂机不玩。
- 领取要有弹窗（有仪式感），不要静默入账。
- 时间回拨（`raw < 0`）→ 不发放 + 记事件。

---

## 7. 事件流

```js
const EVENTS = [];
function logEvent(action, payload = {}) {
  const e = { ts: Date.now(), action, ...payload };
  EVENTS.push(e);
  if (EVENTS.length > 500) EVENTS.shift();
  if (window.__debug) console.log('[ev]', e);
}
```

用途：

- 排查"这个奖励为什么没到账"（比截图有用）；
- 做留存/漏斗分析（上报关键 action）；
- 复现 bug（带 seed + 事件序列）。

---

## 8. 调试模式

```js
const DEBUG = new URLSearchParams(location.search).has('debug');
window.__debug = {
  snapshot: () => JSON.parse(JSON.stringify(state)),
  events: () => EVENTS.slice(),
  counts: () => ({ ready: state.nodes.filter(n => n.readyAt <= Date.now()).length }),
  seed: (s) => { rng = mulberry32(s); },
};
if (DEBUG) drawHitboxes();   // 把可点区域描出来
```

---

## 9. 目录拆分（超过 3000 行时）

```
src/
  main.js          // 入口：load → render → loop
  config.js        // 常量（不进存档）
  state.js         // 初始 state + 迁移
  reduce.js        // 所有 intent
  render/
    game.js
    overlays.js
  platform.js      // login/pay/ad/share/save
  ui/              // 按钮、弹窗、飘字、格式化
  utils/           // rng、format、throttle
```
