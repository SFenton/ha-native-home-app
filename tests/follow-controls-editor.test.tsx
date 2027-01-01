// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';
import type { FollowPolicy } from '../src/shared/composition/continuous-follow';
import { FollowControlsRows } from '../src/workspace2/editors/FollowControlsRows';
import PlaceValueRow from '../src/workspace2/PlaceValueRow';
import { RowsProvider } from '../src/workspace2/rows';

afterEach(cleanup);
const range = { min: 0, max: 100, step: 1 };
const policy = (targets: string[] = ['child'], mode: FollowPolicy['mode'] = 'scale', display: FollowPolicy['display'] = 'mean'): FollowPolicy => ({ targets, mode, display });
const slider = (id: string, follow?: FollowPolicy): CompositionNode => ({
  id, title: id, type: 'bound-control', layout: { span: 1 }, props: { kind: 'slider', value: { type: 'literal', value: 50 }, range, unavailableText: 'Unavailable', ...(follow ? { follow } : {}) },
  action: { type: 'call-service', domain: 'switch', service: 'turn_on' },
});
const tile = (id: string): CompositionNode => ({
  id, title: id, type: 'state-tile', layout: { span: 1 }, binding: { entityId: 'switch.demo', styleId: 'switch-plain' },
  props: { swipe: { axis: 'horizontal', range, commit: 'release', value: { type: 'literal', value: 50 }, action: { type: 'call-service', domain: 'switch', service: 'turn_on' } } },
});
const document = (components: CompositionNode[]): CompositionDocument => ({ dataSources: [], pages: [{ components }] } as unknown as CompositionDocument);
const path = ['pages', 0, 'components', 0, 'props', 'follow'];

describe('Follow Controls editor', () => {
  it('offers only eligible siblings, explains collisions, and selects the parent from a child', () => {
    const second = slider('other', policy(['taken'], 'none', 'own'));
    const projected = tile('projected'); if (projected.type === 'state-tile') projected.binding = { sourceId: 'source', projection: 'tile-face@1' };
    const repeated = { id: 'repeat', title: 'Repeat', type: 'repeat', children: [slider('inside')], props: { providerId: 'flow' } } as unknown as CompositionNode;
    const doc = document([slider('parent', policy()), slider('child'), slider('taken'), second, projected, repeated, tile('tile')]);
    const onSelect = vi.fn(), change = vi.fn();
    const view = render(<RowsProvider value={{ document: doc, onChange: change, onError: vi.fn(), onSelect }}><FollowControlsRows path={path}/></RowsProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Controls 1 linked' }));
    expect(screen.getByRole('checkbox', { name: 'child' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'tile' })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'parent' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'projected' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'inside' })).toBeNull();
    expect((screen.getByRole('checkbox', { name: 'taken' }) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('checkbox', { name: 'other' }) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText('Follows other')).toBeTruthy();
    expect(screen.getByText('Has its own linked controls')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: 'tile' }));
    expect((change.mock.calls.at(-1)?.[0].pages[0].components[0] as any).props.follow.targets).toEqual(['child', 'tile']);
    view.rerender(<RowsProvider value={{ document: doc, onChange: change, onError: vi.fn(), onSelect }}><FollowControlsRows path={['pages', 0, 'components', 1, 'props', 'follow']}/></RowsProvider>);
    expect(screen.getByText('Follows parent · Scale Proportionally')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(onSelect).toHaveBeenCalledWith('node:parent');
  });
  it('preserves links through none, resets own to mean for active modes, and clears an empty none/own policy', () => {
    const change = vi.fn();
    const view = render(<RowsProvider value={{ document: document([slider('parent', policy(['child'], 'none', 'own')), slider('child')]), onChange: change, onError: vi.fn() }}><FollowControlsRows path={path}/></RowsProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Controls 1 linked' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'child' }));
    expect((change.mock.calls.at(-1)?.[0].pages[0].components[0] as any).props.follow).toBeUndefined();
    fireEvent.change(screen.getByRole('combobox', { name: 'When Dragged' }), { target: { value: 'snap' } });
    expect((change.mock.calls.at(-1)?.[0].pages[0].components[0] as any).props.follow).toEqual(policy(['child'], 'snap', 'mean'));
    fireEvent.change(screen.getByRole('combobox', { name: 'When Dragged' }), { target: { value: 'none' } });
    expect((change.mock.calls.at(-1)?.[0].pages[0].components[0] as any).props.follow).toEqual(policy(['child'], 'none', 'own'));
    view.unmount();
  });
  it('renders the same override on a template reference and writes a per-place value', () => {
    const entry = { id: 'tpl', name: 'Tile', params: [{ name: 'swipeFollow', kind: 'value' }], bindings: [{ param: 'swipeFollow', nodeId: 'tile', field: 'props/swipe/follow' }], node: tile('tile') } as NonNullable<CompositionDocument['componentLibrary']>[number];
    const ref = { id: 'parent', type: 'component-ref', componentId: 'tpl', layout: { span: 1 } } as CompositionNode;
    const doc = { ...document([ref, slider('child')]), componentLibrary: [entry] };
    const change = vi.fn();
    render(<RowsProvider value={{ document: doc, onChange: change, onError: vi.fn() }}><PlaceValueRow document={doc} component={entry} refPath={['pages', 0, 'components', 0]} param={entry.params![0]} onChange={change} onError={vi.fn()}/></RowsProvider>);
    expect(screen.getByRole('switch', { name: 'Link Other Controls' })).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: 'Link Other Controls' }));
    expect((change.mock.calls.at(-1)?.[0].pages[0].components[0] as any).values.swipeFollow).toEqual(policy([], 'scale', 'mean'));
  });
  it('caps Select All at 32 targets and disables extra unchecked siblings at the schema limit', () => {
    const siblings = Array.from({ length: 35 }, (_, i) => slider(`child-${i}`));
    const change = vi.fn();
    const doc = document([slider('parent', policy(['child-0'], 'scale', 'mean')), ...siblings]);
    const view = render(<RowsProvider value={{ document: doc, onChange: change, onError: vi.fn() }}><FollowControlsRows path={path}/></RowsProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Controls 1 linked' }));
    fireEvent.click(screen.getByRole('button', { name: 'Select All' }));
    const nextTargets = (change.mock.calls.at(-1)?.[0].pages[0].components[0] as any).props.follow.targets;
    expect(nextTargets).toHaveLength(32);
    const fullDoc = change.mock.calls.at(-1)![0];
    view.rerender(<RowsProvider value={{ document: fullDoc, onChange: change, onError: vi.fn() }}><FollowControlsRows path={path}/></RowsProvider>);
    expect((screen.getByRole('checkbox', { name: 'child-34' }) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('checkbox', { name: 'child-0' }) as HTMLInputElement).disabled).toBe(false);
  });
  it('shows linked pace and fade suggestions from expanded targets, but not on library definitions', () => {
    const light = (id: string, transition?: number): CompositionNode => {
      const node = tile(id);
      if (node.type !== 'state-tile') throw new Error('expected tile');
      return { ...node, props: { swipe: { ...node.props.swipe!, commit: { mode: 'live', intervalMs: 500 }, action: { type: 'call-service', domain: 'light', service: 'turn_on', ...(transition === undefined ? {} : { data: { type: 'object', fields: { transition: { type: 'literal', value: transition } } } }) } } } };
    };
    const entry = { id: 'tpl', name: 'Tile', node: light('inner', 0.5) } as NonNullable<CompositionDocument['componentLibrary']>[number];
    const ref = { id: 'child-1', type: 'component-ref', componentId: 'tpl', layout: { span: 1 } } as CompositionNode;
    const targets = ['child-1', 'child-2', 'child-3', 'child-4', 'child-5', 'child-6', 'child-7'];
    const doc = { ...document([slider('parent', policy(targets)), ref, ...targets.slice(1).map(id => light(id))]), componentLibrary: [entry] };
    const view = render(<RowsProvider value={{ document: doc, onChange: vi.fn(), onError: vi.fn() }}><FollowControlsRows path={path}/></RowsProvider>);
    expect(screen.getByText('Each linked control sends with its own Sends setting; this control does not send its own action.')).toBeTruthy();
    expect(screen.getAllByRole('note')).toHaveLength(2);
    expect(screen.getByText(/Dragging sends about 14 calls/)).toBeTruthy();
    expect(screen.getByText('6 linked lights send live updates without a matching fade, which can cause uneven stepping.')).toBeTruthy();
    view.unmount();
    const libraryDoc = { ...doc, componentLibrary: [{ ...entry, node: slider('inner', policy(['target'])) }] };
    render(<RowsProvider value={{ document: libraryDoc, onChange: vi.fn(), onError: vi.fn() }}><FollowControlsRows path={['componentLibrary', 0, 'node', 'props', 'follow']}/></RowsProvider>);
    expect(screen.queryByText(/Dragging sends about/)).toBeNull();
    expect(screen.getByText('Link sibling controls on each page or sheet where this template is placed.')).toBeTruthy();
  });
});
