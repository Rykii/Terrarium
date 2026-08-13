import { scienceDataDocumentsSchema, type ScienceDataDocuments } from '../schemas/index.js';
import {
  schemaIssueToDiagnostic,
  sortScienceDataDiagnostics,
  type ScienceDataDiagnostic,
} from './diagnostics.js';
import { validateScienceDataReferences } from './references.js';

export type ScienceDataStructureParseResult =
  | Readonly<{
      schemaValid: true;
      data: ScienceDataDocuments;
      diagnostics: readonly [];
    }>
  | Readonly<{
      schemaValid: false;
      diagnostics: readonly ScienceDataDiagnostic[];
    }>;

export type ScienceDataRuntimeValidationResult =
  | Readonly<{
      machineValid: true;
      validationScope: 'SCHEMA_REFERENCES_AND_RECORDED_GATE_POLICY';
      data: ScienceDataDocuments;
      diagnostics: readonly [];
    }>
  | Readonly<{
      machineValid: false;
      validationScope: 'SCHEMA_REFERENCES_AND_RECORDED_GATE_POLICY';
      diagnostics: readonly ScienceDataDiagnostic[];
    }>;

/** Parses authored JSON shapes only. It does not perform scientific review or approve a Science Gate. */
export function parseScienceDataStructure(input: unknown): ScienceDataStructureParseResult {
  const result = scienceDataDocumentsSchema.safeParse(input);
  if (!result.success) {
    return {
      schemaValid: false,
      diagnostics: sortScienceDataDiagnostics(result.error.issues.map(schemaIssueToDiagnostic)),
    };
  }

  return { schemaValid: true, data: result.data, diagnostics: [] };
}

/**
 * Runs machine-enforceable structure, reference and recorded-Gate policy checks for compilers.
 * A successful result is not a human Science Gate approval.
 */
export function validateScienceDataForRuntimeCompilation(
  input: unknown,
): ScienceDataRuntimeValidationResult {
  const parsed = parseScienceDataStructure(input);
  if (!parsed.schemaValid) {
    return {
      machineValid: false,
      validationScope: 'SCHEMA_REFERENCES_AND_RECORDED_GATE_POLICY',
      diagnostics: parsed.diagnostics,
    };
  }

  const diagnostics = validateScienceDataReferences(parsed.data);
  if (diagnostics.length > 0) {
    return {
      machineValid: false,
      validationScope: 'SCHEMA_REFERENCES_AND_RECORDED_GATE_POLICY',
      diagnostics,
    };
  }

  return {
    machineValid: true,
    validationScope: 'SCHEMA_REFERENCES_AND_RECORDED_GATE_POLICY',
    data: parsed.data,
    diagnostics: [],
  };
}
