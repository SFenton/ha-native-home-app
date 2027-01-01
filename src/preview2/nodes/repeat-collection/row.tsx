import { memo, useContext, useMemo } from 'react';
import type { Json } from '../../../shared/types';
import type { CompositionNode } from '../../../shared/composition/schema';
import { CopyContext } from '../../flow-records';
import { RenderCtx } from '../../render-context';
import { Children } from '../Children';

export const CollectionCell = memo(function CollectionCell({ child, row, index, copy, rowKey, section }: { child: CompositionNode; row: Json; index: number; copy?: boolean; rowKey?: string; section?: { key: string | number | boolean | null; count: number; index: number } }) {
  const base = useContext(RenderCtx)!;
  const scoped = useMemo(() => ({
    ...base, env: { ...base.env, item: row, index, section }, scope: { item: row, index, presentationId: base.presentationId, frameIndex: base.frameIndex }, previous: new Map<string, boolean>(), kept: new Map<string, unknown>(),
    run: (action: Parameters<typeof base.run>[0], control?: Json, scope?: Parameters<typeof base.run>[2], controlValues?: Record<string, Json>, sender?: string) => base.run(action, control, scope ?? { item: row, index, presentationId: base.presentationId, frameIndex: base.frameIndex }, controlValues, sender && rowKey ? `${sender}#${rowKey}` : sender),
    ...(base.dispatch ? { dispatch: (action: Parameters<NonNullable<typeof base.dispatch>>[0], control?: Json, scope?: Parameters<NonNullable<typeof base.dispatch>>[2], controlValues?: Record<string, Json>, done?: (ok: boolean) => void, sender?: string) => base.dispatch!(action, control, scope ?? { item: row, index, presentationId: base.presentationId, frameIndex: base.frameIndex }, controlValues, done, sender && rowKey ? `${sender}#${rowKey}` : sender) } : {}),
  }), [base, row, index, rowKey, section]);
  return <RenderCtx.Provider value={scoped}><CopyContext.Provider value={Boolean(copy)}><div className="sh-repeat-cell" data-cell-index={index}><Children nodes={[child]}/></div></CopyContext.Provider></RenderCtx.Provider>;
});
