import { Children, isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import {
  Button,
  Dialog,
  FocusRing,
  Tooltip,
  TrendBadge,
  colorTokens,
  cssVariableNames,
  elevationTokens,
  motionTokens,
  radiusTokens,
  spaceTokens,
  trendDetails,
  typeTokens,
  zIndexTokens,
} from './index';

function elementProps(element: ReactElement): Readonly<Record<string, unknown>> {
  return element.props as Readonly<Record<string, unknown>>;
}

describe('theme token contract', () => {
  it('keeps the approved colour, type, spacing, shape, elevation, motion, and layer values', () => {
    expect(colorTokens).toMatchObject({
      canvas: '#D9D5C8',
      paper: '#F7F3E8',
      ink: '#1E2923',
      focus: '#1C5FA8',
      scrim: 'rgba(18, 28, 23, 0.55)',
    });
    expect(typeTokens).toMatchObject({
      display: { fontSize: '32px', lineHeight: '42px' },
      body: { fontSize: '16px', lineHeight: '25px' },
      label: { fontSize: '14px', lineHeight: '20px' },
    });
    expect(spaceTokens).toEqual({
      1: '4px',
      2: '8px',
      3: '12px',
      4: '16px',
      5: '24px',
      6: '32px',
      7: '48px',
    });
    expect(radiusTokens).toEqual({ control: '6px', card: '10px', panel: '14px' });
    expect(elevationTokens).toEqual({
      panel: '0 4px 16px rgba(30, 41, 35, 0.12)',
      dialog: '0 12px 36px rgba(30, 41, 35, 0.22)',
    });
    expect(motionTokens).toMatchObject({ instant: '90ms', fast: '160ms', base: '240ms' });
    expect(zIndexTokens).toEqual({
      base: 0,
      raised: 10,
      sticky: 100,
      overlay: 1000,
      dialog: 1100,
      tooltip: 1200,
    });
  });

  it('exposes CSS variable names for reusable themes', () => {
    expect(cssVariableNames.color.focus).toBe('--tr-color-focus');
    expect(cssVariableNames.font.display).toBe('--tr-font-display');
    expect(cssVariableNames.type.body.fontWeight).toBe('--tr-type-body-weight');
    expect(cssVariableNames.space[4]).toBe('--tr-space-4');
    expect(cssVariableNames.control.minHeight).toBe('--tr-control-min-height');
    expect(cssVariableNames.radius.panel).toBe('--tr-radius-panel');
    expect(cssVariableNames.stroke.focus).toBe('--tr-stroke-focus');
    expect(cssVariableNames.elevation.dialog).toBe('--tr-elevation-dialog');
    expect(cssVariableNames.motion.base).toBe('--tr-motion-base');
    expect(cssVariableNames.zIndex.dialog).toBe('--tr-z-dialog');
  });
});

describe('primitive element contracts', () => {
  it('uses a native disabled button while busy', () => {
    const button = Button({ busy: true, busyLabel: 'Saving', children: 'Save' });
    const props = elementProps(button);

    expect(button.type).toBe('button');
    expect(props.type).toBe('button');
    expect(props.disabled).toBe(true);
    expect(props['aria-disabled']).toBe(true);
    expect(props['aria-busy']).toBe(true);
    expect(props['data-busy']).toBe(true);
  });

  it('renders a visible text-and-marker trend rather than a colour-only state', () => {
    const badge = TrendBadge({ trend: 'falling' });
    const badgeChildren = elementProps(badge).children;
    const children = Children.toArray(badgeChildren as ReactNode).filter(isValidElement);
    const marker = children[0];
    const label = children[1];

    expect(elementProps(badge)['data-trend']).toBe('falling');
    expect(trendDetails.falling).toEqual({ label: 'Falling', marker: '↓' });
    expect(marker).toBeDefined();
    expect(label).toBeDefined();
    expect(elementProps(marker as ReactElement).children).toBe('↓');
    expect(elementProps(label as ReactElement).children).toBe('Falling');
  });

  it('keeps custom focus treatment opt-in and type-checks focusable tooltip triggers', () => {
    const focusRing = FocusRing({ children: 'Custom control' });
    const tooltip = (
      <Tooltip content="Extra context">
        <Button>Open details</Button>
      </Tooltip>
    );

    expect(elementProps(focusRing).className).toBe('tr-focus-ring');
    expect(elementProps(focusRing).tabIndex).toBeUndefined();
    expect(tooltip.type).toBe(Tooltip);
  });

  it('keeps the dialog controlled at its public boundary', () => {
    const dialog = (
      <Dialog onOpenChange={() => undefined} open title="Review">
        Content
      </Dialog>
    );

    expect(dialog.type).toBe(Dialog);
    expect(dialog.props.open).toBe(true);
  });
});
