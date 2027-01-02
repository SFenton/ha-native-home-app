import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const LOCAL_SCHEMA = 'tandem-ci/v1';

const ALL_UNIT_TRIGGERS = new Set([
  'package.json',
  'package-lock.json',
  'vitest.config.ts',
  'tsconfig.json',
  'vite.config.ts',
]);

const RELEASE_CHECK_FILES = new Set([
  'config.yaml',
  'package.json',
  'package-lock.json',
  'CHANGELOG.md',
  'scripts/release.ts',
]);

const CONTAINER_FILES = new Set([
  'Dockerfile',
  'run.sh',
  'config.yaml',
  'server/launch.ts',
  'server/index.ts',
  'server/config.ts',
  'scripts/smoke-container.mjs',
]);

const BUILD_FILES = new Set([
  'index.html',
  'vite.config.ts',
  'package.json',
  'package-lock.json',
]);

const TYPECHECK_FILES = new Set([
  'tsconfig.json',
  'vite.config.ts',
  'vitest.config.ts',
  'playwright.config.ts',
  'playwright.storybook.config.ts',
  'package.json',
  'package-lock.json',
]);

/** What the Storybook is built from: the whole Studio, the stories and their tools. */
const STORYBOOK_FILES = new Set([
  'package.json',
  'package-lock.json',
  'playwright.storybook.config.ts',
]);

const isStorybookPath = (file) => file.startsWith('stories/') || file.startsWith('.storybook/') || file.startsWith('tests/storybook/');

const CODE_EXTENSIONS = /\.(?:[cm]?[jt]sx?|json)$/;
const MAX_RELATED_FILES = 200;

function isCodePath(file) {
  return (file.startsWith('src/') || file.startsWith('server/') || file.startsWith('scripts/')) && CODE_EXTENSIONS.test(file);
}

function isUnitTestPath(file) {
  return file.startsWith('tests/') && !file.startsWith('tests/e2e/') && !file.startsWith('tests/storybook/') && !file.startsWith('tests/snapshots/');
}

function isEditBoundaryPath(file) {
  return file === 'tests/flows-canvas/graph/canvas-performance.test.ts'
    || file === 'tests/flows-canvas/integration/edit-boundary-cost.test.ts'
    || file.startsWith('src/shared/composition/graph/')
    || file.startsWith('src/shared/composition/studio-logic/')
    || file.startsWith('tests/flows-canvas/integration/');
}

function defaultListE2eSpecs() {
  if (!existsSync('tests/e2e')) return [];
  return readdirSync('tests/e2e')
    .filter((name) => name.endsWith('.spec.ts'))
    .sort()
    .map((name) => `tests/e2e/${name}`);
}

export function planPrChecks(changedFiles, options = {}) {
  const fileExists = options.existsSync ?? existsSync;
  const listE2eSpecs = options.listE2eSpecs ?? defaultListE2eSpecs;
  const readText = options.readFileSync ?? ((path) => readFileSync(path, 'utf8'));

  const files = [...new Set(changedFiles.map((f) => f.trim().replaceAll('\\', '/')).filter(Boolean))].sort();

  let runAllUnitTests = false;
  let runEditBoundaryGates = false;
  let runTypecheck = false;
  let runBuild = false;
  let runReleaseCheck = false;
  let runContainer = false;
  let runStorybook = false;
  const related = new Set();
  const e2eSpecs = new Set();
  const changedE2eHelpers = [];

  for (const file of files) {
    if (ALL_UNIT_TRIGGERS.has(file) || file.startsWith('contract/') || file.startsWith('tests/snapshots/')) {
      runAllUnitTests = true;
    }
    if (RELEASE_CHECK_FILES.has(file)) runReleaseCheck = true;
    if (CONTAINER_FILES.has(file)) runContainer = true;
    if (BUILD_FILES.has(file) || file.startsWith('src/')) runBuild = true;
    if (TYPECHECK_FILES.has(file) || file.startsWith('src/') || file.startsWith('server/') || file.startsWith('scripts/') || file.startsWith('tests/') || isStorybookPath(file)) {
      runTypecheck = true;
    }
    if (STORYBOOK_FILES.has(file) || file.startsWith('src/') || isStorybookPath(file)) runStorybook = true;
    // The coverage test reads the stories as text, so no import leads to it from them.
    if (file.startsWith('stories/') && fileExists('tests/storybook-coverage.test.ts')) related.add('tests/storybook-coverage.test.ts');
    if (isEditBoundaryPath(file)) runEditBoundaryGates = true;

    if (isCodePath(file)) {
      if (fileExists(file)) related.add(file);
      else runAllUnitTests = true;
    } else if (isUnitTestPath(file)) {
      const snapMatch = file.match(/^(tests\/.+)\/__snapshots__\/([^/]+)\.snap$/);
      if (snapMatch) {
        const testFile = `${snapMatch[1]}/${snapMatch[2]}`;
        if (fileExists(testFile)) related.add(testFile);
      } else if (CODE_EXTENSIONS.test(file) && fileExists(file)) {
        related.add(file);
      }
    } else if (file.startsWith('tests/e2e/')) {
      if (file.endsWith('.spec.ts')) {
        if (fileExists(file)) e2eSpecs.add(file);
      } else if (file.endsWith('.ts') && fileExists(file)) {
        changedE2eHelpers.push(basename(file, '.ts'));
      }
    }
  }

  if (changedE2eHelpers.length > 0) {
    const allSpecs = listE2eSpecs();
    for (const spec of allSpecs) {
      const content = readText(spec);
      if (changedE2eHelpers.some((helper) => content.includes(`./${helper}`))) {
        e2eSpecs.add(spec);
      }
    }
  }

  let vitestRelated = [...related].sort();
  if (vitestRelated.length > MAX_RELATED_FILES) {
    runAllUnitTests = true;
    vitestRelated = [];
  }
  if (runAllUnitTests) vitestRelated = [];

  const sortedE2eSpecs = [...e2eSpecs].sort();
  const runChecks = runAllUnitTests || vitestRelated.length > 0 || runEditBoundaryGates || runTypecheck || runBuild || runReleaseCheck;

  return {
    full: false,
    runChecks,
    runAllUnitTests,
    runEditBoundaryGates,
    runTypecheck,
    runBuild,
    runReleaseCheck,
    runE2eChanged: sortedE2eSpecs.length > 0,
    runE2eFull: false,
    runContainer,
    runStorybook,
    vitestRelated,
    e2eSpecs: sortedE2eSpecs,
  };
}

export function fullChecksPlan() {
  return {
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
    vitestRelated: [],
    e2eSpecs: [],
  };
}

function detectChangedFiles(baseSha) {
  try {
    execFileSync('git', ['rev-parse', '--verify', 'HEAD^2'], { stdio: 'ignore' });
    const out = execFileSync('git', ['diff', '--name-only', 'HEAD^1', 'HEAD'], { encoding: 'utf8' });
    return out.split(/\r?\n/).filter(Boolean);
  } catch {
    if (!baseSha) throw new Error('Unable to determine PR base commit');
    execFileSync('git', ['fetch', '--no-tags', '--depth=1', 'origin', baseSha], { stdio: 'inherit' });
    const out = execFileSync('git', ['diff', '--name-only', baseSha, 'HEAD'], { encoding: 'utf8' });
    return out.split(/\r?\n/).filter(Boolean);
  }
}

function git(repoDir, args) {
  return execFileSync('git', args, { cwd: repoDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

export function localChangedFiles(base = 'origin/main', repoDir = process.cwd()) {
  const mergeBase = git(repoDir, ['merge-base', base, 'HEAD']);
  return git(repoDir, ['diff', '--name-only', mergeBase]).split(/\r?\n/).filter(Boolean);
}

function quoteShell(value) {
  return /^[A-Za-z0-9_./:=,@+-]+$/.test(value) ? value : `'${value.replaceAll("'", "'\\''")}'`;
}

/** Build the local command map from the same plan used by the CI workflow. */
export function localChecksPlan(changedFiles, options = {}) {
  const repoDir = options.repoDir ?? process.cwd();
  const cwd = resolve(repoDir);
  const plan = planPrChecks(changedFiles, {
    existsSync: (file) => existsSync(resolve(cwd, file)),
    listE2eSpecs: () => {
      if (!existsSync(resolve(cwd, 'tests/e2e'))) return [];
      return readdirSync(resolve(cwd, 'tests/e2e')).filter((name) => name.endsWith('.spec.ts')).sort().map((name) => `tests/e2e/${name}`);
    },
    readFileSync: (file) => readFileSync(resolve(cwd, file), 'utf8'),
    ...options.planOptions,
  });
  const commands = [];
  const add = (id, cmd) => commands.push({
    id, cwd, cmd, shell: `${id === 'edit-boundary' ? 'EDIT_BOUNDARY_GATES=1 ' : ''}${cmd.map(quoteShell).join(' ')}`,
  });
  add('scan-house', ['npm', 'run', 'scan:house', '--', '--base', options.base ?? 'origin/main']);
  if (plan.runReleaseCheck) add('release', ['npm', 'run', 'check:release']);
  if (plan.runAllUnitTests) add('unit', ['npm', 'test']);
  else if (plan.vitestRelated.length) add('unit-related', ['npx', 'vitest', 'related', ...plan.vitestRelated, '--run', '--passWithNoTests']);
  if (plan.runEditBoundaryGates) add('edit-boundary', ['npx', 'vitest', 'run', '--no-file-parallelism', 'tests/flows-canvas/graph/canvas-performance.test.ts', 'tests/flows-canvas/integration/edit-boundary-cost.test.ts']);
  if (plan.runBuild) add('build', ['npm', 'run', 'build']);
  else if (plan.runTypecheck) add('typecheck', ['npm', 'run', 'typecheck']);
  if (plan.runE2eChanged) add('e2e-changed', ['npx', 'playwright', 'test', ...plan.e2eSpecs]);
  if (plan.runStorybook) add('storybook', ['npm', 'run', 'test:storybook']);
  if (plan.runContainer) {
    add('container-build', ['docker', 'build', '--tag', 'native-home-studio:check', '.']);
    add('container-smoke', ['node', 'scripts/smoke-container.mjs']);
  }
  return { schema: LOCAL_SCHEMA, repo: 'studio', tier: 'all', commands };
}

export function runLocalChecks(document, options = {}) {
  for (const command of document.commands) {
    const env = { ...process.env };
    if (command.id === 'edit-boundary') env.EDIT_BOUNDARY_GATES = '1';
    const runner = options.run ?? ((cmd, args, cwd, environment) => spawnSync(cmd, args, {
      cwd, env: environment, stdio: options.json ? ['ignore', 2, 'inherit'] : 'inherit',
    }));
    const result = runner(command.cmd[0], command.cmd.slice(1), command.cwd, env);
    if (options.json && result.stdout) process.stderr.write(result.stdout);
    if (result.error) throw result.error;
    if (result.status !== 0) return result.status ?? 1;
  }
  return 0;
}

function writeOutputs(plan) {
  const lines = [
    `full=${plan.full}`,
    `run_checks=${plan.runChecks}`,
    `run_all_unit_tests=${plan.runAllUnitTests}`,
    `run_edit_boundary_gates=${plan.runEditBoundaryGates}`,
    `run_typecheck=${plan.runTypecheck}`,
    `run_build=${plan.runBuild}`,
    `run_release_check=${plan.runReleaseCheck}`,
    `run_e2e_changed=${plan.runE2eChanged}`,
    `run_e2e_full=${plan.runE2eFull}`,
    `run_container=${plan.runContainer}`,
    `run_storybook=${plan.runStorybook}`,
    `vitest_related=${JSON.stringify(plan.vitestRelated)}`,
    `e2e_specs=${JSON.stringify(plan.e2eSpecs)}`,
  ];
  console.log(lines.join('\n'));
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`);
  }
}

function parsePathList(raw, name) {
  const parsed = JSON.parse(raw || '[]');
  if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === 'string' && item.length > 0)) {
    throw new Error(`${name} must be a JSON array of file paths`);
  }
  return parsed;
}

function main() {
  const command = process.argv[2];
  if (command === 'plan') {
    const mode = process.env.PR_CHECKS_MODE ?? 'pr';
    const plan = mode === 'full' ? fullChecksPlan() : planPrChecks(detectChangedFiles(process.env.PR_BASE_SHA));
    writeOutputs(plan);
  } else if (command === 'run-vitest') {
    const files = parsePathList(process.env.VITEST_RELATED, 'VITEST_RELATED');
    if (files.length === 0) return;
    execFileSync('npx', ['vitest', 'related', ...files, '--run', '--passWithNoTests'], { stdio: 'inherit' });
  } else if (command === 'run-e2e') {
    const specs = parsePathList(process.env.E2E_SPECS, 'E2E_SPECS');
    if (specs.length === 0) return;
    execFileSync('npx', ['playwright', 'test', ...specs], { stdio: 'inherit' });
  } else if (command === 'local') {
    let list = false, json = false, base = 'origin/main';
    for (let i = 3; i < process.argv.length; i += 1) {
      const arg = process.argv[i];
      if (arg === '--list') list = true;
      else if (arg === '--json') json = true;
      else if (arg === '--base') {
        if (!process.argv[i + 1] || process.argv[i + 1].startsWith('--')) throw new Error('--base requires a value');
        base = process.argv[++i];
      } else if (arg.startsWith('--base=')) {
        base = arg.slice('--base='.length);
        if (!base) throw new Error('--base requires a value');
      } else throw new Error(`unknown local option: ${arg}`);
    }
    const repoDir = git(process.cwd(), ['rev-parse', '--show-toplevel']);
    const document = localChecksPlan(localChangedFiles(base, repoDir), { repoDir, base });
    if (list) {
      if (json) console.log(JSON.stringify(document));
      else for (const item of document.commands) console.log(`${item.id}: ${item.shell}`);
      return;
    }
    if (json) console.log(JSON.stringify(document));
    process.exitCode = runLocalChecks(document, { json });
  } else {
    throw new Error('Usage: node scripts/pr-checks.mjs plan|run-vitest|run-e2e|local [--list] [--json] [--base ref]');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(); } catch (error) { console.error(`pr-checks: ${error.message}`); process.exitCode = 1; }
}
