import { describe, expect, it } from 'vitest';

import {
  ENGINE_CONTRACT_VERSION,
  PROTOCOL_VERSION,
  type LiveConnectionContractV1,
} from '@terrarium/game-protocol/client';

import {
  InvalidLiveCredentialError,
  LiveCredentialStore,
  type SessionStoragePort,
} from './live-credential';

class MemorySessionStorage implements SessionStoragePort {
  readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

const contract: LiveConnectionContractV1 = {
  protocolVersion: PROTOCOL_VERSION,
  engineContractVersion: ENGINE_CONTRACT_VERSION,
  contentHash: 'content-hash',
};

describe('LiveCredentialStore', () => {
  it('binds the live token to experiment, seat, and the exact deployment contract', () => {
    const storage = new MemorySessionStorage();
    const store = new LiveCredentialStore(storage, contract);

    store.write({
      ...contract,
      experimentId: 'experiment-a',
      seatId: 'SEAT_B',
      reconnectionToken: 'room-a:token-a',
    });

    expect([...storage.values.keys()]).toEqual(['terrarium.live-session.experiment-a']);
    expect(store.read('experiment-a')).toEqual({
      ...contract,
      experimentId: 'experiment-a',
      seatId: 'SEAT_B',
      reconnectionToken: 'room-a:token-a',
    });
  });

  it.each([
    { seatId: 'SEAT_C' },
    { contentHash: 'other-content' },
    { protocolVersion: 2 },
    { unexpected: true },
  ])('rejects and clears invalid stored credential %#', (change) => {
    const storage = new MemorySessionStorage();
    storage.setItem(
      'terrarium.live-session.experiment-a',
      JSON.stringify({
        ...contract,
        experimentId: 'experiment-a',
        seatId: 'SEAT_A',
        reconnectionToken: 'room-a:token-a',
        ...change,
      }),
    );
    const store = new LiveCredentialStore(storage, contract);

    expect(() => store.read('experiment-a')).toThrow(InvalidLiveCredentialError);
    expect(storage.getItem('terrarium.live-session.experiment-a')).toBeNull();
  });
});
