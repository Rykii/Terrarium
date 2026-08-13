# ADR-0004：Checkpoint 与不兼容恢复

- 状态：Accepted
- 日期：2026-08-13

## Context

Vertical Slice 需要短时 reconnect，Full MVP 需要 save/resume。Colyseus reconnection token 绑定当前 live room，不适合进程重启后的持久恢复。与此同时项目禁止兼容层和 migration。

## Decision

明确分离：

1. Colyseus reconnect token 只恢复 120 秒内的当前 connection/seat；仅存 client `sessionStorage`，不进数据库。
2. stable checkpoint 恢复整个 experiment；创建者持有独立高熵 resume code，server 只存 hash。
3. resume 从 checkpoint 创建新 room 和新 PlayerSessions；旧 identity 不复活，角色席位重新领取，历史私有内容继续按角色投影。
4. checkpoint 只写 `WAITING/OBSERVING/WATCHING/REFLECTING/COMPLETED`，不写 `RESOLVING` 中间态。
5. `saveSchemaVersion`、`protocolVersion`、`engineBuildId`、`contentHash` 必须全部精确匹配，否则 `SAVE_INCOMPATIBLE`。不实现 upgrader、fallback、dual-read 或 migration。

## Consequences

持久恢复简单、可审计，不会用新规则静默重解释旧实验。Private Experimental Build 更新可能使旧 save 无法使用；UI 必须明确告知并允许删除。

resume code 是恢复整个实验的 capability，不是账号或身份。拥有它的人可以恢复实验，因此必须高熵、只显示给创建者、hash at rest 且不记录日志。

## Rejected alternatives

- **长期保存 Colyseus token**：token 生命周期和 room 进程绑定，不是 durable save contract。
- **按字段迁移 save**：保留旧模型语义并显著扩大测试矩阵，违反当前工程原则。
- **只存 command log 并全量 replay**：仍要跨 engine/content 版本解释旧命令，且恢复耗时与失败面更大。

## Verification

集成测试覆盖 exact resume、四类 version/hash mismatch、transaction failure、同一 resume 并发和 checkpoint deterministic state hash。
