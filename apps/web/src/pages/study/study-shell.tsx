import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { ReactElement, ReactNode } from 'react';

import { Button } from '@terrarium/ui-system';

import { DioramaViewport } from '../../components/diorama-viewport';
import { FieldNotebook } from '../../components/field-notebook';
import { InterventionPlan } from '../../components/intervention-plan';
import { privateObservationCellIds, RoleLens } from '../../components/role-lens';
import type {
  StudyActionName,
  StudyActionState,
  StudyActions,
} from '../../components/study-actions';
import { StudyLobby } from '../../components/study-lobby';
import { PeerAbsentPanel, StatusMessage } from '../../components/study-status';
import { StudyOutcomeView } from '../../components/study-outcome';
import { WatchReflect } from '../../components/watch-reflect';
import type { GameSessionClient } from '../../session';
import { StudyCommandDispatcher, StudyCommandRejectedError } from './command-dispatcher';
import { deriveStudyView, roleCopy } from './view-model';

import './study.css';

export interface StudyShellProps {
  readonly session: GameSessionClient;
  readonly canvasSlot?: ReactNode | undefined;
  readonly onLeave: () => void;
  readonly onReturnHome: () => void;
  readonly onRestart?: (() => void) | undefined;
}

function ViewportWarning({ onLeave }: { readonly onLeave: () => void }): ReactElement {
  return (
    <aside className="tr-viewport-warning" role="alert">
      <h1>需要更大的窗口</h1>
      <p>
        Terrarium 的 7 × 7 生态箱与双侧观察面板需要至少 1280 × 720
        的可用空间。放大窗口后会自动恢复当前 Study。
      </p>
      <Button onClick={onLeave} variant="danger">
        结束并返回首页
      </Button>
    </aside>
  );
}

function commandErrorMessage(error: unknown): string {
  if (error instanceof StudyCommandRejectedError) {
    switch (error.result.error.code) {
      case 'STALE_REVISION':
        return '共同状态刚刚更新。你的选择没有被执行；请查看最新画面后重新确认。';
      case 'PEER_ABSENT':
        return '搭档暂时不在线。当前观察日和已提交计划仍然保留；搭档回来后可以重试。';
      case 'CAPACITY_EXCEEDED':
        return '本日干预余量不足。现有计划仍然保留；请撤销一项计划或选择更低消耗的干预。';
      case 'WRONG_PHASE':
        return '当前阶段已经变化。之前的状态仍然保留；请根据现在的 Study 阶段继续。';
      case 'ROLE_TAKEN':
        return '这个角色已被搭档先一步选择。你的席位仍然保留；请选择另一个角色。';
      case 'INTERNAL_ERROR':
        return '这次操作没有完成。已提交的共同状态仍然保留；双方在线后可以重试或安全退出。';
      default:
        return `${error.result.error.message} 当前可见状态仍然保留，请检查选择后重试。`;
    }
  }
  return '这次操作没有完成。当前可见状态仍然保留；请检查连接与选择后重试。';
}

function isTextInput(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

export function StudyShell({
  canvasSlot,
  onLeave,
  onRestart,
  onReturnHome,
  session,
}: StudyShellProps): ReactElement {
  const projection = useSyncExternalStore(
    (listener) => session.subscribe(listener),
    () => session.getSnapshot(),
    () => session.getSnapshot(),
  );
  const dispatcher = useMemo(() => new StudyCommandDispatcher(session), [session]);
  const view = useMemo(() => deriveStudyView(projection), [projection]);
  const [notebookOpen, setNotebookOpen] = useState(false);
  const [lensCollapsed, setLensCollapsed] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [selectedCellId, setSelectedCellId] = useState<string>();
  const [selectedToolId, setSelectedToolId] = useState<string>();
  const [busyAction, setBusyAction] = useState<StudyActionName>();
  const [error, setError] = useState<string>();

  const run =
    <TName extends StudyActionName>(
      name: TName,
      work: (...args: Parameters<StudyActions[TName]>) => Promise<void>,
    ) =>
    async (...args: Parameters<StudyActions[TName]>): Promise<void> => {
      setBusyAction(name);
      setError(undefined);
      try {
        await work(...args);
      } catch (caught) {
        setError(commandErrorMessage(caught));
      } finally {
        setBusyAction(undefined);
      }
    };

  const actions = useMemo<StudyActions>(
    () => ({
      selectRole: run('selectRole', (role) => dispatcher.selectRole(role)),
      setLobbyReady: run('setLobbyReady', (ready) => dispatcher.setLobbyReady(ready)),
      shareObservation: run('shareObservation', (observationId) =>
        dispatcher.shareObservation(observationId),
      ),
      createHypothesis: run('createHypothesis', (text, tags) =>
        dispatcher.createHypothesis(text, tags),
      ),
      proposeIntervention: run('proposeIntervention', (draft) =>
        dispatcher.proposeIntervention(draft),
      ),
      cancelIntervention: run('cancelIntervention', (interventionId) =>
        dispatcher.cancelIntervention(interventionId),
      ),
      setAdvanceReady: run('setAdvanceReady', (ready) => dispatcher.setAdvanceReady(ready)),
      completeWatch: run('completeWatch', (playbackId) => dispatcher.completeWatch(playbackId)),
      setContinueReady: run('setContinueReady', (ready) => dispatcher.setContinueReady(ready)),
    }),
    [dispatcher],
  );
  const actionState: StudyActionState = {
    ...(busyAction === undefined ? {} : { busyAction }),
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (isTextInput(event.target)) {
        return;
      }
      if (event.key.toLowerCase() === 'n') {
        event.preventDefault();
        setNotebookOpen((open) => !open);
      } else if (event.key.toLowerCase() === 'l') {
        event.preventDefault();
        setLensCollapsed((collapsed) => !collapsed);
      } else if (event.key === '?') {
        event.preventDefault();
        setHelpOpen((open) => !open);
      } else if (event.key === 'Escape') {
        setHelpOpen(false);
      }
    };
    globalThis.addEventListener('keydown', onKeyDown);
    return () => globalThis.removeEventListener('keydown', onKeyDown);
  }, []);

  if (projection.phase === 'COMPLETED') {
    return (
      <StudyOutcomeView onRestart={onRestart} onReturnHome={onReturnHome} projection={projection} />
    );
  }

  if (projection.phase === 'WAITING') {
    return (
      <div className="tr-study-page tr-theme">
        <ViewportWarning onLeave={onLeave} />
        {error === undefined ? null : (
          <StatusMessage
            action={
              <Button onClick={() => setError(undefined)} variant="text">
                关闭提示
              </Button>
            }
            assertive
            tone="error"
          >
            {error}
          </StatusMessage>
        )}
        <StudyLobby
          actionState={actionState}
          actions={actions}
          projection={projection}
          view={view}
        />
        <PeerAbsentPanel onLeave={onLeave} peerPresence={projection.peerPresence} />
      </div>
    );
  }

  const selectedTool = view.roleTools.find(({ tool }) => tool.typeId === selectedToolId)?.tool;
  const eligibleCellIds = new Set(
    selectedTool?.target === 'HEX'
      ? selectedTool.eligibleTargetIds.filter((targetId) =>
          projection.publicWorld.cells.has(targetId),
        )
      : [],
  );
  const roleLabel =
    projection.mySession.role === 'UNASSIGNED'
      ? '观察角色未分配'
      : roleCopy[projection.mySession.role].label;

  return (
    <div className="tr-study-page tr-theme" data-phase={projection.phase}>
      <ViewportWarning onLeave={onLeave} />
      <header className="tr-study-header">
        <div>
          <strong>{projection.study.title}</strong>
          <span>
            Observation Day {projection.day} / {projection.study.observationPeriodDays}
          </span>
        </div>
        <div aria-live="polite">
          {view.phaseLabel} · {projection.peerPresence === 'ACTIVE' ? '双方在线' : '搭档暂离'}
        </div>
        <div>
          <span>{roleLabel}</span>
          <Button onClick={() => setHelpOpen((open) => !open)} variant="text">
            快捷键
          </Button>
        </div>
      </header>

      {error === undefined ? null : (
        <StatusMessage
          action={
            <Button onClick={() => setError(undefined)} variant="text">
              关闭提示
            </Button>
          }
          assertive
          tone="error"
        >
          {error}
        </StatusMessage>
      )}
      {projection.phase === 'RESOLVING' ? (
        <StatusMessage>正在推进至第 {projection.day + 1} 日。已提交的计划已锁定。</StatusMessage>
      ) : null}

      <div className="tr-study-layout">
        {projection.phase === 'WATCHING' ? null : (
          <RoleLens
            actionState={actionState}
            actions={actions}
            collapsed={lensCollapsed}
            onToggleCollapsed={() => setLensCollapsed((collapsed) => !collapsed)}
            projection={projection}
            selectedCellId={selectedCellId}
          />
        )}
        <DioramaViewport
          canvasSlot={canvasSlot}
          eligibleCellIds={eligibleCellIds}
          invalidTargetMode={selectedTool?.target === 'HEX'}
          onSelectCell={setSelectedCellId}
          privateObservationCellIds={privateObservationCellIds(projection)}
          projection={projection}
          selectedCellId={selectedCellId}
        />
        {projection.phase === 'WATCHING' ? null : (
          <InterventionPlan
            actionState={actionState}
            actions={actions}
            onSelectedToolChange={setSelectedToolId}
            projection={projection}
            selectedCellId={selectedCellId}
            view={view}
          />
        )}
      </div>

      <WatchReflect
        actionState={actionState}
        actions={actions}
        projection={projection}
        view={view}
      />

      <footer className="tr-study-footer">
        <Button onClick={() => setNotebookOpen(true)} variant="secondary">
          打开 Notebook
        </Button>
        {selectedCellId === undefined ? (
          <span>尚未选择生态箱区域</span>
        ) : (
          <span>已选择区域 {selectedCellId}</span>
        )}
        {projection.phase === 'OBSERVING' ? (
          <Button
            busy={busyAction === 'setAdvanceReady'}
            busyLabel="正在更新推进准备状态"
            disabled={!view.canSetAdvanceReady}
            onClick={() => void actions.setAdvanceReady(!projection.mySession.advanceReady)}
          >
            {view.advanceLabel}
          </Button>
        ) : null}
      </footer>

      <FieldNotebook
        actionState={actionState}
        actions={actions}
        onOpenChange={setNotebookOpen}
        open={notebookOpen}
        projection={projection}
        view={view}
      />
      {helpOpen ? (
        <aside aria-label="键盘快捷键" className="tr-shortcut-help">
          <h2>快捷键</h2>
          <p>N：开关 Notebook · L：开关 Role Lens · ?：开关帮助</p>
          <p>生态箱内使用方向键移动，Enter 或 Space 选择区域。</p>
          <Button onClick={() => setHelpOpen(false)} variant="secondary">
            关闭
          </Button>
        </aside>
      ) : null}
      <PeerAbsentPanel onLeave={onLeave} peerPresence={projection.peerPresence} />
    </div>
  );
}
