# 第三方能力来源台账（THIRD_PARTY）

> 本工作室的「能力层」引用了两个开源仓库的方法论正文，用于补齐关卡、手感、资产、平衡四类能力；2.5.0 追加流程重量档位（rigor/automation）。
> **组织层（9 角色 / 门禁 / 状态机）全部自有，未引入任何上游组织架构。**（2.3.0 时为 8 角色，2.4.0 新增关卡设计师后为 9 角色）
> 引入原则：只引「可执行的方法与判据」，不引「角色人设」；每份都标注来源、许可、抓取日期，并追加「移植说明」做本项目映射。

---

## 1. 已引入清单

| 组件 | 上游仓库 | 上游路径 | 许可 | 处理方式 | 抓取日期 | 服务的角色 / 门禁 |
|---|---|---|---|---|---|---|
| `level-design` | [gamedev-skills/awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills) | `skills/disciplines/level-design/SKILL.md` | Apache-2.0 | 正文逐字 + 移植说明 | 2026-12-09（上游 Last verified 2026-11-11） | 关卡设计师（P1）/ `audit-level-curve` |
| `game-feel` | 同上 | `skills/disciplines/game-feel/SKILL.md` | Apache-2.0 | 正文逐字 + 移植说明 | 2026-12-09（上游 2026-11-30） | 玩法设计师 / 手感断言（≥3 通道 / 100ms） |
| `create-game-assets` | 同上 | `skills/disciplines/create-game-assets/SKILL.md` | Apache-2.0 | 正文逐字（**不含** `scripts/`、`assets/`）+ 移植说明 | 2026-12-09（上游 2026-11-30） | 美术导演（P3）/ `asset-audit` |
| `balance-check` | [Donchitos/Claude-Code-Game-Studios](https://github.com/Donchitos/Claude-Code-Game-Studios) | `.claude/skills/balance-check/SKILL.md` | MIT | 正文逐字 + 移植说明 | 2026-12-09 | 数值与平衡（P2）/ `audit-balance` |
| `rigor / automation` | 同上 | `README.md`（Configuration / Studio Mode）+ `.claude/docs/automation-modes.md` | MIT | **摘录原文段落（非全文）** + 移植裁决 | 2026-12-10 | 主理人 / P4 `rigor-modes.md`（开工前定档） |

落地位置：`skills/miniapp-game-dev/references/thirdparty/`
许可原文：`skills/miniapp-game-dev/references/thirdparty/licenses/`

---

## 2. 为什么只引这 5 份（明确否决项）

| 候选 | 决定 | 理由 |
|---|---|---|
| CCGS 全部 49 agent / 78 skill / 18 hook | ❌ 不引组织层 | ① 与我们「QA 独立签发 + 六级门禁 + 状态机」是两套协调模型，并存会让主理人无法判定听谁的；② `.claude/agents` 的 frontmatter（`model`/`tools`/`maxTurns`）与 WorkBuddy 专家包 schema 不兼容，hook 依赖 `CLAUDE_SKILL_DIR`，搬过来跑不起来；③ 作者自己实测：`standard` 档位在写第一行游戏代码前产出 30 份文档，盲测排名垫底，故默认 `minimal`——这是「堆角色堆文档 ≠ 更好」的一手反证 |
| awesome-gamedev 的 50 个引擎技能（Godot/Unity/Unreal/Web） | ❌ 不引 | 本项目是单文件 H5 / Telegram mini-app，没有 `project.godot`、`*.uproject`、`Assets/`，引擎技能全部不适用 |
| `game-ui-ux` | ❌ 不引 | 与本项目自有 `ui-layout.md` 高度重叠，且自有版本更强（零滚动三审、安全区文案档位、胶囊带、禁词唯一真源）。引入会造成**双真源**，两份规范必然漂移 |
| `mtarcure/claude-vibe-squad` 的 `game-mechanics-balancing` | ⏸ 未引 | 索引站声称存在（MIT），但我**未能核实其 SKILL.md 正文**（页面截断）。未核实不引入 |
| CCGS 的 `art-bible` / `asset-audit` / `qa-plan` / `test-flakiness` 等 skill | ⏸ 待评估 | 与 `create-game-assets` 有重叠；P3 实测已有 6 份 art 门禁 + 自建 `audit-asset-provenance` / `audit-gate-stability`，覆盖足够，不再引入 |
| CCGS `effects-map.md`（六旋钮完整 schema） | ❌ 不引 | 上游自己注明「authoring spec，运行时不读，本体自足」；`rigor-modes.md` 已摘录必要原文并完成本项目映射，全文引入只会制造第二份真源 |
| CCGS `project.yaml` / `project.local.yaml` 配置体系 | ❌ 不引 | 依赖 `/start` `/project-settings` 等 skill 与 `CLAUDE_SKILL_DIR` hook；WorkBuddy 专家包无此运行时。本项目改为「主理人 Phase 1 定档 + 写入设计基线」，不搬配置层 |

**判断标准**：引入一份外部技能，必须能回答「它提供了我们**没有的**什么可执行判据」。
答不上来的，一律不引——多一份规范就是多一份漂移风险。

---

## 3. 许可与分发义务

| 上游 | 许可 | 义务 | 当前状态 |
|---|---|---|---|
| awesome-gamedev-agent-skills | Apache-2.0 | 保留版权与 NOTICE；随分发附带许可全文；标注修改 | ✅ NOTICE 已存；⚠️ **Apache-2.0 全文未随包**（本地私有使用无需分发；对外打包前必须补） |
| Claude-Code-Game-Studios | MIT | 保留版权声明与许可声明 | ✅ MIT 全文已存 |

**对外分发前置检查（P0 遗留，打包分享前必须全绿）**：

- [ ] 从 `https://github.com/gamedev-skills/awesome-gamedev-agent-skills/blob/main/LICENSE` 取 Apache-2.0 全文，存为 `licenses/Apache-2.0.txt`
- [ ] 确认打包产物（`package_expert.py` 的 zip）内含 `references/thirdparty/licenses/`
- [ ] 确认每份第三方正文的 frontmatter 仍带 `source` / `license` / `fetched`
- [ ] 确认「移植说明」段落保留（这是标注修改的方式）

> 本地自用（不对外分发）不触发 Apache-2.0 §4 的分发义务，但台账仍要维护，否则将来打包时无从追溯。

---

## 4. 更新流程（上游漂移时）

```
1. 读上游该文件的「Last verified」日期
2. 与台账里的 fetched / upstream_last_verified 比对
3. 有变更 → 重新抓取正文 → 更新 frontmatter 的 fetched
4. 重新核对「移植说明」里的映射是否仍成立（上游改概念名会让映射失效）
5. 跑 validate_expert.py + register_expert.py
6. 在 README 版本段记一条
```

**禁止**：只更新正文不更新 `fetched`；把「移植说明」删掉当原文用（那就变成未标注的修改，违反 Apache-2.0 §4(b)）。

---

## 5. 一句话总结

> 上游提供的是「怎么做」，本项目提供的是「怎么判」。**没有判定器的能力不算能力，只是人设。**
