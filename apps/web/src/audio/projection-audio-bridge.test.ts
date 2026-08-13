import { describe, expect, it } from 'vitest';

import type { ClientProjection } from '@terrarium/game-protocol/client';

import { projectionFixture } from '../pages/study/test-fixture';
import { SessionSnapshotUnavailableError } from '../session';
import type { AudioRuntimePort, AudioRuntimeSnapshot } from './audio-runtime';
import type { SemanticAudioIntent } from './cue-mapper';
import { ProjectionAudioBridge } from './projection-audio-bridge';

class FakeProjectionSource {
  readonly listeners = new Set<() => void>();
  projection: ClientProjection | undefined;

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getSnapshot(): ClientProjection {
    if (this.projection === undefined) {
      throw new SessionSnapshotUnavailableError();
    }
    return this.projection;
  }

  emit(projection?: ClientProjection): void {
    this.projection = projection;
    for (const listener of this.listeners) {
      listener();
    }
  }
}

class FakeAudioRuntime implements AudioRuntimePort {
  readonly applied: SemanticAudioIntent[][] = [];
  readonly loopOwners = new Set<string>();
  resets = 0;
  disposals = 0;

  subscribe(): () => void {
    return () => undefined;
  }

  getSnapshot(): AudioRuntimeSnapshot {
    return {
      state: 'READY',
      message: '',
      canUnlock: false,
      failedCueCount: 0,
    };
  }

  unlock(): Promise<void> {
    return Promise.resolve();
  }

  apply(intents: readonly SemanticAudioIntent[]): void {
    this.applied.push([...intents]);
    for (const intent of intents) {
      if (intent.kind === 'START_LOOP') {
        this.loopOwners.add(intent.owner);
      } else if (intent.kind === 'STOP_LOOP') {
        this.loopOwners.delete(intent.owner);
      }
    }
  }

  reset(): void {
    this.resets += 1;
    this.loopOwners.clear();
  }

  dispose(): void {
    this.disposals += 1;
  }
}

describe('projection audio subscription ownership', () => {
  it('owns one listener, resets loops between rooms, and removes the listener on dispose', async () => {
    const source = new FakeProjectionSource();
    const runtime = new FakeAudioRuntime();
    const bridge = new ProjectionAudioBridge(source, runtime);

    bridge.start();
    bridge.start();
    expect(source.listeners.size).toBe(1);
    expect(runtime.resets).toBe(1);

    source.emit(projectionFixture());
    await Promise.resolve();
    expect(runtime.applied).toHaveLength(1);
    expect(runtime.loopOwners).toEqual(new Set(['ambience.base']));

    source.emit(undefined);
    expect(runtime.resets).toBe(2);
    expect(runtime.loopOwners.size).toBe(0);

    bridge.dispose();
    expect(source.listeners.size).toBe(0);
    expect(runtime.disposals).toBe(1);
  });

  it('drops queued room audio when leave/reset wins before the visual-boundary microtask', async () => {
    const source = new FakeProjectionSource();
    const runtime = new FakeAudioRuntime();
    const bridge = new ProjectionAudioBridge(source, runtime);

    bridge.start();
    source.emit(projectionFixture());
    bridge.reset();
    await Promise.resolve();

    expect(runtime.applied).toEqual([]);
    expect(runtime.loopOwners.size).toBe(0);
  });
});
