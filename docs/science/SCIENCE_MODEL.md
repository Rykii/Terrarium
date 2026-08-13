# Terrarium Vertical Slice Science Model

状态：Phase 0 / Vertical Slice 五槽位
科学审阅日期：2026-08-13
适用场景：日本关东里山稻田边缘微湿地，晚春至盛夏
不适用：真实种群预测、农艺决策、保护评估、精确物候或田间损失估算

## 1. 科学定位

Terrarium 是 **science-informed interactive ecosystem simulation**。现实证据约束物种身份、场景合理性和因果方向；空间、时间、数量与响应强度为游戏抽象。本模型不以“看起来合理”替代证据，也不把平衡参数反向表述为自然参数。

机器数据的权威入口是 [`packages/science-data/index.json`](../../packages/science-data/index.json)。游戏层只能通过 claim ID 引用科学层，不能在游戏文件中自创科学事实。

## 2. 四层语义

### Evidence

来源实际支持的观察或分类结论。每条可用证据必须有：

- 稳定 URL；
- access date 与 review date；
- 精确 locator；
- 来源类型；
- 断言边界与局限。

Evidence 记录在 `evidence/sources.json` 与 `evidence/claims.json`。同一篇论文可以支持多个 claim，但每个 claim 必须单独说明 locator 和置信度。

### Scientific Fact

可由证据直接支撑、允许作为事实陈述的内容。例如：东京府中水田直接观察到拟环纹豹蛛捕食黑尾叶蝉。只有 `playerFactEligible: true` 且非 `LOW` 的 `SCIENTIFIC_FACT` 可以进入玩家事实。

### Science-informed Model

因果方向受证据约束，但游戏把多个真实过程合并。例如：早季摇蚊作为替代猎物，可贡献拟环纹豹蛛的食物可获得性。这种模型方向不能冒充已测得的种群效应。

### Gameplay Abstraction

为 10–15 分钟 Study 设计的离散规则和数值。例如“一 Hex 搜索半径”“连续三天不适宜后产生压力”。所有此类值必须标为 `GAMEPLAY_ONLY`，不得出现在物种科学介绍中。

## 3. Confidence 规则

| 等级 | 含义 | 玩家科学事实 |
|---|---|---|
| `HIGH` | 权威分类来源，或直接且对象/地点匹配的研究 | 可以，仍需保留适用范围 |
| `MEDIUM` | 支持性证据、合理跨研究整合，或存在明确但可控的范围差异 | 可以谨慎表述，不可夸大 |
| `LOW` | 身份、地点、对象或方法不足以稳定支持当前断言 | 禁止 |
| `GAMEPLAY_ONLY` | 游戏平衡值或人为离散规则 | 禁止作为科学事实 |

校验器额外禁止：

- `LOW` claim 设为 player eligible；
- `SCIENCE_INFORMED_MODEL` claim 设为 player eligible；
- 游戏 `playerFacts` 引用上述任一内容；
- 未通过 Science Gate 的分类单元以科学名进入游戏物种文件。

## 4. Science Gate

每个候选分类单元依次检查：

1. **Taxonomy**：accepted name、authority、原组合/同物异名/历史误用、权威来源、审阅日期；
2. **Geography**：日本存在、关东存在、晚春至盛夏合理；
3. **Habitat**：水田、浅水、沟渠、稻株、草埂或湿地边缘的直接关联；
4. **Diet & interaction**：只建立来源能够分辨到相应分类层级的关系；
5. **Gameplay abstraction**：逐条写明 Evidence / Model / Abstraction / Confidence。

Gate 状态只有：

- `APPROVED`：审阅对象通过；只有同时为 `PUBLIC_SPECIES` 的 species 才能按学名进入内容；
- `HOLD`：当前证据不足；只有带 proxy policy 的 `PUBLIC_FUNCTIONAL_GROUP` 可按功能群粒度进入明确 allowlist 的 Study；
- `REJECTED`：与场景或产品边界不符。

玩家可见性唯一使用 `PUBLIC_SPECIES | PUBLIC_FUNCTIONAL_GROUP | RESEARCHER_ONLY | HIDDEN`。`RESEARCHER_ONLY` 与 `HIDDEN` 永不进入 player bundle。

不设置兼容层或“暂时当作正确”的别名。分类变化通过显式 name history 与重新审阅处理。

## 5. 名称与实体解析

### 分类记录不是字符串主键

系统使用稳定内部 ID（如 `taxon.jp.dryophytes-leopardus`），并分别存储：

- accepted name；
- authority；
- accepted status；
- historical name / original combination / synonym / misidentification；
- 来源与 claim；
- Science Gate 决策。

### 历史名称不自动等于同物异名

`Hyla japonica` 与 `Dryophytes japonicus` 的东日本种群历史记录可对应 `D. leopardus`，但 `D. japonicus` 本身仍是有效物种。因此记录为 `historical_identification_before_split`，不做全局 synonym 替换。

### 分类事实按审阅日期版本化

当前数据是 2026-08-13 的审阅快照。发生下列事件时必须重新走 Gate：

- 权威目录改变 accepted name；
- 新修订指定模式或新模材料；
- 新研究改变关东分布或分类边界；
- 游戏希望把功能群关系提升为种级关系；
- 玩家文案需要新增未在 claims registry 中的事实。

## 6. 五槽位 Science Gate 结论

### 水稻 — `Oryza sativa`

- **Taxonomy**：`Oryza sativa L.`，Kew POWO 接受名，1753；`HIGH`。
- **Geography**：日本栽培存在；东京府中研究田直接种植；`HIGH`。
- **Habitat**：浅水灌溉水田的生产者与结构植物；`HIGH`。
- **Diet / relation**：本模型只把光、水、土壤养分作为资源方向；黑尾叶蝉取食水稻有直接证据。
- **Gate**：`APPROVED`。
- **Gameplay**：生长、水分压力、叶蝉压力全部是 `GAMEPLAY_ONLY`；不输出产量预测。

### 黑尾叶蝉 — `Nephotettix cincticeps`

- **Taxonomy**：accepted combination `Nephotettix cincticeps (Uhler, 1896)`；原组合 `Selenocephalus cincticeps Uhler, 1896`；`HIGH`。
- **Geography**：东京府中水田 7–9 月直接记录；`HIGH`。
- **Habitat**：稻株上活动并以水稻为寄主；`HIGH`。
- **Diet / relation**：口针进入水稻木质部与韧皮部；拟环纹豹蛛直接捕食；均为 `HIGH`。
- **Gate**：`APPROVED`。
- **Gameplay**：每日增长、单位取食压力与被捕食上限均为 `GAMEPLAY_ONLY`；Study 01 不模拟病原传播。

### 摇蚊候选 — `Chironomus kiiensis`

- **Taxonomy**：GBIF 仍列种级名称，但 2016 条形码研究显示日本材料包含不同聚类；2025 专家修订认为早先与 `C. striatipennis` 的合并不受支持，同时明确指出模式材料位置不明、多个谱系共用此名；物种名适用范围未稳定。
- **Geography**：东京以北约 50 km 的水田论文报告 `Chironomus kiensis`（原文拼写），但不能把该历史鉴定安全映射到 name-bearing `C. kiiensis`；`LOW`。
- **Habitat / Diet**：历史研究中的水田、发育和 detritus feeding 记录保留为审计线索，但均不可转为该种的玩家事实。
- **Gate**：`HOLD`。
- **Gameplay**：五槽位 roster 中的摇蚊槽位改为 `organism.jp-paddy.chironomid-proxy`，authored/player projection 均不含 `scientificName` 字段，显示名“水田摇蚊功能群”。它只使用关东水田摇蚊群落对保水/排水的响应，以及蜘蛛捕食摇蚊的类群级证据。
- **重新通过条件**：现代分类修订把可复核的关东凭证标本与名称模式或指定新模材料连接，并澄清 `C. striatipennis` complex 内各谱系。

### 拟环纹豹蛛 — `Pardosa pseudoannulata`

- **Taxonomy**：World Spider Catalog 接受 `Pardosa pseudoannulata (Bösenberg & Strand, 1906)`；原组合 `Tarentula pseudoannulata`，并有可追溯 synonymy；`HIGH`。
- **Geography**：WSC 覆盖日本；东京府中水田直接记录；`HIGH`。
- **Habitat**：研究田中的主要捕食者，常见于稻株基部；`HIGH`。
- **Diet / relation**：直接观察捕食黑尾叶蝉和摇蚊；摇蚊只确认到类群层级；`HIGH`。
- **Gate**：`APPROVED`。
- **Gameplay**：空间搜索、每日食物需求和捕食移除上限为 `GAMEPLAY_ONLY`。

### 东日本树蛙 — `Dryophytes leopardus`

- **Taxonomy**：Shimada & Matsui 2025 描述，AMNH ASW 当前接受；综合 mtDNA、whole-genome SNP、形态、幼体和鸣声；`HIGH`。
- **Geography**：原始描述逐一列出关东所有县与东京都；`HIGH`。
- **Habitat**：水田、池塘、沟渠、湿地等静水繁殖环境；东京/神奈川调查支持水田保水与周边林地的关联；`HIGH` / `MEDIUM`。
- **Diet / relation**：水田胃内容物直接记录多个节肢动物目；`HIGH`。但多数只鉴定到目，不能建立对另四个 roster 条目的种级捕食边。
- **Gate**：`APPROVED`。
- **Gameplay**：水、植被与 broad arthropod prey index 共同形成适宜度；权重和延迟均为 `GAMEPLAY_ONLY`。

## 7. Study 01 最小因果模型

Study 01 使用以下有证据约束的方向：

```text
retained shallow water
  -> paddy chironomid guild habitat
  -> adult/available chironomid prey
  -> wolf-spider food availability

rice
  -> leafhopper food
  -> rice feeding pressure

wolf spider
  -> predation pressure on leafhopper

retained still water + vegetated edge + broad arthropod prey index
  -> East Japan tree-frog habitat condition
```

这不是完整自然食物网。它是能支持一次“观察—假设—干预—更新信念”的最小连通切片。

### 明确不建的边

- `Dryophytes leopardus -> Nephotettix cincticeps`：只有 Hemiptera 目级证据；
- `Dryophytes leopardus -> Chironomus kiiensis`：只有 Diptera 目级证据且候选摇蚊身份未过 Gate；
- `Dryophytes leopardus -> Pardosa pseudoannulata`：只有 Araneae 目级证据；
- `Pardosa pseudoannulata -> Chironomus kiiensis`：直接证据只到 chironomids，不到该种；
- `Chironomus kiiensis -> detritus`：历史鉴定受分类身份问题污染，不进入玩家事实。

## 8. 时间与空间抽象

- 一步为一个 game day，不映射真实 24 小时内的全部生态过程；
- Hex 是相对微生境，不代表固定平方米数；
- population unit、condition、pressure、food index 均无自然单位；
- 连续取食和捕食合并为每日 aggregate；
- 水分状态是定性 habitat state，不是实测水深；
- 生命周期只保留 Study 所需阶段信号，不使用历史论文的真实日数；
- 同一 seed、初态与干预序列应给出相同主要结果，但随机机制不属于本任务。

## 9. 玩家事实发布规则

发布前必须满足：

1. 文案逐字语义不超出 claim statement；
2. claim 为 `SCIENTIFIC_FACT`；
3. `playerFactEligible` 为 `true`；
4. confidence 为 `HIGH` 或 `MEDIUM`；
5. 文案保留分类层级和地点/季节边界；
6. 任何数字若来自 game content，必须以游戏机制语言呈现，不能用自然史口吻。

玩家界面只发布“水田摇蚊功能群”及其功能群级事实，不展示候选学名或种级争议。候选名与争议只保留在 `RESEARCHER_ONLY` 审阅记录；不得为了界面简洁把功能群重新命名为候选种。

## 10. 数据责任边界

本 Phase 0 交付只定义科学数据、首批内容与验证规则，不实现：

- UI / Notebook 展示；
- 模拟引擎；
- 服务器或多人协议；
- Study 完整胜负/结论逻辑；
- 网络来源自动刷新。

来源更新由人工审阅触发；机器校验负责引用完整性和发布边界，不判断论文真伪或自动提升置信度。
