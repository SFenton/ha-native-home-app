import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ComponentEntry, CompositionDocument } from '../src/shared/composition/schema';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import { assertGenericTemplateEntry, defaultArgs } from '../src/shared/composition/templates/parts';
import { booleanPower, installTemplate, isRegisteredEntityTemplate, lightPower, lightTile, powerTile, quickAddTemplate, securitySystem, switchPower, templateById, templatePreview, templateRef, templates, withTemplates } from '../src/shared/composition/templates';
import { catalogEntry, typeForEntity } from '../src/workspace2/add/catalog';
import { canHold, endOf, insertEntity, insertMade, insertType } from '../src/workspace2/add/insert';
import { documentEdit } from '../src/workspace2/editors/documentEdit';
import { buildDocumentIndex } from '../src/preview2/model';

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

describe('the unified template registry', () => {
  it('owns generic entries, domains and unique Quick-Add routes', () => {
    const domains = templates.flatMap(template => template.quickAdd);
    expect(new Set(domains).size).toBe(domains.length);
    for (const template of templates) {
      expect(templateById(template.id)).toBe(template);
      expect(() => assertGenericTemplateEntry(template.entry)).not.toThrow();
      expect(template.quickAdd.every(domain => template.accepts.includes(domain))).toBe(true);
    }
    expect(quickAddTemplate('light')).toBe(lightTile);
    expect(quickAddTemplate('switch')).toBe(powerTile);
    expect(quickAddTemplate('input_boolean')).toBe(powerTile);
    expect(quickAddTemplate('alarm_control_panel')).toBe(securitySystem);
  });

  it('keeps Security entry and reference byte-identical', () => {
    const before = process.env.TANDEM_EVIDENCE_DIR ? readFileSync(`${process.env.TANDEM_EVIDENCE_DIR}/security-system-before.json`, 'utf8') : JSON.stringify(JSON.parse(readFileSync(new URL('../contract/corpus/accept/ink-rules-template-card.json', import.meta.url), 'utf8')).document.componentLibrary[0]);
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
      expect(ref.args?.entity).toBe(entityId);
      if (template !== securitySystem) expect(ref.args).toMatchObject({ title: template === lightTile ? 'Light' : 'Power', icon: domain === 'light' ? 'lightbulb' : 'power' });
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
