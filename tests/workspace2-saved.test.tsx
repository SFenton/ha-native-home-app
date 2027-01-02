// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComponentEntry, CompositionDocument } from '../src/shared/composition/schema';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import { installTemplate, lightPower, lightTile, powerTile, roomOverview } from '../src/shared/composition/templates';
import TemplatePreview from '../src/workspace2/add/TemplatePreview';
import LibraryPalette from '../src/workspace2/LibraryPalette';
import SavedComponents from '../src/workspace2/SavedComponents';
import PhoneTemplates from '../src/workspace2/PhoneTemplates';
import { RowsProvider } from '../src/workspace2/rows';
import { insertPlace, saveAsComponent } from '../src/workspace2/linked';
import { endOf } from '../src/workspace2/add/insert';
import AddHost, { useAdd } from '../src/workspace2/add/AddHost';
import DragLayer from '../src/workspace2/dnd/DragLayer';
import * as geometry from '../src/workspace2/dnd/geometry';
import { WorkspaceDataProvider } from '../src/workspace2/pickers/WorkspaceData';
import { useLibrary } from '../src/workspace2/useLibrary';
import { targetOf, wordsFor } from '../src/workspace2/checkWords';
import { copyOf, voiceIssues } from './support/copy';
import { Project } from './support/workspace2-surfaces';

type J = Record<string, any>;
beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('w2-vlist') ? 320 : 0; });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('w2-vlist') ? 360 : 0; });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('previews every Room Overview entity and keeps the first light state', () => {
  const { container } = render(<TemplatePreview template={roomOverview}/>);
  const preview = container.querySelector('[data-preview-embed]')!;
  expect(preview.textContent).toContain('Room');
  expect(preview.textContent).toContain('1 On');
  expect(preview.textContent).toContain('21.5');
  expect(preview.querySelectorAll('.sh-state-tile')).toHaveLength(3);
});

function documentWith(uses: number): { document: CompositionDocument; entryId: string } {
  const base: J = JSON.parse(readFileSync('tests/fixtures/composition-first-slice.json', 'utf8')).document;
  base.pages[2].components = [{ id: 'note', title: 'Note', type: 'text', layout: { span: 1 }, props: { value: { type: 'literal', value: 'Hello' }, style: 'body', unavailableText: 'None' } }];
  let { document } = saveAsComponent(base as CompositionDocument, ['pages', 2, 'components', 0], 'Door Note');
  const entryId = document.componentLibrary![0].id;
  for (let at = 1; at < uses; at++) document = insertPlace(document, entryId, endOf(document, `page:${base.pages[2].id}`)!).document;
  if (uses === 0) document = { ...document, pages: document.pages.map((page, at) => at === 2 ? { ...page, components: [] } : page) } as CompositionDocument;
  return { document, entryId };
}

function Harness({ document, mode = 'edit', apply, say }: { document: CompositionDocument; mode?: 'edit' | 'use'; apply: (next: CompositionDocument) => void; say: (text: string) => void }) {
  const library = useLibrary('docked', 1440);
  const ws = { document, mode, setMode: vi.fn(), studio: { apply }, linked: { say }, selectAnywhere: vi.fn(), index: undefined } as any;
  return <LibraryPalette ws={ws} kind="components" library={library}/>;
}

function fallbackDocument(unrelated = false): CompositionDocument {
  const canonical: ComponentEntry = { ...lightTile.entry, params: [{ name: 'title', kind: 'text' }], bindings: [{ param: 'title', nodeId: 'tile', field: 'title' }] };
  const node = lightTile.entry.node;
  if (node.type !== 'state-tile') throw new Error('expected a light state tile');
  const owner: ComponentEntry = { ...lightTile.entry, id: 'tpl-light-tile-2', name: 'Owner custom', node: { ...node, title: 'Owner custom', props: {} }, params: [{ name: 'entity', kind: 'entity-id' }], bindings: [{ param: 'entity', nodeId: 'tile', field: 'binding/entityId' }] };
  return installTemplate({ ...createCompositionDocument('saved-template-test'), componentLibrary: unrelated ? [canonical, owner] : [canonical] }, lightTile).document;
}

function editedFallback(document: CompositionDocument): CompositionDocument {
  return { ...document, componentLibrary: document.componentLibrary?.map(entry => {
    if (entry.id !== 'tpl-light-tile-2' || entry.node.type !== 'state-tile') return entry;
    return { ...entry, name: 'Owner light', node: { ...entry.node, title: 'Edited light', props: { ...entry.node.props, subtitle: { type: 'literal', value: 'Edited subtitle' } } },
      params: [...(entry.params ?? []), { name: 'extra', kind: 'text' as const }], bindings: [...(entry.bindings ?? []), { param: 'extra', nodeId: entry.node.id, field: 'props/subtitle/value' }] };
  }) };
}

function atCap(cap: 'styles' | 'components'): CompositionDocument {
  const document = createCompositionDocument('cap-test');
  return cap === 'styles' ? { ...document, stateStyles: { type: 'state-styles@1', styles: Array.from({ length: 32 }, (_, n) => ({ ...lightPower, id: `style-${n}` })) } }
    : { ...document, componentLibrary: Array.from({ length: 100 }, (_, n) => ({ ...lightTile.entry, id: `owner-${n}`, name: `Owner ${n}`, params: undefined, bindings: undefined })) };
}

function OpenAdd() {
  const add = useAdd();
  return <button type="button" onClick={() => add?.openDefault()}>Open Add</button>;
}

function PhoneHarness({ initial, mode, applied, closed }: { initial: CompositionDocument; mode: 'edit' | 'use'; applied: (document: CompositionDocument) => void; closed: () => void }) {
  const ws = { ...Project.workspace(initial, undefined, {}, applied), mode };
  return <WorkspaceDataProvider document={initial} house={{}}><RowsProvider value={{ document: initial, onChange: applied, onError: vi.fn() }}><AddHost ws={ws} narrow stage={null} onError={vi.fn()}>
    <PhoneTemplates ws={ws} onClose={closed}/><DirectAdd/>
  </AddHost></RowsProvider></WorkspaceDataProvider>;
}

function DirectAdd() {
  const add = useAdd();
  return <button type="button" onClick={() => add?.addType(lightTile.id)}>Direct Add</button>;
}

function SavedTemplateHarness({ initial, applied, onError = vi.fn() }: { initial: CompositionDocument; applied: (document: CompositionDocument) => void; onError?: (message: string) => void }) {
  const [document, setDocument] = useState(initial), [stage, setStage] = useState<HTMLDivElement | null>(null);
  const ws = Project.workspace(document, undefined, {}, next => { applied(next); setDocument(next); });
  return <WorkspaceDataProvider document={document} house={{}}><AddHost ws={ws} narrow stage={null} onError={onError}><DragLayer ws={ws} stage={stage} narrow onError={onError}>
    <div ref={setStage} data-testid="stage"/>
    <div data-testid="saved-palette"><SavedComponents ws={ws} query="" disabled={false}/></div><OpenAdd/>
  </DragLayer></AddHost></WorkspaceDataProvider>;
}

function savedRow(root: HTMLElement, id: string) {
  return root.querySelector<HTMLButtonElement>(`[data-component="${id}"] .w2-tpl-row`)!;
}

function chooseEntity(entity = 'light.demo_selected', heading = 'Light') {
  const picker = screen.getByTestId('add-picker');
  if (heading) expect(within(picker).getByRole('heading', { name: heading })).toBeTruthy();
  fireEvent.change(within(picker).getByRole('searchbox'), { target: { value: entity } });
  fireEvent.click(within(picker).getByRole('option', { name: new RegExp(entity) }));
}

function expectFallback(applied: ReturnType<typeof vi.fn>, initial: CompositionDocument, id: string) {
  expect(applied).toHaveBeenCalledTimes(1);
  const document = applied.mock.calls[0][0] as CompositionDocument;
  expect(document.componentLibrary).toEqual(initial.componentLibrary);
  expect(document.pages[0].components).toHaveLength(1);
  expect(document.pages[0].components[0]).toMatchObject({ type: 'component-ref', componentId: id, args: { entity: 'light.demo_selected' } });
}

function chooseRoute(route: 'Ready-Made' | 'Quick-Add') {
  fireEvent.click(screen.getByRole('button', { name: 'Open Add' }));
  const picker = screen.getByTestId('add-picker');
  if (route === 'Quick-Add') { fireEvent.click(within(picker).getByRole('button', { name: 'Entities' })); return; }
  fireEvent.click(within(picker).getByRole('button', { name: 'Templates' }));
  const ready = within(picker).getByRole('list', { name: 'Ready-Made' });
  fireEvent.click(within(ready).getByText('Light Tile'));
}

describe('the Templates group', () => {
  it('disables every Phone Project Ready-Made button and guards AddHost in Use, while Edit still adds', () => {
    const initial = createCompositionDocument('phone-template-mode'), applied = vi.fn(), closed = vi.fn();
    const view = render(<PhoneHarness initial={initial} mode="use" applied={applied} closed={closed}/>);
    const ready = within(screen.getByRole('list', { name: 'Ready-Made' }));
    const buttons = ready.getAllByRole('button');
    expect(buttons).toHaveLength(11);

    for (const button of buttons) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(button);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Direct Add' }));
    expect(closed).not.toHaveBeenCalled();
    expect(applied).not.toHaveBeenCalled();
    expect(screen.queryByTestId('add-picker')).toBeNull();
    expect(voiceIssues(screen.getByTestId('phone-templates'))).toEqual([]);
    view.rerender(<PhoneHarness initial={initial} mode="edit" applied={applied} closed={closed}/>);
    const light = ready.getByRole('button', { name: /Light Tile/ }) as HTMLButtonElement;
    expect(light.disabled).toBe(false);
    fireEvent.click(light);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('add-picker')).toBeTruthy();
    chooseEntity('light.demo_selected', 'Light');
    expect(applied).toHaveBeenCalledTimes(1);
    expect(applied.mock.calls[0][0].componentLibrary?.[0].id).toBe(lightTile.id);
  });

  it('says how to save one when none exists', () => {
    const { document } = documentWith(1);
    render(<Harness document={{ ...document, componentLibrary: undefined }} apply={vi.fn()} say={vi.fn()}/>);
    expect(screen.getByTestId('saved-empty').textContent).toContain('No templates yet.');
  });

  it('lists a row with its name and its use count above the built-in groups', () => {
    const { document } = documentWith(2);
    render(<Harness document={document} apply={vi.fn()} say={vi.fn()}/>);
    const row = screen.getByTestId('saved-row');
    expect(row.textContent).toContain('Door Note');
    expect(row.textContent).toContain('2');
    expect(screen.getByRole('button', { name: 'Door Note, template, used in 2 places' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Templates/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Layout/ })).toBeTruthy();
  });

  it('filters both groups by the search', () => {
    const { document } = documentWith(1);
    render(<Harness document={document} apply={vi.fn()} say={vi.fn()}/>);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzzz' } });
    expect(screen.getByText('Nothing matches.')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'door' } });
    expect(screen.getByTestId('saved-row')).toBeTruthy();
  });

  it('writes the voice rules for its words', () => {
    const { document } = documentWith(2);
    const { container } = render(<Harness document={document} apply={vi.fn()} say={vi.fn()}/>);
    expect(voiceIssues(container.querySelector('.w2-palette')!)).toEqual([]);
    expect(copyOf(container.querySelector('.w2-palette')!)).toContain('Door Note');
  });

  it('renames through the row with Done', async () => {
    const { document } = documentWith(2);
    const apply = vi.fn();
    render(<Harness document={document} apply={apply} say={vi.fn()}/>);
    fireEvent.click(screen.getByRole('button', { name: 'More for Door Note' }));
    fireEvent.click(await screen.findByText('Rename'));
    const field = screen.getByRole('textbox', { name: 'Name of Door Note' });
    fireEvent.change(field, { target: { value: 'Front Door' } });
    fireEvent.click(screen.getByText('Done'));
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls[0][0].componentLibrary[0].name).toBe('Front Door');
  });

  it('deletes an unused component at once, and asks for a used one', async () => {
    const unused = documentWith(0);
    const apply = vi.fn(), say = vi.fn();
    const first = render(<Harness document={unused.document} apply={apply} say={say}/>);
    fireEvent.click(screen.getByRole('button', { name: 'More for Door Note' }));
    fireEvent.click(await screen.findByText('Delete'));
    expect(apply).toHaveBeenCalledTimes(1);
    first.unmount();
    const used = documentWith(2);
    const second = vi.fn();
    render(<Harness document={used.document} apply={second} say={vi.fn()}/>);
    fireEvent.click(screen.getByRole('button', { name: 'More for Door Note' }));
    fireEvent.click(await screen.findByText('Delete'));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('Delete “Door Note”?');
    expect(dialog.textContent).toContain('It is used in 2 places. Each one becomes its own copy, with the settings it has now');
    expect(second).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByText('Delete Template'));
    expect(second).toHaveBeenCalledTimes(1);
    expect(second.mock.calls[0][0].componentLibrary ?? []).toHaveLength(0);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('disables the rows in Use', () => {
    const { document } = documentWith(2);
    render(<Harness document={document} mode="use" apply={vi.fn()} say={vi.fn()}/>);
    expect((screen.getByRole('button', { name: /^Add Door Note/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('button', { name: /^Door Note, template/ }).getAttribute('aria-disabled')).toBeNull();
  });
});

describe('what a row does', () => {
  const wsOf = (document: CompositionDocument) => ({ document, mode: 'edit', setMode: vi.fn(), studio: { apply: vi.fn() }, linked: { say: vi.fn() }, selectAnywhere: vi.fn(), index: undefined, templateId: undefined, openTemplate: vi.fn(), usesId: undefined, setUsesId: vi.fn() }) as any;

  it('a click opens the template in the editor and never adds a place', () => {
    const { document, entryId } = documentWith(2);
    const ws = wsOf(document);
    render(<SavedComponents ws={ws} query="" disabled={false}/>);
    fireEvent.click(screen.getByRole('button', { name: /^Door Note, template/ }));
    expect(ws.openTemplate).toHaveBeenCalledWith(entryId);
    expect(ws.studio.apply).not.toHaveBeenCalled();
  });

  it('in the phone Add sheet a tap adds, and More offers Edit Template', async () => {
    const { document, entryId } = documentWith(2);
    const ws = wsOf(document), onAdd = vi.fn(), onEdit = vi.fn();
    render(<SavedComponents ws={ws} query="" disabled={false} onAdd={onAdd} onEdit={onEdit}/>);
    fireEvent.click(screen.getByRole('button', { name: /^Door Note, template/ }));
    expect(onAdd).toHaveBeenCalledWith(entryId);
    fireEvent.click(screen.getByRole('button', { name: 'More for Door Note' }));
    fireEvent.click(await screen.findByText('Edit Template'));
    expect(onEdit).toHaveBeenCalledWith(entryId);
    expect(ws.openTemplate).not.toHaveBeenCalled();
  });

  it('in the phone Add sheet Show Uses opens the editor, where the uses row pushes Uses', async () => {
    const { document, entryId } = documentWith(2);
    const ws = wsOf(document), onEdit = vi.fn();
    render(<SavedComponents ws={ws} query="" disabled={false} onAdd={vi.fn()} onEdit={onEdit}/>);
    fireEvent.click(screen.getByRole('button', { name: 'More for Door Note' }));
    fireEvent.click(await screen.findByText('Show Uses'));
    expect(onEdit).toHaveBeenCalledWith(entryId);
    expect(ws.setUsesId).not.toHaveBeenCalled();
  });

  it('the list is one tab stop: the first row, then the row last focused', () => {
    const { document } = documentWith(2);
    const first = document.componentLibrary![0];
    const second = { ...document, componentLibrary: [first, { ...first, id: 'demo-second-note', name: 'Second Note' }] } as CompositionDocument;
    render(<SavedComponents ws={wsOf(second)} query="" disabled={false}/>);
    const rows = screen.getAllByRole('button', { name: /, template, / });
    expect(rows.map(row => row.tabIndex)).toEqual([0, -1]);
    fireEvent.focus(rows[1]);
    expect(screen.getAllByRole('button', { name: /, template, / }).map(row => row.tabIndex)).toEqual([-1, 0]);
  });

  it('Show Uses in More opens the Uses level', async () => {
    const { document, entryId } = documentWith(2);
    const ws = wsOf(document);
    render(<SavedComponents ws={ws} query="" disabled={false}/>);
    fireEvent.click(screen.getByRole('button', { name: 'More for Door Note' }));
    fireEvent.click(await screen.findByText('Show Uses'));
    expect(ws.setUsesId).toHaveBeenCalledWith(entryId);
  });

  it('the palette + asks for an entity and binds the selected fallback entry without overwriting its canonical owner', () => {
    const initial = fallbackDocument(true), applied = vi.fn();
    render(<SavedTemplateHarness initial={initial} applied={applied}/>);
    const palette = screen.getByTestId('saved-palette');
    fireEvent.click(palette.querySelector<HTMLButtonElement>('[data-component="tpl-light-tile-3"] .w2-saved-add')!);
    expect(applied).not.toHaveBeenCalled();
    chooseEntity();
    expectFallback(applied, initial, 'tpl-light-tile-3');
  });

  it('choosing an edited fallback saved row in the phone Add sheet asks for an entity and binds that saved ID', () => {
    const initial = editedFallback(fallbackDocument()), applied = vi.fn();
    render(<SavedTemplateHarness initial={initial} applied={applied}/>);
    fireEvent.click(screen.getByRole('button', { name: 'Open Add' }));
    const picker = screen.getByTestId('add-picker');
    fireEvent.click(within(picker).getByRole('button', { name: 'Templates' }));
    const saved = within(picker).getByRole('list', { name: 'Templates' });
    fireEvent.click(savedRow(saved, 'tpl-light-tile-2'));
    expect(applied).not.toHaveBeenCalled();
    chooseEntity();
    expectFallback(applied, initial, 'tpl-light-tile-2');
    expect(applied.mock.calls[0][0].pages[0].components[0].args).toMatchObject({ title: 'Edited light', extra: 'Edited subtitle' });
  });

  it.each([{ unrelated: true, id: 'tpl-light-tile-3' }, { unrelated: false, id: 'tpl-light-tile-2' }])('dragging fallback $id opens the picker and binds the saved ID at the drop', ({ unrelated, id }) => {
    const initial = unrelated ? fallbackDocument(true) : editedFallback(fallbackDocument()), applied = vi.fn();
    const locate = vi.spyOn(geometry, 'locateOnCanvas').mockImplementation(() => ({
      destination: endOf(initial, 'page:page-home')!, cue: { line: { left: 0, top: 0, width: 10, height: 3 }, name: 'New page', vertical: false },
    }));
    const elements = window.document.elementsFromPoint;
    if (!elements) Object.defineProperty(window.document, 'elementsFromPoint', { configurable: true, value: () => [] });
    if (!('PointerEvent' in window)) Object.defineProperty(window, 'PointerEvent', { configurable: true, value: class extends MouseEvent {
      pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) { super(type, init); this.pointerType = init.pointerType ?? ''; }
    } });
    try {
      render(<SavedTemplateHarness initial={initial} applied={applied}/>);
      const saved = savedRow(screen.getByTestId('saved-palette'), id);
      fireEvent.pointerDown(saved, { button: 0, pointerType: 'mouse', clientX: 10, clientY: 10 });
      fireEvent.pointerMove(window, { button: 0, pointerType: 'mouse', clientX: 30, clientY: 30 });
      fireEvent.pointerUp(window, { button: 0, pointerType: 'mouse', clientX: 30, clientY: 30 });
      expect(locate).toHaveBeenCalled();
      expect(locate.mock.calls[0][5]).toBe('component-ref');
      expect(applied).not.toHaveBeenCalled();
      chooseEntity();
      expectFallback(applied, initial, id);
    } finally {
      locate.mockRestore();
      if (!elements) Reflect.deleteProperty(window.document, 'elementsFromPoint');
    }
  });

  it.each([
    { route: 'Ready-Made' as const, cap: 'styles' as const, message: 'The document can hold at most 32 state styles.' },
    { route: 'Ready-Made' as const, cap: 'components' as const, message: 'The document can hold at most 100 component library entries.' },
    { route: 'Quick-Add' as const, cap: 'styles' as const, message: 'The document can hold at most 32 state styles.' },
    { route: 'Quick-Add' as const, cap: 'components' as const, message: 'The document can hold at most 100 component library entries.' },
  ])('$route reports the $cap cap without escaping or changing the document', ({ route, cap, message }) => {
    const initial = atCap(cap), applied = vi.fn(), onError = vi.fn(), uncaught = vi.fn();
    window.addEventListener('error', uncaught);
    try {
      render(<SavedTemplateHarness initial={initial} applied={applied} onError={onError}/>);
      chooseRoute(route);
      expect(() => chooseEntity('light.demo_selected', route === 'Ready-Made' ? 'Light Tile' : '')).not.toThrow();
      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledWith(message);
      expect(applied).not.toHaveBeenCalled();
      expect(uncaught).not.toHaveBeenCalled();
      expect(initial.pages[0].components).toEqual([]);
      expect(cap === 'styles' ? initial.stateStyles?.styles.length : initial.componentLibrary?.length).toBe(cap === 'styles' ? 32 : 100);
    } finally { window.removeEventListener('error', uncaught); }
  });

  it('reports a saved Power template style-cap error from its entity pick without changing the document', () => {
    const base = atCap('styles'), initial = { ...base, componentLibrary: [powerTile.entry] }, applied = vi.fn(), onError = vi.fn();
    render(<SavedTemplateHarness initial={initial} applied={applied} onError={onError}/>);
    fireEvent.click(screen.getByRole('button', { name: 'Open Add' }));
    const picker = screen.getByTestId('add-picker');
    fireEvent.click(within(picker).getByRole('button', { name: 'Templates' }));
    fireEvent.click(savedRow(within(picker).getByRole('list', { name: 'Templates' }), 'tpl-power-tile'));
    expect(() => chooseEntity('switch.demo_selected', 'Entity')).not.toThrow();
    expect(onError).toHaveBeenCalledWith('The document can hold at most 32 state styles.');
    expect(applied).not.toHaveBeenCalled();
    expect(initial.componentLibrary).toEqual([powerTile.entry]);
    expect(initial.stateStyles?.styles).toHaveLength(32);
  });
});

describe('Checks words for a problem inside a template', () => {
  it('names the component and goes to its first use', () => {
    const { document } = documentWith(2);
    const target = targetOf(document, ['componentLibrary', 0, 'node', 'props', 'value', 'value']);
    expect(target.place).toBe('In the template Door Note');
    expect(target.select).toMatch(/^node:/);
    expect(typeof wordsFor).toBe('function');
  });
});
