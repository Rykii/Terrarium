# ADR-0003：私有投影与精确版本协议

- 状态：Accepted
- 日期：2026-08-13

## Context

Environmental/Biological Observer 面对同一世界却拥有不同精度的信息。只在 React 隐藏字段不是权限控制；把 full simulation 放进同步 state 再过滤既容易泄漏，也超出 Colyseus `StateView` 适合的小型 private fields 范围。

Colyseus schema 的字段顺序参与编码，server/client schema 不一致会破坏同步。项目又明确不保留旧版本兼容。

## Decision

- full `SimulationState` 仅存在 server 内存/checkpoint；网络只同步 player projection。
- Room schema 含一个共享 public projection 和两个小 private projection。
- 两个 private root fields 分别以 `@view(1)`、`@view(2)` 标注；每个 client join 时分配空的独立 `StateView`，首次成功选择角色后按可信 server role 加对应 tag。角色选择一次后锁定，禁止看过一方数据再切换。
- `packages/game-protocol` 同时提供 concrete Colyseus Schema、Zod command/HTTP schemas、消息名和错误码；server/web 不互相导入源码。
- `protocolVersion` 精确匹配，部署不运行 mixed protocol；breaking change 删除旧字段/handler 并提升版本。
- 所有 gameplay command 带 `commandId + expectedRevision`，用于重连 buffer、重试和并发冲突。

Colyseus 官方说明默认 state 全部可见、`StateView` 适合 per-client private fields，但大型数据过滤尚未优化。[StateView](https://docs.colyseus.io/state/view)

## Consequences

隐私边界在编码层成立，client bundle 也没有隐藏科学/平衡数据。代价是 server 必须维护 domain-to-protocol mapping，并对两个 decoder 做泄漏测试。

schema 或协议变化直接使旧 client/save 不兼容；这符合 Private Experimental Build 的更新策略。

## Rejected alternatives

- **同一完整 state，UI 按 role 隐藏**：浏览器可直接读取另一角色数据。
- **每角色独立 room**：两份世界状态难以原子推进并增加协调层。
- **所有观察用 direct message**：断线后难恢复，唯一事实可能丢失。
- **导入 `apps/server` 类型到 web**：表面 type-safe，但破坏 app 边界且可能打包 server-only 模块。

## Verification

以真实 schema encoder 分别编码两种 view，再由 client decoder 检查字段和敏感字符串结构性缺失；error、playback、audio cue、日志也纳入测试。
