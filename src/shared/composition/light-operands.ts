import type { Operand, Predicate } from './expression';
import { literal } from './templates/parts';

const state = (value: string, sourceId = 'src-entity'): Predicate => ({ type: 'state', sourceId, path: ['state'], in: [value] });
const read = (sourceId: string, path: string[]): Operand => ({ type: 'read', from: { type: 'source', sourceId, path }, as: 'number', missing: 'unavailable' });
const brightness = (sourceId = 'src-entity') => read(sourceId, ['attributes', 'brightness']);
const modes = ['brightness', 'color_temp', 'hs', 'xy', 'rgb', 'rgbw', 'rgbww'] as const;
const includes = (mode: string, sourceId = 'src-entity'): Predicate => ({ type: 'compare', op: 'eq', left: { type: 'list-includes', from: { type: 'source', sourceId, path: ['attributes', 'supported_color_modes'] }, value: literal(mode) }, right: literal(true) });
const above = (sourceId = 'src-entity'): Predicate => ({ type: 'compare', op: 'above', left: brightness(sourceId), right: literal(-1) });
export const lightDimmable = (sourceId = 'src-entity'): Predicate => ({ type: 'all', of: [{ type: 'any', of: modes.map(mode => includes(mode, sourceId)) }, above(sourceId)] });
export const lightSwipeEnabled = (sourceId = 'src-entity') => ({ condition: { type: 'any' as const, of: [...modes.map(mode => includes(mode, sourceId)), above(sourceId)] }, whenUnknown: 'disabled' as const });
const rounded = (sourceId = 'src-entity'): Operand => ({ type: 'math', op: 'round', args: [{ type: 'math', op: 'divide', args: [{ type: 'math', op: 'multiply', args: [brightness(sourceId), literal(100)] }, literal(255)] }] });
export const lightSwipeValue = (sourceId = 'src-entity'): Operand => ({ type: 'choose', cases: [
  { when: state('off', sourceId), then: literal(0) },
  { when: { type: 'all', of: [state('on', sourceId), lightDimmable(sourceId)] }, then: rounded(sourceId) },
  { when: state('on', sourceId), then: literal(100) },
], otherwise: brightness(sourceId) });
export const lightSubtitle = (sourceId = 'src-entity'): Operand => ({ type: 'choose', cases: [
  { when: state('off', sourceId), then: literal('Off') },
  { when: { type: 'all', of: [state('on', sourceId), lightDimmable(sourceId)] }, then: { type: 'format', pattern: '{value}%', args: { value: rounded(sourceId) } } },
  { when: state('on', sourceId), then: literal('On') },
], otherwise: literal('Unavailable') });
