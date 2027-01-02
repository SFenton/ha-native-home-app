// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay } from '../src/preview2/projections';
import { pictureSurfaceStory } from '../src/preview2/fixtures/picture-surface-story';
import home from '../src/preview2/fixtures/home-domains.json';
import type { CompositionDocument } from '../src/shared/composition/schema';
it('renders a generic surface and screen-space controls', () => { const story = pictureSurfaceStory(home.document as unknown as CompositionDocument); const view = render(<Preview2 document={story.document} house={story.house} overlay={emptyOverlay} onOverlayChange={() => {}} mode="use" surface={{ kind: 'page', id: story.document.pages[0].id }} onSurfaceChange={() => {}} onSelect={() => {}} window={previewWindows[0]} bezel={false}/>); expect(view.container.querySelector('.sh-surface')).not.toBeNull(); expect(view.container.querySelector('.sh-dv-ctl-layer')).not.toBeNull(); });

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
