import { COLLECTION_LIST_APPEARANCE_CAPABILITY } from './collection-list-appearance';
import { FORM_PRESENTATION_CAPABILITY } from './form-presentation';
import { BARCODE_SCANNER_CAPABILITY, FORM_FLOW_CAPABILITY, PHOTO_CAPTURE_CAPABILITY } from './form-flow';
import { WEATHER_MODE_SCOPE_CAPABILITY } from './weather-mode-scope';

/**
 * Capabilities the Studio compiler knows but the Studio publisher has not enabled. They are Studio-owned:
 * `contract/corpus/capabilities.pending.json` repeats this list and a test holds the two equal. `contract/corpus/capabilities.json` stays the
 * list the app declares. Each id here is exercised by a `pending-*` corpus case, which the Studio compiles and the shipped list refuses with
 * `unsupported_capability`. When the app ships an id, it moves from here to `capabilities.json` and to the explicit list in `compiler.ts`, and the generators
 * move its cases from `reject/` to `accept/` (`scripts/corpus-handshake.ts`).
 *
 * An id is mutable until a publication that uses it has been served: changes fold into `@1`. Afterwards a change of meaning is `@2`.
 */
export const pendingCompositionCapabilities: readonly string[] = [
  'sh.avatar@1', 'sh.badge-nodes@1', 'sh.badge-spoken@1', BARCODE_SCANNER_CAPABILITY, COLLECTION_LIST_APPEARANCE_CAPABILITY,
  'sh.component-values@1', 'sh.dial-text-place@1', FORM_FLOW_CAPABILITY, FORM_PRESENTATION_CAPABILITY,
  'sh.page-chrome-hide@1', 'sh.page-wide-open@1', PHOTO_CAPTURE_CAPABILITY, 'sh.pinned-create-actions@1', 'sh.room-device-expressions@1',
  'sh.shell-profile@1', 'sh.surface-ground@1', 'sh.tabs-visibility@1', 'sh.wake-tile-face@1', WEATHER_MODE_SCOPE_CAPABILITY,
];
