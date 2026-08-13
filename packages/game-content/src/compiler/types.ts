import type { InitialWorld, SimulationContent, Sha256Hash } from '@terrarium/simulation-core';

import type { ScienceDataDocuments } from '@terrarium/science-data';

import type {
  AuthoredContentManifest,
  EvidenceRule,
  GameplayAbstraction,
  InteractionDefinition,
  ModelUnit,
  ObservationTemplate,
  PlayableEntityDefinition,
  ScalarExpression,
  StudyDefinition,
} from '../schemas/index.js';
import type { ContentDiagnostic } from './diagnostics.js';

export interface AuthoredContentSource<T = unknown> {
  readonly file: string;
  readonly value: T;
}

export interface GameContentCompilerInput {
  readonly generatedAt: string;
  readonly scienceData: unknown;
  readonly sources: {
    readonly manifest: AuthoredContentSource;
    readonly entities: readonly AuthoredContentSource[];
    readonly interactions: readonly AuthoredContentSource[];
    readonly studies: readonly AuthoredContentSource[];
    readonly observations: readonly AuthoredContentSource[];
    readonly evidenceRules: readonly AuthoredContentSource[];
    readonly abstractions: readonly AuthoredContentSource[];
  };
}

export interface ParsedGameContent {
  readonly scienceData: ScienceDataDocuments;
  readonly manifest: LocatedDefinition<AuthoredContentManifest>;
  readonly entities: readonly LocatedDefinition<PlayableEntityDefinition>[];
  readonly interactions: readonly LocatedDefinition<InteractionDefinition>[];
  readonly studies: readonly LocatedDefinition<StudyDefinition>[];
  readonly observations: readonly LocatedDefinition<ObservationTemplate>[];
  readonly evidenceRules: readonly LocatedDefinition<EvidenceRule>[];
  readonly abstractions: readonly LocatedDefinition<GameplayAbstraction>[];
}

export interface LocatedDefinition<T> {
  readonly file: string;
  readonly value: T;
}

export interface RuntimeQuantity {
  readonly value: number;
  readonly scale: 1_000 | 1_000_000;
  readonly unit: ModelUnit;
}

export type RuntimeScalarExpression =
  | Readonly<{ kind: 'CONSTANT'; quantity: RuntimeQuantity }>
  | Exclude<ScalarExpression, { kind: 'CONSTANT' }>;

export type RuntimeTriggerExpression =
  | Readonly<{ kind: 'ALWAYS' }>
  | Readonly<{
      kind: 'COMPARE';
      operator: 'LT' | 'LTE' | 'EQ' | 'GTE' | 'GT';
      left: RuntimeScalarExpression;
      right: RuntimeScalarExpression;
    }>;

export type RuntimeModelEffect =
  | Readonly<{
      kind: 'CHANGE_ENVIRONMENT';
      variableId: string;
      target: 'SELECTED_HEX' | 'ALL_CELLS';
      delta: RuntimeQuantity;
    }>
  | Readonly<{
      kind: 'CHANGE_POPULATION';
      contentId: string;
      target: 'SELECTED_GROUP' | 'ALL_GROUPS';
      delta: RuntimeQuantity;
    }>;

export interface RuntimeOrganismDefinition {
  readonly contentId: string;
  readonly rosterSlotId: string;
  readonly entityKind: 'species' | 'functional_group';
  readonly scienceSubjectId: string;
  readonly gateStatus: 'APPROVED' | 'HOLD';
  readonly playerVisibility: 'PUBLIC_SPECIES' | 'PUBLIC_FUNCTIONAL_GROUP';
  readonly role: string;
  readonly parameters: Readonly<Record<string, RuntimeQuantity>>;
  readonly interactionIds: readonly string[];
}

export interface RuntimeInteractionDefinition {
  readonly id: string;
  readonly actorContentId: string;
  readonly targetContentId: string;
  readonly kind: InteractionDefinition['kind'];
  readonly evidenceClaimIds: readonly string[];
  readonly rule: {
    readonly trigger: RuntimeTriggerExpression;
    readonly effect: readonly RuntimeModelEffect[];
    readonly delayDays: number;
    readonly priority: number;
  };
  readonly abstractionId: string;
}

export interface RuntimeObservationTemplate {
  readonly id: string;
  readonly role: ObservationTemplate['role'];
  readonly trigger: RuntimeTriggerExpression;
  readonly salience: number;
  readonly cooldownDays: number;
  readonly signalId: string;
  readonly presentation: ObservationTemplate['presentation'];
  readonly publicClaimIds: readonly string[];
}

export interface RuntimeStudyDefinition {
  readonly id: string;
  readonly simulationContent: SimulationContent;
  readonly initialWorld: InitialWorld;
  readonly interventions: readonly {
    readonly id: string;
    readonly role: 'ENVIRONMENTAL' | 'BIOLOGICAL';
    readonly target: 'WORLD' | 'HEX' | 'ORGANISM_GROUP';
    readonly capacityCost: number;
    readonly parameters: readonly {
      readonly id: string;
      readonly minimum: RuntimeQuantity;
      readonly maximum: RuntimeQuantity;
      readonly step: RuntimeQuantity;
    }[];
    readonly validationRule: RuntimeTriggerExpression;
    readonly modelEffects: readonly RuntimeModelEffect[];
  }[];
  readonly constraints: readonly {
    readonly id: string;
    readonly rule: RuntimeTriggerExpression;
  }[];
  readonly outcomeRules: readonly {
    readonly id: string;
    readonly outcome: StudyDefinition['outcomeRules'][number]['outcome'];
    readonly terminal: boolean;
    readonly priority: number;
    readonly when: RuntimeTriggerExpression;
    readonly reasonIds: readonly string[];
  }[];
  readonly observationTemplates: readonly RuntimeObservationTemplate[];
  readonly evidenceRules: readonly EvidenceRule[];
}

export interface PlayerOrganismFact {
  readonly text: string;
  readonly claimIds: readonly string[];
  readonly sourceIds: readonly string[];
}

export type PlayerOrganismContent = Readonly<{
  contentId: string;
  rosterSlotId: string;
  entityKind: 'species' | 'functional_group';
  commonName: string;
  facts: readonly PlayerOrganismFact[];
  sourceIds: readonly string[];
}> &
  Readonly<{ scientificName?: string }>;

export interface PlayerStudyContent {
  readonly studyId: string;
  readonly title: string;
  readonly researchQuestion: string;
  readonly observationPeriodDays: number;
  readonly roster: readonly {
    readonly slotId: string;
    readonly entityContentId: string;
  }[];
  readonly interventions: readonly {
    readonly id: string;
    readonly role: 'ENVIRONMENTAL' | 'BIOLOGICAL';
    readonly target: 'WORLD' | 'HEX' | 'ORGANISM_GROUP';
    readonly capacityCost: number;
    readonly playerText: string;
  }[];
}

export interface PlayerSourceContent {
  readonly sourceId: string;
  readonly title: string;
  readonly year: number;
  readonly locatorUrl: string;
}

export interface CompiledContentManifest extends AuthoredContentManifest {
  readonly generatedAt: string;
  readonly contentHash: Sha256Hash;
}

export interface CompiledContentBundle {
  readonly manifest: CompiledContentManifest;
  readonly runtime: {
    readonly organisms: Readonly<Record<string, RuntimeOrganismDefinition>>;
    readonly interactions: readonly RuntimeInteractionDefinition[];
    readonly studies: Readonly<Record<string, RuntimeStudyDefinition>>;
    readonly abstractions: Readonly<Record<string, GameplayAbstraction>>;
  };
  readonly player: {
    readonly organisms: Readonly<Record<string, PlayerOrganismContent>>;
    readonly studies: Readonly<Record<string, PlayerStudyContent>>;
    readonly sources: Readonly<Record<string, PlayerSourceContent>>;
  };
  readonly audit: {
    readonly scienceSubjectIds: readonly string[];
    readonly abstractionIds: readonly string[];
    readonly sourceIds: readonly string[];
  };
}

export type CompileGameContentResult =
  | Readonly<{
      success: true;
      bundle: CompiledContentBundle;
      canonicalBytes: Uint8Array;
      canonicalText: string;
      contentHash: Sha256Hash;
      diagnostics: readonly [];
    }>
  | Readonly<{
      success: false;
      diagnostics: readonly ContentDiagnostic[];
    }>;
