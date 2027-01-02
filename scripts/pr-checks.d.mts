export interface PrCheckPlan {
  full: boolean;
  runChecks: boolean;
  runAllUnitTests: boolean;
  runEditBoundaryGates: boolean;
  runTypecheck: boolean;
  runBuild: boolean;
  runReleaseCheck: boolean;
  runE2eChanged: boolean;
  runE2eFull: boolean;
  runContainer: boolean;
  runStorybook: boolean;
  vitestRelated: string[];
  e2eSpecs: string[];
}

export interface PlanPrChecksOptions {
  existsSync?: (path: string) => boolean;
  listE2eSpecs?: () => string[];
  readFileSync?: (path: string) => string;
}

export interface LocalCommand { id: string; cwd: string; cmd: string[]; shell: string }
export interface LocalChecksPlan { schema: string; repo: 'studio'; tier: 'all'; commands: LocalCommand[] }
export interface LocalChecksOptions { repoDir?: string; base?: string; planOptions?: PlanPrChecksOptions }
export interface LocalRunResult { status: number | null; stdout?: string | Buffer; error?: Error }

export const LOCAL_SCHEMA: string;
export function planPrChecks(changedFiles: readonly string[], options?: PlanPrChecksOptions): PrCheckPlan;
export function fullChecksPlan(): PrCheckPlan;
export function localChangedFiles(base?: string, repoDir?: string): string[];
export function localChecksPlan(changedFiles: readonly string[], options?: LocalChecksOptions): LocalChecksPlan;
export function runLocalChecks(document: LocalChecksPlan, options?: {
  json?: boolean;
  run?: (cmd: string, args: string[], cwd: string, env: NodeJS.ProcessEnv) => LocalRunResult;
}): number;
