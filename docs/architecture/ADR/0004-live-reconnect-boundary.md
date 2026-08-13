# ADR-0004：Live reconnect 边界

- 状态：Accepted
- 日期：2026-08-13

## Context

Vertical Slice 明确需要短时 reconnect，但《Terrarium MVP v2 — 完整开发方案》只把 save/resume 列入 Full MVP。把 checkpoint、数据库和 durable resume 提前塞进 Vertical Slice 会扩大协议、权限与版本矩阵，并与产品“不做长期存档”的边界冲突。

## Decision

1. Colyseus reconnect token 只恢复 120 秒内的当前 live room、同一 seat、锁定 role 与 private view。
2. token 仅存客户端 `sessionStorage`，不进 URL、日志、数据库或长期存储；成功重连后轮换。
3. 超过 120 秒即 final leave；已绑定角色的 seat（包括仍在 `WAITING`）会终止会话且不允许替补接管。只有从未选择角色的空缺 seat 可以释放后重新预留。
4. Vertical Slice 不实现 checkpoint、resume code、进程重启恢复、save schema 或 migration。
5. `protocolVersion`、`engineContractVersion` 与 `contentHash` 在连接/部署时精确匹配；breaking change 直接提升版本并删除旧 contract，不提供兼容路径。
6. Full MVP 的 durable save/resume 只有在 Vertical Slice Gate 通过后才可另立 ADR 与工作包。

## Consequences

当前产品只有一种恢复语义，角色绑定与私有投影不会在新 room 中被重新认领。进程退出或超时会结束当前实验；UI 必须明确告知，而不是暗示可以恢复。

## Rejected alternatives

- **提前实现 PostgreSQL checkpoint/resume**：属于 Full MVP 能力，并引入当前体验不需要的 capability、角色重新领取和版本存储契约。
- **长期保存 Colyseus token**：token 生命周期和 live room 进程绑定，不是 durable save contract。
- **断线后开放替补 seat**：新参与者可能继承已看过私有信息的身份，破坏角色隔离。

## Verification

集成测试覆盖同 token 在 120 秒内恢复同 seat/role/view、token 轮换、超时拒绝、final leave 后无替补、跨角色私有字段结构性缺失，以及部署版本精确拒绝。
