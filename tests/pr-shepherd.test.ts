import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  classifyChecks,
  evaluatePrState,
  extractReleaseNotes,
  findBodyOnlyReleaseNotes,
  guardAddedDiff,
  normalizeGithubSlug,
  selectBranchPr,
} from '../scripts/pr-shepherd.mjs';

describe('pr-shepherd helpers', () => {
  it('refuses managed preflight before remote operations unless explicitly allowed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'studio-pr-'));
    try {
      const git = (args: string[]) => spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
      expect(git(['init', '-q']).status).toBe(0);
      const gitDir = git(['rev-parse', '--git-dir']).stdout.trim();
      writeFileSync(resolve(dir, gitDir, 'tandem-managed.json'), '{"schema":"tandem-managed/v1"}');
      const script = resolve('scripts/pr-shepherd.mjs');
      const refused = spawnSync(process.execPath, [script, 'preflight', '--json'], { cwd: dir, encoding: 'utf8' });
      expect(refused.status).toBe(5);
      expect(JSON.parse(refused.stdout)).toMatchObject({ status: 'child_refused', refusals: [{ reason: 'managed-worktree' }] });
      const allowed = spawnSync(process.execPath, [script, 'preflight', '--allow-managed', '--json'], { cwd: dir, encoding: 'utf8' });
      expect(allowed.status).toBe(3);
      expect(JSON.parse(allowed.stdout).refusals).not.toContainEqual(expect.objectContaining({ reason: 'managed-worktree' }));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('normalizes GitHub HTTPS and SSH remote URLs and rejects local paths', () => {
    expect(normalizeGithubSlug('https://github.com/SFenton/ha-native-home-app.git')).toBe('SFenton/ha-native-home-app');
    expect(normalizeGithubSlug('git@github.com:SFenton/ha-native-home-app.git')).toBe('SFenton/ha-native-home-app');
    expect(normalizeGithubSlug('ssh://git@github.com/SFenton/ha-native-home-app')).toBe('SFenton/ha-native-home-app');
    expect(normalizeGithubSlug('/Users/example/local-bare-repo.git')).toBeNull();
    expect(normalizeGithubSlug('https://gitlab.example/SFenton/ha-native-home-app.git')).toBeNull();
  });

  it('rejects secret material and local-only runtime paths while allowing .env.example', () => {
    const clean = guardAddedDiff(
      ['const STUDIO_AUTH_TOKEN = process.env.STUDIO_AUTH_TOKEN;'],
      ['.env.example', 'src/workspace2/App.tsx'],
    );
    expect(clean.ok).toBe(true);
    expect(clean.violations).toEqual([]);

    const keyHeader = `-----BEGIN RSA PRIVATE ${'KEY'}-----`;
    const fakeToken = `${'ghp'}_${'X'.repeat(24)}`;
    const fakeCred = `STUDIO_AUTH_TOKEN = "${'T'.repeat(24)}"`;
    const fakeJwt = `HA_TOKEN=eyJ${'A'.repeat(12)}.${'B'.repeat(12)}.${'C'.repeat(12)}`;

    expect(guardAddedDiff([keyHeader], []).violations[0]?.reason).toBe('secret-private-key');
    expect(guardAddedDiff([fakeToken], []).violations[0]?.reason).toBe('secret-token');
    expect(guardAddedDiff([fakeCred], []).violations[0]?.reason).toBe('secret-credential');
    expect(guardAddedDiff([fakeJwt], []).violations[0]?.reason).toBe('secret-credential');

    const badFiles = guardAddedDiff([], ['.env', '.local/restore.json', 'data/native-v2/draft.json']);
    expect(badFiles.ok).toBe(false);
    expect(badFiles.violations.map((v) => v.reason)).toEqual([
      'secret-file',
      'forbidden-local-path',
      'forbidden-local-path',
    ]);
  });

  it('extracts release-note trailers and warns on body-only notes', () => {
    const release = extractReleaseNotes([
      { subject: 'fix: trim trailing space', body: 'Release-Note: Trim extra whitespace in labels.' },
      { subject: 'feat: add tandem skill', body: '' },
    ]);
    expect(release.level).toBe('minor');
    expect(release.notes).toEqual([
      'Trim extra whitespace in labels.',
      'add tandem skill',
    ]);

    const bodyOnly = findBodyOnlyReleaseNotes(
      'Summary\nRelease-Note: Trim extra whitespace in labels.\nRelease-Note: Uncommitted note only in PR body\n',
      release.notes,
    );
    expect(bodyOnly).toEqual(['Uncommitted note only in PR body']);
  });

  it('classifies check runs and tracks the required studio gate', () => {
    const result = classifyChecks([
      { __typename: 'CheckRun', name: 'author', status: 'COMPLETED', conclusion: 'SUCCESS' },
      { __typename: 'CheckRun', name: 'checks', status: 'COMPLETED', conclusion: 'SKIPPED' },
      { __typename: 'CheckRun', name: 'studio', status: 'IN_PROGRESS', conclusion: '' },
    ]);
    expect(result.passed).toEqual(['author', 'checks']);
    expect(result.pending).toEqual(['studio']);
    expect(result.failed).toEqual([]);
    expect(result.requiredGateState).toBe('pending');
  });

  it('evaluates full PR lifecycle states from setup through owner-gated merge', () => {
    const basePr = {
      url: 'https://github.com/SFenton/ha-native-home-app/pull/60',
      state: 'OPEN',
      isDraft: false,
      headRefOid: 'abc1234',
      author: { login: 'SFenton' },
      mergeable: 'MERGEABLE',
      mergeStateStatus: 'CLEAN',
      reviewDecision: '',
      statusCheckRollup: [
        { __typename: 'CheckRun', name: 'author', status: 'COMPLETED', conclusion: 'SUCCESS' },
        { __typename: 'CheckRun', name: 'studio', status: 'COMPLETED', conclusion: 'SUCCESS' },
      ],
    };

    expect(evaluatePrState({ pr: null }).nextAction).toBe('no-pr');

    const ready = evaluatePrState({ pr: basePr, viewerLogin: 'SFenton', unresolvedThreadCount: 0 });
    expect(ready.nextAction).toBe('ready-to-merge');
    expect(ready.canMerge).toBe(true);
    expect(ready.summaryLine).toContain('PR https://github.com/SFenton/ha-native-home-app/pull/60, head abc1234');

    const nonOwner = evaluatePrState({ pr: basePr, viewerLogin: 'someone-else', unresolvedThreadCount: 0 });
    expect(nonOwner.nextAction).toBe('manual-merge-required');
    expect(nonOwner.canMerge).toBe(false);

    const conflicting = evaluatePrState({
      pr: { ...basePr, mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY' },
      viewerLogin: 'SFenton',
    });
    expect(conflicting.nextAction).toBe('fix-conflicts');

    const failing = evaluatePrState({
      pr: {
        ...basePr,
        statusCheckRollup: [
          { __typename: 'CheckRun', name: 'checks', status: 'COMPLETED', conclusion: 'FAILURE' },
          { __typename: 'CheckRun', name: 'studio', status: 'COMPLETED', conclusion: 'FAILURE' },
        ],
      },
      viewerLogin: 'SFenton',
    });
    expect(failing.nextAction).toBe('fix-checks');

    const unresolved = evaluatePrState({ pr: basePr, viewerLogin: 'SFenton', unresolvedThreadCount: 2 });
    expect(unresolved.nextAction).toBe('address-review');

    const merged = evaluatePrState({ pr: { ...basePr, state: 'MERGED' }, viewerLogin: 'SFenton' });
    expect(merged.nextAction).toBe('already-merged');

    expect(selectBranchPr([
      { number: 1, state: 'CLOSED' },
      { number: 2, state: 'MERGED' },
      { number: 3, state: 'OPEN' },
    ])?.number).toBe(3);
    expect(selectBranchPr([
      { number: 1, state: 'CLOSED' },
      { number: 2, state: 'MERGED' },
    ])?.number).toBe(2);
    expect(selectBranchPr([])).toBeNull();
  });
});
