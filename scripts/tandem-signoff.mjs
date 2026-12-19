#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const SCHEMA = 'studio.tandem-signoff/v1';

const WRAPPERS = ['**', '__', '`'];

/** Expand a leading `~` and resolve to an absolute path. */
function expandPath(raw) {
  if (raw === '~') return homedir();
  if (raw.startsWith('~/') || raw.startsWith('~\\')) {
    return resolve(homedir(), raw.slice(2));
  }
  return resolve(raw);
}

/** Strip balanced outer Markdown wrappers (`**`, `__`, `` ` ``). */
export function unwrapLine(line) {
  let value = line.trim();
  for (const wrapper of WRAPPERS) {
    while (
      value.startsWith(wrapper)
      && value.endsWith(wrapper)
      && value.length >= wrapper.length * 2
    ) {
      value = value.slice(wrapper.length, value.length - wrapper.length).trim();
    }
  }
  return value;
}

/** Read a verdict file and return its resolved path and final non-empty line (or null). */
export function lastNonemptyLine(filePath) {
  const displayed = expandPath(filePath);
  let text;
  try {
    text = readFileSync(displayed, 'utf8');
  } catch {
    return { file: displayed, rawLine: null };
  }
  const lines = text.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const trimmed = lines[i].trim();
    if (trimmed.length > 0) {
      return { file: displayed, rawLine: trimmed };
    }
  }
  return { file: displayed, rawLine: null };
}

/** Parse one sign-off or validation verdict file. */
export function parseVerdict(kind, filePath) {
  const { file, rawLine } = lastNonemptyLine(filePath);
  const value = rawLine !== null ? unwrapLine(rawLine) : '';
  let verdict;
  if (kind === 'signoff') {
    if (value === 'SIGN-OFF: APPROVED') {
      verdict = 'APPROVED';
    } else if (value === 'SIGN-OFF: CHANGES_REQUESTED' || value === 'SIGN-OFF: CHANGES-REQUESTED') {
      verdict = 'CHANGES_REQUESTED';
    } else {
      verdict = 'MISSING';
    }
  } else if (kind === 'validation') {
    if (value === 'VALIDATION: PASS' || value === 'VALIDATION: GREEN') {
      verdict = 'PASS';
    } else if (value === 'VALIDATION: FAIL' || value === 'VALIDATION: RED') {
      verdict = 'FAIL';
    } else {
      verdict = 'MISSING';
    }
  } else {
    throw new Error(`Unknown verdict kind: ${kind}`);
  }
  return {
    file,
    rawLine: rawLine ?? '',
    verdict,
  };
}

/** Evaluate verdicts and deterministically aggregate them into a gate document and exit code. */
export function checkVerdicts(kind, files) {
  const verdicts = files.map((filePath) => parseVerdict(kind, filePath));
  let status;
  let exitCode;
  if (kind === 'signoff') {
    const values = verdicts.map((item) => item.verdict);
    const missing = files.length < 2 || values.includes('MISSING');
    if (missing) {
      status = 'missing';
      exitCode = 2;
    } else if (values.includes('CHANGES_REQUESTED')) {
      status = 'changes_requested';
      exitCode = 1;
    } else {
      status = 'approved';
      exitCode = 0;
    }
  } else if (kind === 'validation') {
    const value = verdicts.length === 1 ? verdicts[0].verdict : 'MISSING';
    if (files.length !== 1 || value === 'MISSING') {
      status = 'missing';
      exitCode = 2;
    } else if (value === 'FAIL') {
      status = 'fail';
      exitCode = 1;
    } else {
      status = 'pass';
      exitCode = 0;
    }
  } else {
    throw new Error(`Unknown verdict kind: ${kind}`);
  }
  return {
    document: {
      schema: SCHEMA,
      kind,
      unanimous: exitCode === 0,
      status,
      verdicts,
      exitCode,
    },
    exitCode,
  };
}

function usageError(message) {
  console.error(`Usage: node scripts/tandem-signoff.mjs check --kind signoff|validation <file...> [--json]`);
  console.error(`tandem-signoff: error: ${message}`);
  process.exit(2);
}

function parseArgs(argv) {
  if (argv[0] !== 'check') {
    usageError('expected subcommand "check"');
  }
  let kind = null;
  let asJson = false;
  const files = [];
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--kind') {
      kind = argv[i + 1] ?? null;
      i += 1;
    } else if (arg.startsWith('--kind=')) {
      kind = arg.slice('--kind='.length);
    } else if (arg === '--json') {
      asJson = true;
    } else if (arg.startsWith('-')) {
      usageError(`unknown option: ${arg}`);
    } else {
      files.push(arg);
    }
  }
  if (kind !== 'signoff' && kind !== 'validation') {
    usageError('--kind must be "signoff" or "validation"');
  }
  if (files.length === 0) {
    usageError('at least one verdict file is required');
  }
  return { kind, asJson, files };
}

function main() {
  const { kind, asJson, files } = parseArgs(process.argv.slice(2));
  const { document, exitCode } = checkVerdicts(kind, files);
  if (asJson) {
    console.log(JSON.stringify(document));
  } else {
    console.error(`${kind}: ${document.status}`);
  }
  process.exit(exitCode);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
