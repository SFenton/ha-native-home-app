// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { clearHttpCapture, localSample } from '../src/workspace2/connections/api';
import { createEnvironment } from '../src/preview2/projections';
import { evaluateOperand, unavailable, value } from '../src/preview2/evaluate';
import { heldResponse, type PipelineSource } from '../src/shared/composition/pipeline';
import type { Shape } from '../src/shared/composition/pipeline';
import { flowData } from '../src/workspace2/data/samples';

const requestId = 'preview-http-parity';
const items = [{ title: 'Example item' }, { title: 'Another item' }];
const response = { items };
const item: Shape = { kind: 'object', fields: { title: { shape: { kind: 'string' } } } };
const shape: Shape = { kind: 'object', fields: { items: { shape: { kind: 'array', of: item } } } };
const source = (id: string, output: PipelineSource['inputs']['output'], steps: PipelineSource['inputs']['steps'] = []): PipelineSource => ({
  id, kind: 'model', model: 'pipeline@1', inputs: {
    title: id, parameters: [], request: { type: 'http-request', requestId, params: {}, timeoutSeconds: 10, responseShape: shape }, steps, output,
    schema: output.kind === 'records' ? { kind: 'array', of: item } : shape,
  },
});
const record = source('http-demo', { kind: 'record' });
const list = source('http-list', { kind: 'records', max: 100 }, [{ id: 'items', op: 'get', path: ['items'] }]);
const document = { dataSources: [record, list] };
const context = { clock: { now: '2026-11-12T09:41:00', utcOffsetMinutes: 0 } };

afterEach(() => { clearHttpCapture(requestId); });

describe('HTTP samples in generic Studio preview evaluation', () => {
  it('reads scalar fields through array indexes and dotted paths from the saved request sample', () => {
    expect(heldResponse(record.inputs.request, () => undefined)).toBeUndefined();
    expect(createEnvironment(document, {}).read('http-demo', ['items', '0', 'title'])).toEqual(unavailable);
    localSample(requestId, response);
    expect(heldResponse(record.inputs.request, () => undefined)).toEqual(response);
    const env = createEnvironment(document, {});
    expect(evaluateOperand({ type: 'read', from: { type: 'source', sourceId: 'http-demo', path: ['items', '0', 'title'] }, as: 'string', missing: 'unavailable' }, env)).toEqual(value('Example item'));
    expect(env.read('http-demo', ['items.0.title'])).toEqual(value('Example item'));
    expect(env.read('http-demo', ['items', '1', 'title'])).toEqual(value('Another item'));
    expect(env.read('http-demo', ['items', '2', 'title'])).toEqual(unavailable);
    expect(env.read('http-demo', ['items', '-1', 'title'])).toEqual(unavailable);
    expect(env.read('http-demo', ['items', 'length'])).toEqual(unavailable);
  });

  it('reads a list and evaluates a records flow for a repeat from the same saved HTTP request', () => {
    localSample(requestId, response);
    const env = createEnvironment(document, {});
    expect(env.read('http-demo', ['items'])).toEqual(value(items));
    expect(env.read('http-list', ['0', 'title'])).toEqual(value('Example item'));
    expect(env.read('http-list', ['1', 'title'])).toEqual(value('Another item'));
    const data = flowData(list.inputs, { context });
    expect(data.source).toBe('sample');
    expect(data.result).toMatchObject({ status: 'ok', output: items });
    expect(data.items).toBe(2);
    clearHttpCapture(requestId);
    expect(env.read('http-demo', ['items'])).toEqual(unavailable);
    expect(env.read('http-list', ['0', 'title'])).toEqual(unavailable);
    expect(flowData(list.inputs, { context }).source).toBe('demo');
  });

  it('distinguishes a saved JSON null from no sample', () => {
    localSample(requestId, null);
    expect(heldResponse(record.inputs.request, () => undefined)).toBeNull();
    expect(createEnvironment(document, {}).read('http-demo', ['items'])).toEqual(unavailable);
  });
});
