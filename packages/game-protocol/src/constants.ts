export const PROTOCOL_VERSION = 1 as const;
export const ENGINE_CONTRACT_VERSION = 1 as const;
export const STUDY_ID = 'study.jp-paddy.living-paddy' as const;
export const LIVE_RECONNECT_GRACE_SECONDS = 120 as const;
export const ROLE_BINDING_POLICY = 'LOCK_ON_FIRST_SELECTION' as const;

export const OBSERVER_ROLES = ['ENVIRONMENTAL', 'BIOLOGICAL'] as const;
export type ObserverRole = (typeof OBSERVER_ROLES)[number];

export const SEAT_IDS = ['SEAT_A', 'SEAT_B'] as const;
export type SeatId = (typeof SEAT_IDS)[number];

export const ENTITY_KINDS = ['species', 'functional_group'] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

export const ROOM_PHASES = [
  'WAITING',
  'OBSERVING',
  'RESOLVING',
  'WATCHING',
  'REFLECTING',
  'COMPLETED',
] as const;
export type RoomPhase = (typeof ROOM_PHASES)[number];

export const PEER_PRESENCES = ['ACTIVE', 'PAUSED_PEER_ABSENT'] as const;
export type PeerPresence = (typeof PEER_PRESENCES)[number];

export const CONNECTION_STATES = ['CONNECTED', 'RECONNECTING', 'LEFT'] as const;
export type ConnectionState = (typeof CONNECTION_STATES)[number];

export const TRENDS = ['RISING', 'FALLING', 'STABLE', 'UNCERTAIN'] as const;
export type Trend = (typeof TRENDS)[number];

export const EVIDENCE_STATUSES = [
  'INSUFFICIENT',
  'CONTRADICTED',
  'WEAKLY_SUPPORTED',
  'SUPPORTED',
  'STRONGLY_SUPPORTED',
] as const;
export type EvidenceStatus = (typeof EVIDENCE_STATUSES)[number];

export const CLIENT_MESSAGE_TYPES = {
  SELECT_ROLE: 'session.role.select',
  SET_LOBBY_READY: 'session.ready.set',
  CREATE_HYPOTHESIS: 'notebook.hypothesis.create',
  SHARE_OBSERVATION: 'notebook.observation.share',
  PROPOSE_INTERVENTION: 'intervention.propose',
  CANCEL_INTERVENTION: 'intervention.cancel',
  SET_ADVANCE_READY: 'day.advance.setReady',
  COMPLETE_WATCH: 'watch.complete',
  SET_CONTINUE_READY: 'reflection.continue.setReady',
} as const;
export type ClientMessageType = (typeof CLIENT_MESSAGE_TYPES)[keyof typeof CLIENT_MESSAGE_TYPES];

export const SERVER_MESSAGE_TYPES = {
  COMMAND_ACCEPTED: 'command.accepted',
  COMMAND_REJECTED: 'command.rejected',
  SESSION_NOTICE: 'session.notice',
} as const;
export type ServerMessageType = (typeof SERVER_MESSAGE_TYPES)[keyof typeof SERVER_MESSAGE_TYPES];

export const SESSION_NOTICE_CODES = ['PEER_DROPPED', 'PEER_RECONNECTED', 'ROOM_PAUSED'] as const;
export type SessionNoticeCode = (typeof SESSION_NOTICE_CODES)[number];

/** Colyseus StateView bit assigned after the first successful role selection. */
export const STATE_VIEW_TAGS = {
  ENVIRONMENTAL: 1,
  BIOLOGICAL: 2,
} as const satisfies Readonly<Record<ObserverRole, number>>;
export type StateViewTag = (typeof STATE_VIEW_TAGS)[ObserverRole];

export const PROTOCOL_ERROR_CODES = [
  'PROTOCOL_MISMATCH',
  'INVALID_PAYLOAD',
  'CAPABILITY_INVALID',
  'RESERVATION_EXPIRED',
  'ROOM_NOT_FOUND',
  'ROOM_FULL',
  'ROLE_TAKEN',
  'ROLE_LOCKED',
  'NOT_AUTHORIZED',
  'WRONG_PHASE',
  'PEER_ABSENT',
  'STALE_REVISION',
  'COMMAND_ID_REUSED',
  'CAPACITY_EXCEEDED',
  'INTERVENTION_INVALID',
  'CONTENT_NOT_VISIBLE',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
] as const;
export type ProtocolErrorCode = (typeof PROTOCOL_ERROR_CODES)[number];

export const INTERVENTION_TYPE_IDS = [
  'intervention.environment.irrigate-patch',
  'intervention.environment.drain-patch',
  'intervention.environment.shade-patch',
  'intervention.environment.no-intervention',
  'intervention.biological.relocate-cluster',
  'intervention.biological.place-refuge',
  'intervention.biological.temporary-exclosure',
  'intervention.biological.no-intervention',
] as const;
export type InterventionTypeId = (typeof INTERVENTION_TYPE_IDS)[number];

export const INTERVENTION_TARGETS = ['WORLD', 'HEX', 'ORGANISM_GROUP'] as const;
export type InterventionTarget = (typeof INTERVENTION_TARGETS)[number];

export const OUTCOME_STATUSES = ['NONE', 'FINAL'] as const;
export type OutcomeStatus = (typeof OUTCOME_STATUSES)[number];

export const STUDY_OUTCOMES = [
  'STABLE',
  'RECOVERING',
  'DECLINING',
  'COLLAPSED',
  'INCONCLUSIVE',
] as const;
export type StudyOutcome = (typeof STUDY_OUTCOMES)[number];

export const TERRAIN_TYPES = [
  'SHALLOW_WATER',
  'MUD',
  'RICE',
  'BANK',
  'DITCH',
  'VEGETATION',
] as const;
export type TerrainType = (typeof TERRAIN_TYPES)[number];

export const WETNESS_BANDS = ['DRY', 'DAMP', 'WET', 'FLOODED'] as const;
export type WetnessBand = (typeof WETNESS_BANDS)[number];

export const LIGHT_BANDS = ['SHADED', 'MIXED', 'BRIGHT'] as const;
export type LightBand = (typeof LIGHT_BANDS)[number];

export const WEATHER_TYPES = ['CLEAR', 'CLOUDY', 'RAIN'] as const;
export type WeatherType = (typeof WEATHER_TYPES)[number];

export const TIME_BANDS = ['MORNING', 'DAY', 'EVENING'] as const;
export type TimeBand = (typeof TIME_BANDS)[number];

export const ENVIRONMENTAL_OBSERVATION_KINDS = [
  'WATER',
  'SOIL_MOISTURE',
  'TEMPERATURE',
  'LIGHT',
  'FERTILITY',
  'DETRITUS',
  'WEATHER_TREND',
] as const;
export type EnvironmentalObservationKind = (typeof ENVIRONMENTAL_OBSERVATION_KINDS)[number];

export const BIOLOGICAL_OBSERVATION_KINDS = [
  'POPULATION_TREND',
  'FEEDING',
  'BREEDING',
  'MOVEMENT',
  'PREDATION_TRACE',
  'STRESS',
  'MORTALITY',
  'HABITAT_PREFERENCE',
] as const;
export type BiologicalObservationKind = (typeof BIOLOGICAL_OBSERVATION_KINDS)[number];

export const PLAYBACK_STATUSES = ['NONE', 'READY', 'PLAYING', 'COMPLETE'] as const;
export type PlaybackStatus = (typeof PLAYBACK_STATUSES)[number];

export const PLAYBACK_CUES = [
  'WATER_CHANGED',
  'ENTITY_MOVED',
  'FEEDING',
  'PREDATION',
  'STRESS',
  'BREEDING',
  'MORTALITY',
  'VEGETATION_CHANGED',
  'WEATHER_CHANGED',
] as const;
export type PlaybackCue = (typeof PLAYBACK_CUES)[number];

export const MAGNITUDE_BANDS = ['SUBTLE', 'VISIBLE', 'MAJOR'] as const;
export type MagnitudeBand = (typeof MAGNITUDE_BANDS)[number];
