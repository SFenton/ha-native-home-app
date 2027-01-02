// @vitest-environment jsdom
import { createElement, memo } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { clearHttpCapture, localSample } from '../src/workspace2/connections/api';
import { createEnvironment, emptyOverlay } from '../src/preview2/projections';
import { evaluateOperand, unavailable, value } from '../src/preview2/evaluate';
import { heldResponse, type PipelineSource } from '../src/shared/composition/pipeline';
import type { Shape } from '../src/shared/composition/pipeline';
import type { CompositionDocument } from '../src/shared/composition/schema';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { LiveHouse } from '../src/preview2/live-house';
import home from '../src/preview2/fixtures/home-domains.json';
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
const context = { clock: { now: '2026-11-12T09:41:00', utcOffsetMinutes: 0, timeZone: 'UTC' } };

afterEach(() => { cleanup(); clearHttpCapture(requestId); });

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

  it.each([false, true])('updates mounted scalar text when a sample is saved, replaced or cleared without rerendering the parent (live: %s)', withLive => {
    const base = home.document as unknown as CompositionDocument, page = base.pages[0];
    const live = new LiveHouse();
    live.applySnapshot([]);
    const preview: CompositionDocument = {
      ...base, dataSources: [record], modals: [], navigation: { ...base.navigation, tabs: [], initialPageId: page.id, initialTabId: null },
      pages: [{ ...page, components: [{ id: 'http-title', title: 'HTTP title', type: 'text', layout: { span: 1 }, props: {
        value: { type: 'read', from: { type: 'source', sourceId: 'http-demo', path: ['items', '0', 'title'] }, as: 'string', missing: 'unavailable' },
        style: 'body', unavailableText: 'No HTTP sample',
      } }] }],
    };
    const stage = createElement(Preview2, { document: preview, mode: 'use', surface: { kind: 'page', id: page.id }, onSurfaceChange: () => {}, onSelect: () => {}, window: previewWindows[0], bezel: false, house: { states: new Map() }, live: withLive ? live : undefined, overlay: emptyOverlay, onOverlayChange: () => {} });
    const Parent = memo(() => stage);
    render(createElement(Parent));
    expect(screen.getByText('No HTTP sample')).toBeTruthy();
    act(() => { localSample(requestId, response); });
    expect(screen.getByText('Example item')).toBeTruthy();
    act(() => { localSample(requestId, { items: [{ title: 'Replacement item' }] }); });
    expect(screen.getByText('Replacement item')).toBeTruthy();
    expect(screen.queryByText('Example item')).toBeNull();
    act(() => { clearHttpCapture(requestId); });
    expect(screen.getByText('No HTTP sample')).toBeTruthy();
    expect(screen.queryByText('Replacement item')).toBeNull();
  });
});
