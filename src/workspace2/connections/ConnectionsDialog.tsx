import { useEffect, useRef, useState } from 'react';
import { AlertDialog } from '@base-ui/react/alert-dialog';
import { broker, clearHttpCapture, connectionDraft, localImage, localSample, localShape, requestDraft, type BrokerRequest, type BrokerResult, type Connection } from './api';
import { SecretField } from './SecretField';
import { HttpValues } from './HttpValues';
import { capturedShape } from '../data/samples';
import type { Json } from '../../shared/types';
import './connections.css';

const field = (label: string, value: string, set: (value: string) => void, type = 'text') => <label>{label}<input type={type} value={value} onChange={event => set(event.target.value)}/></label>;
const json = (value: unknown) => JSON.stringify(value, null, 2);
const writeConnection = (connection: Connection) => { const { hasSecret: _secret, headers, ...rest } = connection; return { ...rest, ...(headers ? { headers: headers.map(({ name, value }) => ({ name, ...(value === undefined ? {} : { value }) })) } : {}) }; };
const writeRequest = (request: BrokerRequest) => { const { published: _published, ...rest } = request; return rest; };
type TestResult = { requestId: string; data: BrokerResult };
function plain(value: unknown): value is Record<string, Json> { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function parsed(value: string, object = false): { value?: Json; error?: string } {
  if (!value.trim()) return object ? { value: {} } : {};
  try { const parsed = JSON.parse(value) as Json; if (object && !plain(parsed)) return { error: 'Parameters must be a JSON object.' }; return { value: parsed }; }
  catch { return { error: object ? 'Parameters must be valid JSON.' : 'Body must be valid JSON.' }; }
}

export default function ConnectionsDialog() {
  const [connections, setConnections] = useState<Connection[]>([]), [requests, setRequests] = useState<BrokerRequest[]>([]);
  const [connection, setConnection] = useState<Connection>(), [request, setRequest] = useState<BrokerRequest>();
  const [revision, setRevision] = useState(0), [error, setError] = useState(''), [status, setStatus] = useState('Loading…'), [warning, setWarning] = useState('');
  const [test, setTest] = useState<TestResult>(), [params, setParams] = useState('{}'), [body, setBody] = useState(''), [confirm, setConfirm] = useState(false);
  const [testError, setTestError] = useState('');
  const [file, setFile] = useState<{ contentType: string; filename: string; base64: string }>();
  const [deletingRequestId, setDeletingRequestId] = useState<string>(), [deletingHadResult, setDeletingHadResult] = useState(false);
  const activeRequestId = useRef<string | undefined>(undefined), testRunSeq = useRef(0), requestsRef = useRef<BrokerRequest[]>([]), requestsLoadSeq = useRef(0), deletingRef = useRef<string | undefined>(undefined);
  const clearTest = () => { testRunSeq.current++; setTest(undefined); setTestError(''); setConfirm(false); };
  const setRequestList = (next: BrokerRequest[]) => { requestsRef.current = next; setRequests(next); };
  const exists = (id: string) => requestsRef.current.some(item => item.id === id);
  const selectRequest = (next?: BrokerRequest, reset = true) => {
    if (reset || activeRequestId.current !== next?.id) clearTest();
    activeRequestId.current = next?.id; setRequest(next);
  };
  const load = async () => {
    const seq = ++requestsLoadSeq.current;
    setStatus('Loading…'); setError('');
    try { const [c, r] = await Promise.all([broker<{ revision: number; connections: Connection[] }>('connections'), broker<{ revision: number; requests: BrokerRequest[] }>('requests')]); if (seq === requestsLoadSeq.current) { setConnections(c.connections); setRequestList(r.requests); setRevision(Math.max(c.revision, r.revision)); setStatus(''); } }
    catch (reason) { if (seq === requestsLoadSeq.current) { setError(reason instanceof Error ? reason.message : 'Home Assistant is offline.'); setStatus(''); } }
  };
  useEffect(() => { void load(); }, []);
  const run = async (action: () => Promise<unknown>, rethrow = false) => { setError(''); try { await action(); await load(); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not complete the request.'); if (rethrow) throw reason; } };
  const saveConnection = () => connection && run(async () => {
    const old = connections.find(item => item.id === connection.id);
    const previous = old && (old.baseUrl !== connection.baseUrl || old.authType !== connection.authType || old.allowPrivateNetwork !== connection.allowPrivateNetwork);
    const result = await broker<{ connection: Connection; secretCleared: boolean }>(`connections/${connection.id}`, 'PUT', { connection: writeConnection(connection), expectedRevision: revision || undefined });
    setConnection(result.connection); if (result.secretCleared || previous) setWarning('The stored secret and custom header values were cleared when the origin, auth type, or private-network setting changed.');
  });
  const saveRequest = () => request && run(async () => {
    const result = await broker<{ request: BrokerRequest }>(`requests/${request.id}`, 'PUT', { request: writeRequest(request), expectedRevision: revision || undefined });
    setRequestList([...requestsRef.current.filter(item => item.id !== result.request.id), result.request]);
    if (activeRequestId.current === request.id) selectRequest(result.request, false);
  });
  const validateTest = () => {
    const p = parsed(params, true), b = parsed(body);
    if (p.error || b.error) { setTestError(p.error ?? b.error!); return; }
    setTestError(''); return { params: p.value as Record<string, Json>, ...(b.value !== undefined ? { body: b.value } : {}) };
  };
  const beginTest = () => {
    if (deletingRef.current !== undefined) return;
    const values = validateTest(); if (!values || !request) return;
    setTest(undefined);
    if (request.method !== 'GET') { setConfirm(true); return; }
    void testRequest(values);
  };
  const testRequest = async (values: { params: Record<string, Json>; body?: Json }, confirmed = false) => {
    if (!request || deletingRef.current !== undefined) return;
    const requestId = request.id, method = request.method, seq = ++testRunSeq.current;
    setTestError('');
    try {
      const data = await broker<BrokerResult>(`requests/${requestId}/test`, 'POST', { ...values, ...(method !== 'GET' ? { confirmWrite: confirmed } : {}), ...(file ? { file } : {}) });
      if (seq === testRunSeq.current && activeRequestId.current === requestId && exists(requestId)) setTest({ requestId, data });
    } catch (reason) {
      if (seq === testRunSeq.current && activeRequestId.current === requestId && exists(requestId)) setTestError(reason instanceof Error ? reason.message : 'Could not complete the request.');
    }
  };
  const deleteRequest = () => {
    if (!request || deletingRef.current !== undefined) return;
    const requestId = request.id;
    deletingRef.current = requestId; setDeletingRequestId(requestId);
    setDeletingHadResult(test?.requestId === requestId);
    clearTest();
    clearHttpCapture(requestId);
    void run(async () => {
      try {
        await broker(`requests/${requestId}`, 'DELETE', { expectedRevision: revision || undefined });
        clearTest(); clearHttpCapture(requestId);
        requestsLoadSeq.current++;
        setRequestList(requestsRef.current.filter(item => item.id !== requestId));
        if (activeRequestId.current === requestId) selectRequest();
      } finally {
        deletingRef.current = undefined; setDeletingRequestId(undefined); setDeletingHadResult(false);
      }
    });
  };
  const origin = connections.find(item => item.id === request?.connectionId)?.baseUrl ?? request?.connectionId ?? '';
  const currentTest = test && test.requestId === request?.id && requests.some(item => item.id === test.requestId) ? test : undefined;
  const showCapture = currentTest || (deletingRequestId === request?.id && deletingHadResult);
  const capture = (kind: 'sample' | 'shape') => {
    if (!currentTest || deletingRef.current !== undefined || !exists(currentTest.requestId)) return;
    const { requestId, data } = currentTest;
    if (kind === 'shape') { if (data.body !== undefined) localShape(requestId, capturedShape(data.body)); setStatus('Response shape saved locally for preview.'); }
    else { if (data.body !== undefined) localSample(requestId, data.body); if (data.image) localImage(requestId, data.image); setStatus('Sample saved locally for preview.'); }
  };
  return <div className="w2-http"><h3>Connections &amp; Requests</h3>
    <p className="w2-caption">Home Assistant stores the connection and its secrets; published documents hold only request IDs and parameters. <button type="button" onClick={() => void load()}>Reload</button></p>
    {status && <p role="status">{status}</p>}{error && <p role="alert" className="w2-error-text">{error}</p>}{warning && <p role="alert">{warning}</p>}
    <div className="w2-http-columns"><section aria-label="Connections"><h4>Connections</h4>
      <button type="button" onClick={() => { setConnection(connectionDraft()); setWarning(''); }}>New Connection</button>
      {!connections.length && !status && <p>No connections yet.</p>}<ul>{connections.map(item => <li key={item.id}><button type="button" onClick={() => { setConnection(item); setWarning(''); }}>{item.name}</button></li>)}</ul>
      {connection && <div className="w2-http-editor"><label>ID<input value={connection.id} readOnly={connections.some(item => item.id === connection.id)} onChange={event => setConnection({ ...connection, id: event.target.value })}/></label>{field('Name', connection.name, name => setConnection({ ...connection, name }))}
        {field('Base URL', connection.baseUrl ?? '', baseUrl => setConnection({ ...connection, baseUrl: baseUrl || null }))}
        <label>Auth type<select value={connection.authType} onChange={event => setConnection({ ...connection, authType: event.target.value as Connection['authType'] })}>{['none', 'bearer', 'api-key-header', 'api-key-query', 'basic', 'ha-internal'].map(value => <option key={value}>{value}</option>)}</select></label>
        {connection.authType === 'api-key-header' && field('Auth header', connection.authHeaderName ?? '', authHeaderName => setConnection({ ...connection, authHeaderName }))}
        {connection.authType === 'api-key-query' && field('Auth query parameter', connection.authQueryParam ?? '', authQueryParam => setConnection({ ...connection, authQueryParam }))}
        {connection.authType === 'basic' && field('Username', connection.authUsername ?? '', authUsername => setConnection({ ...connection, authUsername }))}
        <label><input type="checkbox" checked={connection.allowPrivateNetwork} onChange={event => setConnection({ ...connection, allowPrivateNetwork: event.target.checked })}/> Allow private network</label>
        {field('Timeout (milliseconds)', String(connection.timeoutMs), value => setConnection({ ...connection, timeoutMs: Number(value) }), 'number')}
        {field('Maximum response (bytes)', String(connection.maxResponseBytes), value => setConnection({ ...connection, maxResponseBytes: Number(value) }), 'number')}
        <HttpValues label="Headers (JSON)" array value={connection.headers ?? []} onChange={headers => setConnection({ ...connection, headers })}/>
        <button type="button" onClick={saveConnection}>Save Connection</button><button type="button" onClick={() => void run(async () => { await broker(`connections/${connection.id}`, 'DELETE', { expectedRevision: revision || undefined }); setConnection(undefined); })}>Delete Connection</button>
        <SecretField saved={Boolean(connection.hasSecret)} onSave={secret => run(async () => { const value = await broker<{ hasSecret: boolean }>(`connections/${connection.id}/secret`, 'PUT', { secret, expectedRevision: revision || undefined }); setConnection({ ...connection, hasSecret: value.hasSecret }); }, true)}/>
      </div>}
    </section><section aria-label="Requests"><h4>Requests</h4>
      <button type="button" onClick={() => selectRequest(requestDraft(connection?.id ?? connections[0]?.id ?? 'demo-api'))}>New Request</button>
      {!requests.length && !status && <p>No requests yet.</p>}<ul>{requests.map(item => <li key={item.id}><button type="button" onClick={() => selectRequest(item)}>{item.name} · {item.method}</button></li>)}</ul>
      {request && <div className="w2-http-editor"><label>ID<input value={request.id} readOnly={requests.some(item => item.id === request.id)} onChange={event => selectRequest({ ...request, id: event.target.value }, false)}/></label>{field('Name', request.name, name => setRequest({ ...request, name }))}
        <label>Connection<select value={request.connectionId} onChange={event => setRequest({ ...request, connectionId: event.target.value })}>{[...new Set([request.connectionId, ...connections.map(item => item.id)])].map(id => <option key={id}>{id}</option>)}</select></label>
        <label>Method<select value={request.method} onChange={event => { const method = event.target.value as BrokerRequest['method']; setRequest({ ...request, method, access: method === 'GET' ? 'authenticated' : 'admin', allowWrite: false }); setConfirm(false); }}>{['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map(method => <option key={method}>{method}</option>)}</select></label>
        {field('Path template', request.pathTemplate, pathTemplate => setRequest({ ...request, pathTemplate }))}
        <HttpValues label="Parameters (JSON)" array value={request.params} onChange={params => setRequest({ ...request, params })}/>
        <HttpValues label="Query (JSON)" array value={request.queryTemplate} onChange={queryTemplate => setRequest({ ...request, queryTemplate })}/>
        <HttpValues label="Headers (JSON)" array value={request.headersTemplate} onChange={headersTemplate => setRequest({ ...request, headersTemplate })}/>
        <HttpValues label="Body template (JSON)" value={request.bodyTemplate} onChange={bodyTemplate => setRequest({ ...request, bodyTemplate })}/>
        <label>Response<select value={request.responseType} onChange={event => setRequest({ ...request, responseType: event.target.value as BrokerRequest['responseType'] })}>{['json', 'text', 'binary'].map(value => <option key={value}>{value}</option>)}</select></label>
        <label>Access<select value={request.access} onChange={event => setRequest({ ...request, access: event.target.value as BrokerRequest['access'] })}>{['authenticated', 'admin'].map(value => <option key={value}>{value}</option>)}</select></label>
        <label><input type="checkbox" checked={request.allowWrite} onChange={event => setRequest({ ...request, allowWrite: event.target.checked })}/> Allow writes</label>
        {field('Cache seconds', String(request.cacheSeconds), value => setRequest({ ...request, cacheSeconds: Number(value) }), 'number')}
        <button type="button" onClick={saveRequest}>Save Request</button><button type="button" disabled={deletingRequestId !== undefined} onClick={deleteRequest}>Delete Request</button>
        <h4>Test Request</h4><label>Parameters (JSON)<textarea value={params} onChange={event => { setParams(event.target.value); setConfirm(false); setTestError(''); }}/></label><label>Body (JSON)<textarea value={body} onChange={event => { setBody(event.target.value); setConfirm(false); setTestError(''); }}/></label>
        <label>Upload (256 KiB maximum)<input type="file" onChange={event => { const chosen = event.target.files?.[0]; if (!chosen) { setFile(undefined); return; } if (chosen.size > 262144) { setError('The upload is too large.'); return; } const reader = new FileReader(); reader.onload = () => setFile({ contentType: chosen.type, filename: chosen.name, base64: String(reader.result).split(',')[1] }); reader.readAsDataURL(chosen); }}/></label>
        {testError && <p role="alert" className="w2-error-text">{testError}</p>}
        <button type="button" disabled={deletingRequestId !== undefined} onClick={beginTest}>Run Test</button>
        {showCapture && <div role="status">{currentTest && <><p>{currentTest.data.status} · {currentTest.data.durationMs} ms · {currentTest.data.bytes} bytes</p>{currentTest.data.image ? <img alt="Test response" src={`data:${currentTest.data.image.mimeType};base64,${currentTest.data.image.base64}`}/> : <pre>{json(currentTest.data.body)}</pre>}</>}
          <button type="button" disabled={deletingRequestId !== undefined || currentTest?.data.body === undefined} onClick={() => capture('shape')}>Use as response shape</button>
          <button type="button" disabled={deletingRequestId !== undefined} onClick={() => capture('sample')}>Keep as sample</button></div>}
      </div>}
    </section></div>
    <AlertDialog.Root open={confirm} onOpenChange={setConfirm}><AlertDialog.Portal><AlertDialog.Backdrop className="w2-backdrop"/><AlertDialog.Viewport className="w2-dialog-viewport"><AlertDialog.Popup className="w2-scope w2-dialog w2-dialog-s">
      <header className="w2-dialog-head"><AlertDialog.Title>Confirm {request?.method} request?</AlertDialog.Title></header>
      <AlertDialog.Description className="w2-dialog-text">{request?.name} · {origin}</AlertDialog.Description>
      <footer className="w2-dialog-foot"><button type="button" onClick={() => setConfirm(false)}>Cancel</button><button type="button" className="w2-primary" disabled={deletingRequestId !== undefined} onClick={() => {
        setConfirm(false); const values = validateTest(); if (values) void testRequest(values, true);
      }}>Confirm {request?.method}</button></footer>
    </AlertDialog.Popup></AlertDialog.Viewport></AlertDialog.Portal></AlertDialog.Root>
  </div>;
}
