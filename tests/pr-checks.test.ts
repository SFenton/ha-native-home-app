import { describe, expect, it } from 'vitest';
import { fullChecksPlan, planPrChecks } from '../scripts/pr-checks.mjs';

const alwaysExists = () => true;

describe('PR check planner', () => {
  it('skips code, test, e2e, and container jobs for docs-only or workflow-only changes', () => {
    const plan = planPrChecks(['README.md', 'AGENTS.md', 'docs/deployment.md', '.github/workflows/ci.yml'], {
      existsSync: alwaysExists,
      listE2eSpecs: () => [],
    });
    expect(plan).toEqual({
      full: false,
      runChecks: false,
      runAllUnitTests: false,
      runEditBoundaryGates: false,
      runTypecheck: false,
      runBuild: false,
      runReleaseCheck: false,
      runE2eChanged: false,
      runE2eFull: false,
      runContainer: false,
      vitestRelated: [],
      e2eSpecs: [],
    });
  });

  it('runs only related unit tests and typecheck for isolated server changes', () => {
    const plan = planPrChecks(['server/app.ts', 'tests/hosted-api-updates.test.ts'], {
      existsSync: alwaysExists,
      listE2eSpecs: () => [],
    });
    expect(plan.runChecks).toBe(true);
    expect(plan.runAllUnitTests).toBe(false);
    expect(plan.runTypecheck).toBe(true);
    expect(plan.runBuild).toBe(false);
    expect(plan.runE2eChanged).toBe(false);
    expect(plan.runContainer).toBe(false);
    expect(plan.vitestRelated).toEqual(['server/app.ts', 'tests/hosted-api-updates.test.ts']);
  });

  it('runs vite build for frontend changes and edit-boundary gates only for graph/boundary changes', () => {
    const uiPlan = planPrChecks(['src/workspace2/App.tsx'], { existsSync: alwaysExists, listE2eSpecs: () => [] });
    expect(uiPlan.runBuild).toBe(true);
    expect(uiPlan.runEditBoundaryGates).toBe(false);
    expect(uiPlan.vitestRelated).toEqual(['src/workspace2/App.tsx']);

    const graphPlan = planPrChecks(['src/shared/composition/graph/edit.ts'], { existsSync: alwaysExists, listE2eSpecs: () => [] });
    expect(graphPlan.runEditBoundaryGates).toBe(true);
    expect(graphPlan.runBuild).toBe(true);
  });

  it('runs only changed e2e specs and specs importing a changed e2e helper', () => {
    const plan = planPrChecks(['tests/e2e/workspace2-shell.spec.ts', 'tests/e2e/rails-fixture.ts'], {
      existsSync: alwaysExists,
      listE2eSpecs: () => ['tests/e2e/workspace2-shell.spec.ts', 'tests/e2e/preview2-rails-sim.spec.ts', 'tests/e2e/data-tab.spec.ts'],
      readFileSync: (spec) => (spec.includes('rails') ? "import { fixture } from './rails-fixture';" : ''),
    });
    expect(plan.runE2eChanged).toBe(true);
    expect(plan.runE2eFull).toBe(false);
    expect(plan.e2eSpecs).toEqual(['tests/e2e/preview2-rails-sim.spec.ts', 'tests/e2e/workspace2-shell.spec.ts']);
  });

  it('enables container smoke checks only when container or startup files change', () => {
    const plan = planPrChecks(['server/launch.ts', 'scripts/smoke-container.mjs'], {
      existsSync: alwaysExists,
      listE2eSpecs: () => [],
    });
    expect(plan.runContainer).toBe(true);
    expect(plan.vitestRelated).toEqual(['scripts/smoke-container.mjs', 'server/launch.ts']);
  });

  it('falls back to full unit tests when shared config, contract, or deleted source files change', () => {
    const deletedPlan = planPrChecks(['server/removed.ts'], {
      existsSync: () => false,
      listE2eSpecs: () => [],
    });
    expect(deletedPlan.runAllUnitTests).toBe(true);
    expect(deletedPlan.vitestRelated).toEqual([]);

    const contractPlan = planPrChecks(['contract/corpus/accept/sample.json'], {
      existsSync: alwaysExists,
      listE2eSpecs: () => [],
    });
    expect(contractPlan.runAllUnitTests).toBe(true);
  });

  it('returns the full verification plan for release workflow_call runs', () => {
    expect(fullChecksPlan()).toMatchObject({
      full: true,
      runChecks: true,
      runAllUnitTests: true,
      runEditBoundaryGates: true,
      runTypecheck: true,
      runBuild: true,
      runReleaseCheck: true,
      runE2eChanged: false,
      runE2eFull: true,
      runContainer: true,
    });
  });
});
