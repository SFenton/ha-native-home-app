import { Plus } from 'lucide-react';
import { Menu } from '@base-ui/react/menu';
import { replaceAt, type EditorPath } from '../../composition-editor';
import type { FormFlowAction } from '../../shared/composition/form-flow';
import type { Draft } from '../editors/draft';
import { MoreMenu } from '../expr/ui';
import { SelectMenu } from '../SelectMenu';
import ValueField from '../expr/ValueField';

const terminal = new Set<FormFlowAction['type']>(['next', 'goto', 'submit']);
const words: Record<FormFlowAction['type'], string> = {
  set: 'Set a Draft Value', run: 'Run an Operation', cancel: 'Cancel an Operation',
  next: 'Go to Next Step', goto: 'Go to Step', back: 'Go Back', submit: 'Submit the Flow',
};
const summary = (action: FormFlowAction) => action.type === 'set' ? `Set ${action.key}`
  : action.type === 'run' || action.type === 'cancel' ? `${action.type === 'run' ? 'Run' : 'Cancel'} ${action.operation}`
    : action.type === 'goto' ? `Go to ${action.step}` : words[action.type];

/** Closed flow-action editor. Exactly one terminal remains last whenever a step action is offered. */
export default function ActionList({ draft, path, actions, stepAction = false, operations = [], steps = [], draftKeys = [] }: {
  draft: Draft; path: EditorPath; actions: readonly FormFlowAction[]; stepAction?: boolean;
  operations?: readonly string[]; steps?: readonly string[]; draftKeys?: readonly string[];
}) {
  const update = (next: FormFlowAction[]) => draft.set(replaceAt(draft.get(), path, next));
  const terminalAt = actions.findIndex(action => terminal.has(action.type));
  const add = (type: FormFlowAction['type']) => {
    let action: FormFlowAction;
    if (type === 'run' || type === 'cancel') action = { type, operation: operations[0] ?? 'operation' };
    else if (type === 'goto') action = { type, step: steps[0] ?? 'step' };
    else if (type === 'set') action = { type, key: draftKeys[0] ?? 'value', value: { type: 'clear' } };
    else action = { type } as FormFlowAction;
    const withoutOldTerminal = stepAction && terminal.has(type) && terminalAt >= 0
      ? actions.filter((_entry, index) => index !== terminalAt) : [...actions];
    update(stepAction && terminal.has(type) ? [...withoutOldTerminal, action] : [...withoutOldTerminal, action]);
  };
  return <section className="w2-data-section" aria-label="Actions">
    <ol className="w2-data-steps">{actions.map((action, index) => <li key={`${action.type}-${index}`} className="w2-data-step-row">
      <span className="w2-data-step-button"><span className="w2-data-num" aria-hidden>{index + 1}</span>
        <span className="w2-data-step-text"><span className="w2-data-step-name">{words[action.type]}</span>
          <span className="w2-data-step-sum">{summary(action)}</span></span></span>
      <MoreMenu label={`More for ${summary(action)}`} commands={[
        { label: 'Move Up', disabled: index === 0 || stepAction && terminal.has(action.type), run: () => {
          const next = [...actions]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; update(next);
        } },
        { label: 'Move Down', disabled: index >= actions.length - 1 || stepAction && terminal.has(action.type), run: () => {
          const next = [...actions]; [next[index + 1], next[index]] = [next[index], next[index + 1]]; update(next);
        } },
        { label: 'Remove Action', danger: true, separatorBefore: true, disabled: stepAction && terminal.has(action.type) && actions.length === 1,
          run: () => update(actions.filter((_entry, at) => at !== index)) },
      ]}/>
      {(action.type === 'run' || action.type === 'cancel') && <SelectMenu label={`Operation ${index + 1}`} value={action.operation} options={operations.map(value => ({ value, label: value }))} onChange={operation => update(actions.map((item, at) => at === index ? { ...action, operation } : item))}/>}
      {action.type === 'goto' && <SelectMenu label={`Step ${index + 1}`} value={action.step} options={steps.map(value => ({ value, label: value }))} onChange={step => update(actions.map((item, at) => at === index ? { ...action, step } : item))}/>}
      {action.type === 'set' && <><SelectMenu label={`Draft ${index + 1}`} value={action.key} options={draftKeys.map(value => ({ value, label: value }))} onChange={key => update(actions.map((item, at) => at === index ? { ...action, key } : item))}/><ValueField label={`Set value ${index + 1}`} path={[...path, index, 'value', 'value']} kind="text" itemName={action.key}/></>}
    </li>)}</ol>
    <Menu.Root>
      <Menu.Trigger className="w2-expr-add"><Plus size={14} aria-hidden/>Add Action</Menu.Trigger>
      <Menu.Portal><Menu.Positioner sideOffset={4} align="start" className="w2-positioner"><Menu.Popup className="w2-scope w2-menu" aria-label="Add action">
        {(Object.keys(words) as FormFlowAction['type'][]).filter(type => !stepAction || actions.length < 6)
          .filter(type => type !== 'back' || !stepAction).map(type =>
            <Menu.Item key={type} className="w2-menu-item" onClick={() => add(type)}>{words[type]}</Menu.Item>)}
      </Menu.Popup></Menu.Positioner></Menu.Portal>
    </Menu.Root>
  </section>;
}
