import type { ReactElement, ReactNode } from 'react';

import type { PeerPresence, PlayerSessionProjection } from '@terrarium/game-protocol/client';
import { Button, Panel } from '@terrarium/ui-system';

export interface ConnectionBadgeProps {
  readonly connection: PlayerSessionProjection['connection'];
  readonly label: string;
}

export function ConnectionBadge({ connection, label }: ConnectionBadgeProps): ReactElement {
  return (
    <span className="tr-study-connection" data-connection={connection}>
      <span aria-hidden="true" className="tr-study-connection__marker" />
      {label}
    </span>
  );
}

export interface StatusMessageProps {
  readonly children: ReactNode;
  readonly tone?: 'info' | 'warning' | 'error';
  readonly assertive?: boolean;
  readonly action?: ReactNode;
}

export function StatusMessage({
  action,
  assertive = false,
  children,
  tone = 'info',
}: StatusMessageProps): ReactElement {
  return (
    <div
      aria-live={assertive ? 'assertive' : 'polite'}
      className="tr-study-message"
      data-tone={tone}
      role={assertive ? 'alert' : 'status'}
    >
      <span>{children}</span>
      {action}
    </div>
  );
}

export interface PeerAbsentPanelProps {
  readonly peerPresence: PeerPresence;
  readonly onLeave: () => void;
}

export function PeerAbsentPanel({
  onLeave,
  peerPresence,
}: PeerAbsentPanelProps): ReactElement | null {
  if (peerPresence !== 'PAUSED_PEER_ABSENT') {
    return null;
  }

  return (
    <Panel className="tr-study-peer-absent" heading="实验已暂停">
      <p>
        搭档暂时不在线。当前观察日、已提交计划和你的专业报告都已保留；等待搭档在 120
        秒宽限期内重新连接。
      </p>
      <p>暂停期间仍可阅读 Notebook，但不能修改共同状态或推进观察日。</p>
      <Button onClick={onLeave} variant="danger">
        结束并返回首页
      </Button>
    </Panel>
  );
}
