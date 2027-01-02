// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAdvancedFold } from '../src/workspace2/AdvancedFold';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import type { CompositionDocument } from '../src/shared/composition/schema';
import { compilerIssues } from '../src/workspace2/checks';
import { PushStack } from '../src/workspace2/kit';
import SurfaceSettings from '../src/workspace2/navigation/PageSettings';
import { suggestPath } from '../src/workspace2/navigation/Links';
import { RowsProvider } from '../src/workspace2/rows';
import type { Workspace2 } from '../src/workspace2/useWorkspace2';
import homeDomains from '../src/preview2/fixtures/home-domains.json';
import { documentWithLevels } from './support/levels-document';

afterEach(cleanup);
// The Advanced fold stays open per node type for the session: each case starts closed.
beforeEach(resetAdvancedFold);
const base = homeDomains.document as unknown as CompositionDocument;

/** Renders the settings of one surface against a document the test can read back. */
function Harness({ kind, id, seen, initial = base }: { kind: 'page' | 'modal' | 'level'; id: string; seen: (document: CompositionDocument) => void; initial?: CompositionDocument }) {
  const [document, setDocument] = useState(initial);
  const collection = kind === 'page' ? 'pages' : kind === 'level' ? 'levels' : 'modals';
  const at = (document[collection] ?? []).findIndex(item => item.id === id);
  const ws = { studio: { setError: vi.fn() } } as unknown as Workspace2;
  return <RowsProvider value={{ document, onChange: next => { seen(next); setDocument(next); }, onError: vi.fn() }}>
    <PushStack rootTitle="Settings" root={<SurfaceSettings ws={ws} kind={kind} path={[collection, at]} onGo={vi.fn()}/>}/>
  </RowsProvider>;
}

describe('Page settings', () => {
  it('turns on opening pages beside this one, with its caption and empty-side text, and compiles', () => {
    let last = base;
    render(<Harness kind="page" id="page-home" seen={next => { last = next; }}/>);
    const split = screen.getByRole('switch', { name: 'Open pages beside this one' }) as HTMLInputElement;
    expect(split.checked).toBe(false);
    expect(screen.queryByText('Used when the window is wide enough for two.')).not.toBeNull();
    fireEvent.click(split);
    expect(last.pages.find(page => page.id === 'page-home')?.navigation).toMatchObject({ type: 'navigation-columns', standalone: false });
    expect(compilerIssues(last)).toEqual([]);
    expect(screen.getByLabelText('Empty side text')).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: 'Open pages beside this one' }));
    expect(last.pages.find(page => page.id === 'page-home')?.navigation).toEqual({ type: 'stack' });
  });

  it('keeps "Start with one pane" under Advanced, only for a columns page, and no longer offers "Start a new column set here"', () => {
    render(<Harness kind="page" id="page-home" seen={() => {}}/>);
    fireEvent.click(screen.getByRole('button', { name: /Advanced/ }));
    expect(screen.queryByText('Start with one pane')).toBeNull();
    cleanup(); resetAdvancedFold();
    const columns = { ...base, pages: base.pages.map(page => page.id === 'page-home' ? { ...page, navigation: { type: 'navigation-columns', placeholder: 'x', standalone: false } } : page) } as CompositionDocument;
    render(<Harness kind="page" id="page-home" seen={() => {}} initial={columns}/>);
    fireEvent.click(screen.getByRole('button', { name: /Advanced/ }));
    expect(screen.getByText('Start with one pane')).toBeTruthy();
    expect(screen.queryByText('Start a new column set here')).toBeNull();
  });

  it('counts the links that open from outside the app and lists what opens the page', () => {
    render(<Harness kind="page" id="page-home" seen={() => {}}/>);
    expect(screen.getByRole('button', { name: /Opens from outside the app/ }).textContent).toContain('0');
    const opened = screen.getByRole('region', { name: 'Opened from' });
    expect(within(opened).getAllByText('Home').length).toBeGreaterThan(0);
  });
});

describe('Sheet settings', () => {
  it('keeps root navigation subtitle and presentation options out of level settings', () => {
    const initial = documentWithLevels() as CompositionDocument;
    const modal = initial.modals.find(item => item.id === 'demo_sheet')!;
    modal.presentation.subtitle = { type: 'literal', value: 'Root status' };
    render(<Harness kind="level" id="demo_level_a" initial={initial} seen={vi.fn()}/>);
    expect(screen.getByRole('button', { name: 'Same as sheet' })).toBeTruthy();
    expect(screen.queryByText(/Navigation Subtitle|Reset forecast mode on each open|Open beside the list|Fade in content together/)).toBeNull();
    expect(screen.queryByRole('group', { name: 'Ground' })).toBeNull();
  });

  it('authors a root navigation subtitle with the system support and root-only notice, then removes its capability', () => {
    let last = base;
    render(<Harness kind="modal" id="hc-weather-sheet" seen={next => { last = next; }}/>);
    fireEvent.click(screen.getByRole('button', { name: 'Add Navigation Subtitle' }));
    expect(screen.getByText(/The app shows this on iOS 26 or later/i)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Navigation Subtitle'), { target: { value: 'Running • 44%' } });
    expect(last.modals.find(modal => modal.id === 'hc-weather-sheet')?.presentation.subtitle).toEqual({
      type: 'literal', value: 'Running • 44%',
    });
    expect(compileCompositionDocument(last).capabilities).toContain('sh.sheet-subtitle@1');

    fireEvent.click(screen.getByRole('button', { name: 'Remove Navigation Subtitle' }));
    expect(last.modals.find(modal => modal.id === 'hc-weather-sheet')?.presentation.subtitle).toBeUndefined();
    expect(compileCompositionDocument(last).capabilities).not.toContain('sh.sheet-subtitle@1');
  });

  it('disables "Open beside the list" with the reason while Full screen is on, and turns it off when Full screen goes on', () => {
    let last = base;
    render(<Harness kind="modal" id="hc-weather-sheet" seen={next => { last = next; }}/>);
    const beside = () => screen.getByRole('switch', { name: 'Open beside the list when there is room' }) as HTMLInputElement;
    fireEvent.click(beside());
    expect(last.modals.find(modal => modal.id === 'hc-weather-sheet')?.presentation.adaptive).toBe(true);
    fireEvent.click(screen.getByRole('switch', { name: 'Full screen' }));
    const presentation = last.modals.find(modal => modal.id === 'hc-weather-sheet')!.presentation;
    expect(presentation).toMatchObject({ fullScreen: true, adaptive: false, height: { type: 'full' } });
    expect(compilerIssues(last)).toEqual([]);
    expect(beside().disabled).toBe(true);
    expect(screen.getByText('Not with Full screen.')).toBeTruthy();
  });

  it('leaves Full screen when the height goes back to Fitted', () => {
    let last = base;
    render(<Harness kind="modal" id="hc-weather-sheet" seen={next => { last = next; }}/>);
    fireEvent.click(screen.getByRole('switch', { name: 'Full screen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fitted' }));
    expect(last.modals.find(modal => modal.id === 'hc-weather-sheet')?.presentation).toMatchObject({ fullScreen: false, height: { type: 'fitted' } });
    expect(compilerIssues(last)).toEqual([]);
  });

  it('authors a grouped reveal only for full-height sheets and removes its capability when switched back to Fitted', () => {
    let last = base;
    render(<Harness kind="modal" id="hc-weather-sheet" seen={next => { last = next; }}/>);
    fireEvent.click(screen.getByRole('button', { name: 'Full' }));
    const reveal = () => screen.getByRole<HTMLInputElement>('switch', { name: 'Fade in content together' });
    expect(reveal().checked).toBe(false);
    fireEvent.click(reveal());
    expect(last.modals.find(modal => modal.id === 'hc-weather-sheet')?.presentation).toMatchObject({ reveal: 'grouped' });
    expect(compileCompositionDocument(last).capabilities).toContain('sh.sheet-reveal@1');
    expect(within(reveal().closest<HTMLElement>('.w2-row')!).queryByText(/Needs a newer app/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Fitted' }));
    expect(reveal().disabled).toBe(true);
    expect(last.modals.find(modal => modal.id === 'hc-weather-sheet')?.presentation).not.toHaveProperty('reveal');
    expect(compileCompositionDocument(last).capabilities).not.toContain('sh.sheet-reveal@1');
  });

  it.skip('round-trips Reset forecast mode on each open without losing it during sheet presentation changes', () => {
    let last = base;
    render(<Harness kind="modal" id="hc-weather-sheet" seen={next => { last = next; }}/>);
    const reset = () => screen.getByRole('switch', { name: 'Reset forecast mode on each open' }) as HTMLInputElement;
    expect(reset().checked).toBe(false);
    expect(screen.getByText(/A fresh presentation starts each Weather panel/)).toBeTruthy();
    expect(within(reset().closest<HTMLElement>('.w2-row')!).getByText(/Needs a newer app/)).toBeTruthy();

    fireEvent.click(reset());
    expect((last.modals.find(modal => modal.id === 'hc-weather-sheet')?.presentation as unknown as { retiredModeScope?: string }).retiredModeScope).toBe('presentation');
    expect(compileCompositionDocument(last).capabilities).toContain('sh.retired-mode@1');
    fireEvent.click(screen.getByRole('switch', { name: 'Open beside the list when there is room' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Full screen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fitted' }));
    expect(last.modals.find(modal => modal.id === 'hc-weather-sheet')?.presentation).toMatchObject({
      adaptive: false, fullScreen: false, height: { type: 'fitted' }, retiredModeScope: 'presentation',
    });
    expect(compilerIssues(last)).toEqual([]);

    fireEvent.click(reset());
    expect('retiredModeScope' in last.modals.find(modal => modal.id === 'hc-weather-sheet')!.presentation).toBe(false);
    expect(compilerIssues(last)).toEqual([]);
  });
});

describe('links', () => {
  it('suggests a path from a page name that no link uses', () => {
    expect(suggestPath('Demo Room 1', new Set())).toBe('demo-room-1');
    expect(suggestPath('Home', new Set(['home']))).toBe('home-2');
    expect(suggestPath('2nd Floor', new Set())).toBe('page-2nd-floor');
    expect(suggestPath('!!!', new Set())).toMatch(/^page/);
  });
});
