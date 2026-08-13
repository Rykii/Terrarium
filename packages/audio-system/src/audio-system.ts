import {
  AUDIO_CUE_BUS_NAMES,
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_LOOP_REPLACEMENT_FADE_MS,
  type AudioContextLike,
  type AudioCue,
  type AudioCueBus,
  type AudioGainNodeLike,
  type AudioMixBus,
  type AudioPlaybackHandle,
  type AudioPlaybackOptions,
  type AudioSettings,
  type AudioSystemOptions,
  type AudioVisibilityPort,
  type LoopAudioCue,
  type OneShotAudioCue,
} from './types.js';

type MutableAudioSettings = {
  -readonly [Key in keyof AudioSettings]: AudioSettings[Key];
};

interface GainState {
  readonly node: AudioGainNodeLike;
  value: number;
}

interface BusGraph {
  readonly master: GainState;
  readonly ambience: GainState;
  readonly biology: GainState;
  readonly ui: GainState;
  readonly system: GainState;
}

interface InternalPlayback {
  readonly source: ReturnType<AudioContextLike['createBufferSource']>;
  readonly gain: GainState;
  readonly owner: string | null;
  ended: boolean;
}

function createBrowserAudioContext(): AudioContextLike {
  if (typeof AudioContext === 'undefined') {
    throw new Error('Web Audio is unavailable. Supply contextFactory outside a browser runtime.');
  }

  return new AudioContext() as unknown as AudioContextLike;
}

function getBrowserVisibilityPort(): AudioVisibilityPort | null {
  if (typeof document === 'undefined') {
    return null;
  }

  return document as unknown as AudioVisibilityPort;
}

function isCueBus(value: string): value is AudioCueBus {
  return (AUDIO_CUE_BUS_NAMES as readonly string[]).includes(value);
}

function assertVolume(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${label} must be a finite normalized value from 0 to 1.`);
  }
}

function assertDuration(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be a finite duration greater than or equal to zero.`);
  }
}

function assertBoolean(value: boolean, label: string): void {
  if (typeof value !== 'boolean') {
    throw new TypeError(`${label} must be a boolean.`);
  }
}

function assertCue(cue: AudioCue): void {
  if (typeof cue.id !== 'string' || cue.id.trim().length === 0) {
    throw new TypeError('Audio cue id must be a non-empty string.');
  }
  if (!isCueBus(cue.bus)) {
    throw new TypeError(`Audio cue ${cue.id} targets an unsupported bus.`);
  }
  if (cue.buffer === null || typeof cue.buffer !== 'object') {
    throw new TypeError(`Audio cue ${cue.id} must provide decoded audio data.`);
  }
}

function assertLoopOwner(owner: string): void {
  if (typeof owner !== 'string' || owner.trim().length === 0) {
    throw new TypeError('Audio loop owner must be a non-empty string.');
  }
}

/**
 * Owns one Web Audio graph and its active sources.
 *
 * A browser gesture must call unlock() before play() or startLoop(). Calls before unlock are
 * intentionally ignored rather than queued, so expired UI or private events cannot play later.
 */
export class AudioSystem {
  private readonly contextFactory: () => AudioContextLike;
  private readonly visibilityPort: AudioVisibilityPort | null;
  private readonly settings: MutableAudioSettings;
  private readonly loops = new Map<string, InternalPlayback>();
  private readonly activePlaybacks = new Set<InternalPlayback>();
  private context: AudioContextLike | null = null;
  private graph: BusGraph | null = null;
  private unlockPromise: Promise<void> | null = null;
  private visibilityOperation: Promise<void> = Promise.resolve();
  private unlocked = false;
  private suspendedForVisibility = false;
  private disposed = false;

  public constructor(options: AudioSystemOptions = {}) {
    this.contextFactory = options.contextFactory ?? createBrowserAudioContext;
    this.visibilityPort =
      options.visibilityPort === undefined ? getBrowserVisibilityPort() : options.visibilityPort;
    this.settings = createSettings(options.settings);
    this.visibilityPort?.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  /** True after the first successful user-gesture unlock. */
  public get isUnlocked(): boolean {
    return this.unlocked;
  }

  /** Number of retained loop owners; fading-out replaced loops are not counted. */
  public get activeLoopCount(): number {
    return this.loops.size;
  }

  /** Number of source nodes that have not reached their ended cleanup callback. */
  public get activePlaybackCount(): number {
    return this.activePlaybacks.size;
  }

  /** Returns a fresh settings snapshot so callers cannot mutate the graph state indirectly. */
  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  /**
   * Creates the fixed graph and resumes its context exactly once for repeated unlock calls. A
   * visibility-driven resume is intentionally separate from the user-gesture unlock accounting.
   */
  public unlock(): Promise<void> {
    this.assertUsable();
    if (this.unlocked) {
      return Promise.resolve();
    }
    if (this.unlockPromise !== null) {
      return this.unlockPromise;
    }

    const context = this.ensureGraph();
    this.unlockPromise = context
      .resume()
      .then(() => {
        this.unlocked = true;
        this.scheduleVisibilitySync();
      })
      .finally(() => {
        this.unlockPromise = null;
      });
    return this.unlockPromise;
  }

  /**
   * Starts a short cue after unlock. The returned handle can fade and cancel the source; null
   * means autoplay is still locked and no source was queued.
   */
  public play(
    cue: OneShotAudioCue,
    options: AudioPlaybackOptions = {},
  ): AudioPlaybackHandle | null {
    this.assertUsable();
    assertCue(cue);
    if (cue.kind !== 'ONE_SHOT') {
      throw new TypeError('Loop cues must be started with startLoop(owner, cue).');
    }
    return this.startPlayback(cue, null, options);
  }

  /**
   * Starts a loop for one explicit owner. Starting another loop with the same owner fades the
   * previous source out, which guarantees ownership replacement cannot leave a retained loop.
   */
  public startLoop(
    owner: string,
    cue: LoopAudioCue,
    options: AudioPlaybackOptions = {},
  ): AudioPlaybackHandle | null {
    this.assertUsable();
    assertLoopOwner(owner);
    assertCue(cue);
    if (cue.kind !== 'LOOP') {
      throw new TypeError('One-shot cues must be started with play(cue).');
    }

    this.stopLoop(owner, DEFAULT_LOOP_REPLACEMENT_FADE_MS);
    return this.startPlayback(cue, owner, options);
  }

  /** Fades and releases a retained loop owner. Missing owners are a no-op. */
  public stopLoop(owner: string, fadeOutMs = DEFAULT_LOOP_REPLACEMENT_FADE_MS): void {
    this.assertUsable();
    assertLoopOwner(owner);
    assertDuration(fadeOutMs, 'Loop fade-out duration');
    const playback = this.loops.get(owner);
    if (playback !== undefined) {
      this.loops.delete(owner);
      this.cancelPlayback(playback, fadeOutMs);
    }
  }

  /** Fades and releases every retained loop. */
  public stopAllLoops(fadeOutMs = DEFAULT_LOOP_REPLACEMENT_FADE_MS): void {
    this.assertUsable();
    assertDuration(fadeOutMs, 'Loop fade-out duration');
    for (const [owner, playback] of this.loops) {
      this.loops.delete(owner);
      this.cancelPlayback(playback, fadeOutMs);
    }
  }

  /**
   * Updates one normalized bus volume, applying an optional fade. The master bus is the single
   * mute point; cue buses remain connected beneath it.
   */
  public setBusVolume(bus: AudioMixBus, volume: number, fadeMs = 0): void {
    this.assertUsable();
    assertVolume(volume, `${bus} volume`);
    assertDuration(fadeMs, 'Bus fade duration');
    this.assignBusVolume(bus, volume);
    this.applySettings(fadeMs);
  }

  /** Applies the shared UI/system control described by the audio settings contract. */
  public setUiSystemVolume(volume: number, fadeMs = 0): void {
    this.assertUsable();
    assertVolume(volume, 'UI and system volume');
    assertDuration(fadeMs, 'Bus fade duration');
    this.settings.uiVolume = volume;
    this.settings.systemVolume = volume;
    this.applySettings(fadeMs);
  }

  /** Applies a partial normalized settings snapshot. Values set before unlock are retained. */
  public updateSettings(settings: Partial<AudioSettings>, fadeMs = 0): void {
    this.assertUsable();
    assertDuration(fadeMs, 'Bus fade duration');
    applySettingsPatch(this.settings, settings);
    this.applySettings(fadeMs);
  }

  /** Sets the master mute independently from the persisted master volume. */
  public setMuted(muted: boolean): void {
    this.assertUsable();
    assertBoolean(muted, 'Muted setting');
    this.settings.muted = muted;
    this.applySettings(0);
  }

  /**
   * Reduces sensory load by silencing continuous ambience and biology buses while preserving
   * UI/system feedback. Every functional sound still requires a visual/text equivalent upstream.
   */
  public setReducedSensory(reducedSensory: boolean, fadeMs = 0): void {
    this.assertUsable();
    assertBoolean(reducedSensory, 'Reduced sensory setting');
    assertDuration(fadeMs, 'Bus fade duration');
    this.settings.reducedSensory = reducedSensory;
    this.applySettings(fadeMs);
  }

  /**
   * Removes the visibility listener, stops every source, and disconnects the graph. It does not
   * close the shared browser context because this package does not own application navigation.
   */
  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.visibilityPort?.removeEventListener('visibilitychange', this.onVisibilityChange);
    for (const playback of [...this.activePlaybacks]) {
      this.cancelPlayback(playback, 0);
    }
    this.loops.clear();
    if (this.graph !== null) {
      this.graph.ambience.node.disconnect();
      this.graph.biology.node.disconnect();
      this.graph.ui.node.disconnect();
      this.graph.system.node.disconnect();
      this.graph.master.node.disconnect();
    }
    this.graph = null;
  }

  private readonly onVisibilityChange = (): void => {
    this.scheduleVisibilitySync();
  };

  private scheduleVisibilitySync(): void {
    this.visibilityOperation = this.visibilityOperation
      .then(() => this.syncVisibility())
      .catch(() => undefined);
  }

  private async syncVisibility(): Promise<void> {
    if (this.disposed || !this.unlocked || this.context === null || this.visibilityPort === null) {
      return;
    }
    if (this.visibilityPort.visibilityState === 'hidden' && !this.suspendedForVisibility) {
      await this.context.suspend();
      this.suspendedForVisibility = true;
      return;
    }
    if (this.visibilityPort.visibilityState === 'visible' && this.suspendedForVisibility) {
      await this.context.resume();
      this.suspendedForVisibility = false;
    }
  }

  private ensureGraph(): AudioContextLike {
    if (this.context !== null && this.graph !== null) {
      return this.context;
    }

    const context = this.contextFactory();
    const master = createGainState(context);
    const ambience = createGainState(context);
    const biology = createGainState(context);
    const ui = createGainState(context);
    const system = createGainState(context);
    ambience.node.connect(master.node);
    biology.node.connect(master.node);
    ui.node.connect(master.node);
    system.node.connect(master.node);
    master.node.connect(context.destination);
    this.context = context;
    this.graph = { master, ambience, biology, ui, system };
    this.applySettings(0);
    return context;
  }

  private startPlayback(
    cue: AudioCue,
    owner: string | null,
    options: AudioPlaybackOptions,
  ): AudioPlaybackHandle | null {
    if (!this.unlocked || this.context === null || this.graph === null) {
      return null;
    }

    const gain = options.gain ?? 1;
    const fadeInMs = options.fadeInMs ?? 0;
    assertVolume(gain, `Cue ${cue.id} gain`);
    assertDuration(fadeInMs, `Cue ${cue.id} fade-in duration`);

    const source = this.context.createBufferSource();
    const sourceGain = createGainState(this.context);
    source.buffer = cue.buffer;
    source.loop = cue.kind === 'LOOP';
    source.connect(sourceGain.node);
    sourceGain.node.connect(this.graph[cue.bus].node);

    const playback: InternalPlayback = {
      source,
      gain: sourceGain,
      owner,
      ended: false,
    };
    source.onended = () => {
      this.cleanupPlayback(playback);
    };
    this.activePlaybacks.add(playback);
    if (owner !== null) {
      this.loops.set(owner, playback);
    }

    this.setGain(sourceGain, fadeInMs === 0 ? gain : 0, 0);
    if (fadeInMs > 0) {
      this.setGain(sourceGain, gain, fadeInMs);
    }
    source.start(this.context.currentTime);

    return Object.freeze({
      cueId: cue.id,
      cancel: (fadeOutMs = 0): void => {
        assertDuration(fadeOutMs, `Cue ${cue.id} fade-out duration`);
        this.cancelPlayback(playback, fadeOutMs);
      },
    });
  }

  private cancelPlayback(playback: InternalPlayback, fadeOutMs: number): void {
    if (playback.ended || this.context === null) {
      return;
    }
    if (playback.owner !== null && this.loops.get(playback.owner) === playback) {
      this.loops.delete(playback.owner);
    }
    this.setGain(playback.gain, 0, fadeOutMs);
    playback.source.stop(this.context.currentTime + fadeOutMs / 1_000);
    if (fadeOutMs === 0) {
      this.cleanupPlayback(playback);
    }
  }

  private cleanupPlayback(playback: InternalPlayback): void {
    if (playback.ended) {
      return;
    }
    playback.ended = true;
    this.activePlaybacks.delete(playback);
    if (playback.owner !== null && this.loops.get(playback.owner) === playback) {
      this.loops.delete(playback.owner);
    }
    playback.source.onended = null;
    playback.source.disconnect();
    playback.gain.node.disconnect();
  }

  private assignBusVolume(bus: AudioMixBus, volume: number): void {
    switch (bus) {
      case 'master':
        this.settings.masterVolume = volume;
        return;
      case 'ambience':
        this.settings.ambienceVolume = volume;
        return;
      case 'biology':
        this.settings.biologyVolume = volume;
        return;
      case 'ui':
        this.settings.uiVolume = volume;
        return;
      case 'system':
        this.settings.systemVolume = volume;
        return;
    }
  }

  private applySettings(fadeMs: number): void {
    if (this.graph === null) {
      return;
    }
    this.setGain(this.graph.master, this.settings.muted ? 0 : this.settings.masterVolume, fadeMs);
    const sensoryGain = this.settings.reducedSensory ? 0 : 1;
    this.setGain(this.graph.ambience, this.settings.ambienceVolume * sensoryGain, fadeMs);
    this.setGain(this.graph.biology, this.settings.biologyVolume * sensoryGain, fadeMs);
    this.setGain(this.graph.ui, this.settings.uiVolume, fadeMs);
    this.setGain(this.graph.system, this.settings.systemVolume, fadeMs);
  }

  private setGain(gain: GainState, target: number, fadeMs: number): void {
    if (this.context === null) {
      return;
    }
    const now = this.context.currentTime;
    gain.node.gain.cancelScheduledValues(now);
    gain.node.gain.setValueAtTime(gain.value, now);
    if (fadeMs === 0) {
      gain.node.gain.setValueAtTime(target, now);
    } else {
      gain.node.gain.linearRampToValueAtTime(target, now + fadeMs / 1_000);
    }
    gain.value = target;
  }

  private assertUsable(): void {
    if (this.disposed) {
      throw new Error('AudioSystem has been disposed.');
    }
  }
}

function createGainState(context: AudioContextLike): GainState {
  return { node: context.createGain(), value: 1 };
}

function createSettings(settings: Partial<AudioSettings> | undefined): MutableAudioSettings {
  const result: MutableAudioSettings = { ...DEFAULT_AUDIO_SETTINGS };
  if (settings !== undefined) {
    applySettingsPatch(result, settings);
  }
  return result;
}

function applySettingsPatch(target: MutableAudioSettings, settings: Partial<AudioSettings>): void {
  if (settings.masterVolume !== undefined) {
    assertVolume(settings.masterVolume, 'Master volume');
    target.masterVolume = settings.masterVolume;
  }
  if (settings.ambienceVolume !== undefined) {
    assertVolume(settings.ambienceVolume, 'Ambience volume');
    target.ambienceVolume = settings.ambienceVolume;
  }
  if (settings.biologyVolume !== undefined) {
    assertVolume(settings.biologyVolume, 'Biology volume');
    target.biologyVolume = settings.biologyVolume;
  }
  if (settings.uiVolume !== undefined) {
    assertVolume(settings.uiVolume, 'UI volume');
    target.uiVolume = settings.uiVolume;
  }
  if (settings.systemVolume !== undefined) {
    assertVolume(settings.systemVolume, 'System volume');
    target.systemVolume = settings.systemVolume;
  }
  if (settings.muted !== undefined) {
    assertBoolean(settings.muted, 'Muted setting');
    target.muted = settings.muted;
  }
  if (settings.reducedSensory !== undefined) {
    assertBoolean(settings.reducedSensory, 'Reduced sensory setting');
    target.reducedSensory = settings.reducedSensory;
  }
}
