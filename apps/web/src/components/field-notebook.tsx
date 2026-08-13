import { useId, useMemo, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, ReactElement, ReactNode } from 'react';

import type {
  BiologicalPrivateProjection,
  ClientProjection,
  EnvironmentalPrivateProjection,
  EvidenceStatus,
  SharedObservationProjection,
  Trend,
} from '@terrarium/game-protocol/client';
import { Button, Dialog, TrendBadge } from '@terrarium/ui-system';

import {
  entityPublicLabel,
  mayRenderScientificName,
  type StudyViewModel,
} from '../pages/study/view-model';
import type { StudyActionState, StudyActions } from './study-actions';

const tabs = [
  ['species', 'Species'],
  ['observations', 'Observations'],
  ['hypotheses', 'Hypotheses'],
  ['evidence', 'Evidence'],
  ['relationships', 'Relationships'],
  ['sources', 'Sources'],
] as const;

type NotebookTab = (typeof tabs)[number][0];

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

const evidenceCopy = {
  INSUFFICIENT: ['证据不足', '目前观察期或信号还不足以区分解释。'],
  CONTRADICTED: ['与预期相反', '当前模型观察出现了与预期相反的信号。'],
  WEAKLY_SUPPORTED: ['微弱支持', '已有相符迹象，但仍可能有其他解释。'],
  SUPPORTED: ['支持', '多条本局观察与预期方向一致。'],
  STRONGLY_SUPPORTED: ['强支持', '本局多日、较有区分度的观察保持一致。'],
} as const satisfies Readonly<Record<EvidenceStatus, readonly [string, string]>>;

interface PrivateObservation {
  readonly observationId: string;
  readonly day: number;
  readonly cellId?: string;
  readonly trend: Trend;
  readonly text: string;
  readonly kind: string;
}

function privateObservations(
  report: EnvironmentalPrivateProjection | BiologicalPrivateProjection | undefined,
): readonly PrivateObservation[] {
  if (report === undefined) {
    return [];
  }
  const values = 'readings' in report ? report.readings : report.observations;
  return values.map((value) => ({
    observationId: value.observationId,
    day: value.day,
    ...(value.cellId === undefined ? {} : { cellId: value.cellId }),
    trend: value.trend,
    text: value.text,
    kind: value.kind,
  }));
}

function NotebookSection({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}): ReactElement {
  return (
    <section className="tr-notebook-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

export function SpeciesNotebookSection({
  projection,
}: {
  projection: ClientProjection;
}): ReactElement {
  const entities = [...projection.study.entityCatalog.values()].sort((left, right) =>
    left.commonName.localeCompare(right.commonName, 'zh-CN'),
  );
  return (
    <NotebookSection title="Species / 生物内容位">
      {entities.length === 0 ? (
        <p>当前 Study 尚未发布可浏览的生物内容。</p>
      ) : (
        <div className="tr-notebook-card-grid">
          {entities.map((entity) => (
            <article className="tr-species-card" key={entity.contentId}>
              <p className="tr-study-eyebrow">
                {entity.entityKind === 'functional_group' ? '功能群代理' : '经审核物种内容'}
              </p>
              <h4>{entityPublicLabel(entity)}</h4>
              {mayRenderScientificName(entity) ? (
                <p className="tr-scientific-name">{entity.scientificName}</p>
              ) : null}
              {entity.entityKind === 'functional_group' ? (
                <p>种级身份未作为本体验的确定结论。</p>
              ) : null}
              <p>{entity.shortDescription}</p>
              <p className="tr-study-muted">来源记录 {entity.sourceIds.length} 条</p>
            </article>
          ))}
        </div>
      )}
    </NotebookSection>
  );
}

function ObservationsSection({
  actionState,
  actions,
  projection,
  view,
}: {
  projection: ClientProjection;
  view: StudyViewModel;
  actions: StudyActions;
  actionState: StudyActionState;
}): ReactElement {
  const privateItems = [...privateObservations(projection.myPrivateReport)].sort(
    (left, right) => right.day - left.day || left.observationId.localeCompare(right.observationId),
  );
  const sharedItems = [...projection.notebook.sharedObservations.values()].sort(
    (left, right) => right.day - left.day || left.observationId.localeCompare(right.observationId),
  );
  const authorLabel = (seatId: SharedObservationProjection['sharedBySeatId']): string => {
    const role = projection.participants.get(seatId)?.role;
    return role === 'ENVIRONMENTAL'
      ? '环境观察员'
      : role === 'BIOLOGICAL'
        ? '生物观察员'
        : '观察员';
  };
  return (
    <NotebookSection title="Observations / 观察">
      <h4>仅你可见的专业观察</h4>
      {privateItems.length === 0 ? (
        <p>本日没有足够清晰的专业观察。</p>
      ) : (
        <ul className="tr-notebook-list">
          {privateItems.map((item) => (
            <li className="tr-observation-card" key={item.observationId}>
              <p className="tr-study-eyebrow">仅你可见 · Day {item.day} · 模型观察</p>
              <p>{item.text}</p>
              <TrendBadge label={trendLabels[item.trend]} trend={trendKinds[item.trend]} />
              <Button
                busy={actionState.busyAction === 'shareObservation'}
                busyLabel="正在分享观察"
                disabled={!view.canShareObservation}
                onClick={() => void actions.shareObservation(item.observationId)}
                variant="secondary"
              >
                分享定性摘要
              </Button>
            </li>
          ))}
        </ul>
      )}
      <h4>双方已共享</h4>
      {sharedItems.length === 0 ? (
        <p>你们还没有分享 Observation。先从角色 Lens 选择一条重要观察。</p>
      ) : (
        <ul className="tr-notebook-list">
          {sharedItems.map((item) => (
            <li className="tr-observation-card" key={item.observationId}>
              <p className="tr-study-eyebrow">
                已共享 · Day {item.day} · {authorLabel(item.sharedBySeatId)}
              </p>
              <p>{item.text}</p>
              <TrendBadge label={trendLabels[item.trend]} trend={trendKinds[item.trend]} />
            </li>
          ))}
        </ul>
      )}
    </NotebookSection>
  );
}

function HypothesisComposer({
  actionState,
  actions,
  observations,
  view,
}: {
  observations: readonly SharedObservationProjection[];
  view: StudyViewModel;
  actions: StudyActions;
  actionState: StudyActionState;
}): ReactElement {
  const [observationId, setObservationId] = useState(observations[0]?.observationId ?? '');
  const [factor, setFactor] = useState('');
  const [reason, setReason] = useState('');
  const [expectation, setExpectation] = useState('');
  const selectedObservation = observations.find(
    (observation) => observation.observationId === observationId,
  );
  const canSubmit =
    view.canCreateHypothesis &&
    selectedObservation !== undefined &&
    factor.trim().length > 0 &&
    reason.trim().length > 0 &&
    expectation.trim().length > 0;

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!canSubmit || selectedObservation === undefined) {
      return;
    }
    const text = `我们观察到“${selectedObservation.text}”，认为可能与${factor.trim()}有关，因为${reason.trim()}。下一观察日，如果这个解释较合理，我们预计会看到${expectation.trim()}。`;
    void actions.createHypothesis(text, ['观察假设']);
  };

  return (
    <form className="tr-hypothesis-composer" onSubmit={submit}>
      <fieldset disabled={!view.canCreateHypothesis}>
        <legend>创建共享 Hypothesis</legend>
        <label>
          1. 现象：选择一条双方已共享的 Observation
          <select
            onChange={(event) => setObservationId(event.currentTarget.value)}
            required
            value={observationId}
          >
            <option disabled value="">
              先分享一条 Observation
            </option>
            {observations.map((observation) => (
              <option key={observation.observationId} value={observation.observationId}>
                Day {observation.day} · {observation.text}
              </option>
            ))}
          </select>
        </label>
        <label>
          2. 可能因素
          <input
            maxLength={80}
            onChange={(event) => setFactor(event.currentTarget.value)}
            required
            value={factor}
          />
        </label>
        <label>
          理由
          <textarea
            maxLength={80}
            onChange={(event) => setReason(event.currentTarget.value)}
            required
            rows={2}
            value={reason}
          />
        </label>
        <label>
          下一观察日的预期
          <textarea
            maxLength={80}
            onChange={(event) => setExpectation(event.currentTarget.value)}
            required
            rows={2}
            value={expectation}
          />
        </label>
        <p className="tr-study-muted">发布后双方可见；这是本局解释，不是科学定论。</p>
        <Button
          busy={actionState.busyAction === 'createHypothesis'}
          busyLabel="正在发布 Hypothesis"
          disabled={!canSubmit}
          type="submit"
        >
          3. 预览并发布完整句子
        </Button>
      </fieldset>
    </form>
  );
}

function HypothesesSection({
  actionState,
  actions,
  projection,
  view,
}: {
  projection: ClientProjection;
  view: StudyViewModel;
  actions: StudyActions;
  actionState: StudyActionState;
}): ReactElement {
  const hypotheses = [...projection.notebook.hypotheses.values()].sort(
    (left, right) => right.createdDay - left.createdDay,
  );
  const observations = [...projection.notebook.sharedObservations.values()];
  return (
    <NotebookSection title="Hypotheses / 假设">
      <HypothesisComposer
        actionState={actionState}
        actions={actions}
        observations={observations}
        view={view}
      />
      <h4>已发布</h4>
      {hypotheses.length === 0 ? (
        <p>还没有共享 Hypothesis。将双方观察连接成一个可由下一日检验的解释。</p>
      ) : (
        <ol className="tr-notebook-list">
          {hypotheses.map((hypothesis) => (
            <li className="tr-hypothesis-card" key={hypothesis.hypothesisId}>
              <p className="tr-study-eyebrow">Day {hypothesis.createdDay} · 当前版本</p>
              <p>{hypothesis.text}</p>
              <strong>{evidenceCopy[hypothesis.status][0]}</strong>
            </li>
          ))}
        </ol>
      )}
    </NotebookSection>
  );
}

function EvidenceSection({ projection }: { projection: ClientProjection }): ReactElement {
  const hypotheses = [...projection.notebook.hypotheses.values()];
  return (
    <NotebookSection title="Evidence / 证据">
      <p>状态只描述本局模型中的证据更新，不是对现实生态关系的最终确认。</p>
      {hypotheses.length === 0 ? (
        <p>发布 Hypothesis 后，这里会并列显示相符、相反或不足的信号。</p>
      ) : (
        <ul className="tr-notebook-list">
          {hypotheses.map((hypothesis) => {
            const [label, detail] = evidenceCopy[hypothesis.status];
            return (
              <li
                className="tr-evidence-card"
                data-status={hypothesis.status}
                key={hypothesis.hypothesisId}
              >
                <strong>{label}</strong>
                <p>{detail}</p>
                <p className="tr-study-muted">关联 Hypothesis：{hypothesis.text}</p>
              </li>
            );
          })}
        </ul>
      )}
    </NotebookSection>
  );
}

function RelationshipsSection({ projection }: { projection: ClientProjection }): ReactElement {
  return (
    <NotebookSection title="Relationships / 关系">
      {projection.notebook.discoveredRelationshipIds.length === 0 ? (
        <p>本局尚未揭示可发布的关系。未知关系不会以猜测补全。</p>
      ) : (
        <ol className="tr-notebook-list">
          {projection.notebook.discoveredRelationshipIds.map((relationshipId, index) => (
            <li key={relationshipId}>
              <strong>已揭示关系 {index + 1}</strong>
              <span className="tr-study-muted"> · 本局观察 / 模型抽象</span>
            </li>
          ))}
        </ol>
      )}
    </NotebookSection>
  );
}

function SourcesSection({ projection }: { projection: ClientProjection }): ReactElement {
  const sources = [...projection.study.sources.values()].sort((left, right) =>
    left.title.localeCompare(right.title),
  );
  return (
    <NotebookSection title="Sources / 资料来源">
      <p>这些资料说明现实依据；Study 中的时间、阈值与参数仍属于游戏化简化。</p>
      {sources.length === 0 ? (
        <p>当前没有可向玩家发布的来源记录。</p>
      ) : (
        <ol className="tr-notebook-list">
          {sources.map((source) => (
            <li key={source.sourceId}>
              <strong>{source.title}</strong>（{source.year}）
              {source.locatorUrl === undefined ? null : (
                <a href={source.locatorUrl} rel="noreferrer" target="_blank">
                  查看来源
                </a>
              )}
            </li>
          ))}
        </ol>
      )}
    </NotebookSection>
  );
}

export interface FieldNotebookProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly projection: ClientProjection;
  readonly view: StudyViewModel;
  readonly actions: StudyActions;
  readonly actionState: StudyActionState;
}

export function FieldNotebook({
  actionState,
  actions,
  onOpenChange,
  open,
  projection,
  view,
}: FieldNotebookProps): ReactElement {
  const [activeTab, setActiveTab] = useState<NotebookTab>('observations');
  const tabId = useId();
  const tabRefs = useRef(new Map<NotebookTab, HTMLButtonElement>());
  const moveTabFocus = (event: KeyboardEvent<HTMLButtonElement>, current: NotebookTab): void => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }
    event.preventDefault();
    const currentIndex = tabs.findIndex(([id]) => id === current);
    const direction = event.key === 'ArrowRight' ? 1 : -1;
    const nextIndex = (currentIndex + direction + tabs.length) % tabs.length;
    const nextTab = tabs[nextIndex]?.[0];
    if (nextTab !== undefined) {
      setActiveTab(nextTab);
      tabRefs.current.get(nextTab)?.focus({ preventScroll: true });
    }
  };
  const content = useMemo(() => {
    switch (activeTab) {
      case 'species':
        return <SpeciesNotebookSection projection={projection} />;
      case 'observations':
        return (
          <ObservationsSection
            actionState={actionState}
            actions={actions}
            projection={projection}
            view={view}
          />
        );
      case 'hypotheses':
        return (
          <HypothesesSection
            actionState={actionState}
            actions={actions}
            projection={projection}
            view={view}
          />
        );
      case 'evidence':
        return <EvidenceSection projection={projection} />;
      case 'relationships':
        return <RelationshipsSection projection={projection} />;
      case 'sources':
        return <SourcesSection projection={projection} />;
    }
  }, [actionState, actions, activeTab, projection, view]);

  return (
    <Dialog
      className="tr-notebook"
      closeLabel="关闭 Notebook"
      onOpenChange={onOpenChange}
      open={open}
      title="Field Notebook / 观察手册"
    >
      <div aria-label="Notebook 分区" className="tr-notebook-tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button
            aria-controls={`${tabId}-panel`}
            aria-selected={activeTab === id}
            id={`${tabId}-${id}`}
            key={id}
            onClick={() => setActiveTab(id)}
            onKeyDown={(event) => moveTabFocus(event, id)}
            ref={(element) => {
              if (element === null) {
                tabRefs.current.delete(id);
              } else {
                tabRefs.current.set(id, element);
              }
            }}
            role="tab"
            tabIndex={activeTab === id ? 0 : -1}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>
      <div
        aria-labelledby={`${tabId}-${activeTab}`}
        id={`${tabId}-panel`}
        role="tabpanel"
        tabIndex={0}
      >
        {content}
      </div>
    </Dialog>
  );
}
