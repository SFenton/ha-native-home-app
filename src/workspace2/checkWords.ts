import type { CompositionDocument } from '../shared/composition/schema';
import type { CompositionIssue } from '../shared/composition/json';
import { buildDocumentIndex, type SelectionKey } from '../preview2/model';
import { componentReferences } from '../shared/composition/components';
import { valueAt } from '../composition-editor';
import { labelFor, mechanicalLabel, valueWords } from './labels';
import { typeName } from './util';
import { sourceName } from './dialogs/sources';
import { modelDomains } from './add/sources';
import { domainName } from './pickers/entities';
import type { DialogKey } from './projectDialogs';
import type { PanelKind } from './useWorkspace2';

/** Where choosing a Checks row goes: a selection in the preview, a Project panel, a Project dialog, or a Logic Template's editor. Every problem has one. */
export type Destination = { select: SelectionKey } | { panel: PanelKind } | { dialog: DialogKey } | { logic: string };
type Path = readonly (string | number)[];

/** What an issue concerns: the thing by name, the field by its label (when the path names one), and where to go. */
export interface Target {
  place: string; go: Destination; select?: SelectionKey; field?: string; rel: Path; owner?: 'node' | 'other';
  /** The document path of the field the issue names, so choosing the row can focus it. */
  fieldPath?: Path;
}

const entityId = /^[a-z][a-z0-9_]*\.[a-z0-9_]+$/;
const quoted = (value: unknown) => typeof value === 'string' && value && value.length <= 40 ? ` “${value}”` : '';

/** Keys of the rule and operand grammar the label map does not name, in a person's words. */
const plain: Record<string, string> = { of: 'Conditions', in: 'States', args: 'Operands', as: 'Read as', above: 'Above', below: 'Below', pattern: 'Text pattern', items: 'Items' };

/** The label a path ends in: authored when the map has it, else the key in words, with the list item it sits in. */
export function fieldName(owner: string, rel: Path): string | undefined {
  // A node's own kind is not a row the person edits, so a clash over it is about the node, not a field.
  if (owner !== 'project' && rel.length === 1 && rel[0] === 'type') return undefined;
  // A literal wrapper (`entityId/value`) is the same field as the wrapper.
  const parts = rel.slice(0, rel.length > 1 && rel.at(-1) === 'value' ? -1 : undefined);
  const authored = (parts.length ? labelFor(owner, parts) : undefined) ?? (parts.length !== rel.length ? labelFor(owner, rel) : undefined);
  if (authored) return authored.label;
  const keyAt = parts.map((part, at) => typeof part === 'string' ? at : -1).filter(at => at >= 0).at(-1);
  if (keyAt === undefined) return undefined;
  const item = [parts[keyAt - 1], parts[keyAt + 1]].find((part): part is number => typeof part === 'number');
  const key = String(parts[keyAt]);
  // An action's data fields are named by their key, so "v" reads as a field of the call, not a letter.
  const label = parts[keyAt - 1] === 'fields' ? `Data field “${key}”` : plain[key] ?? mechanicalLabel(key);
  return item === undefined ? label : `${label} (item ${item + 1})`;
}

/** A source's name for a sentence: its model or entity, with its id when two sources share the name. */
function sourcePlace(document: CompositionDocument, at: number): string {
  const source = document.dataSources[at];
  if (!source) return 'Data';
  const name = sourceName(source);
  return `Data source ${document.dataSources.filter(item => sourceName(item) === name).length > 1 ? `${name} (${source.id})` : name}`;
}

/** The part of the project a path outside every page, sheet and tab belongs to, by name, with where to edit it. */
function projectPart(document: CompositionDocument, path: Path): { place: string; go: Destination; rel: Path } {
  const [root, at, ...rest] = path;
  const index = typeof at === 'number' ? at : -1;
  switch (root) {
    case 'dataSources': return { place: sourcePlace(document, index), go: { dialog: 'data' }, rel: rest };
    case 'logicLibrary': {
      const entry = document.logicLibrary?.[index];
      return entry ? { place: `In the Logic Template ${entry.name}`, go: { logic: entry.id }, rel: rest } : { place: 'Logic Templates', go: { dialog: 'json' }, rel: path };
    }
    case 'localState': return { place: document.localState?.[index] ? `Local state ${document.localState[index].id}` : 'Local State', go: { dialog: 'local-state' }, rel: rest };
    case 'liveActivities': return { place: document.liveActivities[index] ? `Live Activity ${document.liveActivities[index].title}` : 'Live Activities', go: { dialog: 'live' }, rel: rest };
    case 'bootstrap': return { place: 'App Launch', go: { dialog: 'launch' }, rel: path.slice(1) };
    case 'extensions': {
      if (at === 'media') {
        const media = document.extensions?.media?.[Number(path[2])];
        return { place: media ? `Media notification ${media.title}` : 'Media notifications', go: { dialog: 'live' }, rel: path.slice(3) };
      }
      const route = at === 'routes' ? document.extensions?.routes[Number(path[2])] : undefined;
      return { place: route ? `Link ${route.title}` : 'Links', go: { dialog: 'links' }, rel: route ? path.slice(3) : path.slice(1) };
    }
    case 'theme': case 'assets': return { place: 'Wallpaper', go: { panel: 'wallpaper' }, rel: path.slice(1) };
    case 'navigation': return at === 'chrome' ? { place: 'Tabs and header buttons', go: { panel: 'header' }, rel: path.slice(2) } : { place: 'Tabs', go: { panel: 'tabs' }, rel: path.slice(1) };
    case 'stateStyles': return { place: 'State Styles', go: { panel: 'styles' }, rel: path.slice(1) };
    case 'name': return { place: 'Project name', go: { dialog: 'rename' }, rel: [] };
    default: return { place: 'Project', go: { dialog: 'json' }, rel: path };
  }
}

/** The keys that hold words a person types, so a missing one is an empty field, not a missing setting. */
const textKeys = new Set(['title', 'label', 'subtitle', 'detail', 'menuLabel', 'name', 'placeholder']);
/** An emptied or missing text field: a blank string, or a text key that is not there. */
const emptyText = (value: unknown, target: Target) => Boolean(target.field) && (typeof value === 'string' ? value.trim() === '' : value === undefined && (textKeys.has(String(target.rel.at(-1))) || target.rel.at(-2) === 'words'));

/** A node's name for a sentence: its title, or, when it has none, "Untitled action tile in <Section>" by where it sits. */
function nodePlace(document: CompositionDocument, key: SelectionKey, node: { type: string; title?: string; args?: { title?: string } }): string {
  const index = buildDocumentIndex(document);
  const at = index.get(key)?.path;
  const raw = at ? valueAt(document, [...at]) as { type?: string; args?: { title?: string } } | undefined : undefined;
  const title = (raw?.type === 'component-ref' ? raw.args?.title?.trim() : undefined) || (node.type === 'component-ref' ? node.args?.title?.trim() : undefined) || node.title?.trim();
  if (title) return title;
  const holder = index.ancestors(key).reverse().map(at => {
    const entry = index.get(at);
    if (entry?.node) return entry.node.title?.trim();
    if (entry?.kind === 'page' || entry?.kind === 'modal') return document[entry.kind === 'page' ? 'pages' : 'modals'][entry.path[1] as number]?.title?.trim();
    return undefined;
  }).find(Boolean);
  return `Untitled ${typeName(node).toLowerCase()}${holder ? ` in ${holder}` : ''}`;
}

/** A page or sheet's name for a sentence: its title, or "Untitled page" with where it sits (the tab that opens it, else the one before it). */
function surfacePlace(document: CompositionDocument, kind: 'page' | 'modal', at: number): string {
  const surface = document[kind === 'page' ? 'pages' : 'modals'][at];
  const title = surface?.title?.trim();
  if (title) return title;
  const word = kind === 'page' ? 'page' : 'sheet';
  const tab = kind === 'page' ? document.navigation.tabs.find(item => item.pageId === surface?.id) : undefined;
  if (tab) return `Untitled ${word} in the ${tab.label} tab`;
  const before = document[kind === 'page' ? 'pages' : 'modals'][at - 1];
  return before ? `Untitled ${word} after ${before.title?.trim() || `Untitled ${word}`}` : `Untitled ${word}, the first ${word}`;
}

/** The thing a document path stands for, by name: the deepest node, page, sheet or tab it passes through, else the part of the project. */
export function targetOf(document: CompositionDocument, path: Path): Target {
  const index = buildDocumentIndex(document);
  // A problem inside a saved component's body is named by the component and goes to its first use; a component nobody uses goes to its own JSON.
  const entryAt = path[0] === 'componentLibrary' && typeof path[1] === 'number' ? document.componentLibrary?.[path[1]] : undefined;
  const use = entryAt ? componentReferences(document).find(item => item.ref.componentId === entryAt.id) : undefined;
  const instance = use ? `node:${use.ref.id}` as SelectionKey : undefined;
  for (let length = path.length; length > 0; length--) {
    const isBodyRoot = instance !== undefined && length === 3 && path[2] === 'node' && entryAt !== undefined;
    const key = isBodyRoot ? instance : index.keyAt(path.slice(0, length), instance);
    const entry = key ? index.get(key) : undefined;
    if (!entry) continue;
    const rel = path.slice((entry.bodyPath ?? entry.path).length);
    if (entry.node) { const field = fieldName(entry.node.type, rel); return { place: entryAt ? `In the template ${entryAt.name}` : nodePlace(document, entry.key, entry.node), select: entry.key, go: { select: entry.key }, rel, field, owner: 'node', fieldPath: field ? path : undefined }; }
    if (entry.dangling) { const field = fieldName(entry.dangling.type, rel); return { place: nodePlace(document, entry.key, entry.dangling), select: entry.key, go: { select: entry.key }, rel, field, owner: 'node', fieldPath: field ? path : undefined }; }
    if (entry.kind === 'page' || entry.kind === 'modal') {
      const field = fieldName(entry.kind === 'page' ? 'page' : 'sheet', rel);
      return { place: surfacePlace(document, entry.kind, entry.path[1] as number), select: entry.key, go: { select: entry.key }, rel, field, owner: 'other', fieldPath: field ? path : undefined };
    }
    if (entry.kind === 'tab') { const field = fieldName('tab', rel); return { place: `Tab ${document.navigation.tabs[entry.path[2] as number]?.label ?? ''}`.trim(), select: entry.key, go: { select: entry.key }, rel, field, owner: 'other', fieldPath: field ? path : undefined }; }
  }
  const part = projectPart(document, path);
  const field = fieldName('project', part.rel);
  // A Logic Template's body is drawn by one row of its editor, not by a field per key: choosing the row focuses it.
  const inBody = 'logic' in part.go && part.rel[0] === 'body';
  return { place: part.place, go: part.go, rel: part.rel, field, owner: 'other', fieldPath: inBody ? ['logic-body'] : field ? path : undefined };
}

/** An emptied or missing text field: "Title is empty. Add a title." */
const emptyWords = (field: string) => `${field} is empty. Add ${/^[aeiou]/i.test(field) ? 'an' : 'a'} ${field.charAt(0).toLowerCase()}${field.slice(1)}.`;

const tooMany = (value: unknown) => Array.isArray(value) ? (value.length ? 'has more items than the app allows. Remove some.' : 'is empty. Add at least one.')
  : typeof value === 'string' ? 'is too long. Shorten it.' : typeof value === 'number' ? 'is outside the range the app allows. Change the number.' : 'is nested too deeply. Simplify it.';

/**
 * What to change, as a plain sentence about the field: "<Field> ... <what to do>". Each compiler code has its own wording, and a few
 * clashes the compiler reports as one code (a wrong kind of entity, a tile that cannot sit where it is) say what clashes.
 */
export function wordsFor(document: CompositionDocument, issue: CompositionIssue, target: Target, path: Path): string {
  const value = valueAt(document, [...path]);
  const f = target.field;
  const kindRow = target.owner === 'node';
  const end = String(path.at(-1));
  if (issue.pointer.includes('/follow') || issue.pointer.includes('/swipeFollow')) {
    if (issue.code === 'invalid_reference') return 'Linked Controls: Choose a control on this same page or sheet.';
    if (issue.code === 'binding_type') return 'Linked Controls: Choose a swiped state tile or slider that is not projected.';
    if (issue.code === 'duplicate_id') return 'Linked Controls: Choose each control only once.';
    if (issue.code === 'limit_exceeded') return 'Linked Controls: Choose at most 32 controls.';
    if (issue.code === 'invalid_combination' && end === 'display') return 'Linked Controls: Display cannot show Own Value while following. Choose Average of Linked or Brightest Linked.';
    if (issue.code === 'invalid_combination') return 'Linked Controls: A control cannot link to itself or another linked control. Choose sibling controls outside repeats and do not show Own Value while following.';
  }
  if (path.includes('onDragChange') && issue.code === 'invalid_combination') return `${f ?? 'While Dragging'}: A service call while dragging needs While Dragging or When Paused. Choose one, or use Set Local.`;
  if (end === 'confirmation' && issue.code === 'invalid_combination') return `${f ?? 'Ask first'}: A continuous call cannot ask first. Remove the confirmation.`;
  if (end === 'every' && issue.code === 'invalid_combination') return `${f ?? 'Every'}: Only at Detents is available on swipe tiles, not dials or sliders. Choose Step instead.`;
  if (end === 'minDelta' && issue.code === 'invalid_value') return `${f ?? 'Minimum change'}: Minimum Change must be at least Step and no more than the range. Change it.`;
  if (end === 'stopper' && issue.code === 'invalid_combination') return `${f ?? 'Stopper'}: Choose a stopper on a dial; swipe tiles and sliders do not take one.`;
  if (end === 'value' && (path.includes('onDragChange') || path.includes('onRelease')) && issue.code === 'invalid_combination') return `${f ?? 'Value'}: This local number cannot hold every value of the control. Change its bounds and step to match.`;
  switch (issue.code) {
    case 'unknown_reference': return `${f ?? 'This field'} must name a declared field. Choose a field.`;
    case 'unsupported_schema': return 'This project is saved in a version the app does not read. Open Edit as JSON and set the current version.';
    case 'unknown_field': return `${f ?? 'A setting'} is not one the app knows. Remove it.`;
    case 'unknown_variant': return `${f ?? 'A choice'}${quoted(value)} is not one the app supports. Pick one of the listed choices.`;
    case 'missing_required': return emptyText(value, target) && f ? emptyWords(f) : `${f ?? 'A required value'} is needed. Add it.`;
    case 'invalid_value': return emptyText(value, target) && f ? emptyWords(f) : `${f ?? 'A value'}${quoted(value)} is not allowed. Change it to a value the app accepts.`;
    case 'duplicate_key': return `${f ?? 'A setting'} appears twice. Delete one of them in Edit as JSON.`;
    case 'limit_exceeded':
      if (/\/values\/[^/]+$/.test(issue.pointer)) return `${f ? `${f}: ` : ''}This value is too large for one place. Shorten it.`;
      return `${f ?? 'A list'} ${tooMany(value)}`;
    case 'duplicate_id': return `${f ?? 'An ID'}${quoted(value)} is used twice. Give one of them a different name.`;
    case 'invalid_reference': return `${f ?? 'A link'}${quoted(value)} points to something that is not there. Choose one that exists.`;
    case 'binding_type': return `${f ?? 'The data'} reads data of the wrong kind for this. Choose a source or entity that fits.`;
    case 'capability_manifest_mismatch': return 'The list of features this project uses is out of date. Save it again.';
    case 'asset_integrity': return `${f ?? 'An image'} is missing or has changed. Choose the image again.`;
    case 'unsupported_capability':
      if (issue.capability === 'sh.component-ref@1') return 'Templates need a newer app than this one runs. Unlink them, or wait for the app to update.';
      if (issue.capability === 'sh.component-values@1') return 'Settings for colors, rules and numbers need a newer app than this one runs. Make them the same everywhere, or wait for the app to update.';
      if (issue.capability === 'sh.tab-blocks@1') return 'Shared areas in tabs need a newer app than this one runs. Put the controls in each tab, or wait for the app to update.';
      if (issue.capability === 'sh.tab-bar@1') return 'Tab bar settings need a newer app than this one runs. Use the default bar, or wait for the app to update.';
      if (issue.capability === 'sh.tile-swipe@1') return 'Swiping a tile needs a newer app than this one runs. Turn Swipe to Adjust off, or wait for the app to update.';
      if (issue.capability === 'sh.shell-profile@1') return 'Profile button settings need a newer app than this one runs. Clear them, or wait for the app to update.';
      if (issue.capability === 'sh.overlay@1') return 'Overlays need a newer app than this one runs. Remove it, or wait for the app to update.';
      if (issue.capability === 'sh.tile-parts@1') return 'Tile buttons and progress need a newer app than this one runs. Remove them, or wait for the app to update.';
      return issue.capability === 'sh.extended-tabs@1' ? 'The tab bar holds 5. Remove a tab.' : `${f ?? 'This'} needs a feature the app does not have yet. Remove it.`;
    case 'invalid_combination':
      // `layout/foldSide` (`sh.fold-sides@1`): Across the Top after a section that takes a side, or a side on a component that is not at the top of a page.
      if (issue.pointer.endsWith('/layout/foldSide')) return value === 'span' ? 'Partly Folded: Across the Top has to come before the first section that takes a side. Move it up, or choose a side.' : 'Partly Folded: only a page’s top-level sections take a side. Choose Automatic.';
      if (issue.pointer.endsWith('/props/presentation/initialFocus')) return 'Initial Focus must name a text field authored on this form. Choose one of its text fields.';
      if (issue.pointer.endsWith('/props/presentation/submitOnReturn')) return 'Save on Return uses normal saving, so it needs Initial Focus and Selection only off. Set both, or turn Save on Return off.';
      if (typeof value === 'string' && entityId.test(value)) {
        // The entity a source's own model reads: say which kinds it takes.
        const source = path[0] === 'dataSources' && path[2] === 'inputs' && path[3] === 'entityId' ? document.dataSources[Number(path[1])] : undefined;
        const domains = source && modelDomains(source);
        if (domains) return `${f ?? 'The entity'}${quoted(value)} is not ${domains.map(domain => domainName(domain).toLowerCase()).join(' or ')}, which this data needs. Choose one that is.`;
      }
      if (typeof value === 'string' && entityId.test(value)) return `${f ?? 'The entity'}${quoted(value)} is the wrong kind of entity here. Choose an entity of the kind it asks for.`;
      if (target.rel.length === 1 && target.rel[0] === 'type') return 'It cannot go inside the item that holds it. Move it somewhere that accepts it, or change its kind.';
      if (!f) return 'This item does not fit where it is. Move it, or change its settings.';
      return kindRow && target.rel.length ? `${f} does not work with this kind. Remove it, or change the kind.` : `${f} does not fit with the other settings here. Change ${f}, or the setting it clashes with.`;
  }
}
