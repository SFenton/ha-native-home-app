import type { ActionStep } from '../shared/composition/action-schema';
export function ChooseSheetOverlay({ step, message, onChoose }: { step: Extract<ActionStep, { type: 'choose-sheet' }>; message?: string; onChoose(value?: string): void }) {
  return <div className="sh-choose-sheet" role="dialog" aria-label={step.title}><h2>{step.title}</h2>{message && <p>{message}</p>}
    {step.options.map(option => <button type="button" key={option.id} onClick={() => onChoose(option.id)}>{option.label}</button>)}
    <button type="button" onClick={() => onChoose()}>{step.cancelLabel}</button></div>;
}
