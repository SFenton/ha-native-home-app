import { capabilitiesOf } from '../composition-editor';
import type { CompositionDocument } from '../shared/composition/schema';
import { pendingCompositionCapabilities } from '../shared/composition/pending';

/** The Studio's words for a pending capability, where it has one an author would know; any other id is named by its own words. */
const pendingNames: Record<string, string> = {
  'sh.app-launch-tile@1': 'App Launch Action Tile',
  'sh.camera-tile-face@1': 'Camera Preview State Tile',
  'sh.grid-navigation-items@1': 'Navigation Items Tile Grid',
  'sh.video-camera-source@1': 'Video with Camera Source',
  'sh.bedside-tile-face@1': 'Native Bed tile face',
  'sh.room-tile-face@1': 'Room State Tile face',
  'sh.light-tile-face@1': 'Light Level State Tile face',
  'sh.overview-tile-face@1': 'Status Overview State Tile face',
  'sh.wake-tile-face@1': 'Native Wake tile face',
  'sh.dial-caption-context@1': 'Formatted dial caption',
  'sh.dial-temperature-command@1': 'Authored thermostat dial',
  'sh.form-presentation@1': 'Form presentation',
  'sh.sheet-reveal@1': 'Grouped sheet reveal',
  'sh.weather-mode-scope@1': 'Weather mode reset',
  'sh.weather-current-reads@1': 'Current weather values',
  'sh.weather-forecast-reads@1': 'Weather forecast values',
};

const used = new WeakMap<object, string[]>();
/** The pending capability ids a document declares: features the shipped app does not list yet. A publication that declares one is refused by the app until it updates. */
export function pendingCapabilitiesUsed(document: CompositionDocument): string[] {
  const known = used.get(document);
  if (known) return known;
  // A document that does not compile has no manifest to warn about; its problems are shown instead.
  const ids = capabilitiesOf(document).filter(id => pendingCompositionCapabilities.includes(id));
  used.set(document, ids);
  return ids;
}

/** The warning for a document that uses pending capabilities, or undefined when it uses none. */
export function pendingUseWords(document: CompositionDocument): string | undefined {
  const ids = pendingCapabilitiesUsed(document);
  if (!ids.length) return undefined;
  const names = ids.map(id => pendingNames[id] ?? id.replace(/^sh\./, '').replace(/@\d+$/, '').replace(/-/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase()));
  const list = names.length > 2 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(' and ');
  return `This project uses ${list}, which the app does not have yet. The app refuses a publication that uses it until the app updates.`;
}
