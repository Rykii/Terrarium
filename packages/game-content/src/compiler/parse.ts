import { validateScienceDataForRuntimeCompilation } from '@terrarium/science-data';
import { z } from 'zod';

import {
  authoredContentManifestSchema,
  evidenceRuleSchema,
  gameplayAbstractionSchema,
  interactionDefinitionSchema,
  observationTemplateSchema,
  playableEntityDefinitionSchema,
  studyDefinitionSchema,
} from '../schemas/index.js';
import {
  schemaIssuesToDiagnostics,
  sortContentDiagnostics,
  type ContentDiagnostic,
} from './diagnostics.js';
import type {
  AuthoredContentSource,
  GameContentCompilerInput,
  LocatedDefinition,
  ParsedGameContent,
} from './types.js';

type ParseGameContentResult =
  | Readonly<{ success: true; data: ParsedGameContent; diagnostics: readonly [] }>
  | Readonly<{ success: false; diagnostics: readonly ContentDiagnostic[] }>;

function parseSource<T>(
  source: AuthoredContentSource,
  schema: z.ZodType<T>,
  diagnostics: ContentDiagnostic[],
): LocatedDefinition<T> | undefined {
  if (source.file.length === 0 || source.file.includes('\\')) {
    diagnostics.push({
      code: 'SCHEMA_INVALID',
      file: source.file || 'packages/game-content',
      jsonPath: '$',
      message: 'Source file must be a non-empty forward-slash path.',
    });
    return undefined;
  }

  const result = schema.safeParse(source.value);
  if (!result.success) {
    diagnostics.push(...schemaIssuesToDiagnostics(source.file, result.error.issues));
    return undefined;
  }
  return { file: source.file, value: result.data };
}

function parseSources<T>(
  sources: readonly AuthoredContentSource[],
  schema: z.ZodType<T>,
  diagnostics: ContentDiagnostic[],
): readonly LocatedDefinition<T>[] {
  const parsed: LocatedDefinition<T>[] = [];
  for (const source of sources) {
    const result = parseSource(source, schema, diagnostics);
    if (result !== undefined) parsed.push(result);
  }
  return parsed;
}

function validateUniqueSourceFiles(
  input: GameContentCompilerInput,
  diagnostics: ContentDiagnostic[],
): void {
  const allSources = [
    input.sources.manifest,
    ...input.sources.entities,
    ...input.sources.interactions,
    ...input.sources.studies,
    ...input.sources.observations,
    ...input.sources.evidenceRules,
    ...input.sources.abstractions,
  ];
  const seen = new Set<string>();
  for (const source of allSources) {
    if (seen.has(source.file)) {
      diagnostics.push({
        code: 'NON_DETERMINISTIC_ORDER',
        file: source.file,
        jsonPath: '$',
        message: 'Each compiler source must have a unique file path.',
      });
    }
    seen.add(source.file);
  }
}

/** Parses strict authored content and validates the machine-recorded science-data Gate policy. */
export function parseGameContent(input: GameContentCompilerInput): ParseGameContentResult {
  const diagnostics: ContentDiagnostic[] = [];
  validateUniqueSourceFiles(input, diagnostics);

  const generatedAt = z.iso.datetime({ offset: true }).safeParse(input.generatedAt);
  if (!generatedAt.success) {
    diagnostics.push({
      code: 'SCHEMA_INVALID',
      file: input.sources.manifest.file,
      jsonPath: '$.generatedAt',
      message: 'generatedAt must be an ISO 8601 timestamp with an offset.',
    });
  }

  const scienceResult = validateScienceDataForRuntimeCompilation(input.scienceData);
  if (!scienceResult.machineValid) {
    diagnostics.push(
      ...scienceResult.diagnostics.map((diagnostic) => ({
        code: diagnostic.code,
        file: diagnostic.file,
        jsonPath: diagnostic.jsonPath,
        ...(diagnostic.referencedId === undefined ? {} : { referencedId: diagnostic.referencedId }),
        message: diagnostic.message,
      })),
    );
  }

  const manifest = parseSource(input.sources.manifest, authoredContentManifestSchema, diagnostics);
  const entities = parseSources(
    input.sources.entities,
    playableEntityDefinitionSchema,
    diagnostics,
  );
  const interactions = parseSources(
    input.sources.interactions,
    interactionDefinitionSchema,
    diagnostics,
  );
  const studies = parseSources(input.sources.studies, studyDefinitionSchema, diagnostics);
  const observations = parseSources(
    input.sources.observations,
    observationTemplateSchema,
    diagnostics,
  );
  const evidenceRules = parseSources(input.sources.evidenceRules, evidenceRuleSchema, diagnostics);
  const abstractions = parseSources(
    input.sources.abstractions,
    gameplayAbstractionSchema,
    diagnostics,
  );

  if (
    diagnostics.length > 0 ||
    !scienceResult.machineValid ||
    manifest === undefined ||
    !generatedAt.success
  ) {
    return { success: false, diagnostics: sortContentDiagnostics(diagnostics) };
  }

  return {
    success: true,
    data: {
      scienceData: scienceResult.data,
      manifest,
      entities,
      interactions,
      studies,
      observations,
      evidenceRules,
      abstractions,
    },
    diagnostics: [],
  };
}
