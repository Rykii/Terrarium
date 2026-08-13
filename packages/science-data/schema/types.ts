export type SourceId = `source.ref.${string}`;
export type ClaimId = `claim.science.${string}`;
export type SpeciesTaxonId = `taxon.${string}.${string}`;
export type FunctionalGroupId = `taxon.${string}.${string}`;
export type ScienceSubjectId = SpeciesTaxonId | FunctionalGroupId;
export type InteractionId = `interaction.${string}.${string}`;
export type InteractionModelNodeId = `environment.${string}.${string}` | `model.${string}.${string}`;

export type Confidence = "HIGH" | "MEDIUM" | "LOW" | "GAMEPLAY_ONLY";
export type EvidenceLevel = "SCIENTIFIC_FACT" | "SCIENCE_INFORMED_MODEL";
export type GateStatus = "APPROVED" | "HOLD" | "REJECTED";
export type PlayerVisibility =
  | "PUBLIC_SPECIES"
  | "PUBLIC_FUNCTIONAL_GROUP"
  | "RESEARCHER_ONLY"
  | "HIDDEN";

export interface SourceRecord {
  readonly id: SourceId;
  readonly kind:
    | "AUTHORITY_DATABASE"
    | "AGGREGATOR_DATABASE"
    | "PRIMARY_TAXONOMY"
    | "PRIMARY_RESEARCH"
    | "EXPERT_REVISION";
  readonly citation: string;
  readonly year: number;
  readonly doi?: string;
  readonly url: string;
  readonly accessedAt: string;
  readonly reviewedAt: string;
  readonly notes: string;
}

export interface EvidenceClaim {
  readonly id: ClaimId;
  readonly subjectId: ScienceSubjectId;
  readonly category: string;
  readonly statement: string;
  readonly evidenceLevel: EvidenceLevel;
  readonly confidence: Exclude<Confidence, "GAMEPLAY_ONLY">;
  readonly sourceIds: readonly SourceId[];
  readonly locator: string;
  readonly playerFactEligible: boolean;
}

export interface ScienceGate {
  readonly gateStatus: GateStatus;
  readonly playerVisibility: PlayerVisibility;
  readonly taxonomy: GateStatus;
  readonly geography: GateStatus;
  readonly habitat: GateStatus;
  readonly dietInteraction: GateStatus;
  readonly gameplayAbstraction: GateStatus;
  readonly approvedClaimIds: readonly ClaimId[];
  readonly blockedClaimIds: readonly ClaimId[];
  readonly proxyPolicy?: {
    readonly allowedUse: "FUNCTIONAL_GROUP_PROXY_ONLY";
    readonly publicLabel: string;
    readonly prohibitedPresentation: readonly (
      | "SCIENTIFIC_NAME"
      | "SPECIES_LEVEL_FACT"
      | "LOW_CONFIDENCE_FACT"
    )[];
  };
  readonly decision: string;
}

export interface TaxonRecord {
  readonly id: SpeciesTaxonId;
  readonly acceptedScientificName: string;
  readonly authority: string;
  readonly rank: "species";
  readonly acceptedStatus: "ACCEPTED" | "DISPUTED_APPLICATION";
  readonly kingdom: string;
  readonly phylum: string;
  readonly class: string;
  readonly order: string;
  readonly family: string;
  readonly commonNames: Readonly<Record<string, string>>;
  readonly nameHistory: readonly {
    readonly name: string;
    readonly relationship: string;
  }[];
  readonly nameHistoryScope: string;
  readonly taxonomicCaution?: string;
  readonly sourceIds: readonly SourceId[];
  readonly claimIds: readonly ClaimId[];
  readonly scienceGate: ScienceGate;
}

export interface FunctionalGroupRecord {
  readonly id: FunctionalGroupId;
  readonly rank: "functional_group";
  readonly internalLabel: string;
  readonly memberTaxonIds: readonly SpeciesTaxonId[];
  readonly sourceIds: readonly SourceId[];
  readonly claimIds: readonly ClaimId[];
  readonly scienceGate: ScienceGate;
}

export interface ScientificInteraction {
  readonly id: InteractionId;
  readonly actorId: ScienceSubjectId | InteractionModelNodeId;
  readonly type: string;
  readonly targetId: ScienceSubjectId | InteractionModelNodeId;
  readonly evidence: string;
  readonly confidence: Exclude<Confidence, "GAMEPLAY_ONLY">;
  readonly claimIds: readonly ClaimId[];
  readonly modelDirection: string;
  readonly abstraction: string;
}

export interface InteractionModelNode {
  readonly id: InteractionModelNodeId;
  readonly kind: "ENVIRONMENTAL_FACTOR" | "MODEL_INDEX";
  readonly description: string;
}

export interface GeographyRecord {
  readonly taxonId: SpeciesTaxonId;
  readonly japan: string;
  readonly kanto: string;
  readonly seasonFit: string;
  readonly claimIds: readonly ClaimId[];
}

export interface HabitatRecord {
  readonly taxonId?: SpeciesTaxonId;
  readonly functionalGroupId?: FunctionalGroupId;
  readonly uses: readonly string[];
  readonly dependency: string;
  readonly confidence: Exclude<Confidence, "GAMEPLAY_ONLY">;
  readonly claimIds: readonly ClaimId[];
}

export interface DietRecord {
  readonly consumerId: SpeciesTaxonId;
  readonly mode: string;
  readonly resources: readonly string[];
  readonly confidence: Exclude<Confidence, "GAMEPLAY_ONLY">;
  readonly claimIds: readonly ClaimId[];
  readonly notes?: string;
}
