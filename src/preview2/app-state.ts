import type { CompositionDocument } from '../shared/composition/schema';
import type { Clock } from '../shared/composition/pipeline/dates';
import type { Json } from '../shared/types';
import type { PreviewWindow } from './windows';
import type { PageVisits } from '../shared/composition/page-visits';
import { wallClock } from './clock';

type Source = CompositionDocument['dataSources'][number];
export function appState(source: Source, window: PreviewWindow | undefined, clock: Clock | undefined, visits: PageVisits | undefined, path: readonly string[], key?: string): Json | undefined {
  if (source.kind !== 'model' || source.model !== 'app-state@1') return undefined;
  const topic = source.inputs.topic;
  if (topic === 'page-visits') return path.length === 1 && path[0] === 'phase' && key === undefined ? visits === undefined ? 'loading' : 'ready' : path.length === 1 && path[0] === 'lastVisitedAt' && key !== undefined ? visits?.[key] : undefined;
  if (key !== undefined || path.length !== 1) return undefined;
  if (path[0] === 'phase') return 'ready';
  if (topic === 'window') {
    if (!window) return undefined;
    return ({ width: window.width, height: window.height, widthClass: window.width >= 600 ? 'regular' : 'compact', heightClass: window.height >= 600 ? 'regular' : 'compact', orientation: window.width > window.height ? 'landscape' : 'portrait' } as Record<string, Json>)[path[0]];
  }
  if (topic === 'clock') {
    const now = clock ?? wallClock();
    const date = new Date(`${now.now}Z`);
    const hour = Number(now.now.slice(11, 13)), minute = Number(now.now.slice(14, 16));
    return ({ hour, minute, weekday: date.getUTCDay() || 7, minuteOfDay: hour * 60 + minute, today: now.now.slice(0, 10) } as Record<string, Json>)[path[0]];
  }
  if (topic === 'os') return ({ major: 26, supportsAlternateIcons: true, reduceMotion: false, reduceTransparency: false, canSendMail: true } as Record<string, Json>)[path[0]];
  if (topic === 'notifications') return ({ permission: 'authorized', timeSensitive: 'enabled' } as Record<string, Json>)[path[0]];
  return ({ showCountOnIcon: false, notificationBannerDismissed: false } as Record<string, Json>)[path[0]];
}
