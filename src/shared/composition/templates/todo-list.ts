import type { SequenceAction } from '../action-schema';
import type { CallService, Operand, Predicate } from '../expression';
import type { CompositionNode } from '../schema';
import { arrayOf, objectOf, STRING, orNull } from '../pipeline/shape';
import { defineTemplate, literal, symbol, token } from './parts';

const entity = 'todo.example_list', layout = { span: 1 };
const item = (key: string): Operand => ({ type: 'item', path: [key] });
const data = (fields: Record<string, Operand>): Extract<Operand, { type: 'object' }> => ({ type: 'object', fields });
const call = (service: string, fields: Record<string, Operand>): CallService & { target: { entity_id: Operand }; data: Extract<Operand, { type: 'object' }> } => ({ type: 'call-service', domain: 'todo', service, target: { entity_id: literal(entity) }, data: data(fields) });
const update = (status: string): CallService & { target: { entity_id: Operand }; data: Extract<Operand, { type: 'object' }> } => call('update_item', { uid: item('uid'), status: literal(status) });
const checked: Predicate = { type: 'compare', op: 'eq', left: item('status'), right: literal('completed') };
const complete: SequenceAction = { type: 'sequence', steps: [{ ...update('completed'), optimistic: [{ target: { type: 'pipeline-item', sourceId: 'todo-items', key: { field: 'uid', value: item('uid') } }, op: 'remove', revertMs: 15_000 }] }], undo: { message: literal('Item completed'), label: 'Undo', durationMs: 5_000, action: { steps: [update('needs_action')] } } };
const root: CompositionNode = { id: 'todo-list', title: 'To-Do / Checklist', type: 'section', layout, props: { header: 'To-Do / Checklist', footer: '', style: 'plain', density: 'thin', hasGlyphs: true, spacing: token('m') }, children: [
  { id: 'todo-add', title: 'Add item', type: 'bound-control', layout, icon: symbol('plus'), props: { kind: 'text-submit', unavailableText: 'Unavailable', input: { placeholder: 'Add an item', submitLabel: 'Add', maxLength: 200, trim: true, clearOnSubmit: true } }, action: call('add_item', { item: { type: 'control' } }) },
  { id: 'todo-repeat', title: 'Items', type: 'repeat', layout,
    props: { providerId: 'todo-items', axis: 'vertical', layout: 'list', key: ['uid'], limit: 100, spacing: { type: 'points', value: 0 }, loadingText: 'Loading items', emptyText: 'No open items', unavailableText: 'Items unavailable', errorText: 'Could not load items', staleText: 'Items out of date',
      checkable: { checked, label: literal('Complete'), action: complete },
      swipeActions: {
        leading: { fullSwipe: true, actions: [{ id: 'complete', label: 'Complete', symbol: symbol('checkmark'), tone: 'positive', action: complete }] },
        trailing: { actions: [{ id: 'delete', label: 'Delete', symbol: symbol('trash'), tone: 'destructive', action: { ...call('remove_item', { uid: item('uid') }), confirmation: { type: 'additional', style: 'alert', title: 'Delete item?', confirmLabel: 'Delete', cancelLabel: 'Cancel', destructive: true } } }] },
      },
    }, children: [
    { id: 'todo-row', title: 'Item', type: 'row', layout, props: { primary: { type: 'expr', value: item('summary') }, secondary: { type: 'expr', value: { type: 'choose', cases: [{ when: { type: 'exists', value: item('due') }, then: item('due') }], otherwise: literal('') } }, value: literal(''), accessory: 'none', loadingText: 'Loading', unavailableText: 'Unavailable' } },
  ] },
] };
const questions = [
  { param: 'list', kind: 'entity-id', label: 'List', role: 'entity', fields: [
    { source: 'todo-items', field: 'inputs/request/entityId/value' },
    { node: 'todo-add', field: 'action/target/entity_id/value' },
    { node: 'todo-repeat', field: 'props/checkable/action/steps/0/target/entity_id/value' },
    { node: 'todo-repeat', field: 'props/checkable/action/undo/action/steps/0/target/entity_id/value' },
    { node: 'todo-repeat', field: 'props/swipeActions/leading/actions/0/action/steps/0/target/entity_id/value' },
    { node: 'todo-repeat', field: 'props/swipeActions/leading/actions/0/action/undo/action/steps/0/target/entity_id/value' },
    { node: 'todo-repeat', field: 'props/swipeActions/trailing/actions/0/action/target/entity_id/value' },
  ] },
  { param: 'title', kind: 'text', label: 'Title', role: 'title', fields: [{ node: 'todo-list', field: 'title' }, { node: 'todo-list', field: 'props/header' }] },
] as const;
export const todoList = defineTemplate({
  id: 'tpl-todo-list', category: 'lists', name: 'To-Do / Checklist', description: 'A checklist with quick add, completion and undo.', glyph: 'checklist', accepts: ['todo'], quickAdd: ['todo'], styles: [], questions,
  sample: { entityId: entity, name: 'Checklist', states: ['3'], responses: { items: [
    { uid: 'overdue', summary: 'Water plants', status: 'needs_action', due: '2026-01-01' },
    { uid: 'upcoming', summary: 'Book dentist', status: 'needs_action', due: '2027-02-01' },
    { uid: 'undated', summary: 'Read a chapter', status: 'needs_action' },
    { uid: 'completed', summary: 'Buy groceries', status: 'completed' },
  ] } },
  entry: { id: 'tpl-todo-list', name: 'To-Do / Checklist', flows: [{ id: 'todo-items', kind: 'model', model: 'pipeline@1', inputs: {
    title: 'Open items', parameters: [], request: { type: 'ha-subscription', kind: 'todo-items', entityId: literal(entity) },
    steps: [{ id: 'items', op: 'get', path: ['items'] }, { id: 'open', op: 'filter', where: { type: 'not', of: checked } }, { id: 'due', op: 'sort', by: [{ value: item('due'), kind: 'date', direction: 'ascending' }] }],
    output: { kind: 'records', max: 100 }, schema: arrayOf(objectOf({ uid: STRING, summary: STRING, status: STRING, due: orNull(STRING), description: orNull(STRING) }, ['due', 'description'])),
  } }], node: root },
});
