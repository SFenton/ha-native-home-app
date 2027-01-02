import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { decodeCompositionPublication } from '../server/composition';
import { CompositionValidationError } from '../src/shared/composition/json';
import { runActionEvaluation, type ActionEvaluationCase } from './action-engine-evaluation-runner';

const root = path.resolve(import.meta.dirname, '../contract/corpus');
const read = (name: string) => JSON.parse(readFileSync(path.join(root, name), 'utf8'));
const write = (name: string, value: unknown) => writeFileSync(path.join(root, name), `${JSON.stringify(value, null, 2)}\n`);
const literal = (value: string | number | boolean) => ({ type: 'literal', value });
type Call = NonNullable<ActionEvaluationCase['subject']['calls']>[number];
const call = { type: 'call-service', domain: 'script', service: 'demo_action' };
const fixtureEntity = 'light.demo_lamp';
const confirm = { type: 'confirm', style: 'alert', title: 'Continue?', confirmLabel: 'Continue', cancelLabel: 'Cancel', destructive: false };
const local = { type: 'set-local', stateId: 'demo', value: { type: 'boolean', value: true } };
const capability = (name: string) => `sh.${name}@1`;
const envelope = (action: unknown) => {
  const copy = read('accept/fixture-composition-first-slice.json');
  copy.document.localState = [{ id: 'demo', type: 'boolean', initial: false }];
  copy.document.navigation.chrome.groups[0].items[1].action = action;
  try { copy.capabilities = compileCompositionDocument(copy.document).capabilities; } catch { /* rejections below are validated by the contract harness */ }
  return copy;
};
const pipeline = (id: string, output: 'rows' | 'records' | 'scalar') => ({
  id, kind: 'model', model: 'pipeline@1', inputs: { title: 'Items', parameters: [],
    request: { type: 'none', value: output === 'scalar' ? literal('one') : { type: 'list', items: [{ type: 'object', fields: { id: literal('one'), title: literal('One') } }] } },
    steps: [], output: output === 'rows' ? { kind: 'rows', max: 10, row: { id: { type: 'item', path: ['id'] }, title: { type: 'item', path: ['title'] } } } : output === 'records' ? { kind: 'records', max: 10 } : { kind: 'scalar' },
    schema: output === 'scalar' ? { kind: 'string' } : { kind: 'array', of: { kind: 'object', fields: { id: { shape: { kind: 'string' } }, title: { shape: { kind: 'string' } } } } } },
});
const target = (name: string, field = 'id') => ({ type: 'pipeline-item', sourceId: name, key: { field, value: literal('one') } });
const names = ['action-sequence-basic', 'action-sequence-all-steps', 'action-sequence-branches', 'action-sequence-choose', 'action-sequence-repeat-cell', 'action-sequence-in-conditional', 'optimistic-targets-state', 'optimistic-targets-attribute', 'optimistic-targets-pipeline-rows', 'optimistic-targets-pipeline-records', 'optimistic-targets-local', 'action-undo-action', 'action-undo-rollback', 'action-undo-sensitive-confirmed'];
const index = read('index.json');
const previous = new Set<string>();
const actionPattern = /^(?:accept|reject)\/(?:action-sequence|optimistic-targets|action-undo)-/;
const insertion = index.cases.findIndex((entry: { file: string }) => actionPattern.test(entry.file));
index.cases = index.cases.filter((entry: { file: string }) => !actionPattern.test(entry.file));
for (const name of names) {
  const action = name === 'action-sequence-in-conditional' ? { type: 'conditional', cases: [{ when: { type: 'viewer', isAdmin: true }, then: { type: 'sequence', steps: [call] } }], otherwise: { type: 'none' } }
    : name.startsWith('action-undo') ? { type: 'sequence', steps: [local], undo: name === 'action-undo-rollback' ? { message: literal('Changed.'), rollback: true } : { message: literal('Changed.'), action: { steps: [local] } } }
    : name.startsWith('optimistic') ? { type: 'sequence', steps: [{ ...call, optimistic: [{ target: { type: 'local-state', stateId: 'demo' }, value: { type: 'boolean', value: true } }] }] }
    : { type: 'sequence', steps: name === 'action-sequence-all-steps' ? [call, local, confirm, { type: 'choose-sheet', title: 'Choose', cancelLabel: 'Cancel', options: [{ id: 'first', label: 'First' }, { id: 'second', label: 'Second' }] }] : name === 'action-sequence-branches' ? [{ ...call, onSuccess: [local], onError: { steps: [local], then: 'continue' } }] : name === 'action-sequence-choose' ? [{ type: 'choose-sheet', title: 'Choose', cancelLabel: 'Cancel', options: [{ id: 'first', label: 'First' }, { id: 'second', label: 'Second' }] }] : [call] };
  const copy = envelope(action);
  if (name === 'action-sequence-all-steps') {
    copy.document.navigation.chrome.groups[0].items[1].action.steps = [call, local, confirm, { type: 'choose-sheet', title: 'Choose', cancelLabel: 'Cancel', options: [{ id: 'first', label: 'First' }, { id: 'second', label: 'Second' }] }, { type: 'capture', id: 'capture', value: { type: 'object', fields: { state: { type: 'read', from: { type: 'source', sourceId: 'source-entity', path: ['state'] }, as: 'string', missing: 'unavailable' } } } }, { type: 'refresh', target: { sourceId: 'rows' } }, { type: 'show', optimistic: [{ target: { type: 'local-state', stateId: 'demo' }, value: literal(true) }] }, { type: 'navigate', action: { type: 'back' } }];
    copy.document.dataSources.push(pipeline('rows', 'rows'));
  }
  if (name === 'action-sequence-repeat-cell') {
    const chart = read('accept/chart-source-in-a-repeat.json');
    copy.document.dataSources = chart.document.dataSources;
    const repeat = chart.document.pages.flatMap((page: any) => page.components).find((node: any) => node.type === 'repeat');
    repeat.children = [{ id: 'cell', type: 'primary-button', title: 'Run', layout: { span: 1 }, props: {}, action: { type: 'sequence', steps: [{ ...call, data: { type: 'object', fields: { id: { type: 'item', path: ['label'] } } } }] } }];
    copy.document.pages[0].components.push(repeat);
  }
  if (name.startsWith('optimistic-targets-')) {
    let entry: any = { target: { type: 'local-state', stateId: 'demo' }, value: literal(true) };
    if (name === 'optimistic-targets-state') entry = { target: { type: 'ha-entity', sourceId: 'source-entity', path: ['state'] }, value: literal('on'), revertMs: 1000 };
    if (name === 'optimistic-targets-attribute') entry = { target: { type: 'ha-entity', sourceId: 'source-entity', path: ['attributes', 'color'] }, value: literal('warm'), revertMs: 1000 };
    if (name === 'optimistic-targets-pipeline-rows' || name === 'optimistic-targets-pipeline-records') {
      const kind = name.endsWith('rows') ? 'rows' : 'records';
      copy.document.dataSources.push(pipeline(kind, kind));
      entry = { target: target(kind), op: 'patch', fields: { title: literal('New') }, revertMs: 1000 };
    }
    copy.document.navigation.chrome.groups[0].items[1].action.steps[0].optimistic = [entry];
  }
  if (name === 'action-undo-sensitive-confirmed') copy.document.navigation.chrome.groups[0].items[1].action.undo.action.steps = [{ type: 'call-service', domain: 'lock', service: 'lock', confirmation: { type: 'additional', style: 'alert', title: 'Lock?', confirmLabel: 'Lock', cancelLabel: 'Cancel', destructive: false } }];
  copy.capabilities = compileCompositionDocument(copy.document).capabilities;
  if (!copy.capabilities.includes(capability('action-sequence'))) copy.capabilities.push(capability('action-sequence'));
  if (name.startsWith('optimistic') && !copy.capabilities.includes(capability('optimistic-targets'))) copy.capabilities.push(capability('optimistic-targets'));
  if (name.startsWith('action-undo') && !copy.capabilities.includes(capability('action-undo'))) copy.capabilities.push(capability('action-undo'));
  copy.capabilities.sort();
  const file = `accept/${name}.json`; previous.add(file); write(file, copy);
  index.cases.push({ file, outcome: 'accept', note: `Generic ${name}.` });
}
const reject = ['action-sequence-empty', 'action-sequence-too-many', 'action-sequence-too-deep', 'action-sequence-duplicate-id', 'action-sequence-sibling-result', 'action-sequence-draft-operand', 'action-sequence-ok-and-fail', 'action-sequence-result-without-response', 'action-sequence-idempotency-collision', 'action-sequence-nested', 'action-sequence-missing-capability', 'optimistic-targets-mixed-units', 'optimistic-targets-scalar-output', 'optimistic-targets-wrong-key-field', 'optimistic-targets-local-timer', 'optimistic-targets-bad-path', 'optimistic-targets-missing-capability', 'action-undo-rollback-after-call', 'action-undo-sensitive-unconfirmed', 'action-undo-sensitive-exempt', 'action-undo-nested', 'action-undo-too-short', 'action-undo-missing-capability'];
for (const name of reject) {
  let action: any = { type: 'sequence', steps: [] };
  if (name === 'action-sequence-too-many') action.steps = Array.from({ length: 17 }, () => call);
  if (name === 'action-sequence-too-deep') action.steps = [{ ...call, onSuccess: [{ ...call, onSuccess: [{ ...call, onSuccess: [{ ...call, onSuccess: [local] }] }] }] }];
  if (name === 'action-sequence-duplicate-id') action.steps = [{ ...call, id: 'same' }, { ...call, id: 'same' }];
  if (name === 'action-sequence-sibling-result') action.steps = [{ ...call, id: 'first', onSuccess: [{ ...call, id: 'branch', returnResponse: true }] }, { ...call, data: { type: 'object', fields: { value: { type: 'read', from: { type: 'result', operation: 'branch', path: ['id'] }, as: 'string', missing: 'unavailable' } } } }];
  if (name === 'action-sequence-draft-operand') action.steps = [{ ...call, data: { type: 'object', fields: { value: { type: 'read', from: { type: 'draft', key: 'demo' }, as: 'string', missing: 'unavailable' } } } }];
  if (name === 'action-sequence-ok-and-fail') action.steps = [{ ...call, okWhen: { type: 'viewer', isAdmin: true }, failWhen: { type: 'viewer', isAdmin: true } }];
  if (name === 'action-sequence-result-without-response') action.steps = [{ ...call, failWhen: { type: 'viewer', isAdmin: true } }];
  if (name === 'action-sequence-idempotency-collision') action.steps = [{ ...call, idempotencyKey: 'same', data: { type: 'object', fields: { same: literal('value') } } }];
  if (name === 'action-sequence-nested') action.steps = [{ type: 'sequence', steps: [call] }];
  if (name === 'optimistic-targets-mixed-units') action.steps = [{ ...call, optimistic: [{ target: { type: 'local-state', stateId: 'demo' }, value: literal(true), revertMs: 100, revertAfterSeconds: 1 }] }];
  if (name === 'optimistic-targets-scalar-output') action.steps = [{ ...call, optimistic: [{ target: target('scalar'), op: 'remove', revertMs: 100 }] }];
  if (name === 'optimistic-targets-wrong-key-field') action.steps = [{ ...call, optimistic: [{ target: target('records', 'unknown'), op: 'remove', revertMs: 100 }] }];
  if (name === 'optimistic-targets-local-timer') action.steps = [{ ...call, optimistic: [{ target: { type: 'local-state', stateId: 'demo' }, value: literal(true), revertMs: 100 }] }];
  if (name === 'optimistic-targets-bad-path') action.steps = [{ ...call, optimistic: [{ target: { type: 'ha-entity', sourceId: 'source-entity', path: ['invalid'] }, value: literal(true), revertMs: 100 }] }];
  if (name === 'action-undo-rollback-after-call') action = { type: 'sequence', steps: [call], undo: { message: literal('Changed.'), rollback: true } };
  if (name === 'action-undo-sensitive-unconfirmed') action = { type: 'sequence', steps: [local], undo: { message: literal('Changed.'), action: { steps: [{ type: 'call-service', domain: 'lock', service: 'lock' }] } } };
  if (name === 'action-undo-sensitive-exempt') action = { type: 'sequence', steps: [local], undo: { message: literal('Changed.'), action: { steps: [{ type: 'call-service', domain: 'lock', service: 'lock', confirmation: { ...confirm, type: 'additional', title: 'Lock?', exemptUserIds: ['user'] } }] } } };
  if (name === 'action-undo-nested') action = { type: 'sequence', steps: [local], undo: { message: literal('Changed.'), action: { steps: [{ type: 'sequence', steps: [local] }] } } };
  if (name === 'action-undo-too-short') action = { type: 'sequence', steps: [local], undo: { message: literal('Changed.'), action: { steps: [] } } };
  const copy = envelope(action);
  if (name === 'optimistic-targets-scalar-output') copy.document.dataSources.push(pipeline('scalar', 'scalar'));
  if (name === 'optimistic-targets-wrong-key-field') copy.document.dataSources.push(pipeline('records', 'records'));
  if (name.endsWith('missing-capability')) { copy.document.navigation.chrome.groups[0].items[1].action = { type: 'sequence', steps: name.startsWith('optimistic') ? [{ ...call, optimistic: [{ target: { type: 'local-state', stateId: 'demo' }, value: literal(true) }] }] : [local], ...(name.startsWith('action-undo') ? { undo: { message: literal('Changed.'), rollback: true } } : {}) }; copy.capabilities = compileCompositionDocument(copy.document).capabilities.filter((entry: string) => entry !== (name.startsWith('optimistic') ? capability('optimistic-targets') : name.startsWith('action-undo') ? capability('action-undo') : capability('action-sequence'))); }
  const file = `reject/${name}.json`; previous.add(file); write(file, copy);
  let found: any = { code: 'limit_exceeded', pointer: '/document/navigation/chrome/groups/0/items/1/action/steps' };
  try { decodeCompositionPublication(Buffer.from(JSON.stringify(copy))); } catch (error) { if (error instanceof CompositionValidationError) { const first = error.issues[0]; found = { code: first.code, pointer: first.pointer, ...(first.capability ? { capability: first.capability } : {}) }; } }
  index.cases.push({ file, outcome: 'reject', note: `Generic ${name}.`, issue: found });
}
index.cases = index.cases.filter((entry: { file: string }, i: number, list: { file: string }[]) => !previous.has(entry.file) || list.findIndex(item => item.file === entry.file) === i);
const newCases = index.cases.filter((entry: { file: string }) => previous.has(entry.file));
index.cases = index.cases.filter((entry: { file: string }) => !previous.has(entry.file));
index.cases.splice(insertion < 0 ? index.cases.length : insertion, 0, ...newCases);
write('index.json', index);
const capabilities = read('capabilities.json') as string[];
for (const name of ['action-sequence', 'optimistic-targets', 'action-undo']) if (!capabilities.includes(capability(name))) capabilities.push(capability(name));
write('capabilities.json', capabilities.sort());
const cases = ['order', 'skip', 'halt', 'on-error-continue', 'on-error-halt', 'fail-when', 'ok-when', 'choose-branch', 'confirm-cancel', 'double-tap-ignored', 'multi-disc-distinct-controls', 'latest-wins', 'legacy-slow-reply', 'retry-not-sent', 'no-retry-after-timeout', 'retry-safe-same-uuid', 'revision-superseded', 'response-envelope', 'form-reopen-ensure', 'optimistic-legacy-seconds', 'optimistic-fails-on-timeout', 'optimistic-silent-revert', 'optimistic-reject-immediate', 'optimistic-stale-failure', 'optimistic-two-sites-one-entity', 'optimistic-attribute', 'optimistic-clear-on-confirmation', 'optimistic-clear-on-live-change', 'optimistic-equal-value-no-layer', 'optimistic-pipeline-patch', 'optimistic-pipeline-insert', 'optimistic-pipeline-remove', 'optimistic-local-commit', 'optimistic-local-rollback', 'undo-action', 'undo-rollback', 'undo-rollback-changed-since', 'undo-expires', 'undo-paused', 'undo-replaced', 'undo-unresolvable-hidden', 'undo-confirm-reject', 'undo-confirm-accept', 'optimistic-attribute-retained', 'optimistic-pipeline-retained', 'optimistic-pipeline-nonmatching', 'optimistic-local-fail-when', 'optimistic-local-ok-when', 'undo-originating-result', 'undo-rollback-control-isolation', 'refresh-timeout'];
for (const name of cases) {
  const step = (id: string, extra = {}) => ({ ...call, id, ...extra });
  let steps: any[] = [step('first')];
  const events: ActionEvaluationCase['events'] = [{ start: true }, { settle: 'first' }];
  let undo: any;
  if (name === 'order') { steps = [step('first'), step('second')]; events.push({ settle: 'second' }); }
  if (name === 'skip') { steps = [step('first', { when: { type: 'compare', op: 'eq', left: literal(1), right: literal(2) } }), step('second')]; events.splice(0, 2, { start: true }, { settle: 'second' }); }
  if (name === 'halt') { steps = [step('first'), step('second')]; events.splice(1, 1, { settle: 'first', error: 'rejected' }); }
  if (name === 'on-error-continue' || name === 'on-error-halt') { steps = [step('first', { onError: { steps: [step('recover')], then: name === 'on-error-halt' ? 'halt' : 'continue' } }), step('second')]; events.splice(1, 1, { settle: 'first', error: 'rejected' }, { settle: 'recover' }); if (name === 'on-error-continue') events.push({ settle: 'second' }); }
  if (name === 'fail-when' || name === 'ok-when') { steps = [step('first', { returnResponse: true, [name === 'fail-when' ? 'failWhen' : 'okWhen']: { type: 'compare', op: 'eq', left: literal(1), right: literal(name === 'fail-when' ? 1 : 2) } })]; }
  if (name === 'choose-branch') { steps = [{ type: 'choose-sheet', id: 'choice', title: 'Choose', cancelLabel: 'Cancel', options: [{ id: 'first', label: 'First', steps: [step('selected')] }, { id: 'second', label: 'Second' }] }]; events.splice(0, 2, { choose: 'first' }, { start: true }, { settle: 'selected' }); }
  if (name === 'confirm-cancel') { steps = [confirm, step('second')]; events.splice(0, 2, { confirm: false }, { start: true }); }
  if (name === 'revision-superseded') { steps = [confirm, step('second')]; events.splice(0, 2, { start: true }, { revision: 1, confirm: true }); }
  if (name === 'response-envelope') { steps = [step('response', { returnResponse: true })]; events.splice(0, 2, { call: 'response' }, { settle: 'response', unwrap: true, response: { context: {}, response: { service_response: { id: 42 } } } }, { call: 'response' }, { settle: 'response', unwrap: true, response: { context: {} } }, { call: 'response' }, { settle: 'response', unwrap: true, response: { context: {}, response: null } }); }
  if (name === 'retry-not-sent') { steps = [step('first', { retry: { attempts: 1, delayMs: 0 } })]; events.splice(1, 1, { settle: 'first', error: 'not-sent' }, { settle: 'first' }); }
  if (name === 'no-retry-after-timeout') { steps = [step('first', { retry: { attempts: 1, delayMs: 0 }, timeoutSeconds: 1 })]; events.splice(1, 1, { tick: 1000 }); }
  if (name === 'retry-safe-same-uuid') { steps = [step('first', { retrySafe: true, idempotencyKey: 'key', timeoutSeconds: 1 })]; events.splice(1, 1, { settle: 'first', error: 'transport' }, { settle: 'first' }); }
  if (name.startsWith('optimistic-')) {
    const entity = (value = 'on', extra = {}) => ({ target: { type: 'ha-entity', sourceId: 'source', path: ['state'] }, value: literal(value), revertMs: 1000, ...extra });
    let entry: any = entity();
    if (name === 'optimistic-legacy-seconds') entry = { sourceId: 'source', value: 'on', revertAfterSeconds: 1, failsOnTimeout: false };
    if (name === 'optimistic-fails-on-timeout') entry = entity('on', { failsOnTimeout: true });
    if (name === 'optimistic-silent-revert') entry = entity('on', { failsOnTimeout: false });
    if (name === 'optimistic-attribute') entry = { ...entity('warm'), target: { type: 'ha-entity', sourceId: 'source', path: ['attributes', 'color'] } };
    if (name === 'optimistic-clear-on-confirmation') entry = { ...entity('on', { clearOn: 'confirmation' }), target: { type: 'ha-entity', sourceId: fixtureEntity, path: ['state'] } };
    if (name === 'optimistic-clear-on-live-change') entry = { ...entity('on', { clearOn: 'liveChange' }), target: { type: 'ha-entity', sourceId: fixtureEntity, path: ['state'] } };
    if (name === 'optimistic-equal-value-no-layer') entry = entity('off');
    if (name === 'optimistic-local-commit' || name === 'optimistic-local-rollback') entry = { target: { type: 'local-state', stateId: 'demo' }, value: literal(true) };
    if (name.startsWith('optimistic-pipeline-')) {
      const key = { field: 'id', value: literal(name.endsWith('insert') ? 'two' : 'one') };
      entry = { target: { type: 'pipeline-item', sourceId: 'pipeline', key }, revertMs: 1000, ...(name.endsWith('patch') ? { op: 'patch', fields: { text: literal('new') } } : name.endsWith('insert') ? { op: 'insert', item: { type: 'object', fields: { id: literal('two'), text: literal('new') } }, at: 'end' } : { op: 'remove' }) };
    }
    steps = [step('first', { optimistic: [entry] })];
    if (name.startsWith('optimistic-pipeline-')) { steps = [{ type: 'show', optimistic: [entry] }]; events.splice(1, 1); }
    if (name === 'optimistic-legacy-seconds' || name === 'optimistic-silent-revert') events.splice(1, 1, { tick: 1000 });
    if (name === 'optimistic-fails-on-timeout') events.splice(1, 1, { tick: 1000 });
    if (name === 'optimistic-reject-immediate') events.splice(1, 1, { settle: 'first', error: 'rejected' });
    if (name === 'optimistic-clear-on-confirmation' || name === 'optimistic-clear-on-live-change') events.splice(1, 1, { live: { id: fixtureEntity, path: ['state'], value: name.endsWith('live-change') ? 'unknown' : 'on' } });
    if (name === 'optimistic-local-rollback') {
      steps = [{ type: 'show', optimistic: [entry] }];
      undo = { message: literal('Changed.'), rollback: true };
      events.splice(1, 1, { undo: true });
    }
  }
  if (name.startsWith('undo-')) {
    if (name === 'undo-action') undo = { message: literal('Changed.'), action: { steps: [step('undo')] } };
    else undo = { message: literal('Changed.'), rollback: true };
    if (name === 'undo-action') events.push({ undo: true }, { settle: 'undo' });
    if (name === 'undo-rollback' || name === 'undo-rollback-changed-since') { steps = [local]; events.splice(1, 1); if (name === 'undo-rollback-changed-since') events.push({ local: { id: 'demo', value: 'changed' } }); events.push({ undo: true }); }
    if (name === 'undo-unresolvable-hidden') undo.message = { type: 'read', from: { type: 'source', sourceId: 'missing', path: ['state'] }, as: 'string', missing: 'unavailable' };
  }
  let calls: Call[] | undefined;
  if (['double-tap-ignored', 'multi-disc-distinct-controls', 'latest-wins', 'legacy-slow-reply'].includes(name)) {
    calls = [{ id: 'first', domain: 'script', service: 'demo_action', data: {}, response: false }];
    events.splice(0, events.length, { call: 'first' });
    if (name === 'double-tap-ignored') events.push({ call: 'first' });
    if (name === 'multi-disc-distinct-controls') events.push({ call: { id: 'first', controlKey: 'tile/stop', visualSite: 'tile' } }, { settle: 'first' }, { settle: 'first' });
    if (name === 'latest-wins') events.push({ call: { id: 'first', policy: 'latest' } }, { settle: 'first' }, { settle: 'first' });
    if (name === 'legacy-slow-reply') events.push({ tick: 10_000, expect: { state: 'running', sent: ['first'], sending: true } }, { tick: 5_001, expect: { state: 'running', sent: ['first'], sending: false } }, { settle: 'first', expect: { state: 'succeeded', sending: false } });
    if (name === 'multi-disc-distinct-controls') events[0] = { call: { id: 'first', controlKey: 'tile/open', visualSite: 'tile' } };
    if (name === 'latest-wins') events[0] = { call: { id: 'first', policy: 'latest' } };
  }
  if (name === 'response-envelope') calls = [{ id: 'response', domain: 'script', service: 'demo_action', data: {}, response: true }];
  const entry: ActionEvaluationCase = { format: 1, name: `action-engine-${name}`, subject: { kind: name.split('-')[0], steps, ...(undo ? { undo } : {}), ...(calls ? { calls } : {}), ...(name.includes('local-') || name.includes('undo-rollback') ? { observeLocal: true } : {}) }, events, expected: { state: 'succeeded' } };
  if (name === 'optimistic-clear-on-confirmation' || name === 'optimistic-clear-on-live-change') entry.subject.initial = { live: [{ id: fixtureEntity, path: ['state'], value: 'off' }] };
  if (name === 'response-envelope') { entry.subject.observeResults = true; entry.expected = { state: 'succeeded', sent: ['response', 'response', 'response'], results: [{ id: 42 }, null, null] }; }
  if (name === 'legacy-slow-reply') { entry.subject.observeSending = true; entry.expected = { state: 'succeeded', sent: ['first'], sending: false }; }
  if (name === 'form-reopen-ensure') {
    const operation = (id: string) => ({ id, kind: 'response' as const, service: `fixture.${id}`, data: [], timeoutSeconds: 5, mode: 'blocking' as const, failureText: literal('Failed') });
    entry.subject.form = { draft: [{ key: 'title', kind: 'text' }], operations: [operation('ensure'), operation('save')], steps: [{ id: 'details', groups: [{ id: 'main', fields: [{ key: 'title', label: 'Title', control: 'text' }] }], primary: { label: literal('Save'), do: [{ type: 'submit' }] } }], submit: { operation: 'save', ensure: ['ensure'], done: { mode: 'confirm', title: literal('Done') } } };
    entry.events = [{ openForm: true }, { press: 'primary', expect: { sent: ['ensure'], state: 'running' } }, { settle: 'ensure', expect: { sent: ['ensure', 'save'] } }, { settle: 'save', expect: { state: 'succeeded' } }, { closeForm: true }, { openForm: true }, { press: 'primary', expect: { sent: ['ensure', 'save', 'ensure'], state: 'running' } }, { settle: 'ensure', expect: { sent: ['ensure', 'save', 'ensure', 'save'] } }, { settle: 'save', expect: { state: 'succeeded' } }];
    entry.expected = { state: 'succeeded', sent: ['ensure', 'save', 'ensure', 'save'], form: 'details' };
  }
  const sensitive = { type: 'additional', style: 'alert', title: 'Unlock?', confirmLabel: 'Unlock', cancelLabel: 'Cancel', destructive: true };
  if (name === 'undo-confirm-reject' || name === 'undo-confirm-accept') {
    entry.subject.steps = [step('first')];
    entry.subject.undo = { message: literal('Changed.'), action: { steps: [{ type: 'call-service', id: 'unlock', domain: 'lock', service: 'unlock', confirmation: sensitive as any }] } };
    entry.subject.observePrompts = true;
    entry.events = [{ start: true }, { settle: 'first', expect: { toast: true } }, { undo: true, expect: { prompts: ['unlock'], sent: ['first'] } }, { confirm: name === 'undo-confirm-accept', expect: { sent: name === 'undo-confirm-accept' ? ['first', 'unlock'] : ['first'] } }];
    if (name === 'undo-confirm-accept') entry.events.push({ settle: 'unlock' });
    entry.expected = { state: 'succeeded', sent: name === 'undo-confirm-accept' ? ['first', 'unlock'] : ['first'], toast: true, prompts: ['unlock'], ...(name === 'undo-confirm-reject' ? { failure: "Couldn't undo." } : {}) };
  }
  if (name === 'optimistic-attribute-retained') {
    const target = { type: 'ha-entity', sourceId: fixtureEntity, path: ['attributes', 'brightness'] };
    entry.subject.initial = { live: [{ id: fixtureEntity, path: target.path, value: 10 }] };
    entry.subject.read = { id: fixtureEntity, path: target.path };
    entry.subject.observePending = true;
    entry.subject.steps = [step('first', { optimistic: [{ target, value: literal(100), revertMs: 1000, clearOn: 'confirmation' }] })] as any;
    entry.events = [{ start: true, expect: { entity: 100, pending: true } }, { settle: 'first', expect: { entity: 100, pending: true } }, { live: { id: fixtureEntity, path: target.path, value: 50 }, expect: { entity: 100, pending: true } }, { live: { id: fixtureEntity, path: target.path, value: 100 }, expect: { entity: null, pending: false } }];
    entry.expected = { state: 'succeeded', sent: ['first'], pending: false, entity: null };
  }
  if (name === 'optimistic-pipeline-retained' || name === 'optimistic-pipeline-nonmatching') {
    const patch = { target: { type: 'pipeline-item', sourceId: 'pipeline', key: { field: 'id', value: literal('one') } }, revertMs: 1000, clearOn: name.endsWith('nonmatching') ? 'confirmation' : 'liveChange', op: 'patch', fields: { text: literal('new') } };
    entry.subject.steps = [step('first', { optimistic: [patch] })] as any;
    entry.subject.observeProjected = true;
    entry.subject.observePending = true;
    entry.events = [{ start: true }, { settle: 'first', expect: { pending: true, projected: [{ id: 'one', text: 'new' }] } }];
    if (name.endsWith('nonmatching')) entry.events.push({ publish: { source: 'pipeline', rows: [{ id: 'one', text: 'old' }] }, expect: { pending: true, projected: [{ id: 'one', text: 'new' }] } }, { publish: { source: 'pipeline', rows: [{ id: 'one', text: 'new' }] }, expect: { pending: false } });
    else entry.events.push({ publish: { source: 'pipeline', rows: [{ id: 'one', text: 'old' }] }, expect: { pending: false } });
    entry.expected = { state: 'succeeded', sent: ['first'], pending: false, projected: [{ id: 'one', text: name.endsWith('nonmatching') ? 'new' : 'old' }] };
  }
  if (name === 'optimistic-local-fail-when' || name === 'optimistic-local-ok-when') {
    entry.subject.steps = [step('first', { returnResponse: true, [name.endsWith('fail-when') ? 'failWhen' : 'okWhen']: { type: 'compare', op: 'eq', left: literal(1), right: literal(name.endsWith('fail-when') ? 1 : 2) }, optimistic: [{ target: { type: 'local-state', stateId: 'demo' }, value: literal(true) }] })] as any;
    entry.subject.observeLocal = true;
    entry.events = [{ start: true }, { settle: 'first', response: { value: 1 } }];
    entry.expected = { state: 'failed', sent: ['first'], local: false, failed: true, failure: "Couldn't complete the action." };
  }
  if (name === 'undo-originating-result') {
    entry.subject.steps = [step('first', { returnResponse: true })] as any;
    entry.subject.undo = { message: literal('Changed.'), action: { steps: [step('undo', { data: { type: 'object', fields: { value: { type: 'read', from: { type: 'result', operation: 'first', path: ['id'] }, as: 'number', missing: 'unavailable' } } } })] } } as any;
    entry.subject.observeRequests = true;
    entry.events = [{ start: true }, { settle: 'first', response: { id: 42 }, expect: { toast: true } }, { undo: true, expect: { sent: ['first', 'undo'] } }, { settle: 'undo' }];
    entry.expected = { state: 'succeeded', sent: ['first', 'undo'], toast: true, requests: [{ id: 'first', data: {} }, { id: 'undo', data: { value: 42 } }] };
  }
  if (name === 'undo-rollback-control-isolation') {
    const action = (stateId: string) => ({ type: 'set-local' as const, stateId, value: { type: 'boolean' as const, value: true } });
    const rollback = { message: literal('Changed.'), rollback: true as const };
    delete entry.subject.observeLocal;
    entry.subject.site = 'site';
    entry.subject.steps = [action('a')];
    entry.subject.undo = rollback;
    entry.subject.initial = { local: { a: false, b: false } };
    entry.subject.observeLocals = ['a', 'b'];
    entry.subject.sequences = {
      first: { controlKey: 'first', visualSite: 'site', steps: [action('a')], undo: rollback },
      second: { controlKey: 'second', visualSite: 'site', steps: [action('b')], undo: rollback },
    };
    entry.events = [
      { start: true, sequence: 'first', expect: { state: 'succeeded', locals: { a: true, b: false }, toast: true } },
      { start: true, sequence: 'second', expect: { state: 'succeeded', locals: { a: true, b: true }, toast: true } },
      { undo: true, expect: { state: 'succeeded', locals: { a: true, b: false } } },
    ];
    entry.expected = { state: 'succeeded', locals: { a: true, b: false }, toast: true };
  }
  if (name === 'refresh-timeout') {
    entry.subject.refresh = 'hang';
    entry.subject.steps = [
      { type: 'refresh', id: 'explicit', target: { sourceId: 'rows' }, timeoutSeconds: 1 },
      step('after-explicit'),
      { type: 'refresh', id: 'default', target: { sourceId: 'rows' } },
      step('after-default'),
    ];
    entry.events = [
      { start: true, expect: { state: 'running', sent: [] } },
      { tick: 999, expect: { state: 'running', sent: [] } },
      { tick: 1, expect: { state: 'running', sent: ['after-explicit'] } },
      { settle: 'after-explicit', expect: { state: 'running', sent: ['after-explicit'] } },
      { tick: 9999, expect: { state: 'running', sent: ['after-explicit'] } },
      { tick: 1, expect: { state: 'running', sent: ['after-explicit', 'after-default'] } },
      { settle: 'after-default', expect: { state: 'succeeded', sent: ['after-explicit', 'after-default'] } },
    ];
    entry.expected = { state: 'succeeded', sent: ['after-explicit', 'after-default'] };
  }
  if (!['response-envelope', 'legacy-slow-reply', 'form-reopen-ensure', 'undo-confirm-reject', 'undo-confirm-accept', 'optimistic-attribute-retained', 'optimistic-pipeline-retained', 'optimistic-pipeline-nonmatching', 'optimistic-local-fail-when', 'optimistic-local-ok-when', 'undo-originating-result', 'undo-rollback-control-isolation', 'refresh-timeout'].includes(name)) entry.expected = await runActionEvaluation(entry);
  else if (!isDeepStrictEqual(await runActionEvaluation(entry), entry.expected)) throw new Error(`${name}: evaluation mismatch: ${JSON.stringify(await runActionEvaluation(entry))}`);
  write(`evaluation/action-engine-${name}.json`, entry);
}
