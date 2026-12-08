import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft } from 'lucide-react';
import type { FormFlow, FormFlowField } from '../../shared/composition/form-flow';
import {
  createFlowSession, evaluateFlowOperand, evaluateFlowPredicate, type FlowSnapshot, type FlowSession,
} from '../../shared/composition/form-flow-engine';
import type { FormFlowOperand } from '../../shared/composition/expression';
import { scalarText } from '../../shared/composition/evaluator';
import { loadServices } from '../../workspace2/pickers/services';
import { flowSampleVariants } from '../../workspace2/flow-form/sampleVariants';
import { formflowStorySamples } from '../fixtures/formflow-story';
import { useRender } from '../render-context';
import { createPreviewFlowHost, type PreviewFlowHost } from './previewHost';
import SimulatedScanner from './SimulatedScanner';
import SimulatedCapture from './SimulatedCapture';

const operandText = (session: FlowSession, operand: FormFlowOperand | undefined, fallback = '') =>
  operand ? scalarText(evaluateFlowOperand(session, operand) ?? null) ?? fallback : fallback;

function Field({ field, flow, session, snapshot, onSimulate }: {
  field: FormFlowField; flow: FormFlow; session: FlowSession; snapshot: FlowSnapshot; onSimulate: (text: string) => void;
}) {
  const id = field.id ?? field.key ?? '';
  const enabled = !snapshot.busy && (!field.enabledWhen || evaluateFlowPredicate(session, field.enabledWhen));
  const current = field.key ? snapshot.draft[field.key] : undefined;
  if (field.visibleWhen && !evaluateFlowPredicate(session, field.visibleWhen)) return null;
  if (field.control === 'note') return <p className="sh-flow-note" data-testid={`formflow.${id}`}>
    {operandText(session, field.value)}</p>;
  if (field.control === 'button') return <button type="button" className={`sh-row sh-flow-action-row ${field.role === 'destructive' ? 'sh-flow-destructive' : ''}`}
    data-testid={`formflow.${id}`} disabled={!enabled} onClick={() => void session.press(id)}>{field.label}</button>;
  if (field.control === 'barcode-scanner') {
    const defaultArmed = current === undefined || current === '';
    const armed = enabled && (!field.scanner?.armedWhen || evaluateFlowPredicate(session, field.scanner.armedWhen))
      && defaultArmed;
    return <SimulatedScanner armed={armed} onScan={code => void session.scan(code)}/>;
  }
  if (field.control === 'photo-capture') return <SimulatedCapture label={field.capture?.shutterLabel ?? 'Capture'}
    disabled={!enabled} onCapture={data => void session.capture(data)}/>;
  if (field.control === 'date-presets') return <div className="sh-flow-presets" aria-label={field.label}>
    {field.presets?.map((preset, index) => <button type="button" key={preset.label} onClick={() => void session.press(`${id}:${index}`)}>
      {preset.label}</button>)}
  </div>;
  const label = <span className="sh-row-primary">{field.label}{field.required ? <span aria-label="required"> *</span> : null}</span>;
  if (field.control === 'toggle') return <label className="sh-row sh-form-row">
    {label}<input type="checkbox" role="switch" aria-label={field.label} disabled={!enabled} checked={current === true}
      onChange={event => field.key && session.set(field.key, event.target.checked)}/></label>;
  if (field.control === 'choice' || field.control === 'segmented') {
    const definition = flow.draft.find(item => item.key === field.key);
    return <label className="sh-row sh-form-row">{label}<select aria-label={field.label} disabled={!enabled} value={typeof current === 'string' ? current : ''}
      onChange={event => field.key && session.set(field.key, event.target.value)}>
      <option value="">Choose</option>{definition?.options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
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
            const value = type === 'number' ? Number(event.target.value) : event.target.value;
            session.set(field.key, Number.isNaN(value as number) ? '' : value);
          }}/>}
  </label>;
}

function completion(flow: FormFlow, session: FlowSession) {
  return {
    title: operandText(session, flow.submit.done.title),
    message: operandText(session, flow.submit.done.message),
  };
}

export default function FlowFormPreview({ flow, nodeId }: { flow: FormFlow; nodeId: string }) {
  const { env } = useRender();
  const [simulated, setSimulated] = useState<string>();
  const host: PreviewFlowHost = useMemo(() => createPreviewFlowHost({
    flow, nodeId, env, onSimulated: service => setSimulated(`Simulated: ${service}`),
  }), [flow, nodeId, env]);
  const session = useMemo(() => createFlowSession(flow, env, host), [flow, env, host]);
  const [snapshot, setSnapshot] = useState<FlowSnapshot>(() => session.snapshot());
  const [variant, setVariant] = useState('Default');
  useEffect(() => {
    setSnapshot(session.snapshot());
    return session.subscribe(() => setSnapshot(session.snapshot()));
  }, [session]);
  useEffect(() => host.setVariant(variant), [host, variant]);
  const step = flow.steps.find(item => item.id === snapshot.step)!;
  const stepIndex = flow.steps.indexOf(step);
  const subtitle = operandText(session, flow.subtitle, `Step ${stepIndex + 1} of ${flow.steps.length}`);
  const instructions = (step.instructions ?? []).map(item => operandText(session, item)).filter(Boolean).join('\n\n');
  const runningBlocking = (flow.operations ?? []).find(operation => snapshot.ops[operation.id] === 'running'
    && operation.mode === 'blocking');
  const busyText = operandText(session, runningBlocking?.busyText, 'Working…');
  const primary = step.primary;
  const primaryLabel = operandText(session, primary.label, 'Continue');
  const secondary = step.secondary;
  const submits = primary.do.some(action => action.type === 'submit');
  const primaryEnabled = !snapshot.busy && (!submits || snapshot.canSubmit)
    && (!primary.enabledWhen || evaluateFlowPredicate(session, primary.enabledWhen));
  const done = completion(flow, session);
  const variants = [...new Set((flow.operations ?? []).flatMap(operation => {
    const saved = flowSampleVariants(nodeId, operation.id);
    const fixture = nodeId === 'scan-item' ? formflowStorySamples[operation.id] ?? [] : [];
    return (saved.length ? saved : fixture).map(item => item.name);
  }))];
  if (snapshot.done) return <div className="sh-form sh-flow-done" data-testid="formflow.done">
    <Check size={48} aria-hidden/><h3>{done.title}</h3>{done.message && <p>{done.message}</p>}
    {flow.submit.done.mode === 'confirm' && <button type="button" className="sh-primary-button">Done</button>}
  </div>;
  return <form className="sh-form sh-flow-form" aria-label={flow.title ?? 'Form flow'} onSubmit={event => event.preventDefault()}>
    <div className="sh-flow-toolbar">
      <span>Step {stepIndex + 1} of {flow.steps.length}</span>
      <label>Simulate <select aria-label="Form flow response variant" value={variant} onChange={event => {
        host.setVariant(event.target.value); setVariant(event.target.value);
      }}>
        <option>Default</option>{variants.map(name => <option key={name}>{name}</option>)}
      </select></label>
      <button type="button" onClick={async () => { const services = await loadServices(); if (services) host.setLiveServices(services); }}>Run live</button>
    </div>
    <header className="sh-flow-header">
      {stepIndex > 0 && <button type="button" className="sh-flow-back" data-testid="formflow.back"
        onClick={() => void session.press('__flow-back__')}><ChevronLeft size={18} aria-hidden/>Back</button>}
      {subtitle && <p className="sh-flow-subtitle">{subtitle}</p>}
      {instructions && <p className="sh-flow-instructions">{instructions}</p>}
    </header>
    {snapshot.status && <div className={`sh-flow-status sh-flow-status-${snapshot.status.severity}`}
      data-testid="formflow.status" role="status">{snapshot.status.text}</div>}
    {simulated && <div className="sh-flow-status sh-flow-status-info" role="status">{simulated}</div>}
    {snapshot.busy ? <div className="sh-flow-busy" data-testid="formflow.busy" role="status">
      <span className="sh-spinner" aria-hidden/>{busyText}
    </div> : <div className="sh-flow-groups">{step.groups.map(group =>
      group.visibleWhen && !evaluateFlowPredicate(session, group.visibleWhen) ? null :
        <section className="sh-section-module-list" key={group.id}>
          {group.title && <h3 className="sh-section-title">{operandText(session, group.title)}</h3>}
          <div className="sh-section-body">{group.fields.filter(field => snapshot.visibleFields.includes(field.id ?? field.key ?? ''))
            .map((field, index) => <Field key={field.id ?? field.key ?? index} field={field} flow={flow}
              session={session} snapshot={snapshot} onSimulate={setSimulated}/>)}</div>
          {group.footer && <p className="sh-section-footer">{operandText(session, group.footer)}</p>}
        </section>)}</div>}
    {!snapshot.busy && <div className="sh-flow-footer">
      {secondary && <button type="button" className="sh-secondary-button" data-testid="formflow.secondary"
        disabled={secondary.enabledWhen ? !evaluateFlowPredicate(session, secondary.enabledWhen) : false}
        onClick={() => void session.press('secondary')}>{operandText(session, secondary.label)}</button>}
      <button type="button" className="sh-primary-button" data-testid="formflow.primary" disabled={!primaryEnabled}
        onClick={() => void session.press('primary')}>{primaryLabel}</button>
    </div>}
  </form>;
}
