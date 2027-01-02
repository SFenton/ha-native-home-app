import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ComponentEntry, CompositionDocument } from '../src/shared/composition/schema';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import { assertGenericTemplateEntry, defaultArgs } from '../src/shared/composition/templates/parts';
import { booleanPower, coverTile, doorTile, installTemplate, isRegisteredEntityTemplate, lightDetail, lightPower, lightTile, lockTile, matchesTemplateEntry, powerTile, quickAddTemplate, registeredTemplate, resolveRequiredStyle, securitySystem, switchPower, templateById, templatePreview, templateRef, templates, withTemplates } from '../src/shared/composition/templates';
import { catalogEntry, tileType, typeForEntity } from '../src/workspace2/add/catalog';
import { canHold, endOf, insertEntity, insertMade, insertType } from '../src/workspace2/add/insert';
import { documentEdit } from '../src/workspace2/editors/documentEdit';
import { buildDocumentIndex } from '../src/preview2/model';
import { bodyNodes, expandDocument, findNode, readField } from '../src/shared/composition/components';

const empty = () => createCompositionDocument('registry-test');
const errors = (document: CompositionDocument) => { try { compileCompositionDocument(document); return []; } catch (error) { if (error instanceof CompositionValidationError) return error.issues; throw error; } };
const place = (document: CompositionDocument, template = lightTile, entityId = template.sample.entityId, name?: string) => {
  const installed = installTemplate(document, template, entityId);
  return { ...installed, node: templateRef(template, `place-${entityId}`, installed.installed, { entityId, name }) };
};
const page = (document: CompositionDocument, template = lightTile, entityId = template.sample.entityId, name?: string) => {
  const result = place(document, template, entityId, name);
  return { ...result.document, pages: [{ ...result.document.pages[0], components: [result.node] }] };
};
const library = (): CompositionDocument => {
  const doc = empty();
  const grid = { id: 'grid', title: 'Grid', type: 'stack' as const, layout: { span: 1 }, props: { axis: 'vertical' as const, spacing: { type: 'token' as const, name: 'm' as const } }, children: [] };
  const ref = { id: 'saved', type: 'component-ref' as const, componentId: 'custom', layout: { span: 1 } };
  return { ...doc, componentLibrary: [{ id: 'custom', name: 'Custom', node: grid }], pages: [{ ...doc.pages[0], components: [ref] }] };
};
const incompatibleLight = { ...lightPower, actionId: undefined, rules: [{ states: ['on'], class: 'resting' as const, active: true }], fallback: { class: 'resting' as const, active: false } };
const ownerCanonical = (): ComponentEntry => ({ ...lightTile.entry, params: [{ name: 'title', kind: 'text' }], bindings: [{ param: 'title', nodeId: 'tile', field: 'title' }] });
const ownerSuffixed = (): ComponentEntry => {
  const node = lightTile.entry.node;
  if (node.type !== 'state-tile') throw new Error('expected a light state tile');
  return { ...lightTile.entry, id: 'tpl-light-tile-2', name: 'Owner custom', node: { ...node, title: 'Owner custom', props: {} }, params: [{ name: 'entity', kind: 'entity-id' }], bindings: [{ param: 'entity', nodeId: 'tile', field: 'binding/entityId' }] };
};
const editFallback = (entry: ComponentEntry): ComponentEntry => {
  const node = entry.node;
  if (node.type !== 'state-tile') throw new Error('expected a light state tile');
  return { ...entry, name: 'Owner light', node: { ...node, title: 'Edited light', icon: { type: 'sf-symbol', name: 'star', rendering: 'canonical', unavailable: 'fallback' }, glyphTint: { type: 'solid-rgb', red: 10, green: 20, blue: 30 },
    props: { ...node.props, subtitle: { type: 'literal', value: 'Edited subtitle' } } },
    params: [...(entry.params ?? []), { name: 'extra', kind: 'text', label: 'Extra' }],
    bindings: [...(entry.bindings ?? []), { param: 'extra', nodeId: node.id, field: 'props/subtitle/value' }] };
};

describe('the unified template registry', () => {
  it('owns generic entries, domains and unique Quick-Add routes', () => {
    const routes = templates.flatMap(template => template.quickAdd.flatMap(domain => (template.quickAddClasses ?? [undefined]).map(deviceClass => `${domain}:${deviceClass ?? ''}`)));
    expect(new Set(routes).size).toBe(routes.length);
    for (const template of templates) {
      expect(templateById(template.id)).toBe(template);
      expect(() => assertGenericTemplateEntry(template.entry)).not.toThrow();
      expect(template.quickAdd.every(domain => template.accepts.includes(domain))).toBe(true);
    }
    expect(quickAddTemplate('light')).toBe(lightTile);
    expect(quickAddTemplate('switch')).toBe(powerTile);
    expect(quickAddTemplate('input_boolean')).toBe(powerTile);
    expect(quickAddTemplate('alarm_control_panel')).toBe(securitySystem);
    expect(quickAddTemplate('lock')).toBe(lockTile);
    expect(quickAddTemplate('cover', 'garage')).toBe(doorTile);
    expect(quickAddTemplate('cover', 'blind')).toBe(coverTile);
  });

  it('keeps Security entry and reference byte-identical', () => {
    const before = JSON.stringify(JSON.parse(readFileSync(new URL('../contract/corpus/accept/ink-rules-template-card.json', import.meta.url), 'utf8')).document.componentLibrary[0]);
    expect(JSON.stringify(securitySystem.entry)).toBe(before);
    const ref = place(empty(), securitySystem, 'alarm_control_panel.demo').node;
    expect(JSON.stringify(ref)).toBe(JSON.stringify({ id: 'place-alarm_control_panel.demo', type: 'component-ref', layout: { span: 1 }, componentId: securitySystem.id, args: { entity: 'alarm_control_panel.demo' } }));
  });

  it('compiles each accepted domain, synthetic state and one-click argument shape', () => {
    for (const template of templates) for (const domain of template.accepts) {
      const entityId = `${domain}.demo_example`;
      const doc = page(empty(), template, entityId);
      expect(errors(doc)).toEqual([]);
      const ref = doc.pages[0].components[0];
      if (ref.type !== 'component-ref') throw new Error('missing reference');
      expect(ref.args?.[template.id === 'tpl-room-overview' ? 'first' : template.id === 'tpl-todo-list' ? 'list' : 'entity'] ?? ref.args?.camera).toBe(entityId);
      if (template === lightDetail) expect(ref.args).toMatchObject({ title: 'Light' });
      if (template === lockTile || template === doorTile || template === coverTile) expect(ref.args).toHaveProperty('title');
      if ([lightTile, powerTile].includes(template) || template.id === 'binary-sensor-tile') expect(ref.args).toMatchObject({ title: template === lightTile ? 'Light' : template === powerTile ? 'Power' : 'Sensor', icon: domain === 'light' ? 'lightbulb' : domain === 'binary_sensor' ? 'sensor.fill' : 'power' });
      if (template === powerTile) expect(ref.values?.styleId).toBe(domain === 'light' ? 'light-power' : domain === 'input_boolean' ? 'boolean-power' : 'switch-power');
      for (const index of template.sample.states.keys()) expect(errors(templatePreview(template, index).document)).toEqual([]);
    }
  });

  it('installs only the needed styles and leaves compatible and incompatible styles untouched', () => {
    expect(installTemplate(empty(), lightTile).document.stateStyles?.styles.map(style => style.id)).toEqual(['light-power']);
    const collision = { ...lightPower, actionId: undefined, rules: [{ states: ['on'], class: 'resting' as const, active: true }], fallback: { class: 'resting' as const, active: false } };
    const doc = { ...empty(), stateStyles: { type: 'state-styles@1' as const, styles: [collision] } };
    const first = installTemplate(doc, lightTile);
    const second = installTemplate(first.document, lightTile);
    expect(first.document.stateStyles?.styles.map(style => style.id)).toEqual(['light-power', 'light-power-2']);
    expect(second.document).toBe(first.document);
    expect(first.document.stateStyles?.styles[0]).toBe(collision);
    expect(first.installed.entry.node).toMatchObject({ binding: { styleId: 'light-power-2' } });
    const compatible = { ...lightPower, request: { lockoutSeconds: 0, ackTimeoutSeconds: 1, settleTimeoutSeconds: 0, errorHoldSeconds: 0, onTimeout: 'revert' as const } };
    expect(installTemplate({ ...empty(), stateStyles: { type: 'state-styles@1', styles: [compatible] } }, lightTile).document.stateStyles?.styles).toEqual([compatible]);
    expect(switchPower.fallback).not.toHaveProperty('icon');
    expect(booleanPower.rules[2]).not.toHaveProperty('icon');
  });

  it('reuses compatible light-power-3 across a hole instead of allocating light-power-2', () => {
    const suffix = { ...lightPower, id: 'light-power-3' }, styles = [incompatibleLight, suffix];
    expect(resolveRequiredStyle(styles, lightPower)).toEqual({ id: 'light-power-3' });
    const document = { ...empty(), stateStyles: { type: 'state-styles@1' as const, styles } };
    const result = installTemplate(document, lightTile);
    expect(result.document.stateStyles?.styles).toBe(styles);
    expect(result.installed.entry.node).toMatchObject({ binding: { styleId: 'light-power-3' } });
  });

  it('reuses compatible light-power-3 across a hole at the 32-style cap', () => {
    const suffix = { ...lightPower, id: 'light-power-3' };
    const styles = [incompatibleLight, suffix, ...Array.from({ length: 30 }, (_, n) => ({ ...lightPower, id: `other-${n}` }))];
    const document = { ...empty(), stateStyles: { type: 'state-styles@1' as const, styles } };
    const result = installTemplate(document, lightTile);
    expect(result.document.stateStyles?.styles).toBe(styles);
    expect(result.document.stateStyles?.styles).toHaveLength(32);
    expect(result.installed.entry.node).toMatchObject({ binding: { styleId: 'light-power-3' } });
  });

  it('prefers an absent canonical style under 32, reuses a suffix at 32, and allocates the lowest free suffix when none fits', () => {
    const suffix = { ...lightPower, id: 'light-power-3' };
    expect(resolveRequiredStyle([suffix], lightPower)).toEqual({ id: 'light-power', add: lightPower });
    const full = [suffix, ...Array.from({ length: 31 }, (_, n) => ({ ...lightPower, id: `other-${n}` }))];
    expect(resolveRequiredStyle(full, lightPower)).toEqual({ id: 'light-power-3' });
    expect(resolveRequiredStyle(full.slice(1), lightPower)).toEqual({ id: 'light-power', add: lightPower });
    expect(resolveRequiredStyle(full.filter(style => style.id !== suffix.id).concat({ ...lightPower, id: 'light-power-4' }), lightPower)).toEqual({ id: 'light-power-4' });
    expect(() => resolveRequiredStyle(full.map(style => style.id === suffix.id ? { ...incompatibleLight, id: suffix.id } : style), lightPower)).toThrow(/32 state styles/);
    expect(resolveRequiredStyle([incompatibleLight, { ...incompatibleLight, id: 'light-power-3' }], lightPower)).toEqual({ id: 'light-power-2', add: { ...lightPower, id: 'light-power-2' } });
  });

  it('keeps reused entries untouched, binds the only entity param, and supplies owner-added params', () => {
    const installed = installTemplate(empty(), lightTile);
    const entry = installed.installed.entry;
    const customized: ComponentEntry = { ...entry, node: entry.node.type === 'state-tile' ? { ...entry.node, props: { ...entry.node.props, subtitle: { type: 'literal', value: 'Extra' } } } : entry.node,
      params: [...(entry.params ?? []).filter(param => param.name !== 'entity'), { name: 'device', kind: 'entity-id', label: 'Device' }, { name: 'extra', kind: 'text', label: 'Extra' }],
      bindings: [...(entry.bindings ?? []).filter(binding => binding.param !== 'entity'), ...(entry.bindings ?? []).filter(binding => binding.param === 'entity').map(binding => ({ ...binding, param: 'device' })), { param: 'extra', nodeId: 'tile', field: 'props/subtitle/value' }] };
    const doc = { ...installed.document, componentLibrary: [customized] };
    const next = installTemplate(doc, lightTile, 'light.demo_unnamed');
    expect(next.installed.entry).toBe(customized);
    expect(defaultArgs(customized)?.extra).toBe('Extra');
    expect(templateRef(lightTile, 'ref', next.installed, { entityId: 'light.demo_unnamed' }).args).toMatchObject({ device: 'light.demo_unnamed', title: 'Light', icon: 'lightbulb', extra: 'Extra' });
    expect(errors(page(doc, lightTile, 'light.demo_unnamed'))).toEqual([]);
    const noTitle = { ...customized, params: customized.params?.filter(param => param.name !== 'title'), bindings: customized.bindings?.filter(binding => binding.param !== 'title') };
    const untitled = installTemplate({ ...doc, componentLibrary: [noTitle] }, lightTile, 'light.demo_unnamed');
    expect(templateRef(lightTile, 'ref', untitled.installed, { entityId: 'light.demo_unnamed', title: 'Ignored' }).args).toEqual({ device: 'light.demo_unnamed', icon: 'lightbulb', extra: 'Extra' });
    const noStyle = { ...powerTile.entry, params: powerTile.entry.params?.filter(param => param.name !== 'styleId') };
    const reused = installTemplate({ ...empty(), componentLibrary: [noStyle] }, powerTile, 'input_boolean.demo');
    expect(reused.document.stateStyles).toBeUndefined();
  });

  it('allocates -2 when an owner replaced the entry without an entity parameter', () => {
    const custom = { ...lightTile.entry, params: [{ name: 'title', kind: 'text' as const }], bindings: [{ param: 'title', nodeId: 'tile', field: 'title' }] };
    const doc = { ...empty(), componentLibrary: [custom] };
    const first = installTemplate(doc, lightTile);
    const second = installTemplate(first.document, lightTile);
    expect(first.installed.entry.id).toBe('tpl-light-tile-2');
    expect(second.installed.entry.id).toBe('tpl-light-tile-2');
    expect(first.document.componentLibrary?.[0]).toBe(custom);
    expect(isRegisteredEntityTemplate(custom)).toBe(false);
  });

  it('skips an unrelated suffixed owner entry and reuses the genuine built-in at the lowest free ID', () => {
    const canonical = ownerCanonical(), unrelated = ownerSuffixed();
    const document = { ...empty(), componentLibrary: [canonical, unrelated] };
    const first = installTemplate(document, lightTile);
    expect(first.installed.entry.id).toBe('tpl-light-tile-3');
    expect(first.installed.entry).toMatchObject({ ...lightTile.entry, id: 'tpl-light-tile-3', node: { ...lightTile.entry.node, id: 'tile-2' }, bindings: lightTile.entry.bindings?.map(binding => binding.nodeId ? { ...binding, nodeId: 'tile-2' } : binding) });
    expect(first.document.componentLibrary?.[0]).toBe(canonical);
    expect(first.document.componentLibrary?.[1]).toBe(unrelated);
    expect(first.document.componentLibrary).toHaveLength(3);
    const second = installTemplate(first.document, lightTile);
    expect(second.document).toBe(first.document);
    expect(second.installed.entry).toBe(first.installed.entry);
    expect(second.installed.entry.id).toBe('tpl-light-tile-3');
  });

  it('recognizes genuine suffixed definitions but not unrelated owner entries with the same ID and node type', () => {
    const canonical = ownerCanonical(), unrelated = ownerSuffixed();
    const fallback = installTemplate({ ...empty(), componentLibrary: [canonical] }, lightTile).installed.entry;
    expect(fallback.id).toBe('tpl-light-tile-2');
    expect(matchesTemplateEntry(fallback, lightTile)).toBe(true);
    expect(isRegisteredEntityTemplate(fallback)).toBe(true);
    expect(registeredTemplate(fallback)).toBe(lightTile);
    expect(isRegisteredEntityTemplate(unrelated)).toBe(false);
    expect(registeredTemplate(unrelated)).toBeUndefined();
    expect(matchesTemplateEntry(unrelated, lightTile)).toBe(false);
    expect(isRegisteredEntityTemplate({ ...fallback, id: 'tpl-light-tile-custom' })).toBe(false);
    expect(isRegisteredEntityTemplate({ ...fallback, name: 'Renamed Light' })).toBe(true);
    expect(isRegisteredEntityTemplate({ ...fallback, params: [] })).toBe(false);
  });

  it('keeps a genuine Light fallback registered and reuses it after presentation and extra-param edits', () => {
    const canonical = ownerCanonical();
    const installed = installTemplate({ ...empty(), componentLibrary: [canonical] }, lightTile);
    const edited = editFallback(installed.installed.entry);
    const document = { ...installed.document, componentLibrary: [canonical, edited] };
    expect(matchesTemplateEntry(edited, lightTile)).toBe(true);
    expect(isRegisteredEntityTemplate(edited)).toBe(true);
    expect(registeredTemplate(edited)).toBe(lightTile);
    const reused = installTemplate(document, lightTile);
    expect(reused.document).toBe(document);
    expect(reused.installed.entry).toBe(edited);
    expect(reused.document.componentLibrary?.map(entry => entry.id)).toEqual(['tpl-light-tile', 'tpl-light-tile-2']);
    expect(templateRef(lightTile, 'ref', reused.installed, { entityId: 'light.demo_unnamed' }).args).toMatchObject({ entity: 'light.demo_unnamed', title: 'Edited light', extra: 'Edited subtitle' });
    const renamed = { ...edited, params: edited.params?.map(param => param.name === 'entity' ? { ...param, name: 'device' } : param), bindings: edited.bindings?.map(binding => binding.param === 'entity' ? { ...binding, param: 'device' } : binding) };
    expect(isRegisteredEntityTemplate(renamed)).toBe(true);
    expect(templateRef(lightTile, 'ref', { ...reused.installed, entry: renamed, params: renamed.params ?? [] }, { entityId: 'light.demo_unnamed' }).args?.device).toBe('light.demo_unnamed');
  });

  it('drops a suffixed Light fallback after changing the swipe service', () => {
    const canonical = ownerCanonical();
    const installed = installTemplate({ ...empty(), componentLibrary: [canonical] }, lightTile);
    const fallback = installed.installed.entry;
    if (fallback.node.type !== 'state-tile' || !fallback.node.props.swipe) throw new Error('expected a swiping Light');
    const swipe = fallback.node.props.swipe;
    if (swipe.action?.type !== 'call-service') throw new Error('expected a service action');
    const edited: ComponentEntry = { ...fallback, node: { ...fallback.node, props: { ...fallback.node.props, swipe: { ...swipe, action: { ...swipe.action, service: 'toggle' } } } } };
    const document = { ...installed.document, componentLibrary: [canonical, edited] };
    const ref = templateRef(lightTile, 'light-ref', { ...installed.installed, entry: edited }, { entityId: 'light.demo_custom' });
    const placed = { ...document, pages: [{ ...document.pages[0], components: [ref] }] };
    expect(errors(placed)).toEqual([]);
    expect(isRegisteredEntityTemplate(edited)).toBe(false);
    expect(registeredTemplate(edited)).toBeUndefined();
    const reused = installTemplate(placed, lightTile);
    expect(reused.installed.entry.id).toBe('tpl-light-tile-3');
    expect(registeredTemplate(ownerSuffixed())).toBeUndefined();
  });

  it('allocates a collision-free Light fallback body and remaps its entity and presentation bindings', () => {
    const canonical = { ...lightTile.entry, params: lightTile.entry.params?.filter(param => param.kind !== 'entity-id'), bindings: lightTile.entry.bindings?.filter(binding => binding.param !== 'entity') };
    const before = { ...empty(), stateStyles: { type: 'state-styles@1' as const, styles: [lightPower] }, componentLibrary: [canonical] };
    expect(() => compileCompositionDocument(before)).not.toThrow();
    expect(errors(before)).toEqual([]);
    const installed = installTemplate(before, lightTile);
    const fallback = installed.installed.entry;
    expect(fallback.id).toBe('tpl-light-tile-2');
    expect(fallback.node.id).not.toBe(canonical.node.id);
    expect(fallback.bindings?.filter(binding => binding.nodeId).every(binding => binding.nodeId === fallback.node.id)).toBe(true);
    const ref = templateRef(lightTile, 'light-ref', installed.installed, { entityId: 'light.demo_selected' });
    const placed = { ...installed.document, pages: [{ ...installed.document.pages[0], components: [ref] }] };
    expect(errors(placed)).toEqual([]);
    expect(() => compileCompositionDocument(placed)).not.toThrow();
    const expanded = expandDocument(compileCompositionDocument(placed).expanded).pages[0].components[0];
    expect(expanded).toMatchObject({ id: 'light-ref', binding: { entityId: 'light.demo_selected' }, props: { swipe: { action: { target: { entity_id: { value: 'light.demo_selected' } } }, zeroAction: { target: { entity_id: { value: 'light.demo_selected' } } } } } });
    expect(installTemplate(placed, lightTile).installed.entry).toBe(fallback);
  });

  it('remaps all colliding Security fallback descendants, group references and bindings across the library and surfaces', () => {
    const canonical = { ...securitySystem.entry, params: [], bindings: [] };
    const before = { ...empty(), componentLibrary: [canonical] };
    expect(errors(before)).toEqual([]);
    const installed = installTemplate(before, securitySystem);
    const fallback = installed.installed.entry;
    const original = bodyNodes(securitySystem.entry.node), nodes = bodyNodes(fallback.node);
    expect(fallback.id).toBe('tpl-security-system-2');
    expect(nodes).toHaveLength(original.length);
    expect(nodes.every((node, index) => node.id !== original[index].id)).toBe(true);
    expect(new Set([...bodyNodes(canonical.node), ...nodes].map(node => node.id)).size).toBe(nodes.length * 2);
    const status = findNode(fallback.node, 'security-status-2');
    if (status?.type !== 'stack') throw new Error('expected the status stack');
    expect(status.props.groups?.map(group => group.children)).toEqual([['security-badge-2'], ['security-state-2', 'security-detail-2']]);
    for (const binding of fallback.bindings ?? []) {
      if (binding.nodeId) {
        expect(findNode(fallback.node, binding.nodeId)).toBeDefined();
        expect(readField(findNode(fallback.node, binding.nodeId), binding.field)).toBe('alarm_control_panel.example');
      }
    }
    expect(isRegisteredEntityTemplate(fallback)).toBe(true);
    expect(registeredTemplate(fallback)).toBe(securitySystem);
    expect(installTemplate(installed.document, securitySystem).installed.entry).toBe(fallback);
    const ref = templateRef(securitySystem, 'security-ref', installed.installed, { entityId: 'alarm_control_panel.demo_selected' });
    const placed = { ...installed.document, pages: [{ ...installed.document.pages[0], components: [ref] }] };
    expect(errors(placed)).toEqual([]);
    expect(() => compileCompositionDocument(placed)).not.toThrow();
    const expanded = expandDocument(compileCompositionDocument(placed).expanded).pages[0].components[0];
    if (expanded.type !== 'stack') throw new Error('expected the expanded stack');
    expect(bodyNodes(expanded).filter(node => node.type === 'stack' && node.action).map(node => node.id)).toEqual(['security-ref~security-disarm-2', 'security-ref~security-home-2', 'security-ref~security-away-2', 'security-ref~security-night-2']);
    const pageNode = { id: 'security-system-2', title: 'Existing', type: 'text' as const, layout: { span: 1 }, props: { value: { type: 'literal' as const, value: 'Existing' }, style: 'body' as const, unavailableText: 'Unavailable' } };
    const other = { ...empty(), componentLibrary: [canonical, { id: 'owner', name: 'Owner', node: { ...pageNode, id: 'security-badge-2' } }], pages: [{ ...before.pages[0], components: [pageNode] }] };
    expect(errors(other)).toEqual([]);
    const collision = installTemplate(other, securitySystem).installed.entry;
    expect(collision.node.id).toBe('security-system-3');
    expect(bodyNodes(collision.node).some(node => node.id === 'security-system-2')).toBe(false);
    expect(findNode(collision.node, 'security-badge-3')).toBeDefined();
    const collisionStatus = findNode(collision.node, 'security-status-2');
    expect(collisionStatus).toMatchObject({ props: { groups: [{ children: ['security-badge-3'] }, { children: ['security-state-2', 'security-detail-2'] }] } });
  });

  it('allocates the next free ID when the owner deletes the entity param from a genuine fallback', () => {
    const canonical = ownerCanonical();
    const installed = installTemplate({ ...empty(), componentLibrary: [canonical] }, lightTile);
    const fallback = installed.installed.entry;
    const noEntity = { ...fallback, params: fallback.params?.filter(param => param.kind !== 'entity-id'), bindings: fallback.bindings?.filter(binding => binding.param !== 'entity') };
    const document = { ...installed.document, componentLibrary: [canonical, noEntity] };
    expect(isRegisteredEntityTemplate(noEntity)).toBe(false);
    const next = installTemplate(document, lightTile);
    expect(next.installed.entry.id).toBe('tpl-light-tile-3');
    expect(next.document.componentLibrary?.[1]).toBe(noEntity);
    expect(next.document.componentLibrary?.[2]).toBe(next.installed.entry);
  });

  it('matches Power and Security by their core wiring, not customizable fields', () => {
    const powerNode = powerTile.entry.node;
    if (powerNode.type !== 'state-tile') throw new Error('expected a power state tile');
    const power = { ...powerTile.entry, id: 'tpl-power-tile-2', name: 'Owner power', node: { ...powerNode, title: 'Edited power' } };
    expect(isRegisteredEntityTemplate(power)).toBe(true);
    expect(isRegisteredEntityTemplate({ ...power, node: { ...power.node, binding: { ...power.node.binding, styleId: 'owner-style' } } })).toBe(true);
    expect(isRegisteredEntityTemplate({ ...power, params: power.params?.filter(param => param.name !== 'styleId') })).toBe(false);
    expect(isRegisteredEntityTemplate({ ...power, node: { ...power.node, filledWhen: undefined } })).toBe(false);
    const securityNode = securitySystem.entry.node;
    if (securityNode.type !== 'stack') throw new Error('expected a security stack');
    const security = { ...securitySystem.entry, id: 'tpl-security-system-2', name: 'Owner security', node: { ...securityNode, title: 'Edited security' } };
    expect(isRegisteredEntityTemplate(security)).toBe(true);
    expect(registeredTemplate(security)).toBe(securitySystem);
    expect(isRegisteredEntityTemplate({ ...security, bindings: security.bindings?.filter(binding => !binding.nodeId) })).toBe(false);
  });

  it('recognizes an installed fallback with a suffixed style and routes a saved catalog entry to its exact ID', () => {
    const canonical = ownerCanonical(), unrelated = ownerSuffixed();
    const styles = [incompatibleLight, { ...lightPower, id: 'light-power-3' }];
    const document = { ...empty(), componentLibrary: [canonical, unrelated], stateStyles: { type: 'state-styles@1' as const, styles } };
    const installed = installTemplate(document, lightTile);
    const fallback = installed.installed.entry;
    expect(fallback.id).toBe('tpl-light-tile-3');
    expect(fallback.node).toMatchObject({ binding: { styleId: 'light-power-3' } });
    expect(isRegisteredEntityTemplate(fallback)).toBe(true);
    expect(registeredTemplate(fallback)).toBe(lightTile);
    expect(installTemplate(installed.document, lightTile).installed.entry).toBe(fallback);
    const kind = tileType(fallback.id, installed.document);
    expect(kind?.templateDefinition).toBe(lightTile);
    expect(kind?.domains).toEqual(['light']);
    expect(tileType(unrelated.id, installed.document)).toBeUndefined();
    const node = insertType(installed.document, endOf(installed.document, 'page:page-home')!, fallback.id, { entityId: 'light.demo_selected' }).document.pages[0].components[0];
    expect(node).toMatchObject({ type: 'component-ref', componentId: fallback.id, args: { entity: 'light.demo_selected' } });
  });

  it('enforces caps without changing the supplied document', () => {
    const styles = Array.from({ length: 32 }, (_, n) => ({ ...lightPower, id: `style-${n}` }));
    const fullStyles = { ...empty(), stateStyles: { type: 'state-styles@1' as const, styles } };
    expect(() => installTemplate(fullStyles, lightTile)).toThrow(/32 state styles/);
    const entries = Array.from({ length: 100 }, (_, n) => ({ ...lightTile.entry, id: `custom-${n}` }));
    expect(() => installTemplate({ ...empty(), componentLibrary: entries }, lightTile)).toThrow(/100 component library entries/);
  });

  it('routes Quick-Add to generic fallback in a library body and rejects nested refs', () => {
    const doc = library(), owner = 'node:saved' as const;
    expect(canHold(doc, owner, 'component-ref')).toBe(false);
    for (const [entityId, type] of [['switch.demo', 'bound-control'], ['input_boolean.demo', 'bound-control'], ['light.demo', 'bound-control'], ['alarm_control_panel.demo', 'row']]) {
      const result = insertEntity(doc, endOf(doc, owner)!, entityId);
      expect(result.document.componentLibrary?.[0].node).toMatchObject({ children: [{ type }] });
      expect(errors(result.document)).toEqual([]);
      expect(typeForEntity(entityId, item => canHold(doc, owner, item)).type).toBe(type);
    }
    expect(() => insertType(doc, endOf(doc, owner)!, lightTile.id)).toThrow();
  });

  it('allows all six fresh add permutations and edits with an existing library', () => {
    const permutations = [[lightTile, powerTile, securitySystem], [lightTile, securitySystem, powerTile], [powerTile, lightTile, securitySystem], [powerTile, securitySystem, lightTile], [securitySystem, lightTile, powerTile], [securitySystem, powerTile, lightTile]];
    for (const order of permutations) {
      let doc = empty();
      for (const template of order) {
        const next = insertType(doc, endOf(doc, 'page:page-home')!, template.id, { entityId: template.sample.entityId });
        doc = documentEdit(doc, next.document);
        expect(errors(doc)).toEqual([]);
      }
      const index = buildDocumentIndex(doc);
      expect(index.keys.length).toBeGreaterThan(3);
      const entry = doc.componentLibrary!.find(item => item.id === lightTile.id)!;
      const edit = { ...doc, componentLibrary: doc.componentLibrary!.map(item => item === entry ? { ...entry, name: 'Edited' } : item) };
      expect(errors(documentEdit(doc, edit))).toEqual([]);
    }
  });

  it('routes a future synthetic template through catalog and installation without UI edits', () => {
    const template = { ...lightTile, id: 'future-template', name: 'Future Template', accepts: ['sensor'], quickAdd: ['sensor'], entry: { ...lightTile.entry, id: 'future-template', name: 'Future Template' } };
    const entry = catalogEntry(template);
    const made = entry.make({ document: empty(), entityId: 'sensor.demo', name: 'Sensor' });
    expect(made.node).toMatchObject({ type: 'component-ref', componentId: template.id, args: { entity: 'sensor.demo', title: 'Sensor' } });
    const result = withTemplates(empty(), [{ template, entityId: 'sensor.demo' }]);
    expect(result.installed.get(template.id)?.entry.id).toBe(template.id);
    expect(insertMade(empty(), endOf(empty(), 'page:page-home')!, made).document.componentLibrary?.[0].id).toBe(template.id);
  });
});
