import { replaceAt, valueAt, type EditorPath } from '../../composition-editor';
import type { FormFlow, FormFlowDraftKey, FormFlowField, FormFlowOperation, FormFlowStep } from '../../shared/composition/form-flow';
import { formFlowDraftKeySchema } from '../../shared/composition/expression';
import { isFlowFormProps, type CompositionDocument, type CompositionNode, type FormProps, type ProviderFormProps } from '../../shared/composition/schema';
import type { Json } from '../../shared/types';

const literal = (value: Json) => ({ type: 'literal' as const, value });
const draftRead = (key: string, as: 'string' | 'number' | 'boolean') =>
  ({ type: 'read' as const, from: { type: 'draft' as const, key }, as, missing: 'unavailable' as const });

const kindFor = (control: ProviderFormProps['fields'][number]['control']): FormFlowDraftKey['kind'] =>
  control === 'toggle' ? 'boolean' : ['number', 'percent'].includes(control) ? 'number'
    : control === 'time' ? 'time' : control === 'weekdays' ? 'weekdays' : control === 'options' ? 'choice' : ['date', 'schedule-date-time'].includes(control) ? 'date' : 'text';
const controlFor = (control: ProviderFormProps['fields'][number]['control']): FormFlowField['control'] =>
  control === 'toggle' ? 'toggle' : control === 'number' || control === 'percent' ? control
    : control === 'multiline' ? 'multiline' : control === 'date' ? 'date' : control === 'time' ? 'time' : control === 'weekdays' ? 'weekday-select' : control === 'options' ? 'choice' : 'text';

/** A provider-backed form as a valid one-step flow. The old provider stays as the fallback until the maker replaces the placeholder service. */
export function providerFlow(props: ProviderFormProps): FormProps {
  const draft = props.fields.map(field => ({ key: field.key, kind: kindFor(field.control), ...(field.control === 'options' ? { options: [] } : {}) }));
  const fields = props.fields.map(field => ({
    key: field.key, label: field.label, control: controlFor(field.control),
  })) as FormFlowField[];
  const submit: FormFlowOperation = {
    id: 'submit', kind: 'fire', service: 'studio.form_submit', data: draft.map(item => ({
      key: item.key, value: draftRead(item.key, item.kind === 'number' ? 'number' : item.kind === 'boolean' ? 'boolean' : 'string'),
    })), timeoutSeconds: 20, mode: 'blocking', failureText: literal("Couldn't save the form. Try again."),
  };
  return {
    flow: {
      draft, steps: [{
        id: 'details', groups: [{ id: 'main', fields }],
        primary: { label: literal(props.saveLabel), do: [{ type: 'submit' }] },
      }],
      operations: [submit],
      submit: { operation: 'submit', done: { mode: 'dismiss', title: literal('Saved') } },
    },
    fallback: structuredClone(props),
  };
}

/** Converts a provider form in one document edit, so the normal Studio undo stack can reverse it. */
export function convertProviderForm(document: CompositionDocument, path: EditorPath): CompositionDocument {
  const node = valueAt(document, path) as Extract<CompositionNode, { type: 'form' }> | undefined;
  if (!node || node.type !== 'form' || isFlowFormProps(node.props)) return document;
  return replaceAt(document, [...path, 'props'], providerFlow(node.props) as unknown as Json);
}

export function addDraftKey(flow: FormFlow, kind: FormFlowDraftKey['kind'] = 'text'): FormFlow {
  const taken = new Set(flow.draft.map(item => item.key));
  let index = flow.draft.length + 1;
  let key = `key${index}`;
  while (taken.has(key)) key = `key${++index}`;
  return { ...flow, draft: [...flow.draft, { key, kind }] };
}

const directReference = (value: unknown, key: string, path: string): { path: string; label: string }[] => {
  if (value === null || typeof value !== 'object') return [];
  if (Array.isArray(value)) return value.flatMap((item, index) => directReference(item, key, `${path}/${index}`));
  const item = value as Record<string, unknown>;
  const uses: { path: string; label: string }[] = [];
  if (item.type === 'read' && typeof item.from === 'object' && item.from !== null) {
    const from = item.from as Record<string, unknown>;
    if (from.type === 'draft' && from.key === key) uses.push({ path: `${path}/from/key`, label: 'Reads this key' });
  }
  if ((item.type === 'touched' || item.type === 'set' || 'policy' in item)
    && item.key === key) uses.push({ path: `${path}/key`, label: item.type === 'touched' ? 'Touched check' : 'Writes this key' });
  if (typeof item.control === 'string' && item.key === key) uses.push({ path: `${path}/key`, label: 'Field binding' });
  for (const [name, child] of Object.entries(item))
    if (!['from'].includes(name) || !(item.type === 'read')) uses.push(...directReference(child, key, `${path}/${name}`));
  return uses.filter((entry, at, all) => all.findIndex(other => other.path === entry.path) === at);
};

/** Every structural or expression use that keeps a key from being deleted. */
export const draftKeyUses = (flow: FormFlow, key: string) => directReference(flow, key, '/flow');

export function renameDraftKey(flow: FormFlow, previous: string, next: string): FormFlow {
  if (!formFlowDraftKeySchema.safeParse(next).success)
    throw new Error('Keys start with a letter and use only letters, numbers and underscores.');
  if (flow.draft.some(item => item.key === next && item.key !== previous)) throw new Error(`A draft key named ${next} already exists.`);
  const rewritten = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(rewritten);
    if (value === null || typeof value !== 'object') return value;
    const item = value as Record<string, unknown>;
    const copy = Object.fromEntries(Object.entries(item).map(([name, child]) => [name, rewritten(child)]));
    if (item.type === 'read' && typeof copy.from === 'object' && copy.from !== null) {
      const from = copy.from as Record<string, unknown>;
      if (from.type === 'draft' && from.key === previous) copy.from = { ...from, key: next };
    }
    if ((item.type === 'touched' || item.type === 'set' || 'policy' in item || typeof item.control === 'string' || typeof item.kind === 'string')
      && item.key === previous) copy.key = next;
    return copy;
  };
  return rewritten(flow) as FormFlow;
}

export function deleteDraftKey(flow: FormFlow, key: string): { flow: FormFlow; uses: ReturnType<typeof draftKeyUses> } {
  const uses = draftKeyUses(flow, key);
  return { flow: uses.length ? flow : { ...flow, draft: flow.draft.filter(item => item.key !== key) }, uses };
}

export const newStep = (flow: FormFlow): FormFlowStep => {
  const ids = new Set(flow.steps.map(step => step.id));
  let number = flow.steps.length + 1, id = `step${number}`;
  while (ids.has(id)) id = `step${++number}`;
  return {
    id, groups: [{ id: 'main', fields: [{ key: flow.draft[0].key, label: flow.draft[0].key, control: 'text' }] }],
    primary: { label: literal('Continue'), do: [{ type: 'submit' }] },
  };
};
export const addStep = (flow: FormFlow) => {
  const previous = flow.steps.at(-1)!;
  const terminal = new Set(['next', 'goto', 'submit']);
  const updated = {
    ...previous,
    primary: { ...previous.primary, label: literal('Next'), do: [
      ...previous.primary.do.filter(action => !terminal.has(action.type)), { type: 'next' as const },
    ] },
  };
  return { ...flow, steps: [...flow.steps.slice(0, -1), updated, newStep(flow)] };
};
export const moveItem = <T,>(items: readonly T[], index: number, direction: -1 | 1): T[] => {
  const to = index + direction;
  if (to < 0 || to >= items.length) return [...items];
  const next = [...items];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
};
export const moveFormStep = (flow: FormFlow, index: number, direction: -1 | 1) =>
  ({ ...flow, steps: moveItem(flow.steps, index, direction) });
