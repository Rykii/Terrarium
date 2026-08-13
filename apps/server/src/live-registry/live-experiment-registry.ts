import { randomInt } from 'node:crypto';

import type { SeatId } from '@terrarium/game-protocol';

const INVITE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const INVITE_CODE_LENGTH = 6;
const MAX_INVITE_CODE_ATTEMPTS = 64;

type Clock = () => number;

type SecondSeatState =
  | Readonly<{ kind: 'AVAILABLE' }>
  | Readonly<{ attempt: symbol; kind: 'RESERVING' }>
  | Readonly<{ expiresAt: number; kind: 'RESERVED' }>
  | Readonly<{ kind: 'OCCUPIED' }>;

interface LiveExperimentRecord {
  readonly experimentId: string;
  readonly inviteCode: string;
  readonly inviteExpiresAt: number;
  readonly roomId: string;
  secondSeat: SecondSeatState;
}

export interface LiveExperimentRegistryOptions {
  readonly clock?: Clock;
  readonly inviteTtlMs?: number;
  readonly reservationTtlMs?: number;
}

export interface RegisteredLiveExperiment {
  readonly creatorReservationExpiresAt: number;
  readonly experimentId: string;
  readonly inviteCode: string;
  readonly inviteExpiresAt: number;
  readonly roomId: string;
}

export type BeginSecondSeatReservationResult =
  | Readonly<{ status: 'CAPABILITY_INVALID' }>
  | Readonly<{ status: 'RESERVATION_EXPIRED' }>
  | Readonly<{ status: 'ROOM_FULL' }>
  | Readonly<{
      status: 'READY';
      reservation: PendingSecondSeatReservation;
    }>;

export interface CommittedSecondSeatReservation {
  readonly experimentId: string;
  readonly reservationExpiresAt: number;
  readonly roomId: string;
  readonly seatId: Extract<SeatId, 'SEAT_B'>;
}

export interface PendingSecondSeatReservation {
  readonly experimentId: string;
  readonly roomId: string;
  readonly seatId: Extract<SeatId, 'SEAT_B'>;
  commit(): CommittedSecondSeatReservation | undefined;
  release(): void;
}

function positiveInteger(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive safe integer.`);
  }
  return value;
}

/**
 * Process-local invite capability and second-seat reservation registry.
 * Invite capabilities deliberately use the six-character UX alphabet and a
 * cryptographically secure, unbiased Node.js random source.
 */
export class LiveExperimentRegistry {
  readonly #clock: Clock;
  readonly #inviteTtlMs: number;
  readonly #reservationTtlMs: number;
  readonly #recordsByInvite = new Map<string, LiveExperimentRecord>();
  readonly #inviteByExperiment = new Map<string, string>();

  constructor(options: LiveExperimentRegistryOptions = {}) {
    this.#clock = options.clock ?? Date.now;
    this.#inviteTtlMs = positiveInteger(options.inviteTtlMs ?? 15 * 60_000, 'inviteTtlMs');
    this.#reservationTtlMs = positiveInteger(
      options.reservationTtlMs ?? 15_000,
      'reservationTtlMs',
    );
  }

  registerExperiment(experimentId: string, roomId: string): RegisteredLiveExperiment {
    this.#purgeExpiredInvites();

    if (this.#inviteByExperiment.has(experimentId)) {
      throw new Error('The experiment is already registered.');
    }
    const inviteCode = this.#generateUniqueInviteCode();
    const now = this.#clock();
    const creatorReservationExpiresAt = now + this.#reservationTtlMs;
    const inviteExpiresAt = now + this.#inviteTtlMs;
    const record: LiveExperimentRecord = {
      experimentId,
      inviteCode,
      inviteExpiresAt,
      roomId,
      secondSeat: { kind: 'AVAILABLE' },
    };

    this.#recordsByInvite.set(inviteCode, record);
    this.#inviteByExperiment.set(experimentId, inviteCode);

    return Object.freeze({
      creatorReservationExpiresAt,
      experimentId,
      inviteCode,
      inviteExpiresAt,
      roomId,
    });
  }

  beginSecondSeatReservation(inviteCode: string): BeginSecondSeatReservationResult {
    const record = this.#recordsByInvite.get(inviteCode);
    if (record === undefined) {
      return Object.freeze({ status: 'CAPABILITY_INVALID' });
    }

    const now = this.#clock();
    if (record.inviteExpiresAt <= now) {
      this.#deleteExpiredInviteIfUnused(record, now);
      return Object.freeze({ status: 'RESERVATION_EXPIRED' });
    }

    if (record.secondSeat.kind === 'RESERVED' && record.secondSeat.expiresAt <= now) {
      record.secondSeat = { kind: 'AVAILABLE' };
    }

    if (record.secondSeat.kind !== 'AVAILABLE') {
      return Object.freeze({ status: 'ROOM_FULL' });
    }

    const attempt = Symbol('second-seat-reservation');
    record.secondSeat = { attempt, kind: 'RESERVING' };
    let finished = false;

    const reservation: PendingSecondSeatReservation = Object.freeze({
      experimentId: record.experimentId,
      roomId: record.roomId,
      seatId: 'SEAT_B' as const,
      commit: (): CommittedSecondSeatReservation | undefined => {
        if (finished) {
          return undefined;
        }
        finished = true;

        const current = this.#recordsByInvite.get(inviteCode);
        if (
          current === undefined ||
          current.secondSeat.kind !== 'RESERVING' ||
          current.secondSeat.attempt !== attempt
        ) {
          return undefined;
        }

        const reservationExpiresAt = this.#clock() + this.#reservationTtlMs;
        current.secondSeat = { expiresAt: reservationExpiresAt, kind: 'RESERVED' };
        return Object.freeze({
          experimentId: current.experimentId,
          reservationExpiresAt,
          roomId: current.roomId,
          seatId: 'SEAT_B' as const,
        });
      },
      release: (): void => {
        if (finished) {
          return;
        }
        finished = true;

        const current = this.#recordsByInvite.get(inviteCode);
        if (
          current !== undefined &&
          current.secondSeat.kind === 'RESERVING' &&
          current.secondSeat.attempt === attempt
        ) {
          current.secondSeat = { kind: 'AVAILABLE' };
        }
      },
    });

    return Object.freeze({ reservation, status: 'READY' });
  }

  markSecondSeatOccupied(experimentId: string): boolean {
    const record = this.#findByExperimentId(experimentId);
    if (record === undefined || record.secondSeat.kind !== 'RESERVED') {
      return false;
    }
    record.secondSeat = { kind: 'OCCUPIED' };
    return true;
  }

  /** Releases a final-leave second seat only while it has never bound a role. */
  releaseUnoccupiedSecondSeat(experimentId: string): boolean {
    const record = this.#findByExperimentId(experimentId);
    if (record === undefined || record.secondSeat.kind !== 'RESERVED') {
      return false;
    }
    record.secondSeat = { kind: 'AVAILABLE' };
    return true;
  }

  removeExperiment(experimentId: string): boolean {
    const record = this.#findByExperimentId(experimentId);
    if (record === undefined) {
      return false;
    }
    this.#deleteRecord(record);
    return true;
  }

  #deleteRecord(record: LiveExperimentRecord): void {
    this.#recordsByInvite.delete(record.inviteCode);
    this.#inviteByExperiment.delete(record.experimentId);
  }

  #deleteExpiredInviteIfUnused(record: LiveExperimentRecord, now: number): void {
    if (
      record.secondSeat.kind === 'RESERVING' ||
      record.secondSeat.kind === 'OCCUPIED' ||
      (record.secondSeat.kind === 'RESERVED' && record.secondSeat.expiresAt > now)
    ) {
      return;
    }
    this.#deleteRecord(record);
  }

  #findByExperimentId(experimentId: string): LiveExperimentRecord | undefined {
    const inviteCode = this.#inviteByExperiment.get(experimentId);
    return inviteCode === undefined ? undefined : this.#recordsByInvite.get(inviteCode);
  }

  #generateUniqueInviteCode(): string {
    for (let attempt = 0; attempt < MAX_INVITE_CODE_ATTEMPTS; attempt += 1) {
      let inviteCode = '';
      for (let index = 0; index < INVITE_CODE_LENGTH; index += 1) {
        inviteCode += INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)];
      }
      if (!this.#recordsByInvite.has(inviteCode)) {
        return inviteCode;
      }
    }
    throw new Error('A unique invite capability could not be generated.');
  }

  #purgeExpiredInvites(): void {
    const now = this.#clock();
    for (const record of this.#recordsByInvite.values()) {
      if (record.inviteExpiresAt <= now) {
        this.#deleteExpiredInviteIfUnused(record, now);
      }
    }
  }
}
