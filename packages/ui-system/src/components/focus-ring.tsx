import type { HTMLAttributes, ReactElement, ReactNode } from 'react';

import { classNames } from './class-names';

export const focusRingClassName = 'tr-focus-ring' as const;

export interface FocusRingProps extends HTMLAttributes<HTMLDivElement> {
  as?: 'div' | 'span';
  children: ReactNode;
}

/**
 * Wrap a custom focusable control when its own outline would otherwise be clipped.
 * Native controls should use their built-in focus-visible treatment directly.
 */
export function FocusRing({
  as: Container = 'span',
  children,
  className,
  ...focusRingProps
}: FocusRingProps): ReactElement {
  return (
    <Container {...focusRingProps} className={classNames(focusRingClassName, className)}>
      {children}
    </Container>
  );
}
