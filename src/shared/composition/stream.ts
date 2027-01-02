import { z } from 'zod/v4';
import { identifierSchema } from '../validation';
import { httpRequestRef } from './http-request';
import { httpReferenceURL } from './http-request';

const object = z.strictObject;
const entity = (domain: RegExp) => object({ type: z.literal('literal'), value: z.string().max(160).regex(domain) });
export const cameraEntity = entity(/^camera\.[a-z0-9_]+$/);
export const pictureEntity = entity(/^(camera|image|media_player)\.[a-z0-9_]+$/);
export const haPath = z.string().max(240).regex(/^\/api\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_.-]+)*$/);
const streamUrl = z.string().max(2000);
const streamName = z.string().regex(/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,159}$/);
export const streamTransportSchema = z.discriminatedUnion('type', [
  object({ type: z.literal('webrtc'), signalling: z.enum(['go2rtc', 'whep']), path: haPath.optional(), url: streamUrl.optional(), stream: streamName.optional() }),
  object({ type: z.literal('rtsp'), url: streamUrl, gateway: object({ path: haPath.optional(), url: streamUrl.optional() }).optional() }),
  object({ type: z.literal('hls'), url: streamUrl.optional() }),
  object({ type: z.literal('mjpeg'), path: haPath.optional(), url: streamUrl.optional() }),
]);
export const streamPosterSchema = z.discriminatedUnion('type', [
  object({ type: z.literal('entity-picture'), entityId: pictureEntity }), httpRequestRef,
]);
export const streamSourceSchema = object({
  id: identifierSchema, kind: z.literal('model'), model: z.literal('stream@1'),
  inputs: object({
    entityId: cameraEntity.optional(), transports: z.array(streamTransportSchema).max(4),
    aspectRatio: z.number().min(0.25).max(8).optional(), poster: streamPosterSchema.optional(),
    snapshotRefreshSeconds: z.number().int().min(2).max(3600).optional(),
  }),
});
export const playerActionSchema = object({ type: z.literal('player'), sourceId: identifierSchema, command: z.enum(['mute', 'unmute', 'save-frame', 'start-pip', 'stop-pip', 'retry']) });
export type PlayerAction = z.infer<typeof playerActionSchema>;
export const validHAPath = (value: string) => /^\/api\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(value)
  && !value.split('/').some(part => part === '.' || part === '..')
  && !/^\/api\/(?:services|events|states|webhook)(?:\/|$)/.test(value);
export function validStreamURL(value: string, rtsp = false): boolean {
  if (value.length > 2000 || /[?#@\\\s\x00-\x1f\x7f]/.test(value) || /[^\x21-\x7e]/.test(value)) return false;
  const prefix = rtsp ? /^(?:rtsp|rtsps):\/\// : /^https:\/\//;
  if (!prefix.test(value)) return false;
  const rest = value.replace(prefix, '');
  const match = /^([A-Za-z0-9.-]+|\[[0-9A-Fa-f:.]+\])(?::([0-9]{1,5}))?(?:\/[A-Za-z0-9._~!$&'()*+,;=:%/-]*)?$/.exec(rest);
  if (!match || (match[2] && (+match[2] < 1 || +match[2] > 65535))) return false;
  const host = match[1];
  if (host.startsWith('[')) return host.includes(':') && host.length > 3;
  if (host.length > 253 || host.endsWith('.') || host.split('.').some(label => !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label))) return false;
  return true;
}
export function streamIssues(source: z.infer<typeof streamSourceSchema>, path: string, siblingIds: string[] = []): { code: 'invalid_value' | 'invalid_combination' | 'missing_required' | 'invalid_reference'; pointer: string }[] {
  const issues: { code: 'invalid_value' | 'invalid_combination' | 'missing_required' | 'invalid_reference'; pointer: string }[] = [];
  const add = (code: typeof issues[number]['code'], at: string) => issues.push({ code, pointer: `${path}/${at}` });
  const endpoint = (value: string | undefined, at: string, rtsp = false) => { if (value !== undefined && !validStreamURL(value, rtsp)) add('invalid_value', at); };
  const local = (value: string | undefined, at: string) => { if (value !== undefined && !validHAPath(value)) add('invalid_value', at); };
  const inputs = source.inputs;
  if (inputs.entityId && !/^camera\.[a-z0-9_]+$/.test(inputs.entityId.value)) add('invalid_value', 'inputs/entityId/value');
  if (!inputs.transports.length && !inputs.entityId && !inputs.poster) add('missing_required', 'inputs/transports');
  const seen = new Set<string>();
  inputs.transports.forEach((transport, index) => {
    const at = `inputs/transports/${index}`;
    const key = JSON.stringify(Object.entries(transport).sort(([a], [b]) => a.localeCompare(b)));
    if (seen.has(key)) add('invalid_combination', at); seen.add(key);
    if ('path' in transport) local(transport.path, `${at}/path`);
    if ('url' in transport) endpoint(transport.url, `${at}/url`, transport.type === 'rtsp');
    if (transport.type === 'webrtc') {
      if ((transport.path !== undefined) === (transport.url !== undefined)) add('invalid_combination', at);
      if (transport.signalling === 'go2rtc' && !transport.stream) add('missing_required', `${at}/stream`);
      if (transport.signalling === 'whep' && transport.stream !== undefined) add('invalid_combination', `${at}/stream`);
    } else if (transport.type === 'rtsp' && transport.gateway) {
      if ((transport.gateway.path !== undefined) === (transport.gateway.url !== undefined)) add('invalid_combination', `${at}/gateway`);
      local(transport.gateway.path, `${at}/gateway/path`); endpoint(transport.gateway.url, `${at}/gateway/url`);
    } else if (transport.type === 'mjpeg') {
      if (transport.path !== undefined && transport.url !== undefined) add('invalid_combination', at);
      if (transport.path === undefined && transport.url === undefined && !inputs.entityId) add('missing_required', 'inputs/entityId');
    } else if (transport.type === 'hls' && transport.url === undefined && !inputs.entityId) add('missing_required', 'inputs/entityId');
  });
  if (inputs.poster?.type === 'http-request') {
    for (const [key, value] of Object.entries(inputs.poster.params)) {
      const at = `inputs/poster/params/${key}`;
      if (httpReferenceURL(value)) add('invalid_value', at);
      const walk = (node: unknown) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        const record = node as Record<string, unknown>;
        if (['item', 'index', 'control'].includes(String(record.type))) add('invalid_combination', at);
        if (record.type === 'read' && record.from && typeof record.from === 'object') {
          const from = record.from as { type?: string; sourceId?: string };
          if (from.type === 'source' && (from.sourceId === source.id || siblingIds.includes(from.sourceId ?? ''))) add('invalid_reference', at);
        }
        Object.values(record).forEach(walk);
      };
      walk(value);
    }
  }
  return issues;
}
