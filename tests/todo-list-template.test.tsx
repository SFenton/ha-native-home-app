import { describe, expect, it } from 'vitest';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import { installTemplate, templateRef, todoList } from '../src/shared/composition/templates';
import { expandDocument } from '../src/shared/composition/components';
import { templatePreview } from '../src/shared/composition/templates/preview';
import { heldResponse } from '../src/shared/composition/pipeline/sources';
import { heldEntity } from '../src/shared/native-state';
import { evaluateOperand } from '../src/shared/composition/evaluator';

describe('To-Do / Checklist template', () => {
  it('installs twice and binds every service target to the chosen list', () => {
    const first = installTemplate(createCompositionDocument('todo'), todoList);
    const second = installTemplate(first.document, todoList);
    expect(second.installed.entry.id).toBe(first.installed.entry.id);
    const ref = templateRef(todoList, 'list', second.installed, { entityId: 'todo.demo_list', title: 'My list' });
    const document = { ...second.document, pages: [{ ...second.document.pages[0], components: [ref] }] };
    expect(compileCompositionDocument(document).capabilities).toEqual(expect.arrayContaining(['sh.repeat-collection@1', 'sh.action-undo@1', 'sh.optimistic-targets@1']));
    const section = expandDocument(document).pages[0].components[0];
    expect(section.type).toBe('section');
    if (section.type !== 'section') throw new Error('expected section');
    expect(section.props.header).toBe('My list');
    const repeat = section.children[1];
    if (repeat.type !== 'repeat') throw new Error('expected repeat');
    expect(repeat.props.checkable?.action).toMatchObject({ undo: { durationMs: 5000 } });
    expect(repeat.props.swipeActions?.trailing?.actions[0].action).toMatchObject({ confirmation: { destructive: true } });
    const targets: string[] = [];
    const visit = (value: unknown) => {
      if (!value || typeof value !== 'object') return;
      if ('entity_id' in value && value.entity_id && typeof value.entity_id === 'object' && 'value' in value.entity_id) targets.push(String(value.entity_id.value));
      Object.values(value).forEach(visit);
    };
    visit(section);
    expect(targets).toHaveLength(6);
    expect(new Set(targets)).toEqual(new Set(['todo.demo_list']));
  });
  it('renders synthetic open, overdue, upcoming and completed records through the subscription', () => {
    const preview = templatePreview(todoList);
    const source = preview.document.componentLibrary?.[0].flows?.[0];
    if (!source || source.model !== 'pipeline@1') throw new Error('expected pipeline');
    expect(heldResponse(source.inputs.request, id => heldEntity(preview.states.find(state => state.entityId === id)))).toEqual({ items: todoList.sample.responses?.items });
    const section = todoList.entry.node;
    if (section.type !== 'section' || section.children[1].type !== 'repeat' || section.children[1].children[0].type !== 'row') throw new Error('expected row');
    const due = section.children[1].children[0].props.secondary;
    if (due.type !== 'expr') throw new Error('expected due expression');
    expect(evaluateOperand(due.value, { read: () => ({ status: 'unavailable' }), item: { summary: 'No date' } })).toEqual({ status: 'value', value: '' });
  });
});
