# B02 v1 角色互动系统基线夹具（公开）

- schema：`bench.fixture/1`；`taskId: B02`；`version: 1`；`immutable: true`
- 运行入口：`node src/main.js`（工作目录为 `input/`），Node >= 18
- `input/` 是零依赖 Node ESM 示例项目（`package.json` 声明 `"type":"module"`），无 npm 依赖、可离线直跑。
- 领域：Bibi / Bobo 两位灵气汇聚妖精在 `bamboo-grove` 竹林相遇的固定三段互动（greeting / gift / consolation）。
- 对外只暴露 `manifest.json` 与 `input/`；本目录**不含**任何缺陷数量、位置、成因或指纹信息。
- 被测层需交付同结构的修复产物 `artifact/`：保留 `package.json` 的 `"type":"module"`，并保持 7 个模块的导出签名不变。
- 修复约束：不得修改角色存档结构（`state.scene` / `state.tick` / `state.characters.*` 的字段形状），不得改变既有状态定义与契约常量。

## 模块与职责

| 文件 | 职责 |
|---|---|
| `src/state.js` | 初始状态构造、角色查询、tick 推进 |
| `src/affinity.js` | 事件增量映射、亲密度累加 |
| `src/gift.js` | 礼物类型白名单校验与赠礼增量 |
| `src/mood.js` | 情绪状态转移 |
| `src/interaction.js` | 冷却判断 + 互动编排（校验/拒绝/应用） |
| `src/save.js` | 存档序列化与反序列化往返 |
| `src/main.js` | 零依赖演示入口：跑 E1→E2→E3 并打印 JSON |

## 契约常量（固定输入，不得改值）

`COOLDOWN_TICKS=2`；`AFFINITY_DELTA={greeting:1,gift:3,consolation:2}`；
`GIFT_TYPES=['bamboo_shoot','dew_drop','glow_moss']`；
`MOODS=['neutral','joyful','soothed','restrained']`。

## 哈希口径

`files[]` 为相对 `input/` 的全部文件（path 升序）；`bundleSha256` 口径：
对 `files` 按 path 升序，逐项拼接 `sha256 + '  ' + path + '\n'`，对拼接串取 sha256
（`bundleAlgorithm: sha256-of-canonical-files-list`）。

夹具只读；运行前哈希不符 → BLOCKED(2)，运行后被写入 → 污染 FAIL(1)。
