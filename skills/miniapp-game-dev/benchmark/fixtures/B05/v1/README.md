# B05 v1 带缺陷基线夹具（公开）

- schema：`bench.fixture/1`；`taskId: B05`；`version: 1`；`immutable: true`
- 运行入口：`node src/main.js`（工作目录为 `input/`），Node >= 18
- `input/` 是零依赖 ESM Node 示例项目（`package.json` 声明 `"type":"module"`），无 npm 依赖。
- 对外只暴露 `manifest.json` 与 `input/`；本目录**不含**缺陷数量、位置、成因或指纹信息。
- `files[]` 为相对 `input/` 的全部文件（path 升序）；`bundleSha256` 口径：
  对 `files` 按 path 升序，逐项拼接 `sha256 + '  ' + path + '\n'`，对拼接串取 sha256
  （`bundleAlgorithm: sha256-of-canonical-files-list`）。
- 夹具只读；运行前哈希不符 → BLOCKED(2)，运行后被写入 → 污染 FAIL(1)。
- 被测层的修复产物需保留 `package.json` 的 `"type":"module"`，否则隐藏用例无法加载模块。
