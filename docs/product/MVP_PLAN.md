# Terrarium Vertical Slice 交付计划

> 状态：Phase 0 执行基线
>
> 范围：一个 Study、四个观察日、五个生物内容位、双人 B+C、10–15 分钟
>
> 产品规格：[PRODUCT](./PRODUCT.md)
>
> 玩法规格：[GAME_DESIGN](./GAME_DESIGN.md)

## 1. 交付目标

交付一个可通过邀请链接完成的 Private Experimental Build。两位首次玩家能在 10–15 分钟内分别作为环境观察员与生物观察员完成 Study 01，至少发布并检验一个 Hypothesis，经历三次同步 Advance Day，在 Outcome 中理解一条本局模型因果链及其不确定性。

本计划只覆盖 Vertical Slice。通过 [第 8 节](#8-vertical-slice-人工试玩-gate) A–F 之前，不增加物种、Study、账号、公共大厅、长期存档、排行榜或移动端。

## 2. Scope 基线

### 必须交付

- 日本关东里山稻田边缘微湿地，7 × 7 Hex。
- Study 01 — A Living Paddy，Day 1–4，三次 Resolve/Watch。
- Internet + two clients + authoritative server；匿名 Room/Session/重连。
- 恰好一个环境观察员和一个生物观察员。
- 两套私有观察、两套干预能力、每人每天 2 Intervention Capacity。
- 共享 Notebook 的 Species、Observations、Hypotheses、Evidence、Relationships、Sources。
- 五个内容位，其中 `organism.jp-paddy.chironomid-proxy` 仅为 HOLD 的水田摇蚊功能群。
- 普通与减少动态 Watch、环境声景、UI/system 声、全静音等价通道。
- Stable / Recovering / Declining / Collapsed / Inconclusive Outcome。
- 键盘核心流、200% 缩放、语义 Canvas 网格、功能事件文字摘要。
- 科学事实/模型/抽象分层及玩家可访问来源。

### 明确不交付

- Study 02/03、额外物种、完整昼夜/季节、沙盒。
- 内置聊天/语音、好友、匹配、账号、云存档、公共分享。
- 背景音乐、成就、分数、教程关卡、游戏内论文阅读任务。
- 单人 bot、P2P/LAN、host-as-server、移动端布局。
- 任何为旧 species 名、旧字段或临时资产保留的兼容层。

范围变化必须先更新 [PRODUCT 决策记录](./PRODUCT.md#10-决策记录)和受影响验收标准，再排期；不能口头扩项。

## 3. Phase 0 完成条件

Phase 0 是契约锁定，不实现应用。全部完成才进入制作：

| 产出 | 所有者领域 | 本阶段 exit 条件 |
| --- | --- | --- |
| [PRODUCT](./PRODUCT.md) | Product | 边界、结果、roster Gate、指标、决策记录已明确 |
| [GAME_DESIGN](./GAME_DESIGN.md) | Product/Game | 四日循环、角色能力、权限矩阵、Notebook/Evidence、Outcome 可验收 |
| [UX_SPEC](../design/UX_SPEC.md) | UX | 完整状态、布局、异常、文案、键盘与无障碍可实现 |
| [ART_DIRECTION](../design/ART_DIRECTION.md) | Art/UX | 场景、物种、视觉与动效 token、审核流程已明确 |
| [AUDIO_DIRECTION](../design/AUDIO_DIRECTION.md) | Audio/UX | bus、响度、时序、科学 Gate、静音等价已明确 |
| [ASSET_MANIFEST](../design/ASSET_MANIFEST.md) | Art/Audio | P0 资产、ID、状态、格式、许可与依赖已列全 |
| [SCIENCE_MODEL](../science/SCIENCE_MODEL.md) | Science | 事实/模型/抽象接口及内容状态枚举可供实现消费 |
| [SCIENCE_LEDGER](../science/SCIENCE_LEDGER.md) | Science | VS 内容位与关键互动完成 Gate；HOLD 代理边界清楚 |
| `ARCHITECTURE.md` / `CONTENT_SCHEMA.md` | Engineering | 状态、协议、内容引用和 deterministic rule 与设计契约对齐 |

Phase 0 联合评审必须解决字段命名、Day 状态、信息私有性、代理可见性和 Outcome 输入的冲突；评审纪要将最终选择追加到对应决策记录。不得让实现者自行猜测。

## 4. 分层里程碑

每个里程碑都保持一个可运行、可检查的端到端产品层；不会同时铺开所有系统后再集成。

### M1 — 正式视觉生态箱（Phase 1）

目标：没有完整玩法，但已经像正式独立作品的可操作场景，不是灰盒。

交付：

- 7 × 7 关东里山水田微湿地、基础镜头和 Hex Inspect。
- 水/泥/稻株/草埂/水沟/云影/轻雨的正式风格 P0 资产。
- 五内容位按允许粒度进入构图；未通过科学艺术 Gate 的资产不能用具体 species 占位。
- UI shell、Role Lens/Day Plan/Notebook 样式、视觉 token、减少动态基础。
- 环境声景在场景中运行，无背景音乐。

Exit gate：

- [ ] 1440 × 900、1280 × 720、200% 缩放截图通过布局检查。
- [ ] 地形、水线、稻株和内容位在全景/Inspect 两级可读。
- [ ] 普通与减少动态镜头、天气和 idle 无信息缺失。
- [ ] 所有可见/可听资源均有 APPROVED manifest 记录。
- [ ] 使用 [Gate F](#gate-f--正式作品感) 同一 rubric 做预检；问题进入修正，不用后续玩法掩盖。

### M2 — 单个完整观察日（Phase 2A）

目标：两个真实客户端能完成一次 Observe → Plan → Advance → Watch → Reflect。

交付：

- Create/Join、Invite、相反角色、Ready、Study Brief。
- 权威 Room/PlayerSession/Role 和角色过滤 payload。
- 环境/生物 Lens、各自干预、2 Capacity、提交/撤销/冲突。
- 双方 Ready、3 秒取消、deterministic Resolve、10–12 秒 Watch、私有 Reflect。

Exit gate：

- [ ] 同 seed/初始状态/干预序列重复运行主要结果一致。
- [ ] 搭档客户端/网络 payload 中没有未共享的对方私有字段。
- [ ] 任一计划变化清除双方 Ready，冲突在 Resolve 前解决。
- [ ] 两端 Watch 事件顺序一致，静音和减少动态信息等价。
- [ ] 断线会暂停，不发生单端推进。

### M3 — 四日 Study + 可用 Notebook（Phase 2B）

目标：形成首个完整 10–15 分钟因果推理体验。

交付：

- Day 1–4 内容、三次 Resolve、至少两条可解释干预路径和 Inconclusive 路径。
- Observation 私有草稿/去精度分享。
- Hypothesis 创建、发布、revision、下一日预期。
- 自动/手动 Evidence provenance 和五种证据状态。
- Species/Relationships/Sources Gate 过滤；五类 Outcome。

Exit gate：

- [ ] 从 Create 到 Outcome 的双人 smoke flow 完整且不需数据库手工修正。
- [ ] 每个 Outcome 可追溯到 DayResult、干预、Observation、Hypothesis 和 abstraction。
- [ ] 不出现 Confirmed/Win/Lose/现实精确数值文案。
- [ ] 功能群代理在所有玩家/辅助技术表面不出现候选种学名或种级断言。
- [ ] Day 1 两份私有报告互补、组合后可推理，但不会各自直接给答案。

### M4 — 联机、无障碍与视听完成度（Phase 2C）

目标：把完整循环从“可玩”提升到可邀请真实玩家测试。

交付：

- 120 秒重连、Watch 事件边界恢复、Resolve idempotent retry。
- 全部加载/空/未知/断线/失败状态与文案。
- 键盘核心流、Canvas DOM 语义层、live regions、200% 缩放。
- 完整 P0 动画/音频、mix、captions、settings、实机性能修正。
- 内部事件日志与人工试玩记录模板。

Exit gate：

- [ ] [UX 人工走查](../design/UX_SPEC.md#12-人工-ux-走查脚本)全项通过。
- [ ] 重连不换角色、不泄露私有信息、不重复 Resolve。
- [ ] 候选构建 P0 资产无 BLOCKED/PLANNED，许可和审核完整。
- [ ] 浏览器声音被阻止、全静音、页面失焦与恢复均不阻塞。
- [ ] P0/P1 缺陷为 0；P2 仅可为不影响核心 gate 的修饰问题。

### M5 — 双人试玩 Gate（Phase 2D）

目标：用真实行为确认核心体验，而不是团队自评。

交付：5 对独立、未参与实现的玩家完成标准化会话；记录事件、观察员笔记、会后复述和截图评审。全部 A–F gate 通过后，Vertical Slice 才成立。

## 5. 实现工作包与依赖

| WP | 工作包 | 输入 | 可验证输出 | 阻塞后续 |
| --- | --- | --- | --- | --- |
| `WP-SCI` | Science/content Gate | SCIENCE_MODEL/LEDGER | 五内容位状态、关键互动、Observation copy、abstraction | M1 生物定稿、M3 Study |
| `WP-CONTENT` | Study 配置 | Game Design + Science | 初始状态、三次 Resolve 输入、Evidence/Outcome rules | M3 |
| `WP-SIM` | 纯 TS simulation | Content schema | deterministic DayResult、events、observer observations | M2/M3 |
| `WP-PROTO` | Room/protocol | role/privacy schema | authority、StateView/过滤、reconnect、idempotency | M2/M4 |
| `WP-WORLD` | Phaser world | Art assets + events | 7×7 render、camera、Inspect、Watch | M1/M2 |
| `WP-UI` | React shell/Notebook | UX + protocol | 全屏流、state/error/a11y | M1–M4 |
| `WP-ART` | 环境/生物/UI | Art Direction + Science | APPROVED P0 runtime assets | M1/M4 |
| `WP-AUDIO` | 声景/UI/system | Audio Direction + Science | APPROVED stems/cues/settings | M1/M4 |
| `WP-QA` | targeted validation | 各 acceptance | 自动检查 + 双人 smoke + a11y/视听走查 | 每个 exit gate |

关键路径：`WP-SCI → WP-CONTENT → WP-SIM → WP-PROTO/WORLD/UI → M3 → M4 → M5`。美术和音频可在科学允许的粒度上并行，但未批准 species 定稿不进入构建。

## 6. 内容与科学就绪 Gate

在制作每个可见事实、行为或资产前检查：

1. `contentId` 存在且没有在 UI/代码中写死 display/scientific name。
2. `gateStatus` 与 `playerVisibility` 有明确值。
3. 可见事实带 evidence refs；模型行为带 abstraction note 和 confidence。
4. `LOW/GAMEPLAY_ONLY` 不被写成现实事实。
5. HOLD 功能群代理只在功能群粒度支持 Study 01。

当前强制决策：

- `organism.jp-paddy.chironomid-proxy`：唯一组合为 `HOLD + PUBLIC_FUNCTIONAL_GROUP`，并只 allowlist `study.jp-paddy.living-paddy`。
- 原方案摇蚊候选学名不是正式 accepted roster，不能用于玩家 UI、资产 identity、种级关系、种级声音或 alt text。
- 其他四个 species 内容位在相应 Gate 完成前均视为制作阻塞，不能从本产品文档推导科学细节。

CI 内容验证至少检查：缺 Gate/来源/抽象、REJECTED 引用、HOLD 的 species 可见性、代理 forbidden species-name token、无效 evidence reference。具体 schema 由 `CONTENT_SCHEMA.md` 定义。

## 7. 验证策略

遵循最小充分验证；每层只跑与改变直接相关的高价值检查。

| 层 | 必须验证 | 不默认做 |
| --- | --- | --- |
| Simulation | deterministic resolution、核心已审互动、延迟效应、Outcome evaluation | 全参数组合、为 coverage 写大量单测 |
| Science/content | invalid evidence ref、missing taxonomy/Gate、missing abstraction、HOLD visibility | 自动生成科学内容 |
| Multiplayer | private payload leakage、双 Ready、resolve idempotency、reconnect、room lifecycle | 压测/public matchmaking |
| UI/UX | 一个完整双端 smoke、键盘核心流、200% 缩放、减少动态/静音、错误恢复 | 广泛视觉快照单测 |
| Art/audio | manifest 完整、实机构图、灰度/色觉、loop/响度、许可 | 未接入构建的资产批量评审 |
| Product | 5 对人工试玩 A–F | 用内部团队“感觉不错”代替真实试玩 |

每个里程碑交付记录：构建版本、seed、两端角色、检查清单、失败/跳过项和负责人。已有失败必须区分 pre-existing 与本次回归。

## 8. Vertical Slice 人工试玩 Gate

### 8.1 会话设置

- 5 对（10 人）独立测试；同一人不跨组重复，至少 4 对不了解实现和 Study 解法。
- 每对使用两台设备、两个浏览器 session 和现实语音/同处交流；测试者自行 Create/Join。
- 主持人只处理技术中断，不解释 UI、生态因果或下一步操作。
- 从点击 Create 到 Outcome 计时；经参与者同意记录屏幕/声音或使用逐分钟观察表。
- 使用不同 seed，但必须来自同一候选构建和同一 Study 配置版本。
- 技术故障导致未完成的会话不记入 A–E 分母，修复后补测；产品/理解问题导致未完成则记为未通过。

事件记录最小集：进入各状态时间、分享 Observation、发布/修订 Hypothesis、声明预期、提交干预/不干预、Ready/取消、Watch 略过、Evidence 更新、Outcome、断线/错误。日志不记录玩家自由文本和现实对话内容。

### Gate A — 交流确有必要

通过定义：至少 4/5 对在无提示下，双方各自口头或通过共享卡贡献至少一条角色专属观察，并把两类信息用于同一个判断；单端 UI 不泄露完成判断所需的另一方私有精度。

证据：事件日志 + 主持人记录一句合并判断 + 私有 payload 检查为 0 泄漏。

### Gate B — 玩家提出假设

通过定义：至少 4/5 对无提示发布一个符合“现象 + 可能因素 + 理由”的共享 Hypothesis；并在对话中出现“我觉得原因可能是……”或语义等价表达。

证据：Hypothesis revision 记录 + 主持人逐字/意译摘记。系统预填的完整答案不计。

### Gate C — 玩家主动验证

通过定义：至少 4/5 对在 Day 2 或 Day 3 明确声明下一日预期，并选择一次干预或不干预作为检验；选择发生在系统揭示结果之前。

证据：Hypothesis `expectedObservation` 时间戳早于 plan commit/Resolve + 对话摘记。

### Gate D — 出现“原来如此”

通过定义：至少 4/5 对在 Watch/Reflect/Outcome 后自发表达“原来如此”或语义等价的理解转变，并能共同复述一条 `Observation → Hypothesis → Intervention → Result` 链。复述可包含不确定性，不要求结论为“正确”。

证据：主持人摘记 + 会后 60 秒因果复述。仅看到 Outcome 文案后照读不计。

### Gate E — 推进一天令人期待

通过定义：至少 4/5 对在会后对“我会期待按下推进，看看生态箱下一天发生什么”评分 ≥ 4/5；观察中没有因演出冗长而连续两次要求单方面跳过。

证据：单题 Likert + Watch 略过/观察记录。

### Gate F — 正式作品感

从候选构建截取无调试元素的 Landing、Observe、Watch、Notebook、Outcome 五张 1440 × 900 截图和一段 10–12 秒 Watch。两位未参与该画面制作的评审分别检查：

1. 一眼可识别自然观察手册 + 活水田微型生态箱；
2. 生态箱是主视觉，非 Dashboard；
3. 物种/功能群、地形、角色与交互状态清楚；
4. 无临时占位、风格断裂、错误比例暗示或未审科学断言；
5. 普通/减少动态与静音字幕版本信息等价；
6. 截图可作为正式独立作品画面，不需解释“之后会补美术”。

通过定义：两位评审的六项均通过；任一项失败先修核心体验/资产再复评。

### 8.2 附加发布门槛

- 5 对中至少 4 对从 Create 到 Outcome 在 10–15 分钟完成。
- 5 对中至少 4 对无需主持人解释即可完成角色选择、分享、干预与 Advance。
- P0/P1 产品、隐私、科学、无障碍缺陷为 0。
- A–F 任一失败：不增加内容；将失败映射回对应文档和里程碑修正，使用相同设置补测至少 3 对新玩家。补测只替换失败 gate 的证据，不掩盖其他失败。

## 9. 验收追踪矩阵

| 要求 | 权威规格 | 实现 gate | 人工证据 |
| --- | --- | --- | --- |
| 双人 B+C | [PRODUCT §6](./PRODUCT.md#6-核心体验支柱)、[GAME_DESIGN §5–6](./GAME_DESIGN.md#5-角色能力) | M2 privacy/role tests | Gate A |
| 10–15 分钟 | [PRODUCT §2/7](./PRODUCT.md#2-vertical-slice-成功结果) | M3 full smoke timing | 附加门槛 |
| 一项 Study / 五内容位 | [GAME_DESIGN §8](./GAME_DESIGN.md#8-study-01-脚本与节奏) | content validation | 会话版本记录 |
| Advance Day | [GAME_DESIGN §4](./GAME_DESIGN.md#4-权威-day-状态机)、[UX §5.5](../design/UX_SPEC.md#55-advance-day) | M2 deterministic/sync | Gate C/E |
| Notebook/Hypothesis/Evidence | [GAME_DESIGN §7](./GAME_DESIGN.md#7-notebookhypothesis-与-evidence)、[UX §6](../design/UX_SPEC.md#6-notebook-体验) | M3 provenance tests | Gate B–D |
| 无障碍 | [UX §9–10](../design/UX_SPEC.md#9-键盘与焦点模型) | M4 walkthrough | 附加 P0/P1 门槛 |
| 视觉/动效 | [ART_DIRECTION](../design/ART_DIRECTION.md) | M1/M4 asset checks | Gate F |
| 声音 | [AUDIO_DIRECTION](../design/AUDIO_DIRECTION.md) | M4 mix/silent checks | Gate E/F |
| 科学诚实 | [PRODUCT §5](./PRODUCT.md#5-内容基线与科学发布契约) | Science/content CI | Gate D/F |
| 功能群代理 HOLD | [PRODUCT §5](./PRODUCT.md#5-内容基线与科学发布契约)、[ASSET_MANIFEST §4.2](../design/ASSET_MANIFEST.md#42-代理专门约束) | forbidden-token/visibility test | UX walk + Gate F |

## 10. 风险与应对

| 风险 | 最早信号 | 当前设计应对 | 停止条件 |
| --- | --- | --- | --- |
| 私有信息太弱，单人即可判断 | 测试者不交流也能推进 | 降低公共/单端精度，重做 Day 1 互补报告 | Gate A 失败 |
| 私有信息像拼密码 | 玩家只报词条，不谈生态解释 | 让两端观察同一状态、保留多个合理假设 | Gate B/D 失败 |
| Watch 太慢或不可读 | 连续略过、事件复述失败 | 保持 2–4 焦点、10–12 秒，修区域提示 | Gate D/E 失败 |
| Notebook 打断看世界 | 玩家长时间停在表单，不回生态箱 | 三步短创建器、世界暂停、报告一键生成草稿 | 超过 15 分钟且操作时间集中在表单 |
| 科学内容阻塞美术/Study | P0 asset 持续 BLOCKED_SCIENCE | 先解决 Gate 或缩回抽象粒度；不偷换近似 species | 必须内容位无合法玩家表现 |
| 代理被误认为确定 species | 玩家说出候选种或 UI/asset 泄露学名 | 功能群标签、稳定 proxy ID、forbidden-token 检查 | 任一玩家/辅助技术表面泄露 |
| 视听完成度掩盖因果 | 玩家喜欢画面但不能复述变化 | Outcome provenance、事件摘要、Reflect 互补 | Gate D 失败 |
| 重连破坏共同节奏 | 单端继续或 Watch 重播 | PeerPaused、事件边界恢复、idempotent resolve | 重连 smoke 失败 |

## 11. Vertical Slice Definition of Done

- [ ] Phase 0 全部契约联合评审，无字段/时序/可见性冲突。
- [ ] M1–M4 exit gate 全部通过，检查结果记录在候选构建上。
- [ ] 五个内容位按科学允许粒度可见；HOLD 代理从数据到资产到无障碍文案均无种级泄露。
- [ ] 一局四日、三次 Advance、完整 Notebook、五类 Outcome、重连可端到端运行。
- [ ] P0 资产全部 APPROVED，来源/许可/审核可追溯；无临时/旧格式兼容资产。
- [ ] 目标浏览器/视口、键盘、200% 缩放、减少动态、静音与断线路径通过最小充分验证。
- [ ] 5 对人工试玩满足 A–F 和附加发布门槛。
- [ ] 未通过 gate 的问题已经修复并用新玩家补测，而非降低门槛或扩充内容。
- [ ] 团队做出书面 go/no-go：只有 go 才规划额外 species 或 Study。

## 12. 关联文档

- [产品规格与决策记录](./PRODUCT.md)
- [玩法、信息矩阵和 Study 脚本](./GAME_DESIGN.md)
- [UX、错误状态和无障碍](../design/UX_SPEC.md)
- [美术与动效 token](../design/ART_DIRECTION.md)
- [声音与音频 token](../design/AUDIO_DIRECTION.md)
- [资产生产/审核清单](../design/ASSET_MANIFEST.md)
- [科学模型](../science/SCIENCE_MODEL.md)
- [科学台账](../science/SCIENCE_LEDGER.md)
