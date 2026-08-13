# Terrarium Science Sources — Vertical Slice

审阅日期：2026-08-13
访问日期：下表均为 2026-08-13
机器记录：[`packages/science-data/evidence/sources.json`](../../packages/science-data/evidence/sources.json)

## 1. 选源规则

优先级如下：

1. 分类学原始描述或现代修订；
2. 专类权威目录（POWO、World Spider Catalog、Amphibian Species of the World、World Auchenorrhyncha Database）；
3. 与目标地区和关系直接匹配的同行评审田间研究；
4. 方法与对象匹配的实验研究；
5. 聚合目录只用于发现和交叉核验，不能独自消解分类冲突；
6. 二手网页、百科、无凭证观察不作为重要断言依据。

每条来源在机器记录中包含 `url`、`accessedAt`、`reviewedAt` 和使用限制。论文 DOI 优先作为稳定 URL；网页数据库使用稳定 taxon/LSID URL。

## 2. 来源清单

### SRC-01 — 水稻 accepted name

- ID：`source.ref.powo-oryza-sativa`
- 来源：[Kew Plants of the World Online — Oryza sativa L.](https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:316812-2)
- 类型：权威植物分类数据库
- Access / review：2026-08-13 / 2026-08-13
- 支持：accepted name、authority、1753 首次发表、日本栽培分布、代表性 synonymy。
- 限制：完整同物异名列表很长；机器数据只摘录追溯所需代表名称，并显式标 `REPRESENTATIVE_ONLY`。

### SRC-02 — 黑尾叶蝉 nomenclature

- ID：`source.ref.wad-nephotettix-cincticeps`
- 来源：[World Auchenorrhyncha Database — Nephotettix cincticeps](https://hoppers.speciesfile.org/otus/23343)
- 类型：专类权威数据库
- Access / review：2026-08-13 / 2026-08-13
- 支持：current combination、authority、`Selenocephalus cincticeps` 原组合及组合历史。
- 限制：用于 nomenclature；地点和生态关系另用直接田间研究。

### SRC-03 — 黑尾叶蝉取食水稻

- ID：`source.ref.oya-1980`
- 来源：[Oya 1980, DOI 10.1303/aez.15.392](https://doi.org/10.1303/aez.15.392)
- 类型：同行评审原始研究
- Access / review：2026-08-13 / 2026-08-13
- 支持：口针进入水稻木质部和韧皮部；蜜露分析区分吸汁来源。
- 精确位置：abstract。
- 限制：支持取食部位和方向，不提供本游戏数值系数。

### SRC-04 — 东京水田蜘蛛食性与共同出现

- ID：`source.ref.ishijima-et-al-2006`
- 来源：[Ishijima et al. 2006, DOI 10.1303/aez.2006.195](https://doi.org/10.1303/aez.2006.195)
- 类型：同行评审原始田间研究
- Access / review：2026-08-13 / 2026-08-13
- 地点：东京农工大学府中水田；2000 年 7–9 月。
- 支持：`Oryza sativa` 研究田、黑尾叶蝉与拟环纹豹蛛在关东水田出现、蜘蛛位于稻株基部、直接捕食黑尾叶蝉与摇蚊、早季 Diptera 替代猎物方向。
- 精确位置：methods pp.196–197；results/discussion pp.198–199。
- 限制：chironomid prey 未鉴定为 `C. kiiensis`；不把观测比例转成游戏捕食率。

### SRC-05 — 拟环纹豹蛛 accepted name

- ID：`source.ref.wsc-pardosa-pseudoannulata`
- 来源：[World Spider Catalog LSID entry](https://wsc.nmbe.ch/lsid/urn:lsid:nmbe.ch:spidersp:018875)
- 类型：蜘蛛专类权威目录
- Access / review：2026-08-13 / 2026-08-13
- 支持：accepted name、authority、LSID、日本分布、original combination、synonymy history。
- 限制：国家级分布由东京田间论文补足到关东具体场景。

### SRC-06 — 东日本树蛙 2025 原始描述

- ID：`source.ref.shimada-et-al-2025`
- 来源：[Shimada, Matsui & Tanaka 2025, DOI 10.11646/zootaxa.5590.1.3](https://doi.org/10.11646/zootaxa.5590.1.3)
- 类型：同行评审分类原始描述
- Access / review：2026-08-13 / 2026-08-13
- 支持：`Dryophytes leopardus` 新种、authority、模式信息、历史 `D. japonicus` 东/北日本 lineage、whole-genome SNP/mtDNA/形态/鸣声证据、逐县 range、静水繁殖与水田/沟渠/湿地生境。
- 精确位置：range p.77；natural history pp.78–79；discussion pp.79–82。
- 限制：近畿 hybrid zone 不能用单一外观稳定鉴定；本场景关东远离该边界。

### SRC-07 — 东日本树蛙当前目录状态

- ID：`source.ref.asw-dryophytes-leopardus`
- 来源：[Amphibian Species of the World — Dryophytes leopardus](https://amphibiansoftheworld.amnh.org/Amphibia/Anura/Hylidae/Dryophytes/Dryophytes-leopardus)
- 类型：两栖类权威目录
- Access / review：2026-08-13 / 2026-08-13
- 支持：accepted species、authority、holotype/type locality、东北日本至北海道和南萨哈林总体分布。
- 限制：生态细节优先引用原始描述。

### SRC-08 — 东日本树蛙水田食性

- ID：`source.ref.eguchi-et-al-2025`
- 来源：[Eguchi, Shimada & Imamura 2025 — J-STAGE](https://www.jstage.jst.go.jp/article/izu/19/0/19_85/_article/-char/en)
- 类型：同行评审原始田间研究
- Access / review：2026-08-13 / 2026-08-13
- 地点：京都府龟冈传统水田；2010 年 4–11 月资料，以 2025 accepted name 重新报告。
- 支持：`D. leopardus` 水田出现；胃内容物包含 Hemiptera、Diptera、Araneae、Coleoptera、Hymenoptera、Lepidoptera 等目。
- 精确位置：methods pp.87–88；Table 2 / results pp.89–90。
- 限制：多数 prey 只鉴定到目；不能支持 roster 内任何具体种级 frog-prey edge。地点不在关东，因此只用于 diet breadth，不用于关东分布。

### SRC-09 — `Chironomus kiiensis` 聚合目录状态

- ID：`source.ref.gbif-chironomus-kiiensis`
- 来源：[GBIF Backbone Taxonomy — Chironomus kiiensis](https://www.gbif.org/species/1448275)
- 类型：聚合分类数据库
- Access / review：2026-08-13 / 2026-08-13
- 支持：GBIF 当前仍以 species rank 列名，并连接 Tokunaga 1936 原始发表。
- 限制：GBIF 页面未消解条形码冲突、复合种或模式材料缺失；不能单独让该候选通过 Gate。

### SRC-10 — 摇蚊条形码 reassessment

- ID：`source.ref.pramual-et-al-2016`
- 来源：[Pramual, Simwisat & Martin 2016, DOI 10.11646/zootaxa.4072.1.2](https://doi.org/10.11646/zootaxa.4072.1.2)
- 类型：同行评审分类研究
- Access / review：2026-08-13 / 2026-08-13
- 支持：日本 `C. kiiensis` 标签材料多数与 `C. striatipennis` 聚类，但少量形成独立 cluster；揭示数据库鉴定和潜在 cryptic diversity 问题。
- 精确位置：abstract / sequence-based species delimitation result。
- 限制：该研究本身不能为所有日本材料给出稳定新名称；作为“不确定性证据”而非 accepted-name 终局。

### SRC-11 — `Chironomus kiiensis` 2025 专家修订

- ID：`source.ref.martin-kiiensis-2025`
- 来源：[Martin — Oriental Chironomus: C. kiiensis](https://www.chironomidae.net/Martin/SEAChironfile/SEAkiien.htm)
- 类型：专家持续修订资料（2025-12-04 revision）
- Access / review：2026-08-13 / 2026-08-13
- 支持：无先验名称的 COI 重析不支持与 `C. striatipennis` 的简单 synonymy；当前名下至少含多个 sequence groups；模式材料位置未记录；日本/韩国具有相似斑翅的候选种。
- 精确位置：taxon note、molecular section、revision footer。
- 限制：不是 ICZN 意义上的完整正式 revision，也没有解决 name-bearing type；正因如此 Gate 保持 HOLD。

### SRC-12 — 关东水田摇蚊群落与排水

- ID：`source.ref.ikeshoji-et-al-1980`
- 来源：[Ikeshoji et al. 1980, DOI 10.7601/mez.31.201](https://doi.org/10.7601/mez.31.201)
- 类型：三年原始田间研究
- Access / review：2026-08-13 / 2026-08-13
- 地点：东京以北约 50 km 的四块水田；1977–1979。
- 支持：关东水田存在高数量/生物量摇蚊群落；中期排水降低群落数量；早季群落结构变化。
- 限制：摘要报告 `Chironomus kiensis`，不可在当前分类争议下稳定回指 `C. kiiensis`；种级 record 为 `LOW`，community-level drainage 方向为 `HIGH`。

### SRC-13 — 历史 `C. kiiensis` 生物学

- ID：`source.ref.maeda-yano-1998`
- 来源：[Yamaguchi University Repository — Biology of Chironomus kiiensis](https://petit.lib.yamaguchi-u.ac.jp/14627)
- 类型：大学学报原始研究
- Access / review：2026-08-13 / 2026-08-13
- 支持：被历史鉴定为 `C. kiiensis` 的山口种群有水生幼虫到成虫羽化的生活史记录。
- 限制：西日本地点；无法把研究种群连到 name-bearing taxon；全部 species-specific life-history 数字为 `LOW` 且未进入 game model。

### SRC-14 — 历史 `C. kiiensis` detritus feeding 标签

- ID：`source.ref.ishii-et-al-1995`
- 来源：[Ishii, Ohba & Kondo 1995, DOI 10.1111/j.1439-0418.1995.tb01256.x](https://doi.org/10.1111/j.1439-0418.1995.tb01256.x)
- 类型：同行评审实验研究
- Access / review：2026-08-13 / 2026-08-13
- 支持：论文把其 `C. kiiensis` 幼虫归为 detritus-feeding Chironominae。
- 限制：研究早于当前 species-complex 认识，凭证身份未解决；仅保留 `LOW` 历史线索，不发布为事实。

### SRC-15 — 关东树蛙水田保水与景观关联

- ID：`source.ref.osawa-et-al-2026`
- 来源：[Osawa, Sato & Nagaoka 2026, DOI 10.1002/ece3.72845](https://doi.org/10.1002/ece3.72845)
- 类型：同行评审原始田间研究
- Access / review：2026-08-13 / 2026-08-13
- 地点：东京与神奈川约 100 个水田站点；2022–2023 breeding season。
- 支持：水田保水和周边林地与东日本树蛙 lineage occurrence 的关联。
- 限制：文章标题保留旧 `Dryophytes japonica` 拼法/名称，而关键词采用 `D. leopardus`；结合 2025 原始描述的 Kanto range 使用，因此置信度为 `MEDIUM`，不承担 nomenclature 结论。

## 3. 关键冲突如何处理

### `Dryophytes leopardus`

原始描述与当前 ASW 一致接受新种；原始描述逐县覆盖关东。因而采用新 accepted name。旧资料不做字符串批量替换，而按记录地点和 lineage 范围解释。

### `Chironomus kiiensis`

来源并不一致：

- GBIF 仍列 species；
- 2016 peer-reviewed barcode study 显示多 cluster，并曾支持与 `C. striatipennis` 的关系；
- 2025 专家重析撤回简单 synonymy，但同时确认 type-material 与多 lineage 问题未解决。

本账本不从冲突中“投票”选一个名字。可稳健得出的 `HIGH` 结论是：**名称适用范围未解决**。因此种级 Gate 为 HOLD，而 family/guild-level 的关东水田、排水和蜘蛛捕食证据仍可独立使用。

## 4. 未采用的来源类型

以下内容可用于发现线索，但未用于重要 claim：

- Wikipedia / Wikidata；
- 商业或个人自然史网页；
- 未验证的观测平台地图点；
- 搜索摘要中无法回到稳定原文的描述；
- 把其他地区或近缘种数值直接套到关东目标种的论文；
- 只凭“通常会吃”推断的食物网关系。

## 5. 复核要求

每次新增或修改重要 claim：

1. 打开原 URL，而不是仅引用搜索结果；
2. 记录当天 `accessedAt` 和科学判断 `reviewedAt`；
3. 写清页码、表格、章节或数据库字段；
4. 判断来源支持的最细分类层级；
5. 对地点、季节、生命阶段和研究方法做范围检查；
6. 发生来源冲突时降低 confidence 或 HOLD，不做无证据调和；
7. 运行 `node packages/science-data/validate.mjs`。
