import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkVerdicts, enhancedCheck, findingsFrom, LEDGER_SCHEMA, managedWorktree, resolveRole, SCHEMA } from '../scripts/tandem-signoff.mjs';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'tandem-signoff-'));
  tempDirs.push(dir);
  return dir;
}

function writeFile(dir: string, name: string, text: string): string {
  const path = join(dir, name);
  writeFileSync(path, text, 'utf8');
  return path;
}

function git(dir: string, ...args: string[]) {
  const result = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout.trim();
}

function repository() {
  const dir = makeTempDir();
  git(dir, 'init', '-q');
  git(dir, 'config', 'user.email', 'test@example.invalid');
  git(dir, 'config', 'user.name', 'Test');
  writeFile(dir, 'package.json', '{}');
  git(dir, 'add', '.');
  git(dir, 'commit', '-qm', 'initial');
  return dir;
}

function marker(dir: string, content: Record<string, unknown> = { schema: 'tandem-managed/v1' }) {
  const path = resolve(dir, git(dir, 'rev-parse', '--git-dir'), 'tandem-managed.json');
  writeFileSync(path, JSON.stringify(content));
  return path;
}

function cli(args: string[], cwd = process.cwd(), env = process.env) {
  return spawnSync(process.execPath, [resolve('scripts/tandem-signoff.mjs'), ...args], { cwd, env, encoding: 'utf8' });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('tandem-signoff gate', () => {
  it('unwraps balanced Markdown markers and reads the final non-empty line', () => {
    const dir = makeTempDir();
    const one = writeFile(dir, 'one.txt', 'noise\n**SIGN-OFF: APPROVED**\n\n');
    const two = writeFile(dir, 'two.txt', '__SIGN-OFF: APPROVED__\n');
    const { document, exitCode } = checkVerdicts('signoff', [one, two]);
    expect(exitCode).toBe(0);
    expect(document.unanimous).toBe(true);
    expect(document.status).toBe('approved');
    expect(document.schema).toBe('tandem-signoff/v1');
    expect(document.schema).toBe(SCHEMA);
  });

  it('gives missing verdict precedence over changes_requested and rejects lowercase tokens', () => {
    const dir = makeTempDir();
    const one = writeFile(dir, 'one.txt', 'SIGN-OFF: CHANGES_REQUESTED\n');
    const two = writeFile(dir, 'two.txt', 'SIGN-OFF: approved\n');
    const { document, exitCode } = checkVerdicts('signoff', [one, two]);
    expect(exitCode).toBe(2);
    expect(document.status).toBe('missing');
    expect(document.unanimous).toBe(false);
  });

  it('reports changes_requested when both verdicts parse and one requests changes, and missing for unreadable files', () => {
    const dir = makeTempDir();
    const one = writeFile(dir, 'one.txt', 'SIGN-OFF: APPROVED\n');
    const two = writeFile(dir, 'two.txt', 'SIGN-OFF: CHANGES_REQUESTED\n');
    const changed = checkVerdicts('signoff', [one, two]);
    expect(changed.exitCode).toBe(1);
    expect(changed.document.status).toBe('changes_requested');
    expect(changed.document.unanimous).toBe(false);

    const unreadable = checkVerdicts('signoff', [one, join(dir, 'missing.txt')]);
    expect(unreadable.exitCode).toBe(2);
    expect(unreadable.document.status).toBe('missing');
  });

  it('requires at least two files for signoff unanimity', () => {
    const dir = makeTempDir();
    const one = writeFile(dir, 'one.txt', 'SIGN-OFF: APPROVED\n');
    const { document, exitCode } = checkVerdicts('signoff', [one]);
    expect(exitCode).toBe(2);
    expect(document.status).toBe('missing');
  });

  it('accepts canonical validation verdicts with backtick wrappers and requires blockers for FAIL', () => {
    const dir = makeTempDir();
    const path = writeFile(dir, 'validation.txt', '`VALIDATION: PASS`\n');
    const passResult = checkVerdicts('validation', [path]);
    expect(passResult.exitCode).toBe(0);
    expect(passResult.document.status).toBe('pass');
    expect(passResult.document.unanimous).toBe(true);

    writeFileSync(path, 'VALIDATION: FAIL\n', 'utf8');
    expect(checkVerdicts('validation', [path]).exitCode).toBe(2);
    expect(enhancedCheck({ kind: 'validation', files: [path], allowManaged: true }).exitCode).toBe(2);
    writeFileSync(path, 'BLOCKER: issue missing\nVALIDATION: FAIL\n', 'utf8');
    const failResult = enhancedCheck({ kind: 'validation', files: [path], allowManaged: true });
    expect(failResult.exitCode).toBe(1);
    expect(failResult.document.status).toBe('fail');
    expect(failResult.document.unanimous).toBe(false);
  });

  it('accepts multiple validation files and permits explicit Lite signoff', () => {
    const dir = makeTempDir();
    const one = writeFile(dir, 'one.txt', 'VALIDATION: PASS\n');
    const two = writeFile(dir, 'two.txt', 'VALIDATION: PASS\n');
    expect(checkVerdicts('validation', [one, two]).exitCode).toBe(0);
    expect(checkVerdicts('validation', [one, two], { min: 3 }).exitCode).toBe(2);
    const signoff = writeFile(dir, 'signoff.txt', 'SIGN-OFF: APPROVED');
    expect(checkVerdicts('signoff', [signoff], { min: 1 }).exitCode).toBe(0);
  });

  it('supports diagnosis and classifies only blockers as actionable findings', () => {
    const dir = makeTempDir();
    const path = writeFile(dir, 'diagnosis.txt', 'NIT: optional\nOUT-OF-SCOPE: future\nROOT-CAUSE: PROVEN');
    expect(enhancedCheck({ kind: 'diagnosis', files: [path], allowManaged: true }).document.status).toBe('proven');
    expect(findingsFrom(path).map((item) => item.severity)).toEqual(['NIT', 'OUT-OF-SCOPE']);
    writeFileSync(path, 'ROOT-CAUSE: REROUTE');
    expect(enhancedCheck({ kind: 'diagnosis', files: [path], allowManaged: true }).exitCode).toBe(3);
    writeFileSync(path, 'ROOT-CAUSE: UNPROVEN');
    expect(enhancedCheck({ kind: 'diagnosis', files: [path], allowManaged: true }).exitCode).toBe(1);
    const validation = writeFile(dir, 'validation.txt', 'NIT: optional\nOUT-OF-SCOPE: future\nVALIDATION: PASS');
    expect(enhancedCheck({ kind: 'validation', files: [validation], allowManaged: true }).exitCode).toBe(0);
  });

  it('rejects passing verdicts with blockers in the same file as malformed', () => {
    const dir = makeTempDir();
    const cases = [
      { kind: 'validation' as const, terminal: 'VALIDATION: PASS', other: 'VALIDATION: FAIL' },
      { kind: 'signoff' as const, terminal: 'SIGN-OFF: APPROVED', other: 'SIGN-OFF: CHANGES_REQUESTED' },
      { kind: 'diagnosis' as const, terminal: 'ROOT-CAUSE: PROVEN', other: 'ROOT-CAUSE: UNPROVEN' },
    ];
    for (const { kind, terminal, other } of cases) {
      const bad = writeFile(dir, `${kind}-bad.txt`, `BLOCKER: ${kind} issue\n${terminal}`);
      const clean = writeFile(dir, `${kind}-clean.txt`, terminal);
      const result = checkVerdicts(kind, [clean, bad], { min: 1 });
      expect(result.exitCode).toBe(2);
      expect(result.document).toMatchObject({ status: 'malformed', unanimous: false, findings: [{ severity: 'BLOCKER' }] });
      expect(result.document.reason).toContain(bad);
      const nonpassing = writeFile(dir, `${kind}-other.txt`, `BLOCKER: separate issue\n${other}`);
      const enhanced = enhancedCheck({ kind, files: [nonpassing, bad], min: 1, round: 3, allowManaged: true });
      expect(enhanced).toMatchObject({ exitCode: 2, document: { status: 'malformed' } });
      const cliResult = cli(['check', '--kind', kind, '--min', '1', '--allow-managed', '--json', bad]);
      expect(cliResult.status).toBe(2);
      expect(JSON.parse(cliResult.stdout)).toMatchObject({ status: 'malformed', exitCode: 2 });
    }
  });

  it('does not treat a blocker in another file as a contradiction with a passing verdict', () => {
    const dir = makeTempDir();
    const passing = writeFile(dir, 'passing.txt', 'VALIDATION: PASS');
    const failing = writeFile(dir, 'failing.txt', 'BLOCKER: issue\nVALIDATION: FAIL');
    expect(checkVerdicts('validation', [passing, failing])).toMatchObject({ exitCode: 1, document: { status: 'fail' } });
  });

  it('rejects noncanonical verdicts and invalid CLI options', () => {
    const dir = makeTempDir();
    const path = writeFile(dir, 'verdict.txt', 'VALIDATION: GREEN');
    expect(checkVerdicts('validation', [path]).exitCode).toBe(2);
    expect(cli(['check', '--kind', 'diagnosis', '--min', '0', path]).status).toBe(2);
    expect(cli(['check', '--kind', 'invalid', path]).status).toBe(2);
    expect(cli(['check', '--kind', 'diagnosis']).status).toBe(2);
  });

  it('enforces the three-round cap and writes neutral ledger entries including minFiles', () => {
    const dir = makeTempDir();
    const one = writeFile(dir, 'one.txt', 'SIGN-OFF: CHANGES_REQUESTED');
    const two = writeFile(dir, 'two.txt', 'SIGN-OFF: APPROVED');
    const ledger = join(dir, 'evidence', 'ledger.json');
    expect(enhancedCheck({ kind: 'signoff', files: [one, two], min: 1, phase: 2, round: 2, ledger, allowManaged: true }).exitCode).toBe(1);
    const capped = enhancedCheck({ kind: 'signoff', files: [one, two], min: 1, phase: 2, round: 3, ledger, allowManaged: true });
    expect(capped.exitCode).toBe(3);
    expect(capped.document.status).toBe('cap_reached');
    const data = JSON.parse(readFileSync(ledger, 'utf8'));
    expect(data.schema).toBe(LEDGER_SCHEMA);
    expect(data.schema).toBe('tandem-ledger/v1');
    expect(data.rounds.map((item: { minFiles: number }) => item.minFiles)).toEqual([1, 1]);
    expect(data.rounds[1]).toMatchObject({ phase: 2, round: 3, max: 3, exitCode: 3 });
  });

  it('resolves roles without environment, including managed and foreign repos', () => {
    const dir = repository();
    const envPath = writeFile(dir, 'env.sh', 'export TEST=1');
    const oldRun = process.env.TANDEM_RUN;
    delete process.env.TANDEM_RUN;
    try {
      expect(resolveRole(dir).role).toBe('orchestrator');
      process.env.TANDEM_RUN = 'test';
      expect(resolveRole(dir).role).toBe('child');
      delete process.env.TANDEM_RUN;
    } finally {
      if (oldRun !== undefined) process.env.TANDEM_RUN = oldRun;
    }
    const markerPath = marker(dir, { schema: 'tandem-managed/v1', envShellPath: envPath });
    expect(managedWorktree(dir)).toMatchObject({ managed: true, marker: { schema: 'tandem-managed/v1' } });
    expect(resolveRole(dir).role).toBe('child');
    const output = cli(['role', '--repo-dir', dir, '--json']);
    expect(JSON.parse(output.stdout)).toMatchObject({ schema: 'tandem-role/v1', role: 'child', managed: true, repoDir: dir });
    expect(cli(['role', '--repo-dir', dir, '--shell']).stdout.trim()).toBe(`source "${envPath}"`);
    const foreign = makeTempDir();
    expect(resolveRole(foreign).role).toBe('foreign-repo');
    rmSync(markerPath);
    delete process.env.TANDEM_RUN;
    try { expect(resolveRole(dir).role).toBe('orchestrator'); }
    finally { if (oldRun !== undefined) process.env.TANDEM_RUN = oldRun; }
  });

  it('refuses managed checks without override and supports both SHA flags and key forms', () => {
    const dir = repository();
    const outside = makeTempDir();
    const file = writeFile(outside, 'verdict.txt', 'VALIDATION: PASS');
    const sha = git(dir, 'rev-parse', 'HEAD');
    marker(dir);
    expect(cli(['check', '--kind', 'validation', '--repo-dir', dir, '--json', file]).status).toBe(5);
    expect(cli(['check', '--kind', 'validation', '--repo-dir', dir, '--allow-managed', '--json', file]).status).toBe(0);
    for (const line of [`TANDEM-SHA: ${sha}`, `TANDEM-SHA: studio=${sha.slice(0, 8)}`, `TANDEM-SHAS: native=wrong studio=${sha}`]) {
      writeFile(outside, 'verdict.txt', `${line}\nVALIDATION: PASS`);
      expect(cli(['check', '--kind', 'validation', '--repo-dir', dir, '--allow-managed', '--check-sha', file]).status).toBe(0);
      expect(cli(['check', '--kind', 'validation', '--repo-dir', dir, '--allow-managed', '--check-shas', file]).status).toBe(0);
    }
    writeFile(outside, 'verdict.txt', `TANDEM-SHAS: native=${sha}\nVALIDATION: PASS`);
    expect(cli(['check', '--kind', 'validation', '--repo-dir', dir, '--allow-managed', '--check-shas', file]).status).toBe(4);
    writeFile(outside, 'verdict.txt', 'TANDEM-SHA: 1234567\nVALIDATION: PASS');
    expect(cli(['check', '--kind', 'validation', '--repo-dir', dir, '--allow-managed', '--check-shas', file]).status).toBe(4);
  });

  it('accepts 4–40 character SHA prefixes and rejects shorter prefixes as stale', () => {
    const dir = repository();
    const outside = makeTempDir();
    const file = writeFile(outside, 'verdict.txt', '');
    const sha = git(dir, 'rev-parse', 'HEAD');
    for (const size of [1, 2, 3, 4, 6, 40]) {
      writeFile(outside, 'verdict.txt', `TANDEM-SHA: ${sha.slice(0, size).toUpperCase()}\nVALIDATION: PASS`);
      const result = enhancedCheck({ kind: 'validation', files: [file], repoDir: dir, checkSha: true });
      expect(result.exitCode).toBe(size < 4 ? 4 : 0);
      expect(result.document.status).toBe(size < 4 ? 'stale' : 'pass');
    }
  });

  it('checks every repeated SHA declaration and rejects conflicts across lines and files', () => {
    const dir = repository();
    const outside = makeTempDir();
    const sha = git(dir, 'rev-parse', 'HEAD');
    const wrong = sha[0] === '0' ? `1${sha.slice(1)}` : `0${sha.slice(1)}`;
    const file = writeFile(outside, 'verdict.txt', '');
    const same = writeFile(outside, 'same.txt', `TANDEM-SHA: studio=${sha.slice(0, 6)}\nVALIDATION: PASS`);
    const mismatched = writeFile(outside, 'mismatched.txt', `TANDEM-SHA: studio=${wrong.slice(0, 6)}\nVALIDATION: PASS`);
    for (const lines of [
      `TANDEM-SHA: ${sha}\nTANDEM-SHA: studio=${wrong}`,
      `TANDEM-SHAS: studio=${sha.slice(0, 6)} studio=${wrong.slice(0, 6)}`,
      `TANDEM-SHA: studio=${wrong}\nTANDEM-SHAS: studio=${sha}`,
    ]) {
      writeFile(outside, 'verdict.txt', `${lines}\nVALIDATION: PASS`);
      const result = enhancedCheck({ kind: 'validation', files: [file], repoDir: dir, checkShas: true });
      expect(result).toMatchObject({ exitCode: 4, document: { status: 'stale' } });
      expect(result.document.reasons).toContainEqual(expect.stringContaining('conflicting studio SHA'));
    }
    writeFile(outside, 'verdict.txt', `TANDEM-SHA: ${sha}\nTANDEM-SHAS: studio=${sha.slice(0, 6)}\nVALIDATION: PASS`);
    expect(enhancedCheck({ kind: 'validation', files: [file, same], repoDir: dir, checkSha: true }).exitCode).toBe(0);
    expect(enhancedCheck({ kind: 'validation', files: [same, mismatched], repoDir: dir, checkSha: true }))
      .toMatchObject({ exitCode: 4, document: { status: 'stale' } });
  });

  it('rejects dirty SHAs and each missing SHA in multi-file checks', () => {
    const dir = repository();
    const sha = git(dir, 'rev-parse', 'HEAD');
    const one = writeFile(dir, 'one.txt', `TANDEM-SHA: ${sha}\nSIGN-OFF: APPROVED`);
    const two = writeFile(dir, 'two.txt', `TANDEM-SHA: ${sha}\nSIGN-OFF: APPROVED`);
    expect(enhancedCheck({ kind: 'signoff', files: [one, two], repoDir: dir, checkSha: true }).exitCode).toBe(4);
    git(dir, 'add', '.');
    git(dir, 'commit', '-qm', 'verdicts');
    const head = git(dir, 'rev-parse', 'HEAD');
    writeFile(dir, 'one.txt', `TANDEM-SHA: ${head}\nSIGN-OFF: APPROVED`);
    writeFile(dir, 'two.txt', `TANDEM-SHA: ${head}\nSIGN-OFF: APPROVED`);
    expect(enhancedCheck({ kind: 'signoff', files: [one, two], repoDir: dir, checkSha: true }).exitCode).toBe(4);
    git(dir, 'add', '.');
    git(dir, 'commit', '-qm', 'verdict SHAs');
    const clean = git(dir, 'rev-parse', 'HEAD');
    const outside = makeTempDir();
    const a = writeFile(outside, 'a.txt', `TANDEM-SHA: ${clean}\nSIGN-OFF: APPROVED`);
    const b = writeFile(outside, 'b.txt', `TANDEM-SHA: ${clean}\nSIGN-OFF: APPROVED`);
    expect(enhancedCheck({ kind: 'signoff', files: [a, b], repoDir: dir, checkSha: true }).exitCode).toBe(0);
    writeFile(outside, 'b.txt', 'SIGN-OFF: APPROVED');
    expect(enhancedCheck({ kind: 'signoff', files: [a, b], repoDir: dir, checkSha: true }).exitCode).toBe(4);
  });
});
