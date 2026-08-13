import type { z } from 'zod';

export const scienceDataFilePaths = {
  sources: 'packages/science-data/evidence/sources.json',
  claims: 'packages/science-data/evidence/claims.json',
  taxonomy: 'packages/science-data/taxonomy/taxa.json',
  geography: 'packages/science-data/geography/geography.json',
  habitat: 'packages/science-data/habitat/habitats.json',
  diet: 'packages/science-data/diet/diet.json',
  interactions: 'packages/science-data/interactions/interactions.json',
} as const;

export type ScienceDataDocumentKey = keyof typeof scienceDataFilePaths;
export type ScienceDataFilePath = (typeof scienceDataFilePaths)[ScienceDataDocumentKey];

export type ScienceDataDiagnosticCode =
  | 'SCHEMA_INVALID'
  | 'DUPLICATE_ID'
  | 'REFERENCE_MISSING'
  | 'REFERENCE_KIND_MISMATCH'
  | 'GATE_NOT_APPROVED'
  | 'HOLD_PROXY_POLICY_MISSING'
  | 'PLAYER_VISIBILITY_VIOLATION'
  | 'LOW_CONFIDENCE_PUBLIC_CLAIM';

export interface ScienceDataDiagnostic {
  readonly code: ScienceDataDiagnosticCode;
  readonly file: string;
  readonly jsonPath: string;
  readonly referencedId?: string;
  readonly message: string;
}

function compareText(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

export function compareScienceDataDiagnostics(
  left: ScienceDataDiagnostic,
  right: ScienceDataDiagnostic,
): number {
  return (
    compareText(left.file, right.file) ||
    compareText(left.jsonPath, right.jsonPath) ||
    compareText(left.code, right.code) ||
    compareText(left.referencedId ?? '', right.referencedId ?? '') ||
    compareText(left.message, right.message)
  );
}

export function sortScienceDataDiagnostics(
  diagnostics: readonly ScienceDataDiagnostic[],
): readonly ScienceDataDiagnostic[] {
  return [...diagnostics].sort(compareScienceDataDiagnostics);
}

export function toJsonPath(path: readonly PropertyKey[]): string {
  return path.reduce<string>((jsonPath, segment) => {
    if (typeof segment === 'number') return `${jsonPath}[${segment}]`;
    if (typeof segment === 'string' && /^[A-Za-z_$][A-Za-z0-9_$-]*$/.test(segment)) {
      return `${jsonPath}.${segment}`;
    }
    return `${jsonPath}[${JSON.stringify(String(segment))}]`;
  }, '$');
}

export function schemaIssueToDiagnostic(issue: z.core.$ZodIssue): ScienceDataDiagnostic {
  const [documentKey, ...localPath] = issue.path;
  const file =
    typeof documentKey === 'string' && documentKey in scienceDataFilePaths
      ? scienceDataFilePaths[documentKey as ScienceDataDocumentKey]
      : 'packages/science-data';
  const diagnosticPath = file === 'packages/science-data' ? issue.path : localPath;

  return {
    code: 'SCHEMA_INVALID',
    file,
    jsonPath: toJsonPath(diagnosticPath),
    message: issue.message,
  };
}
