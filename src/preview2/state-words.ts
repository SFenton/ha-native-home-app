import type { StateWords } from '../shared/composition/state-words';

/**
 * Where the sim says a tile's own words (`sh.state-words@1`): an authored word replaces the app's, an absent one leaves it. Pure, so the nodes and their tests
 * share one answer. The defaults are production's words (`RoomOverview.lightSubtitle`, `BrightnessTile.status`).
 */
/** `{count}` or `{value}` replaced by the number. */
const put = (pattern: string, token: string, value: number) => pattern.split(token).join(String(value));

/** A light's line on a light group tile or a brightness tile: Unavailable, Off, the level, or On for a light that does not dim. */
export function lightLine(words: StateWords | undefined, state: { dead: boolean; on: boolean; percent: number; dims: boolean }): string {
  if (state.dead) return words?.unavailable ?? 'Unavailable';
  if (!state.on) return words?.off ?? 'Off';
  return state.dims ? put(words?.level ?? '{value}%', '{value}', state.percent) : words?.on ?? 'On';
}
