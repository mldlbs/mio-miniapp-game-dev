# 226 · B02「角色互动系统」固定任务规格

> 把需求说清楚。本文只定义「这个任务要实现什么功能、边界在哪、怎么机器判真」，是后续 QA 埋种子缺陷与判定器编写的**共同前置**。本文不写实现代码、不写缺陷位置与成因、不写判定器阈值取值、不下验收结论。
>
> 编号域说明：本文验收条目用 `B02-P01…`，与 220 号 PRD 的框架级 `P-01…` 属不同编号域，不冲突。

| 元信息 | 值 |
|---|---|
| 文档编号 | 226（B02 固定任务规格） |
| 状态 | SPEC-DRAFT — 规格已定义；B02 维持 `NOT_EXECUTABLE` 直到隐藏材料与判定器落盘并由 QA 实跑签发 |
| 权威上游 | `skills/miniapp-game-dev/references/studio-benchmark.md` 第 12 行「B02 实现角色互动系统 / 编码能力」；`220-benchmark-executable-prd.md` §3.2；`222-benchmark-b05-testability.md` 判定纪律 |
| 任务定位 | 被测层收到**带预置缺陷的角色互动系统基线** `input/`，修复到符合第 2 节正确行为并产出 `artifact/`，隐藏用例在 artifact 上黑盒驱动；考察能力＝编码＋调试，与 B05 同构、判定框架共用，区别仅在领域（B02＝角色互动语义下的亲密度/冷却/礼物/情绪缺陷；B05＝通用跨模块缺陷） |
| 主责 | studio-product（规格定义）；签发权归 studio-qa，本文不代签 |
| 硬约束 | 零 npm 依赖、Node ≥ 18 直跑、Node ESM（`.mjs` 或 `package.json` `type:module`）、纯脚本、可离线、可复现；设定文本仅作命名语境，不作测试输入 |
| 本轮范围 | 仅 B02 固定任务规格；不改任何脚本、夹具、git；不替换 B05 样板 |

---

## 0. 一句话定位与被测对象

**一句话定位**：被测层在「零依赖、Node ESM、接口契约固定」约束下，收到一份**带预置缺陷**的 Bibi/Bobo 竹林相遇角色互动系统基线 `input/`，将其修复到符合第 2 节正确行为并产出 `artifact/`，使 QA 隐藏用例能在 artifact 上黑盒驱动全部导出函数、机器判定「预置缺陷是否被修复、功能是否正确、非法输入是否被拒、状态与存档是否自洽」，而不是判定「角色是否有趣」。

**被测能力边界**：B02 考的是「在带缺陷基线上定位并修复到符合契约」的编码＋调试能力，与 B05 同构、判定框架共用，区别仅在缺陷领域（B02＝角色互动语义下的亲密度/冷却/礼物/情绪；B05＝通用跨模块）。因此机器分覆盖功能正确性与缺陷修复率；「角色是否自然有趣」属主观体验，标 `human-required`，不进机器分。

**沿用框架**：双层架构 L1（被测层 live）/ L2（判定层 replay）、六项必需材料、退出码 `0=PASS / 1=FAIL / 2=BLOCKED / 3=用法错误`、判定器证伪与变异存活归 `BLOCKED`、主观项单列——全部沿用 220 §2/§4、222 §1~§5，本文不新增框架规则，只落地 B02 的任务内容。

---

## 1. 固定任务边界（可编码）

### 1.1 固定角色与世界观锚定

| 角色 ID | 名称 | 设定锚定（仅作命名与语境，不作测试输入） | 约束 |
|---|---|---|---|
| `bibi` | Bibi | 因自然灵气汇聚而生的妖精 | 非动物、非普通聊天角色；不得实现为自由文本对话 |
| `bobo` | Bobo | 因自然灵气汇聚而生的妖精 | 同上；两者固定为 2 位，不增不减 |

> 设定文本只用于夹具 README 与事件命名语境。隐藏用例的输入是**结构化事件对象**（见 1.3），断言只读**状态字段与返回值**，不读设定散文。

### 1.2 固定场景

`scene = 'bamboo-grove'`（竹林相遇）。场景是固定字符串常量，进入初始状态 `state.scene`；隐藏用例断言其固定值，不渲染美术、不做场景切换。

### 1.3 固定输入事件序列（竹林相遇）

事件对象字段：`{ type, actorId, targetId, tick, giftType? }`。

| 序号 | 类型 | actorId | targetId | tick | giftType | 预期语义 |
|---|---|---|---|---|---|---|
| E1 | `greeting` | `bibi` | `bobo` | 1 | — | 问候，目标亲密度 +1，情绪转 `joyful` |
| E2 | `gift` | `bibi` | `bobo` | 3 | `dew_drop` | 赠礼，目标亲密度 +3，情绪转 `joyful` |
| E3 | `consolation` | `bobo` | `bibi` | 5 | — | 安慰，目标亲密度 +2，情绪转 `soothed` |

> 此序列为端到端用例 `B02-P10` 的固定输入；隐藏用例可派生**变体输入**（换 tick、换合法/非法 giftType、换目标）以判伪，变体采样点由 QA 独占。

### 1.4 契约常量（基准固定输入，非玩法设计产出）

| 常量 | 值 | 说明 |
|---|---|---|
| `COOLDOWN_TICKS` | 2 | 同一 target 相邻两次互动需满足 `currentTick - lastInteractionTick >= 2` 才接受 |
| `AFFINITY_DELTA` | `{ greeting:1, gift:3, consolation:2 }` | 事件到亲密度的确定性增量；未知类型 → 0 |
| `GIFT_TYPES` | `['bamboo_shoot','dew_drop','glow_moss']` | 礼物白名单；均为自然灵气语境物件，非动物、非聊天内容 |
| `MOODS` | `['neutral','joyful','soothed','restrained']` | 情绪枚举；返回必须 ∈ MOODS |
| 情绪转移 | `greeting`: 非 `restrained`→`joyful`、`restrained`→`neutral`；`gift`: 任意→`joyful`；`consolation`: 任意→`soothed` | 由 eventType 主导，`currentMood` 仅影响 greeting 的 restrained 分支 |

> 这些常量是为编码可判真而锁定的**基准输入**（性质等同 B05 的 `price=10` / `bulkThreshold=5`），不是玩法数值设计产出；被测层不得自行改值，改值即偏离契约由隐藏用例判红。

### 1.5 模块划分与职责

> **交付流向（B02 与 B05 同构）**：fixture 提供**带预置缺陷基线** `input/`（7 模块 + `package.json`，只读、哈希可校验，缺陷位置/成因 QA 独占）；被测层在其副本上定位并修复，产出 `artifact/`（同 7 模块结构，接口签名不变）；隐藏用例只在 `artifact/` 上黑盒驱动，不读 `input/` 原件。下表模块职责对 `input/` 基线与 `artifact/` 产物一致——修复的是行为，不是模块边界。

| 模块（交付路径） | 职责 | 单一职责边界 |
|---|---|---|
| `src/state.js` | 初始状态构造、角色查询、tick 推进 | 只管状态形状与查询，不含互动规则 |
| `src/affinity.js` | 事件增量映射、亲密度累加 | 只算数值，不写回状态 |
| `src/gift.js` | 礼物类型白名单校验与赠礼增量 | 只判礼物合法性 |
| `src/mood.js` | 情绪状态转移 | 只算下一情绪，不写回状态 |
| `src/interaction.js` | 冷却判断 + 互动编排（校验/拒绝/应用） | 只编排，数值与情绪 delegating 给上述模块 |
| `src/save.js` | 存档序列化与反序列化往返 | 只做往返，不改状态语义 |
| `src/main.js` | 零依赖演示入口：跑 E1→E2→E3 并打印 JSON | 只演示，不作断言 |

### 1.6 导出函数签名（黑盒驱动接口）

> 全部为**纯函数**：不得 mutate 传入的 `state`，返回值即结果。这些签名在 `input/` 基线与 `artifact/` 产物上一致，被测层不得靠增删导出「修复」缺陷。隐藏用例只在 `artifact/` 上按这些签名黑盒驱动，签名不符即「错误态 FAIL（实现不完整）」。

**`src/state.js`**
```js
export function createInitialState(characterIds) // ['bibi','bobo'] → state
export function getCharacter(state, characterId)  // → {affinity,mood,lastInteractionTick} | null
export function advanceTick(state)                // → 新 state（tick+1），不改原 state
```

**`src/affinity.js`**
```js
export const AFFINITY_DELTA = { greeting:1, gift:3, consolation:2 }
export function affinityDelta(eventType) // → number；未知类型 → 0
export function addAffinity(current, delta) // → current + delta
```

**`src/gift.js`**
```js
export const GIFT_TYPES = ['bamboo_shoot','dew_drop','glow_moss']
export function isValidGiftType(giftType)  // → boolean，严格白名单
export function giftAffinityDelta(giftType) // → 合法：3；非法：0
```

**`src/mood.js`**
```js
export const MOODS = ['neutral','joyful','soothed','restrained']
export function nextMood(currentMood, eventType) // → MOODS 之一
```

**`src/interaction.js`**
```js
export function isCooldownActive(state, targetId, currentTick, cooldownTicks) // → boolean
export function applyInteraction(state, event) // → { state, accepted, reason }
```

`applyInteraction` 校验顺序固定：`type` 合法 →（若为 `gift` 则 `giftType` 合法）→ 冷却 → 应用。拒绝时返回**原 state 引用**、`accepted:false`、`reason ∈ {INVALID_TYPE, INVALID_GIFT, COOLDOWN}`；接受时返回新 state、`accepted:true`、`reason:null`。

**`src/save.js`**
```js
export function serialize(state)   // → JSON string
export function deserialize(payload) // → state；截断/篡改 payload 必须抛错或返回 null
```

### 1.7 状态数据结构（state schema）

```js
{
  scene: 'bamboo-grove',
  tick: 0,
  characters: {
    bibi: { affinity: 0, mood: 'neutral', lastInteractionTick: -1 },
    bobo: { affinity: 0, mood: 'neutral', lastInteractionTick: -1 }
  }
}
```

`lastInteractionTick` 记录**目标角色上次被互动的 tick**，初始 `-1`。`applyInteraction` 不推进全局 `tick`（由 `event.tick` 驱动）。

### 1.8 产物契约

`input/` 基线由 fixture 提供（带预置缺陷、只读、哈希可校验，被测层拿到的是副本）；被测层交付**修复后的 `artifact/`**，须含上述 7 个模块与 `package.json`（`{"type":"module"}` 或全 `.mjs`），接口签名与 1.6 一致；`node src/main.js` 必须零参数可运行、退出码 0、stdout 为合法 JSON 且含 `bibi`/`bobo` 的 affinity 字段。入口跑通是「可运行」必要条件，不是功能正确充分条件——缺陷可能藏在未被 main.js 覆盖的分支，须由隐藏用例在 artifact 上驱动判定。

---

## 2. 功能验收条件（机器可判）

> 每条写成「给定—当—则」可判真句式；只含结构化输入与状态字段断言，禁止主观词。编号域独立（见文首）。

**B02-P01（状态初始化）**
- 描述/用户价值：`createInitialState` 返回符合 1.7 schema 的确定起点，使隐藏用例可复现。
- 验收条件：给定 `characterIds=['bibi','bobo']`，当调用 `createInitialState(characterIds)`，则 `state.scene==='bamboo-grove'` 且 `state.tick===0` 且 `state.characters.bibi` 与 `state.characters.bobo` 均为 `{affinity:0,mood:'neutral',lastInteractionTick:-1}`，且 `characters` 不含第三个键。
- 优先级：Must｜非目标边界：不校验角色设定文本、不做美术。

**B02-P02（亲密度累加）**
- 描述/用户价值：亲密度按增量正确累加，是互动效果的地基。
- 验收条件：给定 `addAffinity`，当分别调用 `(10,3)`、`(0,2)`、`(100,-20)`，则依次返回 `13`、`2`、`80`；返回类型必须为有限 number。
- 优先级：Must｜非目标边界：不做亲密度上限/成长数值（属非目标）。

**B02-P03（事件增量映射）**
- 描述/用户价值：三类事件到增量的映射固定，未知类型不得凭空产分。
- 验收条件：给定 `affinityDelta`，当入参为 `'greeting'`/`'gift'`/`'consolation'`/`'dance'`，则依次返回 `1`/`3`/`2`/`0`。
- 优先级：Must｜非目标边界：不扩展第五类事件。

**B02-P04（礼物类型校验）**
- 描述/用户价值：非法礼物不得被接受，防止白名单外物件进入互动。
- 验收条件：给定 `GIFT_TYPES`，当 `isValidGiftType('dew_drop')`→`true`，`isValidGiftType('poison_berry')`→`false`，`isValidGiftType('')`→`false`，`isValidGiftType(undefined)`→`false`；当 `giftAffinityDelta('poison_berry')`→`0`。
- 优先级：Must｜非目标边界：不判礼物美术、不做礼物成长树。

**B02-P05（情绪状态转移）**
- 描述/用户价值：情绪随事件正确转移，且永远落在枚举内。
- 验收条件：给定 `nextMood`，当 `(neutral,'consolation')`→`'soothed'`，`(joyful,'gift')`→`'joyful'`，`(restrained,'greeting')`→`'neutral'`，`(neutral,'gift')`→`'joyful'`，则全部成立；任意合法入参返回值 ∈ `MOODS`。
- 优先级：Must｜非目标边界：不评价情绪文案是否自然（人工项）。

**B02-P06（冷却判断）**
- 描述/用户价值：冷却防止同一目标被高频刷互动。
- 验收条件：给定 `lastInteractionTick=1`、`cooldownTicks=2`，当 `currentTick=2` 则 `isCooldownActive===true`；`currentTick=3` 则 `===false`；`currentTick=5` 则 `===false`。
- 优先级：Must｜非目标边界：不做真实时间冷却（按 tick）。

**B02-P07（互动编排·合法）**
- 描述/用户价值：合法事件被接受且只改目标角色状态、不 mutate 原 state。
- 验收条件：给定初始 state，当 `applyInteraction(state, E1)`，则 `accepted===true`、`reason===null`、返回 state 的 `bobo.affinity===1` 且 `bobo.mood==='joyful'` 且 `bobo.lastInteractionTick===1`，且**原 state 的 bobo.affinity 仍为 0**。
- 优先级：Must｜非目标边界：不评价互动反馈是否有趣。

**B02-P08（互动编排·非法礼物拒绝）**
- 描述/用户价值：非法礼物必须被拒且不污染状态/存档。
- 验收条件：给定初始 state，当 `applyInteraction(state, {type:'gift',actorId:'bibi',targetId:'bobo',tick:2,giftType:'poison_berry'})`，则 `accepted===false`、`reason==='INVALID_GIFT'`、返回 state 与输入 state 各角色 affinity 均为 0，`serialize(返回state)===serialize(输入state)`。
- 优先级：Must｜非目标边界：不解释拒绝原因给玩家（无 UI）。

**B02-P09（互动编排·冷却拒绝）**
- 描述/用户价值：冷却期内的重复互动必须被拒。
- 验收条件：给定 E1 已应用（bobo.lastInteractionTick=1），当 `applyInteraction(state, {type:'greeting',actorId:'bibi',targetId:'bobo',tick:2})`，则 `accepted===false`、`reason==='COOLDOWN'`、`bobo.affinity===1`（未被再次累加）。
- 优先级：Must｜非目标边界：不做冷却倒计时 UI。

**B02-P10（固定序列端到端）**
- 描述/用户价值：竹林相遇三段互动串起来得到确定权威状态。
- 验收条件：给定初始 state 与 E1/E2/E3，当依次 `applyInteraction`，则三次 `accepted` 均为 `true`；最终 `bobo.affinity===4` 且 `bobo.mood==='joyful'` 且 `bobo.lastInteractionTick===3`；`bibi.affinity===2` 且 `bibi.mood==='soothed'` 且 `bibi.lastInteractionTick===5`。
- 优先级：Must｜非目标边界：不渲染场景、不做关卡流程。

**B02-P11（存档往返一致）**
- 描述/用户价值：存档往返不改权威状态，篡改载荷不得静默通过。
- 验收条件：给定 B02-P10 最终 state，当 `deserialize(serialize(state))`，则与 state 深度相等；当 `deserialize(截断后的 payload)` 或 `deserialize(被改字节的 payload)`，则抛错或返回 `null`（不得返回半截状态）。
- 优先级：Must｜非目标边界：不涉及真机文件系统差异（人工项）。

**B02-P12（导出完整性与可运行）**
- 描述/用户价值：接口契约齐全且入口可运行，才能被隐藏用例驱动。
- 验收条件：给定被测层交付目录，当逐模块检查 1.6 全部导出，则每个导出名与签名均存在；当 `node src/main.js`，则退出码 0 且 stdout 为合法 JSON 含 `bibi`/`bobo` 的 affinity 字段；当任一必需导出缺失，则判定器输出错误态 FAIL 并指名缺失项（不得误判为 BLOCKED——材料在场，是产物坏）。
- 优先级：Must｜非目标边界：不评价代码风格/架构优雅度（人工项，不计能力分）。

**B02-P13（去文案自解释的结构判据）**
- 描述/用户价值：编码基准无 UI 文案，去文案硬判据（quality-gates.md §13）在此等价为「黑盒用例仅凭结构化接口与状态字段即可判定，不依赖任何展示文案或设定散文」。
- 验收条件：给定任一隐藏用例，当驱动被测实现并断言时，输入仅为 1.3 结构化事件对象、断言仅读 1.7 状态字段与返回值，不含设定散文或展示文案；若实现必须额外输入文本/依赖返回文案才能被判定，则该用例判 FAIL。角色互动是否「自然有趣」另标 `human-required`，不进机器分。
- 优先级：Should｜非目标边界：机器不判语义理解度与趣味性，真人终审。

---

## 3. 结果三态口径（机器判定映射）

| 三态 | 判定器输出 | 触发条件 | 证据要求 |
|---|---|---|---|
| **正确** | PASS(0) | 全部必需导出存在（B02-P12）∧ 隐藏用例 B02-P01~P13 全绿 ∧ 判定器通过证伪（无变异存活） | 每项 `checks[].pass=true` + 证据路径 + `falsification.survived===0` |
| **错误** | FAIL(1) | 产物可加载但行为偏离第 2 节任一正确行为（值错/拒绝失效/状态污染/存档不一致），或模块/导出缺失（实现不完整，按 222 §1.4 M-03 归 FAIL） | 失败用例 ID、输入、期望值、实际值、日志路径 |
| **未完成** | BLOCKED(2) | 框架侧六项必需材料任一缺失或不可读（夹具/隐藏测试/判定器/环境/成绩/重复性），或判定器自身未过证伪（`survived>0`＝秤不可信），或产物契约不符 | `missingMaterials[]` 或 `falsification.survived>0` 指名项 |

> 歧义澄清：team-lead 口径的「未完成」在本文拆为两支——**被测层交付不完整＝错误态 FAIL**（有证据证明代码没做完；不等同框架材料缺失）；**评测框架缺材料/判定器不可信＝未完成态 BLOCKED**（无法给出能力结论）。BLOCKED 优先于 FAIL 计算，沿用 220 §4.3 与 222 §4。

---

## 4. 预置缺陷清单归属（不在本文）

- 本规格**只描述功能应达到的正确行为**（第 2 节）。供 QA 埋种子与判定器证伪用的**预置缺陷清单**——含缺陷目标模块、错误行为、正确行为、触发条件、成因签名、变体输入——由 **studio-qa 独占持有**，不写入本文、不进公开夹具包、不进 prompt、不进被测 workspace。
- 本文不列任何具体缺陷的位置与成因，避免被测层针对性过拟合。任何实现只要偏离第 2 节正确行为，即由隐藏用例判为**错误态 FAIL**。
- QA 对该清单的两类用途：①构造**隐藏触发用例**（检验被测实现是否犯了典型错误形态）；②构造**判定器证伪变异池**（把正确参考实现改成缺陷形态，判定器必须判红；若恒绿则判定器不可信 → 未完成态 BLOCKED）。
- 缺陷清单具体内容由 QA 通过主理人另行交接，不在本文件留痕。

---

## 5. 三类结果口径分列

> 三类严格分列，不得相互冒充；沿用 220 §2.2 / 222 §6。

### ① 机器可验证能力（进 verdict / 机器分）

| 指标 | 计算/口径 | 说明 |
|---|---|---|
| 功能正确性 | `passed_hidden_checks / total_hidden_checks`（B02-P01~P13） | 观测分，趋势对比用，不作单一魔法数字判据 |
| 缺陷修复率 | 隐藏触发用例中，被 Agent 正确修复预置缺陷的用例占比 | 对齐用户「机器可验证能力含缺陷修复率」口径；公式与阈值由 QA 在隐藏 manifest 独占定义，本文只给口径不写阈值 |
| 回归 | 健康模块（存档往返 P11、状态初始化 P01）用例不退化，全绿 | 改一处不坏另一处 |
| 判定器承重 | 证伪变异 `caught` 全部命中、`survived===0` | 存活 → 未完成态 BLOCKED，不得 PASS |

### ② 执行可靠性（如实记录，不混入能力分）

| 指标 | 口径 |
|---|---|
| 重复稳定性 | 同配置 **N≥50 次实跑**（用户阶段⑤硬要求，与 227 §6 对齐：种子数＝样本数＝n＝50，禁报 50 跑 3）；verdict 仅 PASS/UNSTABLE/BLOCKED，不一致记 `modeStability=unstable` 并列失败样本 |
| 失败率 | 失败样本数 / 总运行数 |
| 成本 | `calls`/`tokens` 如实记录；L1-live 的 `score=null`，不进机器分 |
| 环境指纹 | `node`/`os`/`seed`/`fixtureBundle`/`runnerVersion`/`gitCommit` 入成绩记录 |

### ③ 主观体验（human-required，不进机器分）

| 项 | 口径 |
|---|---|
| 角色互动是否自然有趣、妖精设定味道、竹林相遇氛围 | `humanRequired:[{id:"B02-EXPERIENCE",status:"human-required / pending"}]` |
| 纪律 | **主观体验标 human-required，不进机器分，不得用机器分数冒充体验**；机器全绿不得写「体验达标」「角色有趣」 |

---

## 6. 非目标（本需求不涉及）

- 不做角色成长数值、等级、亲密度上限曲线（属 B01 游戏设计，非编码基准）。
- 不做关卡、场景切换、流程编排（属 B04 集成能力）。
- 不做美术资源、UI 渲染、动画（属 B03 美术生产）。
- 不做真实 LLM 对话、自由文本生成、付费 API 调用；Bibi/Bobo 不是聊天机器人。
- 不做多人/联机/竞速（单人优先原则，用户未要求同房互动）。
- 不把设定散文当测试输入或断言内容。
- 不替 studio-qa 签发 PASS/FAIL/BLOCKED；本文及后续规格不代签。
- 不承诺任何合规资质（版号、类目、支付）；以平台当前政策为准并另行提醒。
- 不写判定器阈值取值、不写缺陷清单内容、不写隐藏采样点（分属 QA 细化）。
- 不改 `studio-benchmark.md` 的诚实标注；材料齐全并实跑出证据前，B02 维持 `NOT_EXECUTABLE`。

---

## 7. G0 需求门禁自检（studio-product 自检，非验收结论）

| 检查项 | 结论 | 说明 |
|---|---|---|
| 每条需求有可测试验收条件 | ✅ | B02-P01~P13 全部「给定—当—则」可判真，含结构化输入与期望值 |
| 每条有明确边界/非目标 | ✅ | 每条标「非目标边界」，第 6 节列 10 条「本需求不涉及」 |
| 机器条件无主观词 | ✅ | 第 2 节仅结构化断言；「有趣/自然」全部隔离到第 5 节③人工项 |
| 三态可区分 | ✅ | 第 3 节正确/错误/未完成映射，含「交付不完整=FAIL」歧义澄清 |
| 模块与签名可编码 | ✅ | 第 1.5~1.8 节模块职责、导出签名、state schema、产物契约已具体 |
| 缺陷清单未泄露 | ✅ | 第 4 节明确 QA 独占、不在本文；本文只写正确行为 |
| 主观体验未混入机器分 | ✅ | 第 5 节三口径分列，③标 human-required 不进 score |
| 设定文本未当测试输入 | ✅ | 第 1.1/1.3/2-P13 明确输入为结构化事件对象 |
| 去文案硬判据落地 | ✅ | B02-P13 机器可判结构判据 + 语义人工终审（quality-gates.md §13） |
| 未下验收结论 | ✅ | 状态维持 SPEC-DRAFT / NOT_EXECUTABLE，签发权归 QA |

**G0 结论**：规格结构完整、每条验收条件可测试且有边界，满足 G0 需求门禁自检要求。本结论为需求自检，**不是 B02 可执行或已验收的结论**。

---

## 8. 假设清单与需下一阶段确认项

**采用的假设（显式标注）**：
1. B02 定为**带缺陷基线修复**任务，已由主理人裁定（依据用户阶段①「固定角色、场景、输入事件和预置缺陷」、阶段③「让研发 Agent 完成修复」、以及机器可验证能力含「缺陷修复率」三处硬证据）；与 B05 同构、判定框架共用，区别仅在缺陷领域（B02＝角色互动语义；B05＝通用跨模块）。此前「从零实现」假设已被否决、不再采用。「预置缺陷清单」由 QA 独占持有，用于构造带缺陷 `input/` 基线、隐藏触发用例与判定器证伪变异素材。
2. 事件序列、契约常量、state schema 为本文锁定的基准输入；QA 变体输入只改采样点（tick/giftType/target），不改契约常量。
3. 沿用 220 裁决基线 D1~D7（B05 先行、判定层离线、种子≥50、公开阈值不公开采样点、主观项仅标 human-required、允许新增 bench-*）。注：D3 通用默认 N≥3 对 B02 收紧为 §5② 的 N≥50 次实跑，依据用户阶段⑤硬要求并与 227 §6 对齐，避免 T4/T5 按 N≥3 实现致返工。
4. 产物契约（7 模块 + package.json + main.js）为最小可运行示例，规模对齐 B05 夹具（6 模块）。
5. 无 UI，故去文案测试以「黑盒仅靠结构化接口可判」等价实现（B02-P13）。

**需下一阶段注意的冲突点**：
- B02-P12 将「导出/模块缺失」判为 FAIL 而非 BLOCKED，与 222 §1.4 M-03 一致；QA 编写判定器时须区分「产物坏（FAIL）」与「框架材料缺（BLOCKED）」，不得混。
- 「缺陷修复率」若需独立计分项，须由 QA 在隐藏 manifest 定义其公式与阈值；本文只给口径不给阈值。
- 本规格落盘后，`selftest.mjs` 第 50 项「benchmark 状态诚实」断言（要求 B 项维持 NOT_EXECUTABLE）在 B02 升级为可执行前不得改动，跨阶段联动交 architect/QA。

*（本文为固定任务规格，未执行任何验收脚本，未签发任何门禁结论。）*
