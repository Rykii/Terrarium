# Terrarium Vertical Slice 资产清单

> 状态：Phase 0 生产契约；**本文件中的 PLANNED/BLOCKED 不表示资产已经存在**
>
> 美术规范：[ART_DIRECTION](./ART_DIRECTION.md)
>
> 声音规范：[AUDIO_DIRECTION](./AUDIO_DIRECTION.md)
>
> 产品 roster：[PRODUCT](../product/PRODUCT.md#5-内容基线与科学发布契约)

## 1. 使用规则

本清单是 Vertical Slice 唯一的正式资产范围。资产必须先有 manifest ID，再进入制作、采购、生成或代码引用。不得用临时方块、emoji、CSS/SVG 手绘替身、未授权素材或相近物种素材通过正式 gate。

### 1.1 状态

| 状态 | 含义 |
| --- | --- |
| `PLANNED` | 规格已定义，尚未制作 |
| `BLOCKED_SCIENCE` | 等待 Science Gate / Visual Sheet / 音声资料，不能制作定稿 |
| `IN_PRODUCTION` | 已有负责人和 source work |
| `IN_REVIEW` | 正在做科学、美术、UX、音频或许可审核 |
| `APPROVED` | 源文件、导出、许可和审核均通过，可进构建 |
| `REJECTED` | 不得进构建；按当前要求重做，不保留 fallback |

只有 `APPROVED` 资产可用于 Vertical Slice 候选发布构建。任何科学状态变化都重新打开审核。

### 1.2 每项资产元数据

```text
assetId
sourcePath
exportPaths[]
contentId?: string
owner
status
gateStatus?: APPROVED | HOLD | REJECTED
playerVisibility?: PUBLIC_SPECIES | PUBLIC_FUNCTIONAL_GROUP | RESEARCHER_ONLY | HIDDEN
evidenceRefs[]
source / author / generator
license
createdDate / reviewedDate
reviewers: science / art / ux / audio / legal
dimensions / duration / format
altTextOrCaption
notes
```

元数据缺失即未交付。生成式资产还须保留模型/工具、提示、输入参考和人工修改说明；这不替代许可与科学审核。

## 2. 路径与命名契约

未来实现使用以下单一路径，不同时保留旧目录兼容：

```text
assets-source/                         # 可编辑源文件、工程与元数据
  art/{environment|organisms|ui}/
  audio/{ambience|biology|ui|system}/

apps/web/public/assets/                # 只放经审核的运行时导出
  art/{environment|organisms|ui}/
  audio/{ambience|biology|ui|system}/
  fonts/
```

- 文件名：`{asset-id}--{variant}.{ext}`，全小写 kebab-case。
- 生物运行时文件名使用 asset ID / 稳定 `contentId` 片段，不使用 accepted scientific name。
- `organism.jp-paddy.chironomid-proxy` 的所有文件、metadata、caption 与 alt text 禁止出现候选种学名。
- 图像 master 保留图层；运行时静态纹理导出 WebP/PNG，动画按实测选择 atlas PNG/WebP + JSON，不同时维护重复格式。
- 音频格式和 master 见 [AUDIO_DIRECTION](./AUDIO_DIRECTION.md#9-技术交付格式)。
- 2× 为设计基准；不得从低分辨率运行时图反向拉伸为 master。

## 3. 场景与环境资产

| ID | 交付物/规格 | 变体 | 优先级 | 状态 | 验收要点 |
| --- | --- | --- | ---: | --- | --- |
| `ENV-BOARD-EDGE-01` | 7 × 7 diorama 自然断面套件；2× master | 泥断面、水沟出口、草埂边 | P0 | PLANNED | 四边拼接无缝，不像棋盘框；1440×900 全景轮廓清楚 |
| `ENV-HEX-MUD-01` | 泥底 Hex base；至少 1024² master | 3 个非重复纹理 | P0 | PLANNED | 无照片接缝；灰度仍有层次 |
| `ENV-HEX-WATER-01` | 浅水覆盖与岸线 mask | 5 状态 × 6 邻接边组合所需自动拼接集 | P0 | PLANNED | 水位状态、连通边和泥底均可读；无热带蓝 |
| `ENV-HEX-SOIL-01` | 土壤湿度覆盖 | dry / damp / neutral / wet / saturated | P0 | PLANNED | 颜色 + 纹理双通道；与水覆盖不冲突 |
| `ENV-RICE-CLUSTER-01` | 稻株簇环境 sprite | small / medium / dense；idle 3 相位 | P0 | BLOCKED_SCIENCE | Visual Sheet 审核后定稿；遮挡生物时可描边 |
| `ENV-WET-VEG-01` | 非 roster 湿生植被环境簇，不可检查为 species | 4 轮廓 × idle 3 相位 | P0 | BLOCKED_SCIENCE | 只作为生境视觉，不产生未审物种断言 |
| `ENV-BANK-GRASS-01` | 草埂覆盖与边缘 | 直边、内/外角、端点 | P0 | PLANNED | 和 Hex/断面衔接，方向光统一 |
| `ENV-DITCH-01` | 小水沟水体/泥岸套件 | 直、弯、交汇、入口、出口 | P0 | PLANNED | 连通关系一眼可读，可承载水层变化 |
| `ENV-DETRITUS-01` | 腐殖质小面积 overlay | 4 个分布变体 | P1 | BLOCKED_SCIENCE | 不像垃圾/污染；只在模型允许区域使用 |
| `ENV-SHADE-01` | 环境角色临时遮阴装置 | preview / placed / removed | P0 | PLANNED | 人造但朴素；影响范围不靠资产本身暗示科学结果 |
| `ENV-REFUGE-01` | 生物角色临时栖息结构 | preview / placed / removed | P0 | BLOCKED_SCIENCE | 结构和模型作用经审核，不伪造普适功效 |
| `ENV-EXCLOSURE-01` | 一日临时隔离结构 | preview / placed / removed | P0 | BLOCKED_SCIENCE | 可进入范围清楚；不呈现伤害或捕捉 |
| `ENV-WEATHER-CLOUD-01` | 柔和云影遮罩 | 3 大形 × 慢速路径 | P0 | PLANNED | 不遮操作轮廓；减少动态有静态版 |
| `ENV-WEATHER-RAIN-01` | 轻雨粒子/水面/叶面组合 | normal / reduced-motion static | P0 | PLANNED | 无全屏白闪；低对比下仍可操作 |
| `ENV-WATER-RIPPLE-01` | 局部涟漪 atlas | 4 形 × 3 尺寸 | P0 | PLANNED | 循环不机械，不被误作事件唯一提示 |
| `ENV-EVENT-MARKER-01` | Watch 区域事件视觉标记 | 1–4 编号、environment/biology | P0 | PLANNED | 与世界融合但足够可见；有文本等价 |

环境 master 使用统一光向、俯角、Hex 尺度和 [ART_DIRECTION](./ART_DIRECTION.md#3-世界材质与光) 调色。Study 外观不增加未在表内的季节或昼夜套件。

## 4. 生物资产

### 4.1 共同交付要求

每个包包括：Visual Sheet、灰度 silhouette、颜色 turnaround、实际棋盘合成图、静态 inspect 插画、运行时 sprite/atlas、动作 metadata、显示倍率和 alt text。最小动作集为 `idle / move / feed / react / breed-cue / disappear`；科学/模型未启用的动作可随包交付，但不能在运行时随意触发。

| ID | contentId | 交付物 | 目标尺寸 | 状态 | Gate/可见性 | 定稿条件 |
| --- | --- | --- | --- | --- | --- | --- |
| `ORG-RICE-01` | `organism.jp-paddy.rice` | Visual Sheet + inspect plate + 环境 sprite/动画 | inspect 1600×1200；sprite 2× | BLOCKED_SCIENCE | 待 APPROVED / PUBLIC_SPECIES | taxonomy/habitat/识别特征审核；与 `ENV-RICE-CLUSTER-01` 共源 |
| `ORG-LEAFHOPPER-01` | `organism.jp-paddy.leafhopper` | Visual Sheet + inspect plate + 六动作 atlas | inspect 1600×1200；屏显 24–40 px | BLOCKED_SCIENCE | 待 APPROVED / PUBLIC_SPECIES | 斑纹、轮廓、运动和互动 evidence 审核 |
| `ORG-CHIRONOMID-PROXY-01` | `organism.jp-paddy.chironomid-proxy` | 功能群 art sheet + 非诊断性 inspect plate + 活动纹理/允许动作 | inspect 1600×1200；活动纹理 512² | BLOCKED_SCIENCE | `HOLD / PUBLIC_FUNCTIONAL_GROUP` | 仅 `APPROVED_FUNCTIONAL_GROUP_ART`；不得具候选种诊断特征或种级 metadata |
| `ORG-SPIDER-01` | `organism.jp-paddy.spider` | Visual Sheet + inspect plate + 六动作 atlas | inspect 1600×1200；屏显 34–52 px | BLOCKED_SCIENCE | 待 APPROVED / PUBLIC_SPECIES | 轮廓、足姿、运动、捕食动作与 evidence 审核 |
| `ORG-FROG-01` | `organism.jp-paddy.frog` | Visual Sheet + inspect plate + 六动作 atlas | inspect 1600×1200；屏显 52–76 px | BLOCKED_SCIENCE | 待 APPROVED / PUBLIC_SPECIES | taxonomy revision、accepted/historical name、识别特征和动作审核 |

### 4.2 代理专门约束

`ORG-CHIRONOMID-PROXY-01` 是可替换内容位，不是 accepted species 插画：

- 玩家名只使用“水田摇蚊功能群”。
- source 文件、图层、export、alt text 和动作事件使用 `chironomid-proxy`，不使用候选种名。
- 插画表现“功能群观察粒度”，避免精确到一个 species 的翅脉、斑纹或其他诊断细节。
- 若科学团队不能批准功能群级视觉 brief，本资产保持 BLOCKED，Study 不得以临时具体种插画替代。

## 5. UI 与交互资产

| ID | 交付物/规格 | 变体 | 优先级 | 状态 | 验收要点 |
| --- | --- | --- | ---: | --- | --- |
| `UI-BRAND-MARK-01` | Terrarium 标记与中文字标；vector master | horizontal / compact / monochrome | P0 | PLANNED | 现代自然手册感；16–32 px 小尺寸仍清楚 |
| `UI-PAPER-TEXTURE-01` | 可无缝纸纤维纹理，2048² master | light / raised | P0 | PLANNED | 低对比，不降低文字 AA；无仿旧污渍 |
| `UI-ROLE-ENV-01` | 环境观察员角色标记 | 16/20/24/32 px | P0 | PLANNED | 圆角方框语法 + 文字可配合；非颜色唯一 |
| `UI-ROLE-BIO-01` | 生物观察员角色标记 | 16/20/24/32 px | P0 | PLANNED | 胶囊语法 + 文字可配合；非颜色唯一 |
| `UI-PROVENANCE-01` | private/shared/model/science/player-note 标记组 | 16/20/24 px | P0 | PLANNED | 五者灰度可分，线宽一致 |
| `UI-EVIDENCE-01` | `CONTRADICTED/WEAKLY_SUPPORTED/SUPPORTED/STRONGLY_SUPPORTED/INSUFFICIENT` 形状组 | 20/28/40 px | P0 | PLANNED | 状态不呈线性得分；必须搭文字 |
| `UI-FUNCTIONAL-GROUP-01` | 功能群代理节点/标签图形 | node / chip / 20 px mark | P0 | PLANNED | 与 species 节点明确不同，不含种级图像 |
| `UI-NOTEBOOK-TABS-01` | 六分区 tab 的定制页签底板 | active/inactive/new/focus | P0 | PLANNED | 通用图标从选定库取，底板保持统一 |
| `UI-INTERVENTION-ENV-01` | 补水/排水/遮阴定制工具插画 | 48/72 px + disabled | P0 | BLOCKED_SCIENCE | 不暗示未经审核的效果范围 |
| `UI-INTERVENTION-BIO-01` | 迁移/栖息结构/隔离定制工具插画 | 48/72 px + disabled | P0 | BLOCKED_SCIENCE | 不拟人、不呈捕捉伤害 |
| `UI-HEX-OVERLAY-01` | focus/select/legal/invalid/shared target overlay | 1×/2× | P0 | PLANNED | 颜色 + 线型 + 文案；雨天仍可读 |
| `UI-CONNECTION-01` | online/unstable/reconnecting/offline 状态形状 | 16/20 px | P0 | PLANNED | 不仅靠红绿，配状态文字 |
| `UI-DAY-MARKER-01` | Day 1–4 纸签/时间线 | current/complete/future | P0 | PLANNED | 不像关卡进度评分 |
| `UI-OUTCOME-01` | 五种 Outcome 的中性框架 | 5 文案状态，共用插图框架 | P0 | PLANNED | Stable 不金色、Collapsed 不游戏失败化 |
| `UI-TUTORIAL-01` | 上下文教学 callout 与锚点 | left/right/top/bottom | P0 | PLANNED | 一次一动作，可关闭，键盘可达 |

通用导航、关闭、复制、设置、锁、链接等图标由实现阶段选定的单一维护良好图标库提供，并在依赖清单记录版本与许可；不把库图标复制进资产目录。若库不能覆盖定制语义，新增 manifest 项并制作，不手写临时 SVG。

## 6. 音频资产

### 6.1 环境与生物

| ID | Bus | 交付物 | 时长/变体 | 优先级 | 状态 | 科学/许可约束 |
| --- | --- | --- | --- | ---: | --- | --- |
| `AUD-AMB-FIELD-DAY-01` | ambience.base | 非诊断性日间田野空气床 | 60–90 s loop，2 变体 | P0 | PLANNED | 不含可辨未声明 species、人声、机械声；来源许可完整 |
| `AUD-AMB-WIND-01` | ambience.local | 轻风/叶片 stem | calm / light，45–60 s | P0 | PLANNED | 与稻/草视觉同步但不宣称物种声 |
| `AUD-AMB-WATER-01` | ambience.local | 浅水/水沟 stem | low / medium / high，45–60 s | P0 | PLANNED | 音量层级是模型表现，不标现实流量 |
| `AUD-AMB-RAIN-01` | ambience.local | 轻雨落水/叶/泥 stems | 3 stem × 45–60 s | P0 | PLANNED | 无雷暴；可分区混合 |
| `AUD-AMB-MUD-01` | ambience.local | 湿泥细小扰动拟音 | 6 one-shots | P1 | PLANNED | 标 `designed_cue`，不归因 species |
| `AUD-BIO-LEAFHOPPER-01` | biology | 预留物种事件 cue | TBD | P2 | BLOCKED_SCIENCE | 物种、行为、地区/季节与录音许可全批准才制作 |
| `AUD-BIO-CHIRONOMID-PROXY-01` | biology | 可选非诊断性功能群活动纹理 | ≤ 20 s loop 或保持无声 | P2 | BLOCKED_SCIENCE | HOLD / PUBLIC_FUNCTIONAL_GROUP；严禁候选种录音、学名 metadata |
| `AUD-BIO-SPIDER-MOVE-01` | biology | 极轻移动拟音 | 6 one-shots | P1 | BLOCKED_SCIENCE | 标 `designed_cue`；不可宣称自然发声 |
| `AUD-BIO-FROG-CALL-01` | biology | 预留叫声 | TBD | P2 | BLOCKED_SCIENCE | taxonomy、behavior、region、season、source/license 全批准 |
| `AUD-BIO-WATER-ENTRY-01` | biology | 小型生物入水/移动水声 | 8 one-shots | P1 | BLOCKED_SCIENCE | 事件和尺寸审核；不固定到未经批准 species |

P2 生物 cue 未批准时保持安静，不阻塞核心玩法；不得用相近种或通用素材替代。P0 环境声景必须完成。

### 6.2 UI 与系统

| ID | Bus | 交付物 | 变体 | 优先级 | 状态 | 验收要点 |
| --- | --- | --- | --- | ---: | --- | --- |
| `AUD-UI-NOTEBOOK-01` | ui | Notebook 打开/关闭纸页 | open / close | P0 | PLANNED | 180–320 ms，无完整翻书夸张声 |
| `AUD-UI-NOTE-01` | ui | 记录/发布/更正 | jot / publish / correction | P0 | PLANNED | 支持与反驳价值感中性 |
| `AUD-UI-PLAN-01` | ui | 计划提交/撤销 | commit / undo | P0 | PLANNED | 短、低频、不像购买/装备 |
| `AUD-UI-READY-01` | system | 自己 Ready / 搭档 Ready / 取消 | 3 one-shots | P0 | PLANNED | 音色可分、响度一致、配文字 |
| `AUD-SYS-ADVANCE-01` | system | 3 秒共同推进纹理 | single 3.2 s cue | P0 | PLANNED | 无尖锐 beep；可随取消柔和释放 |
| `AUD-SYS-DAY-TURN-01` | system | Watch 起始翻日提示 | 2 变体 | P0 | PLANNED | 中性，无胜负感 |
| `AUD-SYS-CONNECTION-01` | system | 断线/重连 | disconnect / reconnect | P0 | PLANNED | 不惊吓；必须配视觉/文本 |
| `AUD-SYS-ERROR-01` | system | Resolve 阻塞错误 | 1 cue | P0 | PLANNED | 中性恢复语气，不像失败惩罚 |
| `AUD-SYS-OUTCOME-01` | system | Outcome 进入 | 1 cue，五类共用 | P0 | PLANNED | 不随 Outcome 判断好坏 |

## 7. 字体与通用 UI 资产

| ID | 交付物 | 子集/权重 | 优先级 | 状态 | 许可/验收 |
| --- | --- | --- | ---: | --- | --- |
| `FONT-NOTO-SANS-SC-01` | Noto Sans SC webfont | 400/500/600，简中 + 拉丁所需子集 | P0 | PLANNED | OFL 文件随构建；无缺字；woff2 体积审核 |
| `FONT-NOTO-SERIF-SC-01` | Noto Serif SC webfont | 400/600，简中 + 拉丁所需子集 | P0 | PLANNED | OFL 文件随构建；标题/正文渲染审核 |
| `FONT-NOTO-SERIF-LATIN-01` | Noto Serif Latin italic | 400 italic | P1 | PLANNED | 只用于获准 scientific name；OFL |
| `LIB-UI-ICONS-01` | 单一开源线性图标库依赖 | 实际使用图标 tree-shake | P0 | PLANNED | 实现前核对现有依赖；固定版本/许可；统一线宽 |

不下载整套未使用字体或图标到运行时。字体 fallback 必须保持中文可读，但候选构建需加载批准字体后才过视觉 Gate。

## 8. 营销、测试与非运行时资产

| ID | 交付物 | 用途 | 优先级 | 状态 | 验收要点 |
| --- | --- | --- | ---: | --- | --- |
| `CAPTURE-VS-HERO-01` | 2560×1440 无调试 UI 截图 | Gate F / 内部邀请页 | P0 | PLANNED | 显示正式生态箱与两角色 UI，不泄露私有报告 |
| `CAPTURE-VS-NOTEBOOK-01` | 2560×1440 Notebook + 生态箱截图 | UX/内部说明 | P1 | PLANNED | provenance、Hypothesis、Evidence 可读 |
| `CAPTURE-VS-WATCH-01` | 10–12 s 无声/有声录屏 | Watch 节奏评审 | P0 | PLANNED | 普通和减少动态各一版，双端时间一致 |
| `A11Y-EVENT-CAPTIONS-01` | Watch 功能事件文字模板 | 静音/屏幕阅读器 | P0 | BLOCKED_SCIENCE | 只描述获批模型观察，不自动补因果 |
| `SCIENCE-VISUAL-SHEETS-01` | 五内容位审核包 | 美术生产前置 | P0 | BLOCKED_SCIENCE | 四 species + 一 functional group proxy；reviewer/date/evidence 完整 |

截图/录屏只能来自候选构建，不用概念图冒充已实现产品。

## 9. P0 交付顺序

1. `SCIENCE-VISUAL-SHEETS-01` 确认允许制作的粒度和阻塞项。
2. 环境灰度组：board edge、mud、water、soil、rice、bank/ditch。
3. 五个内容位 silhouette 与实际棋盘合成；代理只做功能群级 brief。
4. UI paper/role/provenance/evidence/Hex overlay 与字体。
5. 环境色彩、天气、干预物件和完整动画。
6. 生物 inspect/atlas；只启用获批动作。
7. 环境 soundscape、UI/system cue；生物 cue 独立走 Gate。
8. 全部导出、元数据、许可与静音/减少动态版本检查。
9. 从实机构建生成 screenshot/recording，用于 Gate F，不提前制作伪成品图。

若科学阻塞某个必须可见的 species 资产，应暂停候选发布并协调内容范围；不得偷换近似物种。代理内容位按功能群批准粒度继续，不升级为种级。

## 10. 完整性检查

候选构建前必须满足：

- [ ] 所有实际运行时文件都能反查一个 manifest ID，且状态为 APPROVED。
- [ ] P0 项无 PLANNED/IN_PRODUCTION/IN_REVIEW/BLOCKED 残留；明确不需要的 P1/P2 项从当前构建引用中移除。
- [ ] 每个资产有 source、owner、license、reviewers、review date 与导出规格。
- [ ] 四个 species 的视觉/音频只使用 APPROVED 科学粒度；功能群代理严格使用 HOLD + PUBLIC_FUNCTIONAL_GROUP 契约。
- [ ] 没有候选种学名出现在代理 asset 文件名、metadata、caption、alt text、atlas key 或音频 tag。
- [ ] 没有 emoji、CSS art、临时手绘 SVG、照片剪贴或未授权素材进入正式画面。
- [ ] 1×/2×、灰度、色觉模拟、200% 页面缩放和减少动态版均人工检查。
- [ ] 声音在耳机/笔记本扬声器/全静音三种条件下完成核心流。
- [ ] 运行时仅包含实际引用的字体、图标、纹理、atlas 和声音；无重复旧格式兼容包。
- [ ] [ART_DIRECTION](./ART_DIRECTION.md#12-美术验收标准)、[AUDIO_DIRECTION](./AUDIO_DIRECTION.md#10-声音验收标准) 和 [MVP_PLAN](../product/MVP_PLAN.md#8-vertical-slice-人工试玩-gate) 对应 gate 通过。

## 11. 关联文档

- [产品与 roster 发布契约](../product/PRODUCT.md)
- [玩法动作与 Watch 事件](../product/GAME_DESIGN.md)
- [UX 屏幕、组件和无障碍](./UX_SPEC.md)
- [美术方向与 token](./ART_DIRECTION.md)
- [声音方向与混音 token](./AUDIO_DIRECTION.md)
- [Vertical Slice 交付计划](../product/MVP_PLAN.md)
- [科学模型](../science/SCIENCE_MODEL.md)
- [科学台账](../science/SCIENCE_LEDGER.md)
