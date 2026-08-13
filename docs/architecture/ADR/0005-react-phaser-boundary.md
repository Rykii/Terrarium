# ADR-0005：React–Phaser 单向适配边界

- 状态：Accepted
- 日期：2026-08-13

## Context

Terrarium 需要复杂的 Notebook/Study UI，也需要高频 2D 世界、camera、particle 和生物动画。让 React 和 Phaser 同时拥有世界对象会产生重复状态、重复生命周期和大量无意义 React render。

## Decision

- React 拥有 DOM shell；Phaser 拥有一个 canvas 及所有 world GameObjects。
- `GameSessionClient` 是唯一网络 owner，把 Colyseus mutable schema 转成缓存的 immutable `ClientProjection`。
- React 通过 `useSyncExternalStore` 订阅；Phaser Scene 通过 imperative subscribe 订阅同一 projection。
- `PlaybackDirector` 将 server `PlaybackEvent` 翻译为可取消的本地动画；projection 是目标状态，动画不是领域状态。
- React effect 只负责在容器 mount 时创建一个 Phaser.Game、cleanup 时 destroy；不得随 props 重建 game。
- Phaser 发出的 inspect/select/intervention-preview 是 local UI intent；确认动作统一经 `GameSessionClient.send()`。

React 官方要求外部系统连接在 Effect 中正确清理，并要求 external-store snapshot 在未变化时保持引用相等。[React Effects](https://react.dev/learn/synchronizing-with-effects)、[useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore)

## Consequences

生态箱可以按帧更新而不驱动 React component tree；Notebook 仍获得可预测的 immutable state。代价是需要显式 projection mapper 和 scene object registry。

## Rejected alternatives

- **每个 organism 一个 React component**：DOM/reconciliation 不适合 Phaser 的 world/camera/particle 生命周期。
- **Phaser 直接持有 Colyseus Room**：renderer 获得网络权限且难以测试、重连和替换。
- **两个独立 client stores**：React 与 Phaser 可能看到不同 revision。
- **全局 event bus 作为真相**：事件丢失后无法从快照恢复，owner 不明确。

## Verification

测试一次 mount/cleanup、StrictMode double cycle、同 revision snapshot 引用稳定、scene 不发送未确认 command、reconnect 替换 room 后 listener 不泄漏。
