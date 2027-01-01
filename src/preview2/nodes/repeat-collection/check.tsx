import { useEffect, useRef, useState } from 'react';
import type { RepeatProps } from '../../../shared/composition/schema';
import { useRender } from '../../render-context';
import { evaluateOperand, evaluatePredicate } from '../../../shared/composition/evaluator';
import type { Json } from '../../../shared/types';

function removes(value: unknown, provider: string): boolean {
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some(item => removes(item, provider));
  const entry = value as { op?: string; target?: { type?: string; sourceId?: string } };
  return entry.op === 'remove' && entry.target?.type === 'pipeline-item' && entry.target.sourceId === provider || Object.values(value).some(child => removes(child, provider));
}

export function CollectionCheck({ props, row, index, sender, rowKey, onRemoval }: { props: RepeatProps; row: Json; index: number; sender: string; rowKey?: string; onRemoval?(key: string | undefined, failed: boolean): void }) {
  const { env, run, dispatch, presentationId, frameIndex } = useRender(), [held, setHeld] = useState<boolean>(), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { clearTimeout(timer.current); }, []);
  if (!props.checkable) return null;
  const scope = { ...env, item: row, index }, checked = evaluatePredicate(props.checkable.checked, scope) === 'yes', label = evaluateOperand(props.checkable.label, scope);
  const shown = held ?? checked, enabled = !props.checkable.enabledWhen || evaluatePredicate(props.checkable.enabledWhen, scope) === 'yes';
  return <button type="button" className="sh-repeat-check" aria-label={label.status === 'value' && typeof label.value === 'string' ? label.value : 'Check'} aria-checked={shown} role="checkbox" disabled={!rowKey || !enabled || checked && !props.checkable.uncheck} onClick={() => {
    setHeld(!shown); const action = shown ? props.checkable!.uncheck! : props.checkable!.action;
    if (dispatch) dispatch(action, undefined, { item: row, index, presentationId, frameIndex }, undefined, ok => { if (!ok) { setHeld(undefined); onRemoval?.(rowKey, true); } }, `${sender}/check`);
    else run(action, undefined, { item: row, index, presentationId, frameIndex }, undefined, `${sender}/check`);
    if (!shown && removes(action, props.providerId)) onRemoval?.(rowKey, false);
    clearTimeout(timer.current); timer.current = setTimeout(() => setHeld(undefined), 600);
  }}>{shown ? '✓' : ''}</button>;
}
