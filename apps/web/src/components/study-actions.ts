import type { InterventionToolProjection, ObserverRole } from '@terrarium/game-protocol/client';

export interface InterventionDraft {
  readonly tool: InterventionToolProjection;
  readonly targetId?: string;
  readonly destinationCellId?: string;
}

export interface StudyActions {
  readonly selectRole: (role: ObserverRole) => Promise<void>;
  readonly setLobbyReady: (ready: boolean) => Promise<void>;
  readonly shareObservation: (observationId: string) => Promise<void>;
  readonly createHypothesis: (text: string, tags: readonly string[]) => Promise<void>;
  readonly proposeIntervention: (draft: InterventionDraft) => Promise<void>;
  readonly cancelIntervention: (interventionId: string) => Promise<void>;
  readonly setAdvanceReady: (ready: boolean) => Promise<void>;
  readonly completeWatch: (playbackId: string) => Promise<void>;
  readonly setContinueReady: (ready: boolean) => Promise<void>;
}

export type StudyActionName = keyof StudyActions;

export interface StudyActionState {
  readonly busyAction?: StudyActionName;
}
