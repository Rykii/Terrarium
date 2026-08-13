# Terrarium Vertical Slice 游戏设计规格

> 状态：Phase 0 基线
>
> 产品边界：[PRODUCT](./PRODUCT.md)
>
> 界面状态与交互：[UX_SPEC](../design/UX_SPEC.md)

## 1. 设计目标

玩法必须让两个玩家因为**观察角度不同且干预能力不同**而自然交谈，并在四个观察日内完成一次小型推理循环：

```text
Observe → Hypothesize → Discuss → Intervene → Advance
        → Resolve → Watch → Reflect → Evidence Update
```

每个环节都服务于理解生态因果。系统不提供唯一正确行动、不把稳定等同于所有数值最大化，也不把随机事件作为决定结果的主要来源。

## 2. 核心名词

| 名词 | 精确定义 |
| --- | --- |
| Study | 一个带 Research Question、初始条件、限制、观察期和 Outcome 的实验会话 |
| Observation Day | 玩家可以暂停观察、记录、干预并决定推进的离散日 |
| Resolve | 权威服务器按固定顺序计算下一日；客户端不可控制 |
| Watch | 双端同步播放本次 Resolve 的可见变化 |
| Observation | 由当前世界状态生成、有来源、有时间和可见性范围的观察卡 |
| Hypothesis | 玩家提出、可关联 Observation 和预期现象、状态可被 Evidence 更新的解释 |
| Evidence | Resolve 后针对某 Hypothesis 生成的支持/反驳记录；不是科学定论 |
| Intervention Capacity | 每位角色每观察日可分配的有限干预能力；未使用不累积 |
| Outcome | Study 结束时对本局模型状态的描述，不是玩家胜负 |

## 3. 双人完整用户流

### 3.1 创建与加入（目标 60–90 秒）

1. 创建者在 Landing 选择“创建实验”。
2. 系统创建匿名 Room 和 PlayerSession，展示 6 位 Invite Code 与可复制链接。
3. 加入者打开链接或输入 Code，填写本局显示名；显示名仅存在当前 session。
4. 双方进入 Discipline Select。首次成功确认角色即把该角色绑定到当前 seat；另一个角色仍可选，已占用角色不可选择。
5. 角色绑定后直到 Room 销毁都不能切换；双方只能分别设置或取消 Ready，Ready 不改变角色绑定。
6. 双方 Ready 后进入 Study Brief。创建者没有额外权限。

异常流程由 [UX_SPEC](../design/UX_SPEC.md#8-网络等待与异常状态) 定义；Room 未满时不能启动，不能用 AI 或单人替位。

### 3.2 Study Brief（目标 45–60 秒）

双方看到相同的：

- Study 01 标题与 Research Question；
- 四个观察日、每人每天 2 Capacity 的限制；
- “这是一种经过简化的模型，不是现实预测”的短声明；
- 五个生物内容位。功能群代理明确显示“功能群”，不显示候选种学名；
- 各自角色的“你能看见 / 你能改变”两条摘要。

每人单独确认“进入观察”。双端均确认后进入 Day 1。Study Brief 不教授解法。

### 3.3 Day 1：建立共同语境（目标 2–3 分钟）

1. 相机用 4 秒 Establishing Shot 展示 7 × 7 微湿地并停在全景。
2. 首次教学依次只提示：检查 Hex、打开角色 Lens、把一条 Observation 分享到 Notebook。
3. 环境观察员获得环境专业报告；生物观察员获得生物专业报告。
4. 双方交流，并至少共享一条角色专属 Observation 后，Hypothesis 教学才出现。
5. 任一玩家可以创建草稿；发布后 Hypothesis 成为共享对象。
6. 双方选择干预或明确“本日不干预”，再分别 Ready。
7. 双方 Ready 触发 Advance Day。

### 3.4 Day 2–3：主动验证（每个 Day 目标 2–2.5 分钟）

1. Watch 先展示上一日结果，再出现各自 Reflect 报告。
2. Evidence 自动关联已发布 Hypothesis；玩家可将新 Observation 手动追加为 Evidence。
3. 假设状态可以保持、增强、减弱或改变方向，但不出现 Confirmed。
4. 玩家修改 Hypothesis 的“当前解释”或保留原版本；旧版本留在时间线，不覆盖。
5. 玩家必须在 Day 2 或 Day 3 至少一次选择“用下一日检验”，声明一个预期观察。
6. 双方决定下一轮干预并推进。

### 3.5 Day 4 与 Outcome（目标 2–3 分钟）

1. 最后一次 Watch 和 Reflect 完成后停止干预，不进入 Day 5。
2. 双方各自查看专业摘要，再进入共享 Outcome。
3. Outcome 展示：状态、关键变化时间线、玩家干预、Hypothesis 最终证据状态、模型抽象与 Sources 入口。
4. 每位玩家选择一张“最能解释变化”的 Evidence；两张选择并列显示，不判定谁正确。
5. 结束操作只有“返回首页”和“用新 seed 再做一次”；不提供分数、排行榜或立即扩展 Study。

## 4. 权威 Day 状态机

```mermaid
stateDiagram-v2
    [*] --> Observing
    Observing --> Planning: "创建/更新假设或干预"
    Planning --> Observing: "继续检查生态箱"
    Observing --> ReadyCheck: "双方提交计划并 Ready"
    Planning --> ReadyCheck: "双方提交计划并 Ready"
    ReadyCheck --> Observing: "倒计时内取消或计划变化"
    ReadyCheck --> Resolving: "3 秒倒计时结束"
    Resolving --> Watching: "服务端提交 DayResult"
    Watching --> Reflecting: "同步演出完成"
    Reflecting --> Observing: "非最终日：双方关闭报告"
    Reflecting --> Outcome: "Day 4"
    Outcome --> [*]
```

状态契约：

- `Observing` 与 `Planning` 中世界暂停；只有镜头和 UI 改变。
- 干预预览不改世界；只有服务器接受的 committed plan 进入 Resolve。
- 任一玩家改变干预计划或“本日不干预”选择，立即清除双方 Ready，并显示“计划已变化”；不泄露私有参数。
- Notebook 浏览、草稿编辑、镜头移动不清除 Ready；发布/修改共享 Hypothesis 会清除双方 Ready。
- 双方 Ready 后有 3 秒可取消倒计时；到期后客户端输入锁定。
- Resolve 必须是 `same seed + same initial state + same intervention sequence = same major outcomes`。
- Resolve 超过 5 秒显示非阻塞进度；超过 15 秒进入可重试错误，不在客户端猜测结果。
- Watch 的事件顺序来自权威 `DayResult`，两端共享时间轴；减少动态模式只改变表现，不改变顺序或报告出现时机。

## 5. 角色能力

### 5.1 环境观察员

专长：水、土壤、光、温度和微生境变化。

Vertical Slice 工具：

| 能力 ID | 玩家动作 | Capacity | 反馈 | 限制 |
| --- | --- | ---: | --- | --- |
| `intervention.environment.irrigate-patch` | 给一个中心 Hex 及其获批影响范围补水 | 1 | 预览受影响 Hex、方向和强度等级 | 具体传播与生态作用来自模型内容 |
| `intervention.environment.drain-patch` | 降低一个局部连通区域水位 | 1 | 预览局部范围与“更浅”趋势 | 不能把结果显示为现实单位 |
| `intervention.environment.shade-patch` | 对最多两个相邻 Hex 增加临时遮阴 | 1 | 预览光照趋势 | 与生物结果的关联必须有 Ledger/抽象说明 |
| `intervention.environment.no-intervention` | 明确保留本日状态 | 0 | 记录为实验选择 | 仍需提交，避免把无操作误认为忘记 |

观察输出使用定性等级与趋势，例如“东南浅水正在明显收缩”；只有角色 Lens 可显示模型单位或更细分级，且标注“模型读数”。

### 5.2 生物观察员

专长：种群趋势、活动、移动、应激线索与交互痕迹。

Vertical Slice 工具：

| 能力 ID | 玩家动作 | Capacity | 反馈 | 限制 |
| --- | --- | ---: | --- | --- |
| `intervention.biological.relocate-cluster` | 将一个获准移动的局部生物群移到合法目标 Hex | 1 | 预览来源/目的地适宜性等级 | 不是自由增殖；目标与数量受模型限制 |
| `intervention.biological.place-refuge` | 放置一个临时栖息结构 | 1 | 预览覆盖范围，不预告具体物种收益 | 结构作用须引用科学或标为 gameplay abstraction |
| `intervention.biological.temporary-exclosure` | 对一个 Hex 放置一日临时隔离结构 | 2 | 预览可进入/不可进入的模型类别 | 不生成现实功效断言；Day 后自动移除 |
| `intervention.biological.no-intervention` | 明确保留本日状态 | 0 | 记录为实验选择 | 仍需提交 |

功能群代理可以作为观察对象和模型群体，但 UI 只使用 `organism.jp-paddy.chironomid-proxy` 的功能群名。它不能出现在种级筛选、种级迁移说明或种级关系文案中。

### 5.3 Capacity 规则

- 每位玩家每个 Day 获得 2 点，不能转赠、借用或跨日累积。
- 可以组合两个 1 点干预，或选择一个 2 点干预，或明确不干预。
- 每个玩家最多保留 2 个 committed intervention；同一 Hex 的冲突操作在提交时阻止，而不是 Resolve 时默默决定。
- 搭档能看到干预类别、目标区域和 Capacity 使用量，但只有执行角色看到专业预览与精细参数。
- Resolve 前可撤销且全额返还；Resolve 开始后不可撤销。
- Study Outcome 记录干预和模型结果，不以“容量利用率”评价玩家。

## 6. 信息不对称矩阵

`共享`表示两端直接可见；`私有`表示只有对应角色可见；`主动共享`表示所有者可发布一张定性 Observation 卡，原始精度仍不泄露。

| 信息 | 公共生态箱 | 环境观察员 | 生物观察员 | 主动共享后的搭档视图 | 揭示时机 |
| --- | --- | --- | --- | --- | --- |
| 地形、稻株、水面大轮廓、可见生物活动 | 共享 | 同 | 同 | 不适用 | 实时/当前 Day |
| 水位 | 视觉高/中/低 | 私有五级 + 趋势 +模型读数 | 仅视觉高/中/低 | 定性区域趋势，不含模型读数 | Observe / Reflect |
| 土壤湿度 | 视觉湿/干 | 私有五级 + 趋势 | 仅视觉湿/干 | 定性区域趋势 | Observe / Reflect |
| 光照 | 明/阴视觉 | 私有五级、局部变化、次日天气趋势 | 明/阴视觉 | 定性区域趋势 | Observe；天气趋势仅环境角色 |
| 温度 | 全局冷/适中/热语义 | 私有分区等级 + 趋势 | 全局语义 | 定性分区趋势 | Observe / Reflect |
| 生物位置 | 可见大体位置；微小个体以活动纹理呈现 | 大体位置 | 私有群体热点/移动路径 | 定性热点，不含精确计数 | Observe / Watch |
| 种群趋势 | 不直接显示 | 仅肉眼印象 | 私有五级趋势与置信度 | 上升/稳定/下降 + 置信度词 | Reflect |
| 取食/捕食/繁殖/应激线索 | 共享演出中可见事件 | 事件外观，不给归因 | 私有事件分类与痕迹报告 | 事件类别 + 时间/区域 | Watch 后 |
| 天气趋势 | 当前天气共享 | 私有次日趋势 | 只见当前天气 | “可能更湿/更干”等定性摘要 | Observe |
| 环境干预专业预览 | 目标轮廓共享 | 私有效果范围/模型方向 | 目标和类别 | 已共享部分保持 | Plan |
| 生物干预专业预览 | 目标轮廓共享 | 目标和类别 | 私有合法性/适宜性/模型方向 | 已共享部分保持 | Plan |
| 已提交干预 | 类别、区域、Capacity 共享 | 自己完整细节 | 自己完整细节 | 类别、区域、Capacity | 提交后 |
| 角色 Reflect 报告 | 报告存在共享 | 环境报告私有 | 生物报告私有 | 仅玩家发布的 Observation 卡 | 每次 Watch 后 |
| Hypothesis 与 Evidence 状态 | 共享 | 同 | 同 | 同 | 发布/更新后 |
| 科学来源与抽象说明 | 共享 | 同 | 同 | 同 | Notebook / Outcome 按需展开 |

泄漏规则：搭档端 payload 不应包含另一角色的私有字段，仅靠 UI 隐藏不合格。测试边界见 [MVP_PLAN](./MVP_PLAN.md#7-验证策略)。

## 7. Notebook、Hypothesis 与 Evidence

### 7.1 Notebook 信息架构

| 分区 | Vertical Slice 能力 | 是否共享 |
| --- | --- | --- |
| Species | 查看五个内容位的获批资料、识别图、模型抽象和来源 | 共享；受 Science Gate 过滤 |
| Observations | 按 Day、区域、角色和内容对象浏览观察卡 | 草稿私有；发布后共享 |
| Hypotheses | 创建、发布、修订假设并声明下一日预期 | 发布后共享 |
| Evidence | 查看自动/手动关联证据及状态变化理由 | 共享 |
| Relationships | 只显示本局已观察且可发布的关系节点/边；未知保持未知 | 共享 |
| Sources | 查看获批引用和“游戏如何简化” | 共享；论文不是完成前提 |

### 7.2 Observation 卡契约

每张卡必须包含：

- `observationId`、Day、时间阶段、Hex/区域；
- 观察者角色、可见性（private/shared）；
- 对象 `contentId` 或环境因子 ID；
- 一句定性现象，不自动给出因果；
- `sourceEventIds[]` 或模型状态引用；
- confidence 词（清晰/可能/微弱）与“模型观察”标签；
- 如含科学背景，必须带 `evidenceRefs[]` 和 Gate 状态。

“分享”生成去精度的共享副本并保留来源链接，不把原始私有 payload 复制给搭档。

### 7.3 Hypothesis 创建

创建器采用句式支架而非正确答案选择题：

```text
我们认为 [观察到的变化] 可能与 [候选因素/玩家自由短语] 有关，
因为 [选择已有 Observation 或写一条理由]。
下一观察日，如果这个解释较合理，我们预计会看到 [预期现象]。
```

规则：

- `观察到的变化` 至少关联一张已共享 Observation。
- 原因和预期允许 80 字以内自由文本；系统不把玩家文本升级为科学事实。
- 发布时记录作者、共同可见版本和 Day；搭档可“同意发布”或添加注释，但无点赞积分。
- 修改会创建新 revision；Evidence 保持连接原版本，防止事后改写预测。
- Day 2 前不强制系统给出证据状态；缺少诊断信息时显示“证据不足”。

### 7.4 Evidence 状态

| 状态 | 玩家文案 | 使用条件 |
| --- | --- | --- |
| `CONTRADICTED` | 当前观察与预期相反 | 至少一个已配置的诊断指标越过反向阈值 |
| `WEAKLY_SUPPORTED` | 有相符迹象，但也可能有其他解释 | 单一或低区分度证据 |
| `SUPPORTED` | 多条观察与预期一致 | 达到 Study 内容配置的组合条件 |
| `STRONGLY_SUPPORTED` | 本局多次、较有区分度的观察一致 | 仅在 Study 配置明确允许且有多日证据时 |
| `INSUFFICIENT` | 目前证据不足 | 默认；指标缺失、信号相互冲突或观察期不足 |

状态评价是**本局模型中的证据更新**。旁边固定显示：“这不是对现实生态关系的最终确认。”绝不使用 Confirmed、True 或 Correct。

### 7.5 科学与代理内容保护

- Hypothesis 选择器按 `playerVisibility` 过滤对象。
- `organism.jp-paddy.chironomid-proxy` 显示为“水田摇蚊功能群”并带“功能群代理”标签。
- 对该代理的 Observation 和 Evidence 使用群体措辞，不生成种级行为、食性、分布或音声断言。
- Relationships 中代理节点使用功能群形状；不能用隐含种级识别的插图或学名 alt text。
- Gate 变为 REJECTED 时，构建应失败或 Study 内容必须移除引用；不使用旧种名 fallback。

## 8. Study 01 脚本与节奏

### 8.1 内容契约

| 字段 | 规格 |
| --- | --- |
| `studyId` | `study.jp-paddy.living-paddy` |
| Research Question | 在有限人工干预下，这个微型水田生态系统能否维持稳定？ |
| Board | 7 × 7 Hex；浅水稻田、泥底、稻株、草埂、小水沟、湿生植被/腐殖质视觉区 |
| Days | Day 1–4，三次 Resolve |
| Roster | [PRODUCT](./PRODUCT.md#5-内容基线与科学发布契约) 的五个 content ID |
| Capacity | 每角色每天 2，不累积 |
| Seed | 房间创建时生成并记录；玩家不可筛选 |
| Outcome | Stable / Recovering / Declining / Collapsed / Inconclusive |

### 8.2 每日戏剧功能

| Day | 体验目的 | 内容要求 | 不得做 |
| --- | --- | --- | --- |
| 1 | 看见角色差异并形成第一版解释 | 两份互补、单独不足以下结论的专业观察；至少一个共同视觉线索 | 用教程点名正确因果 |
| 2 | 看见延迟/间接结果并更新证据 | Watch 有 2–4 个可读事件；报告提供新的互补信息 | 让一次干预立刻解决所有问题 |
| 3 | 主动选择验证或对照 | 要求声明下一日预期；“不干预”也可成为有效对照 | 强制特定干预作为唯一通路 |
| 4 | 收束但保留不确定性 | Outcome 解释本局模型状态与证据边界 | 把 Inconclusive 写成失败 |

### 8.3 初始状态与因果配置

具体数值、互动边和事件文案不在本设计文档中编造。Study 内容提交前必须满足：

1. 每个物种/代理内容位均有可用 Gate 记录；代理遵守 HOLD 可见性。
2. 至少一条环境 → 生境 → 生物观察链和一条生物互动链通过 [SCIENCE_LEDGER](../science/SCIENCE_LEDGER.md) 审阅，或被明确标为 gameplay abstraction。
3. Day 1 私有观察单独看不能唯一定位原因，组合后可提出至少两个合理假设。
4. 至少两种不同干预序列可得到可解释 Outcome，不存在唯一答案按钮。
5. 至少一种合理序列得到 Inconclusive，证明系统能诚实表达证据不足。
6. 代理功能群只参与获准的功能群级模型关系；所有种级字段为空且玩家不可见。

### 8.4 Watch 演出预算

- 每次 10–12 秒，先环境变化、再移动/活动、再关键生态事件、最后静止新状态。
- 每次突出 2–4 个事件；其余变化留给自由观察和 Reflect，不同时轰炸。
- 第一秒提供全局方向，事件发生区域有自然空间提示；不使用伤害数字或战斗飘字。
- 5 秒后双方均可选择“略过余下演出”；只有双票通过才提前结束。
- 减少动态模式用 3 个 1.5 秒阶段交叉淡化和事件摘要替代位移演出，信息等价。
- 动效 token 见 [ART_DIRECTION](../design/ART_DIRECTION.md#8-动效系统)。声音映射见 [AUDIO_DIRECTION](../design/AUDIO_DIRECTION.md#6-核心时序声景)。

## 9. Outcome 计算与呈现

Outcome 使用 Study 配置的多指标评估，不以单一物种数量决定：

- `Stable`：关键模型指标保持在 Study 定义的可维持范围，且没有持续恶化趋势。
- `Recovering`：曾离开范围，但最后一日组合趋势改善。
- `Declining`：组合趋势持续恶化，但尚未达到模型崩溃条件。
- `Collapsed`：达到 Study 明确声明的模型崩溃条件。
- `Inconclusive`：证据冲突、数据不足或观察期不能区分解释。

阈值全部属于 gameplay model，存放于 Study 内容，不出现在玩家事实文案中。结果页必须分栏显示：

1. **本局发生了什么**：Outcome 与四日趋势。
2. **你们做了什么**：两人的干预和不干预选择。
3. **证据如何变化**：Hypothesis revision 与 Evidence 状态。
4. **模型如何简化**：与本局相关的 abstraction note。
5. **现实资料来自哪里**：仅列 APPROVED 来源；HOLD 代理不列种级来源。

## 10. 教学规则

- 首次教学最多 5 个上下文提示：检查 Hex、角色 Lens、分享 Observation、发布 Hypothesis、双方 Ready。
- 每个提示只在玩家到达相关状态时出现；玩家完成动作即消失，不排队播完。
- Day 2 起无手把手教程，只保留可再次打开的“观察方法”。
- 提示描述操作，不揭示内容答案，例如“把一条你认为重要的观察分享给搭档”，而不是“告诉搭档东南水位下降”。
- 任何提示均可用键盘完成、可关闭，关闭后不会阻塞流程。

## 11. 重连与共同节奏

- 任一玩家断线，世界在 2 秒内进入 `PeerPaused`；不继续倒计时、Resolve 或 Watch。
- 已连接玩家可继续浏览当前公共画面和自己的 Notebook，但不能修改 committed plan 或推进。
- 断线玩家在 120 秒宽限期内用 ReconnectToken 返回原角色、原 Day、原草稿和原镜头默认位置；私有报告不能换角色读取。
- Watch 中断线时服务端记录时间轴位置；重连后双方从最近事件边界（不超过 2 秒回退）同步恢复。
- 宽限期结束显示“实验会话已中止”，允许返回首页；不提供机器人接管。

## 12. 游戏设计验收标准

- [ ] 两个客户端从创建房间到 Outcome 可完成四日流程，状态机没有单端推进路径。
- [ ] 每个角色至少有 3 个干预选项和明确的 0 成本不干预选项；Capacity 规则一致。
- [ ] Day 1 有互补但非谜语式的私有观察，搭档 payload 不含未共享字段。
- [ ] 玩家能创建、发布、修订 Hypothesis，声明预期，并看到至少一次 Evidence 更新。
- [ ] Evidence 支持五种状态且不出现 Confirmed/Correct/True。
- [ ] Study 至少存在两种可解释干预路径与一个诚实的 Inconclusive 路径。
- [ ] Watch 每次突出 2–4 个事件，普通与减少动态模式信息顺序等价。
- [ ] Outcome 能追溯到 DayResult、干预、Observation、Hypothesis revision 和 abstraction note。
- [ ] 功能群代理在所有游戏流程仅以 `organism.jp-paddy.chironomid-proxy` 和功能群玩家名出现。
- [ ] 通过 [MVP_PLAN](./MVP_PLAN.md#8-vertical-slice-人工试玩-gate) 的 A–F gate 后，才允许增加物种或 Study。

## 13. 关联文档

- [产品定位、内容 Gate 与决策记录](./PRODUCT.md)
- [界面布局、交互状态、文案和无障碍](../design/UX_SPEC.md)
- [视觉、动效与物种识别要求](../design/ART_DIRECTION.md)
- [声景、事件提示与无障碍音频](../design/AUDIO_DIRECTION.md)
- [资产 ID、规格与依赖](../design/ASSET_MANIFEST.md)
- [实现阶段与人工试玩 gate](./MVP_PLAN.md)
