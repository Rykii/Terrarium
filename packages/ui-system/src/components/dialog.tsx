import { useEffect, useId, useRef } from 'react';
import type { ReactElement, ReactNode, RefObject } from 'react';

import { classNames } from './class-names';

const focusableSelector = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(focusableSelector)).filter(
    (element) =>
      !element.hasAttribute('hidden') &&
      element.getAttribute('aria-hidden') !== 'true' &&
      element.tabIndex >= 0,
  );
}

export interface DialogProps {
  /** A controlled visibility state. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  title?: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  /** Required when no visible title is supplied. */
  ariaLabel?: string;
  closeLabel?: string;
  dismissible?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  className?: string;
}

export function Dialog({
  ariaLabel,
  children,
  className,
  closeLabel = 'Close dialog',
  description,
  dismissible = true,
  footer,
  initialFocusRef,
  onOpenChange,
  open,
  title,
}: DialogProps): ReactElement | null {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  const titleId = useId();
  const descriptionId = useId();
  const hasTitle = title !== undefined && title !== null;
  const hasDescription = description !== undefined && description !== null;

  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  }, [onOpenChange]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const dialog = dialogRef.current;
    if (dialog === null) {
      return undefined;
    }

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusInitialElement = (): void => {
      const preferredElement = initialFocusRef?.current;
      const focusTarget =
        preferredElement !== null &&
        preferredElement !== undefined &&
        dialog.contains(preferredElement)
          ? preferredElement
          : (getFocusableElements(dialog)[0] ?? dialog);

      focusTarget.focus({ preventScroll: true });
    };
    const focusTimer = window.setTimeout(focusInitialElement, 0);

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) {
        return;
      }

      if (event.key === 'Escape' && dismissible) {
        event.preventDefault();
        onOpenChangeRef.current(false);
        return;
      }

      if (event.key !== 'Tab') {
        return;
      }

      const focusableElements = getFocusableElements(dialog);
      const firstFocusable = focusableElements[0];
      const lastFocusable = focusableElements.at(-1);

      if (firstFocusable === undefined || lastFocusable === undefined) {
        event.preventDefault();
        dialog.focus({ preventScroll: true });
        return;
      }

      if (event.shiftKey && document.activeElement === firstFocusable) {
        event.preventDefault();
        lastFocusable.focus({ preventScroll: true });
      } else if (!event.shiftKey && document.activeElement === lastFocusable) {
        event.preventDefault();
        firstFocusable.focus({ preventScroll: true });
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);

      if (previouslyFocused?.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [dismissible, initialFocusRef, open]);

  if (!open) {
    return null;
  }

  const requestClose = (): void => {
    if (dismissible) {
      onOpenChange(false);
    }
  };

  return (
    <div className="tr-dialog-root">
      <div aria-hidden="true" className="tr-dialog__backdrop" onMouseDown={requestClose} />
      <div
        aria-describedby={hasDescription ? descriptionId : undefined}
        aria-label={hasTitle ? undefined : (ariaLabel ?? 'Dialog')}
        aria-labelledby={hasTitle ? titleId : undefined}
        aria-modal="true"
        className={classNames('tr-dialog', className)}
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        {hasTitle || dismissible ? (
          <header className="tr-dialog__header">
            {hasTitle ? (
              <h2 className="tr-dialog__title" id={titleId}>
                {title}
              </h2>
            ) : (
              <span />
            )}
            {dismissible ? (
              <button
                aria-label={closeLabel}
                className="tr-dialog__close"
                onClick={requestClose}
                type="button"
              >
                ×
              </button>
            ) : null}
          </header>
        ) : null}
        {hasDescription ? (
          <p className="tr-dialog__description" id={descriptionId}>
            {description}
          </p>
        ) : null}
        <div className="tr-dialog__body">{children}</div>
        {footer ? <footer className="tr-dialog__footer">{footer}</footer> : null}
      </div>
    </div>
  );
}
