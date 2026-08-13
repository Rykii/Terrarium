import { useId } from 'react';
import type { HTMLAttributes, ReactElement, ReactNode } from 'react';

import { classNames } from './class-names';

export type PanelElement = 'article' | 'aside' | 'div' | 'section';
export type PanelHeadingLevel = 2 | 3 | 4;

export interface PanelProps extends HTMLAttributes<HTMLElement> {
  as?: PanelElement;
  children: ReactNode;
  heading?: ReactNode;
  headingLevel?: PanelHeadingLevel;
  actions?: ReactNode;
  padded?: boolean;
}

export function Panel({
  actions,
  as: Container = 'section',
  children,
  className,
  heading,
  headingLevel = 2,
  padded = true,
  ...panelProps
}: PanelProps): ReactElement {
  const headingId = useId();
  const hasHeading = heading !== undefined && heading !== null;
  const Heading = `h${headingLevel}` as 'h2' | 'h3' | 'h4';

  return (
    <Container
      {...panelProps}
      aria-labelledby={hasHeading ? headingId : panelProps['aria-labelledby']}
      className={classNames('tr-panel', padded && 'tr-panel--padded', className)}
    >
      {hasHeading || actions ? (
        <header className="tr-panel__header">
          {hasHeading ? <Heading id={headingId}>{heading}</Heading> : null}
          {actions ? <div className="tr-panel__actions">{actions}</div> : null}
        </header>
      ) : null}
      <div className="tr-panel__body">{children}</div>
    </Container>
  );
}
