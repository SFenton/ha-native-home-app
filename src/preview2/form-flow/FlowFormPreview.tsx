import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, CircleAlert, Info, TriangleAlert } from 'lucide-react';
import type { FormFlow, FormFlowField } from '../../shared/composition/form-flow';
import {
  createFlowSession, evaluateFlowOperand, evaluateFlowPredicate, type FlowSnapshot, type FlowSession,
} from '../../shared/composition/form-flow-engine';
import type { FormFlowOperand } from '../../shared/composition/expression';
import { scalarText } from '../../shared/composition/evaluator';
import { loadServices } from '../../workspace2/pickers/services';
import { flowSampleVariants } from '../../workspace2/flow-form/sampleVariants';
import { useRender } from '../render-context';
import { createPreviewFlowHost, type PreviewFlowHost } from './previewHost';
import SimulatedCamera from './SimulatedCamera';
import Switch from '../controls/Switch';
import WeekdaySelect from '../controls/WeekdaySelect';
import { PullDownMenu } from '../nodes/PullDownMenu';

const operandText = (session: FlowSession, operand: FormFlowOperand | undefined, fallback = '') =>
  operand ? scalarText(evaluateFlowOperand(session, operand) ?? null) ?? fallback : fallback;

function RowControl({ field, definition, value, enabled, change }: { field: NonNullable<FormFlowField['repeat']>['fields'][number]; definition?: NonNullable<FormFlow['draft'][number]['fields']>[number]; value: import('../../shared/types').Json | undefined; enabled: boolean; change(value: import('../../shared/types').Json): void }) {
  if (field.control === 'toggle') return <Switch label={field.label} checked={value === true} disabled={!enabled} change={change}/>;
  if (field.control === 'weekday-select') return <WeekdaySelect value={Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []} disabled={!enabled} change={change}/>;
  if (field.control === 'choice' || field.control === 'segmented') {
    const options = definition?.options ?? [];
    if (field.control === 'segmented' && options.length <= 4) return <div className="sh-segments" aria-label={field.label}>{options.map(option => <button key={option.value} type="button" disabled={!enabled} aria-pressed={value === option.value} onClick={() => change(option.value)}>{option.label}</button>)}</div>;
    return <select aria-label={field.label} disabled={!enabled} value={typeof value === 'string' ? value : ''} onChange={event => change(event.target.value)}><option value="">Choose</option>{options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>;
  }
  if (field.control === 'multiline') return <textarea aria-label={field.label} disabled={!enabled} placeholder={field.placeholder} value={typeof value === 'string' ? value : ''} onChange={event => change(event.target.value)}/>;
  const type = field.control === 'number' || field.control === 'percent' ? 'number' : field.control === 'date' ? 'date' : field.control === 'time' ? 'time' : 'text';
  return <input type={type} aria-label={field.label} disabled={!enabled} placeholder={field.placeholder} min={definition?.bounds?.min} max={definition?.bounds?.max} step={definition?.bounds?.step} value={typeof value === 'string' || typeof value === 'number' ? value : ''} onChange={event => change(type === 'number' ? event.target.value === '' ? null : Number(event.target.value) : event.target.value)}/>;
}

function Field({ field, flow, session, snapshot }: {
  field: FormFlowField; flow: FormFlow; session: FlowSession; snapshot: FlowSnapshot;
}) {
  const id = field.id ?? field.key ?? '';
  const enabled = !snapshot.busy && (!field.enabledWhen || evaluateFlowPredicate(session, field.enabledWhen));
  const current = field.key ? snapshot.draft[field.key] : undefined;
  if (field.visibleWhen && !evaluateFlowPredicate(session, field.visibleWhen)) return null;
  if (field.control === 'note') return <p className="sh-flow-note" data-testid={`formflow.${id}`}>
    {operandText(session, field.value)}</p>;
  if (field.control === 'button') return <button type="button" className={`sh-row sh-flow-action-row ${field.role === 'destructive' ? 'sh-flow-destructive' : ''}`}
    data-testid={`formflow.${id}`} disabled={!enabled} onClick={() => void session.press(id)}>{field.label}</button>;
  if (field.camera) {
    const armed = enabled && (field.camera.type === 'photo' || ((current === undefined || current === '')
      && (!field.camera.armedWhen || evaluateFlowPredicate(session, field.camera.armedWhen))));
    return <SimulatedCamera label={field.label} camera={field.camera} armed={armed}
      onValue={value => void session.detect(value)} onCapture={data => void session.capture(data)}/>;
  }
  if (field.control === 'date-presets') return <div className="sh-flow-presets" aria-label={field.label}>
    {field.presets?.map((preset, index) => {
      const selected = session.presetSelected(id, index);
      return <button type="button" key={preset.label} disabled={!enabled} aria-pressed={selected}
        onClick={() => void session.press(`${id}:${index}`)}>
        {selected && <Check size={14} aria-hidden/>}{preset.label}</button>;
    })}
  </div>;
  const label = <span className="sh-row-primary">{field.label}{field.required ? <span aria-label="required"> *</span> : null}</span>;
  if (field.control === 'toggle') return <label className="sh-row sh-form-row">
    {label}<Switch label={field.label} disabled={!enabled} checked={current === true} change={value => field.key && session.set(field.key, value)}/></label>;
  if (field.control === 'weekday-select') return <div className="sh-flow-structured">{label}<WeekdaySelect value={Array.isArray(current) ? current.filter((item): item is string => typeof item === 'string') : []} disabled={!enabled} change={value => field.key && session.set(field.key, value)}/></div>;
  if (field.control === 'string-list') return <div className="sh-flow-structured"><label className="sh-row sh-form-row">{label}<input aria-label={field.label} value={Array.isArray(current) ? current.join(', ') : ''} disabled={!enabled} onChange={event => field.key && session.set(field.key, event.target.value.split(',').map(item => item.trim()).filter(Boolean))}/></label></div>;
  if (field.control === 'repeating-group') return <div className="sh-flow-structured">{label}{(!Array.isArray(current) || !current.length) && field.repeat?.emptyText && <p className="sh-flow-note">{field.repeat.emptyText}</p>}{Array.isArray(current) && current.map((row, index) => row && typeof row === 'object' && !Array.isArray(row) && typeof row.id === 'string' ? <div key={row.id}>{field.repeat?.itemTitle.replace('{n}', String(index + 1))}{field.repeat?.fields.map(item => {
    const state = session.rowFieldState(field.key!, row.id as string, item.key); if (!state.visible) return null;
    const value = typeof row.values === 'object' && row.values !== null && !Array.isArray(row.values) ? row.values[item.key] : undefined;
    return <label key={item.key} className="sh-row sh-form-row"><span>{item.label}</span><RowControl field={item} definition={flow.draft.find(draft => draft.key === field.key)?.fields?.find(draft => draft.key === item.key)} value={value} enabled={enabled && state.enabled} change={value => field.key && session.setRow(field.key, row.id as string, item.key, value)}/></label>;
  })}
    {field.repeat?.reorder && <><button type="button" disabled={!enabled || index === 0} onClick={() => field.key && session.moveRow(field.key, row.id as string, index - 1)}>Move Up</button><button type="button" disabled={!enabled || index === current.length - 1} onClick={() => field.key && session.moveRow(field.key, row.id as string, index + 1)}>Move Down</button></>}
    <button type="button" disabled={!enabled} onClick={() => field.key && session.removeRow(field.key, row.id as string)}>{field.repeat?.removeLabel}</button></div> : null)}<button type="button" disabled={!enabled} onClick={() => field.key && session.addRow(field.key)}>{field.repeat?.addLabel}</button></div>;
  if (field.control === 'attachments') return <div className="sh-row sh-form-row sh-flow-attachments">{label}<input type="file" multiple disabled={!enabled} aria-label={field.label} accept={field.attachments?.accept.join(',')} onChange={async event => { for (const file of [...(event.target.files ?? [])]) if (field.id) await session.addAttachment(field.id, { data: new Uint8Array(await file.arrayBuffer()), contentType: file.type, filename: file.name }); }}/><div className="sh-flow-files">{session.attachmentFiles(id).map(file => <div key={file.id}><span>{file.filename}</span><span>{file.state === 'failed' ? 'Upload failed' : file.state === 'succeeded' ? 'Uploaded' : file.state === 'running' ? 'Uploading' : 'Pending'}</span>{file.state === 'failed' && <button type="button" disabled={!enabled} aria-label={`Retry ${file.filename}`} onClick={() => void session.retryAttachment(id, file.id)}>Retry</button>}<button type="button" disabled={!enabled} aria-label={`Remove ${file.filename}`} onClick={() => session.removeAttachment(id, file.id)}>Remove</button></div>)}</div></div>;
  if (field.control === 'choice' || field.control === 'segmented') {
    const definition = flow.draft.find(item => item.key === field.key);
    const dynamic = field.key ? snapshot.structured?.choices[field.key] : undefined;
    const options = session.choiceOptions(field.key ?? '');
    if (dynamic && !options.length && dynamic !== 'ready') return <div>{label}<span>{dynamic === 'loading' ? definition?.optionsFrom?.loadingText : dynamic === 'empty' ? definition?.optionsFrom?.emptyText : definition?.optionsFrom?.errorText}</span></div>;
    if (field.control === 'segmented' && options.length <= 4) return <div>{label}{options.map(option => <button type="button" key={option.value} aria-pressed={current === option.value} onClick={() => field.key && session.set(field.key, option.value)}>{option.label}</button>)}</div>;
    return <label className="sh-row sh-form-row">{label}<select aria-label={field.label} disabled={!enabled} value={typeof current === 'string' ? current : ''}
      onChange={event => field.key && session.set(field.key, event.target.value)}>
      <option value="">Choose</option>{options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select></label>;
  }
  const type = field.control === 'number' || field.control === 'percent' ? 'number'
    : field.control === 'date' ? 'date' : field.control === 'time' ? 'time' : 'text';
  return <label className="sh-row sh-form-row" data-testid={`formflow.${id}`}>{label}
    {field.control === 'multiline'
      ? <textarea aria-label={field.label} disabled={!enabled} value={typeof current === 'string' ? current : ''}
          placeholder={field.placeholder} onChange={event => field.key && session.set(field.key, event.target.value)}/>
      : <input type={type} aria-label={field.label} disabled={!enabled}
          value={typeof current === 'string' || typeof current === 'number' ? current : ''}
          placeholder={field.placeholder} onChange={event => {
            if (!field.key) return;
            if (type === 'number' && event.target.value === '') session.clear(field.key);
            else {
              const value = type === 'number' ? Number(event.target.value) : event.target.value;
              session.set(field.key, Number.isNaN(value as number) ? '' : value);
            }
          }}/>}
  </label>;
}

function completion(flow: FormFlow, session: FlowSession) {
  return {
    title: operandText(session, flow.submit.done.title),
    message: operandText(session, flow.submit.done.message),
  };
}

export default function FlowFormPreview({ flow, nodeId, onDone }: {
  flow: FormFlow; nodeId: string; onDone?(): void;
}) {
  const stable = useRef(flow);
  const signature = JSON.stringify(flow);
  if (JSON.stringify(stable.current) !== signature) stable.current = flow;
  flow = stable.current;
  const { env, formFlowSamples, formFlowHttp, records } = useRender();
  const envRef = useRef(env);
  envRef.current = env;
  const [simulated, setSimulated] = useState<string>();
  const host: PreviewFlowHost = useMemo(() => createPreviewFlowHost({
    flow, nodeId, env: envRef.current, getEnv: () => envRef.current, canned: formFlowSamples, http: formFlowHttp,
    onSimulated: service => setSimulated(`Simulated: ${service}`),
  }), [flow, nodeId, formFlowSamples, formFlowHttp]);
  const sessionSerial = useRef(0);
  const [runtime, setRuntime] = useState<{ flow: FormFlow; key: number; session: FlowSession; snapshot: FlowSnapshot }>();
  useEffect(() => {
    const session = createFlowSession(flow, () => envRef.current, host);
    const key = ++sessionSerial.current;
    const refresh = () => setRuntime({ flow, key, session, snapshot: session.snapshot() });
    refresh();
    const unsubscribe = session.subscribe(refresh);
    return () => { unsubscribe(); session.close(); };
  }, [flow, host]);
  useEffect(() => { runtime?.session.reconcile(); }, [env]);
  if (!runtime || runtime.flow !== flow) return null;
  return <>{records && flow.draft.flatMap(draft => draft.optionsFrom?.from.type === 'records' ? [draft.optionsFrom.from.providerId] : []).map(id => {
    const source = records.sources.find(source => source.id === id);
    return source?.kind === 'model' && source.model === 'pipeline@1' ? <ProviderBridge key={id} id={id} source={source.inputs} records={records.use} host={host} reconcile={runtime.session.reconcile}/> : null;
  })}<FlowSessionPreview key={runtime.key} flow={runtime.flow} nodeId={nodeId} host={host} session={runtime.session} snapshot={runtime.snapshot}
    simulated={simulated} onDone={onDone}/></>;
}

function ProviderBridge({ id, source, records, host, reconcile }: { id: string; source: import('../../shared/composition/pipeline').PipelineInputs; records: import('../flow-records').UseRecords; host: PreviewFlowHost; reconcile(): void }) {
  const answer = records(id, source);
  useEffect(() => { host.setRecords(id, answer); reconcile(); }, [answer, host, id, reconcile]);
  return null;
}

function FlowSessionPreview({ flow, nodeId, host, session, snapshot, simulated, onDone }: {
  flow: FormFlow; nodeId: string; host: PreviewFlowHost; session: FlowSession; snapshot: FlowSnapshot; simulated?: string; onDone?(): void;
}) {
  const { ask, formFlowHost, formFlowSamples } = useRender();
  const [variant, setVariant] = useState('Default');
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => host.setVariant(variant), [host, variant]);
  const step = flow.steps.find(item => item.id === snapshot.step)!;
  const subtitle = operandText(session, flow.subtitle);
  const instructions = (step.instructions ?? []).map(item => operandText(session, item)).filter(Boolean).join('\n\n');
  const runningBlocking = (flow.operations ?? []).find(operation => snapshot.ops[operation.id] === 'running'
    && operation.mode === 'blocking');
  const busyText = operandText(session, runningBlocking?.busyText, 'Working…');
  const primary = step.primary;
  const primaryLabel = operandText(session, primary.label, 'Continue');
  const secondary = step.secondary;
  const primaryEnabled = !snapshot.busy
    && (!primary.enabledWhen || evaluateFlowPredicate(session, primary.enabledWhen));
  const done = completion(flow, session);
  const variants = [...new Set((flow.operations ?? []).flatMap(operation => {
    const saved = flowSampleVariants(nodeId, operation.id);
    const fixture = formFlowSamples?.[operation.id] ?? [];
    return (fixture.length ? fixture : saved).map(item => item.name);
  }))];
  const finish = useCallback(() => {
    setDismissed(true);
    session.close();
    onDone?.();
  }, [onDone, session]);
  const requestClose = useCallback((hostClose: () => void) => {
    const decision = session.exit();
    if (decision.action === 'close') { hostClose(); return; }
    const alert = 'reason' in decision
      ? { title: 'Discard Changes?', message: 'Your changes will be discarded.', confirmLabel: 'Discard', cancelLabel: 'Cancel', destructive: true }
      : { ...decision, cancelLabel: 'Cancel', destructive: true };
    ask?.(alert, () => { session.exit({ confirmed: true }); hostClose(); });
  }, [ask, session]);
  const submitAction = primary.do.at(-1)?.type === 'submit';
  const action = useMemo(() => snapshot.done && flow.submit.done.mode === 'confirm'
    ? { label: 'Done', disabled: false, testId: 'formflow.done' as const, press: finish }
    : submitAction ? { label: primaryLabel, disabled: !primaryEnabled, testId: 'formflow.primary' as const,
        press: () => { void session.press('primary'); } }
      : undefined, [finish, flow.submit.done.mode, primaryEnabled, primaryLabel, session, snapshot.done, submitAction]);
  useEffect(() => {
    if (!formFlowHost) return;
    return formFlowHost.register({
      leading: snapshot.done ? undefined : session.canGoBack() ? 'back' : 'cancel',
      close: requestClose,
      back: () => { void session.press('__flow-back__'); },
      action,
    });
  }, [action, formFlowHost, requestClose, session, snapshot.done, snapshot.step]);
  useEffect(() => {
    if (snapshot.done && flow.submit.done.mode === 'dismiss') finish();
  }, [finish, flow.submit.done.mode, snapshot.done]);
  if (dismissed) return null;
  if (snapshot.done) return <div className="sh-form sh-flow-done" data-testid="formflow.completion">
    <span className="sh-flow-completion-mark" aria-hidden="true"><Check size={32}/></span>
    <h3>{done.title}</h3>{done.message && <p>{done.message}</p>}
    {flow.submit.done.mode === 'confirm' && !formFlowHost && <button type="button" className="sh-primary-button"
      data-testid="formflow.done" onClick={finish}>Done</button>}
  </div>;
  const StatusIcon = snapshot.status?.severity === 'warning' ? TriangleAlert
    : snapshot.status?.severity === 'error' ? CircleAlert : Info;
  return <form className="sh-form sh-flow-form" aria-label={flow.title ?? 'Form flow'} onSubmit={event => event.preventDefault()}>
    <div className="sh-flow-toolbar">
      <label>Simulate <select aria-label="Form flow response variant" value={variant} onChange={event => {
        host.setVariant(event.target.value); setVariant(event.target.value);
      }}>
        <option>Default</option>{variants.map(name => <option key={name}>{name}</option>)}
      </select></label>
      <button type="button" onClick={async () => { const services = await loadServices(); if (services) host.setLiveServices(services); }}>Run live</button>
    </div>
    <header className="sh-flow-header">
      {!formFlowHost && session.canGoBack() && <button type="button" className="sh-flow-back" data-testid="formflow.back"
        onClick={() => void session.press('__flow-back__')}><ChevronLeft size={18} aria-hidden/>Back</button>}
      {subtitle && <p className="sh-flow-subtitle">{subtitle}</p>}
      {instructions && <p className="sh-flow-instructions">{instructions}</p>}
    </header>
    {snapshot.status && !flow.steps.some(step => step.groups.some(group => group.fields.some(field => field.control === 'attachments' && field.id && session.attachmentFiles(field.id).some(file => file.state === 'failed')))) && <div className={`sh-flow-status sh-flow-status-${snapshot.status.severity}`}
      data-testid="formflow.status" role="status"><StatusIcon size={18} aria-hidden/><span>{snapshot.status.text}</span></div>}
    {simulated && <div className="sh-flow-status sh-flow-status-info" role="status"><Info size={18} aria-hidden/><span>{simulated}</span></div>}
    {snapshot.busy ? <div className="sh-flow-busy" data-testid="formflow.busy" role="status">
      <span className="sh-spinner" aria-hidden/>{busyText}
    </div> : <div className="sh-flow-groups">{step.groups.map(group =>
      group.visibleWhen && !evaluateFlowPredicate(session, group.visibleWhen) ? null :
        <section className="sh-section-module-list" key={group.id}>
          {group.title && <h3 className="sh-section-title">{operandText(session, group.title)}</h3>}
          <div className="sh-section-body">{group.fields.filter(field => snapshot.visibleFields.includes(field.id ?? field.key ?? ''))
            .map((field, index) => <Field key={field.id ?? field.key ?? index} field={field} flow={flow}
              session={session} snapshot={snapshot}/>)}</div>
          {group.footer && <p className="sh-section-footer">{operandText(session, group.footer)}</p>}
        </section>)}</div>}
    {!snapshot.busy && (!formFlowHost || !submitAction || secondary) && <div className="sh-flow-footer">
      {secondary && <button type="button" className="sh-secondary-button" data-testid="formflow.secondary"
        disabled={secondary.enabledWhen ? !evaluateFlowPredicate(session, secondary.enabledWhen) : false}
        onClick={() => void session.press('secondary')}>{operandText(session, secondary.label)}</button>}
      {(!formFlowHost || !submitAction) && <button type="button" className="sh-primary-button" data-testid="formflow.primary" disabled={!primaryEnabled}
        onClick={() => void session.press('primary')}>{primaryLabel}</button>}
    </div>}
  </form>;
}
