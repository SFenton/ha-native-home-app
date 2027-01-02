import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { carouselLayout, carouselCurrentPage, type CarouselInput } from '../src/shared/composition/carousel-layout';
import type { CarouselPresentation } from '../src/shared/composition/carousel';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { compositionAssetManifestHash } from '../server/composition';

const root = path.resolve(import.meta.dirname, '../contract/corpus');
const base = JSON.parse(readFileSync(path.join(root, 'accept/fixture-composition-first-slice.json'), 'utf8'));
const index = JSON.parse(readFileSync(path.join(root, 'index.json'), 'utf8'));
const write = (name: string, value: unknown) => writeFileSync(path.join(root, name), `${JSON.stringify(value, null, 2)}\n`);
const count = (compact = 6, regular = 9): CarouselPresentation => ({ sizing: { type: 'count', compact, regular }, snap: 'page' });
const width = (minItemWidth = 44, maxItemWidth = 44): CarouselPresentation => ({ sizing: { type: 'width', minItemWidth, maxItemWidth }, snap: 'page' });
const page = (peek = 0): CarouselPresentation => ({ sizing: { type: 'page' }, snap: 'page', peek });
const cases = [
  { name: '370-page', width: 370, gap: 8, itemCount: 3, regular: false, presentation: page() },
  { name: '370-peek-32', width: 370, gap: 8, itemCount: 3, regular: false, presentation: page(32) },
  { name: '370-peek-64', width: 370, gap: 8, itemCount: 3, regular: false, presentation: page(64) },
  { name: '338-count', width: 338, gap: 0, itemCount: 24, regular: false, presentation: count() },
  { name: '744-edges', width: 744, gap: 0, itemCount: 24, regular: true, presentation: { ...count(), buttons: 'regular-width', buttonPlacement: 'edges' } },
  { name: '744-edges-boundary', width: 744, gap: 0, itemCount: 9, regular: true, presentation: { ...count(), buttons: 'regular-width', buttonPlacement: 'edges' } },
  { name: 'item-snap', width: 338, gap: 8, itemCount: 7, regular: false, presentation: { ...count(), snap: 'item' } },
  { name: 'item-snap-max-tie', width: 150, gap: 16, itemCount: 3, regular: false, presentation: { ...width(), snap: 'item', peek: 32 } },
  { name: 'item-snap-fit', width: 744, gap: 0, itemCount: 13, regular: true, presentation: { ...width(), snap: 'item' } },
  { name: 'width-cap', width: 500, gap: 8, itemCount: 3, regular: false, presentation: width(100, 120) },
  { name: 'two-rows', width: 338, gap: 8, itemCount: 12, regular: false, presentation: { ...count(3, 4), rows: 2 } },
  ...[0, 1, 2, 3].map(textStep => ({ name: `text-${textStep}`, width: 338, gap: 8, itemCount: 24, regular: false, textStep, presentation: { ...count(), sizing: { type: 'count', compact: 6, regular: 9, minimum: 2, scaleByTextSize: [1, .8, .5, .34] } } })),
  { name: 'one-page', width: 370, gap: 8, itemCount: 1, regular: false, presentation: page(64) },
  { name: 'empty', width: 370, gap: 8, itemCount: 0, regular: false, presentation: page(64) },
] as const;
write('carousel-layout.json', { format: 1, cases: cases.map(input => { const geometry = carouselLayout(input as CarouselInput); return { ...input, expected: geometry, currentAtMax: carouselCurrentPage(geometry.maxOffset, geometry) }; }) });
const node = { id: 'carousel', title: 'Carousel', type: 'carousel', layout: { span: 1 }, props: { ...page(), spacing: { type: 'token', name: 'm' } }, children: [{ id: 'carousel-child', title: 'Child', type: 'text', layout: { span: 1 }, props: { value: { type: 'literal', value: 'Page' }, style: 'body', unavailableText: 'Unavailable' }, visibleWhen: { type: 'viewer', isAdmin: true } }] };
const draft = structuredClone(base); draft.document.pages[2].components = [node]; draft.capabilities = compileCompositionDocument(draft.document).capabilities; draft.assetManifestSha256 = compositionAssetManifestHash(draft.document.assets);
write('accept/grammar-visible-when-in-carousel.json', draft);
index.cases = index.cases.filter((entry: { file: string }) => entry.file !== 'accept/grammar-visible-when-in-carousel.json');
index.cases.push({ file: 'accept/grammar-visible-when-in-carousel.json', outcome: 'accept', note: 'A carousel allows visibility rules on direct children.' });
write('index.json', index);
