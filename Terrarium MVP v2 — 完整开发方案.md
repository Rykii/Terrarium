# Terrarium MVP v2 开发方案

## 0. 产品定义

### 产品定位

**Terrarium / 玻璃箱**

一款：

> **双人协作 × 真实物种 × 微型生态模拟 × 信息不对称 × 系统推理 × 趣味生态实验**

的 Web 端交互体验。

核心不是“完成关卡”，而是：

**Observe → Hypothesize → Discuss → Intervene → Advance → Observe → Update Belief**

即：

> 观察 → 提出假设 → 双人讨论 → 干预 → 推进生态 → 观察结果 → 修正认知。

玩家最终获得的满足感应该来自：

> “原来刚才的变化是这个原因。”

而不是：

> “我的数值终于刷满了。”

---

# 1. 产品边界

Terrarium 不定位为科研预测软件，也不宣称精确复现真实生态系统。

科学定位为：

> **Science-informed Interactive Ecosystem Simulation**

即：

**基于真实生态学知识构建的、经过明确简化的交互生态模拟。**

必须坚持：

- 使用真实物种；
- 使用真实生境；
- 主要生态关系具有科学依据；
- 生态因果方向尽量符合现实；
- 时间、空间、种群数量可以压缩；
- 连续过程可以离散化；
- 具体数值允许服务游戏体验；
- 所有重要游戏化抽象必须记录；
- 不把游戏模型参数宣传成真实自然参数。

---

# 2. MVP 生境

第一张生态箱固定为：

## 日本关东里山稻田边缘微湿地

时间范围：

**晚春—盛夏。**

生态箱不是单纯一块水田，而包含：

- 浅水稻田；
- 泥底；
- 稻株；
- 草埂；
- 小水沟；
- 水面；
- 湿生植被；
- 少量腐殖质区域。

空间规模：

**7 × 7 Hex Grid**

每个 Hex 表示抽象微生境，而不是现实中的固定平方米数。

这种生境允许把：

水位、植被、昆虫、捕食者、底栖生物、两栖动物

连接成一个较完整的小型系统。

---

# 3. 第一批真实物种

以下作为第一生态箱的**候选正式 Roster**：

### Producers

1. 水稻 — `Oryza sativa`
2. 青萍 — `Lemna minor`
3. 戟叶蓼 — `Persicaria thunbergii`

### Primary / small consumers

4. 黑尾叶蝉 — `Nephotettix cincticeps`
5. 摇蚊 — `Chironomus kiiensis`

### Detritivore / benthic organism

6. 苏氏尾鳃蚓 — `Branchiura sowerbyi`

### Predators

7. 拟环纹豹蛛 — `Pardosa pseudoannulata`
8. 白尾灰蜻 — `Orthetrum albistylum speciosum`
9. 东日本树蛙 — `Dryophytes leopardus`
10. 虎斑颈槽蛇 — `Rhabdophis tigrinus`

**注意：Roster 不代表允许直接编码。**

每一个物种必须先通过 Science Gate。

日本水田调查已有 `Pardosa pseudoannulata`、黑尾叶蝉及摇蚊等共同出现的记录，并显示摇蚊是蜘蛛的重要猎物之一；`Branchiura sowerbyi` 也有日本水田长期调查记录。

`Dryophytes leopardus` 是 2025 年正式描述的东日本树蛙分类单元，因此系统必须支持 accepted name、历史名称和 taxonomy revision，而不能把物种身份写死。

---

# 4. Science Gate

这是 v2 最重要的新开发流程。

任何真实物种进入正式游戏前必须完成：

## Step 1 — Taxonomy

确认：

- accepted scientific name；
- authority；
- synonyms；
- historical names；
- taxonomy source；
- reviewed date。

## Step 2 — Geography

确认：

- 日本存在；
- 第一生态箱对应区域存在或合理；
- 时间范围合理。

## Step 3 — Habitat

确认：

- rice paddy；
- ditch；
- wetland edge；
- shallow water；
- vegetation；

等生境关系。

## Step 4 — Diet & interaction

确认主要：

- food；
- prey；
- predator；
- competition；
- detritus relation；
- habitat dependency。

## Step 5 — Gameplay abstraction

分别记录：

### Evidence

现实研究告诉我们的是什么？

### Model

游戏实际怎么实现？

### Abstraction

为了可玩性做了什么简化？

### Confidence

- HIGH
- MEDIUM
- LOW
- GAMEPLAY_ONLY

LOW 或 GAMEPLAY_ONLY 不能在玩家界面中包装成科学事实。

---

# 5. Science Ledger

新增：

`docs/science/SCIENCE_LEDGER.md`

以及：

`packages/game-content/src/evidence/`

一个规则示例：

```text
Interaction:
Pardosa pseudoannulata
→ predation
→ Nephotettix cincticeps

Evidence:
direct / supporting literature

Confidence:
HIGH

Game implementation:
predator searches nearby suitable prey

Abstraction:
real continuous predation process
compressed into daily resolution
```

禁止：

> AI 觉得“这种动物应该吃这种动物”就直接建立关系。

---

# 6. 真实知识与游戏模型分层

必须明确三个层级。

## A. Scientific Fact

例如：

某物种分布于某地区。

这是事实。

---

## B. Science-informed Model

例如：

猎物减少导致捕食者食物可获得性下降。

方向来自真实生态原理。

---

## C. Gameplay Abstraction

例如：

连续三天食物不足后健康等级下降一级。

“三天”是游戏设计参数。

玩家不能被误导为现实世界就是“三天”。

---

# 7. 核心双人机制：B + C

保留之前的方案。

## Player A

### Environmental Observer

拥有：

**不同的信息 + 不同的干预能力。**

可以更精确观察：

- water level；
- soil moisture；
- temperature；
- light；
- fertility；
- detritus；
- habitat changes；
- weather trend。

主要干预：

- 调节水位；
- 局部灌水；
- 排水；
- 遮阴；
- 改变局部光照；
- 调整植被；
- 调整微生境。

---

## Player B

### Biological Observer

可以更精确观察：

- population trend；
- feeding activity；
- breeding activity；
- movement；
- predation trace；
- stress；
- mortality；
- habitat preference；
- species interaction。

主要干预：

- 引入；
- 移出；
- 迁移；
- 临时隔离；
- 调整栖息结构；
- 少量生物层干预。

---

# 8. 不允许人为制造谜语

双方观察的是：

**同一个真实生态状态。**

只是仪器和专业角度不同。

不要：

> A 得到密码 7；
> B 得到三角形；
> 拼起来开门。

要：

> A 发现水位持续下降；
>
> B 发现摇蚊幼虫活动下降；
>
> 两人结合信息推测两件事情是否有关。

---

# 9. 核心实验循环

每一个 Day：

## ① Observe

生态暂停。

自由观察。

---

## ② Hypothesize

允许玩家在 Notebook 中记录假设，例如：

> 树蛙繁殖减少可能与浅水面积缩小有关。

---

## ③ Discuss

玩家现实中自由交流。

MVP 不开发语音系统。

---

## ④ Intervene

每名观察员拥有有限：

**Intervention Capacity**

不再强烈表现成传统 RPG 的“行动点”。

---

## ⑤ Advance

双方确认：

**Advance Observation Day**

---

## ⑥ Resolve

服务器运行生态系统。

客户端暂时不能控制。

---

## ⑦ Watch

播放：

- 水面变化；
- 昆虫活动；
- 捕食；
- 移动；
- 植物变化；
- 动物行为；
- 天气；
- 死亡；
- 腐解。

这是整个产品最重要的观赏阶段。

---

## ⑧ Reflect

两位玩家分别收到专业观察报告。

---

## ⑨ Evidence Update

玩家已有 Hypothesis 获得：

- contradicted；
- weakly supported；
- supported；
- strongly supported。

避免使用“Confirmed”制造不必要的科学确定性。

---

# 10. Study，而不是 Mission

取消传统：

`Mission / Quest / Win / Lose`

改为：

## Study

每个 Study 提供：

### Research Question

### Initial Conditions

### Constraints

### Observation Period

### Outcome

Outcome 可以是：

- Stable
- Recovering
- Declining
- Collapsed
- Inconclusive

---

# 11. MVP 三个 Study

## Study 01 — A Living Paddy

问题：

> 在有限人工干预下，这个微型水田生态系统能否维持稳定？

主要用于教学。

---

## Study 02 — Leafhopper Pressure

问题：

> 在不直接移除黑尾叶蝉的情况下，能否降低其对水稻系统造成的压力？

自然引导玩家研究：

- 捕食者；
- 栖息结构；
- 食物网；
- 间接效应。

---

## Study 03 — Frog Habitat

问题：

> 哪些环境条件最有利于树蛙种群维持？

限制：

不能直接大量引入树蛙。

要求玩家理解：

环境 → 猎物 → 栖息地 → 两栖动物

之间的关系。

---

# 12. Field Notebook

这是核心系统，而不是附属图鉴。

分成：

## Species

真实物种资料。

## Observations

这一局观察到的现象。

## Hypotheses

玩家提出的假设。

## Evidence

支持/反驳记录。

## Relationships

逐渐形成的生态关系图。

## Sources

在适合的位置允许玩家查看：

> 本模型参考了哪些真实研究。

但不要把论文阅读变成游戏必要条件。

---

# 13. Simulation Core

必须是纯 TypeScript。

推荐结构：

```text
apps/
  web/
  server/

packages/
  simulation-core/
  game-content/
  science-data/
  game-protocol/
  ui-system/
  audio-system/
```

其中：

## simulation-core

不知道：

- React
- Phaser
- DOM
- Colyseus

只负责：

```text
World
HexCell
Environment
Organism
Population
Species
Interaction
Behavior
Intervention
SimulationClock
TurnResolver
Observation
HypothesisEvidence
Study
DomainEvent
```

---

# 14. Science Data 与 Gameplay Data 分离

不要把所有东西塞到 `species.json`。

建议：

```text
science-data/
  taxonomy/
  habitat/
  diet/
  interactions/
  evidence/

game-content/
  species/
  balancing/
  studies/
  observations/
```

例如：

Science：

> Tree frog uses wet habitat.

Game：

> habitatSuitability += 0.25

后者不能反向伪装成科学事实。

---

# 15. Simulation Resolution

推荐：

```text
1. player interventions
2. hydrology/environment
3. habitat suitability
4. organism movement
5. feeding
6. predation
7. physiological stress
8. reproduction
9. mortality
10. detritus/decomposition
11. vegetation growth
12. ecological feedback
13. study evaluation
14. observer-specific observations
15. evidence evaluation
16. domain events
```

必须满足：

**同一 seed + 同一初始状态 + 同一干预序列 = 同一主要结果。**

随机性用于制造世界差异，不应该成为主要胜负来源。

---

# 16. Rendering Architecture

当前官方 Phaser 文档仍把 Phaser定位为面向浏览器的 2D HTML5 游戏框架，并支持 WebGL/Canvas 与 TypeScript，非常适合 Terrarium 的微型 2D Diorama。

采用：

## React

负责：

- Landing
- Create / Join
- Notebook
- Study
- Settings
- Observation Report
- Dialog
- UI shell

## Phaser

负责：

- Terrarium
- Hex world
- organisms
- environment
- weather
- animation
- particles
- camera
- interaction feedback

禁止把每只动物做成 React Component。

---

# 17. Multiplayer

唯一正式 Multiplayer Model：

# Internet + Two Clients + Authoritative Server

不单独开发：

- LAN Mode；
- Peer-to-Peer；
- Host-as-server。

Colyseus 使用服务端修改权威 room state、客户端请求变化的同步模型；`StateView` 可以用于不同客户端的私有状态过滤，适合 Environmental/Biological 两套专业视图。

---

# 18. 无账号体系

Terrarium 永久不把 Account 作为核心 Domain Object。

不做：

- registration；
- login；
- password；
- phone；
- email；
- OAuth；
- user center；
- social profile。

只存在：

```text
Room
PlayerSession
Role
ReconnectToken
TerrariumState
```

流程：

```text
Create Experiment
↓
生成 Invite Code / Invite Link
↓
第二位观察者加入
↓
选择 Discipline
↓
Ready
↓
Start
```

ReconnectToken 只恢复当前 session。

---

# 19. MVP 发布模式

第一阶段定位为：

## Private Experimental Build

- invite-only；
- 无公共大厅；
- 无匹配；
- 无支付；
- 无排行榜；
- 无社区；
- 无公众用户运营。

这不是“规避机制”，而是 MVP 本身就没有必要建设公众平台能力。

如果未来把产品作为中国大陆公众网络游戏运营，需要重新进行具体合规评估；现行网络游戏要求中仍明确存在实名注册和登录要求，不能把匿名游客模式当作公开网络游戏的普遍替代方案。

因此架构只预留：

```text
AccessPolicy
```

MVP：

```text
PrivateInviteAccessPolicy
```

不要现在实现实名体系。

---

# 20. 美术方向

保持：

# Modern Naturalist Journal × Living Miniature Diorama

但真实物种意味着增加一条：

> **识别特征必须尊重真实物种。**

允许：

- simplified silhouette；
- painterly；
- slightly stylized；
- reduced detail。

不允许：

为了可爱把真实物种改到无法识别。

---

# 21. 生物视觉设计原则

每个正式物种建立：

```text
Species Visual Sheet
```

包含：

- key silhouette；
- real distinguishing features；
- palette；
- scale relationship；
- locomotion；
- idle behavior；
- feeding behavior；
- habitat behavior。

美术可以艺术化：

**形可以简化，识别性不能乱。**

---

# 22. 动画标准

第一版就需要：

### Creature

- idle
- move
- feed
- react
- breed cue
- die/disappear

### Environment

- rice sway
- water ripple
- rainfall
- mud wet/dry transition
- duckweed movement
- light/cloud movement

### Interaction

- inspect
- select
- intervention preview
- confirm
- cancel
- notebook discovery

---

# 23. 声音

不是最后补。

从 Vertical Slice 就建立：

### Ambience

- distant insects
- light wind
- water
- foliage
- rain
- evening ambience

### Biological cues

非常克制地使用：

- frog call；
- insect activity；
- water movement。

### UI

保持安静、精致、自然观察手册感。

### Music

少旋律、少循环。

重点是：

**soundscape > soundtrack。**

---

# 24. UI 原则

不允许做成生态数据 Dashboard。

数值是后台模型。

前台优先：

- spatial cue；
- animation；
- qualitative indicator；
- visual trend；
- observation language。

例如优先：

> “东南区域正在明显干燥。”

而不是：

> Moisture = 42.6%

高级观察能力可以逐渐提供更准确的数据。

---

# 25. Vertical Slice

不要直接制作全部 10 个物种。

第一版只做约 5 个：

- 水稻；
- 黑尾叶蝉；
- 摇蚊；
- 拟环纹豹蛛；
- 东日本树蛙。

再加：

- water；
- soil；
- light；
- temperature。

以及一个 Study。

目标时长：

**10–15 分钟。**

但必须已经具备：

- 完整美术方向；
- 完整声音基调；
- 两种 Observer；
- private information；
- multiplayer；
- Advance Day；
- 生态动画；
- Notebook；
- hypothesis；
- observation；
- reconnect；
- 一个完整实验结论。

---

# 26. Vertical Slice Gate

只有满足以下条件才能增加物种：

### A

两个人需要交流才能有效判断。

### B

玩家至少提出过一次：

> “我觉得原因可能是 X。”

### C

玩家愿意用下一 Day 主动验证假设。

### D

出现过至少一次：

> “原来如此。”

### E

推进一天本身让人期待。

### F

即使截图不解释代码背景，看起来也已经像正式独立作品。

如果任何一个明显失败：

**先修改核心体验，不增加内容。**

---

# 27. Full MVP

Vertical Slice 成立后扩展至：

- 7 × 7 Hex；
- 7–10 个真实物种；
- 3 Studies；
- 25–35 Days / Study；
- 30–50 条 meaningful interactions；
- complete Notebook；
- hypothesis/evidence；
- observer-specific report；
- reconnect；
- save/resume；
- complete audio；
- complete motion；
- basic accessibility。

---

# 28. 开发阶段

## Phase 0 — Research & Foundation

完成：

- PRODUCT.md
- GAME_DESIGN.md
- SCIENCE_MODEL.md
- SCIENCE_LEDGER.md
- ART_DIRECTION.md
- AUDIO_DIRECTION.md
- UX_SPEC.md
- ARCHITECTURE.md
- CONTENT_SCHEMA.md
- ASSET_MANIFEST.md
- MVP_PLAN.md

同时确认 Vertical Slice 物种的 Science Gate。

---

## Phase 1 — Visual Prototype

先把：

**一个没有完整玩法的生态箱**

做得视觉成立。

验证：

- camera；
- hex；
- water；
- rice；
- creature scale；
- visual hierarchy；
- lighting；
- UI relationship。

不是灰盒。

---

## Phase 2 — Vertical Slice

接入：

- Simulation；
- multiplayer；
- B+C；
- five species；
- one Study；
- observations；
- sound；
- animation。

并进行真实双人试玩。

---

## Phase 3 — Core Simulation

扩展：

- interaction density；
- decomposition；
- delayed effects；
- habitat suitability；
- environmental propagation。

---

## Phase 4 — Scientific Discovery

完成：

- Notebook；
- hypotheses；
- evidence；
- sources；
- ecological relationship map。

---

## Phase 5 — Complete Roster

逐个经过 Science Gate 加入剩余物种。

禁止批量生成 10 个 SpeciesDefinition 后再补资料。

---

## Phase 6 — Multiplayer Polish

完善：

- room code；
- invite link；
- reconnect；
- resume；
- waiting；
- peer disconnect；
- private information；
- latency feedback。

---

## Phase 7 — Experience Polish

逐项 Juice Pass：

- camera；
- water；
- weather；
- organisms；
- inspect；
- intervention；
- Advance Day；
- observation；
- evidence update；
- study outcome。

---

# 29. 测试原则

只保留高价值测试：

### Simulation

- deterministic resolution；
- core ecological interactions；
- delayed effects；
- study evaluation。

### Science/content

- invalid evidence reference；
- missing taxonomy；
- missing abstraction declaration。

### Multiplayer

- private information leakage；
- reconnect；
- room lifecycle。

### Product

一个完整双人 smoke flow。

不要为了 coverage 大量补 UI 单元测试。

---

# 30. 最重要的架构原则

按优先级：

1. **体验是否有趣**
2. **双人合作是否真实必要**
3. **生态因果是否可以理解**
4. **科学表达是否诚实**
5. **世界是否有生命感**
6. **美术、声音、交互是否达到正式产品感**
7. **信息是否清晰**
8. **新增真实物种是否容易**
9. **代码是否优雅**

最后一项永远不能凌驾于前八项。

---

# 31. 最终产品愿景

Terrarium 最终不是：

> 一个用真实动物名字包装起来的策略小游戏。

也不是：

> 一个需要读论文才能使用的科研模拟器。

而是：

> **两个观察者面对一个由真实物种和可信生态规律构成的小世界，通过不同的信息和能力共同提出假设、干预、观察，并逐渐理解这个世界。**

它应该做到：

**科学足够可信。**

**玩法足够开放。**

**系统足够耐推理。**

**画面足够想一直看。**

**声音足够让人愿意待在里面。**

**内容很少，但没有廉价感。**

这就是 Terrarium 的核心：

# Playable Ecology