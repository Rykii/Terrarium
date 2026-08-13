export type Confidence = "HIGH" | "MEDIUM" | "LOW" | "GAMEPLAY_ONLY";

export type SpeciesContentStatus =
  | "SCIENCE_GATE_PASS"
  | "FUNCTIONAL_PROXY_FOR_HELD_TAXON";

export interface PlayerFact {
  readonly text: string;
  readonly claimIds: readonly string[];
}

export interface GameplayParameter {
  readonly value: number;
  readonly unit: string;
  readonly classification: "GAMEPLAY_ONLY";
  readonly rationale: string;
}

export interface SpeciesContent {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly rosterSlot: string;
  readonly contentStatus: SpeciesContentStatus;
  readonly scientificName: string | null;
  readonly heldCandidateTaxonId?: string;
  readonly names: Readonly<Record<string, string>>;
  readonly science: {
    readonly claimIds: readonly string[];
    readonly playerFacts: readonly PlayerFact[];
    readonly limitations: readonly string[];
  };
  readonly gameplay: {
    readonly role: string;
    readonly modelEntity: string;
    readonly parameters: Readonly<Record<string, GameplayParameter>>;
  };
}
