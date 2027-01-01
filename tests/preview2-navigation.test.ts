import { describe, expect, it } from 'vitest';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import type { CompositionDocument } from '../src/shared/composition/schema';
import { basePageId, currentSurface, initialNav, isNavAction, navigateTo, presenterOf, reduceNavigation, tabStack, type NavAction, type NavState } from '../src/preview2/navigation';
import { sameSurface } from '../src/preview2/navigation';
import fixture from '../src/preview2/fixtures/home-domains.json';
import { demoDocument } from './preview2-gc-fixture';

const document: CompositionDocument = compileCompositionDocument(structuredClone(fixture.document)).document;
const push = (pageId: string) => ({ type: 'push' as const, pageId, arguments: {}, origin: 'sender' as const, duplicate: 'reuse-nearest' as const });
const present = (modalId: string, ifPresented: 'reject' | 'replace' = 'reject'): NavAction => ({ type: 'present', modalId, arguments: {}, ifPresented });
const run = (state: NavState, ...actions: NavAction[]) => actions.reduce((now, action) => reduceNavigation(document, now, action), state);
const start = initialNav(document);
const DETAIL = 'hc-lights-demo-room-1-detail';

describe('preview 2 navigation', () => {
  it('starts on the initial tab at its root page', () => {
    expect(start.tabId).toBe('hc-tab-home');
    expect(tabStack(document, start)).toEqual(['page-home']);
    expect(currentSurface(document, start)).toEqual({ kind: 'page', id: 'page-home' });
  });

  it('pushes onto the selected tab only, and pops back to a page already on the stack', () => {
    const pushed = run(start, push(DETAIL));
    expect(tabStack(document, pushed)).toEqual(['page-home', DETAIL]);
    expect(pushed.motion).toBe('push');
    const other = run(pushed, { type: 'select-tab', tabId: 'hc-tab-security' });
    expect(tabStack(document, other)).toEqual(['page-security']);
    expect(tabStack(document, run(other, { type: 'select-tab', tabId: 'hc-tab-home' }))).toEqual(['page-home', DETAIL]);
    const again = run(pushed, push('page-home'));
    expect(tabStack(document, again)).toEqual(['page-home']);
    expect(again.motion).toBe('pop');
    expect(run(pushed, push(DETAIL))).toBe(pushed);
  });

  it('ignores a push to a page that does not exist', () => {
    expect(run(start, push('nowhere'))).toBe(start);
  });

  it('draws a presented sheet over the page that presents it and dismisses it', () => {
    const sheet = run(start, present('hc-overview-lights'));
    expect(sheet.sheets).toEqual([{ id: 1, modalId: 'hc-overview-lights', pages: [], arguments: {} }]);
    expect(basePageId(document, sheet)).toBe('page-home');
    expect(currentSurface(document, sheet)).toEqual({ kind: 'modal', id: 'hc-overview-lights' });
    expect(run(sheet, { type: 'dismiss', scope: 'current-modal' }).sheets).toEqual([]);
  });

  it('rejects or replaces a sheet that is already on top', () => {
    const open = run(start, present('hc-overview-lights'), push(DETAIL));
    expect(currentSurface(document, open)).toEqual({ kind: 'page', id: DETAIL });
    expect(run(open, present('hc-overview-lights', 'reject'))).toBe(open);
    const replaced = run(open, present('hc-overview-lights', 'replace'));
    expect(replaced.sheets).toEqual([{ id: 1, modalId: 'hc-overview-lights', pages: [], arguments: {} }]);
    expect(run(start, present('missing'))).toBe(start);
  });

  it('pushes inside the open sheet, and back pops it before closing anything', () => {
    const inside = run(start, present('hc-overview-lights'), push(DETAIL));
    expect(tabStack(document, inside)).toEqual(['page-home']);
    expect(inside.sheets[0].pages).toEqual([DETAIL]);
    const back = run(inside, { type: 'back' });
    expect(back.sheets[0].pages).toEqual([]);
    expect(run(back, { type: 'back' })).toBe(back);
  });

  it('rejects a tab switch while a sheet is open', () => {
    const sheet = run(start, present('hc-overview-lights'));
    expect(run(sheet, { type: 'select-tab', tabId: 'hc-tab-security' })).toBe(sheet);
  });

  it('pops to the root and scrolls to the top when the selected tab is selected again', () => {
    const deep = run(start, push(DETAIL));
    const reselected = run(deep, { type: 'select-tab', tabId: 'hc-tab-home' });
    expect(tabStack(document, reselected)).toEqual(['page-home']);
    expect(reselected.scrollTop).toBe(1);
    expect(run(start, { type: 'select-tab', tabId: 'hc-tab-home' }).motion).toBe('none');
  });

  it('dismiss-then-push closes the sheet and then pushes on the page beneath', () => {
    const result = run(start, present('hc-overview-lights'), { type: 'dismiss-then-push', destination: push(DETAIL) });
    expect(result.sheets).toEqual([]);
    expect(tabStack(document, result)).toEqual(['page-home', DETAIL]);
  });

  it('back pops a tab stack and stops at its root', () => {
    const deep = run(start, push(DETAIL));
    const back = run(deep, { type: 'back' });
    expect(tabStack(document, back)).toEqual(['page-home']);
    expect(back.motion).toBe('pop');
    expect(run(back, { type: 'back' })).toBe(back);
  });

  it('recognises only the six navigation actions', () => {
    expect(isNavAction({ type: 'back' })).toBe(true);
    expect(isNavAction({ type: 'call-service' })).toBe(false);
    expect(isNavAction({ type: 'set-local' })).toBe(false);
  });

  it('finds the page that presents a sheet and falls back to an empty base', () => {
    expect(presenterOf(document, 'hc-overview-lights')).toBe('page-home');
    expect(presenterOf(document, 'no-such-sheet')).toBeUndefined();
    const orphan = { ...document, pages: document.pages.map(page => ({ ...page, components: [] })) };
    expect(navigateTo(orphan, initialNav(orphan), { kind: 'modal', id: 'hc-overview-lights' }).emptyBase).toBe(true);
  });

  it('shows a surface the shell picks: a tab root selects its tab, another page is pushed, a sheet opens over its page', () => {
    const tab = navigateTo(document, start, { kind: 'page', id: 'page-security' });
    expect(tab.tabId).toBe('hc-tab-security');
    expect(tabStack(document, tab)).toEqual(['page-security']);
    const page = navigateTo(document, start, { kind: 'page', id: DETAIL });
    expect(tabStack(document, page)).toEqual(['page-home', DETAIL]);
    const sheet = navigateTo(document, tab, { kind: 'modal', id: 'hc-overview-lights' });
    expect(sheet.tabId).toBe('hc-tab-home');
    expect(currentSurface(document, sheet)).toEqual({ kind: 'modal', id: 'hc-overview-lights' });
    expect(navigateTo(document, start, { kind: 'page', id: 'nowhere' })).toBe(start);
  });

  it('pushes another modal inside its host, including with declared levels, pops on self-push, and navigates Show cleanly', () => {
    const base = demoDocument();
    const host = structuredClone(base.modals.find(modal => modal.id === 'demo_sheet')!);
    const mid = { ...structuredClone(host), id: 'demo_modal_mid', title: 'Demo Mid', components: [{ id: 'go-leaf', type: 'primary-button', title: 'Open Leaf', layout: { span: 1 }, props: {}, action: push('demo_modal_leaf') }] };
    const leaf = { ...structuredClone(host), id: 'demo_modal_leaf', title: 'Demo Leaf', components: [{ id: 'go-host', type: 'primary-button', title: 'Open Host', layout: { span: 1 }, props: {}, action: push(host.id) }] };
    host.components = [{ id: 'go-mid', type: 'primary-button', title: 'Open Mid', layout: { span: 1 }, props: {}, action: push(mid.id) }];
    const doc = { ...base, modals: [...base.modals.filter(modal => modal.id !== host.id), host, mid, leaf] } as CompositionDocument;
    const initial = initialNav(doc);
    const open = reduceNavigation(doc, initial, present(host.id));
    const pushed = reduceNavigation(doc, open, push(mid.id));
    expect(pushed.sheets).toEqual([{ id: 1, modalId: host.id, pages: [mid.id], arguments: {}, frameArguments: [{}] }]);
    expect(currentSurface(doc, pushed)).toEqual({ kind: 'modal', id: mid.id, sheetId: host.id });
    expect(reduceNavigation(doc, pushed, push(host.id)).sheets[0].pages).toEqual([]);
    expect(reduceNavigation(doc, open, push(host.id))).toBe(open);
    expect(reduceNavigation(doc, initial, push(mid.id))).toBe(initial);
    expect(sameSurface({ kind: 'modal', id: mid.id, sheetId: host.id }, { kind: 'modal', id: mid.id, sheetId: 'other' })).toBe(false);
    // Show action navigates down multi-hop modal chains and returns cleanly to the root sheet.
    const toLeaf = navigateTo(doc, pushed, { kind: 'modal', id: leaf.id, sheetId: host.id });
    expect(toLeaf.sheets).toEqual([{ id: 1, modalId: host.id, pages: [mid.id, leaf.id], arguments: {}, frameArguments: [{}, {}] }]);
    const backToRoot = navigateTo(doc, toLeaf, { kind: 'modal', id: host.id, sheetId: host.id });
    expect(backToRoot.sheets).toEqual([{ id: 1, modalId: host.id, pages: [], arguments: {} }]);
    expect(currentSurface(doc, backToRoot)).toEqual({ kind: 'modal', id: host.id });
    // Component-ref modal pushes resolve through componentLibrary expansion too.
    const refHost = { ...structuredClone(host), id: 'demo_ref_host', components: [{ id: 'open-ref', type: 'component-ref', layout: { span: 1 }, componentId: 'open-modal-tpl', args: { target: mid.id } }] };
    const refDoc = {
      ...doc,
      modals: [...doc.modals, refHost],
      componentLibrary: [{
        id: 'open-modal-tpl', name: 'Open Modal', params: [{ name: 'target', kind: 'page-id' }],
        bindings: [{ param: 'target', nodeId: 'open-modal-btn', field: 'action/pageId' }],
        node: { id: 'open-modal-btn', type: 'primary-button', title: 'Open', layout: { span: 1 }, props: {}, action: push('page-home') },
      }],
    } as CompositionDocument;
    expect(navigateTo(refDoc, initialNav(refDoc), { kind: 'modal', id: mid.id, sheetId: refHost.id }).sheets).toEqual([{ id: 1, modalId: refHost.id, pages: [mid.id], arguments: {}, frameArguments: [{}] }]);
  });
});

describe('showing a level (sh.sheet-levels@1)', () => {
  /** The demo document, with a second sheet that opens `demo_level_a` and a level nothing opens. */
  const levels = (() => {
    const base = demoDocument();
    const sheet = { ...structuredClone(base.modals.find(modal => modal.id === 'demo_sheet')!), id: 'demo_sheet_2', title: 'Demo Sheet 2' };
    const level = { ...structuredClone(base.levels![0]), id: 'demo_loose', title: 'Demo Loose', components: [] };
    return { ...base, modals: [...base.modals, sheet], levels: [...base.levels!, level] } as CompositionDocument;
  })();
  const go = (state: NavState, surface: Parameters<typeof navigateTo>[2]) => navigateTo(levels, state, surface);
  const first = initialNav(levels);

  it('opens the sheet over the page that presents it with the level pushed inside', () => {
    const state = go(first, { kind: 'level', id: 'demo_level_a' });
    expect(state.sheets).toEqual([{ id: 1, modalId: 'demo_sheet', pages: ['demo_level_a'], arguments: {} }]);
    expect(tabStack(levels, state)).toEqual(['page-home']);
    expect(currentSurface(levels, state)).toEqual({ kind: 'level', id: 'demo_level_a', sheetId: 'demo_sheet' });
  });

  it('builds the chain from the sheet to a level it reaches only through another', () => {
    expect(go(first, { kind: 'level', id: 'demo_level_b' }).sheets).toEqual([{ id: 1, modalId: 'demo_sheet', pages: ['demo_level_a', 'demo_level_b'], arguments: {} }]);
  });

  it('keeps the way the person came, and cuts back to a level already on the stack', () => {
    const inside = go(first, { kind: 'level', id: 'demo_level_b' });
    expect(go(inside, { kind: 'level', id: 'demo_level_a' }).sheets[0].pages).toEqual(['demo_level_a']);
    expect(go(go(first, { kind: 'modal', id: 'demo_sheet' }), { kind: 'level', id: 'demo_level_b' }).sheets[0].pages).toEqual(['demo_level_a', 'demo_level_b']);
    // The page under the sheet is not rebuilt: the sheet that is open stays over where the person was.
    const away = { ...inside, stacks: { ...inside.stacks, 'hc-tab-home': ['page-home', 'demo_plain'] } };
    expect(tabStack(levels, go(away, { kind: 'level', id: 'demo_level_a' }))).toEqual(['page-home', 'demo_plain']);
  });

  it('shows a level two sheets open in the sheet named, else the one on top, else the first', () => {
    expect(go(first, { kind: 'level', id: 'demo_level_a', sheetId: 'demo_sheet_2' }).sheets[0].modalId).toBe('demo_sheet_2');
    const second = go(first, { kind: 'modal', id: 'demo_sheet_2' });
    expect(go(second, { kind: 'level', id: 'demo_level_a' }).sheets[0].modalId).toBe('demo_sheet_2');
    expect(go(first, { kind: 'level', id: 'demo_level_a' }).sheets[0].modalId).toBe('demo_sheet');
    // A sheet that does not reach it is not used, whatever the surface names.
    expect(go(first, { kind: 'level', id: 'demo_level_a', sheetId: 'hc-overview-lights' }).sheets[0].modalId).toBe('demo_sheet');
  });

  it('draws a level no sheet opens alone, over the empty page, with no Back to go to', () => {
    const alone = go(first, { kind: 'level', id: 'demo_loose' });
    expect(alone.sheets).toEqual([{ modalId: 'demo_loose', pages: [], alone: true }]);
    expect(alone.emptyBase).toBe(true);
    expect(currentSurface(levels, alone)).toEqual({ kind: 'level', id: 'demo_loose' });
    expect(reduceNavigation(levels, alone, { type: 'back' })).toBe(alone);
    expect(reduceNavigation(levels, alone, { type: 'dismiss', scope: 'current-modal' }).sheets).toEqual([]);
    // Showing a page afterwards leaves the sheet behind.
    expect(go(alone, { kind: 'page', id: 'page-home' }).sheets).toEqual([]);
  });

  it('steps out of a level with Back: to the level beneath, then to the sheet', () => {
    const deep = go(first, { kind: 'level', id: 'demo_level_b' });
    const up = reduceNavigation(levels, deep, { type: 'back' });
    expect(currentSurface(levels, up)).toEqual({ kind: 'level', id: 'demo_level_a', sheetId: 'demo_sheet' });
    expect(up.motion).toBe('pop');
    expect(currentSurface(levels, reduceNavigation(levels, up, { type: 'back' }))).toEqual({ kind: 'modal', id: 'demo_sheet' });
  });

  it('ignores a level the document does not hold, and compares a level by its sheet only when both name one', () => {
    expect(go(first, { kind: 'level', id: 'nowhere' })).toBe(first);
    expect(sameSurface({ kind: 'level', id: 'a' }, { kind: 'level', id: 'a', sheetId: 's' })).toBe(true);
    expect(sameSurface({ kind: 'level', id: 'a', sheetId: 't' }, { kind: 'level', id: 'a', sheetId: 's' })).toBe(false);
    expect(sameSurface({ kind: 'level', id: 'a' }, { kind: 'modal', id: 'a' })).toBe(false);
  });
});
