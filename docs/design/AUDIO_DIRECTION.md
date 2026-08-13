# Terrarium Vertical Slice 声音方向

> 状态：Phase 0 基线
>
> 原则：**soundscape > soundtrack**
>
> Watch 时序：[GAME_DESIGN](../product/GAME_DESIGN.md#84-watch-演出预算)
>
> 音频资产：[ASSET_MANIFEST](./ASSET_MANIFEST.md#6-音频资产)

## 1. 声音命题

声音让玩家愿意停留在这块微湿地里，并帮助他们感知水、风、雨、活动和共同推进的节奏。它不是情绪操纵型配乐，也不是通过夸张动物叫声告诉玩家答案。

Vertical Slice 的听觉印象应当是：近处有浅水和叶片，远处有不指向具体物种的田野底噪；当一天推进，声景先收束，再随环境状态平滑改变。UI 像翻动记录纸和轻触木质工具，安静、短、无奖励机音。

## 2. 固定设计决定

- Vertical Slice **不使用背景音乐**，不制作主题曲、胜利曲或失败曲。
- 声景由环境床、局部自然层、生物事件、UI 和系统状态五个 bus 构成。
- 玩家不听声音也能完整观察、干预、推进、理解 Evidence 和 Outcome。
- 生物声音只有在物种/功能群、地区、季节与行为均通过 Science Gate 和许可审核后才能使用。
- `organism.jp-paddy.chironomid-proxy` 不使用可暗示某个候选 species 的录音；只能使用经批准的非诊断性功能群活动纹理，或保持无专属声。
- 不把远处通用虫声归因给五个内容位中的任何一个。

## 3. 声音分层

| Bus | 目的 | 例子 | 默认优先级 |
| --- | --- | --- | ---: |
| `ambience.base` | 建立连续场所与空气 | 远处非特异田野底噪、轻风 | 1 |
| `ambience.local` | 反映当前环境状态 | 浅水、叶片、轻雨、水沟流动 | 2 |
| `biology` | 标记获批且可见的生物事件 | 活动、入水、经审核的叫声 | 3 |
| `ui` | 给操作轻量确认 | 纸页、铅笔、木质触点 | 4 |
| `system` | 连接、错误和共同承诺 | 搭档 Ready、断线、Resolve 失败 | 5 |

优先级只用于混音 ducking，不能让 system 声音突然变得响亮。所有层均无硬切循环点。

## 4. 声音 token

数值是制作与混音目标，不是现实声压。最终以耳机、笔记本扬声器和静音等价检查为准。

### 4.1 响度与动态

| Token | 目标 | 用途 |
| --- | --- | --- |
| `mix.master` | 约 -18 LUFS integrated；true peak ≤ -1 dBTP | 单局整体目标 |
| `mix.ambience.base` | 相对 master -8 至 -12 dB | 连续背景床 |
| `mix.ambience.local` | 相对 master -6 至 -10 dB | 水、风、雨等局部层 |
| `mix.biology.event` | 相对 master -3 至 -8 dB | 短生物事件，不持续抢占 |
| `mix.ui` | 相对 master -8 至 -12 dB | 轻触反馈 |
| `mix.system` | 相对 master -4 至 -8 dB | 必须注意但不惊吓 |
| `mix.duck.watch` | ambience 最多 -3 dB / 600 ms | Watch 关键事件让位 |
| `mix.duck.error` | ambience 最多 -5 dB / 800 ms | 阻塞错误让位 |

- 禁止 limiter 把所有细节压成同等响度。
- 单个 cue 的峰值不得比当前 ambience 突然高 12 dB 以上。
- UI 高频瞬态要在普通笔记本扬声器上柔和，不用尖锐 click。

### 4.2 时间与空间

| Token | 值 | 用途 |
| --- | ---: | --- |
| `audio.ui.short` | 60–140 ms | hover 不发声；confirm/cancel 使用 |
| `audio.ui.medium` | 180–320 ms | Notebook、Ready |
| `audio.transition` | 600–1200 ms | bus 淡入/淡出、天气改变 |
| `audio.ambience.loop` | 45–90 s | 可交叉循环的环境 stem |
| `audio.event.cooldown` | 同类 4–12 s | 防止生物/水声重复疲劳 |
| `audio.pan.max` | 左右声像 ±35% | 地图事件定位；不做极端耳间跳动 |
| `audio.distance` | near / mid / far 三档 | 与镜头/Hex 距离对应的简化衰减 |

生态声位置来自事件 Hex，但功能性事件同时提供屏幕区域标记和文本摘要。空间声不是定位唯一通道。

## 5. 环境声景

### 5.1 基础床

`AMB-FIELD-DAY` 是全局连续底层：轻风、远处非诊断性田野空气与极弱植被摩擦。录音中不得含可清楚识别但未在 Study/Science Ledger 中说明的鸟、蛙、机械或人声；无法干净授权/剪辑时使用专门制作的合成/拟音空气层，并标为制作资产而非田野事实。

### 5.2 状态 stem

| 状态 | 声音变化 | 不做 |
| --- | --- | --- |
| 水面增加 | 近处细水与轻涟漪层略增强 | 大河/瀑布、夸张注水声 |
| 水面减少 | 水层衰减，泥/叶细节略显 | 用“干裂”音直接宣判恶化 |
| 轻雨 | 雨落水面、叶面、泥面三层按区域混合 | 雷暴、全频白噪压住其他层 |
| 阴/光照变弱 | 高频略收、风层轻变 | 直接变调成忧郁音乐 |
| 植被活动 | 低幅叶片摩擦随风状态变化 | 机械同步沙沙声 |

温度不直接用音高表示，避免把模型等级伪装成自然测量。若温度改变其他已获批环境/活动状态，只通过那些状态的声音间接反映。

## 6. 核心时序声景

### 6.1 Observe

- 基础床稳定，局部层随镜头位置轻微变化，最大变化不超过 3 dB。
- Inspect Hex 不播放每次点击音；只有打开 Role Lens 的专业读数时使用极轻纸笔 cue。
- 私有 Observation 不用独特“稀有发现”音，避免搭档从外放声音推断私有信息。

### 6.2 Hypothesis / Notebook

- 打开 Notebook：240 ms 纸页滑动，关闭使用更短反向触感；不播放完整翻书样本。
- 发布 Hypothesis：铅笔收笔 + 轻纸签，约 280 ms；不使用成功和弦。
- Evidence 更新：先一声柔和纸标移动，再显示状态；支持与反驳使用相同响度和价值感，不把反驳做成失败音。
- 新来源/Observation 只显示视觉标记；连续操作不会叠加提示音。

### 6.3 Intervene / Ready

- 预览无连续声；切换合法目标只用视觉/触控反馈。
- 提交计划：短木质触点；撤销：更轻纸片回收。
- 自己 Ready：单个柔和木敲；搭档 Ready：不同音色但同响度，且有文字状态。
- 双方 Ready 后 3 秒倒计时使用一次缓慢三段呼吸式纹理，不做三次尖锐 beep；取消时 120 ms 柔和释放。

### 6.4 Resolve / Watch（10–12 秒）

| 时间 | 音频行为 |
| --- | --- |
| 0–1 s | ambience 降 2 dB；一次短纸页/木签表示翻到下一观察日 |
| 1–4 s | 水、风、雨 stem 在 800–1200 ms 内过渡到新状态 |
| 4–8 s | 最多强调 1–2 个与可见事件同步的可信自然声；其余保持背景 |
| 8–10 s | 关键模型事件只在有已审核资产时出现；无资产则保持安静并依赖视觉/文字 |
| 10–12 s | ambience 回到新基线；不播放成功/失败 sting |

双端接收同一事件时间戳，允许网络延迟下在事件边界重新同步。音频不得先于视觉状态泄露结果。双票略过时所有 stem 用 400 ms 淡到新基线，不硬切。

### 6.5 Reflect / Outcome

- Reflect 打开：很轻的纸页落定声；私有报告本身无“好/坏”音色。
- Outcome：环境床继续存在并变得略稀疏，给阅读留空间；五类 Outcome 使用同一中性进入 cue。
- 选择关键 Evidence：短铅笔标记。返回首页：800 ms 自然淡出。

## 7. 生物声音科学 Gate

任何生物 cue 入库前必须有：

```text
contentId
soundBehavior
gateStatus
playerVisibility
evidenceRefs[]
region
season
lifeStage
source / recordist / license
reviewedBy / reviewedDate
```

规则：

- `APPROVED + PUBLIC_SPECIES` 才可把 cue 归因并命名为该 species。
- `HOLD + PUBLIC_FUNCTIONAL_GROUP` 不得使用候选种的种级录音、文件名、metadata、caption 或玩家文案。
- LOW/GAMEPLAY_ONLY 的声音不写成“真实叫声”；若仅为交互拟音，manifest 必须标 `designed_cue`。
- 不确定是否来自目标物种/地区/季节的田野录音不进入构建。
- 捕食、死亡与应激用环境细节和动画表达，不制作尖叫、咬击或战斗冲击声。

### Vertical Slice 生物 cue 取舍

| contentId | 默认策略 | 启用条件 |
| --- | --- | --- |
| `organism.jp-paddy.rice` | 归入植被环境 stem，不做“物种声音” | 环境资产审核 |
| `organism.jp-paddy.leafhopper` | 默认无专属 cue | 只有行为、可听性与录音均获批时启用 |
| `organism.jp-paddy.chironomid-proxy` | 无种级 cue；可选非诊断性极弱活动纹理 | 仅功能群级审核通过，且不被玩家解释为种级识别 |
| `organism.jp-paddy.spider` | 默认无专属 cue | 若只需移动拟音，标 `designed_cue`，不可宣称自然发声 |
| `organism.jp-paddy.frog` | 资产清单预留但默认阻塞 | taxonomy、行为、地区/季节录音和许可全部 APPROVED |

宁可安静，也不以相近物种或通用素材冒充。

## 8. 音频无障碍与设置

### 8.1 设置

| 控件 | 范围/默认 | 行为 |
| --- | --- | --- |
| 总音量 | 0–100 / 70 | 影响所有 bus；0 等同静音 |
| 环境 | 0–100 / 70 | `ambience.base/local` |
| 生物 | 0–100 / 65 | `biology` |
| UI 与系统 | 0–100 / 75 | `ui/system`；不能绕过总静音 |
| 功能声音文字提示 | 开/关 / 开 | 在 Watch 摘要与 live region 显示 cue 对应事件 |
| 背景标签 | 开/关 / 关 | 显示 `[轻雨]`、`[近处水声渐弱]` 等非必要氛围标签 |

设置实时试听但不触发可能泄露 Study 信息的生物 cue。所有值保存在本地设备，不属于账号或 Study 状态。

### 8.2 等价通道

- 每个 system cue 同时有文字状态和图形变化。
- 每个空间事件同时有区域轮廓、编号和 Watch 文本摘要。
- 生物 cue 只能强化已经可见/报告的事件，不能单独揭示隐藏活动。
- 自动播放被浏览器阻止时，顶部提供“开启声音”按钮；游戏不被阻塞，Watch 不重播。
- 页面失焦时降低 ambience；重新聚焦用 600 ms 淡入，不补播过期 UI cue。

## 9. 技术交付格式

- Master：48 kHz / 24-bit WAV，保留无损源和编辑工程。
- Web：优先 Opus，提供经过实机验证的替代编码；实际选择以浏览器支持测试为准，不保留多套业务逻辑。
- Ambience stem：无爆音的可交叉循环头尾，至少留 1 秒 overlap handle。
- One-shot：去除多余静音，保留自然尾音；不标准化到同一峰值。
- 单声道用于居中 UI；地图事件可用单声道源做运行时声像；环境床可立体声。
- 文件名只用 manifest ID + variant，不把未获批学名写入文件名或 metadata。
- 每项记录时长、loop points、integrated LUFS、true peak、许可、source 和 Science Gate。

建议路径见 [ASSET_MANIFEST](./ASSET_MANIFEST.md#2-路径与命名契约)。

## 10. 声音验收标准

- [ ] 从 Landing 到 Outcome 无背景音乐、胜利/失败 sting 或 RPG 奖励音。
- [ ] 三个观察日 Watch 的环境 stem 无硬切，事件音不先于视觉泄露结果。
- [ ] 同类 cue 遵守 cooldown，连续 UI 操作不会形成高频噪音。
- [ ] 耳机与普通笔记本扬声器上，语言/文字阅读不被声景干扰，无惊吓式峰值。
- [ ] 总静音后核心流和所有信息仍完整；每个功能 cue 都有文字/视觉等价通道。
- [ ] 双端 Watch 音画事件顺序一致，断线恢复从事件边界继续且不叠播。
- [ ] 每个音频资产都有 manifest ID、来源/许可、制作分类、响度数据和审核记录。
- [ ] 未通过物种级 Gate 的 cue 不归因给 species；不以相近物种素材代替。
- [ ] `organism.jp-paddy.chironomid-proxy` 无候选种学名、种级录音/metadata 或种级音声断言。
- [ ] 设置支持总量、环境、生物、UI/系统与文字提示，并遵守浏览器自动播放限制。

## 11. 关联文档

- [产品边界与声音决定 PD-10](../product/PRODUCT.md#10-决策记录)
- [游戏 Day/Watch 时序](../product/GAME_DESIGN.md)
- [UX 状态与无障碍](./UX_SPEC.md)
- [视觉与动效节奏](./ART_DIRECTION.md)
- [音频资产清单](./ASSET_MANIFEST.md#6-音频资产)
- [实现与试玩 gate](../product/MVP_PLAN.md)
- [科学证据台账](../science/SCIENCE_LEDGER.md)
