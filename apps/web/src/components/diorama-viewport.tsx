import type { ReactElement, ReactNode } from 'react';

import type { ClientProjection } from '@terrarium/game-protocol/client';
import { Panel } from '@terrarium/ui-system';

import { SemanticHexGrid } from './semantic-hex-grid';

const weatherLabels = {
  CLEAR: '晴薄云',
  CLOUDY: '阴天',
  RAIN: '轻雨',
} as const;

const timeLabels = {
  MORNING: '上午',
  DAY: '日间',
  EVENING: '傍晚',
} as const;

export interface DioramaViewportProps {
  readonly projection: ClientProjection;
  readonly canvasSlot?: ReactNode | undefined;
  readonly selectedCellId?: string | undefined;
  readonly privateObservationCellIds?: ReadonlySet<string> | undefined;
  readonly eligibleCellIds?: ReadonlySet<string> | undefined;
  readonly invalidTargetMode?: boolean | undefined;
  readonly onSelectCell: (cellId: string) => void;
}

export function DioramaViewport({
  canvasSlot,
  eligibleCellIds,
  invalidTargetMode,
  onSelectCell,
  privateObservationCellIds,
  projection,
  selectedCellId,
}: DioramaViewportProps): ReactElement {
  return (
    <Panel className="tr-diorama" heading="Living Diorama" padded={false}>
      <div className="tr-diorama__status">
        <span>{weatherLabels[projection.publicWorld.weather]}</span>
        <span>{timeLabels[projection.publicWorld.timeBand]}</span>
        <span>共同可见世界</span>
      </div>
      <div className="tr-diorama__canvas" data-canvas-contract="phaser-single-canvas-host">
        {canvasSlot ?? (
          <div className="tr-diorama__pending" role="img" aria-label="生态箱视觉画布待连接">
            生态箱视觉层将在此处同步呈现
          </div>
        )}
      </div>
      <details className="tr-diorama__semantic" open>
        <summary>键盘与屏幕阅读器生态箱网格</summary>
        <p className="tr-study-muted">
          使用方向键在 7 × 7 区域间移动；Enter 或 Space
          选择。每个区域只朗读公开状态与是否存在仅你可见观察。
        </p>
        <SemanticHexGrid
          eligibleCellIds={eligibleCellIds}
          entities={projection.study.entityCatalog}
          invalidTargetMode={invalidTargetMode}
          onSelectCell={onSelectCell}
          privateObservationCellIds={privateObservationCellIds}
          selectedCellId={selectedCellId}
          world={projection.publicWorld}
        />
      </details>
    </Panel>
  );
}
