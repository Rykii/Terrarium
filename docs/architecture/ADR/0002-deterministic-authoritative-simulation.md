# ADR-0002：确定性 core 与权威服务器

- 状态：Accepted
- 日期：2026-08-13

## Context

双人观察必须针对同一生态状态；断线重连、重播和测试也要求结果可复现。客户端帧率、消息顺序、JavaScript 随机数或遍历顺序若影响生态，会让两人看到不同因果。

## Decision

生态只在 server 调用的纯 TypeScript `simulation-core` 中推进：

- core API 以 immutable input 返回新 state、domain events 和 Study evaluation；不做 I/O。
- server 接受玩家 intent，按 role/phase/revision/capacity 校验后，在双方确认时一次性 `resolveDay`。
- 固定 `@noble/hashes`、`pure-rand` 的精确版本和算法。每次 draw 以 `baseSeed + day/stage/rule/subject/purpose/ordinal` 的规范 key 经 SHA-256 派生 32-bit 子 seed，再用 `xoroshiro128plus` 无偏 distribution；live room 只存 128-bit `baseSeed`。
- canonical ID 排序、阶段快照/delta、整数或定点量消除遍历与浮点累计差异。
- client 只渲染 server projection；本地 preview/animation 永不回写 simulation。
- live `SimulationState` 是真相，domain events 是解释、观察和 playback 的派生事实，不采用事件溯源。

## Consequences

同一 engine contract/content/seed/inputs 可做 golden hash，网络重试不会重新掷随机数。新增无关 draw 不扰动已有 keyed draw。服务端承受每日 resolution，但 7×7、少量实体且逐日推进，单进程足够。

规则、算法或 RNG 顺序改变会改变结果，因此必须提升 `engineContractVersion`，并与 web/server/content 精确匹配；不提供兼容 replay。

## Rejected alternatives

- **客户端运行 core 并校验 hash**：增加作弊/漂移面，不能保护私有信息。
- **连续 server tick**：与 Observe/Advance/Watch 产品循环不符，重连和调试更难。
- **全局顺序 RNG cursor**：无偏分布可能消耗可变数量的底层 draw，cursor 序列化会依赖库内部实现；插入一个 draw 还会扰动所有后续结果。
- **完整 event sourcing**：为 MVP 增加重建、版本化和存储复杂度，domain events 并非完整命令日志。

## Verification

core fixture 必须冻结 RNG 序列、逐阶段 invariant、day state hash 和 event order；server 集成测试验证重复 command 只 resolution 一次。
