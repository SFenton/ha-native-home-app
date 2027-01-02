import { expect, it } from 'vitest';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { pictureSurfaceStory } from '../src/preview2/fixtures/picture-surface-story';
import home from '../src/preview2/fixtures/home-domains.json';
import type { CompositionDocument } from '../src/shared/composition/schema';
it('compiles the generic primitive and rejects a non-list selection', () => {
  const story = pictureSurfaceStory(home.document as unknown as CompositionDocument);
  expect(compileCompositionDocument(story.document).capabilities).toContain('sh.picture-surface@1');
  story.document.localState = story.document.localState!.map(field => field.id === 'zones' ? { id: 'zones', type: 'boolean', initial: false } : field);
  expect(() => compileCompositionDocument(story.document)).toThrow();
});
