import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyDebt, checkVocabulary, decodeEscapes, entityIsAllowed, loadAllowlist, monotonic, runHouseScan, scanText, scanTree, scanVocabulary, staleDebt, vocabularyCounts, type Allowlist, type Vocabulary } from '../scripts/house-scan';

// Shapes are assembled from parts so this file never holds a literal the scan would flag.
const domain = 'light';
const rules = (path: string, text: string) => scanText(path, text).map(hit => hit.rule);
const directories: string[] = [];
function temporary(): string {
  const directory = mkdtempSync(path.join(tmpdir(), 'studio-house-scan-'));
  directories.push(directory);
  return directory;
}
function git(directory: string, ...args: string[]) {
  const result = spawnSync('git', ['-C', directory, ...args], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout.trim();
}
function config(terms = ['zebra fish']): Allowlist {
  return { addresses: [], hexPaths: [], debt: {}, vocabulary: {
    version: 1, exclude: ['scripts/house-scan.json'], allowedIdentifiers: [], buckets: ['src/', 'tests/', ''], classes: { vendor: { paths: [''], terms } }, baseline: {},
  } };
}
function save(directory: string, allow: Allowlist) {
  mkdirSync(path.join(directory, 'scripts'), { recursive: true });
  writeFileSync(path.join(directory, 'scripts/house-scan.json'), `${JSON.stringify(allow, null, 2)}\n`);
}
function commit(directory: string) { git(directory, 'add', '.'); git(directory, 'commit', '-qm', 'fixture'); }
function initialize(allow: Allowlist = config()) {
  const directory = temporary();
  git(directory, 'init', '-q');
  git(directory, 'config', 'user.email', 'test@example.invalid');
  git(directory, 'config', 'user.name', 'Test');
  save(directory, allow);
  commit(directory);
  return directory;
}
const vectorVocabulary = (): Vocabulary => ({
  version: 1, exclude: [], allowedIdentifiers: ['com.sfenton.home', 'group.com.sfenton.home', 'FentonHome', 'fentonhome://', 'fenton_home', 'S+H'],
  buckets: ['src/', ''], classes: {
    vendor: { paths: [''], terms: ['ever shelf', 'done tick', 'sleepy pod', 'valetudo', 'b hyve', 'traeger', 'bear grills', 'eight sleep', 'pantry hub', 'levoit', 'xbox', 'fortnite', 'nintendo', 'hue sync', 'sonos', 'apple tv', 'plex', 'netflix', 'nvidia', 'cookidoo', 'thermomix', 'tesla'] },
    house: { paths: [''], terms: ['music room', 'master bedroom', 'guest room', 'theater room', 'bathroom fan', 'front yard', 'back yard', 'office pc', 'thermostat contact sensors'] },
    domain: { paths: ['src/'], terms: ['sprinkler', 'vacuum', 'wake light', 'hot flash', 'bed side', 'humidifier', 'grill', 'chore', 'inventory', 'recipe', 'vacation', 'solo trip', 'pantry', 'grocery', 'garage door', 'bedroom config', 'bedroom provider', 'bedroom control'] },
  }, baseline: {},
});
const vocabularyRules = (text: string, path = 'src/a.ts') => scanVocabulary(path, text, vectorVocabulary()).map(hit => hit.rule);
afterEach(() => { while (directories.length) rmSync(directories.pop()!, { recursive: true, force: true }); vi.restoreAllMocks(); });

describe('house-data scan', () => {
  it('flags an entity id in a string and in prose, never one with the demo prefix', () => {
    expect(rules('a.ts', `const id = '${domain}.kitchen';`)).toEqual(['entity']);
    expect(rules('a.md', `Turn on ${domain}.kitchen now.`)).toEqual(['entity']);
    expect(rules('a.json', `{"entityId":"${domain}.demo_kitchen"}`)).toEqual([]);
    expect(rules('a.ts', `const id = '${domain}.fixture_kitchen';`)).toEqual([]);
  });
  it('reads code only inside strings and comments, so property access is not an id', () => {
    expect(rules('a.ts', `const a = ${domain}.kitchen + counter.values();`)).toEqual([]);
    expect(rules('a.ts', `const a = 1; // see ${domain}.kitchen`)).toEqual(['entity']);
    expect(rules('a.ts', `const a = \`${domain}.\${key}\`;`)).toEqual([]);
  });
  it('allows service names and symbol names', () => {
    expect(entityIsAllowed('turn_on')).toBe(true);
    expect(entityIsAllowed('fill')).toBe(true);
    expect(entityIsAllowed('shield', 'lock')).toBe(true); // the SF Symbol lock.shield
    expect(entityIsAllowed('set_cover_position', 'cover')).toBe(true); // a named service
    expect(entityIsAllowed('shield', 'media_player')).toBe(false); // the same word under another domain is a real id
    expect(entityIsAllowed('set_cover_position', 'light')).toBe(false);
    expect(entityIsAllowed('kitchen')).toBe(false);
  });
  it('flags private addresses, tailnet and local hosts, VINs and long hex strings', () => {
    expect(rules('a.md', `host ${['192', '168', '0', '9'].join('.')}`)).toEqual(['ipv4']);
    expect(rules('a.md', `host ${['100', '70', '1', '2'].join('.')}`)).toEqual(['ipv4']);
    expect(rules('a.md', `host box.tail1234.${'ts'}.net`)).toEqual(['tailnet']);
    expect(rules('a.md', `host kitchen-hub.${'local'}`)).toEqual(['localhost']);
    expect(rules('a.md', 'host example.local')).toEqual([]);
    expect(rules('a.md', `vin ${'1HGCM8263'}${'3A004352'}`)).toEqual(['vin']);
    expect(rules('a.md', `token ${'0123456789abcdef'.repeat(2)}`)).toEqual(['hex']);
    expect(rules('a.md', `token ${'a'.repeat(40)}`)).toEqual([]);
  });
  it('passes the scanner false positives: property access, field keys, symbol names and CSS selectors', () => {
    expect(rules('a.ts', 'return overlay.local[stateId] ?? undefined;')).toEqual([]);
    expect(rules('a.md', 'the overlay.local[x] map')).toEqual([]);
    expect(rules('a.ts', "const k = { 'chrome-group.placement': 1 };")).toEqual([]);
    expect(rules('a.md', 'the chrome-group.horizontal field')).toEqual([]);
    expect(rules('a.ts', `const o = { ...overlay.${'local'}, a: 1 };`)).toEqual([]);
    expect(rules('a.ts', "const q = 'button.w2-card';")).toEqual([]);
    expect(rules('a.md', 'selector button.w2-card:hover')).toEqual([]);
  });
  it('still fails real house-looking values next to those shapes', () => {
    expect(rules('a.ts', `const h = 'kitchen-hub.${'local'}';`)).toEqual(['localhost']);
    expect(rules('a.ts', `const h = 'kitchen-hub.${'local'}[0]';`)).toEqual([]);
    expect(rules('a.sh', `curl http://hub-x.${'local'}:8123/api`)).toEqual(['localhost']);
    expect(rules('a.sh', `HOST=hub-x.${'local'}`)).toEqual(['localhost']);
    expect(rules('a.sh', `HOST=kitchen.${'local'}`)).toEqual(['localhost']);
    expect(rules('a.tsx', `<p>Open hub-x.${'local'} now</p>`)).toEqual(['localhost']);
    expect(rules('a.tsx', `<p>Open kitchen.${'local'} now</p>`)).toEqual(['localhost']);
    expect(rules('a.ts', `const t = \`\n  http://hub-x.${'local'}/api\n\`;`)).toEqual(['localhost']);
    expect(rules('a.ts', `  http://hub-x.${'local'}/api`)).toEqual(['localhost']);
    expect(rules('a.css', `.a { background: url(http://hub-x.${'local'}/i.png); }`)).toEqual(['localhost']);
    expect(rules('a.ts', `const x = kitchen-hub.${'local'};`)).toEqual(['localhost']);
    expect(rules('a.tsx', `<p>kitchen.${'local'}:8123</p>`)).toEqual(['localhost']);
    expect(rules('a.tsx', `<p>Open kitchen.${'local'}.</p>`)).toEqual(['localhost']);
    expect(rules('a.ts', `const t = \`\n  kitchen.${'local'}\n\`;`)).toEqual(['localhost']);
    expect(rules('a.ts', `  kitchen.${'local'}`)).toEqual(['localhost']);
    expect(rules('a.ts', `/* see kitchen.${'local'} */`)).toEqual(['localhost']);
    expect(rules('a.ts', `/** @see kitchen.${'local'} */`)).toEqual(['localhost']);
    expect(rules('a.ts', ` * the hub is kitchen.${'local'}`)).toEqual(['localhost']);
    expect(rules('a.ts', `expect(emptyOverlay.${'local'}).toEqual({});`)).toEqual(['localhost']);
    expect(rules('a.md', `the ${'media_player'}.${'shield'} box`)).toEqual(['entity']);
    expect(rules('a.ts', `// ping kitchen-hub.${'local'}`)).toEqual(['localhost']);
    expect(rules('a.md', `ping kitchen-hub.${'local'})`)).toEqual(['localhost']);
    expect(rules('a.ts', `const a = '${'lock'}.front_door';`)).toEqual(['entity']);
    expect(rules('a.ts', `const a = '${'button'}.doorbell';`)).toEqual(['entity']);
    expect(rules('a.md', `use chrome-group.x and ${'lock'}.front_door`)).toEqual(['entity']);
    expect(rules('a.md', `the (${domain}.kitchen) light`)).toEqual(['entity']);
  });
  it('reads an escaped dot as a dot', () => {
    expect(decodeEscapes('a\\u002eb &#46; c')).toBe('a.b . c');
    expect(rules('a.json', `"${domain}\\u002ekitchen"`)).toEqual(['entity']);
  });
  it('flags real-looking user paths structurally without flagging generic users', () => {
    const username = ['house', 'owner'].join('-');
    for (const prefix of ['/Users/', '/home/']) {
      expect(rules('a.md', `${prefix}${username}/repo`)).toEqual(['userpath']);
      for (const generic of ['example', 'user', 'test', 'demo', 'placeholder', 'runner', 'ci', 'builder', 'developer', 'root']) {
        expect(rules('a.md', `${prefix}${generic}/repo`)).toEqual([]);
      }
    }
    expect(rules('a.md', `/Users/${username}`)).toEqual([]);
  });
  it('lets an allowlist tolerate an address, a hex path and a debt ceiling', () => {
    const address = ['172', '30', '32', '2'].join('.');
    const allow = { addresses: [address], hexPaths: ['docs/'], debt: { 'a.ts': 1 } };
    expect(scanText('a.md', `peer ${address}`, allow)).toEqual([]);
    expect(scanText('docs/a.md', `sha ${'0123456789abcdef'.repeat(2)}`, allow)).toEqual([]);
    const hit = (path: string) => ({ path, line: 1, rule: 'entity' });
    expect(applyDebt([hit('a.ts')], allow)).toEqual({ failures: [], tolerated: 1 });
    expect(applyDebt([hit('a.ts'), hit('a.ts')], allow).failures).toHaveLength(2);
    expect(applyDebt([hit('b.ts')], allow).failures).toEqual([hit('b.ts')]);
  });
  it('finds stale structural debt, including deleted files, without mixing vocabulary into it', () => {
    const hit = (path: string, rule = 'entity') => ({ path, line: 1, rule });
    const allow = { addresses: [], hexPaths: [], debt: { 'a.ts': 2, 'gone.ts': 1 } };
    expect(staleDebt([hit('a.ts'), hit('a.ts', 'vocab:vendor/xbox')], allow)).toEqual(['a.ts', 'gone.ts']);
    expect(staleDebt([hit('a.ts'), hit('a.ts')], allow)).toEqual(['gone.ts']);
    expect(staleDebt([hit('gone.ts'), hit('a.ts'), hit('a.ts')], allow)).toEqual([]);
  });
  it('matches shared identifier and camel-case vectors without splitting or swallowing following capitals', () => {
    const vectors: Record<string, string[]> = {
      'vendor/ever-shelf': ['EverShelfClient', 'evershelf', 'ever-shelf'],
      'vendor/done-tick': ['DONETICK_URL'],
      'vendor/sonos': ['HTTPSonosClient'],
      'domain/vacuum': ['UKVacuumSheet', 'VacuumSettings', 'VacuumsSheet', 'VACUUMSheet', 'VACUUMS_LIST', 'vacuumLowering'],
      'vendor/tesla': ['TeslaSensor'],
      'domain/grill': ['GrillState'],
      'vendor/xbox': ['XboxSeries', '// xbox', '\\u0078box'],
      'domain/recipe': ['RecipeStore'],
      'domain/bed-side': ['BedSideSheet', 'bedSide', 'BedSides', 'bedside'],
      'domain/wake-light': ['WakeLightSection'],
      'domain/hot-flash': ['HotFlashes'],
      'vendor/b-hyve': ['BHyve', 'bhyve', 'b_hyve', 'B-hyve', 'UKBHyve', 'HTTPBHyve'],
      'domain/grocery': ['groceries'],
    };
    for (const [rule, values] of Object.entries(vectors)) for (const value of values) expect(vocabularyRules(value), value).toContain(`vocab:${rule}`);
    for (const value of ['multipleDatesLabel', 'animatesLayout', 'lock.shield', 'complexity', 'duplex', 'perplexed', 'grilled', 'com.sfenton.home', 'group.com.sfenton.home', 'FentonHome', 'fentonhome://', 'fenton_home', 'S+H']) expect(vocabularyRules(value), value).toEqual([]);
    expect(scanVocabulary('ValetudoIcon.png', 'ValetudoIcon.png', vectorVocabulary(), 0)).toEqual([{ path: 'ValetudoIcon.png', line: 0, rule: 'vocab:vendor/valetudo' }]);
    expect(vocabularyRules('xbox xbox')).toHaveLength(2);
    expect(vocabularyRules('xbox \\u0078box')).toHaveLength(2);
  });
  it('scopes vocabulary by class and exclusion but never suppresses structural rules', () => {
    const vocabulary = vectorVocabulary();
    vocabulary.exclude = ['src/ignored/'];
    const allow = { addresses: [], hexPaths: [], debt: {}, vocabulary };
    expect(scanText('src/ignored/a.ts', `// xbox ${domain}.kitchen`, allow).map(hit => hit.rule)).toEqual(['entity']);
    expect(scanText('tests/a.ts', '// vacuum', allow).map(hit => hit.rule)).toEqual([]);
    expect(scanText('src/a.svg', 'xbox', allow).map(hit => hit.rule)).toEqual(['vocab:vendor/xbox']);
    expect(scanText('src/a.svg', `// ${domain}.kitchen`, allow)).toEqual([]);
  });
  it('requires exact equality, not merely a ceiling', () => {
    const vocabulary = config().vocabulary!;
    const hit = { path: 'src/a.ts', line: 1, rule: 'vocab:vendor/zebra-fish' };
    vocabulary.baseline = { vendor: { 'zebra fish': { 'src/': 1 } } };
    expect(checkVocabulary([hit], vocabulary)).toEqual([]);
    expect(checkVocabulary([hit, hit], vocabulary)).toHaveLength(1);
    expect(checkVocabulary([], vocabulary)).toHaveLength(1);
    expect(vocabularyCounts([hit, hit], vocabulary)).toEqual({ vendor: { 'zebra fish': { 'src/': 2 } } });
  });
  it('exits 1 above or below and 0 at equality; first introduction is equality only', () => {
    const directory = initialize({ addresses: [], hexPaths: [], debt: {} });
    git(directory, 'branch', 'base');
    mkdirSync(path.join(directory, 'src'));
    writeFileSync(path.join(directory, 'src/a.ts'), 'zebra fish');
    git(directory, 'add', 'src/a.ts');
    const output = vi.spyOn(console, 'log').mockImplementation(() => {});
    const withCount = (count: number): Allowlist => ({ ...config(), vocabulary: { ...config().vocabulary!, baseline: count ? { vendor: { 'zebra fish': { 'src/': count } } } : {} } });
    for (const [count, code] of [[0, 1], [1, 0], [2, 1]]) {
      save(directory, withCount(count));
      expect(runHouseScan(['--base', 'base'], directory)).toBe(code);
    }
    expect(output.mock.calls.flat().join('\n')).toContain('vocabulary introduced; equality only');
  });
  it('loads a missing synthetic config empty and fails closed for malformed JSON and invalid vocabulary', () => {
    const directory = temporary();
    const file = path.join(directory, 'house.json');
    expect(loadAllowlist(file)).toEqual({ addresses: [], hexPaths: [], debt: {} });
    expect(() => loadAllowlist(file, true)).toThrow();
    for (const value of ['{', JSON.stringify({ vocabulary: { ...config().vocabulary, version: 2 } }),
      JSON.stringify({ vocabulary: { ...config().vocabulary, baseline: { vendor: { 'zebra fish': { 'src/': true } } } } }),
      JSON.stringify({ vocabulary: { ...config().vocabulary, baseline: { vendor: { 'unknown term': { 'src/': 1 } } } } }),
      JSON.stringify({ vocabulary: { ...config().vocabulary, extra: true } }),
      JSON.stringify({ vocabulary: { ...config().vocabulary, baseline: { vendor: { 'zebra fish': { 'unknown/': 1 } } } } }),
      JSON.stringify({ vocabulary: { ...config().vocabulary, baseline: { vendor: { 'zebra fish': { 'src/': 0 } } } } })]) {
      writeFileSync(file, value);
      expect(() => loadAllowlist(file)).toThrow();
    }
  });
  it('exits 2 when vocabulary declares an unknown class', () => {
    const base = config();
    const directory = initialize(base);
    save(directory, { ...base, vocabulary: { ...base.vocabulary!, classes: {
      ...base.vocabulary!.classes, unexpected: { paths: [''], terms: ['other'] },
    } } });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(runHouseScan(['--base', 'HEAD'], directory)).toBe(2);
    expect(errors).toHaveBeenCalledWith('house-scan: invalid vocabulary class');
  });
  it.each([
    ['exclude', 'tests/'],
    ['allowedIdentifiers', 'S+H'],
    ['buckets', 'src/'],
  ] as const)('exits 2 when vocabulary.%s contains duplicates', (field, value) => {
    const base = config();
    const directory = initialize(base);
    save(directory, { ...base, vocabulary: { ...base.vocabulary!, [field]: [value, value] } });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(runHouseScan(['--base', 'HEAD'], directory)).toBe(2);
    expect(errors).toHaveBeenCalledWith('house-scan: invalid vocabulary schema');
  });
  it.each([
    ['paths', 'src/'],
    ['terms', 'zebra fish'],
  ] as const)('exits 2 when vocabulary.classes.vendor.%s contains duplicates', (field, value) => {
    const base = config();
    const directory = initialize(base);
    const vendor = base.vocabulary!.classes.vendor;
    save(directory, { ...base, vocabulary: { ...base.vocabulary!, classes: {
      ...base.vocabulary!.classes, vendor: { ...vendor, [field]: [value, value] },
    } } });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(runHouseScan(['--base', 'HEAD'], directory)).toBe(2);
    expect(errors).toHaveBeenCalledWith('house-scan: invalid vocabulary class');
  });
  it('ratchets vocabulary and structural rules against merge-base and allows first introduction', () => {
    const base = config();
    base.vocabulary!.baseline = { vendor: { 'zebra fish': { 'src/': 1 } } };
    const directory = initialize(base);
    git(directory, 'branch', 'base');
    const run = (args: string[] = ['--base', 'base']) => runHouseScan(args, directory);
    const head = structuredClone(base);
    head.vocabulary!.baseline.vendor['zebra fish']['src/'] = 2;
    expect(monotonic(head, base)).toHaveLength(1);
    for (const mutate of [
      (next: Allowlist) => { delete next.vocabulary!.classes.vendor; },
      (next: Allowlist) => { next.vocabulary!.classes.vendor.terms = []; },
      (next: Allowlist) => { next.vocabulary!.classes.vendor.paths = ['src/']; },
      (next: Allowlist) => { next.vocabulary!.exclude.push('tests/'); },
      (next: Allowlist) => { next.vocabulary!.allowedIdentifiers.push('S+H'); },
      (next: Allowlist) => { next.vocabulary!.buckets.push('other/'); },
      (next: Allowlist) => { next.vocabulary!.version = 2 as 1; },
      (next: Allowlist) => { next.debt['new.ts'] = 1; },
      (next: Allowlist) => { next.addresses.push('172.30.32.2'); },
      (next: Allowlist) => { next.hexPaths.push('docs/'); },
    ]) {
      const next = structuredClone(base); mutate(next);
      expect(monotonic(next, base).length).toBeGreaterThan(0);
    }
    expect(monotonic({ ...base, debt: { 'new.ts': 1 } }, { ...base, debt: { 'new.ts': 2 } })).toEqual([]);
    const output = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(run()).toBe(1);
    expect(output.mock.calls.flat().join('\n')).toContain('baseline is stale');
    expect(run(['--base', 'missing'])).toBe(2);
    expect(errors).toHaveBeenCalled();
    const without = { addresses: [], hexPaths: [], debt: {} };
    save(directory, without); commit(directory);
    git(directory, 'checkout', '-qb', 'feature');
    save(directory, base);
    expect(run(['--base', 'HEAD'])).toBe(1); // vocabulary was removed at HEAD
    expect(output.mock.calls.flat().join('\n')).toContain('vocabulary introduced');
    save(directory, { ...base, vocabulary: { ...base.vocabulary!, baseline: {} } });
    expect(run(['--base', 'HEAD'])).toBe(0);
    writeFileSync(path.join(directory, 'base.json'), '{');
    expect(run(['--base-config', 'base.json'])).toBe(2);
    expect(run(['--base', 'base', '--base-config', 'missing.json'])).toBe(2);
  });
  it('scans tracked paths and SVG content, skips deleted unstaged paths, and sorts changed paths first', () => {
    const base = config();
    base.vocabulary!.baseline = { vendor: { 'zebra fish': { '': 1 } } };
    const directory = initialize(base);
    git(directory, 'branch', 'base');
    mkdirSync(path.join(directory, 'src'));
    writeFileSync(path.join(directory, 'src/ValetudoIcon.png'), 'binary');
    writeFileSync(path.join(directory, 'src/XboxGone.png'), 'binary');
    writeFileSync(path.join(directory, 'src/a.svg'), 'zebra fish');
    writeFileSync(path.join(directory, 'src/deleted.ts'), 'zebra fish');
    commit(directory);
    rmSync(path.join(directory, 'src/deleted.ts'));
    rmSync(path.join(directory, 'src/XboxGone.png'));
    const vocabulary = vectorVocabulary();
    expect(scanTree({ addresses: [], hexPaths: [], debt: {}, vocabulary }, directory)).toContainEqual({ path: 'src/ValetudoIcon.png', line: 0, rule: 'vocab:vendor/valetudo' });
    expect(scanTree({ addresses: [], hexPaths: [], debt: {}, vocabulary }, directory).some(hit => hit.path === 'src/XboxGone.png')).toBe(false);
    expect(scanTree(base, directory)).toContainEqual({ path: 'src/a.svg', line: 1, rule: 'vocab:vendor/zebra-fish' });
    const output = vi.spyOn(console, 'log').mockImplementation(() => {});
    git(directory, 'branch', '-f', 'base');
    writeFileSync(path.join(directory, 'src/changed.ts'), 'zebra fish');
    git(directory, 'add', 'src/changed.ts');
    expect(runHouseScan(['--base', 'base'], directory)).toBe(1);
    const lines = output.mock.calls.flat().join('\n');
    expect(lines.indexOf('src/changed.ts:1')).toBeLessThan(lines.indexOf('src/a.svg:1'));
  });
  it('writes only the sorted vocabulary baseline and refuses to raise it versus a base', () => {
    const base = config();
    const directory = initialize(base);
    git(directory, 'branch', 'base');
    mkdirSync(path.join(directory, 'src'));
    writeFileSync(path.join(directory, 'src/a.ts'), 'zebra fish');
    git(directory, 'add', 'src/a.ts');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const file = path.join(directory, 'scripts/house-scan.json');
    const original = readFileSync(file, 'utf8');
    expect(runHouseScan(['--write-vocabulary-baseline', '--base', 'base'], directory)).toBe(1);
    expect(readFileSync(file, 'utf8')).toBe(original);
    expect(runHouseScan(['--write-vocabulary-baseline'], directory)).toBe(0);
    expect(JSON.parse(readFileSync(file, 'utf8')).vocabulary.baseline).toEqual({ vendor: { 'zebra fish': { 'src/': 1 } } });
    expect(readFileSync(file, 'utf8').replace(/"baseline": \{[\s\S]*?\n    \}/, '"baseline": "<baseline>"')).toBe(original.replace('"baseline": {}', '"baseline": "<baseline>"'));
    expect(runHouseScan([], directory)).toBe(0);
    const lowered = config();
    lowered.vocabulary!.baseline = { vendor: { 'zebra fish': { 'src/': 2 } } };
    save(directory, lowered); commit(directory);
    save(directory, { ...base, vocabulary: { ...base.vocabulary!, baseline: { vendor: { 'zebra fish': { 'src/': 1 } } } } });
    expect(runHouseScan(['--base', 'HEAD'], directory)).toBe(0);
  });
  it('compares a branch behind a shrunk base against the merge-base, not the base tip', () => {
    const initial = config();
    initial.vocabulary!.baseline = { vendor: { 'zebra fish': { 'src/': 2 } } };
    const directory = initialize(initial);
    git(directory, 'branch', 'base');
    git(directory, 'checkout', '-qb', 'feature');
    const feature = config();
    feature.vocabulary!.baseline = { vendor: { 'zebra fish': { 'src/': 1 } } };
    save(directory, feature);
    mkdirSync(path.join(directory, 'src'));
    writeFileSync(path.join(directory, 'src/a.ts'), 'zebra fish');
    commit(directory);
    git(directory, 'checkout', '-q', 'base');
    save(directory, config());
    commit(directory);
    git(directory, 'checkout', '-q', 'feature');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    expect(runHouseScan(['--base', 'base'], directory)).toBe(0);
  });
  it('finds nothing outside the recorded debt in the tracked tree', () => {
    const allow = loadAllowlist();
    const hits = scanTree(allow);
    const { failures } = applyDebt(hits, allow);
    expect(failures.map(item => `${item.path}:${item.line} ${item.rule}`)).toEqual([]);
    expect(checkVocabulary(hits, allow.vocabulary!)).toEqual([]);
  }, 15_000);
});
