import type { PlaybackEvent, PlaybackProjection } from '@terrarium/game-protocol/client';

export interface PlaybackCancellation {
  readonly cancelled: Promise<void>;
  cancel(): void;
}

export interface PlaybackEventPlayer {
  play(event: PlaybackEvent, cancellation: PlaybackCancellation): Promise<void>;
}

export type PlaybackCompletionListener = (playbackId: string) => void;

interface CancellationController extends PlaybackCancellation {
  readonly cancelled: Promise<void>;
  cancel(): void;
}

function createCancellationController(): CancellationController {
  let resolveCancellation: (() => void) | undefined;
  let cancelled = false;
  const promise = new Promise<void>((resolve) => {
    resolveCancellation = resolve;
  });

  return {
    cancelled: promise,
    cancel(): void {
      if (!cancelled) {
        cancelled = true;
        resolveCancellation?.();
      }
    },
  };
}

export class PlaybackDirector {
  readonly #player: PlaybackEventPlayer;
  readonly #onComplete: PlaybackCompletionListener | undefined;

  #activePlaybackId: string | undefined;
  #reconciledPlaybackId: string | undefined;
  #generation = 0;
  #cancellation: CancellationController | undefined;

  constructor(player: PlaybackEventPlayer, onComplete?: PlaybackCompletionListener) {
    this.#player = player;
    this.#onComplete = onComplete;
  }

  get activePlaybackId(): string | undefined {
    return this.#activePlaybackId;
  }

  reconcile(playback: PlaybackProjection): void {
    if (
      (playback.status !== 'READY' && playback.status !== 'PLAYING') ||
      playback.events.length === 0
    ) {
      this.stopActive();
      this.#reconciledPlaybackId = playback.status === 'NONE' ? undefined : playback.playbackId;
      return;
    }
    if (playback.playbackId === this.#reconciledPlaybackId) {
      return;
    }
    this.start(playback);
  }

  restart(playback: PlaybackProjection): void {
    this.start(playback);
  }

  cancel(): void {
    this.stopActive();
    this.#reconciledPlaybackId = undefined;
  }

  private stopActive(): void {
    ++this.#generation;
    this.#cancellation?.cancel();
    this.#cancellation = undefined;
    this.#activePlaybackId = undefined;
  }

  private start(playback: PlaybackProjection): void {
    this.stopActive();
    const generation = this.#generation;
    const cancellation = createCancellationController();
    this.#cancellation = cancellation;
    this.#activePlaybackId = playback.playbackId;
    this.#reconciledPlaybackId = playback.playbackId;

    const events = [...playback.events].sort((left, right) => {
      const ordinalOrder = left.ordinal - right.ordinal;
      if (ordinalOrder !== 0) {
        return ordinalOrder;
      }
      return left.eventId < right.eventId ? -1 : left.eventId > right.eventId ? 1 : 0;
    });
    void this.play(events, playback.playbackId, generation, cancellation);
  }

  private async play(
    events: readonly PlaybackEvent[],
    playbackId: string,
    generation: number,
    cancellation: CancellationController,
  ): Promise<void> {
    for (const event of events) {
      if (generation !== this.#generation) {
        return;
      }
      await Promise.race([this.#player.play(event, cancellation), cancellation.cancelled]);
    }

    if (generation === this.#generation) {
      this.#cancellation = undefined;
      this.#activePlaybackId = undefined;
      this.#onComplete?.(playbackId);
    }
  }
}
