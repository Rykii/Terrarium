import { describe, expect, it } from 'vitest';

import type {
  ClientProjection,
  CreateExperimentResponse,
  JoinExperimentResponse,
} from '@terrarium/game-protocol/client';

import type { AudioRuntimePort, AudioRuntimeSnapshot } from '../audio';
import { projectionFixture } from '../pages/study/test-fixture';
import type { GameSessionClient } from '../session';
import { TerrariumApplication, type ApplicationAudioOwner } from './application-owner';
import type { AppNavigationPort } from './dependencies';
import { inviteCodeFromInput, parseStartupIntent } from './route-state';

const seatReservation = {
  name: 'terrarium_room',
  sessionId: 'session-a',
  roomId: 'room-a',
} as const;

const createResponse: CreateExperimentResponse = {
  experimentId: 'experiment-created',
  seatId: 'SEAT_A',
  inviteCode: 'ABC123',
  inviteUrl: 'https://example.test/invite/ABC123',
  seatReservation,
  reservationExpiresAt: '2026-08-13T15:00:00+00:00',
};

const joinResponse: JoinExperimentResponse = {
  experimentId: 'experiment-joined',
  seatId: 'SEAT_B',
  seatReservation: { ...seatReservation, sessionId: 'session-b' },
  reservationExpiresAt: '2026-08-13T15:00:00+00:00',
};

class FakeSession {
  readonly listeners = new Set<() => void>();
  readonly connected: string[] = [];
  reconnectCalls = 0;
  disconnectCalls = 0;
  projection: ClientProjection | undefined;

  connect(reservation: CreateExperimentResponse | JoinExperimentResponse): Promise<void> {
    this.connected.push(reservation.experimentId);
    this.projection = projectionFixture({ phase: 'WAITING' });
    return Promise.resolve();
  }

  reconnect(): Promise<boolean> {
    this.reconnectCalls += 1;
    this.projection = projectionFixture();
    return Promise.resolve(true);
  }

  disconnect(): Promise<void> {
    this.disconnectCalls += 1;
    this.projection = undefined;
    for (const listener of this.listeners) {
      listener();
    }
    return Promise.resolve();
  }

  getSnapshot(): ClientProjection {
    if (this.projection === undefined) {
      throw new Error('No snapshot');
    }
    return this.projection;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

class FakeRuntime implements AudioRuntimePort {
  subscribe(): () => void {
    return () => undefined;
  }
  getSnapshot(): AudioRuntimeSnapshot {
    return { state: 'READY', message: '', canUnlock: false, failedCueCount: 0 };
  }
  unlock(): Promise<void> {
    return Promise.resolve();
  }
  apply(): void {}
  reset(): void {}
  dispose(): void {}
}

function audioOwner(): ApplicationAudioOwner {
  return {
    runtime: new FakeRuntime(),
    start: () => undefined,
    reset: () => undefined,
    dispose: () => undefined,
  };
}

function navigation(initialUrl = 'https://example.test/'): AppNavigationPort & {
  readonly paths: string[];
} {
  const paths: string[] = [];
  return {
    initialUrl,
    paths,
    showHome: () => paths.push('/'),
    showStudy: (experimentId) => paths.push(`/study/${experimentId}`),
  };
}

describe('route application owner', () => {
  it('composes create and join reservations into the same injected session owner', async () => {
    const session = new FakeSession();
    const nav = navigation();
    const reservations = {
      createCalls: 0,
      joinCodes: [] as string[],
      createExperiment(): Promise<CreateExperimentResponse> {
        this.createCalls += 1;
        return Promise.resolve(createResponse);
      },
      joinExperiment(code: string): Promise<JoinExperimentResponse> {
        this.joinCodes.push(code);
        return Promise.resolve(joinResponse);
      },
    };
    const application = new TerrariumApplication({
      session: session as unknown as GameSessionClient,
      reservations,
      audio: audioOwner(),
      navigation: nav,
    });

    await application.create();
    expect(application.getSnapshot()).toMatchObject({
      screen: 'STUDY',
      experimentId: 'experiment-created',
      invite: { inviteCode: 'ABC123' },
    });
    expect(session.connected).toEqual(['experiment-created']);

    await application.returnHome();
    await application.join('https://example.test/invite/DEF456');
    expect(reservations.joinCodes).toEqual(['DEF456']);
    expect(session.connected).toEqual(['experiment-created', 'experiment-joined']);
    expect(application.getSnapshot()).toMatchObject({
      screen: 'STUDY',
      experimentId: 'experiment-joined',
    });
  });

  it('deduplicates reconnect start calls as React StrictMode probes the start effect', async () => {
    const session = new FakeSession();
    const application = new TerrariumApplication({
      session: session as unknown as GameSessionClient,
      reservations: {
        createExperiment: () => Promise.resolve(createResponse),
        joinExperiment: () => Promise.resolve(joinResponse),
      },
      audio: audioOwner(),
      navigation: navigation('https://example.test/study/experiment-live'),
    });

    await Promise.all([application.start(), application.start()]);
    expect(session.reconnectCalls).toBe(1);
    expect(application.getSnapshot()).toMatchObject({
      screen: 'STUDY',
      experimentId: 'experiment-live',
    });
  });

  it('parses explicit invite and reconnect URLs without retaining unrelated path data', () => {
    expect(inviteCodeFromInput('ABC 123')).toBe('ABC123');
    expect(inviteCodeFromInput('https://example.test/join/DEF456')).toBe('DEF456');
    expect(inviteCodeFromInput('https://example.test/not-an-invite')).toBeUndefined();
    expect(parseStartupIntent('https://example.test/join/DEF456')).toEqual({
      kind: 'LANDING',
      inviteInput: 'DEF456',
    });
    expect(parseStartupIntent('https://example.test/study/experiment-1')).toEqual({
      kind: 'RECONNECT',
      experimentId: 'experiment-1',
    });
  });
});
