// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tilecontractStory } from '../src/preview2/fixtures/tilecontract-story';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay, viewerResident, type House } from '../src/preview2/projections';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { decodeCompositionPublication } from '../server/composition';

const root = path.resolve(import.meta.dirname, '..');
const corpus = path.join(root, 'contract/corpus');
const bytes = (name: string) => readFileSync(path.join(corpus, name), 'utf8');
const index = JSON.parse(bytes('index.json')) as { cases: { file: string; outcome: string }[] };
const ours = index.cases.filter(item => /\/tile-body-/.test(item.file));

afterEach(() => { cleanup(); vi.useRealTimers(); });

const people = { chores: { people: [{ key: 'demo-resident', haUserId: 'USER-A' }, { key: 'demo-other', haUserId: 'user-b' }] } };
function draw({ house, mode = 'use' }: { house?: Partial<House>; mode?: 'use' | 'edit' } = {}) {
  const story = tilecontractStory(), calls = vi.fn();
  function Host() {
    const [overlay, setOverlay] = useState(emptyOverlay);
    return <Preview2 document={story.document} mode={mode} surface={{ kind: 'page', id: 'page-tc-body' }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
      window={previewWindows[0]} bezel={false} house={{ ...story.house, ...house }} overlay={overlay} onOverlayChange={setOverlay} onSimulatedCall={calls}/>;
  }
  const view = render(<Host/>);
  const node = (name: string) => view.container.querySelector<HTMLElement>(`[data-sel="node:tc-body-${name}"]`)!;
  const find = (name: string) => ({
    body: node(name).querySelector<HTMLElement>('.sh-state-tile')!, disc: node(name).querySelector<HTMLButtonElement>('.sh-tile-disc')!,
    line: () => node(name).querySelector('.sh-tile-line')?.textContent, title: () => node(name).querySelector('.sh-tile-title')?.textContent,
    arc: () => node(name).querySelector('[data-testid=disc-arc]'),
  });
  return { find, calls };
}

describe('tile body contract', () => {
  it('has seven accepted and eight refused cases', () => {
    expect(ours.filter(item => item.outcome === 'accept')).toHaveLength(7);
    expect(ours.filter(item => item.outcome === 'reject')).toHaveLength(8);
  });
  it('emits the capability only for its own fields', () => {
    for (const { file } of ours.filter(item => item.outcome === 'accept')) {
      expect(() => decodeCompositionPublication(Buffer.from(bytes(file)))).not.toThrow();
      const { capabilities } = compileCompositionDocument(JSON.parse(bytes(file)).document);
      expect(capabilities.includes('sh.tile-body@1')).toBe(!file.includes('absent'));
    }
  });
});

describe('tile body preview', () => {
  it('holds the arc and takes no tap while the state is in progress, however it began', () => {
    const { find, calls } = draw();
    for (const [name, line] of [['starting', 'Starting…'], ['stopping', 'Stopping…']] as const) {
      const tile = find(name);
      expect(tile.line()).toBe(line);
      expect(tile.arc()).not.toBeNull();
      expect(tile.body.querySelector('.sh-tile-glyph')).toBeNull();
      expect(tile.disc.disabled).toBe(true);
      expect(tile.body.tagName).not.toBe('BUTTON');
    }
    for (const [name, line] of [['idle', 'Idle'], ['running', 'Running'], ['failed', 'Start timed out']] as const) {
      const tile = find(name);
      expect(tile.line()).toBe(line);
      expect(tile.arc()).toBeNull();
      expect(tile.disc.disabled).toBe(false);
      expect(tile.body.tagName).toBe('BUTTON');
    }
    expect(calls).not.toHaveBeenCalled();
  });
  it('runs the button from the tile, shows the declared state at once and takes it off again', () => {
    vi.useFakeTimers();
    const { find, calls } = draw();
    fireEvent.click(find('idle').body);
    expect(calls).toHaveBeenCalledTimes(1);
    expect(find('idle').line()).toBe('Starting…');
    expect(find('idle').arc()).not.toBeNull();
    act(() => { vi.advanceTimersByTime(14_900); });
    expect(find('idle').line()).toBe('Starting…');
    act(() => { vi.advanceTimersByTime(200); });
    expect(find('idle').line()).toBe('Idle');
    fireEvent.click(find('running').disc);
    expect(find('running').line()).toBe('Stopping…');
  });
  it('titles the tile for the viewer in Use, and as authored in Edit or while the viewer is not known', () => {
    expect(draw().find('own').title()).toBe('Bench');
    cleanup();
    const own = { viewer: { userId: 'user-a' }, houseConfig: people } as Partial<House>;
    expect(draw({ house: own }).find('own').title()).toBe('Your Bench');
    cleanup();
    const other = draw({ house: { ...own, viewer: { userId: 'user-b' } } as Partial<House> }).find('own');
    expect(other.title()).toBe('Alex’s Bench');
    expect(other.disc.getAttribute('aria-label')).toBe('Turn On Alex’s Bench');
    cleanup();
    expect(draw({ house: own, mode: 'edit' }).find('own').title()).toBe('Bench');
    expect(viewerResident({ viewer: { userId: 'nobody' }, houseConfig: people } as House)).toBeUndefined();
  });
});
