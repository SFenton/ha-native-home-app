import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import { expandDocument, expandRef } from '../src/shared/composition/components';
import { ensureLightTemplates, installLightTemplates, lightTemplateRef } from '../src/shared/composition/light-templates';
import { transitionField } from '../src/shared/composition/commit-fade';
import { roomLightsSections } from '../src/shared/composition/room-lights';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';

const base = JSON.parse(readFileSync(new URL('./fixtures/composition-first-slice.json', import.meta.url), 'utf8')).document as CompositionDocument;
const symbol = { type: 'sf-symbol', name: 'lightbulb', rendering: 'canonical', unavailable: 'fallback' } as const;
const call = { type: 'call-service', domain: 'switch', service: 'turn_on', data: { type: 'object', fields: { value: { type: 'control' } } } } as const;
const policy = (targets = ['child'], mode = 'scale', display = 'mean') => ({ targets, mode, display });
const tile = (id: string, follow?: unknown): any => ({ id, title: id, type: 'state-tile', layout: { span: 1 }, icon: symbol, binding: { entityId: `switch.demo_${id}`, builtIn: 'switch' }, props: { swipe: { axis: 'horizontal', range: { min: 0, max: 100, step: 1 }, commit: 'release', value: { type: 'literal', value: 50 }, action: call, label: 'value', ...(follow === undefined ? {} : { follow }) } } });
const document = (components: CompositionNode[], library?: CompositionDocument['componentLibrary']): CompositionDocument => { const doc = structuredClone(base); doc.pages[2].components = components; if (library) doc.componentLibrary = library; return doc; };
const issues = (doc: CompositionDocument) => { try { compileCompositionDocument(doc); return []; } catch (error) { if (error instanceof CompositionValidationError) return error.issues; throw error; } };
const root = '/document/pages/2/components';
const ref = (id: string, follow: unknown): any => ({ id, type: 'component-ref', componentId: 'follow-template', layout: { span: 1 }, values: { swipeFollow: follow } });
const template = (follow?: unknown): any => ({ id: 'follow-template', name: 'Follow template', params: [{ name: 'swipeFollow', kind: 'value' }], bindings: [{ param: 'swipeFollow', nodeId: 'tile', field: 'props/swipe/follow' }], node: tile('tile', follow) });
describe('continuous follow compiler', () => {
  it('emits the capability for none, and enforces R1–R8 on the expanded surface', () => {
    expect(compileCompositionDocument(document([tile('parent', policy(['child'], 'none', 'own')), tile('child')])).capabilities).toContain('sh.continuous-follow@1');
    const checks = [
      [document([tile('parent', policy(['missing'])), tile('child')]), 'invalid_reference', `${root}/0/props/swipe/follow/targets/0`],
      [document([tile('parent', policy(['parent']))]), 'invalid_combination', `${root}/0/props/swipe/follow/targets/0`],
      [document([tile('parent', policy()), { id: 'child', title: 'Child', type: 'text', layout: { span: 1 }, props: { value: { type: 'literal', value: 'Text' }, style: 'body', unavailableText: 'Unavailable' } }]), 'binding_type', `${root}/0/props/swipe/follow/targets/0`],
      [document([tile('parent', policy(['child', 'child'])), tile('child')]), 'duplicate_id', `${root}/0/props/swipe/follow/targets/1`],
      [document([tile('parent', policy()), tile('child', policy(['other'], 'none', 'own')), tile('other')]), 'invalid_combination', `${root}/0/props/swipe/follow/targets/0`],
      [document([tile('parent', policy()), tile('second', policy()), tile('child')]), 'invalid_combination', `${root}/1/props/swipe/follow/targets/0`],
      [document([tile('parent', policy(['child'], 'scale', 'own')), tile('child')]), 'invalid_combination', `${root}/0/props/swipe/follow/display`],
    ] as const;
    for (const [doc, code, pointer] of checks) expect(issues(doc)).toContainEqual({ code, pointer });
  });
  it('rejects projected state tiles and non-slider bound controls', () => {
    const projected = tile('child'); projected.binding = { sourceId: 'source-power', projection: 'tile-face@1' };
    expect(issues(document([tile('parent', policy()), projected]))).toContainEqual({ code: 'binding_type', pointer: `${root}/0/props/swipe/follow/targets/0` });
    expect(issues(document([{ ...projected, id: 'parent', props: { ...projected.props, swipe: { ...projected.props.swipe, follow: policy() } } }]))).toContainEqual({ code: 'unknown_field', pointer: `${root}/0/props/swipe/follow` });
    const slider = { id: 'slider', title: 'Slider', type: 'bound-control', layout: { span: 1 }, props: { kind: 'button', unavailableText: 'Unavailable', follow: policy() }, action: { type: 'call-service', domain: 'switch', service: 'turn_on' } };
    expect(issues(document([slider as CompositionNode]))).toContainEqual({ code: 'invalid_combination', pointer: `${root}/0/props/follow` });
  });
  it('remaps ref targets, checks ref-originated errors once, and refuses literal library links', () => {
    const outer = document([ref('parent', policy()), tile('child')], [template()]);
    expect(issues(outer)).toEqual([]);
    expect((expandDocument(outer).pages[2].components[0] as any).props.swipe.follow.targets).toEqual(['child']);
    const bad = document([ref('parent', policy(['missing']))], [template()]);
    expect(issues(bad)).toEqual([{ code: 'invalid_reference', pointer: `${root}/0/values/swipeFollow` }]);
    expect(issues(document([ref('parent', policy(Array.from({ length: 33 }, (_, i) => `c${i}`)))], [template()]))).toEqual([{ code: 'limit_exceeded', pointer: `${root}/0/values/swipeFollow` }]);
    expect(issues(document([ref('parent', policy())], [template(policy())]))).toContainEqual({ code: 'invalid_combination', pointer: '/document/componentLibrary/0/node/props/swipe/follow' });
    const section = { id: 'wrapper', title: 'Wrapper', type: 'section', layout: { span: 1 }, props: { header: '', footer: '', style: 'plain', density: 'thin', hasGlyphs: false, spacing: { type: 'token', name: 'm' } }, children: [tile('tile'), tile('child')] } as CompositionNode;
    const local = { ...template(), node: section };
    expect((expandRef(ref('parent', policy(['child'])), local) as any).children[0].props.swipe.follow.targets).toEqual(['parent~child']);
  });
  it('adds generic template and room helper links without changing omitted behavior', () => {
    const installed = installLightTemplates(base, { overwrite: true, commit: { mode: 'live', intervalMs: 300, minDelta: 5 } });
    const entry = installed.componentLibrary!.find(item => item.id === 'tpl-light-tile')!;
    expect(entry.params).toContainEqual({ name: 'swipeFollow', kind: 'value' });
    expect(entry.bindings).toContainEqual({ param: 'swipeFollow', nodeId: 'tile', field: 'props/swipe/follow' });
    expect((entry.node as any).props.swipe.commit).toEqual({ mode: 'live', intervalMs: 300, minDelta: 5 });
    expect((installLightTemplates(installed, { overwrite: true }).componentLibrary!.find(item => item.id === 'tpl-light-tile')!.node as any).props.swipe.commit).toEqual({ mode: 'live', intervalMs: 300, minDelta: 5 });
    expect(lightTemplateRef('parent', 'Parent', 'light.demo', { follow: policy(['child']) as never }).values?.swipeFollow).toEqual(policy(['child']));
    const options = { idPrefix: 'group', group: 'light.group', members: [{ entityId: 'light.demo_a', title: 'A' }, { entityId: 'light.demo_b', title: 'B' }] };
    expect((roomLightsSections(options)[0] as any).children[0].values).toBeUndefined();
    expect((roomLightsSections({ ...options, follow: { mode: 'scale', display: 'mean' } })[0] as any).children[0].values.swipeFollow).toEqual(policy(['group-member-1', 'group-member-2']));
  });
  it('preserves authored and absent fades, while deriving fades for fresh and explicit commits', () => {
    const swipe = (doc: CompositionDocument) => {
      const node = doc.componentLibrary!.find(item => item.id === 'tpl-light-tile')!.node;
      if (node.type !== 'state-tile' || !node.props.swipe) throw new Error('light swipe missing');
      return node.props.swipe;
    };
    const fresh = ensureLightTemplates(base).document;
    expect(swipe(fresh).action?.data).toMatchObject({ fields: { transition: { type: 'literal', value: 0.5 } } });
    expect(transitionField(swipe(fresh).zeroAction)).toEqual({ present: false });
    const live = { mode: 'live' as const, intervalMs: 500, minDelta: 5 };
    const explicit = installLightTemplates(fresh, { overwrite: true, commit: live });
    expect(transitionField(swipe(explicit).action)).toEqual({ present: true, literal: 0.6 });
    expect(transitionField(swipe(installLightTemplates(explicit, { commit: { mode: 'settle', quietMs: 700 } })).action)).toEqual({ present: true, literal: 0.7 });
    const expression = { type: 'read', from: { type: 'source', sourceId: 'source', path: ['fade'] }, as: 'number', missing: 'unavailable' };
    const authored = structuredClone(fresh);
    const authoredSwipe = swipe(authored);
    authoredSwipe.action = { ...authoredSwipe.action!, data: { type: 'object', fields: { brightness_pct: { type: 'control' }, transition: { type: 'read', from: { type: 'source', sourceId: 'source', path: ['fade'] }, as: 'number', missing: 'unavailable' } } } };
    expect(swipe(ensureLightTemplates(authored).document).action?.data).toMatchObject({ fields: { transition: expression } });
    expect(transitionField(swipe(installLightTemplates(authored, { overwrite: true, transition: 0 })).action)).toEqual({ present: false });
    const off = installLightTemplates(fresh, { overwrite: true, transition: 0 });
    expect(transitionField(swipe(off).action)).toEqual({ present: false });
    expect(transitionField(swipe(ensureLightTemplates(off).document).action)).toEqual({ present: false });
    expect(transitionField(swipe(installLightTemplates(off, { overwrite: true, transition: 1.2 })).action)).toEqual({ present: true, literal: 1.2 });
  });
});
