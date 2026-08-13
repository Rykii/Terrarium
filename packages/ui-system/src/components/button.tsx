import type { ButtonHTMLAttributes, ReactElement, ReactNode } from 'react';

import { classNames } from './class-names';

export type ButtonVariant = 'primary' | 'secondary' | 'text' | 'danger';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Visual emphasis only; the native button semantics remain unchanged. */
  variant?: ButtonVariant;
  /** Prevents activation while retaining an explicit busy state for assistive technology. */
  busy?: boolean;
  /** Additional accessible status text announced with the button's visible label. */
  busyLabel?: string;
  children: ReactNode;
}

export function Button({
  busy = false,
  busyLabel = 'Working',
  children,
  className,
  disabled = false,
  type = 'button',
  variant = 'primary',
  ...buttonProps
}: ButtonProps): ReactElement {
  const isDisabled = disabled || busy;

  return (
    <button
      {...buttonProps}
      aria-busy={busy || undefined}
      aria-disabled={isDisabled || undefined}
      className={classNames('tr-button', `tr-button--${variant}`, className)}
      data-busy={busy || undefined}
      disabled={isDisabled}
      type={type}
    >
      {busy ? <span aria-hidden="true" className="tr-button__spinner" /> : null}
      <span className="tr-button__label">{children}</span>
      {busy ? <span className="tr-visually-hidden">{busyLabel}</span> : null}
    </button>
  );
}
