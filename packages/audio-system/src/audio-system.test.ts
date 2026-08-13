import { describe, expect, it } from 'vitest';

import {
  AudioSystem,
  type AudioBufferLike,
  type AudioBufferSourceNodeLike,
  type AudioContextLike,
  type AudioGainNodeLike,
  type AudioNodeLike,
  type AudioParamLike,
  type AudioVisibilityPort,
  type LoopAudioCue,
  type OneShotAudioCue,
} from './index.js';

class FakeAudioParam implements AudioParamLike {
  public value = 1;
  public readonly calls: Array<readonly [string, number, number?]> = [];

  public cancelScheduledValues(startTime: number): void {
    this.calls.push(['cancel', startTime]);
  }

  public setValueAtTime(value: number, startTime: number): void {
    this.value = value;
    this.calls.push(['set', value, startTime]);
  }

  public linearRampToValueAtTime(value: number, endTime: number): void {
    this.value = value;
    this.calls.push(['ramp', value, endTime]);
  }
}

class FakeAudioNode implements AudioNodeLike {
  public readonly connections: AudioNodeLike[] = [];
  public disconnectCount = 0;

  public connect(destination: AudioNodeLike): void {
    this.connections.push(destination);
  }

  public disconnect(): void {
    this.disconnectCount += 1;
  }
}

class FakeGainNode extends FakeAudioNode implements AudioGainNodeLike {
  public readonly gain = new FakeAudioParam();
}

class FakeBufferSourceNode extends FakeAudioNode implements AudioBufferSourceNodeLike {
  public buffer: AudioBufferLike | null = null;
  public loop = false;
  public onended: (() => void) | null = null;
  public readonly startTimes: number[] = [];
  public readonly stopTimes: number[] = [];

  public start(when = 0): void {
    this.startTimes.push(when);
  }

  public stop(when = 0): void {
    this.stopTimes.push(when);
    this.onended?.();
  }
}

class FakeAudioContext implements AudioContextLike {
  public currentTime = 10;
  public readonly destination = new FakeAudioNode();
  public readonly gains: FakeGainNode[] = [];
  public readonly sources: FakeBufferSourceNode[] = [];
  public resumeCount = 0;
  public suspendCount = 0;

  public createGain(): FakeGainNode {
    const gain = new FakeGainNode();
    this.gains.push(gain);
    return gain;
  }

  public createBufferSource(): FakeBufferSourceNode {
    const source = new FakeBufferSourceNode();
    this.sources.push(source);
    return source;
  }

  public async resume(): Promise<void> {
    this.resumeCount += 1;
  }

  public async suspend(): Promise<void> {
    this.suspendCount += 1;
  }
}

class FakeVisibilityPort implements AudioVisibilityPort {
  public visibilityState = 'visible';
  private readonly listeners = new Set<() => void>();

  public addEventListener(_type: 'visibilitychange', listener: () => void): void {
    this.listeners.add(listener);
  }

  public removeEventListener(_type: 'visibilitychange', listener: () => void): void {
    this.listeners.delete(listener);
  }

  public emit(visibilityState: 'hidden' | 'visible'): void {
    this.visibilityState = visibilityState;
    for (const listener of this.listeners) {
      listener();
    }
  }

  public get listenerCount(): number {
    return this.listeners.size;
  }
}

const BUFFER: AudioBufferLike = {};
const UI_CUE: OneShotAudioCue = {
  id: 'ui.notebook.open',
  bus: 'ui',
  buffer: BUFFER,
  kind: 'ONE_SHOT',
};
const FIRST_LOOP: LoopAudioCue = {
  id: 'ambience.base.day',
  bus: 'ambience',
  buffer: BUFFER,
  kind: 'LOOP',
};
const SECOND_LOOP: LoopAudioCue = {
  id: 'ambience.rain.light',
  bus: 'ambience',
  buffer: BUFFER,
  kind: 'LOOP',
};

function createAudioSystem(): {
  readonly system: AudioSystem;
  readonly context: FakeAudioContext;
  readonly visibility: FakeVisibilityPort;
  readonly factoryCalls: () => number;
} {
  const context = new FakeAudioContext();
  const visibility = new FakeVisibilityPort();
  let factoryCallCount = 0;
  const system = new AudioSystem({
    contextFactory: () => {
      factoryCallCount += 1;
      return context;
    },
    visibilityPort: visibility,
  });
  return { system, context, visibility, factoryCalls: () => factoryCallCount };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('AudioSystem unlock lifecycle', () => {
  it('creates and unlocks its Web Audio graph once across repeated calls', async () => {
    const { system, context, factoryCalls } = createAudioSystem();

    await Promise.all([system.unlock(), system.unlock()]);
    await system.unlock();

    expect(factoryCalls()).toBe(1);
    expect(context.resumeCount).toBe(1);
    expect(context.gains).toHaveLength(5);
    expect(context.gains[1]?.connections).toEqual([context.gains[0]]);
    expect(context.gains[0]?.connections).toEqual([context.destination]);
    expect(system.isUnlocked).toBe(true);
  });

  it('does not create or queue a source before the user has unlocked audio', () => {
    const { system, context, factoryCalls } = createAudioSystem();

    expect(system.play(UI_CUE)).toBeNull();
    expect(factoryCalls()).toBe(0);
    expect(context.sources).toHaveLength(0);
  });
});

describe('AudioSystem cue ownership and fades', () => {
  it('replaces a loop owner and cleans each stopped source up', async () => {
    const { system, context } = createAudioSystem();
    await system.unlock();

    system.startLoop('weather-layer', FIRST_LOOP);
    system.startLoop('weather-layer', SECOND_LOOP);

    const firstSource = context.sources[0];
    const secondSource = context.sources[1];
    expect(firstSource?.loop).toBe(true);
    expect(firstSource?.stopTimes).toEqual([10.6]);
    expect(firstSource?.disconnectCount).toBe(1);
    expect(system.activeLoopCount).toBe(1);

    system.stopLoop('weather-layer', 0);

    expect(secondSource?.stopTimes).toEqual([10]);
    expect(secondSource?.disconnectCount).toBe(1);
    expect(system.activeLoopCount).toBe(0);
    expect(system.activePlaybackCount).toBe(0);
  });

  it('automates a cue attack and cancels it through a fade-out stop', async () => {
    const { system, context } = createAudioSystem();
    await system.unlock();

    const playback = system.play(UI_CUE, { gain: 0.8, fadeInMs: 200 });
    const cueGain = context.gains[5];
    playback?.cancel(300);

    expect(cueGain?.gain.calls).toEqual([
      ['cancel', 10],
      ['set', 1, 10],
      ['set', 0, 10],
      ['cancel', 10],
      ['set', 0, 10],
      ['ramp', 0.8, 10.2],
      ['cancel', 10],
      ['set', 0.8, 10],
      ['ramp', 0, 10.3],
    ]);
    expect(context.sources[0]?.stopTimes).toEqual([10.3]);
    expect(context.sources[0]?.disconnectCount).toBe(1);
    expect(system.activePlaybackCount).toBe(0);
  });
});

describe('AudioSystem accessibility settings', () => {
  it('applies master mute without discarding the selected master volume', async () => {
    const { system, context } = createAudioSystem();
    await system.unlock();

    system.setMuted(true);
    expect(context.gains[0]?.gain.value).toBe(0);

    system.setMuted(false);
    expect(context.gains[0]?.gain.value).toBe(0.7);
    expect(system.getSettings().masterVolume).toBe(0.7);
  });

  it('silences non-essential ambience and biology in reduced sensory mode', async () => {
    const { system, context } = createAudioSystem();
    await system.unlock();

    system.setReducedSensory(true);
    expect(context.gains[1]?.gain.value).toBe(0);
    expect(context.gains[2]?.gain.value).toBe(0);
    expect(context.gains[3]?.gain.value).toBe(0.75);
    expect(context.gains[4]?.gain.value).toBe(0.75);

    system.setReducedSensory(false);
    expect(context.gains[1]?.gain.value).toBe(0.7);
    expect(context.gains[2]?.gain.value).toBe(0.65);
  });
});

describe('AudioSystem visibility lifecycle', () => {
  it('suspends while hidden, resumes once visible, and removes its injected listener on disposal', async () => {
    const { system, context, visibility } = createAudioSystem();
    await system.unlock();

    visibility.emit('hidden');
    await flushMicrotasks();
    visibility.emit('visible');
    await flushMicrotasks();

    expect(context.suspendCount).toBe(1);
    expect(context.resumeCount).toBe(2);
    expect(visibility.listenerCount).toBe(1);

    system.dispose();
    visibility.emit('hidden');
    await flushMicrotasks();

    expect(visibility.listenerCount).toBe(0);
    expect(context.suspendCount).toBe(1);
  });
});
