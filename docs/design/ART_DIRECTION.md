# Terrarium Vertical Slice 美术方向

> 状态：Phase 0 基线
>
> 方向：**Modern Naturalist Journal × Living Miniature Diorama**
>
> UX 布局：[UX_SPEC](./UX_SPEC.md)
>
> 生产清单：[ASSET_MANIFEST](./ASSET_MANIFEST.md)

## 1. 视觉命题

画面像一块被带回工作台观察的关东里山水田边缘微湿地：中央是有水、泥、稻株、草埂和微小活动的立体生态切片；周围 UI 像一本现代自然观察手册，纸张温暖、排版克制、标记精确。它应当有手工观察感，但不能仿古、脏乱或像儿童贴纸册。

三个关键词：

- **Living**：水、稻、天气与生物在不抢戏的细微运动中持续活着。
- **Legible**：一眼分清地形、五个内容位、角色信息与可操作状态。
- **Honest**：物种识别特征受科学资料约束；比例放大、时间压缩和功能群代理均明确为观察表现。

## 2. 构图与镜头

### 2.1 生态箱

- 7 × 7 pointy-top Hex，三分之四俯视的 2D diorama；统一约 30° 俯角，不在同一场景混用透视。
- 设计基准下单 Hex 可见宽度约 88 px；实际渲染随视口等比缩放，不能小于可辨认五类地表的尺寸。
- 棋盘边缘不是发光游戏边框，而是自然断面：泥土、浅水沟和草埂形成一块完整微景观。
- 建议视觉区：浅水田为主体，小水沟形成一条可读连通带，草埂形成高边，泥/腐殖区域作为局部对比。具体 Hex 配置由 Study 内容决定。
- 公共视觉必须在关闭 UI Lens 时仍读得出水面范围、湿/干泥、稻株密度、当前天气和明显活动热点。

### 2.2 镜头状态

| 状态 | 构图 | 动作 |
| --- | --- | --- |
| Establishing | 完整棋盘 + 少量自然边缘 | 开局一次 4 秒缓入；减少动态为静态淡入 |
| Observe | 80–110% 缩放，可平移 | 玩家控制；无自动追踪 |
| Inspect | 选中 Hex 位于中央安全区 | 仅在 Hex 被 UI 遮挡时做 ≤ 160 px 短平移 |
| Intervention Preview | 目标及影响范围都在安全区 | 不旋转镜头，不切场景 |
| Watch | 面板收起、全盘可见 | 只用一次 ≤ 8% 的极缓推近；事件靠区域提示而非频繁追焦 |
| Outcome | 四日静态对照或短时间线 | 不再操纵实时生态箱 |

禁止屏幕震动、快速变焦、频繁镜头切换和战斗式命中停顿。

## 3. 世界材质与光

### 3.1 材质语言

- **水**：低饱和蓝绿、半透明浅层、细小高光；可看见泥底，不做热带蓝色镜面。
- **泥**：暖灰褐，湿润时暗且有柔和反光，干燥时更浅并出现克制纹理；裂纹仅在模型状态要求时出现。
- **稻株/草**：以成簇轮廓和方向性叶片建立节奏，避免每根叶片同样清晰造成噪点。
- **腐殖质**：小范围深褐碎片层，不呈现垃圾或污染视觉。
- **人造干预**：使用朴素、小尺度、可移除的田间材料；形状清楚但色彩不压过生态主体。

所有材质使用真实绘制/生成后人工校验的资产。不得用 CSS 方块、emoji、文本符号或临时代码图形替代可见环境和生物资产。

### 3.2 光照时段

Vertical Slice 只有一套日间基础光 + 三种天气调制：晴薄云、阴、轻雨。

- 主光来自左上，阴影柔软、方向统一。
- Day 变化以色温和云影轻微偏移表达，不做四套完整昼夜循环。
- 轻雨降低整体对比但不降低文字/操作轮廓对比。
- 不使用电影式浓雾、神秘绿光或高饱和夕阳掩盖生态读数。

## 4. 生物视觉规格

### 4.1 通用 Species Visual Sheet

每个可发布 species 内容位必须在出资产前完成一张 Visual Sheet，含：

1. `contentId`、Gate 状态、资料 review date 与 evidence refs；
2. 俯视/三分之四视图的关键 silhouette；
3. 经科学审阅的识别特征与“不可改错”清单；
4. 配色与不同背景下的明度轮廓；
5. 与稻株、Hex 和其他生物的现实比例 + 游戏显示倍率；
6. locomotion、idle、feed、react、breed cue、die/disappear 的关键姿势；
7. 合法栖息位置和遮挡规则；
8. 不允许从 LOW/GAMEPLAY_ONLY 推导的外观或行为。

“形可简化、识别性不可乱”。显示倍率用于可读性，Species/Inspect 中固定说明“微小生物为便于观察而放大”；不能用放大后的画面暗示现实比例。

### 4.2 Vertical Slice 五个内容位

| contentId | 识别与造型重点 | 屏幕表现 | 科学限制 |
| --- | --- | --- | --- |
| `organism.jp-paddy.rice` | 成簇叶片、株形和水田中的空间锚点；细节待 Visual Sheet 审核 | 环境主体，1× 视觉比例 | 识别特征从 APPROVED taxonomy/habitat 资料读取 |
| `organism.jp-paddy.leafhopper` | 小型昆虫清晰轮廓；颜色/斑纹待审核 | 检查/Watch 中适度放大，群体用少量个体 + 活动纹理 | 不凭常识补斑纹、行为或关系 |
| `organism.jp-paddy.chironomid-proxy` | 非诊断性的功能群活动表现，不塑造成可识别的某一 accepted species | 微小活动纹理、少量功能群形态提示；卡片明确“功能群代理” | `gateStatus=HOLD`、`playerVisibility=PUBLIC_FUNCTIONAL_GROUP`；禁止候选种学名、种级识别图和种级 alt text |
| `organism.jp-paddy.spider` | 轮廓、足姿和运动节奏待科学 Visual Sheet | 单体清晰、运动克制，不做怪物化捕食演出 | 捕食对象和行为必须有 Ledger 支持/抽象标注 |
| `organism.jp-paddy.frog` | 体形与识别特征待 taxonomy revision 审核 | 作为较大视觉锚点，仍不拟人化 | accepted/historical name 与特征不能写死在美术文件名或图中文字 |

### 4.3 生物风格边界

允许：形状简化、纹理减少、轻微显示放大、动作可读性增强、同群体数量抽象。

禁止：

- 大眼、笑脸、眉毛、装备、拟人手势或宠物式反应；
- 为“可爱”更改关键体形、斑纹或运动方式；
- 血液、战斗冲击、伤害数字；
- 同一内容位跨动作改变颜色/结构；
- 让功能群代理呈现某一候选种的诊断性细节。

## 5. UI 风格

### 5.1 形态

- 面板像现代野外记录夹页：暖浅纸底、细墨线、有限圆角、轻微纸纤维；不使用仿旧污渍和卷轴边。
- 生态箱周围的 UI 是安静框架，不使用高亮霓虹、玻璃拟态或游戏 HUD 金属框。
- 角色用形状与色彩共同编码：环境观察员为圆角方框/青绿色；生物观察员为胶囊/赤褐色。
- 科学资料、模型观察、玩家记录使用不同 provenance 标记，不靠字体斜体单独区分。

### 5.2 图标

- 实现阶段采用一个维护良好的开源线性图标库，统一 1.75 px 视觉线宽；同一界面不混用多套图标。
- 图标必须有可见文字或 accessible name；角色、Evidence、连接状态不能只有图标。
- 物种插画、生态事件和干预对象不是通用 UI 图标，必须制作真实资产。
- 禁止 emoji、Unicode 动物符号、手绘临时 SVG 或纯 CSS 造物作为正式图标/插图。

## 6. UI 视觉 token

### 6.1 色彩

实现名称可直接使用下表；任何调整必须重新测量对比度并更新此文档。

| Token | 值 | 用途 |
| --- | --- | --- |
| `color.canvas` | `#D9D5C8` | 工作台外背景 |
| `color.paper` | `#F7F3E8` | 主面板与 Notebook |
| `color.paper-raised` | `#FFFDF7` | dialog/浮层 |
| `color.ink` | `#1E2923` | 主文字 |
| `color.ink-muted` | `#536159` | 辅助文字；仍须通过 AA |
| `color.rule` | `#B8B8A8` | 分隔线；不用作唯一边界 |
| `color.env` | `#1F665B` | 环境角色与环境专业信息 |
| `color.env-soft` | `#D4E7DF` | 环境浅底 |
| `color.bio` | `#8A4434` | 生物角色与生物专业信息 |
| `color.bio-soft` | `#F0DDD4` | 生物浅底 |
| `color.focus` | `#1C5FA8` | 键盘焦点环 |
| `color.support` | `#2E6B4E` | Evidence 支持；同时用上箭/文字 |
| `color.contradict` | `#9B3B32` | 与预期相反；同时用分叉/文字 |
| `color.unknown` | `#666A66` | 证据不足/未知；同时用空心圆/文字 |
| `color.warning` | `#8A5A12` | 非破坏性警告 |
| `color.danger` | `#A33232` | 阻塞错误/离开确认 |
| `color.scrim` | `rgba(18, 28, 23, 0.55)` | 模态遮罩 |

世界色与 UI 语义色分开。不得把 `env`/`bio` 色直接套在生物本体上，也不得用“绿色=生态好、红色=生态坏”替代 Outcome 文字。

### 6.2 字体与字号

字体资产及许可见 [ASSET_MANIFEST](./ASSET_MANIFEST.md#7-字体与通用-ui-资产)。

- Display / Study title：`Noto Serif SC`, 600。
- UI / body / data label：`Noto Sans SC`, 400/500/600。
- Scientific name：`Noto Serif`, 400 italic；只有 Science Gate 允许时渲染。
- 模型读数使用 tabular numerals，但不切换成工程仪表字体。

| Token | 字号/行高 | 用途 |
| --- | --- | --- |
| `type.display` | 32/42 | Landing/Outcome 标题 |
| `type.h1` | 26/36 | 页面标题 |
| `type.h2` | 21/30 | panel/Notebook 分区 |
| `type.h3` | 18/26 | 卡片标题 |
| `type.body` | 16/25 | 正文 |
| `type.label` | 14/20 | 控件标签/来源 |
| `type.caption` | 13/18 | 仅非关键辅助信息；不承载操作条件 |

### 6.3 空间、尺寸与形状

| Token | 值 | 用途 |
| --- | ---: | --- |
| `space.1` | 4 px | 图标内部微间距 |
| `space.2` | 8 px | 紧凑行 |
| `space.3` | 12 px | 控件内部 |
| `space.4` | 16 px | 卡片内部 |
| `space.5` | 24 px | 面板组 |
| `space.6` | 32 px | 大区块 |
| `space.7` | 48 px | 页面区块 |
| `control.min-height` | 44 px | 指针/键盘操作目标 |
| `radius.control` | 6 px | 按钮/输入 |
| `radius.card` | 10 px | Observation/Notebook 卡 |
| `radius.panel` | 14 px | dialog/主 panel |
| `stroke.hairline` | 1 px | 普通边框 |
| `stroke.focus` | 2 px | 焦点环，外偏移 2 px |

投影只分两级：`panel` 为 `0 4px 16px rgba(30,41,35,.12)`，`dialog` 为 `0 12px 36px rgba(30,41,35,.22)`。生态对象不使用 UI 投影。

### 6.4 状态形状

- Shared：双环链结标记 + “已共享”。
- Private：锁形 + “仅你可见”。
- Model：六边形轮廓 + “模型观察/模型抽象”。
- Science：带页签的矩形 + “科学资料”。
- Functional group proxy：圆角括号形节点 + “功能群代理”。
- Evidence 支持：向上叶形；反驳：分叉枝；不足：空心圆。所有标记都有文字。

## 7. 世界状态视觉 token

这些 token 是玩家可读的**模型状态表现**，不是现实单位。

| 因子 | 五级视觉阶梯 | 辅助通道 |
| --- | --- | --- |
| Water | 无可见水 / 潮湿膜 / 浅水 / 中浅水 / 满浅水 | 水线高度 + 纹理 + Role Lens 文字 |
| Soil moisture | 干浅褐 / 偏干 / 中性 / 湿深褐 / 饱和反光 | 纹理密度 + 文字 |
| Light | 深阴 / 阴 / 柔光 / 明亮 / 强光 | 投影软硬 + 文字；不全屏曝白 |
| Temperature | 不直接改变世界主色 | 环境 Lens 的五级刻度 + 趋势；公共只显示冷/适中/热 |
| Activity | 静止 / 零星 / 轻 / 明显 / 集中 | 动作频率 + 活动纹理 + 生物 Lens 文字 |

相邻等级必须在灰度截图和常见色觉模拟下仍有可见的形状/纹理差异。

## 8. 动效系统

### 8.1 时间 token

| Token | 时长 | 用途 |
| --- | ---: | --- |
| `motion.instant` | 90 ms | 按下、选中反馈 |
| `motion.fast` | 160 ms | hover、focus、tooltip |
| `motion.base` | 240 ms | panel、卡片状态 |
| `motion.slow` | 420 ms | Notebook/侧栏开合、Hex 状态过渡 |
| `motion.scene` | 800 ms | 天气/光照段落变化 |
| `motion.watch` | 10–12 s | 每次完整 Day Watch |

缓动：UI 进入 `cubic-bezier(.2,.8,.2,1)`；退出 `cubic-bezier(.4,0,1,1)`；生态 idle 使用连续、低幅、非同步周期，不使用 UI 弹簧感。

### 8.2 Watch 节奏

| 时间 | 视觉任务 | 声音协作 |
| --- | --- | --- |
| 0–1 s | 前一日状态短停，日标记翻页 | 声景稍收、一次纸页/木质提示 |
| 1–4 s | 水、泥、光、天气先变化 | 水/风/雨层平滑变化 |
| 4–8 s | 生物移动与活动变化 | 只强调 1–2 个可信事件声 |
| 8–10 s | 关键互动/后果 | 柔和区域提示，不用胜利 sting |
| 10–12 s | 稳定到新状态，事件编号停留 | 声景回归新基线 |

每次最多 2–4 个焦点事件，避免所有生物同时表演。详细音频规则见 [AUDIO_DIRECTION](./AUDIO_DIRECTION.md#6-核心时序声景)。

### 8.3 生物与环境动画集

生物最小集：`idle`、`move`、`feed`、`react`、`breed_cue`、`disappear`。只有科学/模型内容启用的动作才出现在游戏；资产存在不等于可任意触发。

环境最小集：稻叶微摆、水纹、轻雨、泥湿/干过渡、云影、微小活动纹理。循环起点应错开，避免整个棋盘机械同步。

### 8.4 交互动效

- Inspect：轮廓 160 ms 出现，标签 240 ms 淡入。
- Intervention preview：影响范围 420 ms 由中心向外显示一次，之后静止；不持续脉冲。
- Confirm：计划卡轻压 90 ms + 纸页标记 240 ms。
- Cancel：范围退回 160 ms，不用红色爆散。
- Notebook discovery：页签标记 240 ms，不让抽屉自动弹出。
- Evidence update：旧/新状态并排 800 ms 交叉标记，先给原因再显示状态词。

### 8.5 减少动态

- 禁止自动平移、缩放、粒子漂移和生物长距离 tween；保留静态起/终状态。
- Watch 分为环境、生物、结果三个 1.5 秒交叉淡化阶段，其余时间展示可浏览事件摘要。
- 稻摆、水纹等 idle 可完全停止，但用纹理/状态文字保留信息。
- 不缩短服务器/双人同步状态，不提前揭示 Reflect。

## 9. 分层与遮挡

从下到上：地形底色 → 水/泥覆盖 → 植被基底 → 生物 → 天气/局部粒子 → 选中/目标轮廓 → 世界标签 → React UI。

- 选中与合法性轮廓永远不被天气遮住。
- 生物可短暂被稻株半遮挡，但 Inspect 时增加柔和轮廓，不将植被透明化。
- 世界标签避让两侧面板与其他标签；同区超过 3 个事件时合并为活动摘要。
- 雨粒、云影和水面高光不越过 UI 面板。

## 10. 资产制作与审核流程

1. 资产以 [ASSET_MANIFEST](./ASSET_MANIFEST.md) ID 建单，不从文件名推导科学身份。
2. species 资产先取得 Science Visual Sheet 的 `APPROVED_FOR_ART`；代理取得 `APPROVED_FUNCTIONAL_GROUP_ART`。
3. 先出 silhouette/灰度稿，在 100%、75%、50% 显示尺寸检查识别和遮挡。
4. 再出颜色、动作 key pose 和实际背景合成图。
5. 科学审核识别特征/不当断言；美术审核构图、光向、轮廓、动画；UX 审核可读性和非颜色通道。
6. 导出后记录 source、author、license、生成工具/提示（如适用）、reviewer、review date 与版本。
7. 在 1440 × 900 实机截图、灰度、三类常见色觉模拟和减少动态模式中复核。

任何 HOLD/REJECTED 变化都必须阻止相应玩家可见导出进入构建；不通过重命名旧资产维持兼容。

## 11. 禁止清单

- 生态数据 Dashboard、密集图表墙、资源条和 RPG buff 图标。
- 卡通农场、田园治愈滤镜、魔法粒子、霓虹 HUD、全屏玻璃拟态。
- 为便宜而使用风格不一致的素材包或照片剪贴。
- 未经许可的论文图、物种照片、田野录音或字体。
- 将 AI 生成图直接作为物种定稿而不做科学/版权/伪影审核。
- 把功能群代理画成或命名成一个确定种。
- 以颜色、动画或微小细节作为唯一功能信息。

## 12. 美术验收标准

- [ ] 1440 × 900 截图无需产品说明也能看出“自然观察手册 + 活水田微型生态箱”，而非策略 Dashboard。
- [ ] 7 × 7 地形、水线、稻株、草埂/水沟和活动热点在全景可区分。
- [ ] 五个内容位在目标尺寸可读；四个 species 仅按获批 Visual Sheet 制作，功能群代理不具候选种诊断性特征。
- [ ] 世界、UI、交互轮廓和天气分层无遮挡关键操作。
- [ ] 色彩、形状、纹理和文字共同表达角色、状态、Evidence 与目标合法性；对比度通过测量。
- [ ] 生物和环境拥有规定最小动画集；普通和减少动态模式信息等价。
- [ ] Watch 遵守 10–12 秒和 2–4 个焦点事件的节奏，不呈现战斗反馈。
- [ ] 所有正式可见资产均有 manifest ID、来源/许可、科学状态和审核记录。
- [ ] `organism.jp-paddy.chironomid-proxy` 的插图、纹理、图中文字、alt text 与文件元数据均为功能群粒度。
- [ ] 通过 [MVP_PLAN](../product/MVP_PLAN.md#8-vertical-slice-人工试玩-gate) 的视觉 Gate F 后才增加 roster。

## 13. 关联文档

- [产品定位与设计决定](../product/PRODUCT.md)
- [游戏时序与 Watch 要求](../product/GAME_DESIGN.md)
- [UX 状态与无障碍](./UX_SPEC.md)
- [声音方向](./AUDIO_DIRECTION.md)
- [资产清单](./ASSET_MANIFEST.md)
- [Vertical Slice 计划与 gate](../product/MVP_PLAN.md)
- [科学证据台账](../science/SCIENCE_LEDGER.md)
