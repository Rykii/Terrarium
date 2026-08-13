import { cloneElement, useCallback, useEffect, useId, useRef, useState } from 'react';
import type {
  FocusEventHandler,
  KeyboardEventHandler,
  PointerEventHandler,
  ReactElement,
  ReactNode,
} from 'react';

export type TooltipPlacement = 'bottom' | 'end' | 'start' | 'top';

type TooltipTriggerProps = {
  'aria-describedby'?: string | undefined;
  onBlur?: FocusEventHandler<HTMLElement>;
  onFocus?: FocusEventHandler<HTMLElement>;
  onKeyDown?: KeyboardEventHandler<HTMLElement>;
  onPointerEnter?: PointerEventHandler<HTMLElement>;
  onPointerLeave?: PointerEventHandler<HTMLElement>;
};

export interface TooltipProps {
  /** The trigger must be a focusable element; tooltip content itself is non-interactive. */
  children: ReactElement<TooltipTriggerProps>;
  content: ReactNode;
  placement?: TooltipPlacement;
  delay?: number;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function Tooltip({
  children,
  content,
  defaultOpen = false,
  delay = 160,
  onOpenChange,
  open,
  placement = 'top',
}: TooltipProps): ReactElement {
  const tooltipId = useId();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isControlled = open !== undefined;
  const isOpen = open ?? uncontrolledOpen;

  const clearTimer = useCallback((): void => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const setVisibility = useCallback(
    (nextOpen: boolean): void => {
      if (!isControlled) {
        setUncontrolledOpen(nextOpen);
      }
      onOpenChange?.(nextOpen);
    },
    [isControlled, onOpenChange],
  );

  const show = useCallback((): void => {
    clearTimer();
    timerRef.current = setTimeout(
      () => {
        timerRef.current = null;
        setVisibility(true);
      },
      Math.max(0, delay),
    );
  }, [clearTimer, delay, setVisibility]);

  const hide = useCallback((): void => {
    clearTimer();
    setVisibility(false);
  }, [clearTimer, setVisibility]);

  useEffect(() => clearTimer, [clearTimer]);

  const triggerProps = children.props;
  const describedBy = isOpen
    ? [triggerProps['aria-describedby'], tooltipId].filter(Boolean).join(' ')
    : triggerProps['aria-describedby'];

  const trigger = cloneElement<TooltipTriggerProps>(children, {
    'aria-describedby': describedBy || undefined,
    onBlur: (event) => {
      triggerProps.onBlur?.(event);
      hide();
    },
    onFocus: (event) => {
      triggerProps.onFocus?.(event);
      show();
    },
    onKeyDown: (event) => {
      triggerProps.onKeyDown?.(event);
      if (!event.defaultPrevented && event.key === 'Escape') {
        hide();
      }
    },
    onPointerEnter: (event) => {
      triggerProps.onPointerEnter?.(event);
      show();
    },
    onPointerLeave: (event) => {
      triggerProps.onPointerLeave?.(event);
      hide();
    },
  });

  return (
    <span className={`tr-tooltip tr-tooltip--${placement}`}>
      {trigger}
      {isOpen ? (
        <span className="tr-tooltip__content" id={tooltipId} role="tooltip">
          {content}
        </span>
      ) : null}
    </span>
  );
}
