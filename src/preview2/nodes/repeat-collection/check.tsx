import { useEffect, useRef, useState } from 'react';
import type { RepeatProps } from '../../../shared/composition/schema';
import { useRender } from '../../render-context';
import { evaluateOperand, evaluatePredicate } from '../../../shared/composition/evaluator';
import type { Json } from '../../../shared/types';

export function CollectionCheck({ props, row, index, sender }: { props: RepeatProps; row: Json; index: number; sender: string }) {
  const { env, run } = useRender(), [held, setHeld] = useState<boolean>(), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { clearTimeout(timer.current); }, []);
  if (!props.checkable) return null;
  const scope = { ...env, item: row, index }, checked = evaluatePredicate(props.checkable.checked, scope) === 'yes', label = evaluateOperand(props.checkable.label, scope);
  const shown = held ?? checked, enabled = !props.checkable.enabledWhen || evaluatePredicate(props.checkable.enabledWhen, scope) === 'yes';
  return <button type="button" className="sh-repeat-check" aria-label={label.status === 'value' && typeof label.value === 'string' ? label.value : 'Check'} aria-checked={shown} role="checkbox" disabled={!enabled || checked && !props.checkable.uncheck} onClick={() => {
    setHeld(!shown); run(shown ? props.checkable!.uncheck! : props.checkable!.action, undefined, { item: row, index }, undefined, `${sender}/check`);
    clearTimeout(timer.current); timer.current = setTimeout(() => setHeld(undefined), 600);
  }}>{shown ? '✓' : ''}</button>;
}
