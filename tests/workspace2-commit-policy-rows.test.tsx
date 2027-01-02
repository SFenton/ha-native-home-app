// @vitest-environment jsdom
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import type { CompositionDocument } from '../src/shared/composition/schema';
import type { CommitPolicy } from '../src/shared/composition/continuous-commit';
import type { TileSwipe } from '../src/shared/composition/tile-swipe';
import { commitChecks } from '../src/workspace2/commit-checks';
import { commitPreset, recommendedCommit } from '../src/workspace2/commit-presets';
import { CommitPolicyRows } from '../src/workspace2/editors/CommitPolicyRows';
import { RowsProvider } from '../src/workspace2/rows';
import { runChecks } from '../src/workspace2/checks';
import { presetSwipe } from '../src/workspace2/layout/swipe-presets';
import { compositionWarnings } from '../src/shared/composition/lints';
import home from '../src/preview2/fixtures/home-domains.json';
import { buildDocumentIndex } from '../src/preview2/model';
import { replaceAt, valueAt } from '../src/composition-editor';

afterEach(cleanup);
describe('Studio continuous commit policy', () => {
  it('offers domain presets and blocks known doors without blocking offline covers', () => {
    expect(commitPreset('volume')).toEqual({ mode: 'live', intervalMs: 200 });
    expect(recommendedCommit('group')).toEqual({ mode: 'live', intervalMs: 1000, minDelta: 10 });
    expect(recommendedCommit('cover')).toEqual({ mode: 'settle', quietMs: 800 });
    expect(commitChecks({ policy: { mode: 'live', intervalMs: 300 }, domain: 'cover', service: 'set_cover_position' })[0].tone).toBe('warning');
    expect(commitChecks({ policy: { mode: 'live', intervalMs: 300 }, domain: 'cover', service: 'set_cover_position', facts: { deviceClass: 'garage' } })[0].tone).toBe('error');
    expect(commitChecks({ policy: 'release', domain: 'cover', service: 'set_cover_position', facts: { deviceClass: 'door' } })).toEqual([]);
    const call = { type: 'call-service', domain: 'cover', service: 'set_cover_position' };
    const warning = (commit: string, slot?: boolean) => compositionWarnings({ type: 'state-tile', props: { swipe: { axis: 'horizontal', commit, ...(slot ? { onRelease: call } : { action: call }) } } }).some(item => item.message.includes('confirmation'));
    expect(warning('release')).toBe(false);
    expect(warning('release', true)).toBe(false);
    expect(warning('live')).toBe(false);
  });
  it('authors the volume range and preset and blocks publishing a live door swipe', () => {
    expect(presetSwipe('volume', 'media_player.demo', 'source')).toMatchObject({ range: { min: 0, max: 1, step: .05 }, commit: { mode: 'live', intervalMs: 200 } });
    const doc = structuredClone(home.document) as unknown as CompositionDocument;
    const target = [...buildDocumentIndex(doc).entries.values()].find(entry => entry.node?.type === 'state-tile')!.path;
    const swipe = { ...presetSwipe('cover-position', 'cover.demo', 'source'), commit: { mode: 'live', intervalMs: 300 } };
    const source = { id: 'source', kind: 'ha-entity', entityId: { type: 'literal', value: 'cover.demo' } };
    const next = replaceAt({ ...doc, dataSources: [...doc.dataSources, source] } as CompositionDocument, [...target, 'props', 'swipe'], swipe);
    const house = { states: new Map([['cover.demo', { entityId: 'cover.demo', name: 'Door', state: 'closed', deviceClass: 'door' }]]) };
    expect(runChecks(next, house).problems.some(problem => problem.sentence.includes('door can open'))).toBe(true);
    const mixedSwipe = { ...swipe, action: { ...swipe.action!, target: { entity_id: { type: 'literal', value: ['cover.demo_shade', 'cover.demo_garage'] } } } };
    const mixedDoc = replaceAt({ ...doc, dataSources: [...doc.dataSources, source] } as CompositionDocument, [...target, 'props', 'swipe'], mixedSwipe);
    const mixedHouse = { states: new Map([
      ['cover.demo_shade', { entityId: 'cover.demo_shade', name: 'Shade', state: 'open', deviceClass: 'shade' }],
      ['cover.demo_garage', { entityId: 'cover.demo_garage', name: 'Garage', state: 'closed', deviceClass: 'garage' }],
    ]) };
    expect(runChecks(mixedDoc, mixedHouse).problems.some(problem => problem.sentence.includes('door can open'))).toBe(true);
    const dragDoorSwipe = {
      ...swipe,
      action: undefined,
      onDragChange: {
        type: 'conditional',
        cases: [{ when: { type: 'viewer', isAdmin: true }, then: { type: 'call-service', domain: 'cover', service: 'set_cover_position', target: { entity_id: { type: 'literal', value: 'cover.demo_garage' } } } }],
        otherwise: { type: 'none' },
      },
    };
    const dragDoorDoc = replaceAt({ ...doc, dataSources: [...doc.dataSources, source] } as CompositionDocument, [...target, 'props', 'swipe'], dragDoorSwipe);
    expect(runChecks(dragDoorDoc, mixedHouse).problems.some(problem => problem.sentence.includes('door can open'))).toBe(true);
  });
  it('authors boolean and string local-state values in event slots', () => {
    const base = structuredClone(home.document) as unknown as CompositionDocument;
    const doc: CompositionDocument = {
      ...base,
      localState: [
        { id: 'dragging', type: 'boolean', initial: false },
        { id: 'label', type: 'string', initial: 'idle', maxLength: 32 },
      ],
    };
    const path = [...buildDocumentIndex(doc).entries.values()].find(entry => entry.node?.type === 'state-tile')!.path;
    let latest = doc;
    function Editor() {
      const [document, setDocument] = useState(doc);
      latest = document;
      return <RowsProvider value={{ document, onChange: setDocument, onError: () => {} }}><CommitPolicyRows site="slider" path={path}/></RowsProvider>;
    }
    const view = render(<Editor/>);
    const section = view.container.querySelector('[data-field-path$="/onRelease"]') as HTMLElement;
    const scope = within(section);
    fireEvent.click(section.querySelector('button')!);
    fireEvent.change(scope.getByLabelText('Action'), { target: { value: 'set-local' } });
    const boolSelect = scope.getByLabelText('Fixed value') as HTMLSelectElement;
    fireEvent.change(boolSelect, { target: { value: 'true' } });
    expect(boolSelect.value).toBe('true');
    expect(JSON.stringify(latest)).toContain('"stateId":"dragging","value":{"type":"boolean","value":true}');
    fireEvent.change(scope.getByLabelText('State'), { target: { value: 'label' } });
    const input = scope.getByLabelText('Fixed value') as HTMLInputElement;
    expect(input.value).toBe('idle');
    fireEvent.change(input, { target: { value: 'done' } });
    fireEvent.blur(input);
    expect(JSON.stringify(latest)).toContain('"stateId":"label","value":{"type":"string","value":"done"}');
  });
  it('uses segmented Sends and Pace, and reveals wait for When Paused', () => {
    const doc = structuredClone(home.document) as unknown as CompositionDocument;
    const path = [...buildDocumentIndex(doc).entries.values()].find(entry => entry.node?.type === 'state-tile')!.path;
    function Editor() {
      const [document, setDocument] = useState(doc);
      return <RowsProvider value={{ document, onChange: setDocument, onError: () => {} }}><CommitPolicyRows site="slider" path={path}/></RowsProvider>;
    }
    const view = render(<Editor/>);
    expect(view.getByRole('group', { name: 'Sends' })).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: 'While Dragging' }));
    expect(view.getByRole('group', { name: 'Pace' })).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: 'When Paused' }));
    expect(view.queryByRole('group', { name: 'Pace' })).toBeNull();
    expect(view.getByLabelText('Wait')).toBeTruthy();
  });
  it('keeps Matched fade coupled for Sends, Pace, Interval and Wait in single changes', () => {
    const doc = structuredClone(home.document) as unknown as CompositionDocument;
    const path = [...buildDocumentIndex(doc).entries.values()].find(entry => entry.node?.type === 'state-tile')!.path;
    const swipePath = [...path, 'props', 'swipe'];
    const call = { type: 'call-service' as const, domain: 'light', service: 'turn_on', target: { entity_id: { type: 'literal' as const, value: 'light.demo' } }, data: { type: 'object' as const, fields: { brightness_pct: { type: 'control' as const }, transition: { type: 'literal' as const, value: 0.5 } } } };
    const initial = replaceAt(doc, swipePath, { ...presetSwipe('brightness', 'light.demo', 'source'), action: call });
    const change = vi.fn();
    function Editor() {
      const [document, setDocument] = useState(initial);
      return <RowsProvider value={{ document, onChange: next => { change(next); setDocument(next); }, onError: () => {} }}><CommitPolicyRows site="swipe" path={swipePath}/></RowsProvider>;
    }
    const view = render(<Editor/>);
    const swipe = () => valueAt(change.mock.lastCall![0], swipePath) as TileSwipe;
    expect(view.getByRole('button', { name: 'Matched (0.5s)' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(view.getByRole('button', { name: 'While Dragging' }));
    expect(change).toHaveBeenCalledTimes(1);
    expect(swipe().commit).toEqual({ mode: 'live', intervalMs: 500, minDelta: 5 });
    expect(swipe().action?.data).toMatchObject({ fields: { brightness_pct: { type: 'control' }, transition: { type: 'literal', value: 0.6 } } });
    expect(view.getByTestId('commit-summary').textContent).toContain('Each change fades over 0.6s.');
    fireEvent.click(view.getByRole('button', { name: 'Gentle' }));
    expect(change).toHaveBeenCalledTimes(2);
    expect(swipe().action?.data).toMatchObject({ fields: { transition: { type: 'literal', value: 1.1 } } });
    fireEvent.click(within(view.getByRole('group', { name: 'Pace' })).getByRole('button', { name: 'Custom…' }));
    fireEvent.change(view.getByLabelText('Interval'), { target: { value: '600' } });
    expect(change).toHaveBeenCalledTimes(3);
    expect(swipe().action?.data).toMatchObject({ fields: { transition: { type: 'literal', value: 0.7 } } });
    fireEvent.click(view.getByRole('button', { name: 'When Paused' }));
    expect(change).toHaveBeenCalledTimes(4);
    expect(swipe().action?.data).toMatchObject({ fields: { transition: { type: 'literal', value: 0.8 } } });
    fireEvent.change(view.getByLabelText('Wait'), { target: { value: '650' } });
    expect(change).toHaveBeenCalledTimes(5);
    expect(swipe().action?.data).toMatchObject({ fields: { transition: { type: 'literal', value: 0.7 } } });
    expect(view.queryByRole('note')).toBeNull();
  });
  it('preserves siblings and expressions and hides parent settings while following', () => {
    const doc = structuredClone(home.document) as unknown as CompositionDocument;
    const path = [...buildDocumentIndex(doc).entries.values()].find(entry => entry.node?.type === 'state-tile')!.path;
    const swipePath = [...path, 'props', 'swipe'];
    const call = { type: 'call-service' as const, domain: 'light', service: 'turn_on', data: { type: 'object' as const, fields: { brightness_pct: { type: 'control' as const }, transition: { type: 'literal' as const, value: 0.8 } } } };
    const initial = replaceAt(doc, swipePath, { ...presetSwipe('brightness', 'light.demo', 'source'), action: call, commit: { mode: 'live', intervalMs: 500 } as CommitPolicy });
    const change = vi.fn();
    function Editor() {
      const [document, setDocument] = useState(initial);
      return <RowsProvider value={{ document, onChange: next => { change(next); setDocument(next); }, onError: () => {} }}><CommitPolicyRows site="swipe" path={swipePath}/></RowsProvider>;
    }
    const view = render(<Editor/>);
    const swipe = () => valueAt(change.mock.lastCall![0], swipePath) as TileSwipe;
    expect(within(view.getByRole('group', { name: 'Fade' })).getByRole('button', { name: 'Custom…' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(view.getByRole('button', { name: 'Off' }));
    expect(swipe().action?.data).toEqual({ type: 'object', fields: { brightness_pct: { type: 'control' } } });
    fireEvent.click(view.getByRole('button', { name: 'Matched (0.6s)' }));
    expect(swipe().action?.data).toMatchObject({ fields: { brightness_pct: { type: 'control' }, transition: { type: 'literal', value: 0.6 } } });
    view.unmount();
    const dynamic = replaceAt(initial, [...swipePath, 'action', 'data', 'fields', 'transition'], { type: 'control' });
    const dynamicChange = vi.fn();
    const dynamicView = render(<RowsProvider value={{ document: dynamic, onChange: dynamicChange, onError: () => {} }}><CommitPolicyRows site="swipe" path={swipePath}/></RowsProvider>);
    expect(dynamicView.getByText('Fade is set by an expression.')).toBeTruthy();
    expect(dynamicView.queryByRole('group', { name: 'Fade' })).toBeNull();
    fireEvent.click(dynamicView.getByRole('button', { name: 'Gentle' }));
    expect(valueAt(dynamicChange.mock.lastCall![0], [...swipePath, 'action', 'data', 'fields', 'transition'])).toEqual({ type: 'control' });
    dynamicView.unmount();
    const linked = replaceAt(initial, [...swipePath, 'follow'], { targets: ['child'], mode: 'scale', display: 'mean' });
    const linkedView = render(<RowsProvider value={{ document: linked, onChange: () => {}, onError: () => {} }}><CommitPolicyRows site="swipe" path={swipePath}/></RowsProvider>);
    expect(linkedView.queryByRole('group', { name: 'Sends' })).toBeNull();
    expect(linkedView.queryByText('1 action is ignored while linked.')).toBeNull();
    linkedView.unmount();
    const ignored = replaceAt(linked, [...swipePath, 'onDragChange'], { type: 'call-service', domain: 'switch', service: 'turn_on' });
    const ignoredView = render(<RowsProvider value={{ document: ignored, onChange: () => {}, onError: () => {} }}><CommitPolicyRows site="swipe" path={swipePath}/></RowsProvider>);
    expect(ignoredView.getByText('1 action is ignored while linked.')).toBeTruthy();
    expect(ignoredView.queryByRole('button', { name: 'While Dragging' })).toBeNull();
  });
});
