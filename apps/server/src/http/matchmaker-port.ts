import type {
  ENGINE_CONTRACT_VERSION,
  PROTOCOL_VERSION,
  STUDY_ID,
  SeatId,
  SeatReservationV1,
} from '@terrarium/game-protocol';

export interface ExperimentSeatReservationOptions {
  readonly contentHash: string;
  readonly engineContractVersion: typeof ENGINE_CONTRACT_VERSION;
  readonly experimentId?: string;
  readonly protocolVersion: typeof PROTOCOL_VERSION;
  readonly seatId: SeatId;
  readonly studyId: typeof STUDY_ID;
}

/**
 * Narrow adapter over Colyseus matchmaking. The composition root resolves a
 * room ID to the locked matchmaker's room cache before calling reserveSeatFor.
 */
export interface ExperimentMatchmakerPort {
  create(roomName: string, options: ExperimentSeatReservationOptions): Promise<SeatReservationV1>;
  reserveSeatFor(
    roomId: string,
    options: ExperimentSeatReservationOptions,
  ): Promise<SeatReservationV1>;
}
