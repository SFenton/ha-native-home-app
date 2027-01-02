import { ChevronLeft } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { CompositionDocument } from '../shared/composition/schema';
import { CloseButton } from './Chrome';
import { PageBody } from './PageView';
import { RenderCtx, useRender, type FormFlowChrome } from './render-context';
import { useIsSelected } from './selection-store';
import type { SheetFrame } from './sheet-frame';
import { sheetAppearance } from './sheet-appearance';
import { sheetReachesBottom } from './tab-dock';
import { SceneGround } from './SceneGround';
import { useOperand } from './nodes/shared';
import type { Json } from '../shared/types';
import { createEnvironment } from './projections';

type Modal = CompositionDocument['modals'][number];
type Page = CompositionDocument['pages'][number] | NonNullable<CompositionDocument['levels']>[number] | Modal;

function FlowCancelButton({ onClose }: { onClose: () => void }) {
  const { mode } = useRender();
  return <button type="button" className="sh-flow-cancel" onClick={() => { if (mode === 'use') onClose(); }}>Cancel</button>;
}

/** Props of {@link SheetView}. */
export interface SheetViewProps {
  modal: Modal;
  /** Where the window puts the sheet ({@link sheetFrame}). */
  frame: SheetFrame;
  arguments?: Readonly<Record<string, Json>>;
  presentationId?: number;
  frameIndex?: number;
  /** A page (or, with `levels[]`, a level) pushed inside the sheet, drawn in place of the modal's own components. */
  page?: Page;
  pushedKind?: 'modal' | 'level';
  /** A level shows Close at every depth beside Back (a level stays in its sheet with Back and Close); neither is ever hidden. */
  closeAlways?: boolean;
  /** A level no sheet opens, drawn in a sheet of its own: no modal stands behind it, so the sheet's own selection is the level on show. */
  alone?: boolean;
  /** Whether a level is pushed beneath the one on show, so Back has somewhere to go. A level drawn alone has none until it pushes another. */
  back?: boolean;
  /** The title of the surface Back returns to: the sheet, or the level beneath. Back is live in Edit as well as in Use; Close is not. */
  backTo?: string;
  /** The folded Duo: Back and Close sit in the rail on the camera's centre line, below its keep-clear region, and the bar holds the title alone. */
  rail?: { centre: number; top: number; side: 'leading' | 'trailing'; back: boolean };
  /** Only the top sheet takes input. */
  top: boolean;
  onClose: () => void;
  onBack: () => void;
}
/**
 * A sheet drawn presented: a ground that follows the Studio's Appearance setting, or the browser's when that follows the system (dark when the sheet asks for it, {@link sheetAppearance}), the grabber, an
 * inline title with a back button when a page is pushed and the circle close button trailing. `Fitted` sizes to its content up
 * to the large height; `Full` fills it. A full-screen sheet covers the whole window. The frame says where it sits: full-width
 * bottom card, the Duo's leading half, or a centred form or page sheet.
 */
export function SheetView({ modal, frame, arguments: args, presentationId, frameIndex, page, pushedKind, closeAlways, alone, back, backTo, rail, top, onClose, onBack }: SheetViewProps) {
  const ctx = useRender();
  const [flowChrome, setFlowChrome] = useState<FormFlowChrome>();
  const registerFlow = useCallback((chrome: FormFlowChrome) => {
    setFlowChrome(chrome);
    return () => setFlowChrome(current => current === chrome ? undefined : current);
  }, []);
  const sheetContext = useMemo(() => ({ ...ctx, env: createEnvironment({ dataSources: ctx.sources ?? [], localState: ctx.localState }, ctx.house, ctx.overlay, undefined, ctx.env.clock, args), surface: 'sheet' as const, presentationId, frameIndex, formFlowHost: { register: registerFlow } }), [ctx, registerFlow, args, presentationId, frameIndex]);
  const closeSheet = useCallback(() => flowChrome ? flowChrome.close(onClose) : onClose(), [flowChrome, onClose]);
  // A level on show is the surface: a click on its bar or empty area selects the level (its Level Settings), not the sheet it is shown in. A page pushed in a sheet of a document without levels is the sheet's.
  const ownKey = pushedKind === 'modal' && page ? `modal:${page.id}` as const : (alone || closeAlways) && page ? `level:${page.id}` as const : `modal:${modal.id}` as const;
  const selected = useIsSelected(ctx.store, ownKey);
  // The present animation belongs to the sheet's arrival in Use. Fixed at mount: switching between Edit and Use never adds or
  // drops it, so an open sheet stays put instead of sliding in again.
  const [animate] = useState(ctx.mode === 'use');
  const { presentation } = modal;
  const surface = page ?? modal;
  // A sheet's content carries its own subtitle, whether it is the root or pushed inside another sheet (`sh.sheet-modal-push@1`).
  const ownSubtitle = page ? 'presentation' in page ? page.presentation.subtitle : undefined : presentation.subtitle;
  const subtitleIdentity = JSON.stringify(presentation.subtitle ?? null);
  const previousIdentity = useRef(subtitleIdentity);
  const [subtitleMemory] = useState(() => new Map<string, unknown>());
  if (previousIdentity.current !== subtitleIdentity) {
    subtitleMemory.clear();
    previousIdentity.current = subtitleIdentity;
  }
  const subtitle = useOperand(ownSubtitle, '', `subtitle:${surface.id}`, subtitleMemory, sheetContext.env).text;
  const ground = surface.layout.ground;
  const backTitle = backTo ? `Back to ${backTo}` : 'Back';
  return <div className="sh-sheet-layer" data-top={top ? '' : undefined} inert={!top || undefined} data-placement={frame.placement}
    style={{ '--sheet-w': frame.width === undefined ? undefined : `${frame.width}px`, '--sheet-h': frame.height === undefined ? undefined : `${frame.height}px`,
      '--sheet-max-h': frame.maxHeight === undefined ? undefined : `${frame.maxHeight}px`,
      '--sheet-safe': sheetReachesBottom(frame) ? 'var(--sh-safe-bottom)' : '0px' } as React.CSSProperties}>
    <div className="sh-dim"/>
    <section className="sh-sheet" role="dialog" aria-label={surface.title} data-sel={ownKey} data-selected={selected && ctx.mode === 'edit' ? '' : undefined}
      data-height={presentation.height.type} data-full-screen={presentation.fullScreen ? '' : undefined} data-fills-height={frame.fillsHeight ? '' : undefined} data-appearance={sheetAppearance(presentation.appearance, ctx.appearance)} data-ground={typeof ground === 'object' ? 'scene' : undefined} data-rail-side={rail?.side} data-animate={animate ? '' : undefined}>
      {typeof ground === 'object' && <SceneGround preset={ground.preset} top={top}/>}
      <div className="sh-grabber" aria-hidden="true"/>
      <div className="sh-sheet-bar">
        <div className="sh-bar-side">{flowChrome
          ? !rail && (flowChrome.leading === 'cancel' ? <FlowCancelButton onClose={closeSheet}/> : flowChrome.leading === 'back'
            ? <button type="button" className="sh-circle" aria-label="Back" title={backTitle} data-testid="formflow.back" data-passthrough="" onClick={flowChrome.back}><ChevronLeft size={22}/></button> : null)
          : page && (back ?? !alone) && !rail && <button type="button" className="sh-circle" aria-label="Back" title={backTitle} data-passthrough="" onClick={onBack}><ChevronLeft size={22}/></button>}</div>
        <div className="sh-sheet-heading">
          <h2 className="sh-sheet-title">{surface.title}</h2>
          {subtitle && <p className="sh-sheet-subtitle">{subtitle}</p>}
        </div>
        <div className="sh-bar-side sh-trailing">{flowChrome
          ? flowChrome.action && <button type="button" className="sh-flow-confirm sh-primary-button" data-testid={flowChrome.action.testId}
              disabled={flowChrome.action.disabled} onClick={flowChrome.action.press}>{flowChrome.action.label}</button>
          : !rail && (closeAlways || presentation.close.visibility === 'all-depths' || !page) && <CloseButton onClose={onClose}/>}</div>
      </div>
      <RenderCtx.Provider value={sheetContext}><PageBody key={surface.id} surface={surface} largeTitle={false}/></RenderCtx.Provider>
    </section>
    {rail && <div className="sh-sheet-rail" data-side={rail.side} data-appearance={sheetAppearance(presentation.appearance, ctx.appearance)} style={{ left: rail.centre, top: rail.top } as React.CSSProperties}>
      {flowChrome ? flowChrome.leading === 'back'
        ? <button type="button" className="sh-circle" aria-label="Back" title={backTitle} data-testid="formflow.back" data-leading="back" data-passthrough="" onClick={flowChrome.back}><ChevronLeft size={22}/></button>
        : flowChrome.leading === 'cancel' ? <FlowCancelButton onClose={closeSheet}/> : null
        : rail.back && <button type="button" className="sh-circle" aria-label="Back" title={backTitle} data-leading="back" data-passthrough="" onClick={onBack}><ChevronLeft size={22}/></button>}
      {!flowChrome && (closeAlways || presentation.close.visibility === 'all-depths' || !page) && <CloseButton onClose={onClose}/>}
    </div>}
  </div>;
}
