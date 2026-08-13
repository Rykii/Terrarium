import { describe, expect, it } from 'vitest';

import { deriveStudyView, mayRenderScientificName } from './view-model';
import { environmentalTool, projectionFixture } from './test-fixture';

describe('deriveStudyView', () => {
  it('drives waiting role and ready controls from phase and locked role', () => {
    const unassigned = deriveStudyView(projectionFixture({ phase: 'WAITING', role: 'UNASSIGNED' }));
    expect(unassigned.canSelectRole).toBe(true);
    expect(unassigned.canSetLobbyReady).toBe(false);

    const assigned = deriveStudyView(projectionFixture({ phase: 'WAITING' }));
    expect(assigned.canSelectRole).toBe(false);
    expect(assigned.canSetLobbyReady).toBe(true);
  });

  it('enables only role-owned, affordable tools with public eligible targets', () => {
    const view = deriveStudyView(projectionFixture());

    expect(view.roleTools.map(({ tool }) => tool.role)).toEqual(['ENVIRONMENTAL', 'ENVIRONMENTAL']);
    expect(
      view.roleTools.find(({ tool }) => tool.typeId === environmentalTool.typeId),
    ).toMatchObject({
      enabled: true,
    });

    const noCapacity = deriveStudyView(projectionFixture({ capacityRemaining: 0 }));
    expect(
      noCapacity.roleTools.find(({ tool }) => tool.typeId === environmentalTool.typeId),
    ).toMatchObject({ enabled: false, disabledReason: '本日剩余干预余量不足。' });
  });

  it('requires an accepted plan and both players present before advance', () => {
    const incomplete = deriveStudyView(projectionFixture());
    expect(incomplete.advanceLabel).toBe('先提交今日计划');
    expect(incomplete.canSetAdvanceReady).toBe(false);

    const committed = deriveStudyView(projectionFixture({ hasPlan: true }));
    expect(committed.advanceLabel).toBe('我已准备推进');
    expect(committed.canSetAdvanceReady).toBe(true);

    const paused = deriveStudyView(
      projectionFixture({ hasPlan: true, peerPresence: 'PAUSED_PEER_ABSENT' }),
    );
    expect(paused.canMutateSharedState).toBe(false);
    expect(paused.canCreateHypothesis).toBe(false);
    expect(paused.canSetAdvanceReady).toBe(false);
    expect(paused.roleTools.every(({ enabled }) => !enabled)).toBe(true);
  });

  it('exposes watch and reflect actions only in their authoritative phase', () => {
    expect(deriveStudyView(projectionFixture({ phase: 'WATCHING' })).canCompleteWatch).toBe(true);
    expect(deriveStudyView(projectionFixture({ phase: 'REFLECTING' })).canContinue).toBe(true);
    expect(deriveStudyView(projectionFixture({ phase: 'RESOLVING' })).canContinue).toBe(false);
  });

  it('never renders a scientific name for a functional group proxy', () => {
    const projection = projectionFixture();
    const proxy = projection.study.entityCatalog.get('organism.jp-paddy.chironomid-proxy');
    const rice = projection.study.entityCatalog.get('organism.jp-paddy.rice');

    expect(proxy).toBeDefined();
    expect(rice).toBeDefined();
    expect(mayRenderScientificName(proxy!)).toBe(false);
    expect(mayRenderScientificName(rice!)).toBe(true);
  });
});
