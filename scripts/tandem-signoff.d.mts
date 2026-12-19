export const SCHEMA: string;

export type VerdictKind = 'signoff' | 'validation';

export interface VerdictRecord {
  file: string;
  rawLine: string;
  verdict: 'APPROVED' | 'CHANGES_REQUESTED' | 'PASS' | 'FAIL' | 'MISSING';
}

export interface TandemGateDocument {
  schema: string;
  kind: VerdictKind;
  unanimous: boolean;
  status: 'approved' | 'changes_requested' | 'pass' | 'fail' | 'missing';
  verdicts: VerdictRecord[];
  exitCode: number;
}

export function unwrapLine(line: string): string;
export function lastNonemptyLine(filePath: string): { file: string; rawLine: string | null };
export function parseVerdict(kind: VerdictKind, filePath: string): VerdictRecord;
export function checkVerdicts(kind: VerdictKind, files: readonly string[]): {
  document: TandemGateDocument;
  exitCode: number;
};
