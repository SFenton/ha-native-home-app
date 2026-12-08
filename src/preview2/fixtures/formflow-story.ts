import corpus from '../../../contract/corpus/reject/pending-form-flow-add-item.json';
import type { CompositionDocument, CompositionNode } from '../../shared/composition/schema';
import type { Json } from '../../shared/types';
import { houseFrom, type House } from '../projections';

const found = {
  found: true,
  product: {
    id: 42, name: 'Garden Tomatoes', brand: 'Pantry Co', category: 'canned', image_url: '',
    default_quantity: 1, unit: 'can', notes: '', package_unit: 'can', nutriments: {}, barcode: '1234567890123',
    prepared_food: false, title: 'Garden Tomatoes',
  },
};
export const formflowStorySamples: Record<string, { name: string; json: Json }[]> = {
  resolve: [
    { name: 'Found', json: found },
    { name: 'Not found', json: { found: false } },
  ],
  prepare: [
    { name: 'Found', json: { success: true, id: '42', product_fingerprint: 'garden-tomatoes', prepared_food: false } },
    { name: 'Barcode used', json: { success: false, message: 'This barcode is already used.' } },
  ],
  suggest: [
    { name: 'Found', json: { success: true, location: 'dispensa', source: 'history_barcode' } },
    { name: 'Unknown', json: { success: true, location: 'unknown' } },
  ],
  readExpiry: [
    { name: 'Found', json: { success: true, found: true, expiry_date: '2027-01-31' } },
    { name: 'Not found', json: { success: false, found: false, error: 'No date was found.' } },
  ],
  add: [
    { name: 'Found', json: { success: true } },
    { name: 'Barcode used', json: { success: false, message: 'This barcode is already used.' } },
  ],
};

/** The Add Item story in all three Preview2 device frames. No service or physical camera is used. */
export function formflowStory(): { document: CompositionDocument; house: House } {
  const document = structuredClone(corpus.document) as unknown as CompositionDocument;
  const form = document.pages[2].components[0] as CompositionNode;
  if (form.type !== 'form') throw new Error('The form-flow story needs its form fixture');
  form.id = 'scan-item';
  form.title = 'Add Item';
  document.navigation = { ...document.navigation, initialPageId: document.pages[2].id };
  return { document, house: houseFrom({ states: [] }) };
}

export const FAKE_CAPTURE =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=';
