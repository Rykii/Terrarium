import type {
  CompiledContentBundle,
  PlayerOrganismContent,
  RuntimeStudyDefinition,
} from '@terrarium/game-content';
import {
  BiologicalObservationSchema,
  EnvironmentalReadingSchema,
  HexCoordinateSchema,
  HypothesisProjectionSchema,
  InterventionProjectionSchema,
  InterventionToolProjectionSchema,
  NotebookProjectionSchema,
  OutcomeProjectionSchema,
  PlaybackEventSchema,
  PlaybackProjectionSchema,
  PlayerSessionProjectionSchema,
  PublicCellProjectionSchema,
  PublicWorldProjectionSchema,
  SharedObservationProjectionSchema,
  StudyEntityProjectionSchema,
  StudyProjectionSchema,
  StudySourceProjectionSchema,
  TerrariumRoomState,
  VisibleEntityGroupSchema,
  INTERVENTION_TYPE_IDS,
  STUDY_ID,
  assertEncodableRoomState,
  createTerrariumRoomState,
  type BiologicalObservation,
  type EnvironmentalReading,
  type EvidenceStatus,
  type InterventionProposalPayload,
  type ObserverRole,
  type PlaybackEvent,
  type RoomPhase,
  type SeatId,
  type SharedObservationProjection,
  type StudyOutcome,
} from '@terrarium/game-protocol';
import type {
  DomainEvent,
  ResolveDayResult,
  SignalId,
  SimulationState,
} from '@terrarium/simulation-core';

const WETNESS_BANDS = new Set(['DRY', 'DAMP', 'WET', 'FLOODED']);
const LIGHT_BANDS = new Set(['SHADED', 'MIXED', 'BRIGHT']);

type ParticipantProjectionSource = Readonly<{
  seatId: SeatId;
  role: ObserverRole | 'UNASSIGNED';
  connection: 'CONNECTED' | 'RECONNECTING' | 'LEFT';
  lobbyReady: boolean;
  advanceReady: boolean;
  watchComplete: boolean;
  continueReady: boolean;
  capacityRemaining: number;
}>;

export type PendingInterventionProjectionSource = Readonly<{
  authorSeatId: SeatId;
  capacityCost: number;
  proposal: InterventionProposalPayload;
}>;

export type HypothesisProjectionSource = Readonly<{
  hypothesisId: string;
  authorSeatId: SeatId;
  text: string;
  tags: readonly string[];
  createdDay: number;
  status: EvidenceStatus;
}>;

export type ObservationEvidenceTrace = Readonly<{
  observationId: string;
  signalId: SignalId;
}>;

export interface ResolutionProjectionArtifacts {
  readonly environmentalReadings: readonly EnvironmentalReading[];
  readonly biologicalObservations: readonly BiologicalObservation[];
  readonly observationEvidenceTrace: readonly ObservationEvidenceTrace[];
  readonly playbackEvents: readonly PlaybackEvent[];
  readonly playbackId: string;
  readonly playbackDay: number;
}

export interface RoomProjectionSource {
  readonly contentHash: string;
  readonly revision: number;
  readonly phase: RoomPhase;
  readonly peerPresence: 'ACTIVE' | 'PAUSED_PEER_ABSENT';
  readonly simulationState: Readonly<SimulationState>;
  readonly worldRevision: number;
  readonly participants: readonly ParticipantProjectionSource[];
  readonly pendingInterventions: readonly PendingInterventionProjectionSource[];
  readonly hypotheses: readonly HypothesisProjectionSource[];
  readonly sharedObservations: readonly SharedObservationProjection[];
  readonly discoveredRelationshipIds: readonly string[];
  readonly environmentalReadings: readonly EnvironmentalReading[];
  readonly biologicalObservations: readonly BiologicalObservation[];
  readonly playbackId: string;
  readonly playbackDay: number;
  readonly playbackStatus: 'NONE' | 'READY' | 'PLAYING' | 'COMPLETE';
  readonly playbackEvents: readonly PlaybackEvent[];
  readonly terminationReason?: 'OBSERVER_LEFT';
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function optionalAssign<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: T[K] | undefined,
): void {
  if (value !== undefined) {
    target[key] = value as T[K];
  }
}

function publicWetnessBand(state: Readonly<SimulationState>, cellId: string) {
  const cell = state.world.cells.find((candidate) => candidate.cellId === cellId);
  const value = cell?.environment.find((entry) =>
    /(?:water|wetness|moisture)/iu.test(entry.variableId),
  );
  return value !== undefined && WETNESS_BANDS.has(value.band)
    ? (value.band as 'DRY' | 'DAMP' | 'WET' | 'FLOODED')
    : 'DAMP';
}

function publicLightBand(state: Readonly<SimulationState>, cellId: string) {
  const cell = state.world.cells.find((candidate) => candidate.cellId === cellId);
  const value = cell?.environment.find((entry) => /light/iu.test(entry.variableId));
  return value !== undefined && LIGHT_BANDS.has(value.band)
    ? (value.band as 'SHADED' | 'MIXED' | 'BRIGHT')
    : 'MIXED';
}

function environmentalKind(signalId: string) {
  if (/soil|moisture/iu.test(signalId)) return 'SOIL_MOISTURE' as const;
  if (/temperature/iu.test(signalId)) return 'TEMPERATURE' as const;
  if (/light|shade/iu.test(signalId)) return 'LIGHT' as const;
  if (/fertility|nutrient/iu.test(signalId)) return 'FERTILITY' as const;
  if (/detrit|decompos/iu.test(signalId)) return 'DETRITUS' as const;
  if (/weather|rain|cloud/iu.test(signalId)) return 'WEATHER_TREND' as const;
  return 'WATER' as const;
}

function biologicalKind(signalId: string) {
  if (/feed/iu.test(signalId)) return 'FEEDING' as const;
  if (/breed|reproduc/iu.test(signalId)) return 'BREEDING' as const;
  if (/move|migration/iu.test(signalId)) return 'MOVEMENT' as const;
  if (/predat/iu.test(signalId)) return 'PREDATION_TRACE' as const;
  if (/stress/iu.test(signalId)) return 'STRESS' as const;
  if (/mortal|death/iu.test(signalId)) return 'MORTALITY' as const;
  if (/habitat/iu.test(signalId)) return 'HABITAT_PREFERENCE' as const;
  return 'POPULATION_TREND' as const;
}

function readableToken(value: string): string {
  return value.toLowerCase().replaceAll('_', ' ');
}

// Observation templates live in the runtime bundle, not the compiler's player
// projection. Only enum signals/trends may cross this boundary; report text is
// composed from server-owned wording and player-approved entity labels.
function environmentalReportText(kind: string, trend: string): string {
  return `Environmental ${readableToken(kind)} pattern is ${readableToken(trend)}.`;
}

function biologicalReportText(commonName: string | undefined, kind: string, trend: string): string {
  const subject = commonName ?? 'Biological activity';
  return `${subject} shows a ${readableToken(trend)} ${readableToken(kind)}.`;
}

function magnitudeBand(magnitude: number): 'SUBTLE' | 'VISIBLE' | 'MAJOR' {
  if (magnitude >= 1_000) return 'MAJOR';
  if (magnitude >= 100) return 'VISIBLE';
  return 'SUBTLE';
}

function outcomeSummary(outcome: StudyOutcome): string {
  switch (outcome) {
    case 'STABLE':
      return 'The observed ecosystem remained stable.';
    case 'RECOVERING':
      return 'The observed ecosystem showed signs of recovery.';
    case 'DECLINING':
      return 'The observed ecosystem continued to decline.';
    case 'COLLAPSED':
      return 'The observed ecosystem collapsed during the study.';
    case 'INCONCLUSIVE':
      return 'The observation period ended without a conclusive outcome.';
  }
}

/** Builds the only client-visible state from validated player content and authoritative core state. */
export class ProjectionBuilder {
  readonly #bundle: CompiledContentBundle;
  readonly #runtimeStudy: RuntimeStudyDefinition;
  readonly #visibleContentIds: ReadonlySet<string>;

  constructor(bundle: CompiledContentBundle) {
    const runtimeStudy = bundle.runtime.studies[bundle.manifest.studyId];
    const playerStudy = bundle.player.studies[bundle.manifest.studyId];
    if (runtimeStudy === undefined || playerStudy === undefined) {
      throw new TypeError('Compiled content is missing its deployment Study.');
    }
    if (
      bundle.manifest.contentHash !== runtimeStudy.simulationContent.contentHash ||
      bundle.manifest.engineContractVersion !== runtimeStudy.simulationContent.engineContractVersion
    ) {
      throw new TypeError('Compiled content and simulation contracts do not match.');
    }
    if (playerStudy.studyId !== STUDY_ID) {
      throw new TypeError('Player Study does not match the protocol Study contract.');
    }

    const supportedInterventionIds = new Set<string>(INTERVENTION_TYPE_IDS);
    if (
      playerStudy.interventions.some(
        (intervention) => !supportedInterventionIds.has(intervention.id),
      )
    ) {
      throw new TypeError('Player Study exposes an intervention outside the protocol contract.');
    }

    for (const rosterEntry of playerStudy.roster) {
      const organism = bundle.player.organisms[rosterEntry.entityContentId];
      if (organism === undefined) {
        throw new TypeError('Player Study roster references missing player content.');
      }
      if (organism.entityKind === 'functional_group' && organism.scientificName !== undefined) {
        throw new TypeError('Functional-group player content must not expose a scientific name.');
      }
    }

    this.#bundle = bundle;
    this.#runtimeStudy = runtimeStudy;
    this.#visibleContentIds = new Set(playerStudy.roster.map((entry) => entry.entityContentId));
  }

  build(source: RoomProjectionSource): TerrariumRoomState {
    if (source.contentHash !== this.#bundle.manifest.contentHash) {
      throw new TypeError('Projection source content hash does not match the deployment bundle.');
    }

    const state = createTerrariumRoomState();
    state.contentHash = source.contentHash;
    state.revision = source.revision;
    state.phase = source.phase;
    state.peerPresence = source.peerPresence;
    state.day = source.simulationState.day;
    state.study = this.#buildStudy(source.simulationState);
    state.publicWorld = this.#buildPublicWorld(source);
    state.notebook = this.#buildNotebook(source);
    state.playback = this.#buildPlayback(source);
    state.outcome = this.#buildOutcome(source);

    for (const participant of [...source.participants].sort((left, right) =>
      compareText(left.seatId, right.seatId),
    )) {
      state.participants.set(
        participant.seatId,
        new PlayerSessionProjectionSchema().assign({ ...participant }),
      );
    }

    for (const pending of [...source.pendingInterventions].sort((left, right) =>
      compareText(left.proposal.interventionId, right.proposal.interventionId),
    )) {
      state.pendingInterventions.set(
        pending.proposal.interventionId,
        new InterventionProjectionSchema().assign({
          interventionId: pending.proposal.interventionId,
          typeId: pending.proposal.typeId,
          targetId: pending.proposal.targetId,
          authorSeatId: pending.authorSeatId,
          capacityCost: pending.capacityCost,
        }),
      );
    }

    const environmentalPrivate = state.environmentalPrivate;
    const biologicalPrivate = state.biologicalPrivate;
    if (environmentalPrivate === undefined || biologicalPrivate === undefined) {
      throw new TypeError('Server projection is missing its private roots.');
    }
    environmentalPrivate.reportRevision = source.worldRevision;
    environmentalPrivate.readings.push(
      ...source.environmentalReadings.map((reading) => {
        const schema = new EnvironmentalReadingSchema().assign({
          observationId: reading.observationId,
          day: reading.day,
          kind: reading.kind,
          band: reading.band,
          trend: reading.trend,
          text: reading.text,
        });
        optionalAssign(schema, 'cellId', reading.cellId);
        return schema;
      }),
    );
    biologicalPrivate.reportRevision = source.worldRevision;
    biologicalPrivate.observations.push(
      ...source.biologicalObservations.map((observation) => {
        const schema = new BiologicalObservationSchema().assign({
          observationId: observation.observationId,
          day: observation.day,
          kind: observation.kind,
          trend: observation.trend,
          text: observation.text,
        });
        optionalAssign(schema, 'cellId', observation.cellId);
        optionalAssign(schema, 'contentId', observation.contentId);
        return schema;
      }),
    );

    assertEncodableRoomState(state);
    return state;
  }

  buildResolutionArtifacts(result: ResolveDayResult): ResolutionProjectionArtifacts {
    const environmentalReadings: EnvironmentalReading[] = [];
    const biologicalObservations: BiologicalObservation[] = [];
    const observationEvidenceTrace: ObservationEvidenceTrace[] = [];
    const templatesBySignalId = new Map(
      this.#runtimeStudy.observationTemplates.map((template) => [template.signalId, template]),
    );
    const groupContentIds = new Map<string, string>(
      result.state.populations.map((group) => [group.groupId, group.contentId]),
    );
    const cellIds = new Set<string>(result.state.world.cells.map((cell) => cell.cellId));

    for (const event of result.events) {
      if (event.kind !== 'OBSERVATION_CANDIDATE' || event.visibility !== 'ROLE_CANDIDATE') continue;
      const template = templatesBySignalId.get(event.payload.signalId);
      if (template === undefined || template.role !== event.payload.role) continue;
      const cellId =
        event.payload.cellId !== undefined && cellIds.has(event.payload.cellId)
          ? event.payload.cellId
          : undefined;

      if (event.payload.role === 'ENVIRONMENTAL') {
        const kind = environmentalKind(event.payload.signalId);
        const cell =
          cellId === undefined
            ? undefined
            : result.state.world.cells.find((candidate) => candidate.cellId === cellId);
        const band =
          cell?.environment.find((entry) => {
            if (kind === 'LIGHT') return /light/iu.test(entry.variableId);
            if (kind === 'TEMPERATURE') return /temperature/iu.test(entry.variableId);
            if (kind === 'FERTILITY') return /fertility|nutrient/iu.test(entry.variableId);
            if (kind === 'DETRITUS') return /detrit|decompos/iu.test(entry.variableId);
            return /water|wetness|moisture/iu.test(entry.variableId);
          })?.band ?? 'OBSERVED';
        environmentalReadings.push({
          observationId: event.eventId,
          day: event.day,
          ...(cellId === undefined ? {} : { cellId }),
          kind,
          band,
          trend: template.presentation.trend,
          text: environmentalReportText(kind, template.presentation.trend),
        });
      } else {
        const subjectId = event.payload.subjectId;
        const contentId =
          subjectId === undefined
            ? undefined
            : (groupContentIds.get(subjectId) ??
              (this.#visibleContentIds.has(subjectId) ? subjectId : undefined));
        biologicalObservations.push({
          observationId: event.eventId,
          day: event.day,
          ...(cellId === undefined ? {} : { cellId }),
          ...(contentId === undefined ? {} : { contentId }),
          kind: biologicalKind(event.payload.signalId),
          trend: template.presentation.trend,
          text: biologicalReportText(
            contentId === undefined
              ? undefined
              : this.#bundle.player.organisms[contentId]?.commonName,
            biologicalKind(event.payload.signalId),
            template.presentation.trend,
          ),
        });
      }
      observationEvidenceTrace.push({
        observationId: event.eventId,
        signalId: event.payload.signalId,
      });
    }

    const playbackEvents = result.events
      .filter((event) => event.visibility === 'PUBLIC_CANDIDATE')
      .map((event) => this.#playbackEvent(event, result.state))
      .filter((event): event is PlaybackEvent => event !== undefined)
      .sort(
        (left, right) => left.ordinal - right.ordinal || compareText(left.eventId, right.eventId),
      );
    const playbackDay = result.events[0]?.day ?? Math.max(1, result.state.day - 1);

    return Object.freeze({
      environmentalReadings: Object.freeze(environmentalReadings),
      biologicalObservations: Object.freeze(biologicalObservations),
      observationEvidenceTrace: Object.freeze(observationEvidenceTrace),
      playbackEvents: Object.freeze(playbackEvents),
      playbackId: `playback.day.${playbackDay}`,
      playbackDay,
    });
  }

  #buildStudy(simulationState: Readonly<SimulationState>): StudyProjectionSchema {
    const playerStudy = this.#bundle.player.studies[this.#bundle.manifest.studyId];
    if (playerStudy === undefined) throw new TypeError('Player Study is missing.');
    const study = new StudyProjectionSchema().assign({
      studyId: STUDY_ID,
      title: playerStudy.title,
      researchQuestion: playerStudy.researchQuestion,
      observationPeriodDays: playerStudy.observationPeriodDays,
    });
    const visibleSourceIds = new Set<string>();

    for (const rosterEntry of playerStudy.roster) {
      const organism = this.#bundle.player.organisms[rosterEntry.entityContentId];
      if (organism === undefined) throw new TypeError('Player roster entity is missing.');
      study.entityCatalog.set(organism.contentId, this.#buildEntity(organism));
      organism.sourceIds.forEach((sourceId) => visibleSourceIds.add(sourceId));
    }

    for (const sourceId of [...visibleSourceIds].sort(compareText)) {
      const source = this.#bundle.player.sources[sourceId];
      if (source === undefined) throw new TypeError('Player entity references a missing source.');
      const schema = new StudySourceProjectionSchema().assign({
        sourceId: source.sourceId,
        title: source.title,
        year: source.year,
      });
      optionalAssign(schema, 'locatorUrl', source.locatorUrl);
      study.sources.set(source.sourceId, schema);
    }

    const cellIds = simulationState.world.cells.map((cell) => cell.cellId).sort(compareText);
    const groupIds = simulationState.populations
      .filter((group) => this.#visibleContentIds.has(group.contentId))
      .map((group) => group.groupId)
      .sort(compareText);
    for (const intervention of playerStudy.interventions) {
      const tool = new InterventionToolProjectionSchema().assign({
        typeId: intervention.id as InterventionToolProjectionSchema['typeId'],
        role: intervention.role,
        target: intervention.target,
        capacityCost: intervention.capacityCost,
        playerText: intervention.playerText,
      });
      tool.eligibleTargetIds.push(
        ...(intervention.target === 'WORLD'
          ? ['world']
          : intervention.target === 'HEX'
            ? cellIds
            : groupIds),
      );
      study.interventionCatalog.set(tool.typeId, tool);
    }

    return study;
  }

  #buildEntity(organism: PlayerOrganismContent): StudyEntityProjectionSchema {
    const entity = new StudyEntityProjectionSchema().assign({
      contentId: organism.contentId,
      entityKind: organism.entityKind,
      commonName: organism.commonName,
      shortDescription: organism.facts[0]?.text ?? organism.commonName,
    });
    optionalAssign(entity, 'scientificName', organism.scientificName);
    entity.sourceIds.push(...organism.sourceIds);
    return entity;
  }

  #buildPublicWorld(source: RoomProjectionSource): PublicWorldProjectionSchema {
    const world = new PublicWorldProjectionSchema().assign({
      worldRevision: source.worldRevision,
      weather: 'CLEAR',
      timeBand: 'DAY',
    });
    const groupsByCell = new Map<string, Array<{ groupId: string; contentId: string }>>();
    for (const group of source.simulationState.populations) {
      if (!this.#visibleContentIds.has(group.contentId)) continue;
      const groups = groupsByCell.get(group.cellId) ?? [];
      groups.push({ groupId: group.groupId, contentId: group.contentId });
      groupsByCell.set(group.cellId, groups);
    }
    const cuesByCell = new Map<string, string[]>();
    for (const event of source.playbackEvents) {
      const cellId = event.toCellId ?? event.fromCellId;
      if (cellId === undefined) continue;
      const cues = cuesByCell.get(cellId) ?? [];
      cues.push(event.cue);
      cuesByCell.set(cellId, cues);
    }

    for (const cell of source.simulationState.world.cells) {
      const projected = new PublicCellProjectionSchema().assign({
        coordinate: new HexCoordinateSchema().assign({ ...cell.coordinate }),
        terrain: cell.terrain,
        wetnessBand: publicWetnessBand(source.simulationState, cell.cellId),
        lightBand: publicLightBand(source.simulationState, cell.cellId),
      });
      projected.visibleEntityGroups.push(
        ...(groupsByCell.get(cell.cellId) ?? [])
          .sort((left, right) => compareText(left.groupId, right.groupId))
          .map((group) => new VisibleEntityGroupSchema().assign(group)),
      );
      projected.publicCues.push(
        ...[...new Set(cuesByCell.get(cell.cellId) ?? [])].sort(compareText),
      );
      world.cells.set(cell.cellId, projected);
    }
    return world;
  }

  #buildNotebook(source: RoomProjectionSource): NotebookProjectionSchema {
    const notebook = new NotebookProjectionSchema();
    for (const hypothesis of [...source.hypotheses].sort((left, right) =>
      compareText(left.hypothesisId, right.hypothesisId),
    )) {
      const schema = new HypothesisProjectionSchema().assign({
        hypothesisId: hypothesis.hypothesisId,
        authorSeatId: hypothesis.authorSeatId,
        text: hypothesis.text,
        createdDay: hypothesis.createdDay,
        status: hypothesis.status,
      });
      schema.tags.push(...hypothesis.tags);
      notebook.hypotheses.set(hypothesis.hypothesisId, schema);
    }
    for (const observation of [...source.sharedObservations].sort((left, right) =>
      compareText(left.observationId, right.observationId),
    )) {
      notebook.sharedObservations.set(
        observation.observationId,
        new SharedObservationProjectionSchema().assign({ ...observation }),
      );
    }
    notebook.discoveredRelationshipIds.push(
      ...[...source.discoveredRelationshipIds].sort(compareText),
    );
    return notebook;
  }

  #buildPlayback(source: RoomProjectionSource): PlaybackProjectionSchema {
    const playback = new PlaybackProjectionSchema().assign({
      playbackId: source.playbackId,
      day: source.playbackDay,
      status: source.playbackStatus,
    });
    playback.events.push(
      ...source.playbackEvents.map((event) => {
        const schema = new PlaybackEventSchema().assign({
          eventId: event.eventId,
          ordinal: event.ordinal,
          cue: event.cue,
        });
        optionalAssign(schema, 'actorGroupId', event.actorGroupId);
        optionalAssign(schema, 'targetGroupId', event.targetGroupId);
        optionalAssign(schema, 'actorContentId', event.actorContentId);
        optionalAssign(schema, 'targetContentId', event.targetContentId);
        optionalAssign(schema, 'fromCellId', event.fromCellId);
        optionalAssign(schema, 'toCellId', event.toCellId);
        optionalAssign(schema, 'magnitudeBand', event.magnitudeBand);
        return schema;
      }),
    );
    return playback;
  }

  #buildOutcome(source: RoomProjectionSource): OutcomeProjectionSchema {
    if (source.phase !== 'COMPLETED') return new OutcomeProjectionSchema();
    const evaluation = source.simulationState.studyEvaluation;
    const outcome = new OutcomeProjectionSchema().assign({
      status: 'FINAL',
      outcome: evaluation.outcome,
      summary:
        source.terminationReason === 'OBSERVER_LEFT'
          ? 'The live experiment ended after an observer left.'
          : outcomeSummary(evaluation.outcome),
    });
    outcome.reasonIds.push(
      ...(source.terminationReason === 'OBSERVER_LEFT'
        ? ['reason.session.observer-left']
        : evaluation.reasonIds),
    );
    if (source.terminationReason !== 'OBSERVER_LEFT') {
      outcome.abstractionIds.push(...[...source.discoveredRelationshipIds].sort(compareText));
      const playerStudy = this.#bundle.player.studies[this.#bundle.manifest.studyId];
      const sourceIds = new Set(
        playerStudy?.roster.flatMap(
          (entry) => this.#bundle.player.organisms[entry.entityContentId]?.sourceIds ?? [],
        ) ?? [],
      );
      outcome.sourceIds.push(...[...sourceIds].sort(compareText));
    }
    return outcome;
  }

  #playbackEvent(event: DomainEvent, state: Readonly<SimulationState>): PlaybackEvent | undefined {
    const groupById = new Map<string, (typeof state.populations)[number]>(
      state.populations.map((group) => [group.groupId, group]),
    );
    const base = { eventId: event.eventId, ordinal: event.ordinal } as const;
    const visibleGroup = (groupId: string) => {
      const group = groupById.get(groupId);
      return group !== undefined && this.#visibleContentIds.has(group.contentId)
        ? group
        : undefined;
    };

    switch (event.kind) {
      case 'ENVIRONMENT_CHANGED':
        return { ...base, cue: 'WATER_CHANGED', toCellId: event.payload.cellId };
      case 'ORGANISM_MOVED': {
        const actor = visibleGroup(event.payload.groupId);
        if (actor === undefined) return undefined;
        return {
          ...base,
          cue: 'ENTITY_MOVED',
          actorGroupId: actor.groupId,
          actorContentId: actor.contentId,
          fromCellId: event.payload.fromCellId,
          toCellId: event.payload.toCellId,
        };
      }
      case 'FEEDING_OCCURRED':
      case 'PREDATION_OCCURRED': {
        const actor = visibleGroup(event.payload.actorGroupId);
        const target = visibleGroup(event.payload.targetGroupId);
        if (actor === undefined || target === undefined) return undefined;
        return {
          ...base,
          cue: event.kind === 'FEEDING_OCCURRED' ? 'FEEDING' : 'PREDATION',
          actorGroupId: actor.groupId,
          targetGroupId: target.groupId,
          actorContentId: actor.contentId,
          targetContentId: target.contentId,
          toCellId: event.payload.cellId,
          magnitudeBand: magnitudeBand(event.payload.magnitude),
        };
      }
      case 'STRESS_CHANGED': {
        const actor = visibleGroup(event.payload.groupId);
        if (actor === undefined) return undefined;
        return {
          ...base,
          cue: 'STRESS',
          actorGroupId: actor.groupId,
          actorContentId: actor.contentId,
          toCellId: actor.cellId,
        };
      }
      case 'REPRODUCTION_OCCURRED':
      case 'MORTALITY_OCCURRED': {
        const actor = visibleGroup(event.payload.groupId);
        if (actor === undefined) return undefined;
        return {
          ...base,
          cue: event.kind === 'REPRODUCTION_OCCURRED' ? 'BREEDING' : 'MORTALITY',
          actorGroupId: actor.groupId,
          actorContentId: actor.contentId,
          toCellId: event.payload.cellId,
          magnitudeBand: magnitudeBand(event.payload.magnitude),
        };
      }
      case 'VEGETATION_CHANGED':
        if (!this.#visibleContentIds.has(event.payload.contentId)) return undefined;
        return {
          ...base,
          cue: 'VEGETATION_CHANGED',
          actorContentId: event.payload.contentId,
          toCellId: event.payload.cellId,
        };
      case 'DECOMPOSITION_OCCURRED':
      case 'STUDY_EVALUATED':
      case 'OBSERVATION_CANDIDATE':
      case 'EVIDENCE_EVALUATED':
        return undefined;
    }
  }
}

/**
 * Commits a fully validated candidate between Colyseus patch ticks while
 * retaining the root object and its already-bound StateViews.
 */
export function commitProjection(target: TerrariumRoomState, candidate: TerrariumRoomState): void {
  assertEncodableRoomState(candidate);
  target.protocolVersion = candidate.protocolVersion;
  target.contentHash = candidate.contentHash;
  target.engineContractVersion = candidate.engineContractVersion;
  target.revision = candidate.revision;
  target.phase = candidate.phase;
  target.peerPresence = candidate.peerPresence;
  target.day = candidate.day;
  target.study = candidate.study;
  target.participants = candidate.participants;
  target.publicWorld = candidate.publicWorld;
  target.pendingInterventions = candidate.pendingInterventions;
  target.notebook = candidate.notebook;
  target.playback = candidate.playback;
  target.outcome = candidate.outcome;

  const targetEnvironmental = target.environmentalPrivate;
  const candidateEnvironmental = candidate.environmentalPrivate;
  const targetBiological = target.biologicalPrivate;
  const candidateBiological = candidate.biologicalPrivate;
  if (
    targetEnvironmental === undefined ||
    candidateEnvironmental === undefined ||
    targetBiological === undefined ||
    candidateBiological === undefined
  ) {
    throw new TypeError('A server projection commit requires both private roots.');
  }
  targetEnvironmental.reportRevision = candidateEnvironmental.reportRevision;
  targetEnvironmental.readings.clear();
  targetEnvironmental.readings.push(...candidateEnvironmental.readings);
  targetBiological.reportRevision = candidateBiological.reportRevision;
  targetBiological.observations.clear();
  targetBiological.observations.push(...candidateBiological.observations);
}
