// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay } from '../src/preview2/projections';
import { pictureSurfaceStory } from '../src/preview2/fixtures/picture-surface-story';
import home from '../src/preview2/fixtures/home-domains.json';
import type { CompositionDocument } from '../src/shared/composition/schema';
it('renders a generic surface and screen-space controls', () => { const story = pictureSurfaceStory(home.document as unknown as CompositionDocument); const view = render(<Preview2 document={story.document} house={story.house} overlay={emptyOverlay} onOverlayChange={() => {}} mode="use" surface={{ kind: 'page', id: story.document.pages[0].id }} onSurfaceChange={() => {}} onSelect={() => {}} window={previewWindows[0]} bezel={false}/>); expect(view.container.querySelector('.sh-surface')).not.toBeNull(); expect(view.container.querySelector('.sh-dv-ctl-layer')).not.toBeNull(); });
