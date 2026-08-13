import {
  AudioSystem,
  type AudioBufferLike,
  type AudioContextLike,
  type AudioCueBus,
} from '@terrarium/audio-system';

import {
  type SemanticAudioCueId,
  type SemanticAudioIntent,
  SEMANTIC_AUDIO_CUE_IDS,
} from './cue-mapper';

type AudioRuntimeState = 'LOCKED' | 'LOADING' | 'READY' | 'DEGRADED' | 'SILENT';

export interface AudioRuntimeSnapshot {
  readonly state: AudioRuntimeState;
  readonly message: string;
  readonly canUnlock: boolean;
  readonly failedCueCount: number;
}

export interface AudioRuntimePort {
  subscribe(listener: () => void): () => void;
  getSnapshot(): AudioRuntimeSnapshot;
  unlock(): Promise<void>;
  apply(intents: readonly SemanticAudioIntent[]): void;
  reset(): void;
  dispose(): void;
}

export type ApprovedAudioAssetCatalog = Readonly<Partial<Record<SemanticAudioCueId, string>>>;

interface BrowserDecodingAudioContext extends AudioContextLike {
  decodeAudioData(audioData: ArrayBuffer): Promise<AudioBuffer>;
  close(): Promise<void>;
}

export interface BrowserAudioRuntimeOptions {
  readonly assets?: ApprovedAudioAssetCatalog;
  readonly fetch?: typeof fetch;
  readonly contextFactory?: () => BrowserDecodingAudioContext;
}

const CUE_DEFINITIONS = Object.freeze({
  'ambience.field-day': { kind: 'LOOP', bus: 'ambience' },
  'ambience.light-rain': { kind: 'LOOP', bus: 'ambience' },
  'system.peer-paused': { kind: 'ONE_SHOT', bus: 'system' },
  'system.peer-returned': { kind: 'ONE_SHOT', bus: 'system' },
  'study.resolve-start': { kind: 'ONE_SHOT', bus: 'ui' },
  'study.watch-start': { kind: 'ONE_SHOT', bus: 'ui' },
  'study.outcome-enter': { kind: 'ONE_SHOT', bus: 'ui' },
  'watch.water-change': { kind: 'ONE_SHOT', bus: 'ambience' },
  'watch.entity-movement': { kind: 'ONE_SHOT', bus: 'biology' },
  'watch.feeding': { kind: 'ONE_SHOT', bus: 'biology' },
  'watch.predation': { kind: 'ONE_SHOT', bus: 'ambience' },
  'watch.stress': { kind: 'ONE_SHOT', bus: 'ambience' },
  'watch.breeding': { kind: 'ONE_SHOT', bus: 'biology' },
  'watch.mortality': { kind: 'ONE_SHOT', bus: 'ambience' },
  'watch.vegetation-change': { kind: 'ONE_SHOT', bus: 'ambience' },
  'watch.weather-change': { kind: 'ONE_SHOT', bus: 'ambience' },
} as const satisfies Readonly<
  Record<SemanticAudioCueId, Readonly<{ kind: 'ONE_SHOT' | 'LOOP'; bus: AudioCueBus }>>
>);

function createBrowserContext(): BrowserDecodingAudioContext {
  if (typeof AudioContext === 'undefined') {
    throw new Error('此浏览器不支持 Web Audio。');
  }
  return new AudioContext() as unknown as BrowserDecodingAudioContext;
}

function snapshot(
  state: AudioRuntimeState,
  message: string,
  failedCueCount = 0,
): AudioRuntimeSnapshot {
  return Object.freeze({
    state,
    message,
    canUnlock: state === 'LOCKED' || state === 'DEGRADED' || state === 'SILENT',
    failedCueCount,
  });
}

/** Browser asset/decode adapter. Failed assets are omitted; gameplay and visual text continue. */
export class BrowserAudioRuntime implements AudioRuntimePort {
  readonly #assets: ApprovedAudioAssetCatalog;
  readonly #fetch: typeof fetch;
  readonly #contextFactory: () => BrowserDecodingAudioContext;
  readonly #listeners = new Set<() => void>();
  readonly #buffers = new Map<SemanticAudioCueId, AudioBufferLike>();
  readonly #failedCues = new Set<SemanticAudioCueId>();
  readonly #desiredLoops = new Map<string, SemanticAudioCueId>();
  readonly #activeLoops = new Map<string, SemanticAudioCueId>();

  #snapshot = snapshot('LOCKED', '声音尚未开启；所有功能信息同时显示为文字和视觉状态。');
  #context: BrowserDecodingAudioContext | undefined;
  #audioSystem: AudioSystem | undefined;
  #unlockPromise: Promise<void> | undefined;
  #disposed = false;

  constructor(options: BrowserAudioRuntimeOptions = {}) {
    this.#assets = options.assets ?? {};
    this.#fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.#contextFactory = options.contextFactory ?? createBrowserContext;
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  getSnapshot(): AudioRuntimeSnapshot {
    return this.#snapshot;
  }

  unlock(): Promise<void> {
    if (this.#disposed) {
      return Promise.reject(new Error('声音系统已经关闭。'));
    }
    if (this.#unlockPromise !== undefined) {
      return this.#unlockPromise;
    }

    this.#unlockPromise = this.unlockAndLoad().finally(() => {
      this.#unlockPromise = undefined;
    });
    return this.#unlockPromise;
  }

  apply(intents: readonly SemanticAudioIntent[]): void {
    if (this.#disposed) {
      return;
    }
    for (const intent of intents) {
      if (intent.kind === 'START_LOOP') {
        this.#desiredLoops.set(intent.owner, intent.cueId);
        this.startDesiredLoop(intent.owner);
      } else if (intent.kind === 'STOP_LOOP') {
        this.#desiredLoops.delete(intent.owner);
        if (this.#activeLoops.delete(intent.owner)) {
          this.#audioSystem?.stopLoop(intent.owner);
        }
      } else {
        this.playOneShot(intent.cueId);
      }
    }
  }

  reset(): void {
    this.#desiredLoops.clear();
    this.#activeLoops.clear();
    this.#audioSystem?.stopAllLoops(0);
  }

  dispose(): void {
    if (this.#disposed) {
      return;
    }
    this.#disposed = true;
    this.reset();
    this.#audioSystem?.dispose();
    this.#audioSystem = undefined;
    const context = this.#context;
    this.#context = undefined;
    if (context !== undefined) {
      void context.close().catch(() => undefined);
    }
    this.#listeners.clear();
  }

  private async unlockAndLoad(): Promise<void> {
    this.publish(snapshot('LOADING', '正在开启并检查声音资源。'));
    try {
      const audio = this.ensureAudioSystem();
      await audio.unlock();
      await this.loadConfiguredAssets();
      if (Object.keys(this.#assets).length === 0) {
        this.publish(
          snapshot('SILENT', '此构建尚未提供已审核声音资源；Study 将保持静音并正常继续。'),
        );
      } else if (this.#failedCues.size > 0) {
        this.publish(
          snapshot(
            'DEGRADED',
            '部分声音资源没有加载或解码；缺失声音已静音，文字与视觉状态仍然完整。',
            this.#failedCues.size,
          ),
        );
      } else {
        this.publish(snapshot('READY', '声音已开启；功能信息仍会同步显示为文字。'));
      }
      for (const owner of this.#desiredLoops.keys()) {
        this.startDesiredLoop(owner);
      }
    } catch {
      this.publish(snapshot('SILENT', '声音没有成功开启；Study 已切换为静音，所有操作仍可继续。'));
    }
  }

  private ensureAudioSystem(): AudioSystem {
    if (this.#audioSystem !== undefined) {
      return this.#audioSystem;
    }
    const context = this.#contextFactory();
    this.#context = context;
    this.#audioSystem = new AudioSystem({ contextFactory: () => context });
    return this.#audioSystem;
  }

  private async loadConfiguredAssets(): Promise<void> {
    const tasks = SEMANTIC_AUDIO_CUE_IDS.flatMap((cueId) => {
      const url = this.#assets[cueId];
      if (url === undefined || this.#buffers.has(cueId)) {
        return [];
      }
      return [this.loadAsset(cueId, url)];
    });
    await Promise.all(tasks);
  }

  private async loadAsset(cueId: SemanticAudioCueId, url: string): Promise<void> {
    try {
      const response = await this.#fetch(url, { headers: { accept: 'audio/*' } });
      if (!response.ok) {
        throw new Error('Audio asset request failed');
      }
      const context = this.#context;
      if (context === undefined) {
        throw new Error('Audio context unavailable');
      }
      const buffer = await context.decodeAudioData(await response.arrayBuffer());
      this.#buffers.set(cueId, buffer);
      this.#failedCues.delete(cueId);
    } catch {
      this.#failedCues.add(cueId);
    }
  }

  private startDesiredLoop(owner: string): void {
    const cueId = this.#desiredLoops.get(owner);
    const audio = this.#audioSystem;
    if (cueId === undefined || audio === undefined || !audio.isUnlocked) {
      return;
    }
    if (this.#activeLoops.get(owner) === cueId) {
      return;
    }
    const buffer = this.#buffers.get(cueId);
    const definition = CUE_DEFINITIONS[cueId];
    if (buffer === undefined || definition.kind !== 'LOOP') {
      return;
    }
    audio.startLoop(owner, {
      id: cueId,
      kind: 'LOOP',
      bus: definition.bus,
      buffer,
    });
    this.#activeLoops.set(owner, cueId);
  }

  private playOneShot(cueId: SemanticAudioCueId): void {
    const audio = this.#audioSystem;
    const buffer = this.#buffers.get(cueId);
    const definition = CUE_DEFINITIONS[cueId];
    if (
      audio === undefined ||
      !audio.isUnlocked ||
      buffer === undefined ||
      definition.kind !== 'ONE_SHOT'
    ) {
      return;
    }
    audio.play({ id: cueId, kind: 'ONE_SHOT', bus: definition.bus, buffer });
  }

  private publish(next: AudioRuntimeSnapshot): void {
    this.#snapshot = next;
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
