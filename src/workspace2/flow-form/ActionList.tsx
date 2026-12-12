import { Plus } from 'lucide-react';
import { Menu } from '@base-ui/react/menu';
import { replaceAt, type EditorPath } from '../../composition-editor';
import type { FormFlowAction, FormFlowDraftKey } from '../../shared/composition/form-flow';
import type { FormFlowOperand } from '../../shared/composition/expression';
import type { Draft } from '../editors/draft';
import { TextInput } from '../editors/controls';
import { SelectMenu } from '../SelectMenu';
import { MoreMenu } from '../expr/ui';

type SetAction = Extract<FormFlowAction, { type: 'set' }>;

const terminal = new Set<FormFlowAction['type']>(['next', 'goto', 'submit']);
const words: Record<FormFlowAction['type'], string> = {
  set: 'Set a Draft Value', run: 'Run an Operation', cancel: 'Cancel an Operation',
  next: 'Go to Next Step', goto: 'Go to Step', back: 'Go Back', submit: 'Submit the Flow',
};
const summary = (action: FormFlowAction) => action.type === 'set' ? `Set ${action.key}`
  : action.type === 'run' || action.type === 'cancel' ? `${action.type === 'run' ? 'Run' : 'Cancel'} ${action.operation}`
    : action.type === 'goto' ? `Go to ${action.step}` : words[action.type];

const literalValue = (definition: FormFlowDraftKey | undefined, previous?: FormFlowOperand): FormFlowOperand => {
  if (previous?.type === 'literal') {
    const kind = definition?.kind;
    if (!kind) return previous;
    const compatible = kind === 'text' || kind === 'date' || kind === 'choice'
      ? typeof previous.value === 'string'
      : kind === 'number' ? typeof previous.value === 'number' : typeof previous.value === 'boolean';
    if (compatible) return previous;
  }
  const value = definition?.kind === 'number' ? definition.bounds?.min ?? 0
    : definition?.kind === 'boolean' ? false
      : definition?.kind === 'choice' ? definition.options?.[0]?.value ?? ''
        : '';
  return { type: 'literal', value };
};

const todayOffset = (value: Extract<SetAction['value'], { type: 'today' }>) =>
  value.add && 'days' in value.add ? 'days' : value.add && 'months' in value.add ? 'months' : 'none';

const operandSummary = (operand: FormFlowOperand) => {
  if (operand.type === 'read') {
    if (operand.from.type === 'draft') return `Draft ${operand.from.key}`;
    if (operand.from.type === 'result') return `Result from ${operand.from.operation}`;
    if (operand.from.type === 'source') return `Source ${operand.from.sourceId}`;
    return 'Input';
  }
  if (operand.type === 'clock') return operand.part === 'today' ? 'Today' : 'Current time';
  if (operand.type === 'format') return operand.pattern || 'Formatted text';
  if (operand.type === 'step') return `Step ${operand.part}`;
  return `${operand.type} expression`;
};

function SetValueEditor({ action, onChange, draftDefs }: {
  action: SetAction; onChange: (next: SetAction) => void; draftDefs?: readonly FormFlowDraftKey[];
}) {
  const definition = draftDefs?.find(item => item.key === action.key);
  const setValue = (value: SetAction['value']) => onChange({ ...action, value });
  const operand = action.value.type === 'operand' ? action.value.value : undefined;
  const literal = action.value.type === 'operand' ? literalValue(definition, operand) : undefined;
  const literalIsEditable = operand?.type === 'literal' && literal === operand;
  const valueRow = literalIsEditable && literal?.type === 'literal' ? (() => {
    const kind = definition?.kind ?? (typeof literal.value === 'number' ? 'number'
      : typeof literal.value === 'boolean' ? 'boolean' : 'text');
    if (kind === 'boolean') return <div className="w2-picker-row"><span className="w2-row-label">Value</span>
      <SelectMenu label="Value" value={String(literal.value === true)}
        options={[{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]}
        onChange={value => setValue({ type: 'operand', value: { type: 'literal', value: value === 'true' } })}/></div>;
    if (kind === 'choice') {
      const choices = definition?.options?.map(option => ({ value: option.value, label: option.label })) ?? [];
      const current = String(literal.value ?? '');
      if (current && !choices.some(option => option.value === current))
        choices.push({ value: current, label: `${current} (current)` });
      return <div className="w2-picker-row"><span className="w2-row-label">Value</span>
        <SelectMenu label="Value" value={current} options={choices}
          onChange={value => setValue({ type: 'operand', value: { type: 'literal', value } })}/></div>;
    }
    if (kind === 'number') return <div className="w2-picker-row"><span className="w2-row-label">Value</span>
      <TextInput label="Value" number value={String(typeof literal.value === 'number' ? literal.value : 0)}
        onCommit={raw => {
          const next = Number(raw);
          if (Number.isFinite(next)) setValue({ type: 'operand', value: { type: 'literal', value: next } });
        }}/></div>;
    if (kind === 'date') return <div className="w2-picker-row"><span className="w2-row-label">Value</span>
      <input type="date" aria-label="Value" value={typeof literal.value === 'string' ? literal.value : ''}
        onChange={event => setValue({ type: 'operand', value: { type: 'literal', value: event.target.value } })}/></div>;
    return <div className="w2-picker-row"><span className="w2-row-label">Value</span>
      <TextInput label="Value" value={typeof literal.value === 'string' ? literal.value : ''} maxLength={definition?.maxLength}
        onCommit={value => setValue({ type: 'operand', value: { type: 'literal', value } })}/></div>;
  })() : operand ? <div className="w2-picker-row"><span className="w2-row-label">Value</span>
    <span className="w2-summary" aria-label="Value (read-only)">Custom value: {operandSummary(operand)}</span></div> : undefined;
  return <>
    <div className="w2-picker-row"><span className="w2-row-label">Value Mode</span>
      <SelectMenu label="Value Mode" value={action.value.type}
        options={[{ value: 'clear', label: 'Clear' }, { value: 'operand', label: 'Fixed Value' }, { value: 'today', label: 'Today' }]}
        onChange={mode => {
          if (mode === 'clear') setValue({ type: 'clear' });
          else if (mode === 'today') setValue({ type: 'today' });
          else setValue({ type: 'operand', value: literalValue(definition) });
        }}/></div>
    {valueRow}
    {action.value.type === 'today' && <div className="w2-picker-row"><span className="w2-row-label">Offset</span>
      <SelectMenu label="Offset" value={todayOffset(action.value)}
        options={[{ value: 'none', label: 'No Offset' }, { value: 'days', label: 'Days' }, { value: 'months', label: 'Months' }]}
        onChange={offset => {
          if (offset === 'none') setValue({ type: 'today' });
          else if (offset === 'days') setValue({ type: 'today', add: { days: 0 } });
          else setValue({ type: 'today', add: { months: 0 } });
        }}/></div>}
    {action.value.type === 'today' && action.value.add && <div className="w2-picker-row"><span className="w2-row-label">Offset Amount</span>
      <TextInput label="Offset Amount" number value={String('days' in action.value.add ? action.value.add.days : action.value.add.months)}
        onCommit={raw => {
          const next = Math.trunc(Number(raw));
          if (!Number.isFinite(next) || action.value.type !== 'today' || !action.value.add) return;
          if ('days' in action.value.add) setValue({ type: 'today', add: { days: Math.min(3650, Math.max(-3650, next)) } });
          else setValue({ type: 'today', add: { months: Math.min(120, Math.max(-120, next)) } });
        }}/></div>}
  </>;
}

function ActionDetails({ action, onChange, operations, steps, draftKeys, draftDefs }: {
  action: FormFlowAction; onChange: (next: FormFlowAction) => void;
  operations: readonly string[]; steps: readonly string[]; draftKeys: readonly string[]; draftDefs?: readonly FormFlowDraftKey[];
}) {
  if (action.type === 'run' || action.type === 'cancel') return <div className="w2-picker-row">
    <span className="w2-row-label">Operation</span><SelectMenu label="Operation" value={action.operation}
      options={operations.map(value => ({ value, label: value }))} onChange={operation => onChange({ ...action, operation })}/></div>;
  if (action.type === 'goto') return <div className="w2-picker-row">
    <span className="w2-row-label">Step</span><SelectMenu label="Step" value={action.step}
      options={steps.map(value => ({ value, label: value }))} onChange={step => onChange({ ...action, step })}/></div>;
  if (action.type === 'set') return <>
    <div className="w2-picker-row"><span className="w2-row-label">Draft Key</span>
      <SelectMenu label="Draft Key" value={action.key} options={draftKeys.map(key => ({ value: key, label: key }))}
        onChange={key => {
          const definition = draftDefs?.find(item => item.key === key);
          const value = action.value.type === 'operand' && action.value.value.type === 'literal'
            ? { type: 'operand' as const, value: literalValue(definition, action.value.value) }
            : action.value;
          onChange({ ...action, key, value });
        }}/></div>
    <SetValueEditor action={action} draftDefs={draftDefs} onChange={next => onChange(next)}/>
  </>;
  return null;
}

/** Closed flow-action editor. Exactly one terminal remains last whenever a step action is offered. */
export default function ActionList({ draft, path, actions, stepAction = false, operations = [], steps = [], draftKeys = [], draftDefs, allowBack = false }: {
  draft: Draft; path: EditorPath; actions: readonly FormFlowAction[]; stepAction?: boolean;
  operations?: readonly string[]; steps?: readonly string[]; draftKeys?: readonly string[]; draftDefs?: readonly FormFlowDraftKey[];
  allowBack?: boolean;
}) {
  const update = (next: FormFlowAction[]) => draft.set(replaceAt(draft.get(), path, next));
  const replace = (index: number, next: FormFlowAction) => update(actions.map((action, at) => at === index ? next : action));
  const keys = draftDefs?.map(item => item.key) ?? draftKeys;
  const terminalAt = actions.findIndex(action => terminal.has(action.type));
  const add = (type: FormFlowAction['type']) => {
    let action: FormFlowAction;
    if (type === 'run' || type === 'cancel') action = { type, operation: operations[0] ?? 'operation' };
    else if (type === 'goto') action = { type, step: steps[0] ?? 'step' };
    else if (type === 'set') action = { type, key: keys[0] ?? 'value', value: { type: 'clear' } };
    else action = { type } as FormFlowAction;
    const withoutOldTerminal = stepAction && terminal.has(type) && terminalAt >= 0
      ? actions.filter((_entry, index) => index !== terminalAt) : [...actions];
    const next = stepAction && !terminal.has(type) && terminalAt >= 0
      ? [...withoutOldTerminal.slice(0, terminalAt), action, ...withoutOldTerminal.slice(terminalAt)]
      : [...withoutOldTerminal, action];
    update(next);
  };
  return <section className="w2-data-section" aria-label="Actions">
    <ol className="w2-data-steps">{actions.map((action, index) => <li key={`${action.type}-${index}`} className="w2-flow">
      <div className="w2-data-step-row">
        <span className="w2-data-step-button"><span className="w2-data-num" aria-hidden>{index + 1}</span>
          <span className="w2-data-step-text"><span className="w2-data-step-name">{words[action.type]}</span>
            <span className="w2-data-step-sum">{summary(action)}</span></span></span>
        <MoreMenu label={`More for ${summary(action)}`} commands={[
          { label: 'Move Up', disabled: index === 0 || stepAction && terminal.has(action.type), run: () => {
            const next = [...actions]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; update(next);
          } },
          { label: 'Move Down', disabled: index >= actions.length - 1 || stepAction && (terminal.has(action.type) || terminal.has(actions[index + 1].type)), run: () => {
            const next = [...actions]; [next[index + 1], next[index]] = [next[index + 1], next[index]]; update(next);
          } },
          { label: 'Remove Action', danger: true, separatorBefore: true, disabled: stepAction && terminal.has(action.type),
            run: () => update(actions.filter((_entry, at) => at !== index)) },
        ]}/>
      </div>
      <ActionDetails action={action} operations={operations} steps={steps} draftKeys={keys} draftDefs={draftDefs}
        onChange={next => replace(index, next)}/>
    </li>)}</ol>
    <Menu.Root>
      <Menu.Trigger className="w2-expr-add" disabled={actions.length >= 6}><Plus size={14} aria-hidden/>Add Action</Menu.Trigger>
      <Menu.Portal><Menu.Positioner sideOffset={4} align="start" className="w2-positioner"><Menu.Popup className="w2-scope w2-menu" aria-label="Add action">
        {(Object.keys(words) as FormFlowAction['type'][]).filter(type => type !== 'back' || allowBack).map(type =>
            <Menu.Item key={type} className="w2-menu-item" onClick={() => add(type)}>{words[type]}</Menu.Item>)}
      </Menu.Popup></Menu.Positioner></Menu.Portal>
    </Menu.Root>
  </section>;
}
