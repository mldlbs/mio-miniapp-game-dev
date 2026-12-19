# 多人游戏架构：P2P 信令 + 本地权威 + 事件广播

> ⚠️ **适用边界：本文是可选分支**。绝大多数小游戏是单人游戏，默认用 `architecture.md` 的状态架构即可。**只有用户明确要求同房互动/竞速/对战时才读本文**，不要把 P2P、信令、成员管理等复杂度带进单人游戏。
>
> 多人场景核心教训：信令 `msg` 漏接 `case 'signal'` 会导致房间在线但 P2P linked=0。

---

## 设计边界

**刻意不做的事**：
- 不做共享棋盘写冲突（CRDT 留给下一阶段）
- 不做服务端判定/反作弊（本地权威）
- 不做服务端排行榜（只广播公开战绩）

**做的事**：
- 各自棋盘本地权威
- 经信令广播公开事件（战绩、赠礼）
- 同房间多人可看到彼此进度

---

## 1. 信令对接（最容易踩的坑）

### 正确接法

```js
// 信令消息处理
mesh.onMessage((msg) => {
  switch (msg.t) {  // 或 msg.type / msg.k，取决于你的协议
    case 'signal':
      mesh.handleSignal(msg.from, msg.data);  // 必须！
      break;
    case 'members':
      updateMembers(msg.peers);
      break;
    case 'ctrl':
      handleCtrl(msg);
      break;
  }
});
```

### 踩过的坑

```js
// ❌ 漏接 signal 分支
mesh.onMessage((msg) => {
  switch (msg.t) {
    case 'members': updateMembers(msg.peers); break;
    case 'ctrl': handleCtrl(msg); break;
    // 没有 case 'signal'！
  }
});
// 结果：房间显示在线，但 P2P linked 永远是 0
// 信令消息到达后没人处理，DataChannel 永远建不起来
```

**排查方法**：在 `onMessage` 里加 `console.log('[mesh] msg', msg.t)`，看有没有 `signal` 类型消息被丢弃。

---

## 2. 成员管理

### 正确判「有没有其他人」

```js
// members 只存对端，不含自己
function hasPeers() {
  return mesh.members.size < 1;  // ❌ 这永远 true（size < 1 = size == 0）
  // 正确：
  return mesh.members.size >= 1;  // 至少有一个对端
}
// 或者反过来判断「是否只有自己」：
function isAlone() {
  return mesh.members.size < 1;  // 没有对端 = 只有自己
}
```

**踩过的坑**：赠礼按钮禁用条件误写 `members.size <= 1`，但 members 只存对端（不含自己），所以 `size <= 1` 在只有 1 个对端时就禁用了——应该是 `size < 1`。

---

## 3. 事件广播

只广播公开信息，不广播棋盘状态：

```js
// 广播战绩
function broadcastProgress() {
  mesh.broadcast({
    t: 'ctrl',
    k: 'g-state',
    data: {
      name: myName,
      score: state.score,
      level: state.maxLevel,
      moves: state.moves,
    }
  });
}

// 赠礼
function sendGift(targetPeer) {
  if (mesh.members.size < 1) return;  // 没人不能送
  if (state.wallet.bamboo < 1) return;  // 没钱不能送
  dispatch({ type: 'spend', amount: 1 });
  mesh.send(targetPeer, {
    t: 'ctrl',
    k: 'g-gift',
    data: { from: myName, item: 'bamboo' }
  });
}
```

### 收到广播后的处理

```js
function handleCtrl(msg) {
  if (msg.k === 'g-state') {
    rivals.set(msg.data.name, msg.data);
    renderRivals();
  } else if (msg.k === 'g-gift') {
    dispatch({ type: 'receive', item: msg.data.item });
    showGiftEffect(msg.data.from);
  }
}
```

---

## 4. 本地权威原则

每个玩家的棋盘状态完全由自己的 reducer 管理，不接收外部写操作：

```
玩家 A 的棋盘          玩家 B 的棋盘
  state_A               state_B
  reducer_A             reducer_B
     │                     │
     └─── broadcast ────→  │
     │                     │
     ←── broadcast ────────┘
```

**不做什么**：
- 不把棋盘 state 发给对方
- 不让对方修改自己的 state
- 不做"谁先合成到 Lv6"的服务端判定（客户端各自判定，广播结果）

**做什么**：
- 只广播公开战绩（分数、最高等级、步数）
- 只广播赠礼事件
- 各自本地判定胜负，广播结果（可能双方都宣布胜利，这是可接受的）

---

## 5. P2P 连接质量

### 丢包链路

链路固有约 20% 丢包（运营商层面，代码无解）。设计上：
- 不做实时同步（回合制或异步广播）
- 广播消息幂等（重复收到不重复处理）
- 关键事件（赠礼）有确认机制或容忍丢失

### linked 状态检查

```js
// 检查 P2P 是否真正建立
function checkConnection() {
  const status = {
    roomOnline: mesh.connected,      // 信令服务器在线
    peers: mesh.members.size,         // 对端数量
    linked: mesh.dataChannelReady,    // DataChannel 真正建立
  };
  // roomOnline=true 但 linked=false = 信令没接对
  return status;
}
```

---

## 6. 房间入口设计

```js
// 从大堂进入游戏房间
function enterGameRoom(roomName) {
  const params = new URLSearchParams({
    room: roomName,
    // 透传身份参数
    name: myName,
    hash: tgHash,
  });
  location.href = `/merge.html?${params}`;
}

// 大堂入口按钮
function renderLobbyButton() {
  const btn = document.createElement('button');
  btn.textContent = '用本房间玩合灵';
  btn.onclick = () => enterGameRoom(currentRoom);
}
```

---

## 7. 多人游戏测试

### 双开冒烟

用两个 Chrome 实例（或两个 profile）：

```js
// 测试清单
const SMOKE_TESTS = [
  ['两人进同一房间，各自棋盘可操作', true],
  ['A 合成后 B 能看到 A 的战绩更新', true],
  ['A 给 B 赠礼，B 收到并显示', true],
  ['A 刷新页面，存档仍在', true],
  ['B 离开，A 的对手列表更新', true],
  ['无异常 console 报错', true],
];
```

### 信令连通性验证

```js
// HUD 显示信令状态
function renderHUD() {
  const el = document.getElementById('signal-status');
  el.textContent = mesh.dataChannelReady ? '信令在线' : '连接中...';
  el.className = mesh.dataChannelReady ? 'online' : 'connecting';
}
```
