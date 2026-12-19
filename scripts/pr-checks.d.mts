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
  vitestRelated: string[];
  e2eSpecs: string[];
}

export interface PlanPrChecksOptions {
  existsSync?: (path: string) => boolean;
  listE2eSpecs?: () => string[];
  readFileSync?: (path: string) => string;
}

export function planPrChecks(changedFiles: readonly string[], options?: PlanPrChecksOptions): PrCheckPlan;
export function fullChecksPlan(): PrCheckPlan;
