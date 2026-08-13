import { describe, expect, it } from 'vitest';

import { LiveExperimentRegistry } from './live-experiment-registry.js';

describe('LiveExperimentRegistry', () => {
  it('issues a CSPRNG-backed six-character invite and atomically leases the second seat', () => {
    let now = 1_000;
    const registry = new LiveExperimentRegistry({
      clock: () => now,
      inviteTtlMs: 5_000,
      reservationTtlMs: 500,
    });

    const experiment = registry.registerExperiment('experiment-1', 'room-1');
    expect(experiment.inviteCode).toMatch(/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
    expect(experiment.creatorReservationExpiresAt).toBe(1_500);
    expect(Object.isFrozen(experiment)).toBe(true);

    const first = registry.beginSecondSeatReservation(experiment.inviteCode);
    expect(first.status).toBe('READY');
    expect(registry.beginSecondSeatReservation(experiment.inviteCode).status).toBe('ROOM_FULL');
    if (first.status !== 'READY') {
      throw new Error('Expected a pending reservation.');
    }

    first.reservation.release();
    const retry = registry.beginSecondSeatReservation(experiment.inviteCode);
    expect(retry.status).toBe('READY');
    if (retry.status !== 'READY') {
      throw new Error('Expected a retried reservation.');
    }

    const committed = retry.reservation.commit();
    expect(committed).toMatchObject({
      experimentId: 'experiment-1',
      reservationExpiresAt: 1_500,
      roomId: 'room-1',
      seatId: 'SEAT_B',
    });
    expect(registry.beginSecondSeatReservation(experiment.inviteCode).status).toBe('ROOM_FULL');

    now = 1_500;
    expect(registry.beginSecondSeatReservation(experiment.inviteCode).status).toBe('READY');
  });

  it('keeps an occupied second seat closed and removes disposed experiments', () => {
    let now = 10_000;
    const registry = new LiveExperimentRegistry({
      clock: () => now,
      inviteTtlMs: 5_000,
      reservationTtlMs: 100,
    });
    const experiment = registry.registerExperiment('experiment-1', 'room-1');
    const pending = registry.beginSecondSeatReservation(experiment.inviteCode);
    if (pending.status !== 'READY') {
      throw new Error('Expected a pending reservation.');
    }
    pending.reservation.commit();
    expect(registry.markSecondSeatOccupied('experiment-1')).toBe(true);

    now += 1_000;
    expect(registry.beginSecondSeatReservation(experiment.inviteCode).status).toBe('ROOM_FULL');
    expect(registry.removeExperiment('experiment-1')).toBe(true);
    expect(registry.beginSecondSeatReservation(experiment.inviteCode).status).toBe(
      'CAPABILITY_INVALID',
    );
  });

  it('rejects an expired invite capability', () => {
    let now = 20_000;
    const registry = new LiveExperimentRegistry({
      clock: () => now,
      inviteTtlMs: 1_000,
    });
    const experiment = registry.registerExperiment('experiment-1', 'room-1');

    now += 1_000;
    expect(registry.beginSecondSeatReservation(experiment.inviteCode).status).toBe(
      'RESERVATION_EXPIRED',
    );
  });

  it('does not revoke an in-flight reservation when the invite expires', () => {
    let now = 30_000;
    const registry = new LiveExperimentRegistry({
      clock: () => now,
      inviteTtlMs: 100,
    });
    const experiment = registry.registerExperiment('experiment-1', 'room-1');
    const pending = registry.beginSecondSeatReservation(experiment.inviteCode);
    if (pending.status !== 'READY') {
      throw new Error('Expected a pending reservation.');
    }

    now += 100;
    expect(registry.beginSecondSeatReservation(experiment.inviteCode).status).toBe(
      'RESERVATION_EXPIRED',
    );
    expect(pending.reservation.commit()).toMatchObject({
      experimentId: 'experiment-1',
      roomId: 'room-1',
      seatId: 'SEAT_B',
    });
  });
});
