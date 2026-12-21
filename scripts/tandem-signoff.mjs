#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const SCHEMA = 'tandem-signoff/v1';
export const LEDGER_SCHEMA = 'tandem-ledger/v1';
export const ROLE_SCHEMA = 'tandem-role/v1';

const WRAPPERS = ['**', '__', '`'];
const KINDS = new Set(['diagnosis', 'signoff', 'validation']);
const PASSING = new Set(['PROVEN', 'APPROVED', 'PASS']);
const TERMINAL = {
  diagnosis: { 'ROOT-CAUSE: PROVEN': 'PROVEN', 'ROOT-CAUSE: REROUTE': 'REROUTE', 'ROOT-CAUSE: UNPROVEN': 'UNPROVEN' },
  signoff: { 'SIGN-OFF: APPROVED': 'APPROVED', 'SIGN-OFF: CHANGES_REQUESTED': 'CHANGES_REQUESTED' },
  validation: { 'VALIDATION: PASS': 'PASS', 'VALIDATION: FAIL': 'FAIL' },
};

function expandPath(raw) {
  if (raw === '~') return homedir();
  if (raw.startsWith('~/') || raw.startsWith('~\\')) return resolve(homedir(), raw.slice(2));
  return resolve(raw);
}

export function unwrapLine(line) {
  let value = line.trim();
  for (const wrapper of WRAPPERS) {
    while (value.startsWith(wrapper) && value.endsWith(wrapper) && value.length >= wrapper.length * 2) {
      value = value.slice(wrapper.length, value.length - wrapper.length).trim();
    }
  }
  return value;
}

function readVerdict(file) {
  try { return readFileSync(expandPath(file), 'utf8'); } catch { return ''; }
}

export function lastNonemptyLine(filePath) {
  const file = expandPath(filePath);
  const lines = readVerdict(file).split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (lines[i].trim()) return { file, rawLine: lines[i].trim() };
  }
  return { file, rawLine: null };
}

export function parseVerdict(kind, filePath) {
  if (!KINDS.has(kind)) throw new Error(`Unknown verdict kind: ${kind}`);
  const { file, rawLine } = lastNonemptyLine(filePath);
  const value = rawLine === null ? '' : unwrapLine(rawLine);
  return { file, rawLine: rawLine ?? '', verdict: TERMINAL[kind][value] ?? 'MISSING' };
}

export function findingsFrom(file) {
  return readVerdict(file).split(/\r?\n/).flatMap((line, index) => {
    const match = unwrapLine(line).match(/^(BLOCKER|NIT|OUT-OF-SCOPE):\s*(.+)$/);
    return match ? [{ severity: match[1], text: match[2].trim(), file: expandPath(file), line: index + 1 }] : [];
  });
}

function shasFrom(file) {
  const shas = {};
  for (const line of readVerdict(file).split(/\r?\n/)) {
    const match = unwrapLine(line).match(/^TANDEM-(SHA|SHAS):\s*(.+)$/);
    if (!match) continue;
    if (match[1] === 'SHA' && !match[2].includes('=')) {
      (shas.studio ??= []).push(match[2].trim());
    } else {
      for (const item of match[2].matchAll(/(?:^|\s)([A-Za-z0-9_-]+)=([A-Za-z0-9_-]+)(?=\s|$)/g)) {
        (shas[item[1]] ??= []).push(item[2]);
      }
    }
  }
  return shas;
}

function git(repoDir, args) {
  return execFileSync('git', ['-C', repoDir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/** Read the private git-dir marker without requiring tandem environment variables. */
export function managedWorktree(repoDir = process.cwd()) {
  const target = expandPath(repoDir);
  let gitDir;
  try { gitDir = git(target, ['rev-parse', '--git-dir']); } catch { return { managed: false, marker: null, repoDir: target }; }
  const markerPath = resolve(target, gitDir, 'tandem-managed.json');
  if (!existsSync(markerPath)) return { managed: false, marker: null, repoDir: target };
  const marker = JSON.parse(readFileSync(markerPath, 'utf8'));
  if (!marker || typeof marker !== 'object' || Array.isArray(marker)) throw new Error(`invalid managed-worktree marker: ${markerPath}`);
  return { managed: true, marker, repoDir: target };
}

export function resolveRole(repoDir = process.cwd()) {
  const state = managedWorktree(repoDir);
  const role = !existsSync(join(state.repoDir, 'package.json')) ? 'foreign-repo'
    : state.managed || process.env.TANDEM_RUN !== undefined ? 'child' : 'orchestrator';
  return { schema: ROLE_SCHEMA, role, ...state };
}

function verifyShas(files, repoDir) {
  const failures = [];
  const target = expandPath(repoDir);
  let head, status;
  try {
    head = git(target, ['rev-parse', 'HEAD']);
    status = git(target, ['status', '--porcelain']);
  } catch {
    return ['studio: cannot inspect checkout'];
  }
  for (const file of files) {
    const shas = shasFrom(file).studio;
    if (!shas?.length) { failures.push(`${file}: missing studio SHA`); continue; }
    for (const sha of shas) {
      if (!/^[0-9a-fA-F]{4,40}$/.test(sha) || (head !== sha.toLowerCase() && !head.startsWith(sha.toLowerCase()))) {
        failures.push(`${file}: studio SHA mismatch (expected ${sha}, HEAD ${head})`);
      }
    }
    const valid = shas.filter((sha) => /^[0-9a-fA-F]{4,40}$/.test(sha)).map((sha) => sha.toLowerCase());
    if (valid.some((sha) => valid.some((other) => !sha.startsWith(other) && !other.startsWith(sha)))) {
      failures.push(`${file}: conflicting studio SHA declarations`);
    }
  }
  if (status) failures.push('studio: dirty working tree');
  return failures;
}

function appendLedger(path, entry) {
  const displayed = expandPath(path);
  let ledger = { schema: LEDGER_SCHEMA, rounds: [], findings: [] };
  if (existsSync(displayed)) {
    try { ledger = JSON.parse(readFileSync(displayed, 'utf8')); } catch (error) { throw new Error(`invalid ledger ${displayed}: ${error.message}`); }
    if (ledger.schema !== LEDGER_SCHEMA || !Array.isArray(ledger.rounds) || !Array.isArray(ledger.findings)) {
      throw new Error(`invalid ledger ${displayed}: expected ${LEDGER_SCHEMA} rounds and findings arrays`);
    }
  }
  ledger.rounds.push(entry);
  ledger.findings.push(...entry.findings);
  mkdirSync(dirname(displayed), { recursive: true });
  writeFileSync(displayed, `${JSON.stringify(ledger, null, 2)}\n`);
  return displayed;
}

function minFor(kind) { return kind === 'signoff' ? 2 : 1; }

export function checkVerdicts(kind, files, options = {}) {
  if (!KINDS.has(kind)) throw new Error(`Unknown verdict kind: ${kind}`);
  const min = options.min ?? minFor(kind);
  if (!Number.isInteger(min) || min < 1) throw new Error('--min must be a positive integer');
  const verdicts = files.map((file) => parseVerdict(kind, file));
  const values = verdicts.map((item) => item.verdict);
  const findings = files.flatMap(findingsFrom);
  const contradictory = verdicts.filter((item) => PASSING.has(item.verdict)
    && findings.some((finding) => finding.file === item.file && finding.severity === 'BLOCKER'));
  let status, exitCode;
  if (contradictory.length) {
    status = 'malformed'; exitCode = 2;
  } else if (files.length < min || values.includes('MISSING')) {
    status = 'missing'; exitCode = 2;
  } else if (kind === 'diagnosis') {
    if (values.includes('REROUTE')) { status = 'reroute'; exitCode = 3; }
    else if (values.includes('UNPROVEN')) { status = 'unproven'; exitCode = 1; }
    else { status = 'proven'; exitCode = 0; }
  } else if (kind === 'signoff') {
    if (values.includes('CHANGES_REQUESTED')) { status = 'changes_requested'; exitCode = 1; }
    else { status = 'approved'; exitCode = 0; }
  } else if (values.includes('FAIL')) {
    status = 'fail'; exitCode = 1;
  } else {
    status = 'pass'; exitCode = 0;
  }
  const document = { schema: SCHEMA, kind, unanimous: exitCode === 0, status, verdicts, exitCode, minFiles: min, findings };
  if (contradictory.length) {
    document.reason = `${contradictory.map((item) => item.file).join(', ')}: passing verdict conflicts with BLOCKER: finding`;
  } else if (kind === 'validation' && status === 'fail' && !findings.some((item) => item.severity === 'BLOCKER')) {
    document.status = 'missing';
    document.reason = 'VALIDATION: FAIL requires at least one BLOCKER: line';
    document.unanimous = false;
    document.exitCode = 2;
    exitCode = 2;
  }
  return { document, exitCode };
}

export function enhancedCheck(options) {
  const kind = options.kind;
  const files = options.files ?? [];
  const max = options.max ?? 3;
  const min = options.min ?? minFor(kind);
  if (!KINDS.has(kind)) throw new Error('--kind must be "diagnosis", "signoff", or "validation"');
  if (!Number.isInteger(min) || min < 1) throw new Error('--min must be a positive integer');
  if (!Number.isInteger(max) || max < 1) throw new Error('--max must be a positive integer');
  if (options.phase !== undefined && (!Number.isInteger(options.phase) || options.phase < 1)) throw new Error('--phase must be a positive integer');
  if (options.round !== undefined && (!Number.isInteger(options.round) || options.round < 1)) throw new Error('--round must be a positive integer');
  const repoDir = options.repoDir ?? process.cwd();
  const managed = managedWorktree(repoDir);
  if (managed.managed && !options.allowManaged) {
    return {
      document: { schema: SCHEMA, kind, unanimous: false, status: 'child_refused', reason: 'managed worktree requires --allow-managed', verdicts: [], findings: [], exitCode: 5, minFiles: min },
      exitCode: 5,
    };
  }
  const result = checkVerdicts(kind, files, { min });
  const findings = result.document.findings;
  const checkShas = options.checkShas ?? options.checkSha ?? false;
  if (checkShas && result.document.status !== 'malformed') {
    const failures = verifyShas(files, repoDir);
    if (failures.length) {
      result.document.status = 'stale';
      result.document.reasons = failures;
      result.exitCode = 4;
    }
  }
  if (result.document.status !== 'malformed' && options.round !== undefined && (options.round > max || (options.round >= max && result.exitCode !== 0))) {
    result.document.status = 'cap_reached';
    result.document.reason = `round ${options.round} reached cap ${max}; escalate to operator`;
    result.exitCode = 3;
  }
  result.document.exitCode = result.exitCode;
  result.document.unanimous = result.exitCode === 0;
  result.document.findings = findings;
  if (options.phase !== undefined) result.document.phase = options.phase;
  if (options.round !== undefined) result.document.round = options.round;
  if (options.max !== undefined) result.document.max = max;
  if (options.ledger) {
    result.document.ledger = appendLedger(options.ledger, {
      at: new Date().toISOString(), phase: options.phase ?? null, round: options.round ?? null,
      max, minFiles: min, kind, status: result.document.status, exitCode: result.exitCode,
      verdicts: result.document.verdicts, findings,
    });
  }
  return result;
}

function usageError(message) {
  console.error('Usage: node scripts/tandem-signoff.mjs check --kind diagnosis|signoff|validation [--min N] [--phase N] [--round N] [--max N] [--ledger path] [--check-sha|--check-shas] [--repo-dir path] [--allow-managed] [--json] <file...>');
  console.error('       node scripts/tandem-signoff.mjs role [--repo-dir path] [--shell] [--json]');
  console.error(`tandem-signoff: error: ${message}`);
  process.exit(2);
}

function parseArgs(argv) {
  const command = argv[0];
  if (command !== 'check' && command !== 'role') usageError('expected subcommand "check" or "role"');
  const options = { command };
  const files = [];
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') options.asJson = true;
    else if (arg === '--shell' && command === 'role') options.shell = true;
    else if (arg === '--allow-managed' && command === 'check') options.allowManaged = true;
    else if ((arg === '--check-sha' || arg === '--check-shas') && command === 'check') options.checkShas = true;
    else if (arg === '--repo-dir' || (command === 'check' && ['--kind', '--min', '--phase', '--round', '--max', '--ledger'].includes(arg))) {
      const value = argv[++i];
      if (!value || value.startsWith('--')) usageError(`${arg} requires a value`);
      if (arg === '--repo-dir') options.repoDir = value;
      else if (arg === '--kind') options.kind = value;
      else if (arg === '--ledger') options.ledger = value;
      else {
        if (!/^\d+$/.test(value)) usageError(`${arg} must be a positive integer`);
        options[arg.slice(2)] = Number(value);
      }
    } else if (arg.startsWith('--kind=') && command === 'check') options.kind = arg.slice('--kind='.length);
    else if (arg.startsWith('-')) usageError(`unknown option: ${arg}`);
    else if (command === 'check') files.push(arg);
    else usageError(`unknown argument for role: ${arg}`);
  }
  if (command === 'check') {
    if (!KINDS.has(options.kind)) usageError('--kind must be "diagnosis", "signoff", or "validation"');
    if (!files.length) usageError('at least one verdict file is required');
    options.files = files;
  }
  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.command === 'role') {
    const doc = resolveRole(options.repoDir);
    if (options.asJson) console.log(JSON.stringify(doc));
    else if (options.shell) {
      const envPath = doc.marker?.envShellPath;
      if (doc.managed && typeof envPath === 'string' && existsSync(envPath)) console.log(`source "${envPath.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('$', '\\$').replaceAll('`', '\\`')}"`);
    } else console.log(doc.role);
    return;
  }
  const { document, exitCode } = enhancedCheck(options);
  if (options.asJson) console.log(JSON.stringify(document));
  else console.error(`${options.kind}: ${document.status}`);
  process.exitCode = exitCode;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(); } catch (error) { console.error(`tandem-signoff: ${error.message}`); process.exitCode = 2; }
}
