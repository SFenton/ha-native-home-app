import type { CompositionIssue } from './json';
import { httpReferenceURL, HTTP_REQUEST_CAPABILITY, REMOTE_IMAGE_CAPABILITY } from './http-request';
import type { CompositionDocument } from './schema';

/** Compiler guards shared by every typed HTTP reference host. */
export function httpDocumentIssues(document: CompositionDocument): { issues: CompositionIssue[]; capabilities: string[] } {
  const issues: CompositionIssue[] = [], capabilities = new Set<string>();
  const pipelines = new Set(document.dataSources.filter(source => source.kind === 'model' && source.model === 'pipeline@1').map(source => source.id));
  const issue = (code: CompositionIssue['code'], pointer: string) => issues.push({ code, pointer });
  const walk = (value: unknown, path: string): void => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach((entry, index) => walk(entry, `${path}/${index}`)); return; }
    const item = value as Record<string, unknown>;
    if (item.type === 'remote-image') {
      capabilities.add(REMOTE_IMAGE_CAPABILITY); capabilities.add(HTTP_REQUEST_CAPABILITY);
      if (item.action && (item.a11y as { element?: string } | undefined)?.element === 'hidden') issue('invalid_combination', `${path}/a11y/element`);
    }
    if (item.type === 'http-request' && typeof item.requestId === 'string') {
      capabilities.add(HTTP_REQUEST_CAPABILITY);
      for (const key of ['params', 'body']) if (item[key] !== undefined && httpReferenceURL(item[key])) issue('invalid_value', `${path}/${key}`);
      if (Array.isArray(item.refresh)) {
        for (const [index, id] of item.refresh.entries()) if (typeof id !== 'string' || !pipelines.has(id)) issue('invalid_reference', `${path}/refresh/${index}`);
        if (new Set(item.refresh).size !== item.refresh.length) issue('invalid_combination', `${path}/refresh`);
      }
    }
    if (item.type === 'literal') return;
    for (const [key, entry] of Object.entries(item)) if (key !== 'componentLibrary') walk(entry, `${path}/${key}`);
  };
  walk(document, '/document');
  document.componentLibrary?.forEach((entry, index) => {
    walk(entry.node, `/document/componentLibrary/${index}/node`);
    walk(entry.flows, `/document/componentLibrary/${index}/flows`);
    walk(entry.sources, `/document/componentLibrary/${index}/sources`);
  });
  return { issues, capabilities: [...capabilities] };
}
