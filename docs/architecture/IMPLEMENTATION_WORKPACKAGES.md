# Terrarium 实施工作包

状态：Phase 0 execution map | 最后更新：2026-08-13

本文把后续实施拆成路径互斥、可按依赖推进的 work packages。每个包必须在自己的分支/worktree 完成、审阅、最小验证并提交；集成包只组合已经验收的公开接口。

## 1. 执行规则

### 模型标记

- **`terra-max`**：边界和验收已确定，适合机械脚手架、类型搬运、配置、样式组件、fixture 或部署装配。
- **`sol-xhigh`**：需要领域/协议/安全/体验判断，错误会改变长期架构或产品因果。

标记是建议执行档位，不改变人工 Science Gate 和试玩 gate 的责任。

### 路径所有权

- 一个 work package 只修改其 `Owned paths`；文档、根配置或他包需求通过 follow-up 集成包处理。
- WP-01 创建全部 package manifests/root config；后续 WP 不修改根文件和其他包 manifest。
- `apps/web/src/main.tsx`、`apps/server/src/app.config.ts` 等 composition roots 仅由明确的 integration WP 修改。
- 若公开 contract 需要变更，暂停消费者工作，先完成小型 contract follow-up；不得在消费者目录复制临时类型或 fallback。
- 不加入 deprecated alias、旧 message handler、旧 save reader 或 migration。

### 每包完成定义

1. scoped diff 无越界；
2. formatter、该包 typecheck、直接相关 tests 通过；
3. public exports 和错误行为写入包 README/JSDoc（若包要求）；
4. 不以 broad suite 或 coverage 数字代替目标验证；
5. 产生一个可 cherry-pick commit 和简短交接。

## 2. 依赖图

```mermaid
flowchart TD
  WP01["WP-01 Workspace baseline"]
  WP02["WP-02 Deterministic core kernel"]
  WP03["WP-03 Science data and Gate"]
  WP04["WP-04 Content compiler"]
  WP05["WP-05 Game protocol"]
  WP06["WP-06 UI system"]
  WP07["WP-07 Audio system"]
  WP08["WP-08 Experiment API"]
  WP09["WP-09 Authoritative room + projections"]
  WP10["WP-10 Web session adapter"]
  WP11["WP-11 Phaser visual prototype"]
  WP12["WP-12 React study shell"]
  WP13["WP-13 Vertical Slice content"]
  WP14["WP-14 Web composition + audio"]
  WP15["WP-15 End-to-end integration"]
  WP16["WP-16 Deployment baseline"]

  WP01 --> WP02
  WP01 --> WP03
  WP01 --> WP05
  WP01 --> WP06
  WP01 --> WP07
  WP02 --> WP04
  WP03 --> WP04
  WP02 --> WP09
  WP04 --> WP08
  WP05 --> WP08
  WP08 --> WP09
  WP05 --> WP10
  WP06 --> WP12
  WP10 --> WP11
  WP10 --> WP12
  WP03 --> WP13
  WP04 --> WP13
  WP11 --> WP14
  WP12 --> WP14
  WP07 --> WP14
  WP09 --> WP15
  WP13 --> WP15
  WP14 --> WP15
  WP15 --> WP16
```

## 3. Work packages

### WP-01 — Workspace baseline

- 建议：**`terra-max`**
- Depends on：无
- Owned paths：根 `package.json`、`pnpm-workspace.yaml`、lockfile、共享 tsconfig/lint/format/test config；所有 `apps/*/package.json` 与 `packages/*/package.json` 的初始空壳
- 禁止：业务代码、内容、room、UI
- 交付：pnpm workspace、Node 24 engine、ESM、TypeScript strict、`workspace:*`、无环检查、filtered scripts
- 关键决策：Colyseus schema 两个 package 的 TS decorator override 必须局部化
- 验证：clean install、workspace graph、空包 typecheck；不运行产品 build

### WP-02 — Deterministic simulation kernel

- 建议：**`sol-xhigh`**
- Depends on：WP-01
- Owned paths：`packages/simulation-core/**`
- 交付：domain IDs/state、`createSimulation`、16-stage resolver shell、fixed-point utilities、keyed `DeterministicRng`、domain event IDs/hash
- 初始规则：只实现能让最小 fixture 从 day N 推进至 N+1 的 environment/population 骨架，不实现五物种完整平衡
- 验证：RNG/key fixture、duplicate RandomKey rejection、canonical ordering、同输入重复 hash、插入无关 draw 不扰动既有 draw、非法数值/invariant failure；不测 React/network

### WP-03 — Science data schemas and Science Gate

- 建议：**`sol-xhigh`**
- Depends on：WP-01
- Owned paths：`packages/science-data/schema/**`、`packages/science-data/validate.mjs`、该包后续 tests/exports
- 交付：source/taxonomy/claim/gate Zod schemas、cross-reference validator、player visibility policy、diagnostics
- 强制 case：`organism.jp-paddy.chironomid-proxy` 对应 gate 为 `HOLD + PUBLIC_FUNCTIONAL_GROUP`，只允许 Study 01 功能群代理；player 输出禁止 scientific name、LOW 种级 claim
- 验证：APPROVED/HOLD/REJECTED 表驱动负向测试、missing source/taxonomy、stable diagnostic ordering
- 人工 gate：schema 通过不等于 Science Gate 通过；科学 reviewer 签署仍是阻塞条件

### WP-04 — Game content compiler

- 建议：**`sol-xhigh`**
- Depends on：WP-02、WP-03
- Owned paths：`packages/game-content/src/compiler/**`、`packages/game-content/src/schemas/**`、该包 tests/exports
- 不拥有：正式 Vertical Slice data files（WP-13）
- 交付：playable entity/interaction/study/observation/abstraction schemas，reference/gate/unit validator，runtime/player/audit bundle compiler，canonical hash
- 强制：受限 AST 而非脚本表达式；author 不可手写 scientificName；HOLD 数据结构性裁剪
- 验证：同输入同 bytes/hash、所有 content diagnostics、HOLD proxy golden player projection

### WP-05 — Game protocol v1

- 建议：**`sol-xhigh`**
- Depends on：WP-01
- Owned paths：`packages/game-protocol/**`
- 交付：HTTP Zod schemas、command envelopes/discriminated payloads、message constants、error codes、Colyseus room/public/private Schema classes、view tags、immutable client DTO
- 禁止：导入 simulation/content/server/web；实现 room handler
- 验证：parse/unknown-field tests、Schema encode/decode、两 role StateView leakage tests、每个结构 `<64` fields、illegal number tests

### WP-06 — UI system primitives

- 建议：**`terra-max`**
- Depends on：WP-01 与已批准 UX/art tokens
- Owned paths：`packages/ui-system/**`
- 交付：color/type/space/motion tokens，Button/Dialog/Panel/Tooltip/TrendBadge/FocusRing primitives，reduced-motion 与 keyboard behavior
- 禁止：Terrarium domain names、Colyseus、Phaser、具体 Study 页面
- 验证：typecheck、少量 interaction/a11y tests、visual review；不追求组件 coverage

### WP-07 — Audio system kernel

- 建议：**`terra-max`**
- Depends on：WP-01 与 AUDIO_DIRECTION 的 cue taxonomy
- Owned paths：`packages/audio-system/**`
- 交付：Web Audio unlock、master/ambience/biology/UI buses、semantic `AudioCue` API、loop ownership、fade/cancel、visibility suspend/resume
- 禁止：room/protocol imports、领域推断、实际 Study cue mapping
- 验证：fake AudioContext 生命周期、一次 unlock、loop cleanup、mute/reduced sensory settings

### WP-08 — Experiment API

- 建议：**`sol-xhigh`**
- Depends on：WP-04、WP-05
- Owned paths：`apps/server/src/http/**`、`apps/server/src/live-registry/**`、对应 tests
- composition root：不修改 `app.config.ts`，导出 register/factory 给 WP-15
- 交付：create/invite reservation endpoints、进程内 invite-to-room lookup、capability generation、三维 `protocolVersion/engineContractVersion/contentHash` 精确校验、health/readiness handlers
- 禁止：账号、公开 room list、数据库、checkpoint/resume、room gameplay handlers
- 验证：HTTP contract、rate limit、token redaction、过期/并发 reservation、三维 version/hash mismatch

### WP-09 — Authoritative room and projections

- 建议：**`sol-xhigh`**
- Depends on：WP-02、WP-05、WP-08
- Owned paths：`apps/server/src/rooms/**`、`apps/server/src/application/**`、`apps/server/src/projections/**`、对应 tests
- composition root：导出 room definition，不修改 `app.config.ts`
- 交付：phase machine、role/seat policy、command dedupe/revision/capacity、atomic resolveDay、public/private projectors、reconnect 120s、final-leave termination
- 强制：full state server-only；HOLD proxy 不可通过 error/playback/private report 泄漏种级信息
- 验证：lifecycle table、concurrent role/advance、duplicate/stale command、real encoded view leakage、drop/reconnect/timeout、resolve failure rollback

### WP-10 — Web session adapter

- 建议：**`sol-xhigh`**
- Depends on：WP-05
- Owned paths：`apps/web/src/session/**`、`apps/web/src/projection/**`、对应 tests
- 交付：HTTP reservation client、single Colyseus room owner、sessionStorage reconnection token、immutable `ClientProjection` cache、subscribe/getSnapshot/send、listener replacement on manual reconnect
- 禁止：React pages、Phaser Scene、simulation/content imports、second store
- 验证：same revision referential stability、command ID retry、room replacement cleanup、StrictMode-safe connect/disconnect primitives

### WP-11 — Phaser visual prototype

- 建议：**`sol-xhigh`**
- Depends on：WP-10 和 approved ART_DIRECTION/assets
- Owned paths：`apps/web/src/game/**`、game-specific assets under the assigned asset subtree
- 交付：one Phaser.Game lifecycle factory、7×7 hex scene、camera、水/泥/稻、五类 visual placeholders at credible scale、weather/light、object registry、PlaybackDirector
- 禁止：React components、network access、生态规则、未确认 command
- 验证：scene mount/destroy、snapshot reconciliation、playback cancel/restart、manual visual gate；不做 broad performance suite

### WP-12 — React Study shell and Notebook

- 建议：**`terra-max`**，如果 UX_SPEC 尚未批准则改为 **`sol-xhigh`**
- Depends on：WP-06、WP-10
- Owned paths：`apps/web/src/ui/**`、`apps/web/src/pages/**`、对应 tests
- 不拥有：`main.tsx` 和 Phaser bridge composition（WP-14）
- 交付：Landing/Create/Join、waiting/role/ready、Study shell、intervention confirmation、Notebook hypothesis、Watch/Reflect/report、peer absent/error states
- 强制：定性信息优先；私有 report 只来自 `myPrivateReport`；HOLD proxy 不展示 scientific name
- 验证：关键 keyboard flow、phase-driven controls、error recovery、少量 component integration tests

### WP-13 — Vertical Slice science/content dataset

- 建议：**`sol-xhigh`**
- Depends on：WP-03、WP-04 和 Science Gate reviewer 输出
- Owned paths：`packages/science-data/{taxonomy,geography,habitat,diet,interactions,evidence}/**`、`packages/science-data/src/{vertical-slice.ts,index.ts}`、`packages/game-content/src/{manifest.json,types.ts,organisms/**,evidence/**,vertical-slice/**,index.ts}`
- 交付：Study 01、五个 gameplay slots、四环境变量、最小 interactions/observations/outcomes、完整 evidence/model/abstraction chain；从公开包入口导出已验证的确定性 compiled bundle、content hash 与初始 world
- 强制：摇蚊只用功能群代理 content ID、HOLD/allowlist/visibility policy；不得先批量造未审核 species definitions
- 验证：content compile、gate report、bundle hash、人工 scientific review；平衡只跑短 deterministic scenario，不做大规模 Monte Carlo

### WP-14 — Web composition and audio cue mapping

- 建议：**`sol-xhigh`**
- Depends on：WP-07、WP-11、WP-12
- Owned paths：`apps/web/src/main.tsx`、`apps/web/src/app/**`、`apps/web/src/bridge/**`、`apps/web/src/audio/**`
- 交付：React canvas mount adapter、single store injection、route composition、public/private cue allowlist、asset loading/error boundary
- 禁止：改 WP-10/11/12 内部 contract；遇到 contract gap 先 follow-up 原包
- 验证：React StrictMode mount/unmount、一个 canvas、无 listener/audio loop 泄漏、private info 不经 audio/visual side channel

### WP-15 — End-to-end Vertical Slice integration

- 建议：**`sol-xhigh`**
- Depends on：WP-09、WP-13、WP-14
- Owned paths：`apps/server/src/app.config.ts`、`apps/server/src/index.ts`、`tests/integration/**`
- 交付：完整 create → invite → role → observe → hypothesize → intervene → advance → watch → reflect → outcome；server/web 同版本启动
- 验证：两个浏览器 smoke、一次 120 秒内网络 drop/reconnect、一次超时终止、cross-role leakage、deterministic state hash；只补真实 regression test
- Product gate：两名真人试玩验证“需要交流”“愿意再推进一天”“出现原来如此”；失败则回到规则/观察设计，不扩 roster

### WP-16 — MVP deployment baseline

- 建议：**`terra-max`**
- Depends on：WP-15
- Owned paths：部署/容器/CI 配置的专属目录和运维文档
- 交付：Node 24 LTS server artifact、static web artifact、TLS/WSS reverse proxy config、health/readiness、graceful room drain、secret redaction
- 禁止：数据库、Redis/多区域/auto-scaling、WebTransport、公共 auth、durable save/resume
- 验证：production build、container startup、websocket upgrade、SIGTERM drain；不做无需求的负载矩阵

## 4. 可并行批次

在最多四个并发执行者下：

| Batch | 可并行工作 | 合并 gate |
| --- | --- | --- |
| A | WP-01 | workspace clean install/typecheck |
| B | WP-02、WP-03、WP-05、WP-06 | public contracts 稳定；无 dependency cycle |
| C | WP-04、WP-07、WP-10 | content compiler、audio API、session API 各自通过 |
| D | WP-08、WP-11、WP-12、WP-13 | path 无重叠；Science Gate 报告先于 WP-13 完成 |
| E | WP-09、WP-14 | server room 与 web composition 独立验收 |
| F | WP-15 | 单一 integration owner 解决组合问题 |
| G | WP-16 | production smoke 后完成 |

Batch 不是日历承诺。依赖未满足不得用 stub contract 绕过；可以先在原 contract 包补齐后再继续。

## 5. 暂不创建的工作包

以下能力没有当前需求，不应以“预留”名义实施：

- account/OAuth/real-name system；
- public lobby/matchmaking/ranking/payment/community；
- Redis Presence、多进程 driver、多区域 routing；
- P2P、LAN、host-as-server、WebTransport；
- durable checkpoint/save/resume、PostgreSQL persistence；
- save upgrader、protocol fallback、content alias；
- 全 roster、三个 Studies、通用 mod/script engine；
- 大规模 UI unit tests、coverage gate、跨平台 E2E matrix。

只有 Vertical Slice Gate 成立并有明确容量/产品证据时，才从新的 ADR 和 work package 增加这些能力。
