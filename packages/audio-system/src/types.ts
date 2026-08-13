/** Every node in the Web Audio graph is represented through this narrow injectable boundary. */
export interface AudioNodeLike {
  connect(destination: AudioNodeLike): unknown;
  disconnect(): void;
}

/** The automation operations required for bus and cue fades. */
export interface AudioParamLike {
  cancelScheduledValues(startTime: number): unknown;
  setValueAtTime(value: number, startTime: number): unknown;
  linearRampToValueAtTime(value: number, endTime: number): unknown;
}

/** A gain node used by the package's fixed bus graph. */
export interface AudioGainNodeLike extends AudioNodeLike {
  readonly gain: AudioParamLike;
}

/**
 * Opaque decoded audio data. In browsers this is an AudioBuffer; keeping it opaque lets tests use
 * a fake buffer without requiring a DOM implementation.
 */
export type AudioBufferLike = object;

/** A narrow source-node surface sufficient for cue playback and cleanup. */
export interface AudioBufferSourceNodeLike extends AudioNodeLike {
  buffer: AudioBufferLike | null;
  loop: boolean;
  onended: (() => void) | null;
  start(when?: number): void;
  stop(when?: number): void;
}

/** Injectable Web Audio context boundary. */
export interface AudioContextLike {
  readonly currentTime: number;
  readonly destination: AudioNodeLike;
  createGain(): AudioGainNodeLike;
  createBufferSource(): AudioBufferSourceNodeLike;
  resume(): Promise<void>;
  suspend(): Promise<void>;
}

/** Injectable document visibility boundary. Pass null where no DOM lifecycle is available. */
export interface AudioVisibilityPort {
  readonly visibilityState: string;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export const AUDIO_MIX_BUS_NAMES = ['master', 'ambience', 'biology', 'ui', 'system'] as const;

/** A routable bus in the fixed audio graph. */
export type AudioMixBus = (typeof AUDIO_MIX_BUS_NAMES)[number];

export const AUDIO_CUE_BUS_NAMES = ['ambience', 'biology', 'ui', 'system'] as const;

/** A bus which can receive a semantic cue. The master bus only receives other buses. */
export type AudioCueBus = (typeof AUDIO_CUE_BUS_NAMES)[number];

export type AudioCueKind = 'ONE_SHOT' | 'LOOP';

interface AudioCueBase {
  /** Opaque semantic identifier owned by the web-level mapper, never inferred by this package. */
  readonly id: string;
  readonly bus: AudioCueBus;
  readonly buffer: AudioBufferLike;
}

/** A short cue which does not need a retained owner. */
export interface OneShotAudioCue extends AudioCueBase {
  readonly kind: 'ONE_SHOT';
}

/** A continuously repeating cue. It can only be started through an explicit loop owner. */
export interface LoopAudioCue extends AudioCueBase {
  readonly kind: 'LOOP';
}

/** The semantic cue union accepted at the package boundary. */
export type AudioCue = OneShotAudioCue | LoopAudioCue;

/** Normalized per-cue gain and optional attack fade. Values are in the inclusive 0–1 range. */
export interface AudioPlaybackOptions {
  readonly gain?: number;
  readonly fadeInMs?: number;
}

/** Handle for stopping a started source. Cancelling an already-ended source is harmless. */
export interface AudioPlaybackHandle {
  readonly cueId: string;
  cancel(fadeOutMs?: number): void;
}

/**
 * Persistable normalized mix preferences. The application owns storage and all UI/textual
 * equivalents; this package only applies the current values to its graph.
 */
export interface AudioSettings {
  readonly masterVolume: number;
  readonly ambienceVolume: number;
  readonly biologyVolume: number;
  readonly uiVolume: number;
  readonly systemVolume: number;
  readonly muted: boolean;
  readonly reducedSensory: boolean;
}

/** Audio Direction's default settings, expressed as normalized 0–1 values. */
export const DEFAULT_AUDIO_SETTINGS: Readonly<AudioSettings> = Object.freeze({
  masterVolume: 0.7,
  ambienceVolume: 0.7,
  biologyVolume: 0.65,
  uiVolume: 0.75,
  systemVolume: 0.75,
  muted: false,
  reducedSensory: false,
});

/** The minimum approved transition duration, used when an existing loop owner is replaced. */
export const DEFAULT_LOOP_REPLACEMENT_FADE_MS = 600;

/** Construction dependencies. Tests can supply both ports without installing a DOM implementation. */
export interface AudioSystemOptions {
  readonly contextFactory?: () => AudioContextLike;
  readonly visibilityPort?: AudioVisibilityPort | null;
  readonly settings?: Partial<AudioSettings>;
}
