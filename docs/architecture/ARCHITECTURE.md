# Terrarium 技术架构

状态：Phase 0 基线 | 最后核验：2026-08-13
规范关键词：**必须**、**不得**、**应该**、**可以**分别表示强制、禁止、默认选择和允许选择。

本文把《Terrarium MVP v2 — 完整开发方案.md》落实为可执行的软件边界。它只定义当前产品，不提供旧协议、旧存档或旧内容的兼容层。

## 1. 架构目标

系统必须同时保证：

1. 同一内容包、seed、初始状态和已接受干预序列得到同一主要结果；
2. 服务端是唯一生态状态权威，客户端只提交意图；
3. 两名观察者面对同一世界，但只收到各自获准的专业信息；
4. 科学资料、游戏参数、网络协议和表现层互不伪装、可独立审阅；
5. React 管理应用 UI，Phaser 管理实时 2D 生态箱，两者不争夺同一渲染对象；
6. Vertical Slice 先形成一个 10–15 分钟端到端产品，再扩内容和规模。

非目标：账号、公共大厅、匹配、P2P、LAN、客户端预测生态、通用 ECS、微服务、事件溯源、旧版本迁移。

## 2. 已核验技术基线

后续脚手架任务必须在锁文件中固定精确版本；本表固定的是已核验的兼容系列，不授权本任务安装依赖。

| 能力 | 选择 | 当前核验与约束 |
| --- | --- | --- |
| Runtime | Node.js 24 LTS | 官方将 v24 标为 LTS，生产只使用受支持的 LTS，不使用 v26 Current。[Node.js releases](https://nodejs.org/en/about/previous-releases) |
| Language | TypeScript 6，ESM，strict | 开启 `strict`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`；官方建议新项目启用严格检查。[TypeScript strict](https://www.typescriptlang.org/tsconfig/strict) |
| Workspace | pnpm workspace | 内部依赖一律 `workspace:*`，并启用禁止 workspace cycle；官方说明 `workspace:` 只解析本地包。[pnpm workspace](https://pnpm.io/workspaces) |
| Web UI | React 19.2 + Vite | Phaser/网络适配器是外部 store；React 用 `useSyncExternalStore` 读取不可变快照。[React useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore) |
| 2D renderer | Phaser 4.1 | 官方文档当前 API 标记 v4.1.0；Phaser 面向浏览器 2D、支持 WebGL/Canvas 和 TypeScript。[Phaser docs](https://docs.phaser.io/) |
| Multiplayer | Colyseus 0.17 | 服务端 `colyseus`、客户端 `@colyseus/sdk`、schema 4.x；0.17 是当前文档系列。[0.17 migration](https://docs.colyseus.io/migrating/0.17) |
| Runtime validation | Zod 4 | HTTP、命令和内容入口使用 Zod；Colyseus 0.17 的 `validate()` 直接接受 Zod schema。[Zod 4](https://zod.dev/packages/zod)、[Colyseus message validation](https://docs.colyseus.io/room#message-handling) |
| Deterministic RNG | `@noble/hashes` + `pure-rand`，固定精确版本与算法 | SHA-256 从 master seed 与稳定 draw key 派生子 seed；`xoroshiro128plus` 提供无偏分布，不使用 `Math.random()`。[noble-hashes](https://github.com/paulmillr/noble-hashes)、[pure-rand](https://github.com/dubzzz/pure-rand) |
| Persistence client | `pg` (node-postgres) | 使用一个有界 `Pool`；checkpoint transaction 必须 checkout 同一个 client 完成 `BEGIN/COMMIT/ROLLBACK`。[node-postgres pooling](https://node-postgres.com/features/pooling)、[transactions](https://node-postgres.com/features/transactions) |
| Tests | Vitest | 与 Vite 共用转换链；测试运行不等于类型检查，CI 必须另跑 `tsc`。[Vitest TypeScript](https://vitest.dev/guide/learn/writing-tests.html#testing-typescript) |

Colyseus schema 所在的 `game-protocol` 与 `apps/server` 必须局部覆盖 `experimentalDecorators: true`、`useDefineForClassFields: false`；这是其当前 TypeScript 要求，不得把该例外扩散到 simulation core。[Colyseus TypeScript config](https://docs.colyseus.io/state#typescript-config)

## 3. 系统上下文

```mermaid
flowchart LR
  A["Environmental Observer<br/>React + Phaser"]
  B["Biological Observer<br/>React + Phaser"]
  P["TLS reverse proxy<br/>HTTPS + WSS"]
  S["Node.js / Colyseus<br/>authoritative room"]
  C["Pure TypeScript<br/>simulation-core"]
  D["PostgreSQL<br/>checkpoints and room lookup"]
  A -->|"commands; visible projection"| P
  B -->|"commands; visible projection"| P
  P --> S
  S --> C
  S --> D
```

MVP 是单区域、单 Node.js 进程、单 PostgreSQL。没有 Redis、消息总线或独立 matchmaker。需要多进程时才引入 Colyseus Presence/Driver；不得现在构建未被容量需求证明的集群层。

## 4. Monorepo 与依赖方向

```text
apps/
  web/                 React shell、Phaser runtime、session adapter、composition root
  server/              HTTP API、Colyseus room、投影、持久化、composition root
packages/
  simulation-core/     纯确定性生态领域与用例
  science-data/        科学事实、来源、Science Gate 记录与校验
  game-content/        游戏内容、平衡、Study 与编译后的 SimulationContent
  game-protocol/       HTTP/消息/schema/错误契约；不含领域规则
  ui-system/           无领域知识的 React UI primitives/tokens
  audio-system/        无网络知识的音频播放与 semantic cue API
```

允许的内部依赖：

```mermaid
flowchart BT
  GC["game-content"] --> SC["simulation-core"]
  GC --> SD["science-data"]
  SERVER["apps/server"] --> SC
  SERVER --> GC
  SERVER --> GP["game-protocol"]
  WEB["apps/web"] --> GP
  WEB --> UI["ui-system"]
  WEB --> AUDIO["audio-system"]
```

`simulation-core`、`science-data`、`game-protocol`、`ui-system`、`audio-system` 是同层叶节点，彼此不得依赖。`game-content` 是唯一把科学证据映射为可运行模型的包。

### 4.1 职责与禁止依赖

| 单元 | 唯一职责 | 明确禁止 |
| --- | --- | --- |
| `apps/web` | 页面路由、房间连接、不可变客户端投影、React UI、Phaser scene、输入/音频适配 | 导入 `simulation-core`；在客户端执行生态规则；读取未公开科学/平衡文件；直接修改 Colyseus state |
| `apps/server` | 邀请/座位 API、权威 room、命令授权、调用 core、公开/私有投影、checkpoint | 把规则写进 room handler；信任客户端结果、角色或容量；把秘密写入同步 state |
| `simulation-core` | `resolveDay`、状态机不变量、生态规则、domain events、Study 评估 | React、Phaser、DOM、WebSocket、Colyseus、Node API、数据库、日志、系统时间、`Math.random()` |
| `science-data` | taxonomy、habitat、diet、interaction、evidence、gate 与来源完整性 | 游戏数值、Study 胜负、UI 文案推断、simulation imports |
| `game-content` | 可玩实体、平衡、Study、观察模板、证据映射；编译 `SimulationContent` | 网络 schema、React/Phaser、服务端生命周期；把 gameplay-only 值宣称为科学事实 |
| `game-protocol` | Zod 输入、Colyseus Schema 投影、消息名、错误码和版本常量 | 生态计算、内容加载、app imports；从 server 源码做跨 app 类型导入 |
| `ui-system` | 通用 tokens、布局、控件、a11y primitives | Phaser、Colyseus、Terrarium 领域名词与网络调用 |
| `audio-system` | Web Audio 生命周期、bus、淡入淡出、cue 调度 | 生态规则、网络连接、房间状态、React 组件依赖 |

所有 workspace package 只通过公开 `exports` 入口导入；禁止跨包 `src/**` 深层导入。依赖图必须由 lint/边界测试验证且无环。

## 5. 核心运行边界

### 5.1 Simulation API

`simulation-core` 暴露的最小应用 API：

```ts
type CreateSimulation = (
  content: SimulationContent,
  initial: InitialWorld,
  seed: SimulationSeed,
) => SimulationState;

type ResolveDay = (
  state: Readonly<SimulationState>,
  acceptedInterventions: readonly AcceptedIntervention[],
) => {
  state: SimulationState;
  events: readonly DomainEvent[];
  studyEvaluation: StudyEvaluation;
};
```

核心返回新状态，不持有 singleton，不做 I/O。`DomainEvent` 是已经发生的事实和表现输入，不是持久化真相源；权威真相是 checkpoint 中的完整 `SimulationState` 加命令日志。

### 5.2 确定性规则

- room 创建时服务端用 CSPRNG 产生 128-bit `baseSeed`；客户端不能指定正式实验 seed。
- 随机 draw 必须提供完整 `RandomKey = { day, stage, ruleId, subjectId, purpose, ordinal }`。core 用 `@noble/hashes` SHA-256 对长度前缀编码的 `baseSeed + RandomKey` 求 hash，取前 32 bit 作为 `pure-rand/xoroshiro128plus` 子 seed，再使用其无偏 distribution。
- RNG 是无 cursor 的 keyed function；checkpoint 只存 `baseSeed`。同 key 永远同值，开发/test 模式必须拒绝同一次 resolution 内重复 key。新增其他 draw 不会扰动已有结果。
- 所有实体、hex、干预和 interaction 在进入阶段前按稳定 ID 升序排列。不得依赖对象键、`Map` 插入顺序或客户端到达顺序。
- 每一阶段先从阶段输入快照计算 delta，再按稳定 ID 应用，避免“先遍历者获益”。
- 模型量使用整数或有单位的定点整数；禁止 `NaN`、`Infinity` 和依赖平台舍入的累计浮点状态。仅表现投影可以换算小数。
- `Date.now()`、计时器、locale、系统时区、网络延迟和帧率不得进入 core。
- 只有已经验证且接受的干预参与 resolution；同一 day 的命令按 `seatId`、`interventionId` 排序。
- fixture 测试冻结 RNG 前若干输出、每日 state hash 和 domain event 序列。算法或顺序改变即为新 engine build，旧 save 直接不兼容。

### 5.3 每日 pipeline

每一步都是 `(stageSnapshot, context, rng) -> { deltas, events }`，阶段间才提交 delta：

1. apply accepted player interventions
2. hydrology / environment
3. habitat suitability
4. organism movement
5. feeding
6. predation
7. physiological stress
8. reproduction
9. mortality
10. detritus / decomposition
11. vegetation growth
12. ecological feedback
13. study evaluation
14. observer-specific observation derivation
15. hypothesis evidence evaluation
16. domain event finalization

第 14 步产生领域级 `ObservationCandidate`，不决定传给哪个 socket；服务端 projection policy 根据已锁定角色生成 `EnvironmentalPrivateProjection` 或 `BiologicalPrivateProjection`。第 16 步为事件分配稳定的 `d{day}-s{stage}-n{sequence}` ID，并生成对完整 payload 的 canonical hash。

### 5.4 Domain events

```ts
type DomainEventBase<K extends string, P> = Readonly<{
  eventId: string;
  day: number;
  stage: SimulationStage;
  ordinal: number;
  kind: K;
  visibility: "PUBLIC_CANDIDATE" | "ROLE_CANDIDATE" | "INTERNAL";
  payload: Readonly<P>;
}>;

type DomainEvent =
  | DomainEventBase<"ENVIRONMENT_CHANGED", { variableId: string; cellId: string; fromBand: string; toBand: string }>
  | DomainEventBase<"ORGANISM_MOVED", { groupId: string; contentId: string; fromCellId: string; toCellId: string }>
  | DomainEventBase<"FEEDING_OCCURRED" | "PREDATION_OCCURRED", { actorGroupId: string; targetGroupId: string; cellId: string; magnitude: number }>
  | DomainEventBase<"STRESS_CHANGED", { groupId: string; causeId: string; fromBand: string; toBand: string }>
  | DomainEventBase<"REPRODUCTION_OCCURRED" | "MORTALITY_OCCURRED", { groupId: string; cellId: string; magnitude: number }>
  | DomainEventBase<"DECOMPOSITION_OCCURRED", { cellId: string; magnitude: number }>
  | DomainEventBase<"VEGETATION_CHANGED", { contentId: string; cellId: string; fromBand: string; toBand: string }>
  | DomainEventBase<"STUDY_EVALUATED", { outcome: StudyOutcome; reasonIds: readonly string[] }>
  | DomainEventBase<"OBSERVATION_CANDIDATE", { role: ObserverRole; signalId: string; subjectId?: string; cellId?: string }>
  | DomainEventBase<"EVIDENCE_EVALUATED", { hypothesisId: string; status: EvidenceStatus }>;
```

event payload 只含稳定 ID、整数、band 和领域事实，不含玩家文案、asset、socket 或 Phaser 指令。server projector 决定它是否成为 public playback、角色 observation 或仅内部审计事件；`visibility` 是候选分类，不是绕过 projection policy 的发送指令。

## 6. 权威房间

`TerrariumRoom` 只是 transport adapter，内部委托：

```text
validated command
  -> RoomApplicationService (phase/role/revision/idempotency)
  -> simulation-core or notebook/intervention use case
  -> ProjectionBuilder
  -> Colyseus state mutation
  -> CheckpointRepository at stable boundary
```

服务端持有未裁剪的 `SimulationState`；Colyseus state 只保存网络投影。客户端永远不收到隐藏模型参数、未触发关系、另一角色的私有观察或 resume credential。

Colyseus 当前明确要求 state 只由服务端变更，并按 property patch 同步。[State synchronization](https://docs.colyseus.io/state) 所有消息先经共享 Zod schema 的 `safeParse()`，再检查角色、phase、`expectedRevision`、capacity 和幂等键。

### 6.1 Live room 状态机

```mermaid
stateDiagram-v2
  [*] --> WAITING
  WAITING --> OBSERVING: two roles + both ready
  OBSERVING --> RESOLVING: both advanceReady
  RESOLVING --> WATCHING: atomic resolve + checkpoint
  WATCHING --> REFLECTING: both watched or timeout
  REFLECTING --> OBSERVING: both continue + next day
  REFLECTING --> COMPLETED: study terminal
  COMPLETED --> [*]: disposed after retention
```

`peerPresence = PAUSED` 是正交 gate，不是 phase。任一席位掉线时保留原 phase，禁止开始 resolution 或推进 day；如果正在 `RESOLVING`，服务端完成原子计算和 checkpoint，再暂停在 `WATCHING`。

## 7. 私有信息

共享 Room schema 只含公开投影。两个小型私有投影字段用 Colyseus `@view(ENVIRONMENTAL_TAG)` / `@view(BIOLOGICAL_TAG)` 标注；join 时为每个 client 建空的独立 `StateView`，首次成功选择角色后才把 root state 以该角色 tag 加入。角色选择是一次性的，不能在看过私有信息后切换。

官方说明默认整个 state 对所有客户端可见，`StateView` 必须显式分配给 `client.view`，且适合小型 private fields；它不适合大数据过滤。[StateView](https://docs.colyseus.io/state/view) 因此：

- full world 留在 server 内存，绝不依赖 `StateView` 隐藏大模型；
- 私有投影只放观察报告、角色专属定性读数和已发现线索；
- 每个 `@view` 字段都必须有编码后泄漏测试；
- `onReconnect` 验证原 seat/role 和 view，不能从客户端 payload 重建权限；
- 日志、错误和 analytics 不记录私有 payload 或 capability token。

## 8. Reconnect、save 与 resume

两种恢复机制不得混用：

1. **传输重连**：Colyseus 0.17 `onDrop` 调用 `allowReconnection(client, 120)`；客户端自动重试，并把 `room.reconnectionToken` 仅放 `sessionStorage` 以支持刷新后 `client.reconnect()`。token 只恢复当前 live room/seat，成功后会轮换。官方 0.17 明确区分 `onDrop`、`onReconnect` 和最终 `onLeave`。[Reconnection](https://docs.colyseus.io/room/reconnection)
2. **持久化 resume**：只在稳定 checkpoint 恢复整个实验。创建者获得高熵 `resumeCode`，数据库只存其哈希；它创建一个新的 live room 和新 PlayerSession，不恢复旧 Colyseus token。恢复后回到原 phase 的暂停态，两个角色席位重新领取；历史私有记录仍按角色投影。

checkpoint 原子保存：`saveSchemaVersion`、`protocolVersion`、`engineBuildId`、`contentHash`、base seed、完整 simulation state、已接受命令、notebook 和 phase。只有全部版本精确相等才加载；没有 upgrader、fallback 或 migration。Private Experimental Build 更新导致不兼容时，明确返回 `SAVE_INCOMPATIBLE`；旧实验按明确的 retention policy 清理。

掉线超过 120 秒成为 final leave；active study 停止接收替补 seat，并给仍在线的一方 10 分钟保存/离开窗口，随后写 stable checkpoint、断开并 dispose live room。checkpoint 自最后活动起保留 30 天；这是 Private Experimental Build 默认值，变更属于产品 policy 而不是 simulation input。

## 9. React、Phaser 与 audio 适配

`apps/web` 只有一个 `GameSessionClient`：它拥有 Colyseus room、把可见 schema patch 归一为缓存的不可变 `ClientProjection`，并暴露 `subscribe/getSnapshot/sendCommand`。

- React 通过 `useSyncExternalStore` 订阅 projection，负责 Landing、Create/Join、Notebook、Study、Settings、报告、dialog 和 overlay。
- Phaser 在 React mount 后由一个容器 adapter 创建一次 `Phaser.Game`，unmount 时销毁；Scene 只订阅 `GameSessionClient` 和本地 `PlaybackDirector`。
- Phaser 管理 hex、organism sprite、camera、weather、particles 和 world hit testing；React 不为 organism 创建组件。
- server projection 是目标状态；`PlaybackDirector` 根据 `playback.events` 生成可取消动画。动画结束不改变生态状态，只发送 `watch.complete`。
- Phaser 的 hover/select/camera 是本地瞬时状态；干预 preview 由客户端 adapter 构造，确认后才发命令。
- `audio-system` 只接收 `AudioCue`（如 `AMBIENCE_RAIN_START`、`FROG_ACTIVITY_HINT`），由 web mapper 从公开/本角色可见事件映射；音频不得成为绕过私有投影的信息侧信道。

React 官方把第三方系统连接视为 Effect 并要求清理；外部 store 快照必须不可变且在未变化时保持引用相等。[Synchronizing with Effects](https://react.dev/learn/synchronizing-with-effects)、[useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore)

Colyseus 也提供能处理 StrictMode 和不可变 state snapshot 的 `@colyseus/react` hooks。[Colyseus React SDK](https://docs.colyseus.io/getting-started/react) 本项目仍使用底层 `@colyseus/sdk`：Phaser 与 React 必须共享同一个非 React session owner，且刷新后的 manual reconnect 会替换 room/listeners。不得同时再建一套 hook connection。

## 10. 内容加载

构建时 `science-data` 与 `game-content` 经 Zod 和跨引用校验编译成 immutable `ContentBundle`。server 启动时只加载已编译、hash 验证通过的 bundle；room 固定其 `contentHash`，运行中不热换。

Vertical Slice 中的日本水田摇蚊只能作为可替换功能群代理进入 Study 01：其 gate 为 `HOLD`，不得发布为已确认 accepted species，不得展示 LOW 级种级断言。具体规则见 [CONTENT_SCHEMA.md](./CONTENT_SCHEMA.md)。web 不打包原始 science/gameplay 文件，只接收经过 gate 的 player projection。

## 11. 开发与部署拓扑

### Local

```text
Vite :5173
  /api/* and websocket path -> Node/Colyseus :2567
Node/Colyseus -> local PostgreSQL
Vitest -> pure packages / server adapters (isolated test database only where needed)
```

一个根命令并发启动 web、server 和数据库依赖，但每个 app 保持独立入口。Vite 只转译 TypeScript，因此 `typecheck` 是单独的 required check。[Vite TypeScript](https://vite.dev/guide/features.html#typescript)

### Production MVP

```text
CDN/static host: apps/web/dist
TLS reverse proxy: /api + /colyseus websocket upgrade
one Node 24 LTS process: apps/server
managed PostgreSQL: checkpoints and invite/resume lookup
```

同源 HTTPS/WSS 降低 cookie/CORS 配置面；健康检查分 `healthz`（进程）和 `readyz`（DB/内容 bundle）。优雅关闭先拒绝新 seat、完成正在运行的 resolution、写 stable checkpoint，再调用 Colyseus graceful shutdown。默认 WebSocket 足够；当前官方仍把 WebTransport 标为 experimental，MVP 不采用。[Colyseus server](https://docs.colyseus.io/server)、[WebTransport](https://docs.colyseus.io/server/transport/webtransport)

## 12. 测试边界

| 边界 | 必须验证 | 不做 |
| --- | --- | --- |
| core | RNG fixture、deterministic day、阶段不变量、核心 interaction、delayed effect、Study evaluation | DOM、网络 mock、覆盖率导向测试 |
| content | schema、引用、Science Gate、HOLD/visibility 负向规则、bundle hash | 以 snapshot 代替科学审阅 |
| protocol | 所有 payload parse、schema field 限制、错误映射、精确版本拒绝 | 旧版兼容 fixture |
| server | 权威命令、幂等、phase/revision、私有编码泄漏、reconnect、checkpoint/load | 多区域和虚构容量压测 |
| web | adapter snapshot、React/Phaser mount-cleanup、watch replay | 每个 presentational component 单测 |
| product | 两浏览器完整 Study 01 smoke，含断线重连 | 广泛 E2E 矩阵 |

Colyseus schema 单结构最多 64 个序列化字段，字段顺序必须一致，且 `NaN`/`Infinity` 会被编码为 0；网络 schema 必须小而嵌套、禁止非法数值，并以 server/client 同一 `game-protocol` 实现为准。[Schema limitations](https://docs.colyseus.io/state#limitations-and-best-practices)

## 13. 关键决策记录

- [ADR-0001：Monorepo 依赖边界](./ADR/0001-monorepo-boundaries.md)
- [ADR-0002：确定性 core 与权威服务器](./ADR/0002-deterministic-authoritative-simulation.md)
- [ADR-0003：私有投影与精确版本协议](./ADR/0003-private-projections-and-protocol.md)
- [ADR-0004：Checkpoint 与不兼容恢复](./ADR/0004-checkpoints-without-migrations.md)
- [ADR-0005：React–Phaser 单向适配边界](./ADR/0005-react-phaser-boundary.md)

实施顺序见 [IMPLEMENTATION_WORKPACKAGES.md](./IMPLEMENTATION_WORKPACKAGES.md)，网络细节见 [PROTOCOL.md](./PROTOCOL.md)。
