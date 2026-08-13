import {
  createExperimentApiResponseSchema,
  createExperimentRequestSchema,
  contentHashSchema,
  ENGINE_CONTRACT_VERSION,
  inviteCodeSchema,
  joinExperimentApiResponseSchema,
  joinExperimentRequestSchema,
  PROTOCOL_VERSION,
  STUDY_ID,
  type CreateExperimentResponse,
  type JoinExperimentResponse,
  type ProtocolError,
} from '@terrarium/game-protocol/client';

export class ReservationApiError extends Error {
  constructor(
    readonly status: number,
    readonly protocolError: ProtocolError,
  ) {
    super(protocolError.message);
    this.name = 'ReservationApiError';
  }
}

export class InvalidReservationResponseError extends Error {
  constructor(readonly status: number) {
    super('The reservation service returned an invalid protocol response');
    this.name = 'InvalidReservationResponseError';
  }
}

export interface ReservationHttpClientOptions {
  readonly apiBaseUrl?: string;
  readonly contentHash: string;
  readonly fetch?: typeof fetch;
}

function endpoint(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/$/, '')}${path}`;
}

export class ReservationHttpClient {
  readonly #baseUrl: string;
  readonly #contentHash: string;
  readonly #fetch: typeof fetch;

  constructor(options: ReservationHttpClientOptions) {
    this.#baseUrl = options.apiBaseUrl ?? '';
    this.#contentHash = contentHashSchema.parse(options.contentHash);
    this.#fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  createExperiment(): Promise<CreateExperimentResponse> {
    const request = createExperimentRequestSchema.parse({
      protocolVersion: PROTOCOL_VERSION,
      engineContractVersion: ENGINE_CONTRACT_VERSION,
      contentHash: this.#contentHash,
      studyId: STUDY_ID,
    });
    return this.post(
      endpoint(this.#baseUrl, '/api/v1/experiments'),
      request,
      createExperimentApiResponseSchema,
    );
  }

  joinExperiment(inviteCode: string): Promise<JoinExperimentResponse> {
    const parsedInviteCode = inviteCodeSchema.parse(inviteCode);
    const request = joinExperimentRequestSchema.parse({
      protocolVersion: PROTOCOL_VERSION,
      engineContractVersion: ENGINE_CONTRACT_VERSION,
      contentHash: this.#contentHash,
    });
    return this.post(
      endpoint(
        this.#baseUrl,
        `/api/v1/invitations/${encodeURIComponent(parsedInviteCode)}/reservations`,
      ),
      request,
      joinExperimentApiResponseSchema,
    );
  }

  private async post<TData>(
    url: string,
    request: unknown,
    schema: {
      safeParse(
        value: unknown,
      ):
        | { success: true; data: { ok: true; data: TData } | { ok: false; error: ProtocolError } }
        | { success: false };
    },
  ): Promise<TData> {
    const response = await this.#fetch(url, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: JSON.stringify(request),
    });

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new InvalidReservationResponseError(response.status);
    }

    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new InvalidReservationResponseError(response.status);
    }
    if (!parsed.data.ok) {
      if (response.ok) {
        throw new InvalidReservationResponseError(response.status);
      }
      throw new ReservationApiError(response.status, parsed.data.error);
    }
    if (!response.ok) {
      throw new InvalidReservationResponseError(response.status);
    }
    return parsed.data.data;
  }
}
