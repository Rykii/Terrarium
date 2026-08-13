import { describe, expect, it, vi } from 'vitest';

import {
  ENGINE_CONTRACT_VERSION,
  PROTOCOL_VERSION,
  STUDY_ID,
} from '@terrarium/game-protocol/client';

import {
  InvalidReservationResponseError,
  ReservationApiError,
  ReservationHttpClient,
} from './reservation-http-client';

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const reservation = {
  name: 'terrarium',
  sessionId: 'session-a',
  roomId: 'room-a',
};

describe('ReservationHttpClient', () => {
  it('sends the exact protocol, engine, and content contract for create', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        ok: true,
        protocolVersion: PROTOCOL_VERSION,
        data: {
          experimentId: 'experiment-a',
          seatId: 'SEAT_A',
          inviteCode: 'ABCDEF',
          inviteUrl: 'https://example.test/invite/ABCDEF',
          seatReservation: reservation,
          reservationExpiresAt: '2026-08-13T13:00:00+00:00',
        },
      }),
    );
    const client = new ReservationHttpClient({
      apiBaseUrl: 'https://example.test/',
      contentHash: 'exact-content-hash',
      fetch: fetchMock,
    });

    const response = await client.createExperiment();

    expect(response.seatId).toBe('SEAT_A');
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, request] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://example.test/api/v1/experiments');
    expect(request?.method).toBe('POST');
    expect(JSON.parse(String(request?.body))).toEqual({
      protocolVersion: PROTOCOL_VERSION,
      engineContractVersion: ENGINE_CONTRACT_VERSION,
      contentHash: 'exact-content-hash',
      studyId: STUDY_ID,
    });
  });

  it('uses the strict join endpoint and exact contract', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        ok: true,
        protocolVersion: PROTOCOL_VERSION,
        data: {
          experimentId: 'experiment-a',
          seatId: 'SEAT_B',
          seatReservation: reservation,
          reservationExpiresAt: '2026-08-13T13:00:00+00:00',
        },
      }),
    );
    const client = new ReservationHttpClient({
      contentHash: 'exact-content-hash',
      fetch: fetchMock,
    });

    await client.joinExperiment('ABC/DEF');

    const [url, request] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/v1/invitations/ABC%2FDEF/reservations');
    expect(JSON.parse(String(request?.body))).toEqual({
      protocolVersion: PROTOCOL_VERSION,
      engineContractVersion: ENGINE_CONTRACT_VERSION,
      contentHash: 'exact-content-hash',
    });
  });

  it('parses a protocol failure without exposing an unvalidated body', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          ok: false,
          protocolVersion: PROTOCOL_VERSION,
          error: {
            code: 'PROTOCOL_MISMATCH',
            message: 'Exact contract required',
            retryable: false,
            details: { field: 'contentHash' },
          },
        },
        409,
      ),
    );
    const client = new ReservationHttpClient({
      contentHash: 'exact-content-hash',
      fetch: fetchMock,
    });

    const error = await client.createExperiment().catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ReservationApiError);
    expect(error).toMatchObject({
      status: 409,
      protocolError: { code: 'PROTOCOL_MISMATCH', retryable: false },
    });
  });

  it.each([
    { ok: true, protocolVersion: 2, data: {} },
    { ok: false, protocolVersion: PROTOCOL_VERSION, error: { message: 'not a contract' } },
    { ok: true, protocolVersion: PROTOCOL_VERSION, data: { unexpected: true } },
  ])('rejects malformed or mismatched response %#', async (payload) => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(payload));
    const client = new ReservationHttpClient({
      contentHash: 'exact-content-hash',
      fetch: fetchMock,
    });

    await expect(client.createExperiment()).rejects.toBeInstanceOf(InvalidReservationResponseError);
  });
});
