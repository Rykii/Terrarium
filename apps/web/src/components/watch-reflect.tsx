import type { ReactElement } from 'react';

import type { ClientProjection, PlaybackEvent } from '@terrarium/game-protocol/client';
import { Button, Panel } from '@terrarium/ui-system';

import type { StudyViewModel } from '../pages/study/view-model';
import type { StudyActionState, StudyActions } from './study-actions';

const cueLabels = {
  WATER_CHANGED: '水面与湿润范围发生了变化',
  ENTITY_MOVED: '可见生物活动转移到新的区域',
  FEEDING: '出现了取食活动的公开迹象',
  PREDATION: '出现了捕食活动的公开迹象',
  STRESS: '部分生物群出现应激迹象',
  BREEDING: '出现了繁殖活动的公开迹象',
  MORTALITY: '部分可见活动减少',
  VEGETATION_CHANGED: '植被状态发生了变化',
  WEATHER_CHANGED: '天气条件发生了变化',
} as const;

function eventRegion(projection: ClientProjection, event: PlaybackEvent): string {
  const cellId = event.toCellId ?? event.fromCellId;
  if (cellId !== undefined) {
    const coordinate = projection.publicWorld.cells.get(cellId)?.coordinate;
    return coordinate === undefined
      ? '生态箱局部区域'
      : `第 ${coordinate.row + 1} 行，第 ${coordinate.column + 1} 列`;
  }
  return '生态箱整体';
}

export interface WatchReflectProps {
  readonly projection: ClientProjection;
  readonly view: StudyViewModel;
  readonly actions: StudyActions;
  readonly actionState: StudyActionState;
}

export function WatchReflect({
  actionState,
  actions,
  projection,
  view,
}: WatchReflectProps): ReactElement | null {
  if (projection.phase !== 'WATCHING' && projection.phase !== 'REFLECTING') {
    return null;
  }

  if (projection.phase === 'WATCHING') {
    const events = [...projection.playback.events].sort(
      (left, right) => left.ordinal - right.ordinal,
    );
    return (
      <section aria-labelledby="watch-heading" className="tr-watch">
        <header>
          <p className="tr-study-eyebrow">Watch · Day {projection.playback.day}</p>
          <h2 id="watch-heading">先看生态箱发生了什么</h2>
          <p>事件按权威时间线排列；动画、声音与颜色都不是唯一信息通道。</p>
        </header>
        {events.length === 0 ? (
          <p>时间线已准备，尚没有可公开呈现的焦点事件。</p>
        ) : (
          <ol className="tr-watch-events">
            {events.map((event, index) => (
              <li key={event.eventId}>
                <span className="tr-watch-events__number">{index + 1}</span>
                <span>
                  <strong>{eventRegion(projection, event)}</strong>
                  <br />
                  {cueLabels[event.cue]}
                </span>
              </li>
            ))}
          </ol>
        )}
        <Button
          busy={actionState.busyAction === 'completeWatch'}
          busyLabel="正在记录观看完成"
          disabled={!view.canCompleteWatch}
          onClick={() => void actions.completeWatch(projection.playback.playbackId)}
        >
          {projection.mySession.watchComplete ? '等待搭档看完' : '我已看完变化'}
        </Button>
      </section>
    );
  }

  return (
    <Panel className="tr-reflect" heading="Reflect / 整理观察">
      <p>
        我们观察到的是共享现象；专业解释仍可能有其他原因。请阅读自己的角色报告，并把值得讨论的定性摘要分享进
        Notebook。
      </p>
      <Button
        busy={actionState.busyAction === 'setContinueReady'}
        busyLabel="正在更新继续状态"
        disabled={!view.canContinue}
        onClick={() => void actions.setContinueReady(true)}
      >
        {projection.mySession.continueReady ? '等待搭档完成整理' : '完成整理，继续研究'}
      </Button>
    </Panel>
  );
}
