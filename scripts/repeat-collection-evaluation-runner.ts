import type { Json } from '../src/shared/types';
import type { RepeatProps } from '../src/shared/composition/schema';
import { evaluateRepeatCollection } from '../src/shared/composition/repeat-collection-evaluate';
export interface RepeatEvaluationCase { name: string; props: RepeatProps; rows: Json[]; expected: unknown }
export function runRepeatEvaluation(entry: RepeatEvaluationCase) { return evaluateRepeatCollection(entry.props, entry.rows, { read: () => ({ status: 'unavailable' }) }); }
