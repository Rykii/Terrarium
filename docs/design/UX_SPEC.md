# Terrarium Vertical Slice UX 规格

> 状态：Phase 0 基线
>
> 产品边界：[PRODUCT](../product/PRODUCT.md)
>
> 游戏规则：[GAME_DESIGN](../product/GAME_DESIGN.md)
>
> 视觉 token：[ART_DIRECTION](./ART_DIRECTION.md)

## 1. 体验原则

1. **先看世界，再看报告。** 生态箱始终是主角，UI 不覆盖为全屏数据面板。
2. **共享画面建立语境，专业 Lens 提供差异。** 私有信息有清晰角色标记，玩家知道“为什么搭档看不到”。
3. **计划承诺可撤销到最后一刻。** 干预在 Resolve 前是预览；Advance 有双方确认和 3 秒取消窗口。首次确认角色是权限绑定，不可撤销或切换。
4. **用趋势和语言承载意义。** 默认说“正在明显变浅”，不展示伪精确现实数值。
5. **证据不是判题。** Hypothesis 可以被修订，Inconclusive 是有效结果。
6. **信息通道有冗余。** 颜色、动画、空间声都不能成为唯一线索。

## 2. 支持范围与布局基线

### 2.1 设备与输入

- 设计视口：1280 × 720 至 2560 × 1440，默认验证 1440 × 900。
- 低于 1280 × 720 时显示明确的“需要更大窗口”阻塞页，仍允许复制房间链接和退出；不挤压成不可用布局。
- 支持键盘 + 指针设备。所有核心操作必须只用键盘完成。
- 触屏、移动端、游戏手柄和浏览器缩放专用布局不属于 Vertical Slice；200% 页面缩放下仍必须完成核心流，允许 Notebook 覆盖生态箱。

### 2.2 游戏主界面区域

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Study / Day / connection      shared status       role / settings   │ 56
├──────────────┬───────────────────────────────────────┬───────────────┤
│ Role Lens    │                                       │ Day Plan      │
│ 280–320      │         7 × 7 Living Diorama          │ 300–340       │
│ collapsible  │                                       │ collapsible   │
│              │                                       │               │
├──────────────┴───────────────────────────────────────┴───────────────┤
│ Notebook drawer tab / selected Hex summary / Advance Day            │ 64
└──────────────────────────────────────────────────────────────────────┘
```

- 中央生态箱在 1440 × 900 下至少占可用面积的 58%。
- 左侧 Role Lens 只显示当前玩家的专业信息；右侧 Day Plan 显示双方计划的共享部分和自己的详细参数。
- Notebook 从底部打开为 70–85% 高抽屉；桌面宽度不足或 200% 缩放时改为全屏 dialog。
- 面板可收起，但关键连接、Day、双方 Ready 和 Advance 状态始终可见。
- 不使用持续显示的 minimap、资源条、任务追踪器或多指标仪表盘。

## 3. 信息架构

### 3.1 全局层级

```text
Landing
├─ Create Experiment
├─ Join Experiment
└─ Settings

Room
├─ Invite / Waiting
├─ Discipline Select
└─ Study Brief

Study
├─ Living Diorama
├─ Role Lens
├─ Day Plan
├─ Field Notebook
│  ├─ Species
│  ├─ Observations
│  ├─ Hypotheses
│  ├─ Evidence
│  ├─ Relationships
│  └─ Sources
├─ Watch / Reflect
└─ Outcome
```

### 3.2 持久导航

Study 内只保留三处顶层入口：生态箱（默认）、Notebook、设置。Role Lens 和 Day Plan 属于当前生态箱上下文，不作为页面。任何页面关闭后回到原 Day、镜头和选中 Hex。

## 4. 完整屏幕与状态清单

| ID | 屏幕/状态 | 主任务 | 主要操作 | 完成/退出条件 |
| --- | --- | --- | --- | --- |
| `S00` | Landing | 理解产品并选择创建/加入 | 创建实验、输入邀请码、设置 | 进入 Room 或 Settings |
| `S01` | Create Pending | 等待房间建立 | 取消 | 创建成功进 S02，失败进 E01 |
| `S02` | Invite / Waiting | 邀请第二位玩家 | 复制链接/Code、离开 | 两人到齐进 S03 |
| `S03` | Discipline Select | 形成一环境 + 一生物组合 | 选角色、Ready、离开 | 双方 Ready 进 S04 |
| `S04` | Study Brief | 理解问题、限制和角色 | 展开模型说明、确认进入 | 双方确认进 S10 |
| `S10` | Day Observe | 检查共同世界与私有 Lens | 检查 Hex、移动镜头、分享 Observation | 随时进 S11/S12 |
| `S11` | Notebook | 记录与连接观察 | 浏览、创建/修订 Hypothesis、看来源 | 关闭回原状态 |
| `S12` | Intervention Plan | 预览并提交本角色计划 | 选工具/Hex、确认、不干预 | 提交回 S10，计划显示 ready-to-ready |
| `S13` | Ready Check | 双方确认推进 | Ready/取消 | 双方 Ready 进 3 秒倒计时 |
| `S14` | Resolving | 等待权威计算 | 无；可开无障碍状态文本 | 成功进 S15，失败进 E05 |
| `S15` | Watch | 观看同步变化 | 检查事件摘要；双票略过 | 时间轴结束进 S16 |
| `S16` | Reflect | 阅读各自专业报告并共享观察 | 分享、关联 Evidence、继续 | 非最终日双方继续进 S10；Day 4 进 S20 |
| `S20` | Outcome | 理解本局结论与不确定性 | 选关键 Evidence、看抽象/来源 | 返回首页或新 seed 重来 |
| `S30` | Settings | 调整显示、声音、动态与输入 | 修改设置、恢复默认 | 关闭回来源状态 |
| `E01` | Room Create Error | 恢复建房 | 重试、返回 | 创建成功或返回 |
| `E02` | Invalid/Expired Code | 修正加入 | 修改 Code、返回 | 加入成功或返回 |
| `E03` | Room Full/Role Conflict | 解释不可加入/占位变化 | 返回、重新选择 | 用户动作后退出 |
| `E04` | Peer Paused | 等待搭档重连 | 查看自己的 Notebook、离开 | 重连恢复或超时 E06 |
| `E05` | Resolve Error | 保持最后提交状态并安全重试 | 双方重试、退出 | 成功恢复或退出 |
| `E06` | Session Ended | 解释实验中止 | 返回首页 | 返回 |
| `E07` | Unsupported Viewport | 要求增大窗口 | 复制邀请、退出 | 视口满足后自动恢复 |

## 5. 关键交互规格

### 5.1 创建、加入与角色选择

- Invite Code 为 6 位不易混淆的大写字符，视觉分组为 `ABC DEF`；粘贴时忽略空格，不静默修正其他字符。
- “复制邀请链接”成功后按钮文案变为“已复制”，持续 2 秒，并有 polite live region 提示。
- 显示名 1–16 个可见字符；不做账号唯一性。空值时使用“观察员 1/2”，由加入顺序决定。
- 角色卡并列显示“能看见”和“能改变”，不显示难度或推荐给“高手”。
- 已占用角色显示搭档名和“已选择”，不可聚焦为可选按钮。
- 首次成功确认角色即绑定当前 seat，并立刻获得对应 private view；绑定后直到 Room 销毁都不能切换。Ready 只控制是否开始，不改变角色。

### 5.2 检查 Hex

- 指针点击或键盘焦点选中 Hex；同一时间仅一个主选中。
- 选中轮廓、短标签和 Role Lens 更新同步发生，不自动移动镜头到遮挡 UI 下方。
- 公共摘要先列可共同看见的环境与生物视觉线索；角色私有区用角色图标 + 文案明确标记“仅你可见”。
- 无数据时写“本日没有足够清晰的专业观察”，不能用空白或 `—` 冒充零。
- 关闭/切换 Hex 不丢失已起草的 Observation。

### 5.3 分享 Observation

1. 在私有 Lens 的一条观察上选择“记入 Notebook”。
2. 预览卡明确对比“你的专业读数”和“搭档将看到的摘要”。
3. 默认创建私有草稿；选择“分享给搭档”才发布定性副本。
4. 发布后公共时间线出现作者角色、Day 和区域；搭档收到安静的 Notebook 标记，不弹阻塞窗。
5. 分享不可撤回为私有，避免搭档已经读取后的假隐私；可追加更正，不可删除来源记录。

### 5.4 计划干预

- 先选工具，再选目标；界面持续显示费用、剩余 Capacity、合法目标和模型方向。
- 合法/非法不能只靠绿/红：合法目标有实线轮廓与“可放置”，非法目标有斜纹/叉号与具体原因。
- 第一次确认只加入计划，不立即改变生态箱；计划卡可编辑、撤销。
- 搭档看到类别、区域和费用，但看不到专业预览、精确适宜性或模型参数。
- 冲突在双方提交计划时显示到相关 Hex，并要求至少一人修改；服务器不使用隐式优先级。
- “本日不干预”是和工具同层级的明确选择，提交后显示“保留当前状态”。

### 5.5 Advance Day

- 主按钮文案随状态变化：`先提交今日计划` → `我已准备推进` → `等待搭档` → `3…2…1…`。
- Ready 按钮旁显示自己的计划摘要；不能在不知道自己提交了什么时 Ready。
- 只有双方都有 committed plan 或明确不干预时可 Ready。
- 计划或共享 Hypothesis 变化清除双方 Ready，并在两端显示谁改变了“计划/共同记录”，不显示私有内容。
- 倒计时可由任一人取消。Resolve 开始后按钮锁定并播报“正在推进至第 N 日”。

### 5.6 Watch 与 Reflect

- Watch 开始收起两侧面板，让生态箱占据焦点；顶部保留 Day 与可暂停原因说明。
- 事件摘要以 1–4 的编号和区域名同步出现；不使用战斗日志语气。
- 默认不允许单人快进。5 秒后两端各自可投票略过；只有双票才结束。
- Watch 结束先停在新的生态状态 1 秒，再展开私有 Reflect；避免报告抢走变化结果。
- Reflect 以“我们观察到”描述现象，以“可能/模型显示”描述解释。玩家可一键生成去精度 Observation 草稿。

## 6. Notebook 体验

### 6.1 全局行为

- Notebook 打开时世界保持暂停；多人状态仍在线，搭档可独立操作自己的界面。
- 顶部显示 Day 筛选和 6 个固定分区，不根据空内容隐藏入口。
- 新内容用小圆点和文本“1 条新证据”表示；查看后消除，不用红色告警。
- 所有卡都显示 provenance：Day、角色/系统、区域、模型观察或科学资料、可见性。

### 6.2 Species

每个内容位卡片依次显示：玩家名、角色插画、识别特征、在本模型中的角色、Science Gate 标签、来源/抽象入口。

- accepted scientific name 只在 `gateStatus=APPROVED` 且 `playerVisibility=PUBLIC_SPECIES` 时出现。
- `organism.jp-paddy.chironomid-proxy` 显示“水田摇蚊功能群”“功能群代理”“种级身份未作为本体验的确定结论”；学名行完全不存在，不显示空占位。
- HOLD 不是警告玩家内容“有错”，而是清楚区分粒度；不可用 tooltip 隐藏关键信息。

### 6.3 Observations

- 默认按 Day 倒序，再按环境/生物/共享分组。
- 筛选项：Day、区域、来源角色、对象；无全文高级搜索。
- 私有卡左上角有锁图标和“仅你可见”；共享后新增共享副本，不改变原始卡。
- 卡片可拖入 Hypothesis 仅作为指针增强；同等功能必须有“关联到…”按钮。

### 6.4 Hypotheses

创建器分三步且可在同一 panel 内完成：

1. **现象**：选择至少一张已共享 Observation。
2. **解释与预期**：填写可能因素、理由、下一日预期。
3. **发布**：预览完整句子、可见性和“不是科学定论”说明。

状态条顺序固定为 `证据不足 → 微弱支持 → 支持 → 强支持`，`与预期相反`从主轴分叉显示，避免被理解为从低分到高分的游戏等级。每次 revision 以时间线呈现，“当前版本”清楚标记。

### 6.5 Evidence

- 自动 Evidence 显示来自哪些 DayResult/Observation 以及为什么影响状态。
- 玩家手动关联 Observation 时只能作为“玩家认为相关”，不能直接改变系统状态。
- 支持和反驳并列，不把反驳折叠到次级区域。
- `INSUFFICIENT` 的原因必须可读：观察期不足、信号冲突或缺少对应观察。
- 文案禁用：`已证实`、`正确`、`错误答案`、`真实性`、`胜率`。

### 6.6 Relationships 与 Sources

- Relationships 只显示本局已揭示节点/边；未知边不画问号海洋。
- 节点形状与文字同时区分环境因子、species 与 functional group proxy。
- 边有“本局观察”“科学资料”“模型抽象”来源标签，可同时存在。
- Sources 按玩家刚查看的内容提供上下文入口；不要求离开 Study 阅读论文。
- HOLD 代理不展示种级来源、种级关系或暗示可识别到具体种的插图说明。

## 7. 文案系统

### 7.1 语气

- 观察手册式：冷静、具体、好奇，不命令、不夸张。
- 现象先于解释：“东南水面比昨日更窄”优于“生境正在恶化”。
- 不确定性自然表达：“可能有关”“目前较支持”“仍有其他解释”。
- 干预不写成能力技能：“局部补水”而非“水之祝福”。

### 7.2 固定术语

| 使用 | 不使用 |
| --- | --- |
| Study / 研究 | Mission / Quest / 任务 |
| Observation Day / 观察日 | Turn / 回合 |
| Intervention Capacity / 干预余量 | Action Point / 行动点 |
| Advance Observation Day / 推进观察日 | End Turn / 结束回合 |
| Outcome / 结果 | Win / Lose / 胜负 |
| 与预期相反 / 微弱支持 / 支持 / 强支持 / 证据不足 | Confirmed / Correct / 证实 / 正确 |
| 模型读数 / 游戏化简化 | 真实值 / 精确预测 |
| 功能群代理 | accepted species、正式物种（当 Gate 为 HOLD） |

### 7.3 错误文案结构

`发生了什么 + 已保留什么 + 玩家可以做什么`。

示例：`本次观察日没有计算完成。你们已提交的计划仍然保留。双方都在线后可以重试。`

不显示堆栈、错误码或把责任归给搭档；诊断 ID 可放在可复制的详情中。

## 8. 网络、等待与异常状态

### 8.1 连接可见性

- 顶栏持续显示双方状态：在线、连接不稳、重连中、离线。
- 连接不稳不抢占焦点；只有核心动作受阻时升级为 banner。
- 不显示毫秒延迟数值给普通玩家；使用“连接稳定/不稳”。

### 8.2 Peer Paused

- 搭档断线 2 秒后出现非模态顶部 banner，并停止 Ready 倒计时/Watch。
- 10 秒后升级为居中 panel，显示 120 秒宽限期的定性进度和可用操作。
- 已连接者可以阅读自己的 Notebook 与 Sources，不能修改共同状态。
- 搭档回来后提示“已重新连接，将从最近事件继续”，双方确认后恢复；不自动在玩家还未看清时播放。

### 8.3 Resolve 错误

- 客户端保持前一 Day 画面和 committed plan；不渲染半成品 DayResult。
- 重试需要双方在线但无需重新 Ready；请求 idempotent，同一 resolve ID 不重复结算。
- 连续失败时允许安全结束 session；Outcome 不应基于不完整状态生成。

## 9. 键盘与焦点模型

### 9.1 全局键位

| 键位 | 行为 |
| --- | --- |
| `Tab` / `Shift+Tab` | 按视觉顺序移动到顶栏、左 Lens、生态箱、右 Plan、底栏 |
| 方向键 | 在 Hex 网格内按空间邻接移动焦点；在列表内移动选项 |
| `Enter` / `Space` | 选中 Hex、触发按钮、确认选项 |
| `Esc` | 关闭最上层非阻塞 panel；有未保存草稿时先提示 |
| `N` | 打开/关闭 Notebook；输入框聚焦时不触发 |
| `L` | 展开/收起 Role Lens；输入框聚焦时不触发 |
| `?` | 打开当前上下文快捷键帮助 |

不为 Advance 设置单键快捷键，避免误触共同承诺。

### 9.2 焦点规则

- 打开 dialog 后焦点进入标题后的首个可操作项，焦点被约束在 dialog；关闭后回到触发元素。
- Watch 开始时不强行移动键盘焦点；screen reader 收到状态播报，事件摘要可按顺序浏览。
- 网格使用单一 tab stop + roving focus；Hex accessible name 包含坐标、地形、公共状态和“有仅你可见观察”，不朗读私有全文。
- 任何异步更新不得把焦点重置到页面顶部。

## 10. 无障碍要求

### 10.1 视觉与文本

- 所有普通文本/背景对比度至少 4.5:1，大号文本和关键图形至少 3:1；以实现测量为准。
- 角色、状态、Evidence 和合法目标至少使用颜色 + 形状/图标 + 文字中的两种。
- 支持 200% 浏览器缩放，不丢失创建、分享、干预、Ready、Reflect 或 Outcome 功能。
- 正文最小 16 px，辅助文字最小 14 px；不把学名或来源缩成难读脚注。
- 焦点环至少 2 px，和相邻颜色对比至少 3:1，不被面板裁切。

### 10.2 动态与闪烁

- 遵循 `prefers-reduced-motion`，并在 Settings 提供显式“减少动态”。
- 减少动态模式保留 Watch 的事件顺序、区域、状态变化和时长语义，用淡化/静态阶段替代移动、缩放和粒子。
- 不产生每秒 3 次以上闪烁；雷雨等环境效果也不得全屏闪白。
- 镜头自动移动只发生在首次 Establishing Shot；之后提示关键区域但不抢夺玩家镜头。

### 10.3 声音

- 功能信息必须有同步文字/视觉版本；静音玩家不会漏掉事件、搭档状态或 Evidence 更新。
- 总音量、环境、生物、UI 可分别调整；默认无音乐层。
- 生物音声必须通过科学与资产审核，功能群代理不得使用暗示具体物种的录音。
- 细则见 [AUDIO_DIRECTION](./AUDIO_DIRECTION.md#8-音频无障碍与设置)。

### 10.4 屏幕阅读器

- 页面、dialog、Notebook 分区、角色 Lens、计划和 Outcome 有语义 heading。
- 状态更新区分 polite（复制成功、新观察）与 assertive（搭档断线、Resolve 失败）。
- Canvas/Phaser 生态箱必须提供同步的可操作 DOM 网格或等价语义层；不能只给整张画布一段 alt text。
- Watch 事件有按发生顺序的文本列表，包含 Day、区域、现象，不自动朗读所有装饰动画。

### 10.5 认知负荷

- 单次 Watch 突出 2–4 个事件；单个教学提示只要求一个动作。
- 专业词旁提供短释义，Sources 和完整抽象说明按需展开。
- 倒计时只用于可取消的 3 秒 Advance 确认，不用于观察、阅读或选择干预。
- 玩家可以在非 Resolve 时随时暂停阅读，不受搭档操作关闭自己的面板。

## 11. UX 状态与组件契约

### 11.1 必须实现的组件

| 组件 | 必要状态 |
| --- | --- |
| Primary/Secondary/Text Button | default、hover、focus、pressed、disabled、busy |
| Role Card | available、selected-self、occupied-peer、ready、locked |
| Connection Badge | online、unstable、reconnecting、offline |
| Observation Card | private、shared、draft、corrected、new |
| Hypothesis Card | draft、published、revised；五种 Evidence 状态 |
| Intervention Tool | available、selected、insufficient-capacity、invalid-target、committed |
| Hex | default、hover、keyboard-focus、selected、legal-target、invalid-target、event-highlight |
| Notebook Tab | default、active、new-content、disabled-by-state |
| Advance Control | incomplete-plan、ready-available、self-ready、waiting-peer、countdown、resolving |
| Inline/Banner/Dialog Error | info、warning、blocking、recoverable |

每个状态的视觉规范见 [ART_DIRECTION](./ART_DIRECTION.md#6-ui-视觉-token)，真实资产见 [ASSET_MANIFEST](./ASSET_MANIFEST.md)。

### 11.2 数据缺失原则

- `loading`：显示与布局匹配的静态骨架，超过 1 秒显示文字；不模拟生态数值。
- `empty`：解释为什么为空以及下一步，例如“你还没有分享 Observation”。
- `unknown`：明确写“不知道/证据不足”，与空列表不同。
- `gated`：科学内容不可发布时隐藏事实正文，并显示合适粒度（如功能群）或阻止构建；不显示未经审阅 fallback。

## 12. 人工 UX 走查脚本

每个候选构建至少完成：

1. 两个全新浏览器 session 完成创建、邀请码加入、相反角色选择。
2. 环境角色共享水/土/光/温度观察，确认生物端只收到去精度摘要。
3. 生物角色共享群体/活动观察，确认环境端没有原始私有字段。
4. 创建并修订一个 Hypothesis，确认 revision 和 Evidence provenance。
5. 双方提交冲突干预，确认 Resolve 前阻止；修改后清除双方 Ready。
6. 在 3 秒倒计时取消，再成功 Resolve；普通和减少动态模式分别走一次。
7. Watch 中断开一端，重连后从事件边界同步恢复且角色不变。
8. Day 4 检查五类 Outcome 模板中的当前一类、模型抽象和 Sources。
9. 全程只用键盘重复核心流；200% 缩放完成一次分享、干预与 Ready。
10. 检查功能群代理在 Room、Study、Lens、Notebook、Watch 摘要、Outcome、accessible name 中均无种级学名或 LOW 种级断言。

## 13. UX 验收标准

- [ ] [第 4 节](#4-完整屏幕与状态清单)所有状态都有可进入、可退出和错误恢复路径。
- [ ] 1440 × 900 下生态箱占主视觉，1280 × 720 核心控件无遮挡；200% 缩放仍可完成核心流。
- [ ] Create → Join → Role → Brief → 四日循环 → Outcome 不依赖主持人或外部说明。
- [ ] 私有信息在发布前有明确可见性，分享前能预览搭档将看到的去精度内容。
- [ ] 干预为可撤销计划，双方 Ready 和倒计时规则与 [GAME_DESIGN](../product/GAME_DESIGN.md#4-权威-day-状态机) 一致。
- [ ] Notebook 六个分区可用，Hypothesis revision 与 Evidence provenance 可追溯。
- [ ] 键盘、屏幕阅读器语义层、对比度、减少动态和静音等价通道通过人工走查。
- [ ] 所有加载、空、未知、断线、Resolve 失败和科学 gated 状态有明确文案。
- [ ] 玩家可见文案不使用 Win/Lose、Confirmed 或对模型数值的现实精确承诺。
- [ ] `organism.jp-paddy.chironomid-proxy` 始终显示为功能群代理，学名字段和种级断言不渲染。

## 14. 关联文档

- [产品决策与科学发布契约](../product/PRODUCT.md)
- [玩法、权限矩阵和 Notebook 规则](../product/GAME_DESIGN.md)
- [视觉与动效规范](./ART_DIRECTION.md)
- [声音与音频无障碍](./AUDIO_DIRECTION.md)
- [资产生产清单](./ASSET_MANIFEST.md)
- [里程碑与试玩 gate](../product/MVP_PLAN.md)
