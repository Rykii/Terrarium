import type { ReactElement } from 'react';

import type { ClientProjection, StudyOutcome } from '@terrarium/game-protocol/client';
import { Button, Panel } from '@terrarium/ui-system';

const outcomeLabels = {
  STABLE: 'Stable / 稳定',
  RECOVERING: 'Recovering / 恢复中',
  DECLINING: 'Declining / 下降中',
  COLLAPSED: 'Collapsed / 模型崩落',
  INCONCLUSIVE: 'Inconclusive / 证据不足以区分',
} as const satisfies Readonly<Record<StudyOutcome, string>>;

const evidenceLabels = {
  INSUFFICIENT: '证据不足',
  CONTRADICTED: '与预期相反',
  WEAKLY_SUPPORTED: '微弱支持',
  SUPPORTED: '支持',
  STRONGLY_SUPPORTED: '强支持',
} as const;

export interface StudyOutcomeProps {
  readonly projection: ClientProjection;
  readonly onReturnHome: () => void;
  readonly onRestart?: (() => void) | undefined;
}

export function StudyOutcomeView({
  onRestart,
  onReturnHome,
  projection,
}: StudyOutcomeProps): ReactElement | null {
  if (projection.phase !== 'COMPLETED' || projection.outcome.status !== 'FINAL') {
    return null;
  }
  const sources = projection.outcome.sourceIds
    .map((sourceId) => projection.study.sources.get(sourceId))
    .filter((source) => source !== undefined);

  return (
    <main className="tr-outcome">
      <header>
        <p className="tr-study-eyebrow">Study Outcome / 研究结果</p>
        <h1>{outcomeLabels[projection.outcome.outcome]}</h1>
        <p>{projection.outcome.summary}</p>
      </header>
      <div className="tr-outcome__grid">
        <Panel heading="本局发生了什么">
          {projection.outcome.reasonIds.length === 0 ? (
            <p>观察期内没有足够清晰的公开原因摘要。</p>
          ) : (
            <ol>
              {projection.outcome.reasonIds.map((reasonId, index) => (
                <li key={reasonId}>关键变化 {index + 1}</li>
              ))}
            </ol>
          )}
        </Panel>
        <Panel heading="你们做了什么">
          <p>双方已提交的干预与不干预选择共同构成了这次模型实验。</p>
          <p className="tr-study-muted">结果不按干预余量使用率评分。</p>
        </Panel>
        <Panel heading="证据如何变化">
          {projection.notebook.hypotheses.size === 0 ? (
            <p>本局没有发布共享 Hypothesis。</p>
          ) : (
            <ul>
              {[...projection.notebook.hypotheses.values()].map((hypothesis) => (
                <li key={hypothesis.hypothesisId}>
                  {hypothesis.text} · {evidenceLabels[hypothesis.status]}
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel heading="模型如何简化">
          <p>本体验压缩了时间、空间与种群变化；以下抽象记录说明本局用到的模型边界。</p>
          {projection.outcome.abstractionIds.length === 0 ? (
            <p>没有额外发布的抽象说明。</p>
          ) : (
            <ul>
              {projection.outcome.abstractionIds.map((abstractionId, index) => (
                <li key={abstractionId}>模型抽象 {index + 1}</li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel heading="现实资料来自哪里">
          {sources.length === 0 ? (
            <p>本结果没有额外关联可发布来源。</p>
          ) : (
            <ul>
              {sources.map((source) => (
                <li key={source.sourceId}>
                  {source.title}（{source.year}）
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <div className="tr-outcome__actions">
        <Button onClick={onReturnHome} variant="secondary">
          返回首页
        </Button>
        {onRestart === undefined ? null : <Button onClick={onRestart}>用新 seed 再研究一次</Button>}
      </div>
    </main>
  );
}
