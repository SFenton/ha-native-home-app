import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkVerdicts, SCHEMA } from '../scripts/tandem-signoff.mjs';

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
    expect(document.schema).toBe(SCHEMA);
  });

  it('gives missing verdict precedence over changes_requested and rejects lowercase tokens', () => {
    const dir = makeTempDir();
    const one = writeFile(dir, 'one.txt', 'SIGN-OFF: CHANGES-REQUESTED\n');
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

  it('accepts PASS/GREEN and FAIL/RED validation verdicts with backtick wrappers', () => {
    const dir = makeTempDir();
    const path = writeFile(dir, 'validation.txt', '`VALIDATION: GREEN`\n');
    const passResult = checkVerdicts('validation', [path]);
    expect(passResult.exitCode).toBe(0);
    expect(passResult.document.status).toBe('pass');
    expect(passResult.document.unanimous).toBe(true);

    writeFileSync(path, 'VALIDATION: RED\n', 'utf8');
    const failResult = checkVerdicts('validation', [path]);
    expect(failResult.exitCode).toBe(1);
    expect(failResult.document.status).toBe('fail');
    expect(failResult.document.unanimous).toBe(false);
  });

  it('requires exactly one file for validation', () => {
    const dir = makeTempDir();
    const one = writeFile(dir, 'one.txt', 'VALIDATION: PASS\n');
    const two = writeFile(dir, 'two.txt', 'VALIDATION: PASS\n');
    const { document, exitCode } = checkVerdicts('validation', [one, two]);
    expect(exitCode).toBe(2);
    expect(document.status).toBe('missing');
  });
});
