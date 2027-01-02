import { z } from 'zod/v4';
import { text } from './slots';

/** Retired tile words stay parseable for helpers; no current node exposes a words field. */
const object = z.strictObject;
const title = text(240);
export const stateWordsSchema = object({ on: title.optional(), off: title.optional(), unavailable: title.optional(), count: text(80).optional() });
export type StateWords = z.infer<typeof stateWordsSchema>;
export type StateWordKey = keyof StateWords;
export const stateWordKeys: readonly StateWordKey[] = ['on', 'off', 'unavailable', 'count'];
export const wordKeysFor = {} as const satisfies Record<string, readonly StateWordKey[]>;
const required: Partial<Record<StateWordKey, string>> = { count: '{count}' };
const tokens = (word: string): string[] => word.match(/\{[^}]*\}/g) ?? [];
export interface WordProblem { code: 'invalid_value' | 'invalid_combination'; at: string }
export function wordProblems(words: StateWords, allowed: readonly StateWordKey[]): WordProblem[] {
  const found: WordProblem[] = [];
  for (const key of stateWordKeys) {
    const word = words[key];
    if (word === undefined) continue;
    if (!allowed.includes(key)) { found.push({ code: 'invalid_combination', at: `/${key}` }); continue; }
    const need = required[key], present = tokens(word);
    if (need ? !present.includes(need) || present.some(token => token !== need) : present.length > 0) found.push({ code: 'invalid_value', at: `/${key}` });
    else if (/[{}]/.test(word.split(need ?? '\0').join(''))) found.push({ code: 'invalid_value', at: `/${key}` });
  }
  return found;
}
