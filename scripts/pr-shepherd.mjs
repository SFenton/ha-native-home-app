#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { planPrChecks } from './pr-checks.mjs';
import { managedWorktree } from './tandem-signoff.mjs';

export const SCHEMA = 'studio.pr-shepherd/v1';
export const REPO_SLUG = 'SFenton/ha-native-home-app';
export const OWNER_LOGIN = 'SFenton';
export const REQUIRED_CHECK_NAME = 'studio';
export const DEFAULT_BASE = 'main';

const SECRET_FILE_SUFFIXES = ['.p8', '.p12', '.mobileprovision', '.pem', '.key', '.env'];
const FORBIDDEN_PATH_PREFIXES = ['.local/', 'data/'];
const QUIET_NOTES = /^(none|n\/a|not user visible)\.?$/i;

const PRIVATE_KEY_RE = new RegExp(`-----BEGIN [A-Z ]+ PRIVATE ${'KEY'}-----`);
const GH_TOKEN_RE = new RegExp(`(?:${'ghp'}_|${'github_pat'}_)[A-Za-z0-9_]{20,}`);
const CREDENTIAL_RE = new RegExp(
  `(?:X-API-Key|STUDIO_AUTH_TOKEN|HA_TOKEN)["']?\\s*[:=]\\s*(?:["'](?!\\$|\\{|<)(?:eyJ[A-Za-z0-9_.-]{16,}|[A-Za-z0-9_/+=-]{16,})["']|(?!\\$|\\{|<)(?:eyJ[A-Za-z0-9_.-]{16,}|[A-Za-z0-9_/+=-]{16,})(?![A-Za-z0-9_.]))`,
  'i',
);

/** Normalize a GitHub HTTPS or SSH remote URL to `owner/repo`, or null if non-GitHub/local. */
export function normalizeGithubSlug(url) {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return null;
  let match = /^https:\/\/github\.com\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(trimmed);
  if (!match) {
    match = /^(?:ssh:\/\/)?git@github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(trimmed);
  }
  if (!match) return null;
  return `${match[1]}/${match[2]}`;
}

/** Reject secret material and local-only runtime files in added diff lines and paths. */
export function guardAddedDiff(addedLines, addedPaths) {
  const violations = [];
  for (const line of addedLines) {
    if (PRIVATE_KEY_RE.test(line)) {
      violations.push({ reason: 'secret-private-key', detail: 'added private key material' });
      break;
    }
    if (GH_TOKEN_RE.test(line)) {
      violations.push({ reason: 'secret-token', detail: 'added GitHub token material' });
      break;
    }
    if (CREDENTIAL_RE.test(line)) {
      violations.push({ reason: 'secret-credential', detail: 'added literal API or auth token' });
      break;
    }
  }
  for (const rawPath of addedPaths) {
    const normalized = rawPath.replaceAll('\\', '/');
    const name = basename(normalized);
    if (
      name !== '.env.example'
      && SECRET_FILE_SUFFIXES.some((suffix) => name === suffix || name.endsWith(suffix))
    ) {
      violations.push({ reason: 'secret-file', detail: `added secret-bearing file: ${normalized}` });
    }
    if (FORBIDDEN_PATH_PREFIXES.some((prefix) => normalized.startsWith(prefix))) {
      violations.push({ reason: 'forbidden-local-path', detail: `added local-only path: ${normalized}` });
    }
  }
  return { ok: violations.length === 0, violations };
}

function readTrailer(body, name) {
  const prefix = `${name.toLowerCase()}:`;
  const line = body.split(/\r?\n/).find((item) => item.toLowerCase().startsWith(prefix));
  return line ? line.slice(prefix.length).trim() : null;
}

/** Compute expected version bump level and changelog notes matching `scripts/next-version.ts`. */
export function extractReleaseNotes(commits) {
  let level = 'patch';
  const notes = [];
  for (const commit of commits) {
    const subject = commit.subject ?? '';
    const body = commit.body ?? '';
    if (/^Merge /.test(subject)) continue;
    const forced = readTrailer(body, 'Release-Note')?.toLowerCase();
    let commitLevel = 'patch';
    if (forced === 'major') {
      commitLevel = 'major';
    } else if (forced === 'minor') {
      commitLevel = 'minor';
    } else if (/^[a-z]+(\([^)]*\))?!:/.test(subject) || /^BREAKING[ -]CHANGE:/m.test(body)) {
      commitLevel = 'major';
    } else if (/^feat(\([^)]*\))?:/.test(subject)) {
      commitLevel = 'minor';
    }
    if (commitLevel === 'major') level = 'major';
    else if (commitLevel === 'minor' && level === 'patch') level = 'minor';

    const rawNote = readTrailer(body, 'Release-Note');
    const note = rawNote && !QUIET_NOTES.test(rawNote) && !/^(major|minor|patch)$/i.test(rawNote)
      ? rawNote
      : commitLevel !== 'patch'
        ? subject.replace(/^[a-z]+(\([^)]*\))?!?:\s*/, '')
        : null;
    if (note && !notes.includes(note)) notes.push(note);
  }
  return { level, notes };
}

/** Return `Release-Note:` lines present in a PR body that do not appear in commit trailers. */
export function findBodyOnlyReleaseNotes(bodyText, commitNotes) {
  if (!bodyText) return [];
  const known = new Set(commitNotes);
  const bodyOnly = [];
  for (const line of bodyText.split(/\r?\n/)) {
    const match = /^Release-Note:\s*(.+)$/i.exec(line.trim());
    if (!match) continue;
    const value = match[1].trim();
    if (!value || QUIET_NOTES.test(value) || /^(major|minor|patch)$/i.test(value)) continue;
    if (!known.has(value)) bodyOnly.push(value);
  }
  return bodyOnly;
}

/** Classify GitHub `statusCheckRollup` entries into passed, failed, pending, and required `studio` gate state. */
export function classifyChecks(rollup) {
  const passed = [];
  const failed = [];
  const pending = [];
  let requiredGateState = 'missing';

  const passConclusions = new Set(['SUCCESS', 'SKIPPED', 'NEUTRAL']);
  const failConclusions = new Set(['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'STALE']);

  for (const item of rollup ?? []) {
    const name = item.name || item.context || 'unnamed-check';
    let bucket = 'pending';
    if (item.__typename === 'StatusContext' || ('state' in item && !('status' in item))) {
      const state = String(item.state ?? '').toUpperCase();
      if (state === 'SUCCESS') bucket = 'passed';
      else if (state === 'FAILURE' || state === 'ERROR') bucket = 'failed';
      else bucket = 'pending';
    } else {
      const status = String(item.status ?? '').toUpperCase();
      const conclusion = String(item.conclusion ?? '').toUpperCase();
      if (status !== 'COMPLETED') {
        bucket = 'pending';
      } else if (passConclusions.has(conclusion)) {
        bucket = 'passed';
      } else if (failConclusions.has(conclusion)) {
        bucket = 'failed';
      } else {
        bucket = 'pending';
      }
    }

    if (bucket === 'passed') passed.push(name);
    else if (bucket === 'failed') failed.push(name);
    else pending.push(name);

    if (name === REQUIRED_CHECK_NAME) {
      requiredGateState = bucket;
    }
  }

  return { passed, failed, pending, requiredGateState };
}

/** Determine the deterministic next action for shepherding a PR from setup through merge. */
export function evaluatePrState(input) {
  const ownerLogin = input.ownerLogin ?? OWNER_LOGIN;
  const pr = input.pr ?? null;
  if (!pr) {
    return {
      nextAction: 'no-pr',
      canMerge: false,
      blockers: ['no-open-pr'],
      checks: { passed: [], failed: [], pending: [], requiredGateState: 'missing' },
      summaryLine: null,
    };
  }

  const checks = classifyChecks(pr.statusCheckRollup);
  const unresolvedThreads = input.unresolvedThreadCount ?? 0;
  const authorLogin = pr.author?.login ?? pr.authorLogin ?? '';
  const viewerLogin = input.viewerLogin ?? '';
  const reviewDecision = pr.reviewDecision ?? '';
  const mergeable = pr.mergeable ?? 'UNKNOWN';
  const mergeStateStatus = pr.mergeStateStatus ?? 'UNKNOWN';

  const checkSummary = checks.failed.length > 0
    ? `checks failing (${checks.failed.join(', ')})`
    : checks.pending.length > 0 || checks.requiredGateState === 'pending'
      ? `checks pending (${checks.pending.length || 1} running)`
      : checks.requiredGateState === 'passed'
        ? 'checks green'
        : 'checks not yet reported';

  const reviewSummary = reviewDecision === 'CHANGES_REQUESTED'
    ? 'changes requested'
    : unresolvedThreads > 0
      ? `${unresolvedThreads} unresolved review thread(s)`
      : reviewDecision === 'APPROVED'
        ? 'approved'
        : 'no blocking reviews';

  const summaryLine = `PR ${pr.url}, head ${pr.headRefOid}, checks and reviews ${checkSummary}; ${reviewSummary}`;

  if (pr.state === 'MERGED') {
    return { nextAction: 'already-merged', canMerge: false, blockers: [], checks, summaryLine };
  }
  if (pr.state !== 'OPEN') {
    return { nextAction: 'closed', canMerge: false, blockers: ['pr-closed'], checks, summaryLine };
  }

  const blockers = [];
  if (pr.isDraft) blockers.push('draft');
  if (mergeable === 'CONFLICTING' || mergeStateStatus === 'DIRTY') blockers.push('merge-conflicts');
  if (checks.failed.length > 0) blockers.push('failing-checks');
  if (reviewDecision === 'CHANGES_REQUESTED') blockers.push('changes-requested');
  if (unresolvedThreads > 0) blockers.push('unresolved-review-threads');
  if (checks.pending.length > 0 || checks.requiredGateState === 'pending') blockers.push('checks-pending');
  if (checks.requiredGateState === 'missing') blockers.push('required-check-missing');
  if (mergeStateStatus === 'BEHIND') blockers.push('branch-behind-base');
  if (mergeable === 'UNKNOWN') blockers.push('mergeability-unknown');

  const ownerAuthorized = viewerLogin === ownerLogin && authorLogin === ownerLogin;
  if (!ownerAuthorized) blockers.push('owner-authorization-required');

  let nextAction;
  if (pr.isDraft) nextAction = 'mark-ready';
  else if (mergeable === 'CONFLICTING' || mergeStateStatus === 'DIRTY') nextAction = 'fix-conflicts';
  else if (checks.failed.length > 0) nextAction = 'fix-checks';
  else if (reviewDecision === 'CHANGES_REQUESTED' || unresolvedThreads > 0) nextAction = 'address-review';
  else if (checks.pending.length > 0 || checks.requiredGateState === 'pending' || checks.requiredGateState === 'missing') {
    nextAction = 'wait-checks';
  } else if (mergeStateStatus === 'BEHIND') nextAction = 'update-branch';
  else if (mergeable === 'UNKNOWN') nextAction = 'wait-mergeability';
  else if (!ownerAuthorized) nextAction = 'manual-merge-required';
  else nextAction = 'ready-to-merge';

  return {
    nextAction,
    canMerge: nextAction === 'ready-to-merge',
    blockers,
    checks,
    summaryLine,
  };
}

function runCommand(command, args) {
  return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function tryCommand(command, args) {
  try {
    return { ok: true, stdout: runCommand(command, args), stderr: '' };
  } catch (error) {
    return {
      ok: false,
      stdout: typeof error?.stdout === 'string' ? error.stdout.trim() : '',
      stderr: typeof error?.stderr === 'string' ? error.stderr.trim() : String(error),
    };
  }
}

function lsRemoteHeads(remoteUrl, base, branch) {
  const result = tryCommand('git', [
    'ls-remote', '--heads', remoteUrl, `refs/heads/${base}`, `refs/heads/${branch}`,
  ]);
  if (!result.ok) return { reachable: false, baseSha: null, branchSha: null, error: result.stderr };
  let baseSha = null;
  let branchSha = null;
  for (const line of result.stdout.split(/\r?\n/)) {
    const [sha, ref] = line.trim().split(/\s+/);
    if (ref === `refs/heads/${base}`) baseSha = sha;
    if (ref === `refs/heads/${branch}`) branchSha = sha;
  }
  return { reachable: true, baseSha, branchSha, error: null };
}

function runPreflight(options) {
  const base = options.base ?? DEFAULT_BASE;
  const remote = options.remote ?? 'origin';
  const refusals = [];
  const warnings = [];

  const managed = managedWorktree();
  if (managed.managed && !options.allowManaged) {
    return {
      exitCode: 5,
      document: {
        schema: SCHEMA, command: 'preflight', ok: false, exitCode: 5, status: 'child_refused',
        repoRoot: managed.repoDir, base, remote,
        refusals: [{ reason: 'managed-worktree', detail: 'managed worktree requires --allow-managed for PR preflight' }],
      },
    };
  }

  const rootRes = tryCommand('git', ['rev-parse', '--show-toplevel']);
  if (!rootRes.ok) {
    return { exitCode: 3, document: { schema: SCHEMA, command: 'preflight', ok: false, refusals: [{ reason: 'not-git-repo', detail: rootRes.stderr }] } };
  }
  const repoRoot = rootRes.stdout;

  const branchRes = tryCommand('git', ['symbolic-ref', '--quiet', '--short', 'HEAD']);
  const branch = branchRes.ok ? branchRes.stdout : '';
  if (!branch) {
    refusals.push({ reason: 'detached-head', detail: 'create or switch to a named branch before opening a PR' });
  } else if (branch === base || branch === 'stable') {
    refusals.push({ reason: 'protected-branch', detail: `refusing PR preflight directly from branch "${branch}"` });
  }

  const statusRes = tryCommand('git', ['status', '--porcelain']);
  const dirtyFiles = statusRes.ok && statusRes.stdout
    ? statusRes.stdout.split(/\r?\n/).filter(Boolean)
    : [];
  if (dirtyFiles.length > 0) {
    if (options.allowDirty) {
      warnings.push({ reason: 'dirty-worktree', detail: `${dirtyFiles.length} uncommitted path(s) present` });
    } else {
      refusals.push({ reason: 'dirty-worktree', detail: `${dirtyFiles.length} uncommitted path(s); commit or stash before pushing` });
    }
  }

  const remoteUrlRes = tryCommand('git', ['remote', 'get-url', '--push', remote]);
  const remoteUrl = remoteUrlRes.ok ? remoteUrlRes.stdout : '';
  const slug = normalizeGithubSlug(remoteUrl);
  if (!remoteUrl || !slug) {
    refusals.push({ reason: 'invalid-remote', detail: `remote "${remote}" must be a GitHub URL, not a local path` });
  } else if (slug.toLowerCase() !== REPO_SLUG.toLowerCase()) {
    refusals.push({ reason: 'unexpected-remote', detail: `remote "${remote}" points to "${slug}", expected "${REPO_SLUG}"` });
  }

  const baseRefCandidates = [`${remote}/${base}`, base];
  let resolvedBaseRef = null;
  for (const candidate of baseRefCandidates) {
    if (tryCommand('git', ['rev-parse', '--verify', candidate]).ok) {
      resolvedBaseRef = candidate;
      break;
    }
  }
  if (!resolvedBaseRef) {
    refusals.push({ reason: 'missing-base-ref', detail: `cannot resolve base ref "${remote}/${base}" or "${base}"` });
  }

  const remoteState = remoteUrl && slug && branch
    ? lsRemoteHeads(remoteUrl, base, branch)
    : { reachable: false, baseSha: null, branchSha: null, error: null };

  if (remoteState.reachable && remoteState.baseSha && resolvedBaseRef) {
    const localBaseSha = tryCommand('git', ['rev-parse', resolvedBaseRef]).stdout;
    if (localBaseSha && localBaseSha !== remoteState.baseSha) {
      warnings.push({
        reason: 'stale-local-base',
        detail: `local ${resolvedBaseRef} (${localBaseSha.slice(0, 8)}) differs from remote ${base} (${remoteState.baseSha.slice(0, 8)})`,
      });
    }
  }

  if (remoteState.reachable && remoteState.branchSha) {
    const isAncestor = tryCommand('git', ['merge-base', '--is-ancestor', remoteState.branchSha, 'HEAD']).ok;
    if (!isAncestor) {
      refusals.push({
        reason: 'remote-branch-diverged',
        detail: `remote branch "${branch}" (${remoteState.branchSha.slice(0, 8)}) is not an ancestor of HEAD; reconcile without force-pushing`,
      });
    }
  }

  let mergeBase = null;
  let ahead = 0;
  let behind = 0;
  let changedFiles = [];
  let release = { level: 'patch', notes: [] };
  let checkPlan = null;

  if (resolvedBaseRef) {
    const mbRes = tryCommand('git', ['merge-base', resolvedBaseRef, 'HEAD']);
    if (mbRes.ok) {
      mergeBase = mbRes.stdout;
      const countsRes = tryCommand('git', ['rev-list', '--left-right', '--count', `${resolvedBaseRef}...HEAD`]);
      if (countsRes.ok) {
        const [left, right] = countsRes.stdout.split(/\s+/).map(Number);
        behind = left || 0;
        ahead = right || 0;
      }
      if (behind > 0) {
        warnings.push({ reason: 'branch-behind-base', detail: `branch is ${behind} commit(s) behind ${resolvedBaseRef}` });
      }

      const diffNamesRes = tryCommand('git', ['diff', '--name-only', mergeBase, 'HEAD']);
      changedFiles = diffNamesRes.ok && diffNamesRes.stdout
        ? diffNamesRes.stdout.split(/\r?\n/).filter(Boolean)
        : [];
      const addedNamesRes = tryCommand('git', ['diff', '--name-only', '--diff-filter=A', mergeBase, 'HEAD']);
      const addedPaths = addedNamesRes.ok && addedNamesRes.stdout
        ? addedNamesRes.stdout.split(/\r?\n/).filter(Boolean)
        : [];
      const diffRes = tryCommand('git', ['diff', '--unified=0', mergeBase, 'HEAD']);
      const addedLines = diffRes.ok
        ? diffRes.stdout.split(/\r?\n/).filter((line) => line.startsWith('+') && !line.startsWith('+++')).map((line) => line.slice(1))
        : [];

      const guard = guardAddedDiff(addedLines, addedPaths);
      if (!guard.ok) {
        refusals.push(...guard.violations);
      }

      const logRes = tryCommand('git', ['log', '--reverse', '--format=%s%x1f%b%x1e', `${mergeBase}..HEAD`]);
      const commits = logRes.ok
        ? logRes.stdout.split('\x1e').map((entry) => entry.replace(/^\n/, '')).filter(Boolean).map((entry) => {
          const [subject = '', body = ''] = entry.split('\x1f');
          return { subject, body };
        })
        : [];
      release = extractReleaseNotes(commits);
      if (options.bodyFile) {
        try {
          const bodyText = readFileSync(resolve(options.bodyFile), 'utf8');
          const bodyOnly = findBodyOnlyReleaseNotes(bodyText, release.notes);
          if (bodyOnly.length > 0) {
            warnings.push({
              reason: 'release-notes-body-only',
              detail: `PR body contains Release-Note line(s) missing from commit trailers: ${bodyOnly.join('; ')}`,
            });
          }
        } catch (error) {
          refusals.push({ reason: 'body-file-unreadable', detail: String(error) });
        }
      }
      checkPlan = planPrChecks(changedFiles);
    }
  }

  let exitCode = 0;
  if (refusals.length > 0) exitCode = 3;
  else if (ahead === 0) exitCode = 7;

  return {
    exitCode,
    document: {
      schema: SCHEMA,
      command: 'preflight',
      ok: exitCode === 0,
      exitCode,
      repoRoot,
      slug: slug ?? null,
      remote,
      base,
      resolvedBaseRef,
      branch,
      head: tryCommand('git', ['rev-parse', 'HEAD']).stdout || null,
      mergeBase,
      ahead,
      behind,
      dirtyFiles,
      remoteState,
      changedFiles,
      release,
      checkPlan,
      warnings,
      refusals,
    },
  };
}

function queryUnresolvedThreads(prNumber) {
  const [owner, repo] = REPO_SLUG.split('/');
  const query = `query($owner:String!,$repo:String!,$number:Int!){repository(owner:$owner,name:$repo){pullRequest(number:$number){reviewThreads(first:100){nodes{isResolved isOutdated}}}}}`;
  const res = tryCommand('gh', [
    'api', 'graphql',
    '-f', `query=${query}`,
    '-F', `owner=${owner}`,
    '-F', `repo=${repo}`,
    '-F', `number=${prNumber}`,
  ]);
  if (!res.ok) return null;
  try {
    const parsed = JSON.parse(res.stdout);
    const nodes = parsed?.data?.repository?.pullRequest?.reviewThreads?.nodes ?? [];
    return nodes.filter((node) => !node.isResolved && !node.isOutdated).length;
  } catch {
    return null;
  }
}

/** Choose the most relevant PR for a branch: OPEN first, then MERGED, then newest CLOSED. */
export function selectBranchPr(prs) {
  if (!Array.isArray(prs) || prs.length === 0) return null;
  const open = prs.find((item) => item.state === 'OPEN');
  if (open) return open;
  const merged = prs.find((item) => item.state === 'MERGED');
  if (merged) return merged;
  return prs[0];
}

function runStatus(options) {
  let prNumber = options.pr ? String(options.pr) : null;
  if (!prNumber) {
    const branchRes = tryCommand('git', ['symbolic-ref', '--quiet', '--short', 'HEAD']);
    const branch = branchRes.ok ? branchRes.stdout : '';
    if (!branch) {
      return {
        exitCode: 3,
        document: {
          schema: SCHEMA,
          command: 'status',
          ok: false,
          exitCode: 3,
          error: 'detached HEAD; pass --pr <number> or switch to a branch',
        },
      };
    }
    const listRes = tryCommand('gh', [
      'pr', 'list',
      '--repo', REPO_SLUG,
      '--head', branch,
      '--state', 'all',
      '--limit', '10',
      '--json', 'number,state',
    ]);
    if (!listRes.ok) {
      return {
        exitCode: 5,
        document: {
          schema: SCHEMA,
          command: 'status',
          ok: false,
          exitCode: 5,
          error: listRes.stderr || 'gh pr list failed',
        },
      };
    }
    const selected = selectBranchPr(listRes.stdout ? JSON.parse(listRes.stdout) : []);
    prNumber = selected ? String(selected.number) : null;
  }

  let pr = null;
  if (prNumber) {
    const prRes = tryCommand('gh', [
      'pr', 'view', prNumber,
      '--repo', REPO_SLUG,
      '--json', 'number,url,state,isDraft,title,baseRefName,headRefName,headRefOid,author,mergeable,mergeStateStatus,reviewDecision,statusCheckRollup,mergeCommit',
    ]);
    if (prRes.ok && prRes.stdout) {
      pr = JSON.parse(prRes.stdout);
    } else {
      return {
        exitCode: 5,
        document: {
          schema: SCHEMA,
          command: 'status',
          ok: false,
          exitCode: 5,
          error: prRes.stderr || 'gh pr view failed',
        },
      };
    }
  }

  const viewerRes = tryCommand('gh', ['api', 'user', '--jq', '.login']);
  const viewerLogin = viewerRes.ok ? viewerRes.stdout : '';
  const repoRes = tryCommand('gh', [
    'api', `repos/${REPO_SLUG}`, '--jq', '{allow_auto_merge,delete_branch_on_merge}',
  ]);
  const repoPolicy = repoRes.ok && repoRes.stdout ? JSON.parse(repoRes.stdout) : {};
  const unresolvedThreadCount = pr ? (queryUnresolvedThreads(pr.number) ?? 0) : 0;

  const evaluation = evaluatePrState({
    pr,
    viewerLogin,
    ownerLogin: OWNER_LOGIN,
    repoAllowAutoMerge: Boolean(repoPolicy.allow_auto_merge),
    unresolvedThreadCount,
  });

  return {
    exitCode: 0,
    document: {
      schema: SCHEMA,
      command: 'status',
      ok: true,
      exitCode: 0,
      repo: REPO_SLUG,
      viewerLogin,
      repoPolicy: {
        allowAutoMerge: Boolean(repoPolicy.allow_auto_merge),
        deleteBranchOnMerge: Boolean(repoPolicy.delete_branch_on_merge),
      },
      pr: pr
        ? {
          number: pr.number,
          url: pr.url,
          state: pr.state,
          isDraft: pr.isDraft,
          title: pr.title,
          baseRefName: pr.baseRefName,
          headRefName: pr.headRefName,
          headRefOid: pr.headRefOid,
          author: pr.author?.login ?? '',
          mergeable: pr.mergeable,
          mergeStateStatus: pr.mergeStateStatus,
          reviewDecision: pr.reviewDecision,
          mergeCommit: pr.mergeCommit?.oid ?? null,
          unresolvedThreadCount,
        }
        : null,
      ...evaluation,
    },
  };
}

function usageError(message) {
  console.error('Usage: node scripts/pr-shepherd.mjs preflight [--base main] [--remote origin] [--allow-dirty] [--allow-managed] [--body-file <path>] [--json]');
  console.error('       node scripts/pr-shepherd.mjs status [--pr <number>] [--json]');
  console.error(`pr-shepherd: error: ${message}`);
  process.exit(2);
}

function parseCliArgs(argv) {
  const command = argv[0];
  if (command !== 'preflight' && command !== 'status') {
    usageError('expected subcommand "preflight" or "status"');
  }
  const options = { command, json: false, allowDirty: false, allowManaged: false, base: DEFAULT_BASE, remote: 'origin', bodyFile: null, pr: null };
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') options.json = true;
    else if (arg === '--allow-dirty') options.allowDirty = true;
    else if (arg === '--allow-managed' && command === 'preflight') options.allowManaged = true;
    else if (arg === '--base') { options.base = argv[i + 1] ?? usageError('--base requires a value'); i += 1; }
    else if (arg === '--remote') { options.remote = argv[i + 1] ?? usageError('--remote requires a value'); i += 1; }
    else if (arg === '--body-file') { options.bodyFile = argv[i + 1] ?? usageError('--body-file requires a value'); i += 1; }
    else if (arg === '--pr') { options.pr = argv[i + 1] ?? usageError('--pr requires a value'); i += 1; }
    else usageError(`unknown option: ${arg}`);
  }
  return options;
}

function main() {
  const options = parseCliArgs(process.argv.slice(2));
  const { exitCode, document } = options.command === 'preflight'
    ? runPreflight(options)
    : runStatus(options);
  if (options.json) {
    console.log(JSON.stringify(document));
  } else if (options.command === 'preflight') {
    console.log(`preflight: ${document.ok ? 'ok' : `refused (exit ${exitCode})`} (${document.branch || 'detached'} -> ${document.base}, ahead ${document.ahead ?? 0}, behind ${document.behind ?? 0})`);
    for (const item of document.warnings ?? []) console.error(`warning [${item.reason}]: ${item.detail}`);
    for (const item of document.refusals ?? []) console.error(`refusal [${item.reason}]: ${item.detail}`);
  } else {
    console.log(`status: ${document.nextAction ?? 'error'}`);
    if (document.summaryLine) console.log(document.summaryLine);
    if (document.error) console.error(document.error);
  }
  process.exit(exitCode);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
