import { Plus } from 'lucide-react';
import { replaceAt, valueAt, type EditorPath } from '../../composition-editor';
import type { FormFlow, FormFlowOperation } from '../../shared/composition/form-flow';
import { isFlowFormProps, type CompositionNode } from '../../shared/composition/schema';
import { StepListFace } from '../data/StepList';
import { MoreMenu } from '../expr/ui';
import type { Draft } from '../editors/draft';
import { useDraftDocument } from '../editors/draft';
import { TextInput } from '../editors/controls';
import ConditionField from '../expr/ConditionField';
import ValueField from '../expr/ValueField';
import { SelectMenu } from '../SelectMenu';
import { usePush } from '../kit';
import { RowsProvider, useRows } from '../rowsContext';
import { addStep, moveFormStep } from './flowModel';
import DraftList from './DraftList';
import StepPage from './StepPage';
import OperationPage from './OperationPage';
import { FormFlowScopeProvider } from './scope';

const newOperation = (flow: FormFlow): FormFlowOperation => {
  let number = (flow.operations?.length ?? 0) + 1, id = `operation${number}`;
  while (flow.operations?.some(item => item.id === id)) id = `operation${++number}`;
  return {
    id, kind: 'response', service: 'studio.preview_operation', data: [], timeoutSeconds: 15,
    mode: 'background', failureText: { type: 'literal', value: 'The operation failed.' },
  };
};

export default function FlowPages({ draft, nodePath }: { draft: Draft; nodePath: EditorPath }) {
  const document = useDraftDocument(draft), rows = useRows(), push = usePush();
  const node = valueAt(document, nodePath) as Extract<CompositionNode, { type: 'form' }> | undefined;
  if (!node || !isFlowFormProps(node.props)) return <p className="w2-caption">This form is not a flow yet.</p>;
  const flow = node.props.flow;
  const flowPath = [...nodePath, 'props', 'flow'];
  const changeExit = (changes: Partial<NonNullable<FormFlow['exit']>>) => setFlow({
    ...flow, exit: { whileBusy: flow.exit?.whileBusy ?? 'cancel', ...flow.exit, ...changes },
  });
  const defaultConfirm = { title: 'Stop Waiting?', message: 'The operation may still finish.', confirmLabel: 'Stop' };
  const operations = flow.operations ?? [];
  const showConfirm = flow.exit?.whileBusy === 'confirm' || flow.exit?.confirm !== undefined
    || operations.some(operation => operation.mode === 'blocking' && operation.exitWhileBusy === 'confirm');
  const setConfirm = (changes: Partial<NonNullable<NonNullable<FormFlow['exit']>['confirm']>>) =>
    changeExit({ confirm: { ...defaultConfirm, ...flow.exit?.confirm, ...changes } });
  const setFlow = (next: FormFlow) => draft.set(replaceAt(draft.get(), flowPath, next));
  const provider: React.ComponentProps<typeof RowsProvider>['value'] = {
    ...rows, document, onChange: next => draft.set(next),
  };
  return <RowsProvider value={provider}>
    <FormFlowScopeProvider flow={flow} nodeId={node.id}>
      <div className="w2-editor-section" data-testid="form-flow-pages">
        <DraftList flow={flow} onChange={setFlow} onError={rows.onError}/>
        <section className="w2-group" aria-label="Steps">
          <h3 className="w2-group-title">Steps</h3>
          <ol className="w2-data-steps">{flow.steps.map((step, index) => <li key={step.id} className="w2-data-step-row">
            <StepListFace index={index} name={step.title || step.id}
              summary={`${step.groups.length} ${step.groups.length === 1 ? 'group' : 'groups'} · ${step.groups.reduce((count, group) => count + group.fields.length, 0)} fields`}
              onOpen={() => push?.push({ title: step.title || step.id, body: <StepPage draft={draft} flow={flow} nodeId={node.id} path={[...flowPath, 'steps', index]}/> })}/>
            <MoreMenu label={`More for step ${step.title || step.id}`} commands={[
              { label: 'Move Up', disabled: index === 0, run: () => setFlow(moveFormStep(flow, index, -1)) },
              { label: 'Move Down', disabled: index === flow.steps.length - 1, run: () => setFlow(moveFormStep(flow, index, 1)) },
              { label: 'Remove Step', danger: true, separatorBefore: true, disabled: flow.steps.length === 1,
                run: () => setFlow({ ...flow, steps: flow.steps.filter((_entry, at) => at !== index) }) },
            ]}/>
          </li>)}</ol>
          <button type="button" className="w2-expr-add" disabled={flow.steps.length >= 8} onClick={() => {
            const next = addStep(flow);
            setFlow(next);
            push?.push({ title: next.steps.at(-1)!.id, body: <StepPage draft={draft} flow={next} nodeId={node.id}
              path={[...flowPath, 'steps', next.steps.length - 1]}/> });
          }}><Plus size={14} aria-hidden/>Add Step</button>
        </section>
        <section className="w2-group" aria-label="Operations">
          <h3 className="w2-group-title">Operations</h3>
          <ol className="w2-data-steps">{operations.map((operation, index) => <li key={operation.id} className="w2-data-step-row">
            <button type="button" className="w2-data-step-button" onClick={() => push?.push({ title: operation.id,
              body: <OperationPage draft={draft} flow={flow} nodeId={node.id} path={[...flowPath, 'operations', index]}/> })}>
              <span className="w2-data-num">{index + 1}</span><span className="w2-data-step-text">
                <span className="w2-data-step-name">{operation.id}</span><span className="w2-data-step-sum">{operation.service} · {operation.mode}</span>
              </span>
            </button>
          </li>)}</ol>
          <button type="button" className="w2-expr-add" disabled={operations.length >= 16} onClick={() => {
            const operation = newOperation(flow);
            const next = { ...flow, operations: [...operations, operation] };
            setFlow(next);
            push?.push({ title: operation.id, body: <OperationPage draft={draft} flow={next} nodeId={node.id}
              path={[...flowPath, 'operations', operations.length]}/> });
          }}><Plus size={14} aria-hidden/>Add Operation</button>
        </section>
        <section className="w2-group" aria-label="Submit">
          <h3 className="w2-group-title">Submit</h3>
          <div className="w2-picker-row"><span className="w2-row-label">Operation</span>
            <SelectMenu label="Submit operation" value={flow.submit.operation}
              options={operations.map(item => ({ value: item.id, label: item.id }))}
              onChange={operation => setFlow({ ...flow, submit: { ...flow.submit, operation } })}/></div>
          <ConditionField label="Requires" path={[...flowPath, 'submit', 'requires']} place="show" itemName={node.title}/>
          <ValueField label="Required Message" path={[...flowPath, 'submit', 'requiresText']} kind="text" itemName={node.title}/>
          <ValueField label="Done Title" path={[...flowPath, 'submit', 'done', 'title']} kind="text" itemName={node.title}/>
          {flow.submit.done.message
            ? <ValueField label="Done Message" path={[...flowPath, 'submit', 'done', 'message']} kind="text" itemName={node.title}/>
            : <div className="w2-picker-row"><span className="w2-row-label">Done Message</span><button type="button" className="w2-expr-add"
                aria-label="Add Done Message" onClick={() => setFlow({ ...flow, submit: { ...flow.submit,
                  done: { ...flow.submit.done, message: { type: 'literal', value: '' } } } })}>Add Message</button></div>}
          <div className="w2-picker-row"><span className="w2-row-label">Completion</span>
            <SelectMenu label="Completion" value={flow.submit.done.mode}
              options={[{ value: 'confirm', label: 'Show Done' }, { value: 'dismiss', label: 'Dismiss' }]}
              onChange={mode => setFlow({ ...flow, submit: { ...flow.submit, done: { ...flow.submit.done, mode: mode as 'confirm' | 'dismiss' } } })}/></div>
        </section>
        <section className="w2-group" aria-label="Exit">
          <h3 className="w2-group-title">Exit</h3>
          <div className="w2-picker-row"><span className="w2-row-label">While Busy</span>
            <SelectMenu label="Exit while busy" value={flow.exit?.whileBusy ?? 'cancel'}
              options={[{ value: 'cancel', label: 'Cancel' }, { value: 'confirm', label: 'Confirm' }]}
              onChange={whileBusy => changeExit({ whileBusy: whileBusy as 'cancel' | 'confirm',
                ...(whileBusy === 'confirm' && !flow.exit?.confirm ? { confirm: defaultConfirm } : {}) })}/></div>
          <div className="w2-picker-row"><span className="w2-row-label">With Changes</span>
            <SelectMenu label="Exit with changes" value={flow.exit?.withChanges ?? 'discard'}
              options={[{ value: 'confirm', label: 'Ask to Discard' }, { value: 'discard', label: 'Close Without Asking' }]}
              onChange={withChanges => changeExit({ withChanges: withChanges as 'confirm' | 'discard' })}/></div>
          {showConfirm && <>
            <div className="w2-picker-row"><span className="w2-row-label">Title</span>
              <TextInput label="Title" value={flow.exit?.confirm?.title ?? defaultConfirm.title} maxLength={80}
                onCommit={title => setConfirm({ title })}/></div>
            <div className="w2-picker-row"><span className="w2-row-label">Message</span>
              <TextInput label="Message" value={flow.exit?.confirm?.message ?? defaultConfirm.message} maxLength={300}
                onCommit={message => setConfirm({ message })}/></div>
            <div className="w2-picker-row"><span className="w2-row-label">Confirm Label</span>
              <TextInput label="Confirm Label" value={flow.exit?.confirm?.confirmLabel ?? defaultConfirm.confirmLabel} maxLength={40}
                onCommit={confirmLabel => setConfirm({ confirmLabel })}/></div>
          </>}
        </section>
      </div>
    </FormFlowScopeProvider>
  </RowsProvider>;
}
