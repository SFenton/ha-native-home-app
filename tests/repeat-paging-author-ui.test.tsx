// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { buildDocumentIndex } from '../src/preview2/model';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import type { RepeatNode } from '../src/shared/composition/schema';
import { wgflowStory } from '../src/preview2/fixtures/wgflow-story';
import PropertiesPanel from '../src/workspace2/PropertiesPanel';
import type { Workspace2 } from '../src/workspace2/useWorkspace2';
import { Project } from './support/workspace2-surfaces';

afterEach(cleanup);

it('authors Repeat paging options and removes button-only settings in the same edit when buttons are turned off', () => {
  const { document } = wgflowStory();
  const changes = { document, count: 0 };
  const paging = () => (changes.document.pages[0].components[0] as RepeatNode).props.carousel;
  render(<Project.Live document={document} seen={next => { changes.document = next; changes.count += 1; }}>{ws => {
    const entry = [...buildDocumentIndex(ws.document!).entries.values()].find(item => item.node?.id === 'wf-hours')!;
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } } as Workspace2}
      onClose={() => {}} onOpenProject={() => {}} onError={message => { throw new Error(message); }}/>;
  }}</Project.Live>);
  const choose = (name: string, value: string) => { const control = screen.queryByRole('combobox', { name }); if (control) fireEvent.change(control, { target: { value } }); else fireEvent.click(screen.getByRole('button', { name: value === 'edges' ? 'Edges' : value === 'footer' ? 'Footer' : value === 'never' ? 'Never' : value })); };
  expect(compileCompositionDocument(changes.document).capabilities).toContain('sh.carousel@1');
  choose('Button placement', 'edges');
  fireEvent.change(screen.getByRole('textbox', { name: 'Previous button name' }), { target: { value: 'Previous hours' } });
  expect(paging()).toMatchObject({ buttonPlacement: 'edges', previousLabel: 'Previous hours' });
  expect(compileCompositionDocument(changes.document).capabilities).toContain('sh.carousel@1');

  const before = changes.count;
  fireEvent.click(within(screen.getByRole('group', { name: 'Buttons' })).getByRole('button', { name: 'Never' }));
  expect(changes.count).toBe(before + 1);
  expect(paging()?.buttonPlacement).toBeUndefined();
  expect(paging()?.previousLabel).toBeUndefined();
  expect(screen.queryByRole('combobox', { name: 'Button placement' })).toBeNull();
  
  expect(compileCompositionDocument(changes.document).capabilities).toContain('sh.carousel@1');
});

it('authors and clears Repeat feedback settings without changing the template, paging, or state copy', () => {
  const { document } = wgflowStory();
  let latest = document;
  const repeat = (draft: typeof document) => draft.pages[2].components[0] as RepeatNode;
  render(<Project.Live document={document} seen={next => { latest = next; }}>{ws => {
    const entry = [...buildDocumentIndex(ws.document!).entries.values()].find(item => item.node?.id === 'wf-wait')!;
    return <PropertiesPanel ws={{ ...ws, target: { kind: 'node', key: entry.key, path: entry.path } } as Workspace2}
      onClose={() => {}} onOpenProject={() => {}} onError={message => { throw new Error(message); }}/>;
  }}</Project.Live>);
  const choose = (name: string, value: string) => { const control = screen.queryByRole('combobox', { name }); if (control) fireEvent.change(control, { target: { value } }); else fireEvent.click(screen.getByRole('button', { name: value === 'edges' ? 'Edges' : value === 'footer' ? 'Footer' : value === 'never' ? 'Never' : value })); };
  choose('Loading presentation', 'decorative');
  choose('No-data message style', 'leading-footnote');
  choose('Out-of-date footnote', 'hidden');
  for (const [name, points] of [['Minimum cell height', '80'], ['Minimum message height', '72']]) {
    fireEvent.click(screen.getByRole('button', { name: `Add ${name}` }));
    fireEvent.change(screen.getByRole('spinbutton', { name }), { target: { value: points } });
  }
  expect(repeat(latest).props).toEqual({ ...repeat(document).props, placeholder: { count: 6, presentation: 'decorative' },
    cellMinHeight: 80, messageMinHeight: 72, messageStyle: 'leading-footnote', stalePresentation: 'hidden' });
  expect(repeat(latest).children).toEqual(repeat(document).children);
  expect(compileCompositionDocument(latest).capabilities).toContain('sh.repeat-presentation@1');

  for (const name of ['Loading presentation', 'No-data message style', 'Out-of-date footnote']) choose(name, '');
  for (const name of ['Minimum cell height', 'Minimum message height']) fireEvent.click(screen.getByRole('button', { name: `Remove ${name}` }));
  expect(repeat(latest)).toEqual(repeat(document));
  expect(compileCompositionDocument(latest).capabilities).not.toContain('sh.repeat-presentation@1');
});
