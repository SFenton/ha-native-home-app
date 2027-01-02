import { z } from 'zod/v4';
import { identifierSchema as id } from '../validation';
import { callServiceSchema, enabledWhenSchema, visibilityFields } from './expression';
import { label, navigationAction, symbolSlot, text, textValue } from './slots';
import { sequenceActionSchema } from './action-schema';
import { httpRequestAction } from './http-request';
import { localValueSchema } from './shell';

/**
 * Orientation and corner button groups for any surface that draws a picture: a robot's map today, an image or camera surface later.
 * The shapes are shared on purpose (`sh.surface-orientation@1`, `sh.surface-controls@1`); `legacy module` only says where they sit and
 * which commands its source supports. Design: `build/design/surface-controls.md`.
 */
const object = z.strictObject;

// MARK: Orientation

/**
 * How a picture is mirrored (`sh.surface-orientation@1`), after any rotation, in screen space. Both on is the owner's "invert". It lives with the
 * picture's source, so every drawing of that picture (map, area editor, report) agrees about left and right.
 */
export const surfaceOrientationSchema = object({ rotationDegrees: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]), flipHorizontal: z.boolean(), flipVertical: z.boolean() });
export type SurfaceOrientation = z.infer<typeof surfaceOrientationSchema>;
/** Whether an orientation changes anything: no object, or both flips off, draws the picture as before. */
export const flips = (orientation: SurfaceOrientation | undefined): boolean => Boolean(orientation?.flipHorizontal || orientation?.flipVertical);

// MARK: Controls

/** The four corners, in the order the app reads them. They are leading and trailing, so a right-to-left language swaps sides. */
export const surfaceCorners = ['top-leading', 'top-trailing', 'bottom-leading', 'bottom-trailing'] as const;
export type SurfaceCorner = typeof surfaceCorners[number];
export type SurfaceAxis = 'row' | 'column';
/** The most buttons in a group; the fit rule, not this limit, decides how many show. */
export const MAX_GROUP_BUTTONS = 8;

/** The surface's own action (a robot's Locate): it hides while the source cannot run it. */
const surfaceAction = object({ type: z.literal('surface'), command: z.enum(['reset-view', 'zoom-in', 'zoom-out', 'toggle-draw', 'clear-zones']) });
/** What a button does: a map action, a source command, a plain service call, or navigation. */
const buttonAction = z.union([surfaceAction, callServiceSchema, sequenceActionSchema, httpRequestAction, object({ type: z.literal('set-local'), stateId: id, value: localValueSchema }), navigationAction]);

/**
 * One button. The symbol and the label may follow a rule or an entity as a tile's buttons do (`sh.tile-disc-rules@1`); the label is what VoiceOver
 * and Voice Control read. `visibleWhen` and `enabledWhen` belong to a service call or navigation: a map action and a source command have state rules of their own.
 */
export const surfaceButtonSchema = object({
  id, icon: symbolSlot, label: z.union([label, textValue(80, false)]), hint: text(160).optional(),
  action: buttonAction, ...visibilityFields, enabledWhen: enabledWhenSchema.optional(),
});
export const surfaceGroupSchema = object({
  corner: z.enum(surfaceCorners), axis: z.enum(['row', 'column']),
  buttons: z.array(surfaceButtonSchema).min(1).max(MAX_GROUP_BUTTONS),
});
/** At most one group per corner. */
export const surfaceControlsSchema = z.array(surfaceGroupSchema).max(4);
export type SurfaceButton = z.infer<typeof surfaceButtonSchema>;
export type SurfaceGroup = z.infer<typeof surfaceGroupSchema>;
export type SurfaceControls = z.infer<typeof surfaceControlsSchema>;

// MARK: Defaults

// MARK: Validation

type Add = (code: 'invalid_value' | 'invalid_combination' | 'duplicate_id', pointer: string) => void;
/** What a source supports: the surface's own commands, the commands of the source, and which navigation. */
export interface ControlsSupport { surface: readonly string[]; navigation: readonly string[] }

/**
 * The checks the shape cannot hold: one group per corner, unique ids, each command known to the source, Locate once, and that a map action or a
 * source command carries no `visibleWhen` or `enabledWhen` (their state rules are the app's). `locate` must equal whether Locate is authored.
 */
export function validateSurfaceControls(controls: SurfaceControls, support: ControlsSupport, p: string, add: Add) {
  const corners = new Set<string>(), ids = new Set<string>();
  controls.forEach((group, i) => {
    if (corners.has(group.corner)) add('duplicate_id', `${p}/controls/${i}/corner`);
    corners.add(group.corner);
    group.buttons.forEach((button, j) => {
      const at = `${p}/controls/${i}/buttons/${j}`, action = button.action;
      if (ids.has(button.id)) add('duplicate_id', `${at}/id`);
      ids.add(button.id);
      if (action.type === 'surface') {
        if (!support.surface.includes(action.command)) add('invalid_combination', `${at}/action/command`);
      } else if (['push', 'present', 'select-tab', 'dismiss-then-push'].includes(action.type)) {
        if (!support.navigation.includes(action.type) || (action.type === 'present' && action.ifPresented !== 'reject')) add('invalid_combination', `${at}/action`);
      }
    });
  });
}
