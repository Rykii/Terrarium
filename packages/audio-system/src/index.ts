/**
 * Browser-only audio playback kernel. Callers provide already-approved, visible AudioCue values;
 * this package deliberately contains no room, protocol, content, or Study cue mapping knowledge.
 */
export { AudioSystem } from './audio-system.js';
export {
  AUDIO_CUE_BUS_NAMES,
  AUDIO_MIX_BUS_NAMES,
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_LOOP_REPLACEMENT_FADE_MS,
  type AudioBufferLike,
  type AudioBufferSourceNodeLike,
  type AudioContextLike,
  type AudioCue,
  type AudioCueBus,
  type AudioCueKind,
  type AudioGainNodeLike,
  type AudioMixBus,
  type AudioNodeLike,
  type AudioParamLike,
  type AudioPlaybackHandle,
  type AudioPlaybackOptions,
  type AudioSettings,
  type AudioSystemOptions,
  type AudioVisibilityPort,
  type LoopAudioCue,
  type OneShotAudioCue,
} from './types.js';
