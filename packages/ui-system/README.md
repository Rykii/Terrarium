# @terrarium/ui-system

无领域知识的 React UI primitives 与主题 token。它不包含页面、网络、Phaser、内容 ID 或任何产品文案。

从公共入口导入即可；入口会载入主题 CSS variables 和 primitive 样式。

```tsx
import { Button, Panel, TrendBadge } from '@terrarium/ui-system';

export function Summary() {
  return (
    <Panel heading="Summary">
      <TrendBadge trend="stable" />
      <Button>Continue</Button>
    </Panel>
  );
}
```

`colorTokens`、`typeTokens`、`spaceTokens`、`radiusTokens`、`elevationTokens`、`motionTokens` 与
`zIndexTokens` 是 TypeScript token 来源；对应 `--tr-*` CSS variables 由 `src/styles/theme.css`
提供。默认变量挂在 `:root`，也可以给局部容器加 `tr-theme` 以应用字体、前景和画布基础色。

## Primitives

- `Button` 是原生 `<button>`，默认 `type="button"`。`busy` 会设置 `aria-busy` 并以原生
  `disabled` 阻止重复提交。
- `Dialog` 是受控组件：传入 `open` 与 `onOpenChange`。它在打开时管理初始焦点、Tab 焦点循环、
  Escape 和关闭后的焦点恢复。必须提供 `title`，或在无标题时提供 `ariaLabel`。
- `Panel` 使用 `section`、`aside`、`article` 或 `div`，有标题时自动关联语义 heading。
- `Tooltip` 同时响应 hover 和 keyboard focus。它的 trigger 必须是可聚焦元素，内容保持简短且不放
  交互控件；禁用按钮需要由可聚焦的说明性元素包裹后再作为 trigger。
- `TrendBadge` 总是同时显示文字和方向标记，不能只靠颜色传达趋势。
- `FocusRing` 用于无法直接使用原生 `:focus-visible` 的自定义控件；调用方负责让该控件可聚焦并具备
  正确的 keyboard 行为和 accessible name。

样式遵循 `prefers-reduced-motion`：过渡时长会缩短，busy 指示器停止旋转。组件布局使用逻辑属性、
内容驱动宽度和最大可用宽度，以适应中英文文案及较窄的容器。
