import { useEffect, useState } from 'react';
import { broker, type BrokerRequest } from './api';

export function HttpRequestPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const [items, setItems] = useState<BrokerRequest[]>([]), [error, setError] = useState('');
  useEffect(() => { let live = true; broker<{ requests: BrokerRequest[] }>('requests').then(data => { if (live) setItems(data.requests); }).catch(reason => { if (live) setError(reason instanceof Error ? reason.message : 'Requests unavailable.'); }); return () => { live = false; }; }, []);
  return <div className="w2-picker-row"><span className="w2-row-label">HTTP Request</span><div>
    <select aria-label="HTTP Request" value={value} onChange={event => onChange(event.target.value)}><option value={value}>{items.find(item => item.id === value)?.name ?? value ?? 'Choose a request'}</option>
      {items.filter(item => item.id !== value).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
    <input aria-label="Request ID" value={value} onChange={event => onChange(event.target.value)}/>
    {error && <p role="alert" className="w2-error-text">{error}</p>}
  </div></div>;
}
