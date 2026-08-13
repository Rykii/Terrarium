import type { z } from 'zod';

export type ContentDiagnosticCode =
  | 'SCHEMA_INVALID'
  | 'DUPLICATE_ID'
  | 'REFERENCE_MISSING'
  | 'REFERENCE_KIND_MISMATCH'
  | 'GATE_NOT_APPROVED'
  | 'HOLD_PROXY_POLICY_MISSING'
  | 'PLAYER_VISIBILITY_VIOLATION'
  | 'LOW_CONFIDENCE_PUBLIC_CLAIM'
  | 'ABSTRACTION_MISSING'
  | 'UNIT_INVALID'
  | 'NON_DETERMINISTIC_ORDER';

export interface ContentDiagnostic {
  readonly code: ContentDiagnosticCode;
  readonly file: string;
  readonly jsonPath: string;
  readonly referencedId?: string;
  readonly message: string;
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function compareContentDiagnostics(
  left: ContentDiagnostic,
  right: ContentDiagnostic,
): number {
  return (
    compareText(left.file, right.file) ||
    compareText(left.jsonPath, right.jsonPath) ||
    compareText(left.code, right.code) ||
    compareText(left.referencedId ?? '', right.referencedId ?? '') ||
    compareText(left.message, right.message)
  );
}

export function sortContentDiagnostics(
  diagnostics: readonly ContentDiagnostic[],
): readonly ContentDiagnostic[] {
  return [...diagnostics].sort(compareContentDiagnostics);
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

export function schemaIssuesToDiagnostics(
  file: string,
  issues: readonly z.core.$ZodIssue[],
): readonly ContentDiagnostic[] {
  return issues.map((issue) => ({
    code: 'SCHEMA_INVALID',
    file,
    jsonPath: toJsonPath(issue.path),
    message: issue.message,
  }));
}
