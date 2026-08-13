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

  it('releases an unoccupied second seat so the same invite can reserve it again', () => {
    const registry = new LiveExperimentRegistry();
    const experiment = registry.registerExperiment('experiment-1', 'room-1');
    const initialReservation = registry.beginSecondSeatReservation(experiment.inviteCode);
    if (initialReservation.status !== 'READY') {
      throw new Error('Expected a pending reservation.');
    }
    initialReservation.reservation.commit();

    expect(registry.releaseUnoccupiedSecondSeat('experiment-1')).toBe(true);
    expect(registry.beginSecondSeatReservation(experiment.inviteCode).status).toBe('READY');
  });

  it('does not release an available, reserving, occupied, or unknown second seat', () => {
    const registry = new LiveExperimentRegistry();
    const available = registry.registerExperiment('available', 'room-available');
    const reserving = registry.registerExperiment('reserving', 'room-reserving');
    const occupied = registry.registerExperiment('occupied', 'room-occupied');

    expect(registry.releaseUnoccupiedSecondSeat(available.experimentId)).toBe(false);

    const pendingReservation = registry.beginSecondSeatReservation(reserving.inviteCode);
    if (pendingReservation.status !== 'READY') {
      throw new Error('Expected a pending reservation.');
    }
    expect(registry.releaseUnoccupiedSecondSeat('reserving')).toBe(false);
    expect(pendingReservation.reservation.commit()).toMatchObject({
      experimentId: 'reserving',
      roomId: 'room-reserving',
      seatId: 'SEAT_B',
    });

    const occupiedReservation = registry.beginSecondSeatReservation(occupied.inviteCode);
    if (occupiedReservation.status !== 'READY') {
      throw new Error('Expected a pending reservation.');
    }
    occupiedReservation.reservation.commit();
    expect(registry.markSecondSeatOccupied('occupied')).toBe(true);
    expect(registry.releaseUnoccupiedSecondSeat('occupied')).toBe(false);
    expect(registry.beginSecondSeatReservation(occupied.inviteCode).status).toBe('ROOM_FULL');
    expect(registry.releaseUnoccupiedSecondSeat('unknown')).toBe(false);
  });

  it('can release an expired reservation without overriding invite capability expiry', () => {
    let now = 40_000;
    const registry = new LiveExperimentRegistry({
      clock: () => now,
      inviteTtlMs: 1_000,
      reservationTtlMs: 100,
    });
    const experiment = registry.registerExperiment('experiment-1', 'room-1');
    const pendingReservation = registry.beginSecondSeatReservation(experiment.inviteCode);
    if (pendingReservation.status !== 'READY') {
      throw new Error('Expected a pending reservation.');
    }
    pendingReservation.reservation.commit();

    now += 100;
    expect(registry.releaseUnoccupiedSecondSeat('experiment-1')).toBe(true);
    expect(registry.beginSecondSeatReservation(experiment.inviteCode).status).toBe('READY');

    now += 900;
    expect(registry.beginSecondSeatReservation(experiment.inviteCode).status).toBe(
      'RESERVATION_EXPIRED',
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
