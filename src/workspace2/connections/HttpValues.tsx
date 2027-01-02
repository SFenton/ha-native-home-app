import { useEffect, useState } from 'react';
import { formFlowOperandBase, operandSchema } from '../../shared/composition/expression';
import type { Operand } from '../../shared/composition/schema';

export function HttpValues<T>({ label, value, onChange, array = false, validate }: { label: string; value: T; onChange: (value: T) => void; array?: boolean; validate?: (value: T) => boolean }) {
  const text = JSON.stringify(value ?? (array ? [] : {}), null, 2);
  const [draft, setDraft] = useState(text), [error, setError] = useState('');
  useEffect(() => setDraft(text), [text]);
  return <label>{label}<textarea className="w2-json" value={draft} onChange={event => setDraft(event.target.value)} onBlur={() => {
    try { const parsed = JSON.parse(draft); if (array ? !Array.isArray(parsed) : !parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error(); if (validate && !validate(parsed as T)) { setError('That value does not match this field.'); return; } onChange(parsed as T); setError(''); }
    catch { setError('Enter valid JSON.'); }
  }}/>{error && <span role="alert" className="w2-error-text">{error}</span>}</label>;
}
export function HttpOperands({ label, value, onChange }: { label: string; value: Record<string, Operand>; onChange: (value: Record<string, Operand>) => void }) {
  return <HttpValues label={label} value={value} validate={next => Object.values(next).every(item => operandSchema.safeParse(item).success)} onChange={next => onChange(next)}/>;
}
export function HttpBody<T extends { type: string }>({ value, onChange, form = false }: { value?: T; onChange: (value?: T) => void; form?: boolean }) {
  return <HttpValues label="Body (operand JSON)" value={value ?? {}} validate={next => Object.keys(next).length === 0 || (form ? formFlowOperandBase : operandSchema).safeParse(next).success} onChange={next => { if (Object.keys(next).length === 0) onChange(undefined); else onChange(next as T); }}/>;
}
