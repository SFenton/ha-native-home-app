import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app';
import { StudioStore } from '../server/store';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { importHouseLayout } from '../src/shared/composition/house-import';
import type { CompositionDocument } from '../src/shared/composition/schema';
import type { CompositionDraft } from '../src/shared/composition/workspace';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import { fakeHomeAssistant } from './fake-ha-publication';

const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close(); });

/** A synthetic house: two chores pages (one personal with a per-user list), one grocery page, one room and its navigation item. */
const house = () => ({
  chores: {
    people: [{ key: 'resident_1', name: 'Alex', haUserId: 'user-1' }],
    quickLinks: [{ title: 'Chores', pageId: 'chores', tint: { red: 1, green: 0, blue: 0 }, countsGroceries: false, resident: 'resident_1' },
      { title: 'Groceries', pageId: 'groceries', tint: { red: 0, green: 1, blue: 0 }, countsGroceries: true }],
    pages: [
      { id: 'chores', title: 'Chores', emptyTitle: 'No Chores', emptyDescription: 'Nothing due.', hasTaskForm: true, hiddenByVacation: true,
        hideListHeaders: false, addAction: { assignedTask: { defaultAssignee: '' } }, resident: 'resident_1',
        lists: [{ title: 'Overdue', entityId: 'todo.demo_overdue', hideCompleted: true, hideWhenNoOpenItems: true, userIds: ['user-1'], countBucket: 'overdue' },
          { title: 'Later', entityId: 'todo.demo_later', hideCompleted: true, hideWhenNoOpenItems: false, userIds: [], completionScript: 'script.demo_done' }] },
      { id: 'groceries', title: 'Groceries', emptyTitle: 'None', emptyDescription: '', hasTaskForm: false, hiddenByVacation: false, hideListHeaders: true,
        addAction: { groceryItem: { entityId: 'todo.demo_groceries' } },
        lists: [{ title: 'Groceries', entityId: 'todo.demo_groceries', hideCompleted: false, hideWhenNoOpenItems: false, userIds: [] }] },
      { id: 'broken', title: 'Broken', emptyTitle: 'None', emptyDescription: '', addAction: { groceryItem: { entityId: 'todo.demo_missing' } },
        lists: [{ title: 'Only', entityId: 'todo.demo_only', hideCompleted: true, hideWhenNoOpenItems: false, userIds: [] }] },
    ],
  },
  rooms: {
    items: [{ path: 'den', title: 'Den', icon: 'mdi:sofa', color: { red: 0.2, green: 0.4, blue: 0.6, opacity: 1 }, accessKey: 'den', accessCounterEntityId: 'counter.demo_den' }],
    quickLinks: [{ id: 'rooms', title: 'Rooms' }],
    pages: [{ id: 'den', title: 'Den', extra: true,
      overviewCards: [{ kind: 'light', entityId: 'light.demo_den', title: 'Lights', icon: 'mdi:lightbulb', sheet: 'lights-den', showState: true,
        activeStates: ['on'], disabledStates: [], stateLabels: { on: 'On' }, subtitleEntityIds: [], modalItems: [], stateColors: {}, isFullWidth: true },
      { kind: 'teleporter', entityId: 'switch.demo_x', title: 'X', icon: 'mdi:x' }],
      sections: [] }],
  },
});

const lightHouse = () => ({
  rooms: {
    items: [],
    lightGroups: [{
      room: 'Den', entityId: 'light.demo_den',
      items: [
        { title: 'Back Right', entityId: 'light.demo_den_back_right' },
        { title: 'Front Left', entityId: 'light.demo_den_front_left' },
      ],
    }],
    pages: [{
      id: 'den', title: 'Den', overviewCards: [{
        kind: 'light', entityId: 'light.demo_den', title: 'Lights', icon: 'mdi:lightbulb-group', sheet: 'lights-den',
        showState: true, activeStates: [], disabledStates: [], stateLabels: {}, subtitleEntityIds: [], modalItems: [],
        stateColors: {}, isFullWidth: false,
      }], sections: [],
    }],
  },
});

const appHouse = () => {
  const action = {
    type: 'command',
    command: {
      type: 'service',
      call: { domain: 'script', service: 'demo_launch_app', data: {} },
      optimistic: [],
    },
  };
  const button = () => ({ label: 'Remote button', icon: 'mdi:remote', iconRotationDegrees: 0, action });
  const remote = {
    id: 'den-streamer',
    title: 'Den STREAMER',
    roomTitle: 'Den',
    remoteTitle: 'Remote',
    mediaEntityId: 'media_player.demo_den',
    controlEntityId: 'remote.demo_den',
    volumeTitle: 'Volume',
    volumeEntityId: 'media_player.demo_den',
    showVolumeWhenOff: false,
    hideKeyboardWhenOff: false,
    appSectionTitle: 'Quick App Launch',
    optimisticEntityIds: [],
    liveChangeEntityIds: [],
    power: button(),
    up: button(),
    left: button(),
    select: button(),
    right: button(),
    down: button(),
    back: button(),
    home: button(),
    pause: button(),
    play: button(),
    volumeDown: button(),
    volumeMute: button(),
    volumeUp: button(),
    apps: [
      {
        title: 'Streaming A', action, activeStates: [],
        imagePath: '/local/images/apps/streama.png', whiteBackground: true,
      },
      {
        title: 'Game', action, activeStates: ['Game'],
        icon: 'mdi:gamepad-variant', whiteBackground: false,
        stateEntityId: 'sensor.demo_den_source',
        semantics: { type: 'selectedWhen', states: ['Game'] },
      },
    ],
    devices: [],
  };
  return {
    media: { remotes: [remote] },
    rooms: {
      items: [],
      pages: [{
        id: 'den', title: 'Den', overviewCards: [],
        sections: [{
          title: 'Quick App Launch', cards: [], showOnRoomPage: true,
          layout: { appLaunch: { remoteId: remote.id } },
        }],
      }],
    },
  };
};

function draft(): CompositionDocument {
  const document = createCompositionDocument('house-import');
  document.dataSources.push({
    id: 'source-rooms', kind: 'model', model: 'pipeline@1', inputs: { title: 'Rooms', parameters: [], request: { type: 'none', value: { type: 'literal', value: [{ id: 'seed', pageId: 'page-home', title: 'Seed', icon: 'house', fill: '#0D8457' }] } }, steps: [], output: { kind: 'records', max: 100 }, schema: { kind: 'array', of: { kind: 'object', fields: { id: { shape: { kind: 'string' } }, pageId: { shape: { kind: 'string' } }, title: { shape: { kind: 'string' } }, icon: { shape: { kind: 'string' } }, fill: { shape: { kind: 'string' } } } } } },
  } as unknown as CompositionDocument['dataSources'][number]);
  return document;
}

describe('importing house-config layout into the draft', () => {
  it('adds chores pages as todo collections, personalises the resident page and compiles', () => {
    const result = importHouseLayout(draft(), house());
    expect(result.added).toContain('records-chores');
    expect(result.added).toContain('records-groceries');
    const chores = result.document.dataSources.find(source => source.id === 'records-chores') as any;
    expect(chores.model).toBe('todo-collection@1');
    expect(chores.inputs.addAction).toEqual({ type: 'task', defaultAssignee: '' });
    expect(chores.inputs.lists[0]).toMatchObject({ visibleWhen: { type: 'viewer', userIds: ['user-1'] }, whenUnknown: 'hide' });
    expect(chores.inputs.lists[1].completionScript).toEqual({ type: 'literal', value: 'script.demo_done' });
    expect(chores.inputs.personalization).toEqual({ residentId: 'resident_1', ownTitle: 'Your Chores', otherTitle: "Alex's Chores" });
    const groceries = result.document.dataSources.find(source => source.id === 'records-groceries') as any;
    expect(groceries.inputs).toMatchObject({ hideListHeaders: true, addAction: { type: 'grocery', entityId: { value: 'todo.demo_groceries' } } });
    expect(compileCompositionDocument(result.document).capabilities).toContain('sh.todo-collection@1');
  });

  it('reports every behaviour it could not express by field path', () => {
    const { dropped } = importHouseLayout(draft(), house());
    const paths = dropped.map(note => note.path);
    expect(paths).toEqual(expect.arrayContaining([
      'chores.pages[0].lists[0].countBucket', 'chores.quickLinks[0].tint', 'chores.quickLinks[1].countsGroceries', 'chores.quickLinks[1].tint',
      'chores.pages[2]', 'rooms.quickLinks', 'rooms.pages[0].extra', 'rooms.pages[0].overviewCards[0].sheet',
      'rooms.pages[0].overviewCards[0].isFullWidth', 'rooms.pages[0].overviewCards[1].kind',
    ]));
    expect(dropped.every(note => note.reason.length > 0)).toBe(true);
  });

  it('rolls back a page the compiler refuses and still imports the rest', () => {
    const result = importHouseLayout(draft(), house());
    expect(result.added).not.toContain('records-broken');
    expect(result.document.dataSources.some(source => source.id === 'records-broken')).toBe(false);
    expect(result.dropped.find(note => note.path === 'chores.pages[2]')?.reason).toMatch(/compiler refused/);
  });

  it('adds a room page with cards and its navigation item', () => {
    const result = importHouseLayout(draft(), house());
    expect(result.added).toContain('room-den');
    const page = result.document.pages.find(item => item.id === 'room-den');
    expect(page?.title).toBe('Den');
    expect(JSON.stringify(page)).toContain('state-tile');
    const navigation = result.document.dataSources.find(source => source.id === 'source-rooms') as any;
    expect(navigation.inputs.request.value.value[0]).toMatchObject({ id: 'den', fill: '#0D8457' });
    expect(navigation.inputs.request.value.value[0].visitKey).toBeUndefined();
    expect(result.dropped.map(note => note.path)).toContain('rooms.items[0].accessKey');
  });

  it('imports an exact light-group sheet, preserving the configured group and member order, and compiles', () => {
    const result = importHouseLayout(draft(), lightHouse());
    expect(result.added).toEqual(expect.arrayContaining(['room-den', 'lights-den']));
    const room = result.document.pages.find(page => page.id === 'room-den') as any;
    const card = room.components[0].children[0];
    expect(card.action).toEqual({
      type: 'present', modalId: 'lights-den', arguments: {}, ifPresented: 'reject',
    });
    const modal = result.document.modals.find(item => item.id === 'lights-den') as any;
    expect(modal).toMatchObject({
      title: 'Den Lights',
      layout: {
        padding: {
          top: { type: 'token', name: 'xl' },
          leading: { type: 'token', name: 'l' },
          bottom: { type: 'token', name: 'l' },
          trailing: { type: 'token', name: 'l' },
        },
        maxWidth: { type: 'points', value: 720 },
      },
      presentation: { type: 'sheet', height: { type: 'full' }, appearance: 'system' },
    });
    const section = modal.components[0];
    const group = section.children[0];
    const memberGrid = modal.components[1].children[0];
    expect(memberGrid.children.map((child: any) => child.args.title)).toEqual(['Back Right', 'Front Left']);
    expect(section.props.header).toBe('');
    expect(modal.components[1].props.header).toBe('Lights');
    expect(group).toMatchObject({ type: 'component-ref', componentId: 'tpl-light-tile', args: { entity: 'light.demo_den', title: 'All Lights' } });
    expect(memberGrid.children.map((child: any) => child.args.entity)).toEqual(['light.demo_den_back_right', 'light.demo_den_front_left']);
    expect(memberGrid.props.maxColumns).toBe(2);
    expect(result.dropped.map(note => note.path)).not.toContain('rooms.pages[0].overviewCards[0].sheet');
    expect(() => compileCompositionDocument(result.document)).not.toThrow();
  });

  it('imports a single light without duplicating it through a group control', () => {
    const config = lightHouse();
    const card = config.rooms.pages[0].overviewCards[0];
    card.title = 'Light';
    const group = config.rooms.lightGroups[0];
    group.items = [{ ...group.items[0], title: 'Reading Light', entityId: group.entityId }];
    const { document, dropped } = importHouseLayout(draft(), config);
    expect(dropped.map(note => note.path)).not.toContain('rooms.pages[0].overviewCards[0].sheet');
    expect(document.modals.find(modal => modal.id === 'lights-den')).toMatchObject({
      title: 'Den Light',
      components: [{
        props: { header: '' },
        children: [{ args: { title: 'Reading Light' }, type: 'component-ref' }],
      }],
    });
  });

  it('does not guess a light sheet from a room name, mismatched group, or incomplete members', () => {
    const variants = [
      (config: any) => { config.rooms.lightGroups[0].room = 'Other Den'; },
      (config: any) => { config.rooms.lightGroups.push({ ...config.rooms.lightGroups[0] }); },
      (config: any) => { config.rooms.lightGroups[0].entityId = 'light.demo_other'; },
      (config: any) => { delete config.rooms.lightGroups[0].items[1].entityId; },
      (config: any) => { config.rooms.lightGroups[0].items[1].resident = { key: 'alex' }; },
      (config: any) => { delete config.rooms.pages[0].overviewCards[0].title; },
      (config: any) => { config.rooms.pages[0].overviewCards[0].modalItems = [{
        title: 'Custom', entityId: 'switch.demo_custom', icon: 'mdi:power',
      }]; },
    ];
    variants.forEach(change => {
      const config = lightHouse();
      change(config);
      const result = importHouseLayout(draft(), config);
      const room = result.document.pages.find(page => page.id === 'room-den') as any;
      expect(result.document.modals.find(modal => modal.id === 'lights-den')).toBeUndefined();
      expect(room.components[0].children[0].props.action).toBeUndefined();
      expect(result.dropped.map(note => note.path)).toContain('rooms.pages[0].overviewCards[0].sheet');
      expect(() => compileCompositionDocument(result.document)).not.toThrow();
    });
  });

  it('imports the room without linking its card when the generated sheet would overwrite an authored sheet', () => {
    const generated = importHouseLayout(draft(), lightHouse()).document;
    const authored = draft();
    authored.modals.push(structuredClone(generated.modals.find(modal => modal.id === 'lights-den')!));
    authored.modals[0].title = 'Authored Lights';
    authored.componentLibrary = structuredClone(generated.componentLibrary);
    authored.stateStyles = structuredClone(generated.stateStyles);
    generated.dataSources.filter(source => source.kind === 'model' && (source as any).model === 'home-light@1')
      .forEach(source => authored.dataSources.push(structuredClone(source)));
    expect(() => compileCompositionDocument(authored)).not.toThrow();
    const result = importHouseLayout(authored, lightHouse());
    expect(result.document.modals).toEqual(authored.modals);
    expect(result.added).toEqual(['room-den']);
    expect(result.document.pages.find(page => page.id === 'room-den')).toMatchObject({
      components: [{ children: [{ type: 'state-tile' }] }],
    });
    expect(JSON.stringify(result.document.pages.find(page => page.id === 'room-den'))).not.toContain('"action"');
    expect(result.dropped).toContainEqual({
      path: 'rooms.pages[0].overviewCards[0].sheet',
      reason: expect.stringMatching(/already used/),
    });
  });

  it('keeps and reuses customized maker templates and installs incompatible styles beside them', () => {
    const authored = draft() as any;
    authored.stateStyles = {
      type: 'state-styles@1',
      styles: [{
        id: 'light-power',
        name: 'Maker Custom Light Style',
        domain: 'light',
        actionId: 'power',
        rules: [{ states: ['on'], class: 'resting', active: true, text: 'Lit' }],
        fallback: { class: 'resting', active: false, text: 'Dark' },
      }],
    };
    authored.componentLibrary = [{
      id: 'tpl-light-tile',
      name: 'Maker Custom Tile',
      params: [{ name: 'label', kind: 'text' }],
      sources: [],
      bindings: [{ param: 'label', nodeId: 'custom-root', field: 'title' }],
      node: {
        id: 'custom-root',
        title: 'Custom',
        type: 'state-tile',
        layout: { span: 1 },
        icon: { type: 'sf-symbol', name: 'star', rendering: 'canonical', unavailable: 'fallback' },
        binding: { entityId: 'light.demo_custom', styleId: 'light-power' },
        props: {},
      },
    }];
    expect(() => compileCompositionDocument(authored)).not.toThrow();
    const result = importHouseLayout(authored, lightHouse());
    expect(() => compileCompositionDocument(result.document)).not.toThrow();
    expect(result.document.stateStyles?.styles.find(style => style.id === 'light-power')?.name).toBe('Maker Custom Light Style');
    expect(result.document.componentLibrary?.find(entry => entry.id === 'tpl-light-tile')?.name).toBe('Maker Custom Tile');
    expect(result.document.stateStyles?.styles.find(style => style.id === 'light-power-2')?.name).toBe('Light Power');
    expect(result.document.componentLibrary?.find(entry => entry.id === 'tpl-light-tile-2')?.name).toBe('Light Tile');
    const sheet = result.document.modals.find(modal => modal.id === 'lights-den') as any;
    const refs = JSON.stringify(sheet);
    expect(refs).toContain('"componentId":"tpl-light-tile-2"');
  });

  it.each(['existing page', 'existing level', 'new room page', 'configured bed'])('keeps the light card unlinked when its sheet names a %s', kind => {
    const authored = draft();
    const config = lightHouse();
    const card = config.rooms.pages[0].overviewCards[0];
    if (kind === 'existing page') card.sheet = authored.pages[0].id;
    if (kind === 'existing level') {
      const { icon, layout, toolbar } = importHouseLayout(draft(), config).document.modals[0];
      const { ground: _ground, ...levelLayout } = layout;
      authored.levels = [{ id: card.sheet, title: 'Authored Level', icon, layout: { ...levelLayout, ground: 'host' }, toolbar, parameters: {}, components: [] }];
      expect(() => compileCompositionDocument(authored)).not.toThrow();
    }
    if (kind === 'new room page') card.sheet = 'room-den';
    const bedroom = { beds: kind === 'configured bed' ? [{ id: card.sheet }] : [] };
    const result = importHouseLayout(authored, { ...config, bedroom });
    expect(result.added).toEqual(['room-den']);
    expect(result.document.modals).toEqual(authored.modals);
    expect(result.document.levels).toEqual(authored.levels);
    expect(JSON.stringify(result.document.pages.find(page => page.id === 'room-den'))).not.toContain('"action"');
    expect(result.dropped).toContainEqual({
      path: 'rooms.pages[0].overviewCards[0].sheet',
      reason: expect.stringMatching(kind === 'configured bed' ? /bed takes precedence/ : /already used/),
    });
  });

  it.each(['kitchen', 'room-kitchen', 'page-kitchen'])('keeps both rooms when a light sheet claims the later room alias %s', sheet => {
    const config = lightHouse();
    config.rooms.pages[0].overviewCards[0].sheet = sheet;
    const kitchen = { id: 'kitchen', title: 'Kitchen', overviewCards: [
      { ...config.rooms.pages[0].overviewCards[0], entityId: 'light.demo_kitchen', sheet: '' },
    ], sections: [] };
    const result = importHouseLayout(draft(), { rooms: { ...config.rooms, pages: [...config.rooms.pages, kitchen] } });
    expect(result.added).toEqual(['room-den', 'room-kitchen']);
    expect(result.document.pages.find(page => page.id === 'room-kitchen')?.title).toBe('Kitchen');
    expect(result.document.modals.some(modal => modal.id === sheet)).toBe(false);
    expect(JSON.stringify(result.document.pages.find(page => page.id === 'room-den'))).not.toContain('"action"');
    expect(result.dropped).toContainEqual({
      path: 'rooms.pages[0].overviewCards[0].sheet',
      reason: expect.stringMatching(/already used/),
    });
    expect(() => compileCompositionDocument(result.document)).not.toThrow();
  });

  it('never overwrites what the draft already authors', () => {
    const first = importHouseLayout(draft(), house());
    const edited = structuredClone(first.document);
    (edited.dataSources.find(source => source.id === 'records-chores') as any).inputs.title = 'Authored Title';
    edited.pages.find(item => item.id === 'room-den')!.title = 'Authored Den';
    const again = importHouseLayout(edited, house());
    expect(again.added).toEqual([]);
    expect(again.kept).toEqual(expect.arrayContaining(['records-chores', 'records-groceries', 'room-den']));
    expect(again.document).toEqual(edited);
  });

  it('matches a room the draft authors under another page id and leaves it alone', () => {
    const authored = draft();
    authored.pages.push({ ...structuredClone(authored.pages[0]), id: 'den', title: 'My Den' });
    const result = importHouseLayout(authored, house());
    expect(result.added).not.toContain('room-den');
    expect(result.kept).toContain('room-den');
    expect(result.document.pages.filter(item => item.title === 'My Den')).toHaveLength(1);
  });

  /** Two rooms whose cards share a title and kind across the overview and two sections, with subtitle entities and state colours. */
  const twoRooms = () => {
    const card = (entity: string, extra: Record<string, unknown> = {}) => ({ kind: 'light', entityId: entity, title: 'Lights', icon: 'mdi:lightbulb', showState: true,
      activeStates: ['on'], disabledStates: [], stateLabels: {}, subtitleEntityIds: [], ...extra });
    const room = (id: string, title: string) => ({ id, title, overviewCards: [card(`light.demo_${id}_overview`), card(`light.demo_${id}_second`)],
      sections: [{ title: 'Devices', cards: [card(`light.demo_${id}_a`, { subtitleEntityIds: [`sensor.demo_${id}_one`, `sensor.demo_${id}_two`] }), card(`light.demo_${id}_b`)] },
        { title: 'Devices', cards: [card(`light.demo_${id}_c`, { icon: 'mdi:television', stateColors: { on: { red: 1, green: 0.5, blue: 0, opacity: 1 } } })] }] });
    return { rooms: { items: [], pages: [room('den', 'Den'), room('loft', 'Loft')] } };
  };

  /** Every `id` in a document, including the ids of nested nodes, items and data sources. */
  const ids = (value: unknown, found: string[] = []): string[] => {
    if (Array.isArray(value)) value.forEach(item => ids(item, found));
    else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) { if (key === 'id' && typeof child === 'string') found.push(child); else ids(child, found); }
    }
    return found;
  };

  it('gives every generated component and source an id from the room and the card position, so repeated labels never collide', () => {
    const result = importHouseLayout(draft(), twoRooms());
    expect(result.added).toEqual(expect.arrayContaining(['room-den', 'room-loft']));
    expect(result.dropped.filter(note => /compiler refused/.test(note.reason))).toEqual([]);
    const all = ids(result.document);
    expect(new Set(all).size).toBe(all.length);
    const den = result.document.pages.find(page => page.id === 'room-den');
    expect(ids(den)).toEqual(expect.arrayContaining(['room-den-card-o-c0', 'room-den-card-o-c1', 'room-den-card-s0-c0', 'room-den-card-s0-c1', 'room-den-card-s1-c0']));
    expect(result.document.dataSources.map(source => source.id)).toEqual(expect.arrayContaining(['room-loft-o-c0', 'room-loft-s0-c0-sub1', 'room-loft-s1-c0']));
  });

  it('does not change a card id when another room is added or the labels change', () => {
    const only = importHouseLayout(draft(), { rooms: { items: [], pages: [twoRooms().rooms.pages[1]] } });
    const both = importHouseLayout(draft(), twoRooms());
    const loftIds = (document: CompositionDocument) => ids(document.pages.find(page => page.id === 'room-loft'));
    expect(loftIds(both.document)).toEqual(loftIds(only.document));
    const relabelled = twoRooms();
    relabelled.rooms.pages[1].sections[0].title = 'Renamed';
    relabelled.rooms.pages[1].overviewCards[0].title = 'Overhead';
    expect(loftIds(importHouseLayout(draft(), relabelled).document).filter(id => id.includes('-card-')))
      .toEqual(loftIds(both.document).filter(id => id.includes('-card-')));
  });

  it('is idempotent: importing again changes and adds nothing', () => {
    const first = importHouseLayout(draft(), { ...house(), ...twoRooms() });
    const second = importHouseLayout(first.document, { ...house(), ...twoRooms() });
    expect(second.added).toEqual([]);
    expect(second.document).toEqual(first.document);
    expect(second.kept).toEqual(expect.arrayContaining(['room-den', 'room-loft']));
    expect(() => compileCompositionDocument(second.document)).not.toThrow();
  });

  it('keeps an imported light sheet unchanged and leaves its authored edits on a later import', () => {
    const first = importHouseLayout(draft(), lightHouse());
    const edited = structuredClone(first.document);
    const sheet = edited.modals[0];
    if (sheet.presentation.type !== 'sheet') throw new Error('Expected the imported Lights sheet');
    sheet.title = 'My Authored Lights';
    sheet.presentation.appearance = 'dark';
    const second = importHouseLayout(edited, lightHouse());
    expect(second.added).toEqual([]);
    expect(second.kept).toContain('room-den');
    expect(second.document).toEqual(edited);
    expect(() => compileCompositionDocument(second.document)).not.toThrow();
  });

  it('imports an app-launch-only room in provider order through one safe remote source', () => {
    const authored = draft();
    authored.pages[0].layout.padding.bottom = { type: 'token', name: 'l' };
    authored.dataSources.push({
      id: 'authored-den-remote', kind: 'model', model: 'media-remote@1',
      inputs: { providerId: 'den-streamer' },
    });
    const result = importHouseLayout(authored, appHouse());
    expect(result.added).toContain('room-den');
    const room = result.document.pages.find(page => page.id === 'room-den') as any;
    expect(room.layout.padding.bottom).toEqual({ type: 'token', name: 'm' });
    expect(room.components).toHaveLength(1);
    const section = room.components[0];
    expect(section).toMatchObject({
      id: 'room-den-section-0', type: 'section',
      props: {
        header: 'Quick App Launch', footer: '', style: 'plain', density: 'thin',
        hasGlyphs: false, spacing: { type: 'token', name: 'm' },
      },
    });
    const grid = section.children[0];
    expect(grid).toMatchObject({
      id: 'room-den-section-0-grid', type: 'tile-grid',
      props: {
        minimum: 'tile-dynamic-type@1', maxColumns: 4,
        spacing: { type: 'token', name: 'm' }, equalRowHeights: true,
        shortRow: 'leading', fold: 'page',
      },
    });
    expect(grid.children.map((node: any) => node.title)).toEqual(['Streaming A', 'Game']);
    expect(grid.children.map((node: any) => node.props.key)).toEqual(['Streaming A', 'Game']);
    expect(grid.children.map((node: any) => node.binding.sourceId)).toEqual(['authored-den-remote', 'authored-den-remote']);
    expect(grid.children[0].props).toMatchObject({ kind: 'app', artwork: 'provider', whiteBackground: true });
    expect(grid.children[1].props).toMatchObject({
      kind: 'app', artwork: 'none', whiteBackground: false,
      icon: { type: 'sf-symbol', name: 'gamecontroller' },
    });
    expect(JSON.stringify(room)).not.toContain('demo_launch_app');
    expect(JSON.stringify(room)).not.toContain('sensor.demo_den_source');
    expect(result.document.dataSources.filter(source =>
      source.kind === 'model' && (source as any).model === 'media-remote@1'
      && (source as any).inputs.providerId === 'den-streamer',
    )).toHaveLength(1);
    expect(() => compileCompositionDocument(result.document)).not.toThrow();
    const again = importHouseLayout(result.document, appHouse());
    expect(again.added).toEqual([]);
    expect(again.document).toEqual(result.document);
  });

  it('keeps a valid app when an unrelated legacy device uses consoleState', () => {
    const config = appHouse();
    const remote: any = config.media.remotes[0];
    remote.apps = [remote.apps[1]];
    const device = {
      title: 'TV', entityId: 'media_player.demo_den_tv', icon: 'mdi:television',
      activeHoldResetEntityIds: [], activeStates: [], stateLabels: {},
    };
    remote.devices = [
      device,
      { ...device, title: 'Console', entityId: 'media_player.demo_den_console',
        stateResolver: { consoleState: {} } },
    ];
    const result = importHouseLayout(draft(), config);
    const room = result.document.pages.find(page => page.id === 'room-den') as any;
    expect(room.components[0].children[0].children.map((node: any) => node.props.key)).toEqual(['Game']);
    expect(result.document.dataSources).toContainEqual({
      id: 'room-den-apps-source', kind: 'model', model: 'media-remote@1',
      inputs: { providerId: 'den-streamer' },
    });
    expect(result.dropped.map(note => note.path)).not.toContain('media.remotes[0].devices[1].stateResolver');
    expect(() => compileCompositionDocument(result.document)).not.toThrow();
  });

  it.each([
    ['a duplicate app title', (remote: any) => {
      remote.apps[1].title = remote.apps[0].title;
    }, 'media.remotes[0]/apps', 'ambiguous or invalid'],
    ['an app without an action', (remote: any) => {
      delete remote.apps[0].action;
    }, 'media.remotes[0].apps[0].action', 'malformed'],
    ['an app with an unsafe service target', (remote: any) => {
      remote.apps[0].action.command.call.target = 'script.demo_launch_app';
    }, 'media.remotes[0]/apps/0', 'ambiguous or invalid'],
  ])('rejects the provider reference for %s', (_kind, change, path, reason) => {
    const config = appHouse();
    change(config.media.remotes[0]);
    const result = importHouseLayout(draft(), config);
    const room = result.document.pages.find(page => page.id === 'room-den') as any;
    expect(room.components[0].children[0].children).toEqual([]);
    expect(result.document.dataSources.some(source =>
      source.kind === 'model' && (source as any).model === 'media-remote@1',
    )).toBe(false);
    expect(result.dropped).toContainEqual({
      path,
      reason: expect.stringMatching(reason),
    });
    expect(() => compileCompositionDocument(result.document)).not.toThrow();
  });

  it.each([
    ['missing', (config: any) => { config.media.remotes = []; }, 'No media provider'],
    ['ambiguous', (config: any) => { config.media.remotes.push(structuredClone(config.media.remotes[0])); }, 'More than one media provider'],
    ['malformed', (config: any) => { delete config.media.remotes[0].appSectionTitle; }, 'malformed'],
  ])('keeps the native zero-tile fallback and reports a %s app provider', (_kind, change, reason) => {
    const config = appHouse();
    change(config);
    const authored = draft();
    authored.pages[0].layout.padding.bottom = { type: 'token', name: 'l' };
    const result = importHouseLayout(authored, config);
    const room = result.document.pages.find(page => page.id === 'room-den') as any;
    expect(room.components[0].children[0].children).toEqual([]);
    expect(room.layout.padding.bottom).toEqual({ type: 'token', name: 'l' });
    expect(result.document.dataSources.some(source =>
      source.kind === 'model' && (source as any).model === 'media-remote@1',
    )).toBe(false);
    expect(result.dropped).toContainEqual({
      path: expect.stringMatching(/rooms\.pages\[0\]\.sections\[0\]\.layout\.appLaunch\.remoteId|media\.remotes\[0\]/),
      reason: expect.stringMatching(reason),
    });
    expect(() => compileCompositionDocument(result.document)).not.toThrow();
  });

  it('drops only an app whose exact provider title cannot name a remote key', () => {
    const config = appHouse();
    (config.media.remotes[0].apps[0].title as string) = 'A'.repeat(81);
    const result = importHouseLayout(draft(), config);
    const room = result.document.pages.find(page => page.id === 'room-den') as any;
    expect(room.components[0].children[0].children.map((node: any) => node.title)).toEqual(['Game']);
    expect(room.layout.padding.bottom).toEqual({ type: 'token', name: 'm' });
    expect(result.dropped).toContainEqual({
      path: 'media.remotes[0].apps[0].title',
      reason: 'The exact app title cannot be represented as an app key; this tile was not imported.',
    });
    expect(() => compileCompositionDocument(result.document)).not.toThrow();
  });

  it('does not apply app-launch padding to an ordinary room page', () => {
    const authored = draft();
    authored.pages[0].layout.padding.bottom = { type: 'token', name: 'l' };
    const result = importHouseLayout(authored, house());
    const room = result.document.pages.find(page => page.id === 'room-den') as any;
    expect(room.layout.padding.bottom).toEqual({ type: 'token', name: 'l' });
    expect(room.components[0].type).toBe('section');
  });

  it('keeps a hidden app-launch section off the newly imported room page', () => {
    const config = appHouse();
    config.rooms.pages[0].sections[0].showOnRoomPage = false;
    (config.rooms.pages[0].overviewCards as any[]).push({
      kind: 'light', entityId: 'light.demo_den', title: 'Light', icon: 'mdi:lightbulb',
      showState: true, activeStates: [], disabledStates: [], stateLabels: {}, subtitleEntityIds: [],
    });
    const authored = draft();
    authored.pages[0].layout.padding.bottom = { type: 'token', name: 'l' };
    const result = importHouseLayout(authored, config);
    const room = result.document.pages.find(page => page.id === 'room-den') as any;
    expect(room.components.map((component: any) => component.id)).toEqual(['room-den-overview']);
    expect(room.layout.padding.bottom).toEqual({ type: 'token', name: 'l' });
    expect(result.document.dataSources.some(source =>
      source.kind === 'model' && (source as any).model === 'media-remote@1',
    )).toBe(false);
    expect(() => compileCompositionDocument(result.document)).not.toThrow();
  });

  it('carries state colours and the symbols the app already maps, and reports only an unknown icon', () => {
    const result = importHouseLayout(draft(), { rooms: { items: [], pages: [{ ...twoRooms().rooms.pages[0], id: 'den' }, { id: 'hall', title: 'Hall',
      overviewCards: [{ kind: 'light', entityId: 'light.demo_hall', title: 'Lamp', icon: 'mdi:demo-unmapped', showState: true, activeStates: [], disabledStates: [], stateLabels: {}, subtitleEntityIds: [] }], sections: [] }] } });
    const den = JSON.stringify(result.document.pages.find(page => page.id === 'room-den'));
    expect(den).toContain('"name":"tv"');
    expect(den).toContain('"offFill":{"type":"solid-rgb","red":255,"green":128,"blue":0}');
    expect(result.dropped.map(note => note.path)).toEqual(['rooms.pages[1].overviewCards[0].icon']);
  });

  it('imports nothing from an empty house and never throws', () => {
    const result = importHouseLayout(draft(), {});
    expect(result.added).toEqual([]);
    expect(result.dropped).toEqual([]);
  });
});

describe('POST /native/api/import-house-config', () => {
  const haToken = 'synthetic-ha-token-that-must-never-leave-the-server';
  const token = 'synthetic-import-token';
  async function studio(houseConfig: Record<string, unknown>) {
    const fake = await fakeHomeAssistant({ token: haToken, houseConfig });
    cleanup.push(() => fake.close());
    const directory = await mkdtemp(path.join(os.tmpdir(), 'house-import-'));
    cleanup.push(() => rm(directory, { recursive: true, force: true }));
    const store = await StudioStore.open(directory);
    cleanup.push(() => store.close());
    const application = createApp(store, { production: false, port: 0, host: '127.0.0.1', dataDir: directory,
      authToken: token, haUrl: fake.url, haToken });
    application.app.use(application.errorHandler);
    const server = http.createServer(application.app);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    cleanup.push(async () => { application.close(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const request = (endpoint: string, method = 'GET', body?: unknown) => fetch(`${base}${endpoint}`, {
      method, headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { fake, request, draft: async (): Promise<CompositionDraft> => (await request('/native/api/draft')).json() };
  }

  it('reads the live house config, saves the added parts as a new revision and lists what was dropped', async () => {
    const f = await studio(house());
    const before = await f.draft();
    const response = await f.request('/native/api/import-house-config', 'POST', { expectedRevision: before.revision });
    expect(response.status).toBe(200);
    const body = await response.json() as { revision: number; added: string[]; kept: string[]; dropped: { path: string; reason: string }[] };
    expect(body.revision).toBe(before.revision + 1);
    expect(body.added).toEqual(expect.arrayContaining(['records-chores', 'records-groceries']));
    expect(body.dropped.map(note => note.path)).toContain('chores.quickLinks[0].tint');
    const after = await f.draft();
    expect(after.revision).toBe(body.revision);
    expect(after.document.dataSources.some(source => source.id === 'records-chores')).toBe(true);
    expect(JSON.stringify(body)).not.toContain(haToken);
    const second = await (await f.request('/native/api/import-house-config', 'POST', { expectedRevision: after.revision })).json() as typeof body;
    expect(second.added).toEqual([]);
    expect(second.revision).toBe(after.revision);
  });

  it('saves an accepted light sheet as one compile-checked draft revision', async () => {
    const f = await studio(lightHouse());
    const before = await f.draft();
    const response = await f.request('/native/api/import-house-config', 'POST', { expectedRevision: before.revision });
    expect(response.status).toBe(200);
    const body = await response.json() as { revision: number; added: string[]; dropped: { path: string }[] };
    expect(body.added).toEqual(expect.arrayContaining(['room-den', 'lights-den']));
    expect(body.dropped.map(note => note.path)).not.toContain('rooms.pages[0].overviewCards[0].sheet');
    const after = await f.draft();
    expect(after.revision).toBe(before.revision + 1);
    expect(after.document.modals.find(modal => modal.id === 'lights-den')).toBeDefined();
    expect(() => compileCompositionDocument(after.document)).not.toThrow();
  });

  it('refuses a stale revision without touching the draft', async () => {
    const f = await studio(house());
    const before = await f.draft();
    expect((await f.request('/native/api/import-house-config', 'POST', { expectedRevision: before.revision + 5 })).status).toBe(409);
    expect((await f.draft()).revision).toBe(before.revision);
  });
});
