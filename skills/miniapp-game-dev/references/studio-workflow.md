# 多 Agent 研发工作流（八阶段 + 状态机 + 任务契约）

> 这是「竹林合灵游戏研发工作室」SOP 的方法论真源。主理人按本文件编排，成员按本文件对齐阶段边界。
> 核心理念：**不能让 Agent 接到一句话就直接写代码**。八阶段允许失败、返工、退回前置阶段。

---

## 1. 八阶段流程

```
① 需求分析 → ② 多角色设计 → ③ 设计评审 → ④ 任务分解
→ ⑤ 并行研发 → ⑥ 自动化集成 → ⑦ 独立验收 → ⑧ 版本交付
```

| 阶段 | 主责 | 输入 | 输出 | 出口门禁 |
|------|------|------|------|----------|
| ① 需求分析 | studio-product | 用户目标、一句话玩法、仓库现状 | PRD（价值/范围/非目标/验收条件） | G0 |
| ② 多角色设计 | designer + architect + art（并行） | PRD | GDD+数值 / ADR+契约 / 美术清单 | G1 |
| ③ 设计评审 | 主理人主持，QA 介入 | 三方设计 | 设计基线 + 可测试性矩阵 | G1 复审 |
| ④ 任务分解 | 主理人 | 设计基线 | 原子任务 DAG + 文件所有权 | 任务契约完整 |
| ⑤ 并行研发 | gameplay + art | 任务 DAG + 契约 | 源码 + 单测 + 资源 | G2 / G3 |
| ⑥ 自动化集成 | 主理人 + release | 各分支产物 | 合并版本 + 检查报告 | G4 |
| ⑦ 独立验收 | studio-qa（唯一签发） | 集成版本 + 验收条件 | PASS/FAIL/BLOCKED + 证据 | G5（对齐类另需 G6） |
| ⑧ 版本交付 | studio-release | G5=PASS | 可运行版本 + 变更清单 + 回滚点 + 差距清单 | 交付清单完整 |

**返工规则**：QA 发现不符需求时，先判断根因归属——需求问题退 ①，设计问题退 ②/③，架构问题退 ②，实现问题退 ⑤。禁止让 gameplay 对设计缺陷反复改代码。

---

## 2. 任务状态机

```
BACKLOG → DESIGN → REVIEW → READY → IN_PROGRESS → VERIFY → ACCEPTED → RELEASED
异常：BLOCKED（依赖不满足）/ REJECTED（验收不通过）/ REWORK（需重做）/ CANCELLED（需求取消）
```

**状态必须由真实事件驱动，不能由 Agent 自行改成 ACCEPTED 来表示完成。**

| 状态 | 进入事件 | 允许迁出 |
|------|----------|----------|
| BACKLOG | 需求录入 | DESIGN / CANCELLED |
| DESIGN | 设计任务下发 | REVIEW / BLOCKED |
| REVIEW | 设计基线提交 | READY / REWORK |
| READY | 评审通过 + 任务契约完整 | IN_PROGRESS / BLOCKED |
| IN_PROGRESS | 研发认领 | VERIFY / BLOCKED |
| VERIFY | 提交源码+测试+证据 | ACCEPTED / REJECTED / REWORK |
| ACCEPTED | QA 签发 PASS | RELEASED |
| RELEASED | 交付清单完整 | （终态） |

驱动事件示例：设计基线落盘、门禁 PASS/FAIL、QA 签发、构建产物校验、依赖解除。口头声明「做完了」不是事件。

---

## 3. 任务契约（结构化，优于自然语言要求）

```yaml
task:
  id: GAME-001
  title: 实现角色互动系统
  owner: studio-gameplay
  reviewers:
    - studio-qa
  inputs:
    - design/gameplay/interaction.md
    - architecture/contracts/character.schema.json
  outputs:
    - src/gameplay/interaction/
    - tests/unit/interaction/
  constraints:
    - 不修改角色存档结构
    - 不改变既有角色状态定义
    - 遵守文件所有权表
  acceptance:
    - 互动状态转换正确
    - 非法状态被拒绝
    - 存档读取保持一致
    - 自动化测试全部通过
  evidence:
    - test_report
    - build_report
    - commit_hash
```

每个任务必须含：id / owner / reviewers / inputs / outputs / constraints / acceptance / evidence。缺一不可进入 READY。

---

## 4. 每个 Agent 必须具备的五种能力

不能只给一个角色 Prompt。每个成员都要有：

1. **职责边界**：明确什么可以做、什么不能做（见各 `agents/*.md` 的工作契约）。
2. **专业知识**：项目架构、游戏规范、设计规则（通过 skill 的 references 注入）。
3. **执行工具**：能操作代码、文件、构建和测试（系统统一分配，不在 frontmatter 声明）。
4. **工作记忆**：能获取项目当前状态与历史决策（唯一事实源 + ADR + 任务系统）。
5. **验收契约**：知道什么条件才算完成（见 `quality-gates.md` 与各成员完成条件）。

---

## 5. 五阶段流程门控与八阶段的关系

原有个人开发方法论的五阶段（概念 → GDD → 技术设计 → 原型实现 → 验收发布）是**单人/单 Agent 的简化版**，仍然有效（见 `process-flow.md`）。八阶段是**团队协作版的展开**：把「多角色设计」和「设计评审」显式拆出，把「独立验收」从研发中剥离。

- 单 Agent 直调或小型任务：用五阶段 + 八步实现顺序（`SKILL.md` §2/§4）。
- 团队协作 / 跨 Agent 功能 / 需要独立验收：用本文件的八阶段。

---

## 6. 落地四期路线

| 期 | 优先级 | 内容 | 验收 |
|----|--------|------|------|
| 第一期 | P0 | 统一知识库、Agent 契约、任务状态机、分支策略、交付格式 | 任一任务可追踪输入/负责人/变更/验收证据 |
| 第二期 | P1 | 部署 8 核心角色 | 完成至少一个跨设计+代码+资源的跨 Agent 功能 |
| 第三期 | P1 | 代码/资源/模拟/运行/回归/构建门禁 | 故意引入错误，门禁稳定识别并阻止交付 |
| 第四期 | P2 | Director 自动发现待办、分解、调度、跟踪、安排修复 | 需求到版本可自动执行/暂停/恢复/追溯 |

> 先审计现有研发体系，不要立即创建新的 Agent。逐步替换只替换有证据证明效果更好的环节。

---

## 7. 中断恢复与收口（摘要，详见 `studio-collaboration.md` §8）

- **收口四件套**：源码落盘 + 新测试接进 `npm test`（精确清单）+ 门禁/夹具/锚点重锁 + 日志证据，缺一不算收口。
- **中断恢复**：不信记忆/日志，先 grep 实测源码与 `npm test` 状态，再列硬编码面/未接线面/待重锁夹具，最后派单。
- **恢复暂停成员**：Agent `resume`，不是 SendMessage 唤醒（消息送达 ≠ 工作完成）。
- **429 限流**：记录重置时间，不盲目重派；半成品比未动更危险。
- **代行边界**：主理人可代行实现，绝不代签门禁；「已派」必须真实派单留证。

---

## 8. Workflow F：参考对齐 / 复刻（2.8.0，触发："对齐参考""抄得像一点""重做""差距太大"）

> 可执行化（2.8.1）：Phase 6/7 的 G6 用 `scripts/g6-fidelity.mjs` 实跑（参数与退出码见 `tooling.md` §2）；Phase 5 前后用 `probe-skeleton.js` 采指纹判换皮；并行线用 `workline-lock.mjs` 登记与封存产物。

```
Phase 1: studio-product —— PRD 必含《参考锚定表》+ 内容量 parity 表（have/partial/missing/non-goal）
Phase 2（并行）:
  studio-art-content —— 《参考对齐视觉规范》（像素采样 token + 逐页骨架级差距，不编造）
  studio-game-designer —— 参考系统拆解（玩法/成长/内容量/节奏）
  studio-architect —— 硬约束（零新增 DOM/零新图/零滚动余量…）对目标的技术可行性；冲突即报
Phase 3: 你主持 + studio-qa —— 逐项判定差距层级（骨架级/皮肤级/内容量级/手感级）
  ★ 约束 × 目标冲突必须在此停手上报用户裁决（reference-alignment.md §5），不得带着必输的约束进 Phase 5
Phase 5: gameplay/art —— 先骨架、再内容量、再皮肤/手感；骨架级改动不受"只改 token"约束
Phase 6/7: studio-qa —— 跑 G6（并排真截图 + 换皮检测 + parity 表 + 差距清单）；G6=FAIL 不得称"对齐完成"
Phase 8: studio-release —— 交付必带差距清单四问（reference-alignment.md §8）
```

**铁律**：约束不松而目标要求骨架级 → 只能换皮 → 必须在 Phase 3 报冲突并让用户裁决；**不得在约束内默默把重做降级成换皮后报「合规完成」**。过程门禁（G2/G4 等）全绿不能抵消 G6 FAIL。
