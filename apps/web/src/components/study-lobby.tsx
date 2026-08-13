import type { ReactElement } from 'react';

import type { ClientProjection, ObserverRole } from '@terrarium/game-protocol/client';
import { Button, Panel } from '@terrarium/ui-system';

import { roleCopy, type StudyViewModel } from '../pages/study/view-model';
import type { StudyActionState, StudyActions } from './study-actions';
import { ConnectionBadge } from './study-status';

export interface StudyLobbyProps {
  readonly projection: ClientProjection;
  readonly view: StudyViewModel;
  readonly actions: StudyActions;
  readonly actionState: StudyActionState;
}

function roleOccupant(
  projection: ClientProjection,
  role: ObserverRole,
): ClientProjection['mySession'] | undefined {
  return [...projection.participants.values()].find((participant) => participant.role === role);
}

export function StudyLobby({
  actionState,
  actions,
  projection,
  view,
}: StudyLobbyProps): ReactElement {
  return (
    <main className="tr-study-lobby">
      <Panel className="tr-study-brief" heading={projection.study.title}>
        <p className="tr-study-eyebrow">Study 01 · 四个观察日</p>
        <p className="tr-study-question">{projection.study.researchQuestion}</p>
        <p>
          你们面对同一个 7 × 7 微型水田，但会获得不同粒度的专业观察。每人每天有 2
          点干预余量；模型读数用于本次体验，不是现实预测。
        </p>
      </Panel>

      <section aria-labelledby="discipline-heading">
        <h2 id="discipline-heading">选择观察角色</h2>
        <p>首次成功确认后，角色与仅你可见的专业报告将绑定到当前席位，不能切换。</p>
        <div className="tr-role-card-grid">
          {(['ENVIRONMENTAL', 'BIOLOGICAL'] as const).map((role) => {
            const occupant = roleOccupant(projection, role);
            const isSelf = projection.mySession.role === role;
            const occupiedByPeer = occupant !== undefined && !isSelf;
            return (
              <Panel
                className="tr-role-card"
                data-role={role}
                data-state={
                  isSelf ? 'selected-self' : occupiedByPeer ? 'occupied-peer' : 'available'
                }
                heading={roleCopy[role].label}
                headingLevel={3}
                key={role}
              >
                <dl>
                  <div>
                    <dt>能看见</dt>
                    <dd>{roleCopy[role].sees}</dd>
                  </div>
                  <div>
                    <dt>能改变</dt>
                    <dd>{roleCopy[role].changes}</dd>
                  </div>
                </dl>
                {isSelf ? (
                  <p className="tr-role-card__state">已绑定到你</p>
                ) : occupiedByPeer ? (
                  <p className="tr-role-card__state">搭档已选择</p>
                ) : (
                  <Button
                    busy={actionState.busyAction === 'selectRole'}
                    busyLabel="正在确认角色"
                    disabled={!view.canSelectRole}
                    onClick={() => void actions.selectRole(role)}
                    variant="secondary"
                  >
                    选择并确认
                  </Button>
                )}
              </Panel>
            );
          })}
        </div>
      </section>

      <Panel heading="双方状态">
        <ul className="tr-participant-list">
          {view.participants.map(({ connectionLabel, isSelf, readyLabel, roleLabel, session }) => (
            <li key={session.seatId}>
              <span>
                {isSelf ? '你' : '搭档'} · {roleLabel}
              </span>
              <ConnectionBadge connection={session.connection} label={connectionLabel} />
              <span>{readyLabel}</span>
            </li>
          ))}
        </ul>
        {projection.mySession.role === 'UNASSIGNED' ? (
          <p>先选择一个仍可用的角色。</p>
        ) : (
          <Button
            busy={actionState.busyAction === 'setLobbyReady'}
            busyLabel="正在更新准备状态"
            disabled={!view.canSetLobbyReady}
            onClick={() => void actions.setLobbyReady(!projection.mySession.lobbyReady)}
          >
            {projection.mySession.lobbyReady ? '取消准备' : '已了解，准备进入观察'}
          </Button>
        )}
      </Panel>
    </main>
  );
}
