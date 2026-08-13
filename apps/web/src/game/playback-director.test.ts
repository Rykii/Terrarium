import type { PlaybackEvent, PlaybackProjection } from '@terrarium/game-protocol/client';
import { describe, expect, it } from 'vitest';

import {
  PlaybackDirector,
  type PlaybackCancellation,
  type PlaybackEventPlayer,
} from './playback-director';

function event(eventId: string, ordinal: number): PlaybackEvent {
  return Object.freeze({
    eventId,
    ordinal,
    cue: 'ENTITY_MOVED',
    actorGroupId: `group.${eventId}`,
    fromCellId: 'cell.0',
    toCellId: 'cell.1',
  });
}

function playback(playbackId: string, events: readonly PlaybackEvent[]): PlaybackProjection {
  return Object.freeze({ playbackId, day: 2, status: 'READY', events });
}

async function flushPromises(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

class ControlledPlayer implements PlaybackEventPlayer {
  readonly calls: PlaybackEvent[] = [];
  cancellations = 0;
  readonly #releases: Array<() => void> = [];

  play(eventToPlay: PlaybackEvent, cancellation: PlaybackCancellation): Promise<void> {
    this.calls.push(eventToPlay);
    return new Promise((resolve) => {
      this.#releases.push(resolve);
      void cancellation.cancelled.then(() => {
        this.cancellations += 1;
        resolve();
      });
    });
  }

  releaseNext(): void {
    this.#releases.shift()?.();
  }
}

describe('PlaybackDirector', () => {
  it('plays authoritative ordinals and cancels the old run when playback changes', async () => {
    const player = new ControlledPlayer();
    const completed: string[] = [];
    const director = new PlaybackDirector(player, (playbackId) => completed.push(playbackId));

    director.reconcile(playback('playback.old', [event('late', 4), event('early', 1)]));
    await flushPromises();
    expect(player.calls.map(({ ordinal }) => ordinal)).toEqual([1]);

    director.reconcile(playback('playback.new', [event('third', 3), event('second', 2)]));
    await flushPromises();
    expect(player.cancellations).toBe(1);
    expect(player.calls.map(({ ordinal }) => ordinal)).toEqual([1, 2]);

    player.releaseNext();
    player.releaseNext();
    await flushPromises();
    expect(player.calls.map(({ ordinal }) => ordinal)).toEqual([1, 2, 3]);
    player.releaseNext();
    await flushPromises();
    expect(completed).toEqual(['playback.new']);

    director.reconcile(playback('playback.new', [event('third', 3), event('second', 2)]));
    await flushPromises();
    expect(player.calls.map(({ ordinal }) => ordinal)).toEqual([1, 2, 3]);
  });

  it('does not implicitly replay the same ID and supports an explicit restart', async () => {
    const player = new ControlledPlayer();
    const director = new PlaybackDirector(player);
    const projection = playback('playback.same', [event('only', 1)]);

    director.reconcile(projection);
    director.reconcile(projection);
    await flushPromises();
    expect(player.calls).toHaveLength(1);

    director.restart(projection);
    await flushPromises();
    expect(player.cancellations).toBe(1);
    expect(player.calls).toHaveLength(2);
  });
});
