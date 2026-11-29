import { appLaunchCapability } from './remote';
import { cameraTileFaceCapability, videoCameraSourceCapability } from './camera';
import { COLLECTION_LIST_APPEARANCE_CAPABILITY } from './collection-list-appearance';
import { DIAL_CAPTION_CONTEXT_CAPABILITY, DIAL_SYSTEM_INK_CAPABILITY, DIAL_TEMPERATURE_COMMAND_CAPABILITY } from './dial-control';
import { FORM_PRESENTATION_CAPABILITY } from './form-presentation';
import { navigationItemsGridCapability } from './navigation-grid';
import { REPEAT_PAGING_OPTIONS, REPEAT_PRESENTATION } from './repeat';
import { SHEET_REVEAL_CAPABILITY } from './sheet-reveal';
import { SHEET_SUBTITLE_CAPABILITY } from './sheet-subtitle';
import { WEATHER_BRIEFING_READS_CAPABILITY, WEATHER_CURRENT_READS_CAPABILITY, WEATHER_FORECAST_READS_CAPABILITY, WEATHER_HOURLY_RECORDS_CAPABILITY, WEATHER_SUMMARY_READS_CAPABILITY } from './model-reads';
import { WEATHER_MODE_SCOPE_CAPABILITY } from './weather-mode-scope';

/**
 * Capabilities the Studio compiler knows and the shipped app does not list yet (the pending set of the handshake). They are Studio-owned:
 * `contract/corpus/capabilities.pending.json` repeats this list and a test holds the two equal. `contract/corpus/capabilities.json` stays the
 * list the app declares. Each id here is exercised by a `pending-*` corpus case, which the Studio compiles and the shipped list refuses with
 * `unsupported_capability`. When the app ships an id, it moves from here to `capabilities.json` and to the explicit list in `compiler.ts`, and the generators
 * move its cases from `reject/` to `accept/` (`scripts/corpus-handshake.ts`).
 *
 * The four global-chrome ids (`global-chrome.ts`) are pending on the app's side too: native-home's compiler (PR #142) understands them only in a test scope, and its own
 * shipped list does not carry them until a runtime draws them.
 *
 * An id is mutable until a publication that uses it has been served: changes fold into `@1`. Afterwards a change of meaning is `@2`.
 */
export const pendingCompositionCapabilities: readonly string[] = [
  appLaunchCapability,
  'sh.avatar@1', 'sh.badge-nodes@1', 'sh.badge-spoken@1', 'sh.bed-scope-context@1', 'sh.bedside-power-disc@1', 'sh.bedside-tile-face@1',
  'sh.bound-climate-menus@1', 'sh.bound-climate-toggle@1', 'sh.bound-humidifier-boolean@1', 'sh.bound-humidifier-choice@1',
  'sh.bound-humidifier-scheduling@1', 'sh.bound-humidifier-timer@1', cameraTileFaceCapability, COLLECTION_LIST_APPEARANCE_CAPABILITY,
  'sh.component-values@1', 'sh.dial-bed-side-target@1', DIAL_CAPTION_CONTEXT_CAPABILITY, 'sh.dial-control@1', 'sh.dial-humidifier-number@1',
  DIAL_SYSTEM_INK_CAPABILITY, DIAL_TEMPERATURE_COMMAND_CAPABILITY, 'sh.dial-text-place@1', FORM_PRESENTATION_CAPABILITY,
  navigationItemsGridCapability, 'sh.humidifier-fault-notice@1',
  'sh.inline-alert-climate-away@1', 'sh.inline-alert-humidifier-fault@1', 'sh.light-tile-face@1',
  'sh.overview-tile-face@1',
  'sh.page-chrome-hide@1', 'sh.page-wide-open@1', 'sh.pinned-create-actions@1', `sh.${REPEAT_PAGING_OPTIONS}@1`, `sh.${REPEAT_PRESENTATION}@1`,
  'sh.room-device-expressions@1', 'sh.room-device-presentation@1', 'sh.room-tile-face@1', 'sh.row-humidifier-activities@1',
  'sh.sheet-levels@1', SHEET_REVEAL_CAPABILITY, SHEET_SUBTITLE_CAPABILITY, 'sh.shell-profile@1',
  'sh.stack-background-action@1', 'sh.status-pill-humidifier-info@1', 'sh.surface-ground@1', 'sh.tabs-visibility@1', 'sh.text-ticker-wrap@1',
  videoCameraSourceCapability, 'sh.wake-tile-face@1', WEATHER_BRIEFING_READS_CAPABILITY, WEATHER_CURRENT_READS_CAPABILITY,
  WEATHER_FORECAST_READS_CAPABILITY, WEATHER_HOURLY_RECORDS_CAPABILITY, WEATHER_MODE_SCOPE_CAPABILITY, WEATHER_SUMMARY_READS_CAPABILITY,
];
