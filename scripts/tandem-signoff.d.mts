export const SCHEMA: string;
export const LEDGER_SCHEMA: string;
export const ROLE_SCHEMA: string;

export type VerdictKind = 'diagnosis' | 'signoff' | 'validation';
export type Verdict = 'PROVEN' | 'REROUTE' | 'UNPROVEN' | 'APPROVED' | 'CHANGES_REQUESTED' | 'PASS' | 'FAIL' | 'MISSING';
export type GateStatus = 'proven' | 'reroute' | 'unproven' | 'approved' | 'changes_requested' | 'pass' | 'fail' | 'missing' | 'malformed' | 'stale' | 'cap_reached' | 'child_refused';

export interface VerdictRecord { file: string; rawLine: string; verdict: Verdict }
export interface Finding { severity: 'BLOCKER' | 'NIT' | 'OUT-OF-SCOPE'; text: string; file: string; line: number }
export interface TandemGateDocument {
  schema: string;
  kind: VerdictKind;
  unanimous: boolean;
  status: GateStatus;
  verdicts: VerdictRecord[];
  exitCode: number;
  minFiles: number;
  findings?: Finding[];
  phase?: number;
  round?: number;
  max?: number;
  ledger?: string;
  reason?: string;
  reasons?: string[];
}
export interface CheckOptions {
  kind: VerdictKind;
  files: readonly string[];
  min?: number;
  phase?: number;
  round?: number;
  max?: number;
  ledger?: string;
  checkSha?: boolean;
  checkShas?: boolean;
  repoDir?: string;
  allowManaged?: boolean;
}
export interface ManagedState {
  managed: boolean;
  marker: Record<string, unknown> | null;
  repoDir: string;
}
export interface RoleDocument extends ManagedState {
  schema: string;
  role: 'orchestrator' | 'child' | 'foreign-repo';
}

export function unwrapLine(line: string): string;
export function lastNonemptyLine(filePath: string): { file: string; rawLine: string | null };
export function parseVerdict(kind: VerdictKind, filePath: string): VerdictRecord;
export function findingsFrom(file: string): Finding[];
export function managedWorktree(repoDir?: string): ManagedState;
export function resolveRole(repoDir?: string): RoleDocument;
export function checkVerdicts(kind: VerdictKind, files: readonly string[], options?: { min?: number }): { document: TandemGateDocument; exitCode: number };
export function enhancedCheck(options: CheckOptions): { document: TandemGateDocument; exitCode: number };
