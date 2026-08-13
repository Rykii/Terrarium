# Terrarium 协议契约

状态：Phase 0 normative draft | 最后核验：2026-08-13
协议系列：`protocolVersion = 1`

本文定义 Vertical Slice 的 HTTP、Colyseus room state、命令、生命周期、错误和恢复边界。`packages/game-protocol` 是唯一 wire contract 来源；server 与 web 都从它的公开入口导入，不从彼此源码推导类型。

## 1. 基本规则

- server authoritative：client 发 command，不发 state delta 或 simulation result。
- 所有不可信输入先做 Zod strict validation，再做授权与领域校验。
- join、HTTP、room state 和每个 command 都携带当前 `protocolVersion`；只接受精确相等。
- 不协商最低版本、不降级、不双写旧字段。breaking change 增加版本并删除旧实现。
- 所有会改状态的 command 必须有幂等 `commandId` 和 `expectedRevision`。
- wire 使用稳定 ID、整数、枚举字符串和一维集合；禁止 `Date`、class method、任意 JSON blob、`NaN`/`Infinity`。
- capability credential（invite、reconnect）绝不进入 Colyseus synchronized state、日志或 error details。

Colyseus 0.17 当前客户端包是 `@colyseus/sdk`，server 是 `colyseus`，schema 是 4.x；客户端只消费 `packages/game-protocol` 的 concrete schema classes。[TypeScript SDK](https://docs.colyseus.io/getting-started/typescript)、[0.17 migration](https://docs.colyseus.io/migrating/0.17)

## 2. HTTP API

HTTP 用于创建实验、把 invite capability 换成短时 Colyseus seat reservation，以及健康检查。连接 room 后的玩法都走 Colyseus command。

所有 JSON response：

```ts
type ApiSuccess<T> = {
  ok: true;
  protocolVersion: 1;
  data: T;
};

type ApiFailure = {
  ok: false;
  protocolVersion: 1;
  error: ProtocolError;
};
```

### 2.1 `POST /api/v1/experiments`

创建新的 Study room，并为创建者预留第一个 seat。

```ts
type CreateExperimentRequest = {
  protocolVersion: 1;
  engineContractVersion: 1;
  contentHash: string;
  studyId: "study.jp-paddy.living-paddy";
};

type CreateExperimentResponse = {
  experimentId: string;
  seatId: SeatId;
  inviteCode: string;
  inviteUrl: string;
  seatReservation: SeatReservationV1;
  reservationExpiresAt: string;
};
```

server 通过 Colyseus `matchMaker.create()` 创建并返回 reservation；客户端调用 `client.consumeSeatReservation(reservation)`。官方 matchmaker/current SDK 都支持该流程。[Match-maker API](https://docs.colyseus.io/matchmaker)、[Client SDK](https://docs.colyseus.io/sdk)

### 2.2 `POST /api/v1/invitations/{inviteCode}/reservations`

为当前 `WAITING` experiment 的尚未占用、尚未绑定角色的第二个 seat 预留 session。任何 seat 一旦成功选择角色，就只允许其 reconnect token 恢复；不得再用 invite 创建替补 session 接管该 seat。

```ts
type JoinExperimentRequest = {
  protocolVersion: 1;
  engineContractVersion: 1;
  contentHash: string;
};

type JoinExperimentResponse = {
  experimentId: string;
  seatId: SeatId;
  seatReservation: SeatReservationV1;
  reservationExpiresAt: string;
};
```

invite code 经 rate limit 后映射内部 room ID，server 用 `reserveSeatFor`。API 不返回 room listing，invite code 也不写入 room metadata 的公开字段。

两个成功响应中的 `seatId` 都由 server 签发。web 只用它从同步 participant map 选择本地 `mySession`；不得从 `sessionId`、participant 顺序或“创建者/加入者”身份猜 seat。服务端授权仍以 reservation 时写入的可信 `client.userData` 为准，不能信任客户端回传的 `seatId`。

### 2.3 Health

- `GET /healthz`：进程可响应；不查数据库。
- `GET /readyz`：内容 bundle 已验证且 room service 接受新 reservation。

HTTP status：400 payload、401/403 capability、404 not found、409 state/version conflict、429 rate limit、500 internal。body 始终用 `ApiFailure`，不返回 stack。

## 3. Seat 与 session

```ts
type ObserverRole = "ENVIRONMENTAL" | "BIOLOGICAL";
type SeatId = "SEAT_A" | "SEAT_B";

type PlayerSessionProjection = {
  seatId: SeatId;
  role: ObserverRole | "UNASSIGNED";
  connection: "CONNECTED" | "RECONNECTING" | "LEFT";
  lobbyReady: boolean;
  advanceReady: boolean;
  watchComplete: boolean;
  continueReady: boolean;
  capacityRemaining: number; // integer 0..2; resets to 2 at each Observation Day
};
```

`sessionId` 是 transport identifier，不是领域身份，不在公开 participant map 做持久 key。server 在 `client.userData` 绑定可信 `seatId/role`；client payload 中的 seat/role 仅是请求，不能作为权限。

同一 live room 最多两个 active seat。每个 seat 只能成功选择一次角色；这是 reveal private projection 的时刻，之后直到 room dispose 都不可改。断线保留 seat 120 秒，不立即删除 PlayerSession。

任一已绑定角色的 seat 最终 `onLeave`（包括仍在 `WAITING`）都不允许第三人接管已看过私有信息的 seat：room 停止发新 reservation，Study 会话终止。只有从未选择角色的第二个 seat 最终离开时，才可释放该未绑定位置并重新发 reservation。Vertical Slice 不提供角色替补或 durable resume。

## 4. Synchronized state

### 4.1 顶层投影

```ts
class TerrariumRoomState extends Schema {
  protocolVersion: number;        // uint32, always 1
  contentHash: string;
  engineContractVersion: number;  // uint32, always 1
  revision: number;               // monotonic safe integer
  phase: RoomPhase;
  peerPresence: PeerPresence;
  day: number;
  study: StudyProjection;
  participants: MapSchema<PlayerSessionProjectionSchema>;
  publicWorld: PublicWorldProjectionSchema;
  pendingInterventions: MapSchema<InterventionProjectionSchema>;
  notebook: NotebookProjectionSchema;
  playback: PlaybackProjectionSchema;
  outcome: OutcomeProjectionSchema;
  environmentalPrivate: EnvironmentalPrivateProjectionSchema; // @view(1)
  biologicalPrivate: BiologicalPrivateProjectionSchema;       // @view(2)
}
```

实际 decorator：公开字段为 `@type(...)`；两个 private 字段在同一 root 上分别 `@view(1) @type(...)`、`@view(2) @type(...)`。`onJoin` 先创建空 view，仅含未标注的 public fields。首次 `session.role.select` 原子占用角色后才执行：

```ts
client.view.add(roomState, role === "ENVIRONMENTAL" ? 1 : 2);
```

这是契约示意；实现时以编码测试证明只有对应字段出现。Colyseus 默认全量可见，只有显式 `StateView` 才过滤；每个 view 有额外编码开销，因此只过滤两个小投影而非 full simulation。[StateView](https://docs.colyseus.io/state/view)

### 4.2 公开世界

`study` 同步当前 Study 的已审核 player content，避免 web 打包原始 science/game-content：

```ts
type StudyProjection = {
  studyId: "study.jp-paddy.living-paddy";
  title: string;
  researchQuestion: string;
  observationPeriodDays: number;
  entityCatalog: ReadonlyMap<string, {
    contentId: string;
    entityKind: "species" | "functional_group";
    commonName: string;
    scientificName?: string;
    shortDescription: string;
    sourceIds: readonly string[];
  }>;
  sources: ReadonlyMap<string, {
    sourceId: string;
    title: string;
    year: number;
    locatorUrl?: string;
  }>;
  interventionCatalog: ReadonlyMap<string, {
    typeId: InterventionTypeId;
    role: ObserverRole;
    target: "CELL" | "ENTITY_GROUP" | "WORLD";
    capacityCost: number;
    playerText: string;
    eligibleTargetIds: readonly string[];
  }>;
};
```

它只由 `CompiledContentBundle.player` 构建。功能群代理的 `scientificName` 必须结构性缺失；任何 model coefficient、blocked claim 或 researcher-only source 均无对应 wire 字段。

```ts
type PublicWorldProjection = {
  worldRevision: number;
  cells: ReadonlyMap<CellId, {
    coordinate: { column: number; row: number }; // zero-based 7x7 grid, each axis 0..6
    terrain: "SHALLOW_WATER" | "MUD" | "RICE" | "BANK" | "DITCH" | "VEGETATION";
    wetnessBand: "DRY" | "DAMP" | "WET" | "FLOODED";
    lightBand: "SHADED" | "MIXED" | "BRIGHT";
    visibleEntityGroups: readonly { groupId: string; contentId: string }[];
    publicCues: readonly string[];
  }>;
  weather: "CLEAR" | "CLOUDY" | "RAIN";
  timeBand: "MORNING" | "DAY" | "EVENING";
};
```

公开投影是同一个生态状态的共同可见现象，不含精确 population、隐藏 suitability、interaction coefficients 或未来 RNG。

### 4.3 私有投影

```ts
type EnvironmentalPrivateProjection = {
  reportRevision: number;
  readings: readonly {
    observationId: string;
    day: number;
    cellId?: string;
    kind: "WATER" | "SOIL_MOISTURE" | "TEMPERATURE" | "LIGHT" | "FERTILITY" | "DETRITUS" | "WEATHER_TREND";
    band: string;
    trend: "RISING" | "FALLING" | "STABLE" | "UNCERTAIN";
    text: string;
  }[];
};

type BiologicalPrivateProjection = {
  reportRevision: number;
  observations: readonly {
    observationId: string;
    day: number;
    cellId?: string;
    contentId?: string;
    kind: "POPULATION_TREND" | "FEEDING" | "BREEDING" | "MOVEMENT" | "PREDATION_TRACE" | "STRESS" | "MORTALITY" | "HABITAT_PREFERENCE";
    trend: "RISING" | "FALLING" | "STABLE" | "UNCERTAIN";
    text: string;
  }[];
};
```

`contentId` 指 player bundle 中可见实体；HOLD 功能群只以 `organism.jp-paddy.chironomid-proxy` 和功能群 label 出现，没有 scientific name 或 LOW 种级 claim。协议中禁止出现候选 accepted-name enum。

### 4.4 Notebook

```ts
type HypothesisProjection = {
  hypothesisId: string;
  authorSeatId: SeatId;
  text: string;
  tags: readonly string[];
  createdDay: number;
  status: "INSUFFICIENT" | "CONTRADICTED" | "WEAKLY_SUPPORTED" | "SUPPORTED" | "STRONGLY_SUPPORTED";
};

type NotebookProjection = {
  hypotheses: ReadonlyMap<string, HypothesisProjection>;
  sharedObservations: ReadonlyMap<string, {
    observationId: string;
    sharedBySeatId: SeatId;
    day: number;
    kind: string;
    trend: "RISING" | "FALLING" | "STABLE" | "UNCERTAIN";
    text: string;
  }>;
  discoveredRelationshipIds: readonly string[];
};
```

hypothesis 是双方共享协作记录；原始专业 report 默认私有。显式分享 observation 只复制经过 player policy 的摘要 ID/文本，不改变其科学置信等级。

### 4.5 Playback

```ts
type PlaybackProjection = {
  playbackId: string;
  day: number;
  status: "NONE" | "READY" | "PLAYING" | "COMPLETE";
  events: readonly PlaybackEvent[];
};

type PlaybackEvent = {
  eventId: string;
  ordinal: number;
  cue:
    | "WATER_CHANGED"
    | "ENTITY_MOVED"
    | "FEEDING"
    | "PREDATION"
    | "STRESS"
    | "BREEDING"
    | "MORTALITY"
    | "VEGETATION_CHANGED"
    | "WEATHER_CHANGED";
  actorContentId?: string;
  targetContentId?: string;
  fromCellId?: string;
  toCellId?: string;
  magnitudeBand?: "SUBTLE" | "VISIBLE" | "MAJOR";
};
```

timeline 保留到离开 `REFLECTING`，使 reconnect 的客户端可从头重播。它是领域事件的公开表现投影，不含私有 observation 或内部数值。

## 5. Client commands

统一 envelope：

```ts
type CommandEnvelope<T> = {
  protocolVersion: 1;
  commandId: string;          // UUID v4 generated once and retained across retry
  expectedRevision: number;
  payload: T;
};
```

server 按 seat 保存最近 command IDs 及结果，重放同 ID 返回同 ack，不二次执行。不同 payload 复用同 ID 返回 `COMMAND_ID_REUSED`。revision 只在接受的状态变更后递增；presence 心跳和动画帧不改变 revision。

| Message | Phase | Payload | 成功效果 |
| --- | --- | --- | --- |
| `session.role.select` | `WAITING` | `{ role }` | 原子占用未被占的角色、绑定 view；每 seat 仅一次 |
| `session.ready.set` | `WAITING` | `{ ready: boolean }` | 两角色且双方 ready 后进入 `OBSERVING` |
| `notebook.hypothesis.create` | `OBSERVING`, `REFLECTING` | `{ text, tags }` | 添加共享 hypothesis；文本有限长、纯文本 |
| `notebook.observation.share` | `OBSERVING`, `REFLECTING` | `{ observationId }` | 共享调用者可见 observation 的安全摘要 |
| `intervention.propose` | `OBSERVING` | `{ interventionId, typeId, targetId, parameters }` | server 查内容、角色与 capacity 后 upsert |
| `intervention.cancel` | `OBSERVING` | `{ interventionId }` | 仅作者且未 resolution 可取消 |
| `day.advance.setReady` | `OBSERVING` | `{ ready: boolean }` | 两人 ready 时锁定干预并开始 resolution |
| `watch.complete` | `WATCHING` | `{ playbackId }` | 记录该 seat 完成；双方完成或超时转 `REFLECTING` |
| `reflection.continue.setReady` | `REFLECTING` | `{ ready: boolean }` | 双方 ready 进入下一 day 或 `COMPLETED` |

`parameters` 不是任意 object，而是 `game-protocol` 对 Vertical Slice intervention types 的 discriminated union；新增干预必须同时扩 schema、server mapping 和契约测试。

### 5.1 Server messages

Colyseus state 承载可恢复事实；瞬时 direct messages 只用于 request correlation：

| Message | Payload |
| --- | --- |
| `command.accepted` | `{ commandId, revision }` |
| `command.rejected` | `{ commandId?: string, revision, error }`；envelope 本身无有效 UUID 时省略 commandId |
| `session.notice` | `{ code: "PEER_DROPPED" | "PEER_RECONNECTED" | "ROOM_PAUSED", text }` |

direct message 丢失时 client 通过 state revision 和幂等重试收敛；不得把唯一的 gameplay 事实只放 direct message。

Colyseus 当前支持 typed room messages，也提供接收 Zod schema 的 `validate()` helper。[Room typing and validation](https://docs.colyseus.io/room#message-handling) 但官方 helper 在失败时忽略消息；本协议要求可关联的 `INVALID_PAYLOAD`，所以 server 的共享 handler wrapper 必须调用同一 Zod schema 的 `safeParse()` 并发送 rejection，不能静默丢弃。

## 6. Room lifecycle

```ts
type RoomPhase =
  | "WAITING"
  | "OBSERVING"
  | "RESOLVING"
  | "WATCHING"
  | "REFLECTING"
  | "COMPLETED";

type PeerPresence = "ACTIVE" | "PAUSED_PEER_ABSENT";
```

| 当前 | 事件/guard | 下一状态 | 原子副作用 |
| --- | --- | --- | --- |
| `WAITING` | 两个已锁定的不同 role 且双方 ready/connected | `OBSERVING` | 创建 initial live state；不改变角色绑定 |
| `OBSERVING` | 双方 advance ready、connected、干预合法 | `RESOLVING` | 锁命令集合，拒绝新干预 |
| `RESOLVING` | `resolveDay` success | `WATCHING` | 原子更新 full state、public/private projection 与 playback |
| `RESOLVING` | invariant/internal failure | 保持提交前 live state | room pause，返回 generic internal error，禁止部分提交 |
| `WATCHING` | 双方 complete 或 server timeout | `REFLECTING` | 公开报告摘要，允许 evidence review |
| `REFLECTING` | 双方 continue 且 study 非 terminal | `OBSERVING` | day + 1，清 ready/playback |
| `REFLECTING` | 双方 continue 且 terminal | `COMPLETED` | 固定 final outcome projection |

断线不改 phase，只把 `peerPresence` 设为 paused。`WAITING/OBSERVING/WATCHING/REFLECTING` 的推进 guard 要求双方 connected；`RESOLVING` 不可取消，完成后暂停。

Colyseus lifecycle 对应：

- `onCreate`：创建 live experiment，固定 bundle，设置 `maxClients = 2`；
- `onAuth`：验证 reservation 绑定和 protocol；
- `onJoin`：分配 seat，建立不含 role tag 的空 StateView；首次 role select 后绑定一次 private view；
- `onDrop`：标记 paused，`allowReconnection(client, 120)`，不删除 seat；
- `onReconnect`：确认相同 session/seat/view，轮换 token，恢复 active；
- `onLeave`：仅最终离开；未绑定角色的空缺 seat 可以释放，已绑定角色的 seat 则立即终止会话且不开放原 seat；
- `onDispose`：释放 live state 与 invite lookup，不写持久化副本。

当前官方 room lifecycle 已提供上述 hooks，reconnect client 保留 `sessionId`、auth、userData 和 view。[Rooms](https://docs.colyseus.io/room)、[Reconnection](https://docs.colyseus.io/room/reconnection)

## 7. Reconnect 协议

1. 首次 join 后客户端把 `room.reconnectionToken` 写 `sessionStorage`，key 包含 experiment ID；不得写 URL、日志或长期 localStorage。
2. socket 非自愿掉线触发 SDK 自动 exponential backoff；UI 立即显示 reconnect overlay，所有确认动作禁用。
3. SDK 会缓冲有限消息，因此每个 command 必须幂等。web 将 `maxEnqueuedMessages` 设为小的显式值，并在 paused 时不生成新 gameplay command。
4. 页面刷新可读取 token 调 `client.reconnect(token)`；返回新 room instance 时重新绑定全部 listener/store。
5. 120 秒超时、consented leave、room 已完成或部署 shutdown 时进入最终 leave；UI 明确实验已结束并返回首页，不循环旧 token。
6. server 永不持久化 `reconnectionToken`；它只属于当前 Colyseus connection。

官方 0.17 SDK 支持自动 reconnect、manual `client.reconnect(token)`、有限消息 buffering，并在每次连接生成新 token。[Reconnection](https://docs.colyseus.io/room/reconnection)

## 8. 错误模型

```ts
type ProtocolError = {
  code: ProtocolErrorCode;
  message: string;                // safe, localized by client when possible
  retryable: boolean;
  details?: Readonly<Record<string, string | number | boolean>>;
};

type ProtocolErrorCode =
  | "PROTOCOL_MISMATCH"
  | "INVALID_PAYLOAD"
  | "CAPABILITY_INVALID"
  | "RESERVATION_EXPIRED"
  | "ROOM_NOT_FOUND"
  | "ROOM_FULL"
  | "ROLE_TAKEN"
  | "ROLE_LOCKED"
  | "NOT_AUTHORIZED"
  | "WRONG_PHASE"
  | "PEER_ABSENT"
  | "STALE_REVISION"
  | "COMMAND_ID_REUSED"
  | "CAPACITY_EXCEEDED"
  | "INTERVENTION_INVALID"
  | "CONTENT_NOT_VISIBLE"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";
```

规则：

- `details` 只给字段名、phase、当前 revision、limit 等 allowlisted 标量；不含 stack、SQL、token、隐藏 content 或另一角色报告。
- `STALE_REVISION` 可重试，但 client 必须先读取新 snapshot，再由玩家重新确认有语义影响的 command。
- `INTERNAL_ERROR` 不可由 client 自动无限重试；server 记录 correlation ID，但不回传内部异常。
- schema validation 失败返回 `INVALID_PAYLOAD`，不能被 Colyseus 默默忽略；共享 handler wrapper 必须对同一 Zod schema 调 `safeParse()` 并生成安全 rejection 回执。

## 9. Versioning

连接前就检查版本：

1. HTTP request 的 `protocolVersion`、`engineContractVersion` 或 `contentHash` 任一不匹配，409 `PROTOCOL_MISMATCH`，不发 reservation。
2. reservation/auth 再绑定这三个值，避免创建到消费之间部署切换。
3. room state 首字段包含三个值；client 发现任一不匹配立即 consented leave 并刷新应用。
4. server 与 web 从同一部署 artifact/lockfile 发布；不支持 rolling mixed protocol。部署先 drain old server，再切同版本 web/server。
5. breaking change 直接改当前实现和版本；删除旧 message/schema/handler/tests，不保留 alias。

`@colyseus/schema` 编码依赖字段定义顺序，server 与 client 必须具有同一 schema；共享 concrete classes 和 exact protocol check 是硬约束。[State limitations](https://docs.colyseus.io/state#limitations-and-best-practices)

## 10. 隐私与安全验收

- 将真实 Colyseus encoded bytes 分别交给两个 client decoder，断言另一 role 的字段、文本和 IDs 均不存在；只检查 React UI 隐藏不算通过。
- 未分配 role 的 client 只能看到 `WAITING` 的 public state；不得看到 private field、ready 或发送玩法 command。reservation 消费后仍需 onAuth。
- 模糊测试所有 command payload，验证 prototype pollution key、超长文本、非法 number 和未知字段被拒绝。
- invite code 有速率限制和失效策略；invite/reconnect token 均不得记录日志。
- public `PlaybackEvent`、audio cue、error details、server log 和 reconnect snapshot 都纳入泄漏测试。
- HOLD 摇蚊代理的 player projection 不出现 scientific name、species-level claim、LOW claim 或内部 taxon ID。

## 11. 最小协议测试矩阵

| 场景 | 断言 |
| --- | --- |
| create → consume reservation → second join | 两 seat、不同 role、无公共 lobby |
| unassigned seat | 只有 WAITING public state，没有任一 private projection |
| 双方并发选同 role | 仅一个成功，另一方 `ROLE_TAKEN` |
| 已选 role 再切换 | `ROLE_LOCKED`，原 private view 不变 |
| 同 command 重发 | 一次状态变更、同 ack revision |
| stale command | `STALE_REVISION`，状态不变 |
| 非对应 role 干预 | `NOT_AUTHORIZED`，capacity 不扣 |
| 一方 drop | phase 保持、peer paused、不能 advance |
| token reconnect within 120s | 同 seat/private view，state 收敛 |
| reconnect after timeout | token 失败，无旧 session 复活 |
| reconnect during resolution | resolution 原子完成，停在 WATCHING |
| cross-role decoding | 私有字段结构性缺失 |
| playback reconnect | 可从同一 playback ID/ordinal 重播 |
| HOLD proxy | 只有功能群内容 ID 和允许文案 |

## 12. 渲染适配契约

`apps/web` 只能从 `@terrarium/game-protocol/client` 导入协议。这个 client-safe 入口提供只读 `TerrariumRoomStateProjection`，但不加载 concrete Colyseus Schema 或 decorators；根入口仅供 server 和 schema tests。这样 legacy decorator 配置仍只局部存在于 `game-protocol` 与 `apps/server`。

web 把 wire schema 转为以下只读 snapshot，React/Phaser 都不能持有 mutable Schema 实例：

```ts
type ClientProjection = Readonly<{
  revision: number;
  phase: RoomPhase;
  peerPresence: PeerPresence;
  day: number;
  study: Readonly<StudyProjection>;
  participants: ReadonlyMap<string, Readonly<PlayerSessionProjection>>;
  publicWorld: ImmutablePublicWorld;
  pendingInterventions: ReadonlyMap<string, Readonly<InterventionProjection>>;
  mySession: Readonly<PlayerSessionProjection>;
  myPrivateReport?: Readonly<EnvironmentalPrivateProjection | BiologicalPrivateProjection>;
  notebook: Readonly<NotebookProjection>;
  playback: Readonly<PlaybackProjection>;
  outcome: Readonly<OutcomeProjection>;
}>;

interface GameSessionClient {
  subscribe(listener: () => void): () => void;
  getSnapshot(): ClientProjection;
  send<T>(type: ClientMessageType, command: CommandEnvelope<T>): Promise<CommandResult>;
}
```

`outcome.status` 在非终局恒为 `NONE`，且 `phase === "COMPLETED"` 当且仅当 `outcome.status === "FINAL"`；终局解释通过 `reasonIds`、`abstractionIds` 和 `sourceIds` 追溯。playback 的 actor/target 优先引用稳定 `groupId`，content ID 只描述类型，不能承担实例身份。

Phaser 只消费 `publicWorld` 与 `playback`；专业 report 由 React 展示。若某个私有 cue 必须在生态箱上表现，web projection mapper 显式产生本角色 `LocalVisualCue`，不得让 Phaser 读取完整 private schema。
