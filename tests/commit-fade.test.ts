import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LIGHT_FADE_SECONDS, recommendedLightFade, transitionField } from '../src/shared/composition/commit-fade';
import { commitSummary, recommendedCommit, recommendedFade } from '../src/workspace2/commit-presets';
import { collectActionCalls, commitChecksForCalls, followChecks, followLanes, type FollowLane } from '../src/workspace2/commit-checks';
import { runChecks } from '../src/workspace2/checks';
import type { CompositionDocument, CompositionNode } from '../src/shared/composition/schema';

const literal = (value: number) => ({ type: 'literal', value });
const light = (transition?: unknown) => ({ domain: 'light', service: 'turn_on', ...(transition === undefined ? {} : { data: { type: 'object', fields: { transition } } }) });
const live = (intervalMs: number) => ({ mode: 'live' as const, intervalMs });
const lane = (id: string, intervalMs: number, transition?: unknown): FollowLane => ({ id, policy: live(intervalMs), action: light(transition) });
const follow = { mode: 'scale' as const, display: 'mean' as const, targets: ['a', 'b'] };

describe('light fade and linked commit checks', () => {
  it('recommends and clamps fades, distinguishes expressions, and keeps fade copy ordered', () => {
    expect(LIGHT_FADE_SECONDS).toBe(0.5);
    expect(recommendedLightFade()).toBe(0.5);
    expect(recommendedLightFade('release')).toBe(0.5);
    expect(recommendedLightFade(live(100))).toBe(0.4);
    expect(recommendedLightFade(live(300))).toBe(0.4);
    expect(recommendedLightFade(live(500))).toBe(0.6);
    expect(recommendedLightFade(live(1000))).toBe(1.1);
    expect(recommendedLightFade(live(2000))).toBe(2);
    expect(recommendedLightFade({ mode: 'settle', quietMs: 150 })).toBe(0.4);
    expect(recommendedLightFade({ mode: 'settle', quietMs: 750 })).toBe(0.8);
    expect(recommendedLightFade({ mode: 'settle', quietMs: 3000 })).toBe(1);
    expect(recommendedCommit('light')).toEqual({ mode: 'live', intervalMs: 500, minDelta: 5 });
    expect(recommendedFade('light', live(500))).toBe(0.6);
    expect(recommendedFade('group', live(500))).toBe(0.6);
    expect(recommendedFade('fan', live(500))).toBeUndefined();
    expect(transitionField()).toEqual({ present: false });
    expect(transitionField({ data: { type: 'object', fields: { other: literal(1) } } })).toEqual({ present: false });
    expect(transitionField(light(literal(0)))).toEqual({ present: true, literal: 0 });
    expect(transitionField(light({ type: 'control' }))).toEqual({ present: true, literal: undefined });
    expect(commitSummary('release', true, 0.5)).toBe('Sends once when you let go. Each change fades over 0.5s. Letting go at 0% turns it off.');
    expect(commitSummary(live(500), false, 0.6)).toBe('Sends at most every 0.5s while you drag, then once more when you let go. Each change fades over 0.6s.');
    expect(commitSummary({ mode: 'settle', quietMs: 500 }, true, 0)).toBe('Sends after a 0.5s pause, then once more when you let go. Letting go at 0% turns it off.');
  });

  it('warns for absent, zero and short fades only, and preserves call data through conditions', () => {
    const checks = (action: ReturnType<typeof light>, intervalMs = 500) => commitChecksForCalls({ policy: live(intervalMs), calls: [action] });
    expect(checks(light())[0]).toEqual({ id: 'fade', tone: 'warning', text: 'Each update jumps. Add a Fade of about 0.6s so the light glides between updates.' });
    expect(checks(light(literal(0)))[0].id).toBe('fade');
    expect(checks(light(literal(0.4)))[0]).toEqual({ id: 'fade', tone: 'warning', text: 'The fade (0.4s) ends before the next update (500ms), so the light steps. Use about 0.6s.' });
    expect(checks(light(literal(0.5)))).toEqual([]);
    expect(checks(light(literal(0.6)))).toEqual([]);
    expect(checks(light({ type: 'control' }))).toEqual([]);
    expect(checks({ domain: 'switch', service: 'turn_on' })).toEqual([]);
    expect(checks(light(), 300)[0].text).toContain('0.4s');
    expect(collectActionCalls({ type: 'conditional', cases: [{ then: light(literal(0.7)) }], otherwise: light() })).toEqual([light(literal(0.7)), light()]);
  });

  it('counts live lanes, warns strictly above twelve, and skips dynamic linked fades', () => {
    const checks = (lanes: FollowLane[]) => followChecks({ follow, lanes });
    expect(checks([])).toEqual([]);
    expect(checks([lane('a', 500)])).toEqual([]);
    expect(checks([lane('a', 500, literal(0.5)), lane('b', 500, literal(0.6))])).toEqual([]);
    expect(checks(Array.from({ length: 6 }, (_, i) => lane(String(i), 500, literal(0.5))))).toEqual([]);
    expect(checks(Array.from({ length: 7 }, (_, i) => lane(String(i), 500, literal(0.5))))).toEqual([{ id: 'fan-out', tone: 'warning', text: 'Dragging sends about 14 calls a second across 7 linked controls. Most hubs keep up with about 12 calls a second across all lights. Slow the linked controls\' Pace, or link fewer.' }]);
    expect(checks([lane('a', 500), lane('b', 500, { type: 'control' })])).toEqual([{ id: 'follow-fade', tone: 'warning', text: '1 linked light sends live updates without a matching fade, which can cause uneven stepping.' }]);
    expect(checks([lane('a', 500, literal(0.4)), lane('b', 500, literal(0))])[0].text).toContain('2 linked lights send');
    expect(checks([lane('a', 500, literal(0.5)), lane('b', 500, { type: 'control' })])).toEqual([]);
    expect(followChecks({ follow: { ...follow, mode: 'none' }, lanes: [lane('a', 500), lane('b', 500)] })).toEqual([]);
  });

  it('collects onDragChange calls in followLanes so linked fade checks cover drag-only actions', () => {
    const dragLight = { type: 'call-service', domain: 'light', service: 'turn_on', data: { type: 'object', fields: { brightness_pct: { type: 'control' } } } };
    const tile = { id: 'a', type: 'state-tile', props: { title: 'A', swipe: { commit: live(500), onDragChange: dragLight } } } as unknown as CompositionNode;
    const slider = { id: 'b', type: 'bound-control', props: { kind: 'slider', commit: live(500) }, onDragChange: dragLight } as unknown as CompositionNode;
    const lanes = followLanes(follow, [{ node: tile }, { node: slider }]);
    expect(lanes.map(item => item.calls?.length)).toEqual([1, 1]);
    expect(followChecks({ follow, lanes })).toEqual([{ id: 'follow-fade', tone: 'warning', text: '2 linked lights send live updates without a matching fade, which can cause uneven stepping.' }]);
  });

  it('anchors nested linked-control warnings in runChecks to each template instance with unique IDs', () => {
    const lightAction = { type: 'call-service', domain: 'light', service: 'turn_on', target: { entity_id: { type: 'literal', value: 'light.demo_a' } }, data: { type: 'object', fields: { brightness_pct: { type: 'control' } } } };
    const doc = JSON.parse(readFileSync('tests/fixtures/composition-first-slice.json', 'utf8')).document as CompositionDocument;
    doc.componentLibrary = [{
      id: 'tpl-pair',
      name: 'Pair',
      params: [{ name: 'follow', label: 'Follow', kind: 'value' }],
      bindings: [{ param: 'follow', field: 'props/swipe/follow', nodeId: 'pair-all' }],
      node: {
        id: 'pair-box',
        type: 'stack',
        layout: { span: 1 },
        props: { direction: 'vertical' },
        children: [{
          id: 'pair-all',
          type: 'state-tile',
          layout: { span: 1 },
          props: {
            title: 'All',
            swipe: {},
          },
        }],
      },
    } as unknown as NonNullable<CompositionDocument['componentLibrary']>[number]];
    doc.pages[0].components = [
      { id: 'inst-1', type: 'component-ref', componentId: 'tpl-pair', layout: { span: 1 }, values: { follow: { mode: 'scale', display: 'mean', targets: ['child-1a', 'child-1b'] } } },
      { id: 'inst-2', type: 'component-ref', componentId: 'tpl-pair', layout: { span: 1 }, values: { follow: { mode: 'scale', display: 'mean', targets: ['child-2a', 'child-2b'] } } },
      { id: 'child-1a', type: 'state-tile', layout: { span: 1 }, props: { title: 'A1', swipe: { commit: live(500), action: lightAction } } },
      { id: 'child-1b', type: 'state-tile', layout: { span: 1 }, props: { title: 'B1', swipe: { commit: live(500), action: lightAction } } },
      { id: 'child-2a', type: 'state-tile', layout: { span: 1 }, props: { title: 'A2', swipe: { commit: live(500), action: lightAction } } },
      { id: 'child-2b', type: 'state-tile', layout: { span: 1 }, props: { title: 'B2', swipe: { commit: live(500), action: lightAction } } },
    ] as unknown as CompositionNode[];
    const followWarnings = runChecks(doc).suggestions.filter(row => row.id.startsWith('follow-'));
    expect(followWarnings).toHaveLength(2);
    expect(new Set(followWarnings.map(row => row.id)).size).toBe(2);
    expect(followWarnings.map(row => row.select)).toEqual(['node:inst-1', 'node:inst-2']);
  });
});
