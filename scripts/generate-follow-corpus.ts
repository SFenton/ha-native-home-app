import { readFileSync, writeFileSync } from 'node:fs';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';

const root = 'contract/corpus';
const base = JSON.parse(readFileSync('tests/fixtures/composition-first-slice.json', 'utf8'));
const symbol = { type: 'sf-symbol', name: 'lightbulb', rendering: 'canonical', unavailable: 'fallback' };
const call = { type: 'call-service', domain: 'switch', service: 'turn_on', data: { type: 'object', fields: { value: { type: 'control' } } } };
const range = { min: 0, max: 100, step: 1 };
const policy = (targets = ['child'], mode = 'scale', display = 'mean') => ({ targets, mode, display });
const tile = (id: string, follow?: unknown): any => ({
  id, title: id, type: 'state-tile', layout: { span: 1 }, icon: symbol, binding: { entityId: `switch.demo_${id}`, styleId: 'switch-plain' },
  props: { swipe: { axis: 'horizontal', range, commit: 'release', value: { type: 'literal', value: 50 }, action: call, label: 'value', format: '{value}%', ...(follow === undefined ? {} : { follow }) } },
});
const slider = (id: string, follow?: unknown, kind = 'slider'): any => ({
  id, title: id, type: 'bound-control', layout: { span: 1 }, props: { kind, value: { type: 'literal', value: 50 }, unavailableText: 'Unavailable', ...(follow === undefined ? {} : { follow }) },
  action: kind === 'button' ? { type: 'call-service', domain: 'switch', service: 'turn_on' } : call,
});
const ref = (id: string, value?: unknown): any => ({ id, type: 'component-ref', componentId: 'follow-template', layout: { span: 1 }, ...(value === undefined ? {} : { values: { swipeFollow: value } }) });
const template = (follow?: unknown): any => ({ id: 'follow-template', name: 'Follow template', params: [{ name: 'swipeFollow', kind: 'value' }], bindings: [{ param: 'swipeFollow', nodeId: 'tile', field: 'props/swipe/follow' }], node: tile('tile', follow) });
const document = (nodes: any[], library?: any[]): CompositionDocument => {
  const out = structuredClone(base.document);
  out.pages[2].components = nodes;
  if (library) out.componentLibrary = library;
  return out;
};
const valid = document([tile('parent', policy()), tile('child')]);
const baseline = compileCompositionDocument(valid).capabilities;
const output = (file: string, value: unknown) => writeFileSync(`${root}/${file}`, `${JSON.stringify(value, null, 2)}\n`);
const cases: { file: string; outcome: 'accept' | 'reject'; note: string; issue?: { code: string; pointer: string } }[] = [];
const add = (name: string, nodes: any[], issue?: { code: string; pointer: string }, library?: any[]) => {
  const doc = document(nodes, library), outcome = issue ? 'reject' : 'accept';
  const capabilities = issue ? baseline : compileCompositionDocument(doc).capabilities;
  if (library && issue) for (const capability of ['sh.component-ref@1', 'sh.component-values@1']) if (!capabilities.includes(capability)) capabilities.push(capability);
  output(`${outcome}/continuous-follow-${name}.json`, { ...base, capabilities: capabilities.sort(), document: doc });
  cases.push({ file: `${outcome}/continuous-follow-${name}.json`, outcome, note: `Continuous follow: ${name.replaceAll('-', ' ')}.`, ...(issue ? { issue } : {}) });
};
const pointer = (index = 0, suffix = '/props/swipe/follow/targets/0') => `/document/pages/2/components/${index}${suffix}`;
add('valid-scale-mean', [tile('parent', policy()), tile('child')]);
add('valid-snap-max', [tile('parent', policy(['child'], 'snap', 'max')), slider('child')]);
add('valid-none-own', [tile('parent', policy(['child'], 'none', 'own')), tile('child')]);
add('valid-slider-parent', [slider('parent', policy()), tile('child')]);
add('valid-template-expanded', [ref('parent', policy(['child'])), tile('child')], undefined, [template()]);
add('valid-template-local', [ref('parent', policy(['child']))], undefined, [{ id: 'follow-template', name: 'Follow template', params: [{ name: 'swipeFollow', kind: 'value' }], bindings: [{ param: 'swipeFollow', nodeId: 'tile', field: 'props/swipe/follow' }], node: { id: 'wrapper', title: 'Wrapper', layout: { span: 1 }, type: 'section', props: { header: 'Controls', footer: '', style: 'plain', density: 'thin', hasGlyphs: false, spacing: { type: 'token', name: 'm' } }, children: [tile('tile'), tile('child')] } }]);
add('target-not-found', [tile('parent', policy(['missing'])), tile('child')], { code: 'invalid_reference', pointer: pointer() });
add('target-self', [tile('parent', policy(['parent']))], { code: 'invalid_combination', pointer: pointer() });
add('target-wrong-kind', [tile('parent', policy()), { id: 'child', title: 'Child', type: 'text', layout: { span: 1 }, props: { value: { type: 'literal', value: 'Text' }, style: 'body', unavailableText: 'Unavailable' } }], { code: 'binding_type', pointer: pointer() });
add('target-duplicate', [tile('parent', policy(['child', 'child'])), tile('child')], { code: 'duplicate_id', pointer: pointer(0, '/props/swipe/follow/targets/1') });
add('target-has-follow', [tile('parent', policy()), tile('child', policy(['other'], 'none', 'own')), tile('other')], { code: 'invalid_combination', pointer: pointer() });
add('target-ambiguous', [tile('parent', policy()), tile('second', policy()), tile('child')], { code: 'invalid_combination', pointer: pointer(1) });
add('parent-repeat', [{ id: 'repeat', title: 'Repeat', type: 'repeat', layout: { span: 1 }, props: { providerId: 'flow', axis: 'vertical', spacing: { type: 'token', name: 'm' }, limit: 2, loadingText: 'Loading', emptyText: 'Empty', staleText: 'Stale', errorText: 'Error', unavailableText: 'Unavailable' }, children: [tile('parent', policy())] }, tile('child')], { code: 'invalid_combination', pointer: '/document/pages/2/components/0/children/0/props/swipe/follow' });
add('target-repeat', [tile('parent', policy()), { id: 'repeat', title: 'Repeat', type: 'repeat', layout: { span: 1 }, props: { providerId: 'flow', axis: 'vertical', spacing: { type: 'token', name: 'm' }, limit: 2, loadingText: 'Loading', emptyText: 'Empty', staleText: 'Stale', errorText: 'Error', unavailableText: 'Unavailable' }, children: [tile('child')] }], { code: 'invalid_combination', pointer: pointer() });
add('display-own-active', [tile('parent', policy(['child'], 'scale', 'own')), tile('child')], { code: 'invalid_combination', pointer: pointer(0, '/props/swipe/follow/display') });
add('library-literal', [ref('parent')], { code: 'invalid_combination', pointer: '/document/componentLibrary/0/node/props/swipe/follow' }, [template(policy())]);
add('non-slider', [slider('parent', policy(), 'button')], { code: 'invalid_combination', pointer: pointer(0, '/props/follow') });
add('unknown-key', [tile('parent', { ...policy(), extra: true }), tile('child')], { code: 'unknown_field', pointer: pointer(0, '/props/swipe/follow/extra') });
add('empty-targets', [tile('parent', policy([])), tile('child')], { code: 'invalid_value', pointer: pointer(0, '/props/swipe/follow/targets') });
add('targets-limit', [tile('parent', policy(Array.from({ length: 33 }, (_, index) => `child-${index}`))), tile('child')], { code: 'limit_exceeded', pointer: pointer(0, '/props/swipe/follow/targets') });
add('ref-not-found', [ref('parent', policy(['missing']))], { code: 'invalid_reference', pointer: '/document/pages/2/components/0/values/swipeFollow' }, [template()]);
add('ref-limit', [ref('parent', policy(Array.from({ length: 33 }, (_, index) => `child-${index}`)))], { code: 'limit_exceeded', pointer: '/document/pages/2/components/0/values/swipeFollow' }, [template()]);
const projected = tile('child'); projected.binding = { sourceId: 'source-power', projection: 'tile-face@1' };
add('target-projected', [tile('parent', policy()), projected], { code: 'binding_type', pointer: pointer() });
add('projected-parent', [{ ...projected, id: 'parent', props: { ...projected.props, swipe: { ...projected.props.swipe, follow: policy() } } }, tile('child')], { code: 'unknown_field', pointer: pointer(0, '/props/swipe/follow') });
const index = JSON.parse(readFileSync(`${root}/index.json`, 'utf8'));
const existing = index.cases.filter((item: { file: string }) => !item.file.includes('continuous-follow-'));
const ground = existing.findIndex((item: { file: string }) => item.file.includes('tile-ground-'));
index.cases = [...existing.slice(0, ground < 0 ? existing.length : ground), ...cases, ...existing.slice(ground < 0 ? existing.length : ground)];
output('index.json', index);

type R = { min: number; max: number; step: number };
const r = (min = 0, max = 100, step = 1): R => ({ min, max, step });
const child = (id: string, start: number, own = r(), extra: Record<string, unknown> = {}) => ({ id, ...own, start, shown: start, enabled: true, unavailable: false, ...extra });
const event = (type: string, value?: number, childId?: string) => ({ type, ...(value === undefined ? {} : { value }), ...(childId === undefined ? {} : { childId }) });
const vectors: any[] = [];
const addVector = (id: string, kind: string, rest: Record<string, unknown>) => vectors.push({ id, kind, parent: r(), mode: 'scale', display: 'mean', own: 50, raw: {}, children: [], events: [], expected: {}, ...rest });
const maps: [string, string, number, number, number, R, number][] = [
  ['scale-up','scale',50,75,25,r(),63], ['scale-down','scale',50,25,75,r(),38], ['scale-middle','scale',50,75,50,r(),75],
  ['scale-origin','scale',50,50,25,r(),25], ['scale-min','scale',50,0,25,r(),0], ['scale-max','scale',50,100,25,r(),100],
  ['scale-all-off','scale',0,50,0,r(),50], ['scale-all-max','scale',100,50,100,r(),50], ['scale-up-off','scale',42,71,0,r(),50],
  ['scale-down-off','scale',42,21,0,r(),0], ['scale-reversal','scale',50,40,25,r(),20], ['scale-floor','scale',46,1,2,r(),1],
  ['snap','snap',50,75,25,r(),75], ['snap-off','snap',50,75,0,r(),75], ['snap-floor','snap',50,1,0,r(),1],
  ['snap-min','snap',50,0,75,r(),0], ['none','none',50,75,25,r(),25], ['scale-255','scale',50,75,64,r(0,255,1),160],
  ['scale-decimal','scale',50,75,15,r(10,30,.5),22.5], ['scale-coarse','scale',50,75,20,r(0,100,5),60],
  ['scale-kelvin','scale',50,75,2000,r(2000,6500,1),4250], ['snap-255','snap',50,25,0,r(0,255,1),64],
  ['snap-decimal','snap',50,25,10,r(10,30,.5),15], ['snap-coarse','snap',50,25,0,r(0,100,5),25],
  ['snap-kelvin','snap',50,25,2000,r(2000,6500,1),3125], ['scale-zero-min','scale',0,0,0,r(),0],
  ['scale-zero-max','scale',100,100,100,r(),100], ['scale-guard','scale',50,75,7,r(7,7,1),7],
];
for (const [id, mode, from, value, start, target, expected] of maps) addVector(`map-${id}`, 'aggregate', { operation: 'map', mode, parent: r(), raw: { from, value }, children: [child('c1', start, target)], expected: { map: expected } });
const aggregates: [string, string, any[], number][] = [
  ['mean','mean',[child('c1',25),child('c2',50),child('c3',75)],50], ['mean-off','mean',[child('c1',0),child('c2',50),child('c3',75)],42],
  ['mean-all-off','mean',[child('c1',0),child('c2',0)],0], ['mean-single','mean',[child('c1',37)],37],
  ['max','max',[child('c1',25),child('c2',50),child('c3',75)],75], ['max-off','max',[child('c1',0),child('c2',0)],0],
  ['own','own',[child('c1',25),child('c2',75)],50], ['fallback','mean',[],50],
  ['skip','mean',[child('c1',25),child('c2',75,r(),{enabled:false}),child('c3',100,r(),{unavailable:true})],25],
  ['heterogeneous','mean',[child('c1',128,r(0,255)),child('c2',20,r(10,30,.5))],50],
  ['max-heterogeneous','max',[child('c1',128,r(0,255)),child('c2',30,r(10,30,.5))],100],
  ['mean-guard','mean',[child('c1',7,r(7,7,1)),child('c2',100)],50],
];
for (const [id, display, children, aggregate] of aggregates) addVector(`aggregate-${id}`, 'aggregate', { display, children, expected: { aggregate } });
addVector('resolve-default', 'resolve', { raw: {}, expected: { resolved: { mode: 'none', display: 'own', targets: [] } } });
addVector('resolve-explicit', 'resolve', { raw: { mode: 'scale', display: 'mean', targets: ['c1','c2'] }, expected: { resolved: { mode: 'scale', display: 'mean', targets: ['c1','c2'] } } });
addVector('resolve-partial', 'resolve', { raw: { mode: 'snap' }, expected: { resolved: { mode: 'snap', display: 'own', targets: [] } } });
addVector('session-none', 'session', { mode: 'none', children: [child('c1',25)], events: [event('begin',50),event('move',75),event('release',75)], expected: { frames: [], finals: {}, cancelled: [], detached: [] } });
addVector('session-scale-up', 'session', { children: [child('c1',25),child('c2',50),child('c3',75)], events: [event('begin',50),event('move',75),event('release',75)], expected: { frames: [{c1:25,c2:50,c3:75},{c1:63,c2:75,c3:88}], finals: {c1:63,c2:75,c3:88}, cancelled: [], detached: [] } });
addVector('session-scale-down', 'session', { children: [child('c1',25),child('c2',50),child('c3',75)], events: [event('begin',50),event('move',25),event('release',25)], expected: { frames: [{c1:25,c2:50,c3:75},{c1:13,c2:25,c3:38}], finals: {c1:13,c2:25,c3:38}, cancelled: [], detached: [] } });
addVector('session-snap', 'session', { mode: 'snap', children: [child('c1',25),child('c2',75)], events: [event('begin',50),event('move',60),event('release',60)], expected: { frames: [{c1:25,c2:75},{c1:60,c2:60}], finals: {c1:60,c2:60}, cancelled: [], detached: [] } });
addVector('session-cancel', 'session', { children: [child('c1',25),child('c2',75)], events: [event('begin',50),event('move',75),event('cancel')], expected: { frames: [{c1:25,c2:75},{c1:63,c2:88}], finals: {}, cancelled: ['c1','c2'], detached: [] } });
addVector('session-detach', 'session', { children: [child('c1',25),child('c2',75)], events: [event('begin',50),event('move',75),event('detach',undefined,'c1'),event('move',80),event('release',80)], expected: { frames: [{c1:25,c2:75},{c1:63,c2:88},{c2:90}], finals: {c2:90}, cancelled: [], detached: ['c1'] } });
addVector('session-skips', 'session', { children: [child('c1',25),child('c2',75,r(),{enabled:false}),child('c3',60,r(),{unavailable:true}),child('c4',40,r(),{dragging:true})], events: [event('begin',50),event('move',75),event('release',75)], expected: { frames: [{c1:25},{c1:63}], finals: {c1:63}, cancelled: [], detached: [] } });
addVector('session-single', 'session', { children: [child('c1',25)], events: [event('begin',50),event('move',75),event('release',75)], expected: { frames: [{c1:25},{c1:63}], finals: {c1:63}, cancelled: [], detached: [] } });
addVector('session-step', 'session', { children: [child('c1',25)], events: [event('begin',50),event('step',75)], expected: { frames: [{c1:25}], finals: {}, cancelled: [], detached: [], steps: {c1:63} } });
const ten = Array.from({length:10}, (_, index) => child(`c${index+1}`, index * 10));
addVector('session-ten', 'session', { mode: 'snap', children: ten, events: [event('begin',50),event('move',75),event('release',75)], expected: { frames: [Object.fromEntries(ten.map((entry,index) => [entry.id,index*10])),Object.fromEntries(ten.map(entry => [entry.id,75]))], finals: Object.fromEntries(ten.map(entry => [entry.id,75])), cancelled: [], detached: [] } });
addVector('engine-live', 'session', { operation: 'engine', raw: { policy: { mode: 'live', intervalMs: 300, minDelta: 5 } }, children: [child('c1',25),child('c2',75)], events: [event('begin',50),event('move',75),event('release',75)], expected: { engine: { c1: [63], c2: [88] } } });
addVector('engine-off', 'session', { operation: 'engine', raw: { policy: { mode: 'live', intervalMs: 300, minDelta: 5 } }, children: [child('c1',0)], events: [event('begin',42),event('move',21),event('release',21)], expected: { engine: { c1: [] } } });
addVector('engine-zero', 'session', { operation: 'engine', raw: { policy: { mode: 'live', intervalMs: 300, minDelta: 5 } }, children: [child('c1',25)], events: [event('begin',50),event('move',0),event('release',0)], expected: { engine: { c1: [1,0] } } });
addVector('engine-release', 'session', { operation: 'engine', raw: { policy: 'release' }, children: [child('c1',25),child('c2',75)], events: [event('begin',50),event('move',75),event('release',75)], expected: { engine: { c1: [63], c2: [88] } } });
addVector('engine-settle', 'session', { operation: 'engine', raw: { policy: { mode: 'settle', quietMs: 200 } }, children: [child('c1',25),child('c2',75)], events: [event('begin',50),event('move',75),event('release',75)], expected: { engine: { c1: [63], c2: [88] } } });
addVector('engine-ten', 'session', { operation: 'engine', mode: 'snap', raw: { policy: { mode: 'live', intervalMs: 300, minDelta: 5 } }, children: ten, events: [event('begin',50),event('move',75),event('release',75)], expected: { engine: Object.fromEntries(ten.filter(entry => entry.start !== 75).map(entry => [entry.id,[75]])) } });
output('continuous-follow-vectors.json', { format: 1, vectors });
