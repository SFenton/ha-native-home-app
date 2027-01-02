import { compileCompositionDocument } from './compiler';
import { remoteAppIssues, remoteAppViewSchema } from './device-providers';
import { CompositionValidationError } from './json';
import { remoteControlSchema } from './remote';
import type { CompositionDocument, CompositionNode } from './schema';
import { compositionSymbol } from './workspace';
import { lightTile, powerTile, withTemplates, templateRef, type InstalledTemplate, type TemplateNeed } from './templates';

function lightSheetModal({ id, title, icon, idPrefix, group, members, installed }: { id: string; title: string; icon: string; idPrefix: string; group?: { entityId: string }; members: { entityId: string; title: string; icon?: string }[]; installed: ReadonlyMap<string, InstalledTemplate> }): CompositionDocument['modals'][number] {
  const ref = (id: string, title: string, entityId: string, icon: string) => { const template = entityId.startsWith('light.') ? lightTile : powerTile; const entry = installed.get(template.id); if (!entry) throw new Error(`The ${template.name} template has not been installed.`); return templateRef(template, id, entry, { entityId, name: title, icon }); };
  const section = (id: string, header: string, children: CompositionNode[]): CompositionNode => ({ id, title: header || 'Lights', type: 'section', layout: { span: 1 }, props: { header, footer: '', style: 'plain', density: 'thin', hasGlyphs: true, spacing: { type: 'token', name: 'm' } }, children });
  const tiles = members.map((member, index) => ref(`${idPrefix}-member-${index + 1}`, member.title, member.entityId, member.icon ?? 'lightbulb'));
  const grid: CompositionNode = { id: `${idPrefix}-grid`, title: 'Lights', type: 'tile-grid', layout: { span: 1 }, props: { minimum: 'tile-dynamic-type@1', maxColumns: 2, spacing: { type: 'token', name: 'm' }, equalRowHeights: true, shortRow: 'share', fold: 'container' }, children: tiles };
  const components = members.length === 1 ? [section(`${idPrefix}-section`, '', tiles)] : [section(`${idPrefix}-section`, 'Lights', [grid])];
  if (group && members.length !== 1) components.unshift(section(`${idPrefix}-all-section`, '', [ref(`${idPrefix}-all`, 'All Lights', group.entityId, 'lightbulb.2')]));
  return { id, title, icon: compositionSymbol(icon), parameters: {}, toolbar: { type: 'replace', groups: [] }, layout: { type: 'column', padding: { top: { type: 'token', name: 'xl' }, leading: { type: 'token', name: 'l' }, bottom: { type: 'token', name: 'l' }, trailing: { type: 'token', name: 'l' } }, spacing: { type: 'token', name: 'l' }, maxWidth: { type: 'points', value: 720 }, scroll: 'content-fit@1', chrome: 'canonical-page@1', ground: 'host' }, presentation: { type: 'sheet', width: 'page', height: { type: 'full' }, appearance: 'system', placement: 'canonical-sheet@1', grabber: 'canonical', navigation: 'local-stack@1', close: { type: 'close', visibility: 'all-depths', placement: 'trailing', rail: 'automatic', guard: { type: 'none' } } }, components };
}

type J = Record<string, any>;

/** One house-config behaviour the import could not express, with the field it came from. */
export interface HouseImportNote { path: string; reason: string }

/** What an import did to the draft. `document` is the draft with the missing layout parts added. */
export interface HouseImportResult {
  document: CompositionDocument;
  /** Ids of the sources and surfaces the import added. */
  added: string[];
  /** Ids the draft already authors; the import left them untouched. */
  kept: string[];
  /** House-config behaviour that has no expression in the publication, by field path. */
  dropped: HouseImportNote[];
}

const identifier = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/;
const roomKinds = new Set(['air', 'appliance', 'fan', 'grill', 'laundry',
  'light', 'media', 'power', 'vacuum', 'vent', 'wake-light']);
const literal = (value: string) => ({ type: 'literal', value });
const isRecord = (value: unknown): value is J => typeof value === 'object' && value !== null && !Array.isArray(value);
const list = (value: unknown): J[] => Array.isArray(value) ? value.filter(isRecord) : [];

/**
 * The icon names the import knows; any other house icon falls back to the generic symbol and is reported. The names agree with
 * the native app's own icon map (`HassDesign/SymbolMap.swift`), so a room card shows the symbol the app already uses for that icon.
 */
const symbols: Record<string, string> = {
  'mdi:lightbulb-group': 'lightbulb.2', 'mdi:lightbulb': 'lightbulb', 'mdi:thermometer': 'thermometer.medium', 'mdi:sofa': 'sofa',
  'mdi:bed': 'bed.double', 'mdi:air-filter': 'wind', 'mdi:fan': 'fan', 'mdi:door': 'door.left.hand.closed',
  'mdi:motion-sensor': 'figure.walk.motion', 'mdi:window-closed': 'window.vertical.closed', 'mdi:air-purifier': 'air.purifier',
  'mdi:robot-vacuum': 'robotic.vacuum', 'mdi:remote': 'appletvremote.gen4', 'mdi:weather-sunset-up': 'sunrise', 'mdi:apple': 'apple.logo',
  'mdi:controller': 'gamecontroller', 'mdi:gamepad': 'gamecontroller', 'mdi:dishwasher': 'dishwasher',
  'mdi:grill': 'flame', 'mdi:microsoft-xbox': 'gamecontroller', 'mdi:gamepad-variant': 'gamecontroller',
  'mdi:server': 'server.rack', 'mdi:microsoft-windows': 'pc',
  'mdi:projector': 'videoprojector', 'mdi:television': 'tv', 'mdi:washing-machine': 'washer', 'mdi:tumble-dryer': 'dryer',
  'mdi:garage': 'door.garage.closed', 'mdi:heat-wave': 'heat.waves',
};
/** A house colour channel (0 to 1) as the publication's 0 to 255 channel. */
const channel = (value: unknown) => Math.max(0, Math.min(255, Math.round(Number(value ?? 0) * 255)));
const solidRgb = (color: J) => ({ type: 'solid-rgb', red: channel(color.red), green: channel(color.green), blue: channel(color.blue) });

/**
 * Adds the layout house configuration used to carry to `draft`: chores pages as `todo-collection@1` sources and the rooms the
 * draft does not yet author as pages of room cards. An exact generic light-group sheet is composed from its authored group and
 * member entities; other sheet references remain unlinked. Nothing the draft already authors is changed: a source or page whose
 * id (or, for a room, whose room id) is present is left alone and listed in `kept`. A part the publication cannot express is
 * left out and listed in `dropped` by its house-config field path. Each added part is compiled on its own, and one that the
 * compiler refuses is rolled back and reported rather than failing the import.
 */
export function importHouseLayout(draft: CompositionDocument, houseConfig: Record<string, unknown>): HouseImportResult {
  const result: HouseImportResult = { document: structuredClone(draft), added: [], kept: [], dropped: [] };
  importChores(result, isRecord(houseConfig.chores) ? houseConfig.chores : {});
  const bedroom = isRecord(houseConfig.bedroom) ? houseConfig.bedroom : {};
  const bedIds = new Set(list(bedroom.beds).flatMap(bed => typeof bed.id === 'string' ? [bed.id] : []));
  importRooms(result, isRecord(houseConfig.rooms) ? houseConfig.rooms : {}, bedIds, isRecord(houseConfig.media) ? houseConfig.media : {});
  return result;
}

/** Adds `apply`'s edits to the document, keeping them only when the whole document still compiles. */
function attempt(result: HouseImportResult, path: string, apply: (document: CompositionDocument) => void): boolean {
  const candidate = structuredClone(result.document);
  try { apply(candidate); compileCompositionDocument(candidate); } catch (error) {
    const issue = error instanceof CompositionValidationError ? error.issues[0] : undefined;
    result.dropped.push({ path, reason: issue ? `The compiler refused it (${issue.code} at ${issue.pointer}).` : error instanceof Error && /at most/.test(error.message) ? error.message : 'The compiler refused it.' });
    return false;
  }
  result.document = candidate;
  return true;
}

// MARK: Chores

function importChores(result: HouseImportResult, chores: J) {
  const people = list(chores.people);
  const links = list(chores.quickLinks);
  list(chores.pages).forEach((page, index) => {
    const path = `chores.pages[${index}]`;
    const sourceId = `records-${page.id}`;
    if (typeof page.id !== 'string' || !identifier.test(sourceId)) {
      result.dropped.push({ path: `${path}.id`, reason: 'The id cannot name a publication source.' }); return;
    }
    if (result.document.dataSources.some(source => source.id === sourceId)) { result.kept.push(sourceId); return; }
    const notes: HouseImportNote[] = [];
    const link = links.find(item => item.pageId === page.id);
    const linkIndex = link ? links.indexOf(link) : -1;
    if (link?.tint) notes.push({ path: `chores.quickLinks[${linkIndex}].tint`, reason: 'Tiles are coloured by their family, not a stored colour.' });
    if (link?.countsGroceries) notes.push({ path: `chores.quickLinks[${linkIndex}].countsGroceries`, reason: 'The count subtitle is authored on the navigation tile.' });
    const lists = list(page.lists).map((item, listIndex) => {
      if (item.countBucket) notes.push({ path: `${path}.lists[${listIndex}].countBucket`, reason: 'Count buckets are not part of a todo collection.' });
      const entry: J = {
        title: item.title, entityId: literal(item.entityId),
        hideCompleted: item.hideCompleted !== false, hideWhenNoOpenItems: item.hideWhenNoOpenItems === true,
      };
      if (typeof item.completionScript === 'string') entry.completionScript = literal(item.completionScript);
      if (Array.isArray(item.userIds) && item.userIds.length > 0) {
        entry.visibleWhen = { type: 'viewer', userIds: item.userIds };
        entry.whenUnknown = 'hide';
      }
      return entry;
    });
    const action = isRecord(page.addAction) ? page.addAction : {};
    let addAction: J | undefined;
    if (isRecord(action.assignedTask)) addAction = { type: 'task', defaultAssignee: String(action.assignedTask.defaultAssignee ?? '') };
    else if (isRecord(action.groceryItem)) addAction = { type: 'grocery', entityId: literal(action.groceryItem.entityId) };
    else if (isRecord(action.adminTodo)) addAction = { type: 'admin', entityId: literal(action.adminTodo.entityId) };
    if (!addAction) { result.dropped.push({ path: `${path}.addAction`, reason: 'Unknown add action; the page was not imported.' }); return; }
    if (Boolean(page.hasTaskForm) !== (addAction.type === 'task')) {
      notes.push({ path: `${path}.hasTaskForm`, reason: 'The task form follows the add action; the stored flag disagrees and is ignored.' });
    }
    const inputs: J = {
      title: page.title, lists, addAction,
      hideListHeaders: page.hideListHeaders === true, hiddenByVacation: page.hiddenByVacation === true,
      empty: { title: page.emptyTitle ?? '', description: page.emptyDescription ?? '' },
    };
    const residentKey = page.resident ?? link?.resident;
    const person = people.find(item => item.key === residentKey);
    if (typeof residentKey === 'string' && person) {
      inputs.personalization = { residentId: residentKey, ownTitle: 'Your Chores', otherTitle: `${person.name}'s Chores` };
    } else if (residentKey !== undefined) {
      notes.push({ path: `${path}.resident`, reason: 'The resident is not among chores.people; the page is not personalised.' });
    }
    const source = { id: sourceId, kind: 'model', model: 'todo-collection@1', inputs } as unknown as CompositionDocument['dataSources'][number];
    if (attempt(result, path, document => { document.dataSources.push(source); })) {
      result.added.push(sourceId);
      result.dropped.push(...notes);
    }
  });
}

// MARK: Rooms

const roomAliases = (id: string) => [id, `room-${id}`, `page-${id}`];
const validRoomId = (id: unknown): id is string => typeof id === 'string' && identifier.test(`room-${id}`);

/** Whether the draft already authors this room: a page, source, navigation item or node carries its id. */
function authorsRoom(document: CompositionDocument, roomId: string): boolean {
  const names = new Set(roomAliases(roomId));
  const seen = (value: unknown): boolean => {
    if (Array.isArray(value)) return value.some(seen);
    if (!isRecord(value)) return false;
    return (typeof value.id === 'string' && names.has(value.id)) || Object.values(value).some(seen);
  };
  return seen(document.pages) || seen(document.modals) || seen(document.dataSources);
}

function importRooms(result: HouseImportResult, rooms: J, bedIds: ReadonlySet<string>, media: J) {
  const items = list(rooms.items);
  const lightGroups = list(rooms.lightGroups);
  const pages = list(rooms.pages);
  const remotes = Array.isArray(media.remotes) ? media.remotes : [];
  const reservedRoomIds = new Set(pages.flatMap(({ id }) => validRoomId(id) ? roomAliases(id) : []));
  if (list(rooms.quickLinks).length > 0) result.dropped.push({ path: 'rooms.quickLinks', reason: 'Quick links are authored as navigation tiles on a page.' });
  if (isRecord(rooms.grid) && Object.keys(rooms.grid).length > 0) result.dropped.push({ path: 'rooms.grid', reason: 'The grid is authored as a room-navigation grid.' });
  pages.forEach((room, index) => {
    const path = `rooms.pages[${index}]`;
    for (const key of Object.keys(room)) {
      if (!['id', 'title', 'overviewCards', 'sections'].includes(key)) result.dropped.push({ path: `${path}.${key}`, reason: 'Not part of a room page the publication can express.' });
    }
    const roomId = room.id;
    if (!validRoomId(roomId)) {
      result.dropped.push({ path: `${path}.id`, reason: 'The id cannot name a publication page.' }); return;
    }
    if (authorsRoom(result.document, roomId)) { result.kept.push(`room-${roomId}`); return; }
    const pageId = `room-${roomId}`;
    const surfaceIds = new Set([...result.document.pages, ...result.document.modals, ...(result.document.levels ?? [])].map(surface => surface.id));
    const notes: HouseImportNote[] = [];
    const sources: J[] = [];
    const modals: J[] = [];
    const needs: TemplateNeed[] = [];
    const importedSheets = new Map<string, { entityId: string; title: string; icon: string }>();
    const entity = (entityId: unknown, label: string): string | undefined => {
      if (typeof entityId !== 'string') return undefined;
      const existing = ([...result.document.dataSources, ...sources] as J[]).find(source => source.kind === 'ha-entity' && source.entityId?.value === entityId);
      if (existing) return existing.id;
      const id = `room-${roomId}-${label}`;
      sources.push({ id, kind: 'ha-entity', entityId: literal(entityId) });
      return id;
    };
    const lightEntity = (value: unknown): value is string => typeof value === 'string'
      && /^(light|switch|input_boolean)\.[a-z0-9_]+$/.test(value);
    const lightSheet = (card: J, cardPath: string, position: string): string | undefined => {
      const path = `${cardPath}.sheet`;
      const unsupported = (reason: string) => {
        notes.push({ path, reason });
        return undefined;
      };
      if (typeof card.sheet !== 'string' || !identifier.test(card.sheet)) {
        return unsupported('The detail sheet id cannot name a publication surface; the card is not linked.');
      }
      if (card.kind !== 'light') return unsupported('This detail sheet is not part of the supported generic light-group composition; the card is not linked.');
      if (bedIds.has(card.sheet)) return unsupported('A configured bed takes precedence over the native light-group route; the card is not linked.');
      if (surfaceIds.has(card.sheet) || reservedRoomIds.has(card.sheet)) {
        return unsupported('The detail sheet id is already used or reserved for a publication surface; the card is not linked.');
      }
      if (list(card.modalItems).length > 0) return unsupported('Items take precedence over the native light-group route; the card is not linked.');
      if (card.control !== undefined || card.action !== undefined || card.semantics !== undefined) {
        return unsupported('The card has device-specific or custom sheet dispatch; the card is not linked.');
      }
      if (typeof room.title !== 'string' || room.title.length === 0) {
        return unsupported('The room has no exact authored title for the light-group lookup; the card is not linked.');
      }
      const matches = lightGroups.map((group, index) => ({ group, index })).filter(({ group }) => group.room === room.title);
      if (matches.length !== 1) {
        return unsupported(matches.length === 0
          ? 'No light group has this exact room title; the card is not linked.'
          : 'More than one light group has this room title; the supported route is ambiguous and the card is not linked.');
      }
      const { group, index: groupIndex } = matches[0];
      if (!lightEntity(group.entityId) || group.entityId !== card.entityId) {
        notes.push({
          path: `rooms.lightGroups[${groupIndex}].entityId`,
          reason: 'The group entity does not exactly match the light card; the detail sheet is not linked.',
        });
        return unsupported('The exact room light group does not match this card entity; the card is not linked.');
      }
      if (!Array.isArray(group.items) || group.items.length === 0 || group.items.length !== list(group.items).length) {
        return unsupported('The room light group has no complete member list; the card is not linked.');
      }
      const members = list(group.items);
      if (members.some(member => typeof member.title !== 'string' || member.title.length === 0
        || !lightEntity(member.entityId) || member.resident !== undefined)) {
        return unsupported('The light group members are incomplete or contain personalised titles the generic composition cannot preserve; the card is not linked.');
      }
      const memberEntityIds = members.map(member => member.entityId);
      const hasGroupControl = members.length > 1;
      if (new Set(memberEntityIds).size !== memberEntityIds.length || (hasGroupControl && memberEntityIds.includes(group.entityId))) {
        return unsupported('The light group repeats an entity; the card is not linked.');
      }
      const sheetTitle = card.modalTitle ?? card.title;
      if (typeof sheetTitle !== 'string' || sheetTitle.length === 0) {
        return unsupported('The light sheet has no valid authored title; the card is not linked.');
      }
      const title = `${room.title} ${sheetTitle}`;
      const icon = symbols[String(card.icon)] ?? 'square.grid.2x2';
      const existing = importedSheets.get(card.sheet);
      if (existing) {
        if (existing.entityId !== group.entityId || existing.title !== title || existing.icon !== icon) {
          return unsupported('One sheet id resolves to more than one light sheet composition; the card is not linked.');
        }
        return card.sheet;
      }
      const required = [...(hasGroupControl ? [group.entityId] : []), ...memberEntityIds].map(entityId => ({ template: entityId.startsWith('light.') ? lightTile : powerTile, entityId }));
      for (const need of required) if (!needs.some(item => typeof item === 'object' && 'template' in item && item.template === need.template && item.entityId === need.entityId)) needs.push(need);
      let installed;
      try { installed = withTemplates(result.document, needs).installed; } catch (error) { return unsupported(error instanceof Error ? error.message : 'The light sheet could not be linked.'); }
      modals.push(lightSheetModal({ id: card.sheet, title, icon, idPrefix: `room-${roomId}-card-${position}-light`,
        group: hasGroupControl ? { entityId: group.entityId } : undefined,
        members: members.map(member => ({ entityId: member.entityId, title: member.title, icon: typeof member.icon === 'string' ? symbols[member.icon] ?? member.icon : undefined })), installed }));
      importedSheets.set(card.sheet, { entityId: group.entityId, title, icon });
      return card.sheet;
    };
    let hasValidAppLaunch = false;
    let importedAppLaunches = 0;
    const existingRemoteSource = (remoteId: string) => (
      [...result.document.dataSources, ...sources] as J[]
    ).find(source => source.kind === 'model' && source.model === 'media-remote@1' && source.inputs?.providerId === remoteId);
    const sourceForRemote = (remoteId: string) => {
      const existing = existingRemoteSource(remoteId);
      if (existing) return existing.id as string;
      const base = `room-${roomId}-apps-source`;
      const used = new Set([...result.document.dataSources, ...sources].map(source => (source as J).id));
      let sourceId = base;
      let suffix = 2;
      while (used.has(sourceId)) sourceId = `${base}-${suffix++}`;
      sources.push({ id: sourceId, kind: 'model', model: 'media-remote@1', inputs: { providerId: remoteId } });
      return sourceId;
    };
    const appLaunchSection = (section: J, sectionPath: string, sectionIndex: number): J | undefined => {
      const layoutPath = `${sectionPath}.layout`;
      const layout = isRecord(section.layout) ? section.layout : {};
      const appLaunch = isRecord(layout.appLaunch) ? layout.appLaunch : undefined;
      if (!appLaunch) {
        notes.push({ path: `${layoutPath}.appLaunch`, reason: 'The app-launch layout is malformed; the section was not imported.' });
        return undefined;
      }
      if (Object.keys(layout).length !== 1 || Object.keys(appLaunch).length !== 1) {
        notes.push({ path: layoutPath, reason: 'The app-launch layout must contain only its remote id; the section was not imported.' });
        return undefined;
      }
      if (section.showOnRoomPage === false) return undefined;
      if (list(section.cards).length > 0) {
        notes.push({ path: `${sectionPath}.cards`, reason: 'The app-launch layout takes precedence; its cards were not imported.' });
      }
      const title = typeof section.title === 'string' && section.title.trim() ? section.title : 'Apps';
      const sectionId = `room-${roomId}-section-${sectionIndex}`;
      const appPrefix = importedAppLaunches++ === 0
        ? `room-${roomId}-app`
        : `room-${roomId}-section-${sectionIndex}-app`;
      const children: J[] = [];
      const remoteId = appLaunch.remoteId;
      const remotePath = `${layoutPath}.appLaunch.remoteId`;
      const matches = remotes.map((remote, index) => ({ remote, index }))
        .filter(({ remote }) => isRecord(remote) && remote.id === remoteId);
      if (typeof remoteId !== 'string' || !identifier.test(remoteId)) {
        notes.push({ path: remotePath, reason: 'The remote id cannot identify a media provider; the section has no app tiles.' });
      } else if (matches.length !== 1) {
        notes.push({
          path: remotePath,
          reason: matches.length === 0
            ? 'No media provider has this remote id; the section has no app tiles.'
            : 'More than one media provider has this remote id; the section has no app tiles.',
        });
      } else {
        const { remote, index: remoteIndex } = matches[0] as { remote: J; index: number };
        const providerPath = `media.remotes[${remoteIndex}]`;
        const parsed = remoteAppViewSchema.safeParse(remote);
        if (!parsed.success) {
          const issue = parsed.error.issues[0];
          notes.push({
            path: `${providerPath}${issue?.path.map(part => typeof part === 'number' ? `[${part}]` : `.${String(part)}`).join('') ?? ''}`,
            reason: 'The referenced media provider is malformed; the section has no app tiles.',
          });
        } else if (remoteAppIssues(parsed.data.apps).length > 0) {
          const issues = remoteAppIssues(parsed.data.apps);
          notes.push({
            path: `${providerPath}${issues[0]}`,
            reason: 'The referenced media provider is ambiguous or invalid; the section has no app tiles.',
          });
        } else {
          hasValidAppLaunch = true;
          const apps = parsed.data.apps;
          let sourceId: string | undefined;
          apps.forEach((app, appIndex) => {
            const symbolName = app.icon ? symbols[app.icon] : undefined;
            if (app.icon && !symbolName) {
              notes.push({
                path: `${providerPath}.apps[${appIndex}].icon`,
                reason: `Icon "${app.icon}" has no symbol mapping; a generic app symbol was used.`,
              });
            }
            const props = {
              kind: 'app', key: app.title,
              icon: compositionSymbol(symbolName ?? 'play.rectangle'),
              artwork: app.imagePath ? 'provider' : 'none',
              whiteBackground: app.whiteBackground, activeText: 'Playing',
            };
            if (!remoteControlSchema.safeParse(props).success) {
              notes.push({
                path: `${providerPath}.apps[${appIndex}].title`,
                reason: 'The exact app title cannot be represented as an app key; this tile was not imported.',
              });
              return;
            }
            sourceId ??= sourceForRemote(remoteId);
            children.push({
              id: `${appPrefix}-${appIndex}`, title: app.title, type: 'remote-control',
              layout: { span: 1 }, binding: { sourceId },
              feedback: { loadingText: 'Reading app state', errorText: `Could not launch ${app.title}` },
              props,
            });
          });
        }
      }
      return {
        id: sectionId, title, layout: { span: 1 }, type: 'section',
        props: {
          header: title, footer: '', style: 'plain', density: 'thin', hasGlyphs: false,
          spacing: { type: 'token', name: 'm' },
        },
        children: [{
          id: `${sectionId}-grid`, title, layout: { span: 1 }, type: 'tile-grid',
          props: {
            minimum: 'tile-dynamic-type@1', maxColumns: 4, spacing: { type: 'token', name: 'm' },
            equalRowHeights: true, shortRow: 'leading', fold: 'page',
          },
          children,
        }],
      };
    };
    // `scope` is the card group's position in the room ('o' for the overview, 's<n>' for section n); with the card's index it
    // names every generated id, so ids stay unique and stable however the labels repeat.
    const cardsOf = (cards: J[], base: string, scope: string) => cards.flatMap((card, cardIndex) => {
      const cardPath = `${base}[${cardIndex}]`;
      const position = `${scope}-c${cardIndex}`;
      if (!roomKinds.has(card.kind)) { notes.push({ path: `${cardPath}.kind`, reason: `Card kind "${card.kind}" has no room card; the card was not imported.` }); return []; }
      const sourceId = entity(card.entityId, position);
      if (!sourceId) { notes.push({ path: `${cardPath}.entityId`, reason: 'The card has no entity; it was not imported.' }); return []; }
      const sheetId = card.sheet ? lightSheet(card, cardPath, position) : undefined;
      if (list(card.modalItems).length > 0) notes.push({ path: `${cardPath}.modalItems`, reason: 'Modal items are not carried.' });
      if (card.isFullWidth) notes.push({ path: `${cardPath}.isFullWidth`, reason: 'Card width follows the section arrangement.' });
      const symbolName = symbols[String(card.icon)];
      if (!symbolName) notes.push({ path: `${cardPath}.icon`, reason: `Icon "${card.icon}" has no symbol mapping; a generic symbol was used.` });
      const subtitleSourceIds = (Array.isArray(card.subtitleEntityIds) ? card.subtitleEntityIds : [])
        .map((value: unknown, subIndex: number) => entity(value, `${position}-sub${subIndex}`)).filter(Boolean);
      const props: J = {
        kind: card.kind, showState: card.showState !== false, subtitleSourceIds,
        activeStates: card.activeStates ?? [], disabledStates: card.disabledStates ?? [],
        stateLabels: Object.entries(isRecord(card.stateLabels) ? card.stateLabels : {}).map(([state, label]) => ({ state, label })),
      };
      if (sheetId) props.action = { type: 'present', modalId: sheetId, arguments: {}, ifPresented: 'reject' };
      const stateColors = Object.entries(isRecord(card.stateColors) ? card.stateColors : {}).filter(([, color]) => isRecord(color));
      if (stateColors.length > 0) props.stateColors = stateColors.map(([state, color]) => ({ state, fill: solidRgb(color as J) }));
      return [{
        id: `room-${roomId}-card-${position}`, title: String(card.title ?? 'Card'), type: 'state-tile', layout: { span: 1 },
        icon: compositionSymbol(symbolName), binding: { entityId: String(card.entityId), styleId: `imported-${String(card.entityId).split('.')[0]}` }, props: {},
        ...(props.action ? { action: props.action } : {}),
        ...(props.stateColors?.length ? { offFill: props.stateColors[0].fill } : {}),
      }];
    });
    const sections: J[] = [];
    const overview = cardsOf(list(room.overviewCards), `${path}.overviewCards`, 'o');
    if (overview.length > 0) sections.push({ id: `room-${roomId}-overview`, title: 'Overview', type: 'section', layout: { span: 1 },
      props: { header: 'Overview', footer: '', style: 'plain', density: 'thin', hasGlyphs: false, spacing: { type: 'token', name: 'm' } }, children: overview });
    list(room.sections).forEach((section, sectionIndex) => {
      const sectionPath = `${path}.sections[${sectionIndex}]`;
      if (isRecord(section.layout) && Object.hasOwn(section.layout, 'appLaunch')) {
        const imported = appLaunchSection(section, sectionPath, sectionIndex);
        if (imported) sections.push(imported);
        return;
      }
      const children = cardsOf(list(section.cards), `${sectionPath}.cards`, `s${sectionIndex}`);
      if (children.length > 0) sections.push({ id: `room-${roomId}-section-${sectionIndex}`, title: String(section.title ?? 'Devices'), type: 'section',
        layout: { span: 1 }, props: { header: String(section.title ?? 'Devices'), footer: '', style: 'plain', density: 'thin', hasGlyphs: false, spacing: { type: 'token', name: 'm' } }, children });
    });
    if (sections.length === 0) { result.dropped.push({ path, reason: 'The room has no card the publication can express; the page was not imported.' }); return; }
    const added = attempt(result, path, document => {
      if (modals.length) Object.assign(document, withTemplates(document, needs).document);
      const styles = [...(document.stateStyles?.styles ?? [])];
      const visit = (value: unknown) => {
        if (!value || typeof value !== 'object') return;
        if (Array.isArray(value)) { value.forEach(visit); return; }
        const node = value as J;
        if (node.type === 'state-tile' && node.binding?.styleId?.startsWith('imported-')) {
          const id = node.binding.styleId, domain = id.slice('imported-'.length);
          if (!styles.some(style => style.id === id)) styles.push({ id, name: id, domain, rules: [{ states: ['unavailable', 'unknown'], class: 'unknown', active: false }], fallback: { class: 'resting', active: false } } as never);
        }
        Object.values(node).forEach(visit);
      };
      visit(sections);
      if (styles.length) document.stateStyles = { type: 'state-styles@1', styles };
      document.dataSources.push(...(sources as unknown as CompositionDocument['dataSources']));
      document.modals.push(...(modals as unknown as CompositionDocument['modals']));
      const page = { ...structuredClone(document.pages[0]), id: pageId, title: String(room.title ?? roomId), icon: compositionSymbol('house'), components: sections } as J;
      if (hasValidAppLaunch) page.layout.padding.bottom = { type: 'token', name: 'm' };
      document.pages.push(page as unknown as CompositionDocument['pages'][number]);
    });
    if (!added) return;
    result.added.push(pageId, ...modals.map(modal => modal.id as string));
    result.dropped.push(...notes);
    // The room's entry in the navigation grid, only where the draft already has a room-navigation source to hold it.
    const item = items.find(entry => entry.path === roomId);
    const navigation = result.document.dataSources.find(source => source.id === 'source-rooms' && source.kind === 'model' && (source as J).model === 'pipeline@1') as J | undefined;
    const records = navigation?.inputs?.request?.value?.value as J[] | undefined;
    if (item && navigation && records && !records.some((existing: J) => existing.id === roomId)) {
      const color = isRecord(item.color) ? item.color : {};
      const ranked = false;
      if (!ranked && (item.accessCounterEntityId || item.accessKey)) {
        result.dropped.push({ path: `rooms.items[${items.indexOf(item)}].accessKey`, reason: 'The draft ranks rooms as configured; visit counting is not carried.' });
      }
      const symbolName = symbols[String(item.icon)];
      if (!symbolName) result.dropped.push({ path: `rooms.items[${items.indexOf(item)}].icon`, reason: `Icon "${item.icon}" has no symbol mapping; a generic symbol was used.` });
      attempt(result, `rooms.items[${items.indexOf(item)}]`, document => {
        const target = document.dataSources.find(source => source.id === navigation.id) as J;
        const values = target.inputs.request.value.value;
        if (values.length === 1 && values[0].id === 'seed') values.splice(0, 1);
        values.push({
          id: roomId, pageId, title: String(item.title ?? roomId), icon: symbolName ?? 'house',
          fill: '#0D8457',
        });
      });
    } else if (item && !navigation) {
      result.dropped.push({ path: `rooms.items[${items.indexOf(item)}]`, reason: 'The draft has no room-navigation source to hold the room; the page is reachable by its id only.' });
    }
  });
}
