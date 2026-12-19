export const SCHEMA: string;
export const REPO_SLUG: string;
export const OWNER_LOGIN: string;
export const REQUIRED_CHECK_NAME: string;
export const DEFAULT_BASE: string;

export interface DiffGuardViolation {
  reason: string;
  detail: string;
}

export interface DiffGuardResult {
  ok: boolean;
  violations: DiffGuardViolation[];
}

export interface CommitSummary {
  subject: string;
  body: string;
}

export interface ReleaseNotesSummary {
  level: 'major' | 'minor' | 'patch';
  notes: string[];
}

export interface CheckSummary {
  passed: string[];
  failed: string[];
  pending: string[];
  requiredGateState: 'passed' | 'failed' | 'pending' | 'missing';
}

export interface PrStateEvaluation {
  nextAction:
    | 'no-pr'
    | 'already-merged'
    | 'closed'
    | 'mark-ready'
    | 'fix-conflicts'
    | 'fix-checks'
    | 'address-review'
    | 'wait-checks'
    | 'update-branch'
    | 'wait-mergeability'
    | 'manual-merge-required'
    | 'ready-to-merge';
  canMerge: boolean;
  blockers: string[];
  checks: CheckSummary;
  summaryLine: string | null;
}

export function normalizeGithubSlug(url: string): string | null;
export function guardAddedDiff(addedLines: readonly string[], addedPaths: readonly string[]): DiffGuardResult;
export function extractReleaseNotes(commits: readonly CommitSummary[]): ReleaseNotesSummary;
export function findBodyOnlyReleaseNotes(bodyText: string, commitNotes: readonly string[]): string[];
export function classifyChecks(rollup: readonly Record<string, unknown>[] | null | undefined): CheckSummary;
export function selectBranchPr<T extends { state?: string }>(prs: readonly T[] | null | undefined): T | null;
export function evaluatePrState(input: {
  pr: Record<string, unknown> | null;
  viewerLogin?: string;
  ownerLogin?: string;
  repoAllowAutoMerge?: boolean;
  unresolvedThreadCount?: number;
}): PrStateEvaluation;
