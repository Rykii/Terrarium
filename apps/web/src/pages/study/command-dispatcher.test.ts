import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  CLIENT_MESSAGE_TYPES,
  type ClientMessageType,
  type CommandResult,
} from '@terrarium/game-protocol/client';

import { StudyCommandDispatcher, type StudyCommandPort } from './command-dispatcher';
import { environmentalTool, projectionFixture } from './test-fixture';

function port(projection = projectionFixture()): {
  readonly session: StudyCommandPort;
  readonly sent: Array<readonly [ClientMessageType, unknown]>;
} {
  const sent: Array<readonly [ClientMessageType, unknown]> = [];
  const result: CommandResult = {
    commandId: '00000000-0000-4000-8000-000000000001',
    revision: projection.revision + 1,
  };
  return {
    sent,
    session: {
      getSnapshot: () => projection,
      send: (type, command) => {
        sent.push([type, command]);
        return Promise.resolve(result);
      },
    },
  };
}

describe('StudyCommandDispatcher', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds commands from the current immutable revision', async () => {
    vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue(
      '00000000-0000-4000-8000-000000000001',
    );
    const { sent, session } = port();
    const dispatcher = new StudyCommandDispatcher(session);

    await dispatcher.createHypothesis('水面变化可能与活动区域有关。', ['观察假设']);

    expect(sent).toEqual([
      [
        CLIENT_MESSAGE_TYPES.CREATE_HYPOTHESIS,
        {
          protocolVersion: 1,
          commandId: '00000000-0000-4000-8000-000000000001',
          expectedRevision: 4,
          payload: {
            text: '水面变化可能与活动区域有关。',
            tags: ['观察假设'],
          },
        },
      ],
    ]);
  });

  it('sends only role-owned, affordable interventions with an eligible primary target', async () => {
    const { sent, session } = port();
    const dispatcher = new StudyCommandDispatcher(session);

    await dispatcher.proposeIntervention({ tool: environmentalTool, targetId: 'cell-0-0' });
    expect(sent[0]?.[0]).toBe(CLIENT_MESSAGE_TYPES.PROPOSE_INTERVENTION);

    await expect(
      dispatcher.proposeIntervention({ tool: environmentalTool, targetId: 'cell-6-6' }),
    ).rejects.toThrow('not eligible');
    expect(sent).toHaveLength(1);
  });

  it('generates unique client domain IDs for proposed interventions', async () => {
    vi.spyOn(globalThis.crypto, 'randomUUID')
      .mockReturnValueOnce('00000000-0000-4000-8000-000000000001')
      .mockReturnValueOnce('00000000-0000-4000-8000-000000000011')
      .mockReturnValueOnce('00000000-0000-4000-8000-000000000002')
      .mockReturnValueOnce('00000000-0000-4000-8000-000000000012');
    const { sent, session } = port();
    const dispatcher = new StudyCommandDispatcher(session);

    await dispatcher.proposeIntervention({ tool: environmentalTool, targetId: 'cell-0-0' });
    await dispatcher.proposeIntervention({ tool: environmentalTool, targetId: 'cell-0-0' });

    const interventionIds = sent.map(
      ([, command]) =>
        (command as { readonly payload: { readonly interventionId: string } }).payload
          .interventionId,
    );
    expect(interventionIds).toHaveLength(2);
    for (const interventionId of interventionIds) {
      expect(interventionId).toMatch(/^intervention\.client\.[0-9a-f-]+$/);
    }
    expect(new Set(interventionIds)).toHaveLength(2);
  });

  it('refuses intervention commands when phase, presence, role, or capacity gates fail', async () => {
    const resolving = new StudyCommandDispatcher(
      port(projectionFixture({ phase: 'RESOLVING' })).session,
    );
    const paused = new StudyCommandDispatcher(
      port(projectionFixture({ peerPresence: 'PAUSED_PEER_ABSENT' })).session,
    );
    const wrongRole = new StudyCommandDispatcher(
      port(projectionFixture({ role: 'BIOLOGICAL' })).session,
    );
    const noCapacity = new StudyCommandDispatcher(
      port(projectionFixture({ capacityRemaining: 0 })).session,
    );

    await expect(
      resolving.proposeIntervention({ tool: environmentalTool, targetId: 'cell-0-0' }),
    ).rejects.toThrow('observing phase');
    await expect(
      paused.proposeIntervention({ tool: environmentalTool, targetId: 'cell-0-0' }),
    ).rejects.toThrow('both players');
    await expect(
      wrongRole.proposeIntervention({ tool: environmentalTool, targetId: 'cell-0-0' }),
    ).rejects.toThrow('does not belong');
    await expect(
      noCapacity.proposeIntervention({ tool: environmentalTool, targetId: 'cell-0-0' }),
    ).rejects.toThrow('remaining capacity');
  });
});
