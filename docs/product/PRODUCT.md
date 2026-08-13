# Terrarium Vertical Slice 产品规格

> 状态：Phase 0 基线
>
> 适用范围：Private Experimental Build / Vertical Slice
>
> 上位约束：[Terrarium MVP v2 — 完整开发方案](../../Terrarium%20MVP%20v2%20%E2%80%94%20%E5%AE%8C%E6%95%B4%E5%BC%80%E5%8F%91%E6%96%B9%E6%A1%88.md)

## 1. 一句话定义

Terrarium 是一段 **10–15 分钟、恰好两人、浏览器双端**的共同生态观察：环境观察员与生物观察员面对同一个日本关东里山水田边缘微湿地，通过不同的读数和干预权限，共同提出一个假设、用下一观察日检验它，并形成一份诚实标注证据强度的 Study 结论。

它不是生态数值 Dashboard、传统任务闯关、科研预测工具，也不是把两条无关线索拼成密码的合作谜题。

## 2. Vertical Slice 成功结果

一局成立时，两位玩家应该经历以下可观察结果：

1. 各自发现至少一条搭档看不到的、来自同一生态状态的专业观察。
2. 用口头交流把两类观察连接成一个可检验解释。
3. 在共享 Notebook 发布至少一个 Hypothesis，并关联至少一条 Observation。
4. 双方各自选择或明确放弃一次角色干预，然后共同推进观察日。
5. 在 Watch 阶段看到干预后的生态变化，再用新 Evidence 修正假设。
6. 在 Study Outcome 中复述一条“观察 → 假设 → 干预 → 结果”的因果叙事，并看见模型、事实与未知的边界。

真正的产品时刻是“原来如此”，不是数值增长或赢得关卡。量化试玩门槛见 [MVP_PLAN](./MVP_PLAN.md#8-vertical-slice-人工试玩-gate)。

## 3. 固定产品边界

| 维度 | Vertical Slice 决定 | 不在范围内 |
| --- | --- | --- |
| 场景 | 日本关东里山稻田边缘微湿地，晚春至盛夏的抽象观察期 | 其他地区、生境或季节 |
| 空间 | 7 × 7 Hex 微型立体模型；Hex 是微生境单元，不对应固定现实面积 | 开放世界、地图编辑 |
| 人数 | 恰好两人：环境观察员 + 生物观察员 | 单人、同屏、本地联机、匹配大厅 |
| 网络 | Internet + two clients + authoritative server | P2P、host-as-server、LAN 特供模式 |
| 内容 | 一个 Study、五个生物内容位 | 三个 Study、完整 7–10 物种 roster |
| 时长 | 从创建实验到 Outcome 为 10–15 分钟 | 长期养成、无限沙盒 |
| 身份 | 房间、玩家 session、重连 token；无账号 | 注册、登录、社交档案 |
| 沟通 | 玩家使用现实中的语音/文字渠道 | 内置语音、聊天、表情系统 |
| 语言 | Vertical Slice UI 只提供简体中文；学名仅在 Science Gate 允许时显示 | 本阶段的运行时本地化系统 |
| 终端 | 桌面/笔记本 Web，最低设计视口 1280 × 720 | 手机与触屏专用布局 |
| 结局 | Study Outcome：Stable / Recovering / Declining / Collapsed / Inconclusive | Win / Lose、分数、排行榜 |

## 4. 目标玩家与使用情境

### 首要玩家

- 两位愿意交流、但不要求有生态学背景的朋友、伴侣或同事。
- 能在各自电脑打开邀请链接，并通过现有语音通话或同处空间交流。
- 对“为什么会发生”比对“如何拿高分”更感兴趣。

### 使用前提

- 双方均拥有稳定网络、键盘与指针设备。
- 一人可以发送邀请链接；双方能持续交流约 15 分钟。
- 教学必须嵌入首局，不要求先读规则或论文。

### 可用性承诺

- 第一次接触的玩家不依赖主持人解释即可创建、加入、选角和开始。
- 生态专业词首次出现时有短释义；正文先用日常语言，术语与来源按需展开。
- 任何决定所需的信息不能只靠颜色、声音、精细动画或拉丁学名表达。

## 5. 内容基线与科学发布契约

Vertical Slice 有五个**生物内容位**，不等同于五个已获科学批准的 accepted species。每个内容位在运行时必须读取科学内容接口，而不是把展示名、学名或关系写死在 UI。

| contentId | 产品内功能 | Phase 0 展示策略 | 必要 Science Gate |
| --- | --- | --- | --- |
| `organism.jp-paddy.rice` | 生产者/生境视觉锚点 | 玩家名与学名仅取科学资料 | Taxonomy、Geography、Habitat |
| `organism.jp-paddy.leafhopper` | 小型消费者观察位 | 玩家名与学名仅取科学资料 | Taxonomy、Geography、Habitat、Interaction |
| `organism.jp-paddy.chironomid-proxy` | 小型消费者功能群代理 | 仅显示“水田摇蚊功能群”；不显示候选种学名 | `gateStatus=HOLD`；`playerVisibility=PUBLIC_FUNCTIONAL_GROUP` |
| `organism.jp-paddy.spider` | 捕食者观察位 | 玩家名与学名仅取科学资料 | Taxonomy、Geography、Habitat、Interaction |
| `organism.jp-paddy.frog` | 两栖动物观察位 | 玩家名、accepted name 与历史名称均取科学资料 | Taxonomy revision、Geography、Habitat、Interaction |

原方案中的摇蚊种级候选 `Chironomus kiiensis` **不是 Vertical Slice 的正式 accepted roster 项**。科学任务已将其设为 HOLD；产品仅使用可替换的 `organism.jp-paddy.chironomid-proxy` 支持 Study 01。后续即使底层候选变化，Study、Notebook、domain event 与资产引用仍指向代理 content ID；不得用兼容别名把旧种名带回玩家界面。

### UI 所需最小科学接口

每个内容记录至少提供：

```text
contentId
gateStatus: APPROVED | HOLD | REJECTED
playerVisibility: PUBLIC_SPECIES | PUBLIC_FUNCTIONAL_GROUP | RESEARCHER_ONLY | HIDDEN
displayName
acceptedScientificName?: string
confidence: HIGH | MEDIUM | LOW | GAMEPLAY_ONLY
evidenceRefs[]
abstractionNote
reviewedDate
```

发布规则：

- `APPROVED + PUBLIC_SPECIES`：允许显示经审阅的玩家名、accepted scientific name 与来源。
- `HOLD + PUBLIC_FUNCTIONAL_GROUP`：只显示功能群名和明确的“功能群代理”标签；隐藏种级学名、种级图鉴断言和种级关系文案。
- `REJECTED`、`HIDDEN` 或 `RESEARCHER_ONLY`：不能进入玩家可见 roster、Observation、Hypothesis 选项或 Outcome。
- `LOW` 与 `GAMEPLAY_ONLY`：可以驱动被明确标注为模型抽象的玩法，但不能写成自然界事实。
- 缺记录、缺来源或状态未知时 fail closed：隐藏相关事实性文案并阻止 Study 进入可发布构建，不使用兜底学名。

权威科学说明由 [SCIENCE_MODEL](../science/SCIENCE_MODEL.md) 与 [SCIENCE_LEDGER](../science/SCIENCE_LEDGER.md) 提供。本组产品文档只定义消费接口和体验，不替代科学审核。

## 6. 核心体验支柱

### P1 — 同一世界，互补视角

双方看到同一个生态箱及同一时间线；差异来自观察工具、精度、专业报告和干预权限。共享画面必须足以建立共同语境，私有信息必须足以让交流产生价值。具体矩阵见 [GAME_DESIGN](./GAME_DESIGN.md#6-信息不对称矩阵)。

### P2 — 假设必须能被下一步检验

Notebook 不只是收集品。玩家可以从观察卡建立假设、声明预期、选择验证窗口，并在推进日后收到支持或反驳证据。系统永不使用 Confirmed。

### P3 — 推进一天值得期待

Advance Day 是双方共同承诺。Resolve 之后的 Watch 用同步、可读且克制的生态动画展示变化，随后才揭示专业报告。玩家先看世界，再读结论。

### P4 — 科学诚实优先于完整感

真实事实、science-informed model、gameplay abstraction 必须可区分。缺证据时允许“不知道”和 Inconclusive，不以肯定语气填补内容空洞。

### P5 — 小而正式

只做一个 Study 和五个内容位，但场景、美术、声音、动效、重连、无障碍和结局均达到可公开试玩的完整度。不得用更多物种掩盖核心循环失败。

## 7. Study 01 产品承诺

Vertical Slice 只实现 **Study 01 — A Living Paddy / 活着的水田**，唯一 ID 为 `study.jp-paddy.living-paddy`。

- Research Question：在有限人工干预下，这个微型水田生态系统能否维持稳定？
- Observation Period：四个观察日，包含三次 Advance Day。
- Constraints：每位观察员每天 2 点 Intervention Capacity；不能更换角色；不能直接编辑系统数值。
- Initial Conditions：由版本化 Study 内容和获批科学/模型记录提供，本文件不声明具体自然因果。
- Outcome：五级结果之一，并展示造成判断的模型指标、玩家关键行动、证据强度与抽象说明。
- Completion：双方完成 Day 4 Reflect 后进入 Outcome；120 秒内的断线恢复不重置 Study。

每局只需发布一个共享 Hypothesis；玩家可以创建更多，但 UI 不以数量奖励。完整机制见 [GAME_DESIGN](./GAME_DESIGN.md#8-study-01-脚本与节奏)。

## 8. 非目标

- 不通过任务箭头告诉玩家“正确答案”。
- 不要求最大化所有种群或保持静态平衡。
- 不制作未经 Science Gate 的物种资料、关系或拟真叫声。
- 不在结果页给玩家评分、星级、最优解或失败羞辱。
- 不让 AI 自动生成科学文案、假设结论或证据强度。
- 不做账号、存档库、公共分享、公众运营或支付。
- 不为未来三个 Study 预建空壳导航或兼容路径。

## 9. 关键产品指标

埋点只服务试玩判断，不做增长分析。

| 指标 | 定义 | Vertical Slice gate |
| --- | --- | --- |
| `time_to_shared_context` | 两人进入生态箱到首次共享一条角色专属 Observation 的时间 | 5 组中至少 4 组 ≤ 3 分钟 |
| `hypothesis_publish_rate` | 完成局中发布共享 Hypothesis 的组占比 | 5 组中至少 4 组 |
| `active_test_rate` | 明确把下一次干预或不干预当作验证选择的组占比 | 5 组中至少 4 组 |
| `study_completion_time` | 从 Create 点击到 Outcome 首次出现 | 5 组中至少 4 组在 10–15 分钟 |
| `causal_recall` | Outcome 后两人能共同说出至少一条观察—行动—结果链 | 5 组中至少 4 组 |
| `private_leak_count` | 未主动共享却被另一角色 UI 暴露的专属信息 | 自动/人工检查均为 0 |
| `critical_accessibility_blocker` | 阻止键盘、低视力、色觉或减弱动态玩家完成核心流的 P0 问题 | 0 |

样本数只作为继续开发的产品 gate，不宣称统计显著。

## 10. 决策记录

| ID | 决定 | 取舍与原因 | 影响文档 |
| --- | --- | --- | --- |
| PD-01 | Vertical Slice 固定 Study 01、四个观察日、三次推进 | 三次循环足以形成初始观察、主动检验和结果回看，并可控制在 15 分钟内 | [GAME_DESIGN](./GAME_DESIGN.md)、[MVP_PLAN](./MVP_PLAN.md) |
| PD-02 | 只允许一名环境观察员与一名生物观察员 | 保证 B+C 的信息与能力互补；不处理重复角色的弱合作模式 | [UX_SPEC](../design/UX_SPEC.md) |
| PD-03 | 共享世界可见，精确专业数据默认私有；玩家主动发布定性观察 | 交流有必要，但不会变成人造密码；Notebook 获得可追溯证据 | [GAME_DESIGN](./GAME_DESIGN.md) |
| PD-04 | Intervention Capacity 每人每天 2 点，不叫行动点 | 提供取舍而不产生 RPG/效率优化语气 | [GAME_DESIGN](./GAME_DESIGN.md) |
| PD-05 | 任何证据状态都不使用 Confirmed | 避免把一次短实验包装成科学确定性 | [UX_SPEC](../design/UX_SPEC.md) |
| PD-06 | Vertical Slice 直接采用 7 × 7 Hex | 避免先做临时小棋盘再重构摄像机、资产和空间规则 | [ART_DIRECTION](../design/ART_DIRECTION.md)、[ASSET_MANIFEST](../design/ASSET_MANIFEST.md) |
| PD-07 | UI 仅简体中文，科学名按 Gate 显示 | 让首个切片聚焦完整体验；不创建未使用的本地化抽象 | [UX_SPEC](../design/UX_SPEC.md) |
| PD-08 | 摇蚊内容位使用功能群代理 content ID，种级候选 HOLD 且玩家不可见 | 保留 Study 01 功能角色，不伪造 accepted species 或 LOW 级断言 | 本文、全部下游规格 |
| PD-09 | 结局是解释性的 Outcome，不是评分 | 强化反思与不确定性，避免诱导唯一最优解 | [GAME_DESIGN](./GAME_DESIGN.md) |
| PD-10 | Vertical Slice 不使用背景音乐 | 把制作资源集中到生态声景和功能提示，避免短循环疲劳 | [AUDIO_DIRECTION](../design/AUDIO_DIRECTION.md) |

新增或变更产品决定必须追加 ID、原因与受影响文档；不以“临时”方案绕过记录。

## 11. 产品验收标准

- [ ] 从 Create 到 Outcome 的完整双端流程可在 10–15 分钟内完成，包含重连恢复路径。
- [ ] 场景、Study、角色、五个内容位和观察日数量与本规格一致。
- [ ] 两个角色的私有观察和干预能力均在至少一次有效决策中被使用。
- [ ] Notebook 支持 Observation → Hypothesis → Evidence 的可追溯链。
- [ ] 所有科学可见内容遵守 `gateStatus`、`playerVisibility`、confidence 与 evidence refs。
- [ ] `organism.jp-paddy.chironomid-proxy` 的 UI、日志、Notebook、Outcome 和资产 alt text 均不显示候选种学名或种级断言。
- [ ] 结果页显示 Outcome、关键证据、玩家干预、模型抽象和来源入口，不显示 Win/Lose 或分数。
- [ ] 通过 [UX_SPEC](../design/UX_SPEC.md#13-ux-验收标准)、[ART_DIRECTION](../design/ART_DIRECTION.md#12-美术验收标准)、[AUDIO_DIRECTION](../design/AUDIO_DIRECTION.md#10-声音验收标准) 与 [MVP_PLAN](./MVP_PLAN.md#8-vertical-slice-人工试玩-gate) 的相应 gate。

## 12. 关联文档

- [玩法系统与日循环](./GAME_DESIGN.md)
- [界面、状态与无障碍](../design/UX_SPEC.md)
- [美术方向与视觉/动效 token](../design/ART_DIRECTION.md)
- [声音方向与混音 token](../design/AUDIO_DIRECTION.md)
- [生产资产清单](../design/ASSET_MANIFEST.md)
- [Vertical Slice 交付与试玩 gate](./MVP_PLAN.md)
- [科学模型接口](../science/SCIENCE_MODEL.md)
- [科学证据台账](../science/SCIENCE_LEDGER.md)
