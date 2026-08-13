# Terrarium 内容契约

状态：Phase 0 normative draft | 最后核验：2026-08-13
适用范围：`packages/science-data`、`packages/game-content` 及其编译产物

本文定义数据形状和跨数据不变量。示例是 TypeScript 类型草案，不是本任务的代码实现。所有 authored JSON 在进入应用前必须由 Zod 4 `strictObject` schema 校验，未知字段即错误；类型定义只能从 schema 推导，不能手写第二份漂移的 interface。[Zod 4](https://zod.dev/packages/zod)

## 1. 分层与发布原则

```text
Scientific Fact
  science-data: source + claim + taxonomy + gate review
          |
          | explicit evidence/model/abstraction mapping
          v
Science-informed Gameplay Model
  game-content: parameters + rules + studies + observation templates
          |
          | compile, validate, hash
          v
Player Projection / SimulationContent
```

- `science-data` 只描述资料说了什么，以及审阅状态。
- `game-content` 只描述 Terrarium 如何简化、调参和展示。
- `SimulationContent` 只含 core 运行所需值，不含 UI 富文本或完整 bibliographic record。
- `PlayerContentProjection` 只含通过 visibility policy 的内容，不含隐藏参数、未审核 claim 或内部备注。
- 任意字段缺失都必须失败；不得用默认 taxonomy、推断 source 或“合理猜测”补洞。

## 2. 标识符、数值和时间

### 2.1 ID

所有 ID 是小写 ASCII opaque string，格式 `kind.namespace.slug`，最大 96 字符，例如：

```text
taxon.jp.oryza-sativa
organism.jp-paddy.rice
organism.jp-paddy.chironomid-proxy
interaction.study01.spider-preys-small-insects
study.jp-paddy.living-paddy
source.doi.10-xxxx-example
```

要求：

- ID 在一个 `contentSchemaVersion` 内唯一且不可由 display name 动态生成。
- taxonomy 修订只改变引用目标或 accepted name，不迫使 gameplay ID 改名。
- Study roster 使用 `slotId + entityContentId`；替换一个候选实体只改 `entityContentId`，规则不得写科学名。
- core、协议、存档只持有 ID；拉丁名和本地名只存在于经过 gate 的内容投影。

### 2.2 数值

authoring 可以用带单位的十进制；编译器必须换算为明确 scale 的整数：

```ts
type FixedPoint = {
  value: number;       // safe integer
  scale: 1000;         // 1 model unit = value / scale
  unit: "ratio" | "mm" | "celsius_milli" | "energy" | "population_milli";
};
```

禁止无单位 number、`NaN`、`Infinity`、负零及运行时依 locale 解析。概率编译为 `[0, 1_000_000]` 的整数 ppm。

### 2.3 日期与版本

科学审阅日期是 ISO `YYYY-MM-DD`；不得参与 simulation。bundle 版本：

```ts
type ContentManifest = {
  contentSchemaVersion: 1;
  contentVersion: string;       // human-readable build version
  engineContractVersion: 1;
  generatedAt: string;          // metadata only
  contentHash: string;          // sha256 of canonical compiled payload
};
```

canonical payload 使用固定字段顺序、ID 排序和 UTF-8。`generatedAt` 不进入 hash。hash 不相等就是不同内容，不做兼容推断。

## 3. science-data

建议 authored 布局：

```text
packages/science-data/src/data/
  taxonomy/*.json
  habitats/*.json
  claims/*.json
  interactions/*.json
  sources/*.json
  gates/*.json
```

### 3.1 来源

```ts
type SourceRecord = {
  id: SourceId;
  kind: "journal_article" | "monograph" | "dataset" | "authority_database";
  title: string;
  authors: readonly string[];
  year: number;
  locator: { doi?: string; url?: string; isbn?: string };
  accessedOn?: string;
  notes?: string;                 // researcher-only
};
```

`locator` 至少一个字段。博客、搜索摘要和 AI 输出不能作为正式 source。

### 3.2 Taxonomy

```ts
type TaxonBase = {
  id: TaxonId;
  taxonomySourceIds: readonly SourceId[];
  reviewedOn: string;
};

type SpeciesTaxonRecord = TaxonBase & {
  rank: "species";
  acceptedScientificName: string;
  authority: string;
  synonyms: readonly {
    name: string;
    authority?: string;
    status: "synonym" | "historical_usage" | "superseded_combination";
    sourceIds: readonly SourceId[];
  }[];
};

type FunctionalGroupRecord = TaxonBase & {
  rank: "functional_group";
  internalLabel: string;
  memberTaxonIds?: readonly TaxonId[];
};

type TaxonRecord = SpeciesTaxonRecord | FunctionalGroupRecord;
```

功能群没有 accepted species name；`internalLabel` 仅供研究审阅。玩家标签来自已审核 gate 的 proxy policy，不能从内部 taxonomy 自动投影。

### 3.3 科学 claim

```ts
type EvidenceConfidence = "HIGH" | "MEDIUM" | "LOW" | "GAMEPLAY_ONLY";
type ClaimScope = "taxon" | "functional_group" | "habitat" | "interaction";

type EvidenceClaim = {
  id: ClaimId;
  subjectId: TaxonId | HabitatId | InteractionEvidenceId;
  scope: ClaimScope;
  predicate:
    | "occurs_in"
    | "uses_habitat"
    | "feeds_on"
    | "preys_on"
    | "competes_with"
    | "depends_on"
    | "associated_with";
  objectId: TaxonId | HabitatId;
  geography: readonly string[];
  season?: readonly string[];
  sourceIds: readonly SourceId[];
  evidenceSummary: string;
  confidence: EvidenceConfidence;
  reviewedOn: string;
};
```

`EvidenceClaim` 不含 gameplay coefficient。`GAMEPLAY_ONLY` claim 必须位于 game-content abstraction 记录，不得伪装为有 source 的现实结论。

### 3.4 Science Gate

```ts
type GateStatus = "APPROVED" | "HOLD" | "REJECTED";
type PlayerVisibility =
  | "PUBLIC_SPECIES"
  | "PUBLIC_FUNCTIONAL_GROUP"
  | "RESEARCHER_ONLY"
  | "HIDDEN";

type ScienceGateRecord = {
  id: GateId;
  subjectId: TaxonId;
  gateStatus: GateStatus;
  playerVisibility: PlayerVisibility;
  steps: {
    taxonomy: "PASS" | "HOLD" | "FAIL";
    geography: "PASS" | "HOLD" | "FAIL";
    habitat: "PASS" | "HOLD" | "FAIL";
    dietAndInteraction: "PASS" | "HOLD" | "FAIL";
    gameplayAbstraction: "PASS" | "HOLD" | "FAIL";
  };
  approvedClaimIds: readonly ClaimId[];
  blockedClaimIds: readonly ClaimId[];
  reviewer: string;
  reviewedOn: string;
  rationale: string;
  proxyPolicy?: {
    allowedUse: "FUNCTIONAL_GROUP_PROXY_ONLY";
    publicLabel: string;
    prohibitedPresentation: readonly (
      | "SCIENTIFIC_NAME"
      | "SPECIES_LEVEL_FACT"
      | "LOW_CONFIDENCE_FACT"
    )[];
  };
};
```

跨字段规则：

| Gate | 允许的 visibility | 可进入 simulation | 可对玩家陈述 |
| --- | --- | --- | --- |
| `APPROVED` | `PUBLIC_SPECIES`、`PUBLIC_FUNCTIONAL_GROUP`、`RESEARCHER_ONLY` | roster 实体必须是 public visibility；researcher-only 只可作为内部 evidence | 仅 `approvedClaimIds` 中 HIGH/MEDIUM 的 player-safe claim |
| `HOLD` | `PUBLIC_FUNCTIONAL_GROUP`、`RESEARCHER_ONLY`、`HIDDEN` | 只有 `PUBLIC_FUNCTIONAL_GROUP + proxyPolicy`，且 game-content 另有 Study allowlist | 只允许功能群级 HIGH/MEDIUM claim；不得展示 accepted species 或 LOW 种级断言 |
| `REJECTED` | `RESEARCHER_ONLY`、`HIDDEN` | 否 | 否 |

任何 step 为 `FAIL` 时 gate 只能 `REJECTED`。`HOLD + PUBLIC_FUNCTIONAL_GROUP` 必须有 `proxyPolicy`；允许它进入哪些 Study 属于 game-content policy，science-data 不引用 Study ID。`APPROVED + PUBLIC_SPECIES` 必须关联 rank 为 `species` 的完整 taxonomy。

## 4. game-content

建议 authored 布局：

```text
packages/game-content/src/content/
  organisms/*.json
  interactions/*.json
  balancing/*.json
  studies/*.json
  observations/*.json
  abstractions/*.json
```

### 4.1 可玩实体

```ts
type PlayableEntityDefinition = {
  contentId: ContentId;
  entityKind: "species" | "functional_group";
  scienceGateId: GateId;
  presentation: {
    commonName: string;
    shortDescription: string;
    visualAssetId: AssetId;
    scaleClass: "MICRO" | "SMALL" | "MEDIUM" | "LARGE";
  };
  habitatTags: readonly HabitatTag[];
  trophicRoles: readonly (
    | "PRODUCER"
    | "PRIMARY_CONSUMER"
    | "DETRITIVORE"
    | "PREDATOR"
  )[];
  model: OrganismModelParameters;
  abstractionIds: readonly AbstractionId[];
  proxyUsage?: {
    allowedStudyIds: readonly StudyId[];
  };
};
```

`entityKind` 必须与 gate 的公开层级一致。authored schema 不接受 `scientificName`；编译器只可从 `APPROVED + PUBLIC_SPECIES` 的 `SpeciesTaxonRecord.acceptedScientificName` 注入 player projection。`HOLD` 实体必须是 `functional_group`，且 `proxyUsage.allowedStudyIds` 必须非空并受 gate 的 `FUNCTIONAL_GROUP_PROXY_ONLY` 约束。

### 4.2 Gameplay abstraction

```ts
type GameplayAbstraction = {
  id: AbstractionId;
  subjectContentIds: readonly ContentId[];
  evidenceClaimIds: readonly ClaimId[];
  evidence: string;       // reality-supported direction
  model: string;          // implemented rule
  abstraction: string;    // compression/simplification
  confidence: EvidenceConfidence;
  playerFacing: boolean;
};
```

`playerFacing: true` 时 `confidence` 不得为 `LOW` 或 `GAMEPLAY_ONLY`。游戏参数可以依赖 LOW/GAMEPLAY_ONLY 设计判断，但 UI 必须以观察性/不确定语言呈现，不能成为“物种事实”。

### 4.3 Interaction

```ts
type InteractionDefinition = {
  id: InteractionId;
  actorContentId: ContentId;
  targetContentId: ContentId;
  kind:
    | "CONSUMPTION"
    | "PREDATION"
    | "COMPETITION"
    | "HABITAT_DEPENDENCY"
    | "DECOMPOSITION"
    | "INDIRECT_EFFECT";
  evidenceClaimIds: readonly ClaimId[];
  rule: {
    trigger: TriggerExpression;
    effect: readonly ModelEffect[];
    delayDays: number;
    priority: number;
  };
  abstractionId: AbstractionId;
};
```

trigger/effect 是受限 discriminated union AST，不允许内容里嵌 JavaScript、表达式字符串或 `eval`。`priority` 只排序规则，不决定遍历实体顺序。

### 4.4 Study

```ts
type StudyDefinition = {
  id: StudyId;
  title: string;
  researchQuestion: string;
  observationPeriodDays: number;
  roster: readonly {
    slotId: string;
    entityContentId: ContentId;
    initialPopulation: FixedPoint;
    allowed: boolean;
  }[];
  grid: {
    layout: "HEX_ODD_R";
    width: 7;
    height: 7;
    cells: readonly InitialCellDefinition[];
  };
  initialEnvironment: EnvironmentDefinition;
  interventions: readonly InterventionDefinition[];
  constraints: readonly StudyConstraint[];
  outcomeRules: readonly OutcomeRule[];
  observationTemplateIds: readonly ObservationTemplateId[];
};
```

Vertical Slice 使用 `study.jp-paddy.living-paddy`，`observationPeriodDays` 以能形成 10–15 分钟体验的最小天数为准，不提前采用 Full MVP 的 25–35 天。

### 4.5 Intervention

```ts
type InterventionDefinition = {
  id: InterventionTypeId;
  role: "ENVIRONMENTAL" | "BIOLOGICAL";
  target: "WORLD" | "HEX" | "ORGANISM_GROUP";
  capacityCost: number;
  parameters: readonly ParameterSpec[];
  validationRule: InterventionRule;
  modelEffects: readonly ModelEffect[];
  playerText: string;
};
```

客户端只发送 `interventionTypeId + targetId + parameter values`；effect 永远由 server 使用当前 bundle 查得。

### 4.6 Observation 与 hypothesis evidence

```ts
type ObservationTemplate = {
  id: ObservationTemplateId;
  role: "ENVIRONMENTAL" | "BIOLOGICAL";
  trigger: ObservationTrigger;
  salience: number;
  cooldownDays: number;
  presentation: {
    qualitativeText: string;
    trend: "RISING" | "FALLING" | "STABLE" | "UNCERTAIN";
    precision: "QUALITATIVE" | "BANDED" | "MEASURED";
  };
  publicClaimIds: readonly ClaimId[];
};

type EvidenceRule = {
  id: EvidenceRuleId;
  hypothesisTag: string;
  signalIds: readonly string[];
  outcome:
    | "CONTRADICTED"
    | "WEAKLY_SUPPORTED"
    | "SUPPORTED"
    | "STRONGLY_SUPPORTED";
  minimumIndependentSignals: number;
};
```

不得产生 `CONFIRMED`。模板渲染变量来自 observation projection allowlist，不允许读取完整 state path。

## 5. 摇蚊功能群阶段性约束

Vertical Slice 的摇蚊槽位按以下**强制**内容记录处理；这不是 accepted species 发布：

```json
{
  "contentId": "organism.jp-paddy.chironomid-proxy",
  "entityKind": "functional_group",
  "gateStatus": "HOLD",
  "playerVisibility": "PUBLIC_FUNCTIONAL_GROUP",
  "allowedUse": "FUNCTIONAL_GROUP_PROXY_ONLY",
  "publicLabel": "日本水田摇蚊功能群代理",
  "proxyUsage": {
    "allowedStudyIds": ["study.jp-paddy.living-paddy"]
  },
  "prohibitedPresentation": [
    "SCIENTIFIC_NAME",
    "SPECIES_LEVEL_FACT",
    "LOW_CONFIDENCE_FACT"
  ]
}
```

额外不变量：

- Study 01 只能通过 `entityContentId` 引用该代理，任何候选学名不得出现在 Study、protocol enum、asset key、class name 或玩家文案。
- compiled player projection 中 `scientificName` 必须缺省，不能是空字符串或占位名。
- 只有 subject scope 为 `functional_group` 且 confidence 为 `HIGH`/`MEDIUM` 的 approved claim 可以进入 notebook Sources。
- internal taxonomy candidate 可以保留在 researcher-only science record，但编译 player bundle 时必须结构性删除，而非依赖 UI 隐藏。
- 将来 Gate 通过时，以新的 approved `entityContentId` 替换 Study roster mapping；不保留代理兼容 alias，不静默改写已有 save。

## 6. 编译产物

```ts
type CompiledContentBundle = {
  manifest: ContentManifest;
  simulation: {
    organisms: Readonly<Record<ContentId, RuntimeOrganismDefinition>>;
    interactions: readonly RuntimeInteractionDefinition[];
    studies: Readonly<Record<StudyId, RuntimeStudyDefinition>>;
  };
  player: {
    organisms: Readonly<Record<ContentId, PlayerOrganismContent>>;
    studies: Readonly<Record<StudyId, PlayerStudyContent>>;
    sources: Readonly<Record<SourceId, PlayerSourceContent>>;
  };
  audit: {
    gateRecordIds: readonly GateId[];
    abstractionIds: readonly AbstractionId[];
    sourceIds: readonly SourceId[];
  };
};
```

`RuntimeOrganismDefinition` 带已量化参数、稳定排序后的 interaction IDs 和 gate metadata，但无 UI 富文本。`PlayerOrganismContent` 没有模型系数、内部 claim、blocked source 或其他角色的观察模板。

server 启动按顺序：parse authored files → validate local schema → validate references → evaluate Science Gate policy → compile fixed-point runtime → build player projection → canonicalize → hash。任一步失败都拒绝启动，不用旧 bundle fallback。

## 7. 错误模型

内容编译错误格式：

```ts
type ContentDiagnostic = {
  code:
    | "SCHEMA_INVALID"
    | "DUPLICATE_ID"
    | "REFERENCE_MISSING"
    | "REFERENCE_KIND_MISMATCH"
    | "GATE_NOT_APPROVED"
    | "HOLD_PROXY_POLICY_MISSING"
    | "PLAYER_VISIBILITY_VIOLATION"
    | "LOW_CONFIDENCE_PUBLIC_CLAIM"
    | "ABSTRACTION_MISSING"
    | "UNIT_INVALID"
    | "NON_DETERMINISTIC_ORDER";
  file: string;
  jsonPath: string;
  referencedId?: string;
  message: string;
};
```

诊断必须包含源文件和 JSON path，按 `file/jsonPath/code` 稳定排序，方便 CI 与审阅。错误不得自动修复。

## 8. 最小 Vertical Slice 内容集合

必须有且仅先实现：

- 1 个 7×7 Study 初始世界；
- 水稻、黑尾叶蝉、拟环纹豹蛛、东日本树蛙及上述摇蚊功能群代理五个 gameplay entity slot；
- water、soil moisture、light、temperature 四个环境变量；
- 两角色各至少三种能形成互补推理的 observation template；
- 一个可达的 Stable/Recovering/Declining/Collapsed/Inconclusive 结论集合；
- 每个 interaction 的 evidence/model/abstraction 记录；
- 每个 public fact 的 source 和 gate 可追溯链。

除摇蚊代理的明确 HOLD 规则外，其他实体也只有在各自 Science Gate 通过后才能公开；本文列出它们不等于代替科学审阅。

## 9. 高价值验证

1. 所有 JSON 通过 schema 且未知字段失败；
2. 所有引用存在、kind 匹配、无重复 ID；
3. 每个 gameplay interaction 有 abstraction，每个 player-facing claim 有 source；
4. 同一输入两次编译得到相同 canonical bytes/hash；
5. HOLD 摇蚊代理不能输出 scientific name、种级 claim 或 LOW claim；
6. `REJECTED`、`HIDDEN`、`RESEARCHER_ONLY` 内容不能进入 simulation roster 或 player bundle；
7. Study 规则只引用 content ID，不包含 accepted scientific name；
8. 所有 runtime 数值是 safe integer 且单位/范围有效。

不为每份 JSON 建 snapshot；测试不替代人工 Science Gate 和玩家文案审阅。
