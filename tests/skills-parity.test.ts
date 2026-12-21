import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const agents = resolve('.agents/skills');
const claude = resolve('.claude/skills');

describe('public skills parity', () => {
  it('mirrors every agent skill as a Claude symlink to the same directory', () => {
    const skills = readdirSync(agents, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
    expect(skills).toEqual(['pr', 'tandem-delegate', 'validate-and-fix']);
    expect(readdirSync(claude).sort()).toEqual(skills);
    for (const skill of skills) {
      const path = join(claude, skill);
      expect(lstatSync(path).isSymbolicLink()).toBe(true);
      expect(readlinkSync(path)).toBe(`../../.agents/skills/${skill}`);
      expect(realpathSync(path)).toBe(realpathSync(join(agents, skill)));
      expect(existsSync(join(path, 'SKILL.md'))).toBe(true);
    }
  });

  it('adds negative triggers to both tandem skill descriptions and a child-first override', () => {
    for (const skill of ['tandem-delegate', 'validate-and-fix']) {
      const text = readFileSync(join(agents, skill, 'SKILL.md'), 'utf8');
      const description = /^description:\s*(.+)$/m.exec(text)?.[1] ?? '';
      expect(description).toContain('Top-level, operator-initiated sessions only; never invoke as a delegated child, inside a managed tandem worktree, or when the prompt begins with `TANDEM-ROLE:` or a delegated-child header.');
    }
    const agentsText = readFileSync('AGENTS.md', 'utf8');
    expect(agentsText.indexOf('## Delegated / Child-Mode Override')).toBeLessThan(agentsText.indexOf('## Architectural principles'));
    expect(agentsText).toContain('TANDEM-ROLE:');
    expect(agentsText).toContain('tandem-managed.json');
    expect(agentsText).toContain('$TANDEM_EVIDENCE_DIR');
    expect(readFileSync(join(agents, 'pr', 'SKILL.md'), 'utf8')).toContain('exit');
  });
});
