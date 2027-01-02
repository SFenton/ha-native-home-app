import type { CompositionDocument } from './shared/composition/schema';

export type Extensions = NonNullable<CompositionDocument['extensions']>;
export type AuthoredRoute = Extensions['routes'][number];

/** The extensions block when a project first authors a link or media notification. */
export const emptyExtensions = (): Extensions => ({ type: 'native-extensions@1', watch: 'stub@1', routes: [], media: [] });

/** Every path and alias a document's routes already use, so a new alias never repeats one. */
export function usedPaths(routes: readonly AuthoredRoute[]): Set<string> {
  return new Set(routes.flatMap(route => [route.path, ...(route.aliases ?? [])]));
}

export interface RouteAliasImport { extensions: Extensions; added: string[]; skipped: string[]; }

/**
 * Adds supplied aliases to matching route paths, and default link prefixes when none are authored.
 * An alias that another route already uses is skipped and reported, never duplicated; the result is idempotent.
 */
export function importRouteAliases(extensions: Extensions, aliases: Readonly<Record<string, readonly string[]>>, defaultLinkPrefixes: readonly string[] = []): RouteAliasImport {
  const used = usedPaths(extensions.routes);
  const added: string[] = [], skipped: string[] = [];
  const routes = extensions.routes.map(route => {
    const wanted = aliases[route.path];
    if (!wanted) return route;
    const routeAliases = [...(route.aliases ?? [])];
    for (const alias of wanted) {
      if (routeAliases.includes(alias)) continue;
      if (used.has(alias) || routeAliases.length >= 8) { skipped.push(alias); continue; }
      routeAliases.push(alias); used.add(alias); added.push(alias);
    }
    return routeAliases.length ? { ...route, aliases: routeAliases } : route;
  });
  const linkPrefixes = extensions.linkPrefixes ?? (defaultLinkPrefixes.length ? [...defaultLinkPrefixes] : undefined);
  if (!extensions.linkPrefixes && linkPrefixes) added.push(...linkPrefixes.map(prefix => `link:${prefix}`));
  return { extensions: { ...extensions, routes, ...(linkPrefixes ? { linkPrefixes } : {}) }, added, skipped };
}

/** Splits a comma or line separated field into trimmed, non-empty, de-duplicated words. */
export function words(text: string): string[] {
  return [...new Set(text.split(/[,\n]/).map(word => word.trim()).filter(Boolean))];
}

/** Replaces one route, dropping optional fields that became empty so the document stays minimal. */
export function updateRoute(extensions: Extensions, index: number, change: Partial<AuthoredRoute>): Extensions {
  const routes = extensions.routes.map((route, offset) => {
    if (offset !== index) return route;
    const next: Record<string, unknown> = { ...route, ...change };
    for (const key of ['aliases', 'keywords'] as const) {
      const value = next[key];
      if (Array.isArray(value) && value.length === 0) delete next[key];
    }
    if (next.siri === false) delete next.siri;
    return next as AuthoredRoute;
  });
  return { ...extensions, routes };
}
