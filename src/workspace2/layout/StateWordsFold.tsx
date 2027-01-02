import type { StateWordKey, StateWords } from '../../shared/composition/state-words';
import { stateWordKeys } from '../../shared/composition/state-words';

export const wordLabels: Record<StateWordKey, string> = { on: 'When On', off: 'When Off', unavailable: 'When Unavailable', count: 'Count Text' };
export const wordDefaults: Record<StateWordKey, string> = { on: 'On', off: 'Off', unavailable: 'Unavailable', count: '{count} On' };
export const wordsTileOf = (_type: string | undefined, _projection?: string): undefined => undefined;
export const wordRowsFor = (_type: string): StateWordKey[] => [];
export const wordsSummary = (words: StateWords | undefined): string => {
  const changed = stateWordKeys.filter(key => words?.[key] !== undefined).length;
  return changed ? `${changed} Changed` : 'Default';
};
export function wordLine(key: StateWordKey, word: string | undefined): { text: string; tone: 'note' | 'warn' } | undefined {
  if (key !== 'count') return undefined;
  if (word !== undefined && !word.includes('{count}')) return { tone: 'warn', text: 'Count Text has no {count}, so every room would read the same.' };
  return { tone: 'note', text: `Shows “${(word ?? wordDefaults.count).split('{count}').join('2')}”.` };
}
export function StateWordsFold(): null { return null; }
