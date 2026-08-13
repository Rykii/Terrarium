export type Confidence = "HIGH" | "MEDIUM" | "LOW" | "GAMEPLAY_ONLY";
export type EvidenceLevel = "SCIENTIFIC_FACT" | "SCIENCE_INFORMED_MODEL";
export type ScienceGateStatus = "PASS" | "HOLD" | "EXCLUDED";

export interface SourceRecord {
  readonly id: string;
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
  readonly id: string;
  readonly subjectId: string;
  readonly category: string;
  readonly statement: string;
  readonly evidenceLevel: EvidenceLevel;
  readonly confidence: Exclude<Confidence, "GAMEPLAY_ONLY">;
  readonly sourceIds: readonly string[];
  readonly locator: string;
  readonly playerFactEligible: boolean;
}

export interface ScienceGate {
  readonly overall: ScienceGateStatus;
  readonly taxonomy: ScienceGateStatus;
  readonly geography: ScienceGateStatus;
  readonly habitat: ScienceGateStatus;
  readonly dietInteraction: ScienceGateStatus;
  readonly gameplayAbstraction: ScienceGateStatus;
  readonly decision: string;
}

export interface TaxonRecord {
  readonly id: string;
  readonly acceptedName: string;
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
  readonly sourceIds: readonly string[];
  readonly claimIds: readonly string[];
  readonly scienceGate: ScienceGate;
}

export interface ScientificInteraction {
  readonly id: string;
  readonly sourceId: string;
  readonly type: string;
  readonly targetId: string;
  readonly evidence: string;
  readonly confidence: Exclude<Confidence, "GAMEPLAY_ONLY">;
  readonly claimIds: readonly string[];
  readonly modelDirection: string;
  readonly abstraction: string;
}

export interface GeographyRecord {
  readonly taxonId: string;
  readonly japan: string;
  readonly kanto: string;
  readonly seasonFit: string;
  readonly claimIds: readonly string[];
}

export interface HabitatRecord {
  readonly taxonId?: string;
  readonly functionalGroupId?: string;
  readonly uses: readonly string[];
  readonly dependency: string;
  readonly confidence: Exclude<Confidence, "GAMEPLAY_ONLY">;
  readonly claimIds: readonly string[];
}

export interface DietRecord {
  readonly consumerId: string;
  readonly mode: string;
  readonly resources: readonly string[];
  readonly confidence: Exclude<Confidence, "GAMEPLAY_ONLY">;
  readonly claimIds: readonly string[];
  readonly notes?: string;
}
