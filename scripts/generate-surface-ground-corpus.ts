import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { placeCase, shippedCapabilities, shippedIssue } from './corpus-handshake';

const root = path.resolve(import.meta.dirname, '../contract/corpus');
const indexPath = path.join(root, 'index.json');
const envelope = JSON.parse(readFileSync(path.join(root, 'accept/family-sheet-fit.json'), 'utf8'));
envelope.document.dataSources.push({
  id: 'source-weather-ground', kind: 'model', model: 'home-weather@1',
  inputs: {
    weatherEntityId: { type: 'literal', value: 'weather.demo_home' },
    sunEntityId: { type: 'literal', value: 'sun.demo_sun' },
    units: 'source@1',
  },
});
const modal = envelope.document.modals[0];
modal.layout.ground = { type: 'scene', preset: 'weather-atmosphere@1', sourceId: 'source-weather-ground' };
modal.presentation.appearance = 'dark';
modal.presentation.adaptive = false;
modal.presentation.fullScreen = false;
envelope.capabilities = compileCompositionDocument(envelope.document, { tileInkDefault: false }).capabilities;
const placed = placeCase(
  'pending-surface-ground-weather-atmosphere',
  'A modal-root Weather atmosphere uses the existing home-weather model and waits for the surface-ground target capability.',
  'accept',
  shippedIssue(shippedCapabilities(root), envelope.capabilities),
  undefined,
);
writeFileSync(path.join(root, placed.file), `${JSON.stringify(envelope)}\n`);
const index = JSON.parse(readFileSync(indexPath, 'utf8'));
index.cases = index.cases.filter((item: { file: string }) => !/^reject\/pending-surface-ground-/.test(item.file));
index.cases.push(placed.entry);
writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);
