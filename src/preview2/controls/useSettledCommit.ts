import { useEffect, useRef } from 'react';
export function useSettledCommit<T>(send: (value: T) => unknown, quietMs: number) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), pending = useRef<{ value: T } | undefined>(undefined);
  const flush = () => { if (timer.current) clearTimeout(timer.current); timer.current = undefined; if (pending.current) { const next = pending.current.value; pending.current = undefined; return send(next); } };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return (value: T, final = false) => { pending.current = { value }; if (final) return flush(); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(flush, quietMs); };
}
