import type { StateWordKey, StateWords } from '../../shared/composition/state-words';
import { stateWordKeys, wordKeysFor } from '../../shared/composition/state-words';

export const wordLabels: Record<StateWordKey, string> = { on: 'When On', off: 'When Off', unavailable: 'When Unavailable', count: 'Count Text', level: 'Level Text' };
export const wordDefaults: Record<StateWordKey, string> = { on: 'On', off: 'Off', unavailable: 'Unavailable', count: '{count} On', level: '{value}%' };
const tokenOf: Partial<Record<StateWordKey, string>> = { count: '{count}', level: '{value}' };

export function wordRowsFor(type: string): StateWordKey[] {
  return type === 'custom-light-control' ? stateWordKeys.filter(key => (wordKeysFor['custom-light-control'] as readonly StateWordKey[]).includes(key)) : [];
}

export const wordsSummary = (words: StateWords | undefined): string => {
  const changed = stateWordKeys.filter(key => words?.[key] !== undefined).length;
  return changed ? `${changed} Changed` : 'Default';
};

export function wordLine(key: StateWordKey, word: string | undefined): { text: string; tone: 'note' | 'warn' } | undefined {
  const token = tokenOf[key];
  if (word !== undefined && token && !word.includes(token)) return { tone: 'warn', text: key === 'count' ? 'Count Text has no {count}, so every room would read the same.' : 'Level Text has no {value}.' };
  if (key === 'count') return { tone: 'note', text: `Shows “${(word ?? wordDefaults.count).split('{count}').join('2')}”.` };
  if (key === 'level') return { tone: 'note', text: 'Shows 1% to 100% on a light that dims.' };
  return undefined;
}
