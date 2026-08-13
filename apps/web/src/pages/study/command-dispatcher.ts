import {
  CLIENT_MESSAGE_TYPES,
  PROTOCOL_VERSION,
  type ClientCommandFor,
  type ClientMessageType,
  type CommandResult,
  type InterventionToolProjection,
  type ObserverRole,
} from '@terrarium/game-protocol/client';

import type { GameSessionClient } from '../../session';

export interface StudyCommandPort {
  getSnapshot: GameSessionClient['getSnapshot'];
  send: GameSessionClient['send'];
}

export interface InterventionSelection {
  readonly tool: InterventionToolProjection;
  readonly targetId?: string;
  readonly destinationCellId?: string;
}

export class StudyCommandRejectedError extends Error {
  constructor(readonly result: Extract<CommandResult, { readonly error: unknown }>) {
    super(result.error.message);
    this.name = 'StudyCommandRejectedError';
  }
}

function commandId(): string {
  return globalThis.crypto.randomUUID();
}

function interventionId(): string {
  return `intervention.client.${commandId()}`;
}

export class StudyCommandDispatcher {
  constructor(private readonly session: StudyCommandPort) {}

  selectRole(role: ObserverRole): Promise<void> {
    return this.send(CLIENT_MESSAGE_TYPES.SELECT_ROLE, { role });
  }

  setLobbyReady(ready: boolean): Promise<void> {
    return this.send(CLIENT_MESSAGE_TYPES.SET_LOBBY_READY, { ready });
  }

  createHypothesis(text: string, tags: readonly string[]): Promise<void> {
    return this.send(CLIENT_MESSAGE_TYPES.CREATE_HYPOTHESIS, { text, tags: [...tags] });
  }

  shareObservation(observationId: string): Promise<void> {
    return this.send(CLIENT_MESSAGE_TYPES.SHARE_OBSERVATION, { observationId });
  }

  proposeIntervention(selection: InterventionSelection): Promise<void> {
    const { tool } = selection;
    const snapshot = this.session.getSnapshot();
    if (snapshot.phase !== 'OBSERVING') {
      return Promise.reject(new TypeError('Interventions require the observing phase'));
    }
    if (snapshot.peerPresence !== 'ACTIVE' || snapshot.mySession.connection !== 'CONNECTED') {
      return Promise.reject(new TypeError('Interventions require both players to be present'));
    }
    if (snapshot.mySession.role !== tool.role) {
      return Promise.reject(new TypeError('The intervention tool does not belong to this role'));
    }
    if (tool.capacityCost > snapshot.mySession.capacityRemaining) {
      return Promise.reject(new TypeError('The intervention exceeds remaining capacity'));
    }
    const targetId = tool.target === 'WORLD' ? 'world' : selection.targetId;
    if (targetId === undefined) {
      return Promise.reject(new TypeError('The selected intervention requires an explicit target'));
    }
    if (
      tool.target !== 'WORLD' &&
      !tool.typeId.endsWith('.no-intervention') &&
      !tool.eligibleTargetIds.includes(targetId)
    ) {
      return Promise.reject(new TypeError('The selected intervention target is not eligible'));
    }

    if (tool.typeId === 'intervention.biological.relocate-cluster') {
      if (selection.destinationCellId === undefined) {
        return Promise.reject(new TypeError('Biological relocation requires a destination cell'));
      }
      return this.send(CLIENT_MESSAGE_TYPES.PROPOSE_INTERVENTION, {
        interventionId: interventionId(),
        typeId: tool.typeId,
        targetId,
        parameters: { destinationCellId: selection.destinationCellId },
      });
    }

    return this.send(CLIENT_MESSAGE_TYPES.PROPOSE_INTERVENTION, {
      interventionId: interventionId(),
      typeId: tool.typeId,
      targetId,
      parameters: {},
    });
  }

  cancelIntervention(interventionIdToCancel: string): Promise<void> {
    return this.send(CLIENT_MESSAGE_TYPES.CANCEL_INTERVENTION, {
      interventionId: interventionIdToCancel,
    });
  }

  setAdvanceReady(ready: boolean): Promise<void> {
    return this.send(CLIENT_MESSAGE_TYPES.SET_ADVANCE_READY, { ready });
  }

  completeWatch(playbackId: string): Promise<void> {
    return this.send(CLIENT_MESSAGE_TYPES.COMPLETE_WATCH, { playbackId });
  }

  setContinueReady(ready: boolean): Promise<void> {
    return this.send(CLIENT_MESSAGE_TYPES.SET_CONTINUE_READY, { ready });
  }

  private async send<TType extends ClientMessageType>(
    type: TType,
    payload: ClientCommandFor<TType>['payload'],
  ): Promise<void> {
    const command = {
      protocolVersion: PROTOCOL_VERSION,
      commandId: commandId(),
      expectedRevision: this.session.getSnapshot().revision,
      payload,
    } as ClientCommandFor<TType>;
    const result = await this.session.send(type, command);
    if ('error' in result) {
      throw new StudyCommandRejectedError(result);
    }
  }
}
