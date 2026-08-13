import type { HTMLAttributes, ReactElement, ReactNode } from 'react';

import { classNames } from './class-names';

export const trendDetails = {
  rising: { label: 'Rising', marker: '↑' },
  falling: { label: 'Falling', marker: '↓' },
  stable: { label: 'Stable', marker: '→' },
  uncertain: { label: 'Uncertain', marker: '○' },
} as const;

export type Trend = keyof typeof trendDetails;

export interface TrendBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  trend: Trend;
  /** Replaces the default visible label while keeping the trend marker. */
  label?: ReactNode;
}

export function TrendBadge({
  children,
  className,
  label,
  trend,
  ...badgeProps
}: TrendBadgeProps): ReactElement {
  const details = trendDetails[trend];
  const visibleLabel = children ?? label ?? details.label;

  return (
    <span
      {...badgeProps}
      className={classNames('tr-trend-badge', `tr-trend-badge--${trend}`, className)}
      data-trend={trend}
    >
      <span aria-hidden="true" className="tr-trend-badge__marker">
        {details.marker}
      </span>
      <span>{visibleLabel}</span>
    </span>
  );
}
