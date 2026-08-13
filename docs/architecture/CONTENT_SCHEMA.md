# Terrarium 内容契约

状态：Phase 0 normative draft | 最后核验：2026-08-13
适用范围：`packages/science-data`、`packages/game-content` 及其编译产物

本文定义数据形状和跨数据不变量。Phase 0 的机器真相是包内 JSON、JSON Schema、TypeScript contract 与无依赖 `validate.mjs` 的共同结果；校验器负责阻止它们的枚举和跨引用漂移。应用实现开始后，以 Zod 4 `strictObject` 作为 authored JSON 的单一运行时 schema，并从 schema 推导应用类型；未知字段即错误。[Zod 4](https://zod.dev/packages/zod)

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

TypeScript contract 使用命名 template-literal 类型（如 `SourceId = \`source.ref.${string}\``、`ClaimId = \`claim.science.${string}\``、`ContentId = \`organism.${string}.${string}\``、`SlotId = \`slot.${string}.${string}\``）；完整小写、段数、长度与跨引用仍由运行时 schema/validator 强制。

要求：

- ID 在一个 `schemaVersion` 内唯一且不可由 display name 动态生成。
- taxonomy 修订只改变引用目标或 accepted name，不迫使 gameplay ID 改名。
- Study roster 使用 `slotId + entityContentId`；替换一个候选实体只改 `entityContentId`，规则不得写科学名。
- core 与协议只持有 ID；拉丁名和本地名只存在于经过 gate 的内容投影。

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
type AuthoredContentManifest = {
  schemaVersion: 1;
  contentVersion: "phase0.1";
  engineContractVersion: 1;
  studyId: "study.jp-paddy.living-paddy";
  observationDays: 4;
  advanceCount: 3;
  interventionCapacityPerRolePerDay: 2;
  reconnectGraceSeconds: 120;
  roleBinding: "LOCK_ON_FIRST_SELECTION";
  durableSaveResume: false;
};

type CompiledContentManifest = AuthoredContentManifest & {
  generatedAt: string;          // metadata only
  contentHash: string;          // sha256 of canonical compiled payload
};
```

canonical payload 使用固定字段顺序、ID 排序和 UTF-8。`generatedAt` 不进入 hash。hash 不相等就是不同内容，不做兼容推断。

## 3. science-data

Phase 0 authored 布局是：

```text
packages/science-data/
  taxonomy/taxa.json
  geography/geography.json
  habitat/habitats.json
  diet/diet.json
  interactions/interactions.json
  evidence/{claims,sources}.json
  schema/{types.ts,science-data.schema.json}
```

### 3.1 来源

```ts
type SourceRecord = {
  id: SourceId;
  kind:
    | "AUTHORITY_DATABASE"
    | "AGGREGATOR_DATABASE"
    | "PRIMARY_TAXONOMY"
    | "PRIMARY_RESEARCH"
    | "EXPERT_REVISION";
  citation: string;
  year: number;
  doi?: string;
  url: string;
  accessedAt: string;
  reviewedAt: string;
  notes: string;                 // researcher-only
};
```

`url` 必须是 HTTPS。博客、搜索摘要和 AI 输出不能作为正式 source。

### 3.2 Taxonomy

```ts
type SpeciesTaxonRecord = {
  id: TaxonId;
  rank: "species";
  acceptedScientificName: string;
  authority: string;
  acceptedStatus: "ACCEPTED" | "DISPUTED_APPLICATION";
  commonNames: Readonly<Record<string, string>>;
  nameHistory: readonly {
    name: string;
    relationship: string;
  }[];
  sourceIds: readonly SourceId[];
  claimIds: readonly ClaimId[];
  scienceGate: ScienceGate;
};

type FunctionalGroupRecord = {
  id: TaxonId;
  rank: "functional_group";
  internalLabel: string;
  memberTaxonIds: readonly TaxonId[];
  sourceIds: readonly SourceId[];
  claimIds: readonly ClaimId[];
  scienceGate: ScienceGate;
};

type TaxonRecord = SpeciesTaxonRecord | FunctionalGroupRecord;
```

功能群没有 accepted species name；`internalLabel` 仅供研究审阅。玩家标签来自已审核 gate 的 proxy policy，不能从内部 taxonomy 自动投影。

### 3.3 科学 claim

```ts
type EvidenceConfidence = "HIGH" | "MEDIUM" | "LOW" | "GAMEPLAY_ONLY";
type EvidenceClaim = {
  id: ClaimId;
  subjectId: TaxonId;
  category: string;
  statement: string;
  evidenceLevel: "SCIENTIFIC_FACT" | "SCIENCE_INFORMED_MODEL";
  confidence: Exclude<EvidenceConfidence, "GAMEPLAY_ONLY">;
  sourceIds: readonly SourceId[];
  locator: string;
  playerFactEligible: boolean;
};
```

`EvidenceClaim` 不含 gameplay coefficient。`GAMEPLAY_ONLY` 记录只位于 game-content parameter/abstraction，不得伪装为有 source 的现实 claim。

### 3.4 Science Gate

```ts
type GateStatus = "APPROVED" | "HOLD" | "REJECTED";
type PlayerVisibility =
  | "PUBLIC_SPECIES"
  | "PUBLIC_FUNCTIONAL_GROUP"
  | "RESEARCHER_ONLY"
  | "HIDDEN";

type ScienceGate = {
  gateStatus: GateStatus;
  playerVisibility: PlayerVisibility;
  taxonomy: GateStatus;
  geography: GateStatus;
  habitat: GateStatus;
  dietInteraction: GateStatus;
  gameplayAbstraction: GateStatus;
  approvedClaimIds: readonly ClaimId[];
  blockedClaimIds: readonly ClaimId[];
  decision: string;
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

任何 step 为 `REJECTED` 时 gate 只能 `REJECTED`。`HOLD + PUBLIC_FUNCTIONAL_GROUP` 必须有 `proxyPolicy`；允许它进入哪些 Study 属于 game-content policy，science-data 不引用 Study ID。`APPROVED + PUBLIC_SPECIES` 必须关联 rank 为 `species` 的完整 taxonomy。Gate 作为 science subject 的唯一内嵌审阅结果存在，不另建可漂移的 gate ID。

### 3.5 科学 interaction 节点

`ScientificInteraction` 唯一使用 `actorId + targetId`，不用容易与 bibliographic source 混淆的 `sourceId`。两端必须引用 taxon/functional-group subject，或 `interactions.json` 中显式声明的 `modelNodes`。`ENVIRONMENTAL_FACTOR` 与 `MODEL_INDEX` 节点只给因果图稳定 ID；它们的描述不得伪装成新的科学 claim，具体方向仍必须引用已有 `claimIds`。

## 4. game-content

Phase 0 authored 布局是：

```text
packages/game-content/src/
  manifest.json
  types.ts
  organisms/*.json
  evidence/study-01.json
```

Vertical Slice 在此基础上增加 `src/vertical-slice/**`，存放 Study、interaction、observation、evidence rule 与 abstraction 的 authored JSON，以及一个只做装配/编译的 TypeScript 入口。科学 JSON 由 `@terrarium/science-data` 的公开 Vertical Slice 数据集出口提供；不得跨包深层导入或复制。`@terrarium/game-content` 的公开入口必须导出已验证 compiled bundle、`contentHash` 与 initial world，server 不在启动时扫描目录或自行拼输入。

### 4.1 可玩实体

```ts
type PlayableEntityDefinition = {
  schemaVersion: 1;
  contentId: ContentId;
  rosterSlotId: SlotId;
  entityKind: "species" | "functional_group";
  scienceSubjectId: TaxonId;
  science: {
    claimIds: readonly ClaimId[];
    playerFacts: readonly { text: string; claimIds: readonly ClaimId[] }[];
    limitations: readonly string[];
  };
  gameplay: {
    role: string;
    parameters: Readonly<Record<string, GameplayParameter>>;
  };
  proxyUsage?: {
    allowedStudyIds: readonly StudyId[];
  };
};
```

`entityKind` 必须与 `scienceSubjectId` 所指 gate 的公开层级一致。authored schema 不接受 `scientificName`、`names` 或重复的 gate/visibility 字段；编译器只可从 `APPROVED + PUBLIC_SPECIES` 的 `SpeciesTaxonRecord` 注入名称投影。`HOLD` 实体必须是 `functional_group`，且 `proxyUsage.allowedStudyIds` 必须非空并受 science subject 的 `FUNCTIONAL_GROUP_PROXY_ONLY` 约束。

### 4.2 Gameplay abstraction

```ts
type GameplayAbstraction = {
  id: AbstractionId;
  evidenceClaimIds: readonly ClaimId[];
  evidence: string;       // reality-supported direction
  model: string;          // implemented rule
  abstraction: string;    // compression/simplification
  confidence: "HIGH" | "MEDIUM";
  parameterClass: "GAMEPLAY_ONLY";
};
```

`evidence` 只概括 claim 已支持的现实方向；`model` 与 `abstraction` 明确 Terrarium 实现了什么及压缩了什么。参数一律标为 `GAMEPLAY_ONLY`，映射置信度不得为 `LOW` 或 `GAMEPLAY_ONLY`。游戏参数可以依赖 LOW/GAMEPLAY_ONLY 设计判断，但 UI 必须以观察性/不确定语言呈现，不能成为“物种事实”。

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
    slotId: SlotId;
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

Vertical Slice 使用 `study.jp-paddy.living-paddy`，`observationPeriodDays` 固定为 `4`，产生三次 Advance/Resolve；不提前采用 Full MVP 的 25–35 天。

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
  abstractionIds: readonly AbstractionId[];
  outcome:
    | "INSUFFICIENT"
    | "CONTRADICTED"
    | "WEAKLY_SUPPORTED"
    | "SUPPORTED"
    | "STRONGLY_SUPPORTED";
  minimumIndependentSignals: number;
};
```

`abstractionIds` 必填、非空且不得重复，compiler 在 runtime bundle 中按 ID 稳定排序。对于每个引用该 evidence rule 的 Study，每个 abstraction 必须由 actor 与 target 都在该 Study roster 中的 interaction 使用；同时，该 abstraction 的 `evidenceClaimIds` 必须至少有一项出现在该规则 signals 所对应的 Study observation templates 的 `publicClaimIds` 联集中。此 trace 规则不依赖 signal 或 claim 的偶然唯一性。

不得产生 `CONFIRMED`。模板渲染变量来自 observation projection allowlist，不允许读取完整 state path。

## 5. 摇蚊功能群阶段性约束

Vertical Slice 的摇蚊槽位按以下**强制**内容记录处理；这不是 accepted species 发布：

```json
{
  "contentId": "organism.jp-paddy.chironomid-proxy",
  "rosterSlotId": "slot.jp-paddy.chironomid",
  "entityKind": "functional_group",
  "scienceSubjectId": "taxon.jp-paddy.chironomid-guild",
  "proxyUsage": {
    "allowedStudyIds": ["study.jp-paddy.living-paddy"]
  }
}
```

对应 science subject 唯一持有 `gateStatus=HOLD`、`playerVisibility=PUBLIC_FUNCTIONAL_GROUP`、公开标签和三项 `prohibitedPresentation`；game-content 不复制这些字段。

额外不变量：

- Study 01 只能通过 `entityContentId` 引用该代理，任何候选学名不得出现在 Study、protocol enum、asset key、class name 或玩家文案。
- compiled player projection 中 `scientificName` 必须缺省，不能是空字符串或占位名。
- 只有 `subjectId` 指向该 `functional_group`、confidence 为 `HIGH`/`MEDIUM`，且列入 gate `approvedClaimIds` 的 claim 可以进入 notebook Sources。
- internal taxonomy candidate 可以保留在 researcher-only science record，但编译 player bundle 时必须结构性删除，而非依赖 UI 隐藏。
- 将来 Gate 通过时，以新的 approved `entityContentId` 替换 Study roster mapping；不保留代理兼容 alias，也不热改正在运行的 room 或已编译 bundle。

## 6. 编译产物

```ts
type CompiledContentBundle = {
  manifest: CompiledContentManifest;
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
    scienceSubjectIds: readonly TaxonId[];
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
