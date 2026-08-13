import {
  type BiologicalPrivateProjection,
  type ClientProjection,
  type EnvironmentalPrivateProjection,
  type HypothesisProjection,
  type ImmutablePublicWorld,
  type NotebookProjection,
  type PlaybackEvent,
  type PlaybackProjection,
  type PlayerSessionProjection,
  type PublicCellProjection,
  type SeatId,
  type SharedObservationProjection,
  type TerrariumRoomStateProjection,
} from '@terrarium/game-protocol/client';

class ImmutableMap<K, V> implements ReadonlyMap<K, V> {
  readonly #values: Map<K, V>;

  constructor(entries: Iterable<readonly [K, V]>) {
    this.#values = new Map(entries);
    Object.freeze(this);
  }

  get size(): number {
    return this.#values.size;
  }

  get(key: K): V | undefined {
    return this.#values.get(key);
  }

  has(key: K): boolean {
    return this.#values.has(key);
  }

  entries(): MapIterator<[K, V]> {
    return this.#values.entries();
  }

  keys(): MapIterator<K> {
    return this.#values.keys();
  }

  values(): MapIterator<V> {
    return this.#values.values();
  }

  forEach(callbackfn: (value: V, key: K, map: ReadonlyMap<K, V>) => void, thisArg?: unknown): void {
    this.#values.forEach((value, key) => callbackfn.call(thisArg, value, key, this));
  }

  [Symbol.iterator](): MapIterator<[K, V]> {
    return this.entries();
  }
}

export class MissingPlayerSessionError extends Error {
  constructor(seatId: SeatId) {
    super(`The visible room projection does not contain session ${seatId}`);
    this.name = 'MissingPlayerSessionError';
  }
}

function immutableArray<T>(values: Iterable<T>): readonly T[] {
  return Object.freeze(Array.from(values));
}

function immutableMap<K, V>(entries: Iterable<readonly [K, V]>): ReadonlyMap<K, V> {
  return new ImmutableMap(entries);
}

function mapPlayerSession(session: PlayerSessionProjection): PlayerSessionProjection {
  return Object.freeze({
    seatId: session.seatId,
    role: session.role,
    connection: session.connection,
    lobbyReady: session.lobbyReady,
    advanceReady: session.advanceReady,
    watchComplete: session.watchComplete,
    continueReady: session.continueReady,
    capacityRemaining: session.capacityRemaining,
  });
}

function mapPublicWorld(state: TerrariumRoomStateProjection): ImmutablePublicWorld {
  const cells: Array<readonly [string, PublicCellProjection]> = [];
  state.publicWorld.cells.forEach((cell, cellId) => {
    cells.push([
      cellId,
      Object.freeze({
        terrain: cell.terrain,
        wetnessBand: cell.wetnessBand,
        lightBand: cell.lightBand,
        visibleEntityGroups: immutableArray(
          cell.visibleEntityGroups.map((group) => Object.freeze({ contentId: group.contentId })),
        ),
        publicCues: immutableArray(cell.publicCues),
      }),
    ]);
  });

  return Object.freeze({
    worldRevision: state.publicWorld.worldRevision,
    cells: immutableMap(cells),
    weather: state.publicWorld.weather,
    timeBand: state.publicWorld.timeBand,
  });
}

function mapEnvironmentalReport(
  report: EnvironmentalPrivateProjection,
): EnvironmentalPrivateProjection {
  return Object.freeze({
    reportRevision: report.reportRevision,
    readings: immutableArray(
      report.readings.map((reading) =>
        Object.freeze({
          observationId: reading.observationId,
          day: reading.day,
          ...(reading.cellId === undefined ? {} : { cellId: reading.cellId }),
          kind: reading.kind,
          band: reading.band,
          trend: reading.trend,
          text: reading.text,
        }),
      ),
    ),
  });
}

function mapBiologicalReport(report: BiologicalPrivateProjection): BiologicalPrivateProjection {
  return Object.freeze({
    reportRevision: report.reportRevision,
    observations: immutableArray(
      report.observations.map((observation) =>
        Object.freeze({
          observationId: observation.observationId,
          day: observation.day,
          ...(observation.cellId === undefined ? {} : { cellId: observation.cellId }),
          ...(observation.contentId === undefined ? {} : { contentId: observation.contentId }),
          kind: observation.kind,
          trend: observation.trend,
          text: observation.text,
        }),
      ),
    ),
  });
}

function mapPrivateReport(
  state: TerrariumRoomStateProjection,
  session: PlayerSessionProjection,
): EnvironmentalPrivateProjection | BiologicalPrivateProjection | undefined {
  if (session.role === 'ENVIRONMENTAL' && state.environmentalPrivate !== undefined) {
    return mapEnvironmentalReport(state.environmentalPrivate);
  }
  if (session.role === 'BIOLOGICAL' && state.biologicalPrivate !== undefined) {
    return mapBiologicalReport(state.biologicalPrivate);
  }
  return undefined;
}

function mapNotebook(state: TerrariumRoomStateProjection): NotebookProjection {
  const hypotheses: Array<readonly [string, HypothesisProjection]> = [];
  state.notebook.hypotheses.forEach((hypothesis, hypothesisId) => {
    hypotheses.push([
      hypothesisId,
      Object.freeze({
        hypothesisId: hypothesis.hypothesisId,
        authorSeatId: hypothesis.authorSeatId,
        text: hypothesis.text,
        tags: immutableArray(hypothesis.tags),
        createdDay: hypothesis.createdDay,
        status: hypothesis.status,
      }),
    ]);
  });

  const sharedObservations: Array<readonly [string, SharedObservationProjection]> = [];
  state.notebook.sharedObservations.forEach((observation, observationId) => {
    sharedObservations.push([
      observationId,
      Object.freeze({
        observationId: observation.observationId,
        sharedBySeatId: observation.sharedBySeatId,
        day: observation.day,
        kind: observation.kind,
        trend: observation.trend,
        text: observation.text,
      }),
    ]);
  });

  return Object.freeze({
    hypotheses: immutableMap(hypotheses),
    sharedObservations: immutableMap(sharedObservations),
    discoveredRelationshipIds: immutableArray(state.notebook.discoveredRelationshipIds),
  });
}

function mapPlaybackEvent(event: PlaybackEvent): PlaybackEvent {
  return Object.freeze({
    eventId: event.eventId,
    ordinal: event.ordinal,
    cue: event.cue,
    ...(event.actorContentId === undefined ? {} : { actorContentId: event.actorContentId }),
    ...(event.targetContentId === undefined ? {} : { targetContentId: event.targetContentId }),
    ...(event.fromCellId === undefined ? {} : { fromCellId: event.fromCellId }),
    ...(event.toCellId === undefined ? {} : { toCellId: event.toCellId }),
    ...(event.magnitudeBand === undefined ? {} : { magnitudeBand: event.magnitudeBand }),
  });
}

function mapPlayback(state: TerrariumRoomStateProjection): PlaybackProjection {
  return Object.freeze({
    playbackId: state.playback.playbackId,
    day: state.playback.day,
    status: state.playback.status,
    events: immutableArray(state.playback.events.map(mapPlaybackEvent)),
  });
}

export class ClientProjectionCache {
  #revision: number | undefined;
  #seatId: SeatId | undefined;
  #snapshot: ClientProjection | undefined;

  project(state: TerrariumRoomStateProjection, seatId: SeatId): ClientProjection {
    if (
      this.#snapshot !== undefined &&
      this.#revision === state.revision &&
      this.#seatId === seatId
    ) {
      return this.#snapshot;
    }

    const visibleSession = state.participants.get(seatId);
    if (visibleSession === undefined) {
      throw new MissingPlayerSessionError(seatId);
    }

    const mySession = mapPlayerSession(visibleSession);
    const myPrivateReport = mapPrivateReport(state, mySession);
    const snapshot: ClientProjection = Object.freeze({
      revision: state.revision,
      phase: state.phase,
      peerPresence: state.peerPresence,
      publicWorld: mapPublicWorld(state),
      mySession,
      ...(myPrivateReport === undefined ? {} : { myPrivateReport }),
      notebook: mapNotebook(state),
      playback: mapPlayback(state),
    });

    this.#revision = state.revision;
    this.#seatId = seatId;
    this.#snapshot = snapshot;
    return snapshot;
  }

  clear(): void {
    this.#revision = undefined;
    this.#seatId = undefined;
    this.#snapshot = undefined;
  }
}
