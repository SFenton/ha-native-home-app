import type { Json } from '../../types';
import { valueAt } from './operands';
import type { PipelineInputs } from './schema';
import { numberText } from './text';

export const rowKey = (identity: unknown): string | undefined => typeof identity === 'string' ? `s:${identity.normalize('NFC')}` : typeof identity === 'number' && Number.isFinite(identity) ? `n:${numberText(identity)}` : typeof identity === 'boolean' ? `b:${identity}` : undefined;

export type PageCursor = string | number;
export interface PageState { records: Json[]; cursor?: PageCursor; seen: PageCursor[]; pages: number; next?: 'ready' | 'loading' | 'error'; truncated?: boolean; emptyPages?: number; auto?: boolean; error?: string }
export const emptyPage = (): PageState => ({ records: [], seen: [], pages: 0 });
export function mergePage(state: PageState, inputs: PipelineInputs, response: Json, records: Json[]): PageState {
  const paging = inputs.request.type === 'service-response' ? inputs.request.paging : undefined;
  if (!paging) return { ...state, records };
  const raw = valueAt(response, paging.nextCursor);
  const cursor = typeof raw === 'string' && raw.length > 0 && raw.length <= 2000 || typeof raw === 'number' && Number.isFinite(raw) ? raw : undefined;
  if (raw !== null && raw !== undefined && raw !== '' && cursor === undefined) throw new Error('The next cursor is invalid.');
  if (cursor !== undefined && state.seen.includes(cursor)) throw new Error('The next cursor was already used.');
  const more = paging.hasMore ? valueAt(response, paging.hasMore) : undefined;
  if (more !== undefined && more !== null && typeof more !== 'boolean') throw new Error('The next-page flag is invalid.');
  if (more === true && cursor === undefined) throw new Error('There is no next cursor.');
  const hasMore = cursor !== undefined && more !== false;
  const all = [...state.records];
  const key = (item: Json): string | undefined => {
    const identity = inputs.output.kind === 'rows' ? item && typeof item === 'object' && !Array.isArray(item) ? item.id : undefined : paging.identity ? valueAt(item, paging.identity) : undefined;
    return rowKey(identity);
  };
  if (inputs.output.kind === 'records' && !paging.identity) throw new Error('Records paging needs an identity.');
  const positions = new Map<string, number>();
  all.forEach((item, at) => { const id = key(item); if (id !== undefined && !positions.has(id)) positions.set(id, at); });
  for (const record of records) {
    const id = key(record);
    if (id === undefined) throw new Error('A page record has no identity.');
    const at = positions.get(id);
    if (at !== undefined) all[at] = record; else { positions.set(id, all.length); all.push(record); }
  }
  const maximum = paging.maximumItems ?? 200, pages = state.pages + 1, maxPages = paging.maxPages ?? 10;
  const emptyPages = records.length ? 0 : (state.emptyPages ?? 0) + 1;
  return { records: all.slice(0, maximum), seen: cursor === undefined ? state.seen : [...state.seen, cursor], cursor, pages, next: hasMore && all.length < maximum && pages < maxPages ? 'ready' : undefined, truncated: all.length > maximum || hasMore && pages >= maxPages, emptyPages, auto: emptyPages < 3 };
}
