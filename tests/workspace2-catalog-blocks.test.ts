import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bodyNodes, expandRef, expandSources } from '../src/shared/composition/components';
import type { ComponentRefNode, CompositionDocument } from '../src/shared/composition/schema';
import { compositionErrors } from '../src/composition-editor';
import { makeMap, paletteGroups, paletteTypes, tileType, tileTypes } from '../src/workspace2/add/catalog';
import { endOf, insertMade, insertType, type Destination } from '../src/workspace2/add/insert';

import { typeName } from '../src/workspace2/util';

const home = (JSON.parse(readFileSync(new URL('../src/preview2/fixtures/home-domains.json', import.meta.url), 'utf8')) as { document: CompositionDocument }).document;
const where = endOf(home, 'page:page-home') as Destination;
describe('the catalog is keyed by what an entry is', () => {
  it('has one entry per key, and Command, Choice, Readout and Map are not new node types', () => {
    const keys = tileTypes.map(entry => entry.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(['command', 'choice', 'toggle'].map(key => tileType(key)?.type)).toEqual(['bound-control', 'bound-control', undefined]);
    expect(tileType('readout')?.type).toBe('status-pill');
    expect(tileType('map')?.type).toBe('picture-surface');
  });
  it('lists every palette key in a group and every key in the catalog', () => {
    for (const key of paletteTypes.components.concat(paletteTypes.controls)) expect(tileType(key), key).toBeTruthy();
    expect(paletteGroups.components.map(group => group.title)).toEqual(['Layout', 'Tiles', 'Content', 'Ready-Made']);
    expect(paletteGroups.controls.map(group => group.title)).toEqual(['Controls']);
  });
  it('adds a Choice with two choices and a Readout of an entity, both compiling', () => {
    const choice = insertType(home, where, 'choice').document;
    expect(compositionErrors(choice)).toEqual([]);
    const readout = insertType(home, where, 'readout', { entityId: 'sensor.example_battery', name: 'Battery' }).document;
    expect(compositionErrors(readout)).toEqual([]);
    expect(readout.dataSources.length).toBe(home.dataSources.length + 1);
  });
  it('starts a Command as a button that calls a service, with no entity chosen yet', () => {
    const made = insertType(home, where, 'command').document;
    const node = made.pages[0].components.find(item => item.id.startsWith('command-')) as unknown as { props: { kind: string }; action: { service: string } };
    expect(node.props.kind).toBe('button');
    expect(node.action.service).toBe('turn_on');
    expect(compositionErrors(made)).toEqual([]);
  });
  it('adds the Security System card as a template of ordinary parts, once, and points every part of a use at its entity', () => {
    const first = insertType(home, where, 'tpl-security-system', { entityId: 'alarm_control_panel.example_house' });
    const { document } = insertType(first.document, endOf(first.document, 'page:page-home') as Destination, 'tpl-security-system', { entityId: 'alarm_control_panel.example_cabin' });
    expect(compositionErrors(document)).toEqual([]);
    const cards = document.pages[0].components.filter(item => item.type === 'component-ref' && item.componentId === 'tpl-security-system') as ComponentRefNode[];
    expect(cards.map(card => card.args)).toEqual([{ entity: 'alarm_control_panel.example_house' }, { entity: 'alarm_control_panel.example_cabin' }]);
    const entries = document.componentLibrary!.filter(entry => entry.id === 'tpl-security-system');
    expect(entries).toHaveLength(1);
    const drawn = JSON.stringify([expandRef(cards[1], entries[0]), ...expandSources(cards[1], entries[0])]);
    expect(drawn.split('alarm_control_panel.example_cabin')).toHaveLength(6);
    expect(drawn).not.toContain('"alarm_control_panel.example"');
    expect([...new Set(bodyNodes(entries[0].node).map(node => node.type))].sort()).toEqual(['stack', 'symbol', 'text', 'tile-grid']);
  });
  it('lets a button of the Security System card go, or move to another service, like any other node', () => {
    const { document } = insertType(home, where, 'tpl-security-system', { entityId: 'alarm_control_panel.example_house' });
    const entry = document.componentLibrary!.find(item => item.id === 'tpl-security-system')!;
    const grid = bodyNodes(entry.node).find(node => node.type === 'tile-grid') as unknown as { children: { id: string; action: { cases: { then: { service: string } }[] } }[] };
    expect(grid.children.map(item => item.id)).toEqual(['security-disarm', 'security-home', 'security-away', 'security-night']);
    grid.children[2].action.cases[0].then.service = 'alarm_arm_vacation';
    const [gone] = grid.children.splice(3, 1);
    entry.bindings = entry.bindings!.filter(binding => binding.nodeId !== gone.id);
    expect(compositionErrors(document)).toEqual([]);
  });
  it('names the nodes by what they are', () => {
    const map = makeMap('s', 'Rosie').node;
    expect(typeName(map)).toBe('Picture Surface');
  });
});

