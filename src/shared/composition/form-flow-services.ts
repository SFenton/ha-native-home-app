/** Domains whose services may change Home Assistant even when they declare a response. Studio never calls them from preview. */
export const REFUSED_DOMAINS: ReadonlySet<string> = new Set([
  'conversation', 'homeassistant', 'script', 'shell_command', 'rest_command', 'hassio',
]);
