import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  CLIENT_MESSAGE_TYPES,
  type ClientMessageType,
  type CommandResult,
  type InterventionToolProjection,
} from '@terrarium/game-protocol/client';

import { StudyCommandDispatcher, type StudyCommandPort } from './command-dispatcher';
import { environmentalNoIntervention, environmentalTool, projectionFixture } from './test-fixture';

const groupRelocationTool = {
  typeId: 'intervention.biological.relocate-cluster',
  role: 'BIOLOGICAL',
  target: 'ORGANISM_GROUP',
  capacityCost: 1,
  playerText: '迁移一个公开生物群',
  eligibleTargetIds: ['group-chironomid-public'],
} satisfies InterventionToolProjection;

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

  it('uses the world target for no-intervention plans without a selection', async () => {
    const { sent, session } = port();
    const dispatcher = new StudyCommandDispatcher(session);

    await dispatcher.proposeIntervention({ tool: environmentalNoIntervention });

    expect(sent).toHaveLength(1);
    expect(sent[0]?.[1]).toMatchObject({
      payload: {
        typeId: 'intervention.environment.no-intervention',
        targetId: 'world',
        parameters: {},
      },
    });
  });

  it('requires explicit HEX and organism-group targets without sending commands', async () => {
    const hex = port();
    const group = port(projectionFixture({ role: 'BIOLOGICAL' }));
    const hexDispatcher = new StudyCommandDispatcher(hex.session);
    const groupDispatcher = new StudyCommandDispatcher(group.session);

    await expect(hexDispatcher.proposeIntervention({ tool: environmentalTool })).rejects.toThrow(
      'explicit target',
    );
    await expect(
      groupDispatcher.proposeIntervention({ tool: groupRelocationTool }),
    ).rejects.toThrow('explicit target');

    expect(hex.sent).toHaveLength(0);
    expect(group.sent).toHaveLength(0);
  });

  it('keeps relocation destination required after selecting an eligible group', async () => {
    const { sent, session } = port(projectionFixture({ role: 'BIOLOGICAL' }));
    const dispatcher = new StudyCommandDispatcher(session);

    await expect(
      dispatcher.proposeIntervention({
        tool: groupRelocationTool,
        targetId: 'group-chironomid-public',
      }),
    ).rejects.toThrow('destination cell');
    expect(sent).toHaveLength(0);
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
