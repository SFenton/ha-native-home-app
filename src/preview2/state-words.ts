import type { StateWords } from '../shared/composition/state-words';

/**
 * Where the sim says a tile's own words (`sh.state-words@1`): an authored word replaces the app's, an absent one leaves it. Pure, so the nodes and their tests
 * share one answer. The defaults are production's words (`RoomOverview.lightSubtitle`, `BrightnessTile.status`).
 */
/** `{count}` or `{value}` replaced by the number. */
const put = (pattern: string, token: string, value: number) => pattern.split(token).join(String(value));

/** What a room overview's source gave: the projection, its format, the phase and the counts. */
export interface OverviewFacts { projection?: unknown; format?: unknown; phase?: unknown; count?: unknown; total?: unknown; hasAggregate?: boolean }
/**
 * The line of a room overview tile: its words for the states it can say (the lights room, the unavailable word of the others), else `line`,
 * the source's own text. The room and detail formats are production's sentences; a summary or item format keeps its labels.
 */
export function overviewLine(words: StateWords | undefined, facts: OverviewFacts, line: string): string {
  if (!words) return line;
  if (facts.phase === 'unavailable') return words.unavailable ?? line;
  if (facts.format !== 'room' && facts.format !== 'detail') return line;
  const count = typeof facts.count === 'number' ? facts.count : undefined, total = typeof facts.total === 'number' ? facts.total : undefined;
  if (facts.projection === 'lights' && count !== undefined) {
    if (count === 0) return facts.hasAggregate ? line : words.off ?? line;
    return total === 1 ? words.on ?? line : words.count ? put(words.count, '{count}', count) : line;
  }
  return line;
}
