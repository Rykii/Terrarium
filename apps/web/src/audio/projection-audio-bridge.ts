import type { GameSessionClient } from '../session';
import type { AudioRuntimePort } from './audio-runtime';
import { ProjectionAudioCueMapper } from './cue-mapper';

/** Owns the single session subscription used by projection-driven audio. */
export class ProjectionAudioBridge {
  readonly #session: Pick<GameSessionClient, 'getSnapshot' | 'subscribe'>;
  readonly #runtime: AudioRuntimePort;
  readonly #mapper = new ProjectionAudioCueMapper();

  #removeSessionListener: (() => void) | undefined;
  #generation = 0;
  #disposed = false;

  constructor(
    session: Pick<GameSessionClient, 'getSnapshot' | 'subscribe'>,
    runtime: AudioRuntimePort,
  ) {
    this.#session = session;
    this.#runtime = runtime;
  }

  start(): void {
    if (this.#disposed || this.#removeSessionListener !== undefined) {
      return;
    }
    this.#removeSessionListener = this.#session.subscribe(() => this.reconcile());
    this.reconcile();
  }

  reset(): void {
    this.#generation += 1;
    this.#mapper.reset();
    this.#runtime.reset();
  }

  dispose(): void {
    if (this.#disposed) {
      return;
    }
    this.#disposed = true;
    this.#generation += 1;
    this.#removeSessionListener?.();
    this.#removeSessionListener = undefined;
    this.#mapper.reset();
    this.#runtime.dispose();
  }

  private reconcile(): void {
    try {
      const intents = this.#mapper.reconcile(this.#session.getSnapshot());
      if (intents.length === 0) {
        return;
      }
      const generation = this.#generation;
      queueMicrotask(() => {
        // Session listeners (including Phaser's public-world reconciliation) finish first. A room
        // reset invalidates queued intents so a late microtask cannot leak an old one-shot/loop.
        if (!this.#disposed && generation === this.#generation) {
          this.#runtime.apply(intents);
        }
      });
    } catch {
      // Snapshot absence is expected between rooms. Reset so the next snapshot is a no-replay
      // reconnect baseline, and release every loop owned by the old room.
      this.reset();
    }
  }
}
