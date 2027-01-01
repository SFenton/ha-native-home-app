import type { Express } from 'express';
import { z } from 'zod/v4';
import { command, type Transport } from './ha-publication';
import { pictureType } from './ha';
import { HttpError } from './store';

const id = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/);
const revision = z.number().int().nonnegative();
const header = z.strictObject({ name: z.string().min(1).max(128), hasValue: z.literal(true) });
const writeHeader = z.strictObject({ name: z.string().min(1).max(128), value: z.string().max(4096).optional() });
const baseConnection = {
  id, name: z.string().min(1).max(80), baseUrl: z.string().max(2048).nullable(),
  authType: z.enum(['none', 'bearer', 'api-key-header', 'api-key-query', 'basic', 'ha-internal']),
  authHeaderName: z.string().nullable().optional(), authQueryParam: z.string().nullable().optional(), authUsername: z.string().nullable().optional(),
  allowPrivateNetwork: z.boolean(), timeoutMs: z.number().int().min(1000).max(30000), maxResponseBytes: z.number().int().min(1024).max(8388608),
};
const connection = z.strictObject({ ...baseConnection, headers: z.array(header).max(16), hasSecret: z.boolean() });
const writeConnection = z.strictObject({ ...baseConnection, headers: z.array(writeHeader).max(16).optional() });
const param = z.strictObject({ name: z.string().regex(/^[a-z][A-Za-z0-9_]{0,63}$/), type: z.enum(['string', 'integer', 'number', 'boolean', 'path', 'json']),
  required: z.boolean(), maxLength: z.number().int().positive().optional(), enum: z.array(z.string()).max(32).optional(), min: z.number().optional(), max: z.number().optional() });
const pair = z.strictObject({ name: z.string().min(1).max(128), value: z.string().max(4096) });
const bodyTemplate = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('none') }), z.strictObject({ type: z.literal('json'), value: z.json() }),
  z.strictObject({ type: z.literal('form'), fields: z.array(pair).max(32) }),
  z.strictObject({ type: z.literal('client-json'), maxBytes: z.number().int().min(1).max(262144).default(262144) }),
  z.strictObject({ type: z.literal('upload'), encoding: z.enum(['multipart', 'binary']), fileField: z.string().optional(), fields: z.array(pair).max(32).optional(),
    contentTypes: z.array(z.string()).min(1).max(16), maxBytes: z.number().int().min(1).max(15728640).default(15728640) }),
]);
const request = z.strictObject({ id, connectionId: id, name: z.string().min(1).max(80), method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
  params: z.array(param).max(16), pathTemplate: z.string().max(2048), queryTemplate: z.array(pair).max(32), headersTemplate: z.array(pair).max(16),
  bodyTemplate, responseType: z.enum(['json', 'text', 'binary']), access: z.enum(['authenticated', 'admin']), allowWrite: z.boolean(), cacheSeconds: z.number().int().min(0).max(86400) });
const listedRequest = request.extend({ published: z.boolean() });
const image = z.strictObject({ mimeType: z.string(), base64: z.string().max(2800000) }).superRefine((value, context) => {
  const bytes = Buffer.from(value.base64, 'base64');
  if (bytes.length > 2 * 1024 * 1024 || bytes.toString('base64') !== value.base64 || pictureType(bytes) !== value.mimeType) context.addIssue({ code: 'custom', message: 'Invalid image' });
});
const result = z.strictObject({ ok: z.boolean(), status: z.number().int(), durationMs: z.number().nonnegative(), contentType: z.string().nullable(),
  bytes: z.number().int().nonnegative(), body: z.json().optional(), image: image.optional() });
const file = z.strictObject({ contentType: z.string().max(128), filename: z.string().max(255).optional(), base64: z.string().max(350000) }).refine(value => {
  const bytes = Buffer.from(value.base64, 'base64'); return bytes.length <= 262144 && bytes.toString('base64') === value.base64;
});
const expected = { expectedRevision: revision.optional() };
const noStore = 'no-store';
const errors: Record<string, [number, string]> = {
  invalid_format: [400, 'The request is not valid.'], invalid_param: [400, 'A request parameter is not valid.'], invalid_params: [400, 'A request parameter is not valid.'],
  body_invalid: [400, 'The request body is not valid.'], write_not_allowed: [400, 'This request does not allow writes.'], confirm_write_required: [400, 'Confirm this write before running it.'],
  forbidden: [403, 'An administrator is required.'], unauthorized: [403, 'An administrator is required.'],
  not_found: [404, 'That connection or request was not found.'], request_unavailable: [404, 'That request is not available.'],
  conflict: [409, 'This changed elsewhere. Reload before saving.'], in_use: [409, 'This connection is still used by requests.'],
  response_too_large: [413, 'The upstream response is too large.'], upload_too_large: [413, 'The upload is too large.'],
  unsupported_media_type: [415, 'That content type is not supported.'], rate_limited: [429, 'Too many requests. Try again shortly.'],
  upstream_status: [502, 'The upstream service did not accept the request.'], upstream_unreachable: [502, 'The upstream service could not be reached.'],
  address_blocked: [502, 'The upstream address is blocked.'], insecure_transport: [502, 'The upstream transport is not secure.'],
  redirect_blocked: [502, 'The upstream redirect is not allowed.'], unsupported_content: [502, 'The upstream content is not supported.'],
  secret_required: [502, 'Set a secret for this connection first.'], storage_unavailable: [503, 'The broker storage is unavailable.'],
  broker_unavailable: [503, 'The broker is unavailable. Install fenton_home 1.5.0 or newer.'], unknown_command: [503, 'The broker is unavailable. Install fenton_home 1.5.0 or newer.'],
  upstream_timeout: [504, 'The upstream service did not answer in time.'],
};
export function mapBrokerError(_command: string, code: unknown): HttpError {
  const reason = typeof code === 'string' && Object.hasOwn(errors, code) ? code : 'broker_unavailable';
  const [status, message] = errors[reason];
  return new HttpError(status, message, { reason });
}
function validate<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new HttpError(502, 'Home Assistant returned an unreadable broker response.', { reason: 'invalid_format' });
  return parsed.data;
}
export const brokerRequest = request;
export const brokerConnection = connection;
export function registerHttpConnections(app: Express, transport: Transport) {
  const send = (name: string, payload: Record<string, unknown>, signal: AbortSignal) =>
    command(transport, name, payload, signal, `fenton_home/${name}`, mapBrokerError);
  const list = z.strictObject({ revision, connections: z.array(connection).max(64) });
  const put = z.strictObject({ revision, connection, secretCleared: z.boolean() });
  const deleted = z.strictObject({ revision, deletedRequestIds: z.array(id).max(256) });
  const secret = z.strictObject({ id, hasSecret: z.boolean(), revision });
  const requests = z.strictObject({ revision, requests: z.array(listedRequest).max(256) });
  const requestPut = z.strictObject({ revision, request });
  const requestDelete = z.strictObject({ revision, wasPublished: z.boolean() });
  const signal = (res: import('express').Response) => { const controller = new AbortController(); res.once('close', () => { if (!res.writableEnded) controller.abort(); }); return controller.signal; };
  app.use('/native/api/http', (_req, res, next) => { res.set('Cache-Control', noStore); next(); });
  app.get('/native/api/http/connections', async (_req, res) => { res.json(validate(list, await send('connections/list', {}, signal(res)))); });
  app.put('/native/api/http/connections/:id', async (req, res) => {
    const body = z.strictObject({ connection: writeConnection, ...expected }).parse(req.body);
    if (body.connection.id !== req.params.id) throw new HttpError(400, 'The connection ID does not match the path.', { reason: 'invalid_format' });
    res.json(validate(put, await send('connections/put', body, signal(res))));
  });
  app.delete('/native/api/http/connections/:id', async (req, res) => {
    const body = z.strictObject({ cascade: z.boolean().optional(), ...expected }).parse(req.body ?? {});
    res.json(validate(deleted, await send('connections/delete', { connectionId: req.params.id, ...body }, signal(res))));
  });
  app.put('/native/api/http/connections/:id/secret', async (req, res) => {
    const body = z.strictObject({ secret: z.string().max(4096).nullable(), ...expected }).parse(req.body);
    res.json(validate(secret, await send('connections/secret_set', { connectionId: req.params.id, ...body }, signal(res))));
  });
  app.get('/native/api/http/requests', async (req, res) => {
    const query = z.strictObject({ connectionId: id.optional() }).parse(req.query);
    res.json(validate(requests, await send('requests/list', query, signal(res))));
  });
  app.put('/native/api/http/requests/:id', async (req, res) => {
    const body = z.strictObject({ request, ...expected }).parse(req.body);
    if (body.request.id !== req.params.id) throw new HttpError(400, 'The request ID does not match the path.', { reason: 'invalid_format' });
    res.json(validate(requestPut, await send('requests/put', body, signal(res))));
  });
  app.delete('/native/api/http/requests/:id', async (req, res) => {
    const body = z.strictObject(expected).parse(req.body ?? {});
    res.json(validate(requestDelete, await send('requests/delete', { requestId: req.params.id, ...body }, signal(res))));
  });
  app.post('/native/api/http/requests/:id/test', async (req, res) => {
    const body = z.strictObject({ params: z.record(z.string(), z.json()).optional(), body: z.json().optional(), confirmWrite: z.boolean().optional(), file: file.optional() }).parse(req.body ?? {});
    res.json(validate(result, await send('request/test', { requestId: req.params.id, ...body }, signal(res))));
  });
}
export const brokerResult = result;
