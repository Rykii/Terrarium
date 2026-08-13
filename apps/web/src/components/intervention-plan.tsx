import { useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';

import type { ClientProjection, InterventionProjection } from '@terrarium/game-protocol/client';
import { Button, Dialog, Panel } from '@terrarium/ui-system';

import type { InterventionToolView, StudyViewModel } from '../pages/study/view-model';
import type { InterventionDraft, StudyActionState, StudyActions } from './study-actions';

const terrainLabels = {
  SHALLOW_WATER: '浅水区域',
  MUD: '泥地区域',
  RICE: '稻株区域',
  BANK: '田埂区域',
  DITCH: '水沟区域',
  VEGETATION: '湿生植被区域',
} as const;

function targetLabel(projection: ClientProjection, targetId: string): string {
  const cell = projection.publicWorld.cells.get(targetId);
  if (cell !== undefined) {
    return `${terrainLabels[cell.terrain]}（第 ${cell.coordinate.row + 1} 行，第 ${cell.coordinate.column + 1} 列）`;
  }
  for (const publicCell of projection.publicWorld.cells.values()) {
    const group = publicCell.visibleEntityGroups.find(({ groupId }) => groupId === targetId);
    if (group !== undefined) {
      return projection.study.entityCatalog.get(group.contentId)?.commonName ?? '可见生物群';
    }
  }
  return '可见公开目标';
}

function toolLabel(projection: ClientProjection, intervention: InterventionProjection): string {
  return (
    projection.study.interventionCatalog.get(intervention.typeId)?.playerText ?? '已提交的干预'
  );
}

export interface InterventionPlanProps {
  readonly projection: ClientProjection;
  readonly view: StudyViewModel;
  readonly actions: StudyActions;
  readonly actionState: StudyActionState;
  readonly selectedCellId?: string | undefined;
  readonly onSelectedToolChange?: ((toolId: string | undefined) => void) | undefined;
}

export function InterventionPlan({
  actionState,
  actions,
  onSelectedToolChange,
  projection,
  selectedCellId,
  view,
}: InterventionPlanProps): ReactElement {
  const [selectedToolId, setSelectedToolId] = useState<string>();
  const [targetId, setTargetId] = useState<string>();
  const [destinationCellId, setDestinationCellId] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const selectedToolView = view.roleTools.find(({ tool }) => tool.typeId === selectedToolId);
  const selectedTool = selectedToolView?.tool;
  const cellOptions = useMemo(
    () =>
      [...projection.publicWorld.cells.entries()].sort(
        ([, left], [, right]) =>
          left.coordinate.row - right.coordinate.row ||
          left.coordinate.column - right.coordinate.column,
      ),
    [projection.publicWorld],
  );

  const chooseTool = (toolView: InterventionToolView): void => {
    setSelectedToolId(toolView.tool.typeId);
    onSelectedToolChange?.(toolView.tool.typeId);
    const preferredTarget =
      selectedCellId !== undefined && toolView.tool.eligibleTargetIds.includes(selectedCellId)
        ? selectedCellId
        : toolView.tool.eligibleTargetIds[0];
    setTargetId(preferredTarget);
    setDestinationCellId(cellOptions[0]?.[0]);
  };

  useEffect(() => {
    if (
      selectedCellId !== undefined &&
      selectedTool !== undefined &&
      selectedTool.target === 'HEX' &&
      selectedTool.eligibleTargetIds.includes(selectedCellId)
    ) {
      setTargetId(selectedCellId);
    }
  }, [selectedCellId, selectedTool]);

  const canReview =
    selectedToolView?.enabled === true &&
    selectedTool !== undefined &&
    (selectedToolView.isNoIntervention || targetId !== undefined) &&
    (selectedTool.typeId !== 'intervention.biological.relocate-cluster' ||
      destinationCellId !== undefined);

  const submit = (): void => {
    if (selectedTool === undefined) {
      return;
    }
    const draft: InterventionDraft = {
      tool: selectedTool,
      ...(targetId === undefined ? {} : { targetId }),
      ...(destinationCellId === undefined ? {} : { destinationCellId }),
    };
    setConfirming(false);
    void actions.proposeIntervention(draft);
  };

  return (
    <Panel as="aside" className="tr-intervention-plan" heading="今日计划">
      <p>
        干预余量：<strong>{projection.mySession.capacityRemaining} / 2</strong>
      </p>
      {projection.phase !== 'OBSERVING' ? (
        <p className="tr-study-muted">当前阶段不能修改今日计划。</p>
      ) : null}

      <div aria-label="可用干预" className="tr-intervention-tools">
        {view.roleTools.length === 0 ? (
          <p>选择角色后会显示该角色获准的干预。</p>
        ) : (
          view.roleTools.map((toolView) => (
            <button
              aria-pressed={selectedToolId === toolView.tool.typeId}
              className="tr-intervention-tool"
              data-selected={selectedToolId === toolView.tool.typeId || undefined}
              disabled={!toolView.enabled}
              key={toolView.tool.typeId}
              onClick={() => chooseTool(toolView)}
              type="button"
            >
              <strong>{toolView.tool.playerText}</strong>
              <span>消耗 {toolView.tool.capacityCost} 点干预余量</span>
              {toolView.disabledReason === undefined ? (
                <span>{toolView.isNoIntervention ? '保留当前状态' : '选择后查看合法目标'}</span>
              ) : (
                <span>{toolView.disabledReason}</span>
              )}
            </button>
          ))
        )}
      </div>

      {selectedTool === undefined ? null : (
        <div className="tr-intervention-target">
          {selectedToolView?.isNoIntervention === true ? (
            <p>本日不干预会作为一项明确的实验选择记入计划。</p>
          ) : (
            <label>
              合法目标
              <select onChange={(event) => setTargetId(event.currentTarget.value)} value={targetId}>
                {selectedTool.eligibleTargetIds.map((eligibleTargetId) => (
                  <option key={eligibleTargetId} value={eligibleTargetId}>
                    {targetLabel(projection, eligibleTargetId)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {selectedTool.typeId === 'intervention.biological.relocate-cluster' ? (
            <label>
              迁移目的区域
              <select
                onChange={(event) => setDestinationCellId(event.currentTarget.value)}
                value={destinationCellId}
              >
                {cellOptions.map(([cellId]) => (
                  <option key={cellId} value={cellId}>
                    {targetLabel(projection, cellId)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <Button disabled={!canReview} onClick={() => setConfirming(true)}>
            查看并确认计划
          </Button>
        </div>
      )}

      <section aria-labelledby="committed-plan-heading" className="tr-committed-plan">
        <h3 id="committed-plan-heading">已提交计划</h3>
        {view.myInterventions.length === 0 && view.peerInterventions.length === 0 ? (
          <p>双方都还没有提交今日计划。</p>
        ) : (
          <ul>
            {[...view.myInterventions, ...view.peerInterventions].map((intervention) => {
              const mine = intervention.authorSeatId === projection.mySession.seatId;
              return (
                <li key={intervention.interventionId}>
                  <span>
                    <strong>{mine ? '你的计划' : '搭档的计划'}</strong> ·{' '}
                    {toolLabel(projection, intervention)} · {intervention.capacityCost} 点
                  </span>
                  {mine && projection.phase === 'OBSERVING' ? (
                    <Button
                      busy={actionState.busyAction === 'cancelIntervention'}
                      busyLabel="正在撤销计划"
                      disabled={!view.canMutateSharedState}
                      onClick={() => void actions.cancelIntervention(intervention.interventionId)}
                      variant="text"
                    >
                      撤销
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Dialog
        description="确认后只会加入今日计划；在推进观察日前仍可撤销，不会立刻改变生态箱。"
        footer={
          <>
            <Button onClick={() => setConfirming(false)} variant="secondary">
              返回修改
            </Button>
            <Button
              busy={actionState.busyAction === 'proposeIntervention'}
              busyLabel="正在提交计划"
              onClick={submit}
            >
              确认加入计划
            </Button>
          </>
        }
        onOpenChange={setConfirming}
        open={confirming}
        title="确认干预计划"
      >
        {selectedTool === undefined ? null : (
          <dl className="tr-confirmation-summary">
            <div>
              <dt>选择</dt>
              <dd>{selectedTool.playerText}</dd>
            </div>
            <div>
              <dt>目标</dt>
              <dd>
                {selectedToolView?.isNoIntervention === true || targetId === undefined
                  ? '保留当前状态'
                  : targetLabel(projection, targetId)}
              </dd>
            </div>
            <div>
              <dt>干预余量</dt>
              <dd>使用 {selectedTool.capacityCost} 点</dd>
            </div>
          </dl>
        )}
      </Dialog>
    </Panel>
  );
}
