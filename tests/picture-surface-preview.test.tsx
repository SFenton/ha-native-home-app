// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay } from '../src/preview2/projections';
import { pictureSurfaceStory } from '../src/preview2/fixtures/picture-surface-story';
import home from '../src/preview2/fixtures/home-domains.json';
import type { CompositionDocument } from '../src/shared/composition/schema';
import { GlyphByName } from '../src/preview2/nodes/shared';
afterEach(cleanup);
vi.mock('../src/workspace2/connections/api',()=>({broker:vi.fn(async()=>{throw new Error('failed');})}));

it('renders a generic surface and screen-space controls', () => { const story = pictureSurfaceStory(home.document as unknown as CompositionDocument); const view = render(<Preview2 document={story.document} house={story.house} overlay={emptyOverlay} onOverlayChange={() => {}} mode="use" surface={{ kind: 'page', id: story.document.pages[0].id }} onSurfaceChange={() => {}} onSelect={() => {}} window={previewWindows[0]} bezel={false}/>); expect(view.container.querySelector('.sh-surface')).not.toBeNull(); expect(view.container.querySelector('.sh-dv-ctl-layer')).not.toBeNull(); });

it('renders the Draw Zone square and dashed square without the question-mark fallback', () => {
  const story=pictureSurfaceStory(home.document as unknown as CompositionDocument);
  const view=render(<Preview2 document={story.document} house={story.house} overlay={emptyOverlay} onOverlayChange={()=>{}} mode="use" surface={{kind:'page',id:story.document.pages[0].id}} onSurfaceChange={()=>{}} onSelect={()=>{}} window={previewWindows[0]} bezel={false}/>);
  const draw=view.container.querySelector('[data-control="draw"]');
  expect(draw?.querySelector('svg[data-icon="square"]')).not.toBeNull();
  expect(draw?.querySelector('[data-icon-missing]')).toBeNull();
  const dashed=render(<GlyphByName name="square.dashed"/>);
  expect(dashed.container.querySelector('svg[data-icon="square.dashed"]')).not.toBeNull();
  expect(dashed.container.querySelector('[data-icon-missing]')).toBeNull();
});

it('suppresses hidden layers and preserves exact unavailable precedence', () => {
  const story=pictureSurfaceStory(home.document as unknown as CompositionDocument);
  const node=story.document.pages[0].components[0];if(node.type!=='picture-surface')throw new Error('surface');
  node.props.layers[0].visibleWhen={type:'compare',op:'eq',left:{type:'literal',value:false},right:{type:'literal',value:true}};node.props.layers[0].whenUnknown='hide';
  const view=render(<Preview2 document={story.document} house={story.house} overlay={emptyOverlay} onOverlayChange={()=>{}} mode="use" surface={{kind:'page',id:story.document.pages[0].id}} onSurfaceChange={()=>{}} onSelect={()=>{}} window={previewWindows[0]} bezel={false}/>);
  expect(view.container.querySelector('[data-layer="rooms"]')).toBeNull();expect(view.container.querySelector('[data-region="room-0"]')).toBeNull();
  view.unmount();node.props.unavailableWhen={type:'compare',op:'eq',left:{type:'literal',value:true},right:{type:'literal',value:true}};
  const unavailable=render(<Preview2 document={story.document} house={story.house} overlay={emptyOverlay} onOverlayChange={()=>{}} mode="use" surface={{kind:'page',id:story.document.pages[0].id}} onSurfaceChange={()=>{}} onSelect={()=>{}} window={previewWindows[0]} bezel={false}/>);
  expect(unavailable.container.querySelector('.sh-surface-note')?.textContent).toBe('Unavailable');expect(unavailable.container.querySelector('svg[data-layer]')).toBeNull();expect(unavailable.container.querySelector('[data-zone]')).toBeNull();
});

it('guards region accessibility taps by the per-item predicate', () => {
  const story=pictureSurfaceStory(home.document as unknown as CompositionDocument);const node=story.document.pages[0].components[0];if(node.type!=='picture-surface')throw new Error('surface');
  node.props.image=undefined;const layer=node.props.layers[0];if(layer.kind!=='regions')throw new Error('regions');layer.tapEnabledWhen={type:'compare',op:'eq',left:{type:'item',path:['id']},right:{type:'literal',value:'room-1'}};
  const view=render(<Preview2 document={story.document} house={story.house} overlay={emptyOverlay} onOverlayChange={()=>{}} mode="use" surface={{kind:'page',id:story.document.pages[0].id}} onSurfaceChange={()=>{}} onSelect={()=>{}} window={previewWindows[0]} bezel={false}/>);
  expect(view.container.querySelector('[data-region="room-0"]')?.hasAttribute('disabled')).toBe(true);expect(view.container.querySelector('[data-region="room-1"]')?.hasAttribute('disabled')).toBe(false);
});

it('resizes the screen-right edge at 90 degrees with Shift+Right', async () => {
  const story=pictureSurfaceStory(home.document as unknown as CompositionDocument);const node=story.document.pages[0].components[0];if(node.type!=='picture-surface')throw new Error('surface');node.props.image=undefined;node.props.orientation={rotationDegrees:90,flipHorizontal:false,flipVertical:false};
  const overlay={...emptyOverlay,local:{zones:{type:'list' as const,value:[{rect:[.2,.2,.4,.4],frameId:''}]}}};let next:typeof overlay|undefined;
  const view=render(<Preview2 document={story.document} house={story.house} overlay={overlay} onOverlayChange={value=>{next=value as typeof overlay;}} mode="use" surface={{kind:'page',id:story.document.pages[0].id}} onSurfaceChange={()=>{}} onSelect={()=>{}} window={previewWindows[0]} bezel={false}/>);
  fireEvent.keyDown(view.getByTestId('picture-surface'),{key:'ArrowRight',shiftKey:true});await waitFor(()=>expect(next).toBeDefined());expect(next?.local.zones.value).toEqual([{rect:[.2,.18,.4,.4],frameId:''}]);
});

it('shows unavailable for unresolved dynamic entity IDs and failed HTTP images', async () => {
  const story=pictureSurfaceStory(home.document as unknown as CompositionDocument);const node=story.document.pages[0].components[0];if(node.type!=='picture-surface')throw new Error('surface');node.props.image={type:'entity-picture',entity:{type:'literal',value:''}};
  const view=render(<Preview2 document={story.document} house={story.house} overlay={emptyOverlay} onOverlayChange={()=>{}} mode="use" surface={{kind:'page',id:story.document.pages[0].id}} onSurfaceChange={()=>{}} onSelect={()=>{}} window={previewWindows[0]} bezel={false}/>);
  expect(view.container.querySelector('.sh-surface-note')?.textContent).toBe('Unavailable');view.unmount();node.props.image={type:'http-request',requestId:'demo-fail',params:{}};
  const http=render(<Preview2 document={story.document} house={story.house} overlay={emptyOverlay} onOverlayChange={()=>{}} mode="use" surface={{kind:'page',id:story.document.pages[0].id}} onSurfaceChange={()=>{}} onSelect={()=>{}} window={previewWindows[0]} bezel={false} httpConnected/>);
  await waitFor(()=>expect(http.container.querySelector('.sh-surface-note')?.textContent).toBe('Unavailable'));
});

it('uses appearance-aware badge inks and the exact 22px label offset', () => {
  const story=pictureSurfaceStory(home.document as unknown as CompositionDocument);const node=story.document.pages[0].components[0];if(node.type!=='picture-surface')throw new Error('surface');node.props.image=undefined;
  const overlay={...emptyOverlay,local:{selected:{type:'list' as const,value:['room-1']}}};
  const view=render(<Preview2 document={story.document} house={story.house} overlay={overlay} onOverlayChange={()=>{}} mode="use" surface={{kind:'page',id:story.document.pages[0].id}} onSurfaceChange={()=>{}} onSelect={()=>{}} window={previewWindows[0]} bezel={false}/>);
  expect(view.container.querySelector('[data-badge="room-1"] .sh-surface-badge-disc')).not.toBeNull();expect(view.container.querySelector('[data-badge="room-1"] .sh-surface-badge-text')?.getAttribute('font-weight')).toBe('700');expect(view.container.querySelector('[data-label="room-1"]')?.getAttribute('y')).toBe('22');expect(view.container.querySelector('[data-label="room-0"]')?.getAttribute('y')).toBe('0');
});

it('shows unavailable when a sourceId entity is missing from the house', () => {
  const story=pictureSurfaceStory(home.document as unknown as CompositionDocument);const node=story.document.pages[0].components[0];if(node.type!=='picture-surface')throw new Error('surface');expect(node.props.image?.type).toBe('entity-picture');
  const states=new Map(story.house.states);states.delete('image.demo_floorplan');
  const view=render(<Preview2 document={story.document} house={{...story.house,states}} overlay={emptyOverlay} onOverlayChange={()=>{}} mode="use" surface={{kind:'page',id:story.document.pages[0].id}} onSurfaceChange={()=>{}} onSelect={()=>{}} window={previewWindows[0]} bezel={false}/>);
  expect(view.container.querySelector('.sh-surface')?.getAttribute('data-state')).toBe('unavailable');expect(view.container.querySelector('.sh-surface-note')?.textContent).toBe('Unavailable');
});

it('omits blank region labels and uses semibold selected black versus unselected appearance ink', () => {
  const story=pictureSurfaceStory(home.document as unknown as CompositionDocument);const node=story.document.pages[0].components[0];if(node.type!=='picture-surface')throw new Error('surface');node.props.image=undefined;
  const source=story.house.states?.get('sensor.demo_surface');const regions=source?.attributes?.regions;if(!Array.isArray(regions))throw new Error('regions');source!.attributes!.regions=regions.map((item,index)=>index===0?{...(item as Record<string, unknown>),label:'  '}:item);
  const overlay={...emptyOverlay,local:{selected:{type:'list' as const,value:['room-1']}}};
  const view=render(<Preview2 document={story.document} house={story.house} overlay={overlay} onOverlayChange={()=>{}} mode="use" surface={{kind:'page',id:story.document.pages[0].id}} onSurfaceChange={()=>{}} onSelect={()=>{}} window={previewWindows[0]} bezel={false}/>);
  expect(view.container.querySelector('[data-label="room-0"]')).toBeNull();const selected=view.container.querySelector('[data-label="room-1"]');expect(selected?.getAttribute('fill')).toBe('#141414');expect(selected?.getAttribute('font-weight')).toBe('600');expect(selected?.getAttribute('data-selected')).toBe('true');expect(view.container.querySelector('[data-label="room-2"]')?.getAttribute('data-selected')).toBe('false');
});
