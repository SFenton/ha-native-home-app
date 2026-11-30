import { useEffect, useState } from 'react';
import { apiUrl, request } from '../../api';
import type { HaPublicationEntry } from '../../ha-publication';
import { Modal, Tag } from '../kit';
import { toastManager } from '../toasts';
import type { Workspace2 } from '../useWorkspace2';

const when = (value: string) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleString(); };
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

async function downloadLivePublication(epoch: string, selected: HaPublicationEntry) {
  const query = new URLSearchParams({ epoch, revision: String(selected.revision), envelopeSha256: selected.envelopeSha256 });
  const response = await fetch(apiUrl(`/native/api/ha/live-publication?${query}`), { cache: 'no-store' });
  const bytes = await response.arrayBuffer();
  let text: string, body: unknown;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    body = JSON.parse(text);
  } catch { throw new Error(`The server returned an unreadable response (${response.status}).`); }
  if (!response.ok) {
    const details = isRecord(body) ? body : {};
    const message = Array.isArray(details.errors) ? details.errors.join('\n')
      : typeof details.error === 'string' ? details.error
        : typeof details.message === 'string' ? details.message : `Request failed (${response.status}).`;
    throw new Error(message);
  }
  if (!isRecord(body) || typeof body.epoch !== 'string' || typeof body.revision !== 'number'
    || typeof body.envelopeSha256 !== 'string' || !isRecord(body.envelope))
    throw new Error('The server returned an unreadable live publication.');
  if (body.epoch !== epoch || body.revision !== selected.revision || body.envelopeSha256 !== selected.envelopeSha256)
    throw new Error('The live publication changed; reload Publish History and try again.');
  const urlApi = URL;
  const url = urlApi.createObjectURL(new Blob([bytes], { type: 'application/json' }));
  const anchor = window.document.createElement('a');
  anchor.href = url; anchor.download = 'studio-live-publication.json'; anchor.click();
  window.setTimeout(() => urlApi.revokeObjectURL(url), 1000);
}

/** Project > Publish History (spec 5.7): revisions newest first, with download or rollback actions and rollback confirmation. */
export default function History({ ws }: { ws: Workspace2 }) {
  const { publicationError, refreshPublication, log } = ws;
  // A page pushed on the narrow sheet keeps the workspace it was opened with, so the list holds the latest answer itself.
  const [latest, setLatest] = useState<Awaited<ReturnType<typeof refreshPublication>>>(ws.publication);
  const publication = latest ?? ws.publication, liveRevision = publication?.current?.revision;
  const refresh = async () => { const next = await refreshPublication(); setLatest(next); return next; };
  const [target, setTarget] = useState<number>();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [loaded, setLoaded] = useState(Boolean(publication));
  useEffect(() => { void refreshPublication().then(setLatest).finally(() => setLoaded(true)); }, [refreshPublication]);
  const entries = publication?.current ? [publication.current, ...publication.history] : [];
  const download = async (epoch: string, entry: HaPublicationEntry) => {
    setDownloading(true); setError('');
    try { await downloadLivePublication(epoch, entry); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setDownloading(false); }
  };
  const rollBack = async () => {
    if (target === undefined) return;
    setBusy(true); setError('');
    try {
      await request('/native/api/ha/rollback', { method: 'POST', body: JSON.stringify({ revision: target }) });
      toastManager.add({ title: 'Rolled back' }); log(`Rolled back to revision ${target}`); setTarget(undefined); await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  };
  return <div className="w2-history-body" data-state={!loaded ? 'loading' : publicationError && !publication ? 'failed' : entries.length === 0 ? 'empty' : 'ready'}>
    {!loaded ? <p className="w2-empty" role="status">Loading…</p>
      : publicationError && !publication ? <div className="w2-empty-block"><p role="alert" className="w2-error-text">{publicationError}</p><button type="button" onClick={() => void refresh()}>Try Again</button></div>
        : entries.length === 0 ? <p className="w2-empty">Nothing published yet.</p>
          : <ul className="w2-history">{entries.map(entry => <li key={entry.revision}>
            <div className="w2-history-text"><strong>Revision {entry.revision}</strong><time dateTime={entry.publishedAt}>{when(entry.publishedAt)}</time></div>
            {entry.revision === liveRevision && publication ? <div className="w2-history-actions"><Tag tone="success">Live</Tag><button type="button" aria-label={`Download Live Revision ${entry.revision}`} disabled={busy || downloading || target !== undefined} onClick={() => void download(publication.epoch, entry)}>{downloading ? 'Downloading…' : 'Download'}</button></div>
              : <button type="button" aria-label={`Roll Back to Revision ${entry.revision}`} disabled={busy || downloading} onClick={() => { setError(''); setTarget(entry.revision); }}>Roll Back</button>}
          </li>)}</ul>}
    {error && target === undefined && <p role="alert" className="w2-error-text">{error}</p>}
    <Modal open={target !== undefined} onOpenChange={open => { if (!open && !busy) { setError(''); setTarget(undefined); } }} size="s" title={`Roll Back to Revision ${target ?? ''}?`} dismissable={!busy}
      description="It becomes the live layout as a new revision. Your draft does not change."
      footer={<><button type="button" disabled={busy} onClick={() => { setError(''); setTarget(undefined); }}>Cancel</button><button type="button" className="w2-primary" disabled={busy} onClick={() => void rollBack()}>{error ? 'Try Again' : busy ? 'Rolling Back…' : 'Roll Back'}</button></>}>
      {error && <p role="alert" className="w2-error-text">{error}</p>}
    </Modal>
  </div>;
}
