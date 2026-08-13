import {
  ENGINE_CONTRACT_VERSION,
  liveConnectionContractV1Schema,
  liveReconnectionTokenSchema,
  PROTOCOL_VERSION,
  protocolIdSchema,
  SEAT_IDS,
  type LiveConnectionContractV1,
  type LiveReconnectionToken,
  type SeatId,
} from '@terrarium/game-protocol/client';

const STORAGE_PREFIX = 'terrarium.live-session.';
const CREDENTIAL_KEYS = [
  'protocolVersion',
  'engineContractVersion',
  'contentHash',
  'experimentId',
  'seatId',
  'reconnectionToken',
] as const;

export interface SessionStoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface LiveSessionCredential extends LiveConnectionContractV1 {
  readonly experimentId: string;
  readonly seatId: SeatId;
  readonly reconnectionToken: LiveReconnectionToken;
}

export class InvalidLiveCredentialError extends Error {
  constructor() {
    super('The stored live-room credential is invalid or belongs to a different deployment');
    this.name = 'InvalidLiveCredentialError';
  }
}

function credentialKey(experimentId: string): string {
  return `${STORAGE_PREFIX}${encodeURIComponent(experimentId)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasExactCredentialKeys(value: Record<string, unknown>): boolean {
  const keys = Object.keys(value).sort();
  return (
    keys.length === CREDENTIAL_KEYS.length && CREDENTIAL_KEYS.every((key) => keys.includes(key))
  );
}

function isSeatId(value: unknown): value is SeatId {
  return typeof value === 'string' && SEAT_IDS.some((seatId) => seatId === value);
}

function parseCredential(
  value: unknown,
  experimentId: string,
  expectedContract: LiveConnectionContractV1,
): LiveSessionCredential {
  if (!isRecord(value) || !hasExactCredentialKeys(value)) {
    throw new InvalidLiveCredentialError();
  }

  const contract = liveConnectionContractV1Schema.safeParse({
    protocolVersion: value.protocolVersion,
    engineContractVersion: value.engineContractVersion,
    contentHash: value.contentHash,
  });
  const parsedExperimentId = protocolIdSchema.safeParse(value.experimentId);
  const token = liveReconnectionTokenSchema.safeParse(value.reconnectionToken);
  if (
    !contract.success ||
    !parsedExperimentId.success ||
    parsedExperimentId.data !== experimentId ||
    !isSeatId(value.seatId) ||
    !token.success ||
    contract.data.protocolVersion !== expectedContract.protocolVersion ||
    contract.data.engineContractVersion !== expectedContract.engineContractVersion ||
    contract.data.contentHash !== expectedContract.contentHash
  ) {
    throw new InvalidLiveCredentialError();
  }

  return Object.freeze({
    protocolVersion: PROTOCOL_VERSION,
    engineContractVersion: ENGINE_CONTRACT_VERSION,
    contentHash: contract.data.contentHash,
    experimentId: parsedExperimentId.data,
    seatId: value.seatId,
    reconnectionToken: token.data,
  });
}

export class LiveCredentialStore {
  constructor(
    private readonly storage: SessionStoragePort,
    private readonly expectedContract: LiveConnectionContractV1,
  ) {}

  read(experimentId: string): LiveSessionCredential | undefined {
    const parsedExperimentId = protocolIdSchema.parse(experimentId);
    const key = credentialKey(parsedExperimentId);
    const stored = this.storage.getItem(key);
    if (stored === null) {
      return undefined;
    }

    try {
      return parseCredential(
        JSON.parse(stored) as unknown,
        parsedExperimentId,
        this.expectedContract,
      );
    } catch (error) {
      this.storage.removeItem(key);
      if (error instanceof InvalidLiveCredentialError) {
        throw error;
      }
      throw new InvalidLiveCredentialError();
    }
  }

  write(credential: LiveSessionCredential): void {
    const parsed = parseCredential(credential, credential.experimentId, this.expectedContract);
    this.storage.setItem(credentialKey(parsed.experimentId), JSON.stringify(parsed));
  }

  remove(experimentId: string): void {
    this.storage.removeItem(credentialKey(protocolIdSchema.parse(experimentId)));
  }
}
