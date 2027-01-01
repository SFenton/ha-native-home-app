import { useState } from 'react';
export function SecretField({ saved, onSave }: { saved: boolean; onSave: (value: string | null) => Promise<void> }) {
  const [secret, setSecret] = useState(''), [error, setError] = useState('');
  const save = async (value: string | null) => { try { await onSave(value); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save the secret.'); } finally { setSecret(''); } };
  return <div className="w2-http-secret"><label>Secret<input type="password" autoComplete="new-password" value={secret} onChange={event => setSecret(event.target.value)}/></label>
    <button type="button" disabled={!secret} onClick={() => void save(secret)}>Save Secret</button><button type="button" disabled={!saved} onClick={() => void save(null)}>Clear Secret</button>
    <p className="w2-caption">{saved ? 'A secret is stored. Its value is never shown.' : 'No secret is stored.'}</p>{error && <p role="alert">{error}</p>}</div>;
}
