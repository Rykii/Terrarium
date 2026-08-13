import type { ReactElement } from 'react';

import type {
  BiologicalPrivateProjection,
  ClientProjection,
  EnvironmentalPrivateProjection,
  Trend,
} from '@terrarium/game-protocol/client';
import { Button, Panel, TrendBadge } from '@terrarium/ui-system';

import { roleCopy } from '../pages/study/view-model';
import type { StudyActionState, StudyActions } from './study-actions';

const trendLabels = {
  RISING: '正在上升',
  FALLING: '正在下降',
  STABLE: '大致稳定',
  UNCERTAIN: '趋势尚不清楚',
} as const satisfies Readonly<Record<Trend, string>>;

const trendKinds = {
  RISING: 'rising',
  FALLING: 'falling',
  STABLE: 'stable',
  UNCERTAIN: 'uncertain',
} as const;

const observationKindLabels = {
  WATER: '水面',
  SOIL_MOISTURE: '土壤湿润',
  TEMPERATURE: '温度',
  LIGHT: '光照',
  FERTILITY: '土壤肥力',
  DETRITUS: '腐殖物',
  WEATHER_TREND: '天气趋势',
  POPULATION_TREND: '群体趋势',
  FEEDING: '取食痕迹',
  BREEDING: '繁殖迹象',
  MOVEMENT: '移动活动',
  PREDATION_TRACE: '捕食痕迹',
  STRESS: '应激迹象',
  MORTALITY: '活动减少',
  HABITAT_PREFERENCE: '微生境偏好',
} as const;

export function privateObservationCellIds(projection: ClientProjection): ReadonlySet<string> {
  const report = projection.myPrivateReport;
  if (report === undefined) {
    return new Set();
  }
  const observations = 'readings' in report ? report.readings : report.observations;
  return new Set(
    observations
      .map(({ cellId }) => cellId)
      .filter((cellId): cellId is string => cellId !== undefined),
  );
}

interface ReportItem {
  readonly observationId: string;
  readonly day: number;
  readonly cellId?: string;
  readonly trend: Trend;
  readonly text: string;
  readonly detail?: string;
}

function reportItems(
  report: EnvironmentalPrivateProjection | BiologicalPrivateProjection | undefined,
): readonly ReportItem[] {
  if (report === undefined) {
    return [];
  }
  if ('readings' in report) {
    return report.readings.map((reading) => ({
      observationId: reading.observationId,
      day: reading.day,
      ...(reading.cellId === undefined ? {} : { cellId: reading.cellId }),
      trend: reading.trend,
      text: reading.text,
      detail: `${observationKindLabels[reading.kind]} · ${reading.band} · 模型读数`,
    }));
  }
  return report.observations.map((observation) => ({
    observationId: observation.observationId,
    day: observation.day,
    ...(observation.cellId === undefined ? {} : { cellId: observation.cellId }),
    trend: observation.trend,
    text: observation.text,
    detail: `${observationKindLabels[observation.kind]} · 模型观察`,
  }));
}

function cellLabel(projection: ClientProjection, cellId: string): string {
  const coordinate = projection.publicWorld.cells.get(cellId)?.coordinate;
  return coordinate === undefined
    ? '局部区域'
    : `第 ${coordinate.row + 1} 行，第 ${coordinate.column + 1} 列`;
}

export interface RoleLensProps {
  readonly projection: ClientProjection;
  readonly selectedCellId?: string | undefined;
  readonly actions: StudyActions;
  readonly actionState: StudyActionState;
  readonly collapsed: boolean;
  readonly onToggleCollapsed: () => void;
}

export function RoleLens({
  actionState,
  actions,
  collapsed,
  onToggleCollapsed,
  projection,
  selectedCellId,
}: RoleLensProps): ReactElement {
  const role = projection.mySession.role;
  const items = reportItems(projection.myPrivateReport).filter(
    ({ cellId }) =>
      selectedCellId === undefined || cellId === undefined || cellId === selectedCellId,
  );

  return (
    <Panel
      actions={
        <Button onClick={onToggleCollapsed} variant="text">
          {collapsed ? '展开专业 Lens' : '收起'}
        </Button>
      }
      as="aside"
      className="tr-role-lens"
      data-collapsed={collapsed || undefined}
      heading="角色 Lens"
    >
      {collapsed ? (
        <p className="tr-study-muted">专业信息已收起。按 L 可重新展开。</p>
      ) : role === 'UNASSIGNED' ? (
        <p>选择并锁定观察角色后，这里会显示仅你可见的专业报告。</p>
      ) : (
        <>
          <div className="tr-role-lens__identity" data-role={role}>
            <strong>{roleCopy[role].label}</strong>
            <span>仅你可见</span>
          </div>
          {items.length === 0 ? (
            <p>本日没有足够清晰的专业观察。</p>
          ) : (
            <ol className="tr-observation-list">
              {items.map((item) => (
                <li className="tr-observation-card" key={item.observationId}>
                  <div className="tr-observation-card__meta">
                    <span>仅你可见 · Day {item.day}</span>
                    {item.cellId === undefined ? null : (
                      <span>{cellLabel(projection, item.cellId)}</span>
                    )}
                  </div>
                  <p>{item.text}</p>
                  <p className="tr-study-muted">{item.detail}</p>
                  <div className="tr-observation-card__actions">
                    <TrendBadge label={trendLabels[item.trend]} trend={trendKinds[item.trend]} />
                    <Button
                      busy={actionState.busyAction === 'shareObservation'}
                      busyLabel="正在记入 Notebook"
                      disabled={
                        projection.peerPresence !== 'ACTIVE' ||
                        projection.mySession.connection !== 'CONNECTED' ||
                        (projection.phase !== 'OBSERVING' && projection.phase !== 'REFLECTING')
                      }
                      onClick={() => void actions.shareObservation(item.observationId)}
                      variant="secondary"
                    >
                      记入并分享定性摘要
                    </Button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </Panel>
  );
}
