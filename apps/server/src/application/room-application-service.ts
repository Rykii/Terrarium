import type { CompiledContentBundle, RuntimeStudyDefinition } from '@terrarium/game-content';
import {
  type ClientCommand,
  type CommandAccepted,
  type CommandRejected,
  type InterventionProposalPayload,
  type ObserverRole,
  type ProtocolError,
  type ProtocolErrorCode,
  type RoomPhase,
  type SeatId,
  type SharedObservationProjection,
} from '@terrarium/game-protocol';
import {
  createSimulation,
  resolveDay,
  type AcceptedIntervention,
  type ResolveDayResult,
  type SignalId,
  type SimulationSeed,
  type SimulationState,
} from '@terrarium/simulation-core';

import {
  ProjectionBuilder,
  type HypothesisProjectionSource,
  type PendingInterventionProjectionSource,
  type ResolutionProjectionArtifacts,
  type RoomProjectionSource,
} from '../projections/index.js';

const INTERVENTION_CAPACITY_PER_DAY = 2;
const MAX_COMMAND_RESULTS_PER_SEAT = 256;

interface ProcessedCommand {
  readonly fingerprint: string;
  readonly response: CommandAccepted | CommandRejected;
}

interface ParticipantRecord {
  readonly seatId: SeatId;
  readonly sessionId: string;
  role: ObserverRole | 'UNASSIGNED';
  connection: 'CONNECTED' | 'RECONNECTING' | 'LEFT';
  lobbyReady: boolean;
  advanceReady: boolean;
  watchComplete: boolean;
  continueReady: boolean;
  capacityRemaining: number;
  readonly processedCommands: Map<string, ProcessedCommand>;
}

interface ApplicationModel {
  revision: number;
  phase: RoomPhase;
  peerPresence: 'ACTIVE' | 'PAUSED_PEER_ABSENT';
  worldRevision: number;
  simulationState: Readonly<SimulationState>;
  readonly participants: Map<SeatId, ParticipantRecord>;
  readonly pendingInterventions: Map<string, PendingInterventionProjectionSource>;
  readonly hypotheses: Map<string, HypothesisProjectionSource>;
  readonly sharedObservations: Map<string, SharedObservationProjection>;
  readonly observationSignalIds: Map<string, SignalId>;
  readonly sharedSignalIds: Set<SignalId>;
  readonly discoveredRelationshipIds: Set<string>;
  environmentalReadings: ResolutionProjectionArtifacts['environmentalReadings'];
  biologicalObservations: ResolutionProjectionArtifacts['biologicalObservations'];
  playbackId: string;
  playbackDay: number;
  playbackStatus: 'NONE' | 'READY' | 'PLAYING' | 'COMPLETE';
  playbackEvents: ResolutionProjectionArtifacts['playbackEvents'];
  hypothesisSequence: number;
  terminationReason?: 'OBSERVER_LEFT';
}

export interface AcceptedInterventionMappingInput {
  readonly seatId: SeatId;
  readonly proposal: InterventionProposalPayload;
  readonly definition: RuntimeStudyDefinition['interventions'][number];
}

export interface RoomApplicationServiceOptions {
  readonly bundle: CompiledContentBundle;
  readonly seed: SimulationSeed;
  readonly mapAcceptedInterventions: (
    interventions: readonly AcceptedInterventionMappingInput[],
  ) => readonly AcceptedIntervention[];
  readonly onSecondSeatRoleLocked?: () => boolean;
  readonly resolve?: (
    state: Readonly<SimulationState>,
    interventions: readonly AcceptedIntervention[],
  ) => ResolveDayResult;
}

export type CommandDispatchResult = Readonly<{
  accepted: boolean;
  response: CommandAccepted | CommandRejected;
  projection?: import('@terrarium/game-protocol').TerrariumRoomState;
  selectedRole?: ObserverRole;
}>;

export type SeatJoinResult = Readonly<{
  projection: import('@terrarium/game-protocol').TerrariumRoomState;
}>;

export type FinalLeaveResult = Readonly<{
  projection: import('@terrarium/game-protocol').TerrariumRoomState;
  releasedUnassignedSecondSeat: boolean;
  terminated: boolean;
}>;

class RoomCommandError extends Error {
  readonly error: ProtocolError;

  constructor(
    code: ProtocolErrorCode,
    message: string,
    retryable: boolean,
    details?: Readonly<Record<string, string | number | boolean>>,
  ) {
    super(message);
    this.name = 'RoomCommandError';
    this.error = {
      code,
      message,
      retryable,
      ...(details === undefined ? {} : { details }),
    };
  }
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function cloneParticipant(participant: ParticipantRecord): ParticipantRecord {
  return {
    seatId: participant.seatId,
    sessionId: participant.sessionId,
    role: participant.role,
    connection: participant.connection,
    lobbyReady: participant.lobbyReady,
    advanceReady: participant.advanceReady,
    watchComplete: participant.watchComplete,
    continueReady: participant.continueReady,
    capacityRemaining: participant.capacityRemaining,
    processedCommands: new Map(participant.processedCommands),
  };
}

function cloneModel(model: ApplicationModel): ApplicationModel {
  return {
    revision: model.revision,
    phase: model.phase,
    peerPresence: model.peerPresence,
    worldRevision: model.worldRevision,
    simulationState: model.simulationState,
    participants: new Map(
      [...model.participants].map(([seatId, participant]) => [
        seatId,
        cloneParticipant(participant),
      ]),
    ),
    pendingInterventions: new Map(model.pendingInterventions),
    hypotheses: new Map(model.hypotheses),
    sharedObservations: new Map(model.sharedObservations),
    observationSignalIds: new Map(model.observationSignalIds),
    sharedSignalIds: new Set(model.sharedSignalIds),
    discoveredRelationshipIds: new Set(model.discoveredRelationshipIds),
    environmentalReadings: model.environmentalReadings,
    biologicalObservations: model.biologicalObservations,
    playbackId: model.playbackId,
    playbackDay: model.playbackDay,
    playbackStatus: model.playbackStatus,
    playbackEvents: model.playbackEvents,
    hypothesisSequence: model.hypothesisSequence,
    ...(model.terminationReason === undefined
      ? {}
      : { terminationReason: model.terminationReason }),
  };
}

function commandFingerprint(command: ClientCommand): string {
  return JSON.stringify(command);
}

function rejection(commandId: string, revision: number, error: ProtocolError): CommandRejected {
  return { commandId, revision, error };
}

function allConnected(participants: ReadonlyMap<SeatId, ParticipantRecord>): boolean {
  return (
    participants.size === 2 &&
    [...participants.values()].every((participant) => participant.connection === 'CONNECTED')
  );
}

function participantRole(
  participant: ParticipantRecord,
  required = true,
): ObserverRole | undefined {
  if (participant.role === 'UNASSIGNED') {
    if (required) {
      throw new RoomCommandError(
        'NOT_AUTHORIZED',
        'Select an observer role before using this command.',
        false,
      );
    }
    return undefined;
  }
  return participant.role;
}

/** Owns authoritative state, authorization, idempotency and atomic command transactions. */
export class RoomApplicationService {
  readonly #bundle: CompiledContentBundle;
  readonly #runtimeStudy: RuntimeStudyDefinition;
  readonly #projectionBuilder: ProjectionBuilder;
  readonly #resolve: NonNullable<RoomApplicationServiceOptions['resolve']>;
  readonly #mapAcceptedInterventions: RoomApplicationServiceOptions['mapAcceptedInterventions'];
  readonly #onSecondSeatRoleLocked: () => boolean;
  readonly #visibleContentIds: ReadonlySet<string>;
  readonly #visibleInterventionIds: ReadonlySet<string>;
  #model: ApplicationModel;
  #projection: import('@terrarium/game-protocol').TerrariumRoomState;
  #blocked = false;

  constructor(options: RoomApplicationServiceOptions) {
    const runtimeStudy = options.bundle.runtime.studies[options.bundle.manifest.studyId];
    const playerStudy = options.bundle.player.studies[options.bundle.manifest.studyId];
    if (runtimeStudy === undefined || playerStudy === undefined) {
      throw new TypeError('Compiled content is missing its deployment Study.');
    }
    if (options.bundle.manifest.interventionCapacityPerRolePerDay !== 2) {
      throw new TypeError('The Vertical Slice requires exactly two intervention capacity per day.');
    }

    this.#bundle = options.bundle;
    this.#runtimeStudy = runtimeStudy;
    this.#projectionBuilder = new ProjectionBuilder(options.bundle);
    this.#resolve = options.resolve ?? resolveDay;
    this.#mapAcceptedInterventions = options.mapAcceptedInterventions;
    this.#onSecondSeatRoleLocked = options.onSecondSeatRoleLocked ?? (() => true);
    this.#visibleContentIds = new Set(playerStudy.roster.map((entry) => entry.entityContentId));
    this.#visibleInterventionIds = new Set(
      playerStudy.interventions.map((intervention) => intervention.id),
    );
    const simulationState = createSimulation(
      runtimeStudy.simulationContent,
      runtimeStudy.initialWorld,
      options.seed,
    );
    this.#model = {
      revision: 0,
      phase: 'WAITING',
      peerPresence: 'ACTIVE',
      worldRevision: 0,
      simulationState,
      participants: new Map(),
      pendingInterventions: new Map(),
      hypotheses: new Map(),
      sharedObservations: new Map(),
      observationSignalIds: new Map(),
      sharedSignalIds: new Set(),
      discoveredRelationshipIds: new Set(),
      environmentalReadings: [],
      biologicalObservations: [],
      playbackId: '',
      playbackDay: 0,
      playbackStatus: 'NONE',
      playbackEvents: [],
      hypothesisSequence: 0,
    };
    this.#projection = this.#buildProjection(this.#model);
  }

  get projection() {
    return this.#projection;
  }

  get phase(): RoomPhase {
    return this.#model.phase;
  }

  get playbackId(): string {
    return this.#model.playbackId;
  }

  roleForSeat(seatId: SeatId): ObserverRole | undefined {
    const role = this.#model.participants.get(seatId)?.role;
    return role === undefined || role === 'UNASSIGNED' ? undefined : role;
  }

  joinSeat(seatId: SeatId, sessionId: string): SeatJoinResult {
    if (this.#model.phase === 'COMPLETED' || this.#model.terminationReason !== undefined) {
      throw new RoomCommandError('ROOM_NOT_FOUND', 'This live experiment has ended.', false);
    }
    if (this.#model.participants.has(seatId)) {
      throw new RoomCommandError('ROOM_FULL', 'The reserved seat is already occupied.', false);
    }

    const draft = cloneModel(this.#model);
    draft.participants.set(seatId, {
      seatId,
      sessionId,
      role: 'UNASSIGNED',
      connection: 'CONNECTED',
      lobbyReady: false,
      advanceReady: false,
      watchComplete: false,
      continueReady: false,
      capacityRemaining: INTERVENTION_CAPACITY_PER_DAY,
      processedCommands: new Map(),
    });
    draft.peerPresence = 'ACTIVE';
    draft.revision += 1;
    const projection = this.#buildProjection(draft);
    this.#model = draft;
    this.#projection = projection;
    return { projection };
  }

  markDropped(seatId: SeatId, sessionId: string) {
    const participant = this.#authorizedParticipant(this.#model, seatId, sessionId);
    if (participant.connection !== 'CONNECTED') return this.#projection;
    const draft = cloneModel(this.#model);
    const draftParticipant = this.#participant(draft, seatId);
    draftParticipant.connection = 'RECONNECTING';
    draft.peerPresence = 'PAUSED_PEER_ABSENT';
    draft.revision += 1;
    const projection = this.#buildProjection(draft);
    this.#model = draft;
    this.#projection = projection;
    return projection;
  }

  markReconnected(seatId: SeatId, sessionId: string) {
    const participant = this.#authorizedParticipant(this.#model, seatId, sessionId);
    if (participant.connection === 'LEFT') {
      throw new RoomCommandError('NOT_AUTHORIZED', 'This seat can no longer reconnect.', false);
    }
    if (participant.connection === 'CONNECTED') return this.#projection;
    const draft = cloneModel(this.#model);
    this.#participant(draft, seatId).connection = 'CONNECTED';
    draft.peerPresence = [...draft.participants.values()].some(
      (candidate) => candidate.connection === 'RECONNECTING',
    )
      ? 'PAUSED_PEER_ABSENT'
      : 'ACTIVE';
    draft.revision += 1;
    const projection = this.#buildProjection(draft);
    this.#model = draft;
    this.#projection = projection;
    return projection;
  }

  finalLeave(seatId: SeatId, sessionId: string): FinalLeaveResult {
    const participant = this.#authorizedParticipant(this.#model, seatId, sessionId);
    const draft = cloneModel(this.#model);
    const alreadyCompleted = draft.phase === 'COMPLETED';
    const releasedUnassignedSecondSeat =
      seatId === 'SEAT_B' && participant.role === 'UNASSIGNED' && draft.phase === 'WAITING';

    if (releasedUnassignedSecondSeat) {
      draft.participants.delete(seatId);
      draft.peerPresence = 'ACTIVE';
    } else {
      this.#participant(draft, seatId).connection = 'LEFT';
      draft.phase = 'COMPLETED';
      draft.peerPresence = 'PAUSED_PEER_ABSENT';
      if (!alreadyCompleted) draft.terminationReason = 'OBSERVER_LEFT';
    }
    draft.revision += 1;

    const projection = this.#buildProjection(draft);
    this.#model = draft;
    this.#projection = projection;
    return {
      projection,
      releasedUnassignedSecondSeat,
      terminated: !releasedUnassignedSecondSeat,
    };
  }

  completeWatchAfterTimeout(playbackId: string) {
    if (this.#model.phase !== 'WATCHING' || this.#model.playbackId !== playbackId) {
      return undefined;
    }
    if (!allConnected(this.#model.participants)) return undefined;
    const draft = cloneModel(this.#model);
    draft.phase = 'REFLECTING';
    draft.playbackStatus = 'COMPLETE';
    draft.revision += 1;
    const projection = this.#buildProjection(draft);
    this.#model = draft;
    this.#projection = projection;
    return projection;
  }

  execute(seatId: SeatId, input: ClientCommand): CommandDispatchResult {
    const participant = this.#model.participants.get(seatId);
    const commandId = input.command.commandId;
    if (participant === undefined || participant.connection !== 'CONNECTED') {
      return {
        accepted: false,
        response: rejection(
          commandId,
          this.#model.revision,
          new RoomCommandError(
            'NOT_AUTHORIZED',
            'The command is not authorized for this seat.',
            false,
          ).error,
        ),
      };
    }

    const fingerprint = commandFingerprint(input);
    const processed = participant.processedCommands.get(commandId);
    if (processed !== undefined) {
      if (processed.fingerprint === fingerprint) {
        return {
          accepted: !('error' in processed.response),
          response: processed.response,
        };
      }
      return {
        accepted: false,
        response: rejection(
          commandId,
          this.#model.revision,
          new RoomCommandError(
            'COMMAND_ID_REUSED',
            'The command ID was already used for a different command.',
            false,
          ).error,
        ),
      };
    }

    if (this.#blocked) {
      return this.#cacheRejected(
        seatId,
        commandId,
        fingerprint,
        new RoomCommandError(
          'INTERNAL_ERROR',
          'The room is paused after a resolution failure.',
          false,
        ),
      );
    }
    if (this.#model.peerPresence !== 'ACTIVE') {
      return this.#cacheRejected(
        seatId,
        commandId,
        fingerprint,
        new RoomCommandError(
          'PEER_ABSENT',
          'Commands are paused while an observer reconnects.',
          true,
        ),
      );
    }

    try {
      const draft = cloneModel(this.#model);
      const selectedRole = this.#applyCommand(draft, seatId, input);
      const changed = this.#modelChanged(this.#model, draft);
      if (changed) draft.revision += 1;
      const response: CommandAccepted = { commandId, revision: draft.revision };
      this.#rememberResult(draft, seatId, commandId, fingerprint, response);
      const projection = changed ? this.#buildProjection(draft) : undefined;

      if (selectedRole !== undefined && seatId === 'SEAT_B' && !this.#onSecondSeatRoleLocked()) {
        throw new RoomCommandError(
          'INTERNAL_ERROR',
          'The reserved seat could not be locked.',
          false,
        );
      }

      this.#model = draft;
      if (projection !== undefined) this.#projection = projection;
      return {
        accepted: true,
        response,
        ...(projection === undefined ? {} : { projection }),
        ...(selectedRole === undefined ? {} : { selectedRole }),
      };
    } catch (error) {
      if (!(error instanceof RoomCommandError) || error.error.code === 'INTERNAL_ERROR') {
        this.#blocked = true;
      }
      return this.#cacheRejected(
        seatId,
        commandId,
        fingerprint,
        error instanceof RoomCommandError
          ? error
          : new RoomCommandError(
              'INTERNAL_ERROR',
              'The command could not be completed safely.',
              false,
            ),
      );
    }
  }

  #applyCommand(draft: ApplicationModel, seatId: SeatId, input: ClientCommand) {
    const participant = this.#participant(draft, seatId);
    switch (input.type) {
      case 'session.role.select': {
        this.#assertPhase(draft, 'WAITING');
        if (participant.role !== 'UNASSIGNED') {
          throw new RoomCommandError('ROLE_LOCKED', 'The observer role is already locked.', false);
        }
        if (
          [...draft.participants.values()].some(
            (candidate) =>
              candidate.seatId !== seatId && candidate.role === input.command.payload.role,
          )
        ) {
          throw new RoomCommandError('ROLE_TAKEN', 'That observer role is already taken.', false);
        }
        this.#assertRevision(draft, input.command.expectedRevision);
        participant.role = input.command.payload.role;
        return participant.role;
      }
      case 'session.ready.set': {
        this.#assertPhase(draft, 'WAITING');
        this.#assertRevision(draft, input.command.expectedRevision);
        participantRole(participant);
        participant.lobbyReady = input.command.payload.ready;
        if (
          allConnected(draft.participants) &&
          [...draft.participants.values()].every(
            (candidate) => candidate.role !== 'UNASSIGNED' && candidate.lobbyReady,
          )
        ) {
          draft.phase = 'OBSERVING';
          for (const candidate of draft.participants.values()) {
            candidate.capacityRemaining = INTERVENTION_CAPACITY_PER_DAY;
            candidate.advanceReady = false;
          }
        }
        return undefined;
      }
      case 'notebook.hypothesis.create': {
        this.#assertOneOfPhases(draft, ['OBSERVING', 'REFLECTING']);
        this.#assertRevision(draft, input.command.expectedRevision);
        participantRole(participant);
        draft.hypothesisSequence += 1;
        const hypothesisId = `hypothesis.day-${draft.simulationState.day}.${seatId.toLowerCase()}.${draft.hypothesisSequence}`;
        draft.hypotheses.set(hypothesisId, {
          hypothesisId,
          authorSeatId: seatId,
          text: input.command.payload.text,
          tags: input.command.payload.tags,
          createdDay: draft.simulationState.day,
          status: 'INSUFFICIENT',
        });
        this.#evaluateEvidence(draft);
        return undefined;
      }
      case 'notebook.observation.share': {
        this.#assertOneOfPhases(draft, ['OBSERVING', 'REFLECTING']);
        this.#assertRevision(draft, input.command.expectedRevision);
        const role = participantRole(participant);
        const source =
          role === 'ENVIRONMENTAL'
            ? draft.environmentalReadings.find(
                (reading) => reading.observationId === input.command.payload.observationId,
              )
            : draft.biologicalObservations.find(
                (observation) => observation.observationId === input.command.payload.observationId,
              );
        if (source === undefined) {
          throw new RoomCommandError(
            'CONTENT_NOT_VISIBLE',
            'The observation is not visible to this observer role.',
            false,
          );
        }
        const signalId = draft.observationSignalIds.get(source.observationId);
        if (signalId === undefined) {
          throw new TypeError('A visible observation is missing its internal evidence trace.');
        }
        draft.sharedObservations.set(source.observationId, {
          observationId: source.observationId,
          sharedBySeatId: seatId,
          day: source.day,
          kind: source.kind,
          trend: source.trend,
          text: source.text,
        });
        draft.sharedSignalIds.add(signalId);
        this.#evaluateEvidence(draft);
        return undefined;
      }
      case 'intervention.propose': {
        this.#assertPhase(draft, 'OBSERVING');
        this.#assertRevision(draft, input.command.expectedRevision);
        const role = participantRole(participant);
        const definition = this.#runtimeStudy.interventions.find(
          (candidate) => candidate.id === input.command.payload.typeId,
        );
        if (
          definition === undefined ||
          !this.#visibleInterventionIds.has(input.command.payload.typeId)
        ) {
          throw new RoomCommandError(
            'INTERVENTION_INVALID',
            'The intervention is not part of this Study.',
            false,
          );
        }
        if (definition.role !== role) {
          throw new RoomCommandError(
            'NOT_AUTHORIZED',
            'The intervention belongs to the other observer role.',
            false,
          );
        }
        this.#assertInterventionTarget(draft, input.command.payload, definition);
        const previous = draft.pendingInterventions.get(input.command.payload.interventionId);
        if (previous !== undefined && previous.authorSeatId !== seatId) {
          throw new RoomCommandError(
            'NOT_AUTHORIZED',
            'Only the intervention author can replace it.',
            false,
          );
        }
        const available = participant.capacityRemaining + (previous?.capacityCost ?? 0);
        if (definition.capacityCost > available) {
          throw new RoomCommandError(
            'CAPACITY_EXCEEDED',
            'This observer has no remaining intervention capacity.',
            false,
            { limit: INTERVENTION_CAPACITY_PER_DAY },
          );
        }
        participant.capacityRemaining = available - definition.capacityCost;
        draft.pendingInterventions.set(input.command.payload.interventionId, {
          authorSeatId: seatId,
          capacityCost: definition.capacityCost,
          proposal: input.command.payload,
        });
        return undefined;
      }
      case 'intervention.cancel': {
        this.#assertPhase(draft, 'OBSERVING');
        this.#assertRevision(draft, input.command.expectedRevision);
        participantRole(participant);
        const pending = draft.pendingInterventions.get(input.command.payload.interventionId);
        if (pending === undefined) {
          throw new RoomCommandError(
            'INTERVENTION_INVALID',
            'The pending intervention does not exist.',
            false,
          );
        }
        if (pending.authorSeatId !== seatId) {
          throw new RoomCommandError(
            'NOT_AUTHORIZED',
            'Only the intervention author can cancel it.',
            false,
          );
        }
        participant.capacityRemaining += pending.capacityCost;
        draft.pendingInterventions.delete(pending.proposal.interventionId);
        return undefined;
      }
      case 'day.advance.setReady': {
        this.#assertPhase(draft, 'OBSERVING');
        this.#assertRevision(draft, input.command.expectedRevision);
        participantRole(participant);
        participant.advanceReady = input.command.payload.ready;
        if (
          allConnected(draft.participants) &&
          [...draft.participants.values()].every((candidate) => candidate.advanceReady)
        ) {
          this.#resolveObservationDay(draft);
        }
        return undefined;
      }
      case 'watch.complete': {
        this.#assertPhase(draft, 'WATCHING');
        this.#assertRevision(draft, input.command.expectedRevision);
        participantRole(participant);
        if (input.command.payload.playbackId !== draft.playbackId) {
          throw new RoomCommandError(
            'INVALID_PAYLOAD',
            'The playback ID does not match the active playback.',
            false,
          );
        }
        participant.watchComplete = true;
        if (
          allConnected(draft.participants) &&
          [...draft.participants.values()].every((candidate) => candidate.watchComplete)
        ) {
          draft.phase = 'REFLECTING';
          draft.playbackStatus = 'COMPLETE';
        }
        return undefined;
      }
      case 'reflection.continue.setReady': {
        this.#assertPhase(draft, 'REFLECTING');
        this.#assertRevision(draft, input.command.expectedRevision);
        participantRole(participant);
        participant.continueReady = input.command.payload.ready;
        if (
          allConnected(draft.participants) &&
          [...draft.participants.values()].every((candidate) => candidate.continueReady)
        ) {
          if (draft.simulationState.studyEvaluation.terminal) {
            draft.phase = 'COMPLETED';
          } else {
            draft.phase = 'OBSERVING';
            draft.playbackId = '';
            draft.playbackDay = 0;
            draft.playbackStatus = 'NONE';
            draft.playbackEvents = [];
            for (const candidate of draft.participants.values()) {
              candidate.advanceReady = false;
              candidate.watchComplete = false;
              candidate.continueReady = false;
              candidate.capacityRemaining = INTERVENTION_CAPACITY_PER_DAY;
            }
          }
        }
        return undefined;
      }
    }
  }

  #resolveObservationDay(draft: ApplicationModel): void {
    draft.phase = 'RESOLVING';
    const mappingInputs = [...draft.pendingInterventions.values()]
      .sort(
        (left, right) =>
          compareText(left.authorSeatId, right.authorSeatId) ||
          compareText(left.proposal.interventionId, right.proposal.interventionId),
      )
      .map((pending) => {
        const definition = this.#runtimeStudy.interventions.find(
          (candidate) => candidate.id === pending.proposal.typeId,
        );
        if (definition === undefined) {
          throw new TypeError('Accepted intervention definition disappeared before resolution.');
        }
        return {
          seatId: pending.authorSeatId,
          proposal: pending.proposal,
          definition,
        };
      });
    const accepted = this.#mapAcceptedInterventions(mappingInputs);
    const result = this.#resolve(draft.simulationState, accepted);
    const artifacts = this.#projectionBuilder.buildResolutionArtifacts(result);

    draft.simulationState = result.state;
    draft.worldRevision += 1;
    draft.phase = 'WATCHING';
    draft.pendingInterventions.clear();
    draft.environmentalReadings = artifacts.environmentalReadings;
    draft.biologicalObservations = artifacts.biologicalObservations;
    draft.observationSignalIds.clear();
    for (const trace of artifacts.observationEvidenceTrace) {
      draft.observationSignalIds.set(trace.observationId, trace.signalId);
    }
    draft.playbackId = artifacts.playbackId;
    draft.playbackDay = artifacts.playbackDay;
    draft.playbackStatus = 'READY';
    draft.playbackEvents = artifacts.playbackEvents;
    for (const participant of draft.participants.values()) {
      participant.watchComplete = false;
      participant.continueReady = false;
    }
  }

  #evaluateEvidence(draft: ApplicationModel): void {
    for (const [hypothesisId, hypothesis] of draft.hypotheses) {
      let status = hypothesis.status;
      for (const rule of this.#runtimeStudy.evidenceRules) {
        if (!hypothesis.tags.includes(rule.hypothesisTag)) continue;
        const independentSignals = new Set(
          rule.signalIds.filter((signalId) => draft.sharedSignalIds.has(signalId)),
        );
        if (independentSignals.size < rule.minimumIndependentSignals) continue;
        status = rule.outcome;
        for (const abstractionId of rule.abstractionIds) {
          draft.discoveredRelationshipIds.add(abstractionId);
        }
      }
      if (status !== hypothesis.status) {
        draft.hypotheses.set(hypothesisId, { ...hypothesis, status });
      }
    }
  }

  #assertInterventionTarget(
    draft: ApplicationModel,
    proposal: InterventionProposalPayload,
    definition: RuntimeStudyDefinition['interventions'][number],
  ): void {
    const valid =
      (definition.target === 'WORLD' && proposal.targetId === 'world') ||
      (definition.target === 'HEX' &&
        draft.simulationState.world.cells.some((cell) => cell.cellId === proposal.targetId)) ||
      (definition.target === 'ORGANISM_GROUP' &&
        draft.simulationState.populations.some(
          (group) =>
            group.groupId === proposal.targetId && this.#visibleContentIds.has(group.contentId),
        ));
    const destinationCellId =
      'destinationCellId' in proposal.parameters &&
      typeof proposal.parameters.destinationCellId === 'string'
        ? proposal.parameters.destinationCellId
        : undefined;
    const destinationValid =
      destinationCellId === undefined ||
      draft.simulationState.world.cells.some((cell) => cell.cellId === destinationCellId);
    if (!valid || !destinationValid) {
      throw new RoomCommandError(
        'INTERVENTION_INVALID',
        'The intervention target is not eligible.',
        false,
      );
    }
  }

  #assertRevision(draft: ApplicationModel, expectedRevision: number): void {
    if (expectedRevision !== draft.revision) {
      throw new RoomCommandError(
        'STALE_REVISION',
        'The room projection changed before this command was applied.',
        true,
        { currentRevision: draft.revision },
      );
    }
  }

  #assertPhase(draft: ApplicationModel, phase: RoomPhase): void {
    if (draft.phase !== phase) {
      throw new RoomCommandError('WRONG_PHASE', 'The command is not valid in this phase.', false, {
        phase: draft.phase,
      });
    }
  }

  #assertOneOfPhases(draft: ApplicationModel, phases: readonly RoomPhase[]): void {
    if (!phases.includes(draft.phase)) {
      throw new RoomCommandError('WRONG_PHASE', 'The command is not valid in this phase.', false, {
        phase: draft.phase,
      });
    }
  }

  #participant(model: ApplicationModel, seatId: SeatId): ParticipantRecord {
    const participant = model.participants.get(seatId);
    if (participant === undefined) {
      throw new RoomCommandError('NOT_AUTHORIZED', 'The seat is not active.', false);
    }
    return participant;
  }

  #authorizedParticipant(model: ApplicationModel, seatId: SeatId, sessionId: string) {
    const participant = this.#participant(model, seatId);
    if (participant.sessionId !== sessionId) {
      throw new RoomCommandError('NOT_AUTHORIZED', 'The session does not own this seat.', false);
    }
    return participant;
  }

  #cacheRejected(
    seatId: SeatId,
    commandId: string,
    fingerprint: string,
    error: RoomCommandError,
  ): CommandDispatchResult {
    const response = rejection(commandId, this.#model.revision, error.error);
    this.#rememberResult(this.#model, seatId, commandId, fingerprint, response);
    return { accepted: false, response };
  }

  #rememberResult(
    model: ApplicationModel,
    seatId: SeatId,
    commandId: string,
    fingerprint: string,
    response: CommandAccepted | CommandRejected,
  ): void {
    const commands = this.#participant(model, seatId).processedCommands;
    commands.set(commandId, { fingerprint, response });
    while (commands.size > MAX_COMMAND_RESULTS_PER_SEAT) {
      const oldest = commands.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      commands.delete(oldest);
    }
  }

  #modelChanged(before: ApplicationModel, after: ApplicationModel): boolean {
    const beforeComparable = this.#projectionSource(before);
    const afterComparable = this.#projectionSource(after);
    return JSON.stringify(beforeComparable) !== JSON.stringify(afterComparable);
  }

  #projectionSource(model: ApplicationModel): RoomProjectionSource {
    return {
      contentHash: this.#bundle.manifest.contentHash,
      revision: model.revision,
      phase: model.phase,
      peerPresence: model.peerPresence,
      simulationState: model.simulationState,
      worldRevision: model.worldRevision,
      participants: [...model.participants.values()].map((participant) => ({
        seatId: participant.seatId,
        role: participant.role,
        connection: participant.connection,
        lobbyReady: participant.lobbyReady,
        advanceReady: participant.advanceReady,
        watchComplete: participant.watchComplete,
        continueReady: participant.continueReady,
        capacityRemaining: participant.capacityRemaining,
      })),
      pendingInterventions: [...model.pendingInterventions.values()],
      hypotheses: [...model.hypotheses.values()],
      sharedObservations: [...model.sharedObservations.values()],
      discoveredRelationshipIds: [...model.discoveredRelationshipIds],
      environmentalReadings: model.environmentalReadings,
      biologicalObservations: model.biologicalObservations,
      playbackId: model.playbackId,
      playbackDay: model.playbackDay,
      playbackStatus: model.playbackStatus,
      playbackEvents: model.playbackEvents,
      ...(model.terminationReason === undefined
        ? {}
        : { terminationReason: model.terminationReason }),
    };
  }

  #buildProjection(model: ApplicationModel) {
    return this.#projectionBuilder.build(this.#projectionSource(model));
  }
}

export function isAcceptedCommandResult(
  result: CommandAccepted | CommandRejected,
): result is CommandAccepted {
  return !('error' in result);
}
