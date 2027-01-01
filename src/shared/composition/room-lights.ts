import type { CompositionDocument, CompositionNode } from './schema';
import { compositionSymbol } from './workspace';
import { lightTile, powerTile, withTemplates, templateRef, type InstalledTemplate } from './templates';
import type { FollowDisplay, FollowMode } from './continuous-follow';
import { createCompositionDocument } from './workspace';

type Member = { entityId: string; title: string; icon?: string };
type Group = string | { entityId: string; title?: string; icon?: string };
export interface RoomLightsOptions {
  idPrefix: string;
  group?: Group;
  members: readonly Member[];
  labels?: { all?: string; members?: string };
  installed?: ReadonlyMap<string, InstalledTemplate>;
  follow?: { mode: FollowMode; display: FollowDisplay };
}

const section = (id: string, header: string, children: CompositionNode[]): CompositionNode => ({
  id, title: header || 'Lights', type: 'section', layout: { span: 1 },
  props: { header, footer: '', style: 'plain', density: 'thin', hasGlyphs: true, spacing: { type: 'token', name: 'm' } },
  children,
});

/** Generic room-light sections: a full-width group, then an equal-height two-column member grid, or only the single member. */
export function roomLightsSections({ idPrefix, group, members, labels, installed, follow }: RoomLightsOptions): CompositionNode[] {
  const defaults = installed ?? withTemplates(createCompositionDocument('room-lights'), [lightTile, powerTile]).installed;
  const ref = (id: string, title: string, entityId: string, icon: string, linked?: { mode: FollowMode; display: FollowDisplay; targets: string[] }) => {
    const template = entityId.startsWith('light.') ? lightTile : powerTile;
    const entry = defaults.get(template.id);
    if (!entry) throw new Error(`The ${template.name} template has not been installed.`);
    return templateRef(template, id, entry, { entityId, name: title, icon, follow: linked });
  };
  const tiles = members.map((member, index) => ref(`${idPrefix}-member-${index + 1}`, member.title, member.entityId, member.icon ?? 'lightbulb'));
  if (members.length === 1) return [section(`${idPrefix}-section`, '', tiles)];
  const grid: CompositionNode = {
    id: `${idPrefix}-grid`, title: labels?.members ?? 'Lights', type: 'tile-grid', layout: { span: 1 },
    props: { minimum: 'tile-dynamic-type@1', maxColumns: 2, spacing: { type: 'token', name: 'm' }, equalRowHeights: true, shortRow: 'share', fold: 'container' },
    children: tiles,
  };
  if (!group) return [section(`${idPrefix}-section`, labels?.members ?? 'Lights', [grid])];
  const entityId = typeof group === 'string' ? group : group.entityId;
  const title = (typeof group === 'string' ? undefined : group.title) ?? labels?.all ?? 'All Lights';
  const icon = (typeof group === 'string' ? undefined : group.icon) ?? 'lightbulb.2';
  const targets = members.flatMap((member, index) => member.entityId.startsWith('light.') ? [`${idPrefix}-member-${index + 1}`] : []);
  return [
    section(`${idPrefix}-all-section`, '', [ref(`${idPrefix}-all`, title, entityId, icon, entityId.startsWith('light.') && follow && targets.length ? { targets, ...follow } : undefined)]),
    section(`${idPrefix}-section`, labels?.members ?? 'Lights', [grid]),
  ];
}

export interface RoomLightsModalOptions extends RoomLightsOptions { id: string; title?: string; roomTitle?: string; icon?: string }

/** One reusable modal surface for a room's lights; presentation belongs to the sheet that hosts a push, not the pushed modal. */
export function roomLightsModal({ id, title, roomTitle, icon = 'lightbulb', ...options }: RoomLightsModalOptions): CompositionDocument['modals'][number] {
  return {
    id, title: title ?? `${roomTitle ?? ''} ${options.members.length === 1 ? 'Light' : 'Lights'}`.trim(), icon: compositionSymbol(icon),
    parameters: {}, toolbar: { type: 'replace', groups: [] },
    layout: {
      type: 'column', padding: { top: { type: 'token', name: 'xl' }, leading: { type: 'token', name: 'l' }, bottom: { type: 'token', name: 'l' }, trailing: { type: 'token', name: 'l' } },
      spacing: { type: 'token', name: 'l' }, maxWidth: { type: 'points', value: 720 }, scroll: 'content-fit@1', chrome: 'canonical-page@1', ground: 'host',
    },
    presentation: { type: 'sheet', width: 'page', height: { type: 'full' }, appearance: 'system', placement: 'canonical-sheet@1', grabber: 'canonical', navigation: 'local-stack@1',
      close: { type: 'close', visibility: 'all-depths', placement: 'trailing', rail: 'automatic', guard: { type: 'none' } } },
    components: roomLightsSections(options),
  };
}
