export type StudyId = "study.jp-paddy.living-paddy";
export type EntityContentId = `organism.${string}.${string}`;
export type RosterSlotId = `slot.${string}.${string}`;
export type ScienceSubjectId = `taxon.${string}.${string}`;
export type ClaimId = `claim.science.${string}`;
export type EvidenceMappingId = `abstraction.${string}.${string}`;

export interface PlayerFact {
  readonly text: string;
  readonly claimIds: readonly ClaimId[];
}

export interface GameplayParameter {
  readonly value: number;
  readonly unit: string;
  readonly classification: "GAMEPLAY_ONLY";
  readonly rationale: string;
}

export interface PlayableEntityContent {
  readonly schemaVersion: 1;
  readonly contentId: EntityContentId;
  readonly rosterSlotId: RosterSlotId;
  readonly entityKind: "species" | "functional_group";
  readonly scienceSubjectId: ScienceSubjectId;
  readonly proxyUsage?: {
    readonly allowedStudyIds: readonly StudyId[];
  };
  readonly science: {
    readonly claimIds: readonly ClaimId[];
    readonly playerFacts: readonly PlayerFact[];
    readonly limitations: readonly string[];
  };
  readonly gameplay: {
    readonly role: string;
    readonly parameters: Readonly<Record<string, GameplayParameter>>;
  };
}

export interface GameContentManifest {
  readonly schemaVersion: 1;
  readonly contentVersion: "phase0.1";
  readonly engineContractVersion: 1;
  readonly studyId: StudyId;
  readonly observationDays: 4;
  readonly advanceCount: 3;
  readonly interventionCapacityPerRolePerDay: 2;
  readonly reconnectGraceSeconds: 120;
  readonly observerRoles: readonly ["ENVIRONMENTAL", "BIOLOGICAL"];
  readonly roleBinding: "LOCK_ON_FIRST_SELECTION";
  readonly durableSaveResume: false;
  readonly roster: readonly {
    readonly slotId: RosterSlotId;
    readonly entityContentId: EntityContentId;
    readonly file: string;
  }[];
  readonly evidenceMappingFiles: readonly string[];
}

export interface StudyEvidenceMapping {
  readonly id: EvidenceMappingId;
  readonly evidenceClaimIds: readonly ClaimId[];
  readonly evidence: string;
  readonly model: string;
  readonly abstraction: string;
  readonly confidence: "HIGH" | "MEDIUM";
  readonly parameterClass: "GAMEPLAY_ONLY";
}

export interface StudyEvidenceMappingCollection {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly studyId: StudyId;
  readonly researchQuestion: string;
  readonly mappings: readonly StudyEvidenceMapping[];
  readonly excludedAssertions: readonly {
    readonly assertion: string;
    readonly reason: string;
    readonly claimIds: readonly ClaimId[];
  }[];
}
