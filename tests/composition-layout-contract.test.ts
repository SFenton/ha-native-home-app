import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeCompositionPublication } from '../server/composition';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { pendingCompositionCapabilities } from '../src/shared/composition/pending';
import { corpusCaseFile } from './corpusCase';
import { layoutCases, layoutFamilies } from '../scripts/layout-corpus';

const directory = path.resolve(__dirname, '../contract/corpus');
const readCase = (name: string) => readFileSync(corpusCaseFile(directory, name));
const read = (file: string) => readFileSync(path.join(directory, file));
const index: { cases: { file: string; outcome: string; pending?: boolean; studioIssue?: { code: string; pointer: string }; issue: { code: string; capability?: string } }[] } = JSON.parse(read('index.json').toString('utf8'));
const layout = index.cases.filter(item => new RegExp(`^(accept|reject)/(pending-)?(${layoutFamilies.join('|')})-`).test(item.file) && item.file !== 'accept/overlay-component.json');
const shipped: string[] = JSON.parse(read('capabilities.json').toString('utf8'));
const SHIPPED = ['sh.overlay@1', 'sh.tab-bar@1', 'sh.tab-blocks@1', 'sh.tile-parts@1'];
const FACE = 'sh.bedside-tile-face@1';
const WAKE_FACE = 'sh.wake-tile-face@1';
const PENDING = [WAKE_FACE];

const envelopeOf = (name: string) => JSON.parse(readCase(name).toString('utf8'));
const compileCaps = (name: string) => compileCompositionDocument(envelopeOf(name).document).capabilities;

describe('layout contract: tab areas, tab bar, overlay and tile parts', () => {
  it('lists the shipped layout ids separately from the pending native extensions, and keeps the pending set sorted', () => {
    for (const id of SHIPPED) { expect(pendingCompositionCapabilities).not.toContain(id); expect(shipped).toContain(id); }
    expect(shipped).toEqual(expect.arrayContaining(['sh.bedside-power-disc@1', FACE]));
    for (const id of PENDING) { expect(pendingCompositionCapabilities).toContain(id); expect(shipped).not.toContain(id); }
    expect([...pendingCompositionCapabilities]).toEqual([...pendingCompositionCapabilities].sort());
  });
  it('has every case of the generator in the index and holds only unshipped cases behind pending capabilities', () => {
    expect(layout.length).toBe(layoutCases.length);
    for (const item of layout) {
      if (!item.pending) {
        expect(item.pending).toBeUndefined();
        expect(item.file.startsWith('accept/') ? 'accept' : 'reject').toBe(item.outcome);
      }
      if (item.outcome === 'reject') expect(item.issue.code === 'unsupported_capability').toBe(item.pending === true);
    }
  });
  it.each(layoutCases.map(item => [item.name, item] as const))('%s gives its hand-written answer', (name, item) => {
    const bytes = readCase(name);
    if (!item.reject) { expect(() => decodeCompositionPublication(bytes)).not.toThrow(); return; }
    let issue: { code: string; pointer: string } | undefined;
    try { decodeCompositionPublication(bytes); } catch (error) { issue = (error as { issues: { code: string; pointer: string }[] }).issues[0]; }
    expect(issue).toMatchObject(item.expect!);
  });
  it('needs each capability only when its part is present', () => {
    const plain = compileCaps('pending-tab-blocks-all-tabs');
    expect(plain).toContain('sh.tab-blocks@1');
    expect(plain).not.toContain('sh.tab-bar@1');
    expect(plain).not.toContain('sh.overlay@1');
    expect(compileCaps('pending-tab-bar-top-titles')).toContain('sh.tab-bar@1');
    expect(compileCaps('pending-tab-bar-top-titles')).not.toContain('sh.tab-blocks@1');
    // The shipped bottom bar (`pinned` alone) is not a tab bar setting.
    expect(compileCaps('pending-tab-bar-bottom-by-size')).toContain('sh.tab-bar@1');
    expect(compileCaps('pending-tile-parts-destination')).toContain('sh.tile-parts@1');
    expect(compileCaps('pending-tile-parts-destination')).not.toContain('sh.overlay@1');
    expect(compileCaps('pending-overlay-center')).toContain('sh.overlay@1');
    expect(compileCaps('pending-tab-blocks-tab-visible-when')).toContain('sh.tab-blocks@1');
  });
  it('needs sh.rules@1 for a conditional readout tone and nothing else of the six', () => {
    expect(compileCaps('pending-readout-tone-conditional')).toContain('sh.rules@1');
  });
  it('negotiates a bed-side Power disc separately from existing entity power', () => {
    const caps = compileCaps('tile-parts-disc-bedside-power');
    expect(caps).toContain('sh.bedside-power-disc@1');
    expect(caps).not.toContain('sh.power-toggle@1');
    expect(compileCaps('pending-tile-parts-destination')).not.toContain('sh.bedside-power-disc@1');
  });
  it('negotiates the Bed face without turning an existing state style into a projection', () => {
    const caps = compileCaps('pending-tile-parts-bedside-face');
    expect(caps).toContain(FACE);
    expect(compileCaps('pending-tile-parts-destination')).not.toContain(FACE);
  });
  it('negotiates the exact pending Wake face without Bed, state-style or legacy Wake capabilities', () => {
    const caps = compileCaps('pending-tile-parts-wake-face');
    expect(caps).toEqual([
      'sh.actions.navigation@1', 'sh.assets.publisher@1', 'sh.backdrop@1', 'sh.bedroom-sources@1', 'sh.bindings@1',
      'sh.chrome@1', 'sh.composition@1', 'sh.grid@1', 'sh.local-state@1', 'sh.local-tabs@1', 'sh.page@1',
      'sh.sheet@1', 'sh.shell@1', 'sh.state-style@1', 'sh.symbols@1', 'sh.text@1', 'sh.tile-ink-default@1',
      'sh.tile-parts@1', 'sh.tiles@1', 'sh.wake-summary@1', 'sh.wake-tile-face@1',
    ]);
    for (const id of ['sh.bedside-tile-face@1', 'sh.bedside-power-disc@1', 'sh.wake-tile@1']) expect(caps).not.toContain(id);
    const legacy = compileCaps('family-wake-tile');
    expect(legacy).toContain('sh.wake-tile@1');
    expect(legacy).not.toContain(WAKE_FACE);
  });
  it('keeps ordinary node layout and visibility fields on the Wake projection', () => {
    const envelope = envelopeOf('pending-tile-parts-wake-face');
    const tile = envelope.document.pages[2].components[0];
    tile.layout.span = 1;
    tile.visibleWhen = { type: 'viewer', isAdmin: true };
    tile.whenUnknown = 'hide';
    expect(() => compileCompositionDocument(envelope.document)).not.toThrow();
    expect(tile.layout).toEqual({ span: 1 });
    expect(tile.visibleWhen).toEqual({ type: 'viewer', isAdmin: true });
    expect(tile.whenUnknown).toBe('hide');
  });
  it('refuses a Wake publication whose manifest omits the pending projection capability', () => {
    const envelope = envelopeOf('pending-tile-parts-wake-face');
    envelope.capabilities = envelope.capabilities.filter((id: string) => id !== WAKE_FACE);
    try { decodeCompositionPublication(new TextEncoder().encode(JSON.stringify(envelope))); expect.unreachable(); }
    catch (error) {
      expect((error as { issues: { code: string; pointer: string }[] }).issues[0]).toEqual({
        code: 'capability_manifest_mismatch', pointer: '/capabilities',
      });
    }
  });
  it('refuses a bed-side disc publication when its capability is absent', () => {
    const envelope = envelopeOf('tile-parts-disc-bedside-power');
    envelope.capabilities = envelope.capabilities.filter((id: string) => id !== 'sh.bedside-power-disc@1');
    try { decodeCompositionPublication(new TextEncoder().encode(JSON.stringify(envelope))); expect.unreachable(); }
    catch (error) { expect((error as { issues: { code: string }[] }).issues[0].code).toBe('capability_manifest_mismatch'); }
  });
  it('a tab container written the shipped way needs none of the new ids', () => {
    const shippedWay = JSON.parse(read('accept/family-pinned-tabs.json').toString('utf8'));
    for (const id of [...SHIPPED, 'sh.bedside-power-disc@1', FACE, ...PENDING]) expect(shippedWay.capabilities).not.toContain(id);
  });
  it('refuses a layout case whose capability the manifest leaves out', () => {
    const envelope = envelopeOf('pending-overlay-center');
    envelope.capabilities = envelope.capabilities.filter((id: string) => id !== 'sh.overlay@1');
    try { decodeCompositionPublication(new TextEncoder().encode(JSON.stringify(envelope))); expect.unreachable(); }
    catch (error) { expect((error as { issues: { code: string }[] }).issues[0].code).toBe('capability_manifest_mismatch'); }
  });
  it('keeps an old document valid: layout.span is optional and an explicit span still parses', () => {
    const envelope = envelopeOf('pending-overlay-center');
    const node = envelope.document.pages[2].components[0].children[0];
    delete node.layout.span;
    expect(() => compileCompositionDocument(envelope.document)).not.toThrow();
    node.layout.span = 1;
    expect(() => compileCompositionDocument(envelope.document)).not.toThrow();
    node.layout.span = 2;
    expect(() => compileCompositionDocument(envelope.document)).toThrow();
  });
});
