import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { fullChecksPlan, localChangedFiles, localChecksPlan, planPrChecks, runLocalChecks } from '../scripts/pr-checks.mjs';

const alwaysExists = () => true;
const tempDirs: string[] = [];

function temporary() {
  const dir = mkdtempSync(join(tmpdir(), 'studio-ci-'));
  tempDirs.push(dir);
  return dir;
}

function git(dir: string, ...args: string[]) {
  const result = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout.trim();
}

afterEach(() => {
  while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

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
      runStorybook: false,
      vitestRelated: [],
      e2eSpecs: [],
    });
  });

  it('plays the Storybook and checks its coverage when a story changes, and plays it when the Studio does', () => {
    const options = { existsSync: alwaysExists, listE2eSpecs: () => [] };
    const story = planPrChecks(['stories/studio/Workspace.stories.tsx'], options);
    expect(story).toMatchObject({ runStorybook: true, runTypecheck: true, runBuild: false, vitestRelated: ['tests/storybook-coverage.test.ts'] });
    const spec = planPrChecks(['tests/storybook/stories.spec.ts'], options);
    expect(spec).toMatchObject({ runStorybook: true, vitestRelated: [] });
    expect(planPrChecks(['src/workspace2/TopBar.tsx'], options).runStorybook).toBe(true);
    expect(planPrChecks(['server/app.ts'], options).runStorybook).toBe(false);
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

    const performancePlan = planPrChecks(['tests/flows-canvas/graph/canvas-performance.test.ts'], { existsSync: alwaysExists, listE2eSpecs: () => [] });
    expect(performancePlan.runEditBoundaryGates).toBe(true);
    expect(performancePlan.vitestRelated).toEqual(['tests/flows-canvas/graph/canvas-performance.test.ts']);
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
      runStorybook: true,
    });
  });

  describe('offline local CI', () => {
    it('finds the merge base offline and includes committed and working-tree changes', () => {
      const dir = temporary();
      git(dir, 'init', '-q');
      git(dir, 'config', 'user.email', 'test@example.invalid');
      git(dir, 'config', 'user.name', 'Test');
      writeFileSync(join(dir, 'base.txt'), 'base');
      git(dir, 'add', '.');
      git(dir, 'commit', '-qm', 'base');
      git(dir, 'branch', 'base');
      git(dir, 'checkout', '-qb', 'feature');
      writeFileSync(join(dir, 'committed.txt'), 'feature');
      git(dir, 'add', '.');
      git(dir, 'commit', '-qm', 'feature');
      writeFileSync(join(dir, 'base.txt'), 'dirty');
      expect(localChangedFiles('base', dir)).toEqual(['base.txt', 'committed.txt']);
      expect(() => localChangedFiles('missing', dir)).toThrow();
    });

    it('always includes hygiene and emits the neutral command map with stable ids and cwd', () => {
      const root = process.cwd();
      const plan = localChecksPlan(['README.md'], { repoDir: root });
      expect(plan).toEqual({ schema: 'tandem-ci/v1', repo: 'studio', tier: 'all', commands: [
        { id: 'scan-house', cwd: root, cmd: ['npm', 'run', 'scan:house', '--', '--base', 'origin/main'], shell: 'npm run scan:house -- --base origin/main' },
      ] });
      const cli = spawnSync(process.execPath, [resolve('scripts/pr-checks.mjs'), 'local', '--list', '--json', '--base', 'HEAD'], { encoding: 'utf8' });
      expect(cli.status).toBe(0);
      expect(JSON.parse(cli.stdout)).toEqual(localChecksPlan(localChangedFiles('HEAD', root), { repoDir: root, base: 'HEAD' }));
      expect(JSON.parse(cli.stdout).commands[0].cmd).toEqual(['npm', 'run', 'scan:house', '--', '--base', 'HEAD']);
    });

    it('matches workflow commands and runs selected commands sequentially, stopping at failure', () => {
      const workflow = parse(readFileSync('.github/workflows/ci.yml', 'utf8'));
      const steps = workflow.jobs.checks.steps as Array<{ name?: string; run?: string; if?: string; env?: Record<string, string> }>;
      const commands = steps.flatMap((step) => step.run ? [step.run] : []);
      const house = workflow.jobs['house-scan'];
      expect(house.needs).toBe('author');
      expect(house.if).toBeUndefined();
      expect(house.steps[0].with['fetch-depth']).toBe(0);
      expect(house.steps.map((step: { run?: string }) => step.run).filter(Boolean)).toEqual([
        'npm ci', 'npm run scan:house -- --base "origin/$BASE_REF"', 'npm run scan:house',
      ]);
      expect(workflow.jobs.studio.needs).toContain('house-scan');
      expect(workflow.jobs.studio.steps[0].run).toContain('[ "$HOUSE_SCAN" = success ]');
      const e2eSteps = workflow.jobs['e2e-changed'].steps as Array<{ run?: string }>;
      const e2eCommands = e2eSteps.flatMap((step) => step.run ? [step.run] : []);
      const plan = localChecksPlan(['package.json', 'src/shared/composition/graph/edit.ts', 'tests/e2e/example.spec.ts'], {
        repoDir: process.cwd(),
        planOptions: { existsSync: () => true },
      });
      expect(plan.commands.map((item) => item.cmd.join(' '))).toEqual([
        'npm run scan:house -- --base origin/main', 'npm run check:release', 'npm test',
        'npx vitest run --no-file-parallelism tests/flows-canvas/graph/canvas-performance.test.ts tests/flows-canvas/integration/edit-boundary-cost.test.ts',
        'npm run build', 'npx playwright test tests/e2e/example.spec.ts', 'npm run test:storybook',
      ]);
      expect(commands).not.toContain('npm run scan:house');
      for (const command of ['npm run check:release', 'npm test', 'npm run build',
        'npx vitest run --no-file-parallelism tests/flows-canvas/graph/canvas-performance.test.ts tests/flows-canvas/integration/edit-boundary-cost.test.ts']) expect(commands).toContain(command);
      expect(steps.find((step) => step.run === 'npm test')?.env).toEqual({ VITEST_MAX_WORKERS: '4' });
      expect(steps.find((step) => step.name === 'edit boundary timing gates')?.env).toEqual({ EDIT_BOUNDARY_GATES: '1' });
      expect((workflow.jobs.storybook.steps as Array<{ run?: string }>).map((step) => step.run)).toContain('npm run test:storybook');
      expect(workflow.jobs.studio.needs).toContain('storybook');
      expect(commands).toContain('node scripts/pr-checks.mjs run-vitest');
      expect(e2eCommands).toContain('node scripts/pr-checks.mjs run-e2e');
      expect(commands).toContain('npm run typecheck');
      expect(localChecksPlan(['server/app.ts'], { planOptions: { existsSync: () => true } }).commands.map((item) => item.cmd))
        .toEqual([['npm', 'run', 'scan:house', '--', '--base', 'origin/main'], ['npx', 'vitest', 'related', 'server/app.ts', '--run', '--passWithNoTests'], ['npm', 'run', 'typecheck']]);
      expect(localChecksPlan(['tests/e2e/example.spec.ts'], { planOptions: { existsSync: () => true } }).commands.at(-1)?.cmd)
        .toEqual(['npx', 'playwright', 'test', 'tests/e2e/example.spec.ts']);
      const calls: string[] = [];
      const code = runLocalChecks(plan, { run: (cmd, args, _cwd, env) => {
        calls.push(`${cmd} ${args.join(' ')}`);
        const boundary = args.some((arg) => arg.endsWith('edit-boundary-cost.test.ts'));
        if (boundary) {
          expect(args).toContain('tests/flows-canvas/graph/canvas-performance.test.ts');
          expect(args).toContain('--no-file-parallelism');
          expect(env.EDIT_BOUNDARY_GATES).toBe('1');
        }
        return { status: boundary ? 9 : 0 };
      } });
      expect(code).toBe(9);
      expect(calls).toHaveLength(4);
      expect(plan.commands.find((item) => item.id === 'edit-boundary')?.shell).toContain('EDIT_BOUNDARY_GATES=1 ');
    });
  });
});
