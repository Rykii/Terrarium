import type { ClientProjection, PlaybackCue } from '@terrarium/game-protocol/client';

export const SEMANTIC_AUDIO_CUE_IDS = [
  'ambience.field-day',
  'ambience.light-rain',
  'system.peer-paused',
  'system.peer-returned',
  'study.resolve-start',
  'study.watch-start',
  'study.outcome-enter',
  'watch.water-change',
  'watch.entity-movement',
  'watch.feeding',
  'watch.predation',
  'watch.stress',
  'watch.breeding',
  'watch.mortality',
  'watch.vegetation-change',
  'watch.weather-change',
] as const;

export type SemanticAudioCueId = (typeof SEMANTIC_AUDIO_CUE_IDS)[number];

export type SemanticAudioIntent =
  | Readonly<{
      kind: 'PLAY_ONE_SHOT';
      cueId: SemanticAudioCueId;
    }>
  | Readonly<{
      kind: 'START_LOOP';
      owner: 'ambience.base' | 'ambience.weather';
      cueId: SemanticAudioCueId;
    }>
  | Readonly<{
      kind: 'STOP_LOOP';
      owner: 'ambience.weather';
    }>;

const PUBLIC_PLAYBACK_CUE_ALLOWLIST = Object.freeze({
  WATER_CHANGED: 'watch.water-change',
  ENTITY_MOVED: 'watch.entity-movement',
  FEEDING: 'watch.feeding',
  PREDATION: 'watch.predation',
  STRESS: 'watch.stress',
  BREEDING: 'watch.breeding',
  MORTALITY: 'watch.mortality',
  VEGETATION_CHANGED: 'watch.vegetation-change',
  WEATHER_CHANGED: 'watch.weather-change',
} as const satisfies Readonly<Record<PlaybackCue, SemanticAudioCueId>>);

/**
 * Deliberately empty for the Vertical Slice. Private reports already have complete text/visual
 * equivalents, while no private sound has passed an independent scientific and side-channel gate.
 */
export const CURRENT_SEAT_PRIVATE_AUDIO_ALLOWLIST = Object.freeze([] as const);

function playbackEventKey(playbackId: string, eventId: string): string {
  return `${playbackId}\u0000${eventId}`;
}

/**
 * Maps immutable visible projections to content-agnostic semantic audio intents.
 *
 * The mapper never reads private report payloads, content IDs, group IDs, claim text, or peer
 * identity. A first snapshot establishes a reconnect baseline: current ambience may start, but
 * already-present one-shots are marked seen and are never replayed.
 */
export class ProjectionAudioCueMapper {
  readonly #seenPlaybackEvents = new Set<string>();

  #initialized = false;
  #lastRevision: number | undefined;
  #lastPhase: ClientProjection['phase'] | undefined;
  #lastPeerPresence: ClientProjection['peerPresence'] | undefined;
  #rainLoopActive = false;

  reconcile(projection: ClientProjection): readonly SemanticAudioIntent[] {
    if (projection.revision === this.#lastRevision) {
      return [];
    }

    const intents: SemanticAudioIntent[] = [];
    const rain = projection.publicWorld.weather === 'RAIN';
    if (!this.#initialized) {
      intents.push({
        kind: 'START_LOOP',
        owner: 'ambience.base',
        cueId: 'ambience.field-day',
      });
      if (rain) {
        intents.push({
          kind: 'START_LOOP',
          owner: 'ambience.weather',
          cueId: 'ambience.light-rain',
        });
      }
      this.markPlaybackSeen(projection);
      this.#initialized = true;
    } else {
      if (rain !== this.#rainLoopActive) {
        intents.push(
          rain
            ? {
                kind: 'START_LOOP',
                owner: 'ambience.weather',
                cueId: 'ambience.light-rain',
              }
            : { kind: 'STOP_LOOP', owner: 'ambience.weather' },
        );
      }

      if (this.#lastPeerPresence === 'ACTIVE' && projection.peerPresence === 'PAUSED_PEER_ABSENT') {
        intents.push({ kind: 'PLAY_ONE_SHOT', cueId: 'system.peer-paused' });
      } else if (
        this.#lastPeerPresence === 'PAUSED_PEER_ABSENT' &&
        projection.peerPresence === 'ACTIVE'
      ) {
        intents.push({ kind: 'PLAY_ONE_SHOT', cueId: 'system.peer-returned' });
      }

      if (this.#lastPhase !== projection.phase) {
        if (projection.phase === 'RESOLVING') {
          intents.push({ kind: 'PLAY_ONE_SHOT', cueId: 'study.resolve-start' });
        } else if (projection.phase === 'WATCHING') {
          intents.push({ kind: 'PLAY_ONE_SHOT', cueId: 'study.watch-start' });
        } else if (projection.phase === 'COMPLETED') {
          intents.push({ kind: 'PLAY_ONE_SHOT', cueId: 'study.outcome-enter' });
        }
      }

      this.appendNewPlaybackIntents(projection, intents);
    }

    this.#lastRevision = projection.revision;
    this.#lastPhase = projection.phase;
    this.#lastPeerPresence = projection.peerPresence;
    this.#rainLoopActive = rain;
    return Object.freeze(intents);
  }

  reset(): void {
    this.#seenPlaybackEvents.clear();
    this.#initialized = false;
    this.#lastRevision = undefined;
    this.#lastPhase = undefined;
    this.#lastPeerPresence = undefined;
    this.#rainLoopActive = false;
  }

  private markPlaybackSeen(projection: ClientProjection): void {
    const { playback } = projection;
    for (const event of playback.events) {
      this.#seenPlaybackEvents.add(playbackEventKey(playback.playbackId, event.eventId));
    }
  }

  private appendNewPlaybackIntents(
    projection: ClientProjection,
    intents: SemanticAudioIntent[],
  ): void {
    const { playback } = projection;
    const audibleNow = playback.status === 'READY' || playback.status === 'PLAYING';
    for (const event of playback.events) {
      const key = playbackEventKey(playback.playbackId, event.eventId);
      if (this.#seenPlaybackEvents.has(key)) {
        continue;
      }
      this.#seenPlaybackEvents.add(key);
      if (audibleNow) {
        intents.push({
          kind: 'PLAY_ONE_SHOT',
          cueId: PUBLIC_PLAYBACK_CUE_ALLOWLIST[event.cue],
        });
      }
    }
  }
}
