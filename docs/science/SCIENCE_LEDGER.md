# Terrarium Science Ledger — Vertical Slice

审阅快照：2026-08-13
审阅范围：水稻、黑尾叶蝉、`Chironomus kiiensis` 候选、拟环纹豹蛛、东日本树蛙，以及 Study 01 所需最小关系
机器事实账本：[`packages/science-data/evidence/claims.json`](../../packages/science-data/evidence/claims.json)

本文件记录 Science Gate 决策与设计推导。事实原文、精确 locator 和来源引用以机器账本为准。

## 1. Gate 总表

| 审阅对象 | Taxonomy | Geography | Habitat | Diet / interaction | Abstraction | Overall / visibility | 决策 |
|---|---:|---:|---:|---:|---:|---:|---|
| `Oryza sativa` | APPROVED | APPROVED | APPROVED | APPROVED | APPROVED | **APPROVED / PUBLIC_SPECIES** | 作为命名物种进入切片 |
| `Nephotettix cincticeps` | APPROVED | APPROVED | APPROVED | APPROVED | APPROVED | **APPROVED / PUBLIC_SPECIES** | 作为命名物种进入切片 |
| `Chironomus kiiensis` | HOLD | HOLD | HOLD | HOLD | APPROVED | **HOLD / RESEARCHER_ONLY** | 候选名与种级 claims 不进入玩家内容 |
| 水田摇蚊功能群 | HOLD | APPROVED | APPROVED | APPROVED | APPROVED | **HOLD / PUBLIC_FUNCTIONAL_GROUP** | 仅作为 Study 01 allowlist 内的功能群代理 |
| `Pardosa pseudoannulata` | APPROVED | APPROVED | APPROVED | APPROVED | APPROVED | **APPROVED / PUBLIC_SPECIES** | 作为命名物种进入切片 |
| `Dryophytes leopardus` | APPROVED | APPROVED | APPROVED | APPROVED | APPROVED | **APPROVED / PUBLIC_SPECIES** | 采用 2025 accepted name；历史记录按地理谱系解释 |

## 2. 分物种 Gate 记录

### SG-01 — 水稻

- **Taxonomy / Evidence**：POWO 接受 `Oryza sativa L.`，1753；`claim.science.rice-taxonomy`；`HIGH`。
- **Geography / Evidence**：POWO 记录日本引入栽培；府中研究田种植 `O. sativa`；`claim.science.rice-japan-kanto`；`HIGH`。
- **Habitat / Evidence**：研究田明确有灌溉、移栽和稻株结构；`claim.science.rice-paddy-habitat`；`HIGH`。
- **Diet & interaction / Evidence**：黑尾叶蝉直接取食水稻维管组织；`claim.science.leafhopper-feeds-rice`；`HIGH`。
- **Model**：水稻 patch 接收水分、光照和叶蝉取食压力，提供植被结构。
- **Abstraction**：patch unit、每日生长、干旱压力和取食敏感度无自然单位，全部 `GAMEPLAY_ONLY`。
- **Decision**：APPROVED。既不模拟品种，也不声明真实产量。

### SG-02 — 黑尾叶蝉

- **Taxonomy / Evidence**：World Auchenorrhyncha Database 接受 `Nephotettix cincticeps (Uhler, 1896)`；原组合 `Selenocephalus cincticeps`；`claim.science.leafhopper-taxonomy`；`HIGH`。
- **Geography / Evidence**：东京府中水田的 7–9 月采样与直接观察；`claim.science.leafhopper-kanto-paddy`；`HIGH`。
- **Habitat / Evidence**：稻株由下至上均可活动；寄主取食有直接生理观察。
- **Diet / Evidence**：木质部与韧皮部取食；`claim.science.leafhopper-feeds-rice`；`HIGH`。
- **Predator / Evidence**：拟环纹豹蛛直接捕食；`claim.science.spider-eats-leafhopper`；`HIGH`。
- **Model**：以聚合 population pressure 影响水稻，被同 Hex/邻近 Hex 蜘蛛捕食。
- **Abstraction**：增长率、feeding pressure 和 removal cap 均 `GAMEPLAY_ONLY`；不编码病毒或植原体传播。
- **Decision**：APPROVED。

### SG-03 — `Chironomus kiiensis` 候选

- **Taxonomy / Evidence A**：GBIF 列 `Chironomus kiiensis Tokunaga, 1936` 为 species；`claim.science.midge-name-listed`；`MEDIUM`，但 GBIF 本身不能消解后续冲突。
- **Taxonomy / Evidence B**：Pramual et al. 2016 发现多数日本 `C. kiiensis` 标签材料与 `C. striatipennis` 接近，少数形成独立聚类；`claim.science.midge-identity-unresolved`。
- **Taxonomy / Evidence C**：Martin 2025 在无先验标签的序列重析后不支持简单 synonymy，但指出模式材料位置不明，当前 `C. kiiensis` 名下至少含多个组；同一 claim；综合 `HIGH` 的“不确定性结论”。
- **Geography / Evidence**：Ikeshoji et al. 1980 在东京以北约 50 km 水田报告 `Chironomus kiensis`，但拼写、历史鉴定和复合种问题阻止种级回指；`claim.science.midge-kanto-historical-record`；`LOW`。
- **Habitat / Diet / Life history**：历史论文的水田、detritus feeding 和发育资料均保存为 `LOW` 审计线索，不能作为 `C. kiiensis` 玩家事实。
- **Model**：使用 `organism.jp-paddy.chironomid-proxy` 表示浅水依赖、排水下降、成虫/羽化猎物与蜘蛛食物可用性。
- **Abstraction**：功能群没有 scientific name；不使用历史论文的发育天数、温度阈值或代数；所有转换值 `GAMEPLAY_ONLY`。
- **Decision**：HOLD。候选种不进入命名 roster；功能群代理占用五槽位 roster 中的摇蚊槽位。
- **解除 HOLD 所需证据**：修订必须把关东凭证标本与模式或指定新模材料建立可复核联系，并解决 `C. striatipennis` complex 的名称边界。

### SG-04 — 拟环纹豹蛛

- **Taxonomy / Evidence**：WSC 接受 `Pardosa pseudoannulata (Bösenberg & Strand, 1906)`，列明 original combination 与 synonymy；`claim.science.spider-taxonomy`；`HIGH`。
- **Geography / Evidence**：WSC 国家分布含日本；府中研究直接出现；`claim.science.spider-japan-kanto-paddy`；`HIGH`。
- **Habitat / Evidence**：研究点主要捕食者，常在稻株基部；`claim.science.spider-microhabitat`；`HIGH`。
- **Diet / Evidence**：直接观察到黑尾叶蝉和摇蚊类群；`claim.science.spider-eats-leafhopper`、`claim.science.spider-eats-chironomids`；`HIGH`。
- **Model**：地表/稻株基部搜索，捕食相邻叶蝉，并从摇蚊功能群获得替代猎物贡献。
- **Abstraction**：Hex 搜索、每日需求和移除能力均 `GAMEPLAY_ONLY`；不声称摇蚊种级身份。
- **Decision**：APPROVED。

### SG-05 — 东日本树蛙

- **Taxonomy / Evidence**：Shimada et al. 2025 以多源遗传、形态、幼体和鸣声描述 `Dryophytes leopardus Shimada & Matsui, 2025`；ASW 接受；`claim.science.frog-taxonomy`；`HIGH`。
- **History**：`Hyla japonica` / `Dryophytes japonicus` 只在“东日本与北日本种群”意义上是历史鉴定，不是对仍有效 `D. japonicus` 的全局 synonymy。
- **Geography / Evidence**：原始描述明确列关东所有县和东京都；`claim.science.frog-kanto-range`；`HIGH`。
- **Habitat / Evidence**：水田、池塘、沟渠、湿地等静水繁殖；`claim.science.frog-habitat-breeding`；`HIGH`。东京/神奈川水田调查支持保水与周边林地；`claim.science.frog-water-retention`；`MEDIUM`。
- **Diet / Evidence**：胃内容物含 Hemiptera、Diptera、Araneae 等多个目；`claim.science.frog-order-level-diet`；`HIGH`。
- **Limitation**：研究多数只鉴定到目，不能建立 roster 内具体种级捕食关系；`claim.science.frog-no-species-prey-edge`；`HIGH`。
- **Model**：静水、植被边缘与 broad small-arthropod index 形成 habitat condition。
- **Abstraction**：权重、阈值与三日延迟全部 `GAMEPLAY_ONLY`。
- **Decision**：APPROVED。

## 3. Interaction Ledger

| ID | Evidence | Model | Abstraction | Confidence |
|---|---|---|---|---|
| `interaction.study01.leafhopper-feeds-rice` | 黑尾叶蝉口针进入水稻木质部与韧皮部（`claim.science.leafhopper-feeds-rice`） | 叶蝉压力降低稻株 condition | 每日 aggregate；数值为游戏参数 | HIGH |
| `interaction.study01.spider-predates-leafhopper` | 东京水田直接观察（`claim.science.spider-eats-leafhopper`） | 空间重叠产生捕食压力 | 1 Hex 与 daily cap 为游戏参数 | HIGH |
| `interaction.study01.spider-predates-chironomid-guild` | 东京水田直接观察到 chironomids 被捕食（`claim.science.spider-eats-chironomids`） | 摇蚊功能群可成为猎物 | family/guild target，绝不提升到 `C. kiiensis` | HIGH |
| `interaction.study01.water-supports-chironomid-guild` | 关东水田中期排水降低摇蚊数量（`claim.science.midge-paddy-functional-group`） | 干燥降低水生阶段适宜度 | 定性水状态、响应速率为游戏参数 | HIGH |
| `interaction.study01.chironomid-guild-supports-spider` | 摇蚊直接成为猎物，且早季丰富（`claim.science.model-chironomid-spider-subsidy`） | 替代猎物贡献蜘蛛 food index | 不声称真实种群增长率 | MEDIUM |
| `interaction.study01.water-supports-frog-breeding` | 静水繁殖与关东保水关联（两个 frog habitat claims） | 保水提高繁殖生境适宜度 | suitability 权重与日数为游戏参数 | HIGH |
| `interaction.study01.arthropod-index-supports-frog` | 胃内容物为多个节肢动物目（frog diet claims） | broad prey index 影响成蛙 condition | 不建立 roster 内种级捕食边 | HIGH |

## 4. Study 01 参数分类

以下参数可支撑首个 Study，但都只是游戏量：

- `abstract patch/population units`；
- `condition per day`；
- `pressure per population unit`；
- `0-1 habitat index`；
- `adult-prey index`；
- `food index`；
- `suitability weight`；
- `consecutive game days`；
- `hex` 搜索范围。

它们不对应真实个体数、平方米、水深、捕食率、日增长率、耐受阈值或恢复时间。参数只能用于比较同一局内的方向和趋势。

## 5. 禁止发布 / 排除清单

| ID | 禁止断言 | 原因 | 状态 |
|---|---|---|---|
| EX-01 | “本游戏中的摇蚊就是 `Chironomus kiiensis`。” | 名称适用范围与关东材料身份未解决 | 禁止 |
| EX-02 | “`C. kiiensis` 在关东水田确定存在。” | 历史记录为 `LOW` 且无法连到 name-bearing taxon | 禁止 |
| EX-03 | “`C. kiiensis` 幼虫以腐屑为食。” | 历史鉴定受 species complex 污染 | 禁止作为玩家事实 |
| EX-04 | “东日本树蛙捕食黑尾叶蝉。” | 证据仅到 Hemiptera | 禁止 |
| EX-05 | “东日本树蛙捕食 `C. kiiensis`。” | 证据仅到 Diptera，且候选种 HOLD | 禁止 |
| EX-06 | “东日本树蛙捕食拟环纹豹蛛。” | 证据仅到 Araneae | 禁止 |
| EX-07 | “蜘蛛每天能吃 2.5 只叶蝉。” | `2.5` 是无自然单位的游戏 population unit | 禁止自然史表述 |
| EX-08 | “树蛙连续三天缺水就会产生生理压力。” | 三日是短局延迟参数 | 禁止自然史表述 |
| EX-09 | “`Dryophytes japonicus` 是 `D. leopardus` 的 synonym。” | 只有东/北日本历史种群被拆分，前者仍是有效物种 | 禁止全局替换 |

## 6. 决策日志

### DEC-2026-08-13-01 — 摇蚊槽位降为功能群

**决定**：保留五槽位结构，但把 `Chironomus kiiensis` 命名物种改为 `organism.jp-paddy.chironomid-proxy` 功能代理。
**理由**：证据足以支持“关东水田摇蚊—排水—蜘蛛猎物”方向，不足以支持候选种身份。
**实现约束**：代理的 authored record 与 player projection 均结构性省略 `scientificName`；`scienceSubjectId` 只指向 `taxon.jp-paddy.chironomid-guild`，`proxyUsage.allowedStudyIds` 只含 `study.jp-paddy.living-paddy`；玩家事实只引用该功能群 gate 批准的 HIGH/MEDIUM claims。
**替代方案否决**：不选择 `C. striatipennis` 作为替代名，因为同一复合群名称边界仍不能证明与关东目标材料匹配。

### DEC-2026-08-13-02 — 不建树蛙种级捕食边

**决定**：东日本树蛙只消费 broad small-arthropod prey index。
**理由**：直接胃内容物证据大多到目；从“吃 Hemiptera”推成“吃 N. cincticeps”会超出证据分辨率。
**实现约束**：Study 01 的 frog mapping 必须写明 no species-specific edge。

### DEC-2026-08-13-03 — 采用 2025 树蛙修订

**决定**：关东槽位 accepted name 使用 `Dryophytes leopardus Shimada & Matsui, 2025`。
**理由**：原始描述明确覆盖关东，且当前 ASW 接受。
**实现约束**：旧 `Hyla japonica` / `Dryophytes japonicus` 记录只能在地点属于新种范围且语境适用时作为 historical identification；不建全局兼容别名。

### DEC-2026-08-13-04 — 参数与科学层物理分离

**决定**：science-data 不保存平衡值；所有初值、权重、日率、阈值只存在 game-content 且逐参数标 `GAMEPLAY_ONLY`。
**理由**：防止 UI、Notebook 或后续工具把游戏值误当自然事实。

## 7. 审阅与复核

- 所有来源在 2026-08-13 逐 URL 联网核验；
- `Dryophytes leopardus` 使用 2025 原始描述与当前两栖类权威目录交叉核验；
- `Chironomus kiiensis` 同时核对保留种级名称的聚合目录、2016 peer-reviewed DNA 研究和 2025 专家修订，冲突未被抹平；
- 物种关系优先使用日本田间直接观察；
- 数据引用完整性由 `node packages/science-data/validate.mjs` 检查；
- 下一次强制审阅：任何分类变更、任何新 player fact、或准备把摇蚊功能群提升为物种时。
