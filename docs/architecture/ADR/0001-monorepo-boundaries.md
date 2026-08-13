# ADR-0001：Monorepo 依赖边界

- 状态：Accepted
- 日期：2026-08-13

## Context

Terrarium 同时包含生态规则、科学证据、游戏内容、多人协议、React UI、Phaser renderer 和音频。若以 app 为中心互相导入，很快会出现 server 规则、client 规则和 wire types 三份事实，并可能把隐藏内容打进 web bundle。

## Decision

采用 pnpm monorepo 和无环依赖图：

```text
simulation-core     science-data     game-protocol     ui-system     audio-system
       ^                  ^                ^                ^              ^
       +-------- game-content              |                |              |
       ^                                   |                |              |
       +------------- apps/server ---------+                |              |
                                           +------ apps/web-+--------------+
```

- `simulation-core` 不依赖任何内部包或 browser/server framework。
- `science-data` 不依赖 game-content；事实层不能知道游戏模型。
- `game-content` 依赖 science-data 与 core 的输入 contract，负责唯一映射。
- `game-protocol` 不依赖 core/content/apps；server 显式做 domain-to-wire mapping。
- web 不导入 core、science-data 或 game-content，避免客户端规则和隐藏资料。
- 每个 package 只暴露 public exports，禁止跨包 deep import；workspace cycle 在 CI 失败。

## Consequences

好处：规则单一权威、信息边界可测试、包可独立验证，server/web 不会因共享源码而形成反向依赖。

代价：domain type 与 wire DTO 有少量显式 mapping；ObserverRole 等简单 enum 可能在领域与协议分别定义。接受这点，因为 wire 不是 domain model，共享它们会造成更危险的耦合。

## Rejected alternatives

- **共享 `types` 大包**：会变成无所有者的依赖中心并泄漏内部模型。
- **web 直接导入 game-content**：会把平衡参数和未公开科学记录打包给客户端。
- **server room handler 内实现规则**：使 core 无法纯测、save/replay 与 transport 绑定。

## Enforcement

脚手架必须配置 dependency-boundary lint/graph check；`package.json` 内部依赖只用 `workspace:*`。任何新增边都要更新 [ARCHITECTURE.md](../ARCHITECTURE.md) 并证明无环。
