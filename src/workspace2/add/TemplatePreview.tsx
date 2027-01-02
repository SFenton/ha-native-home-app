import { useEffect, useMemo, useRef, useState } from 'react';
import type { MakerTemplate } from '../../shared/composition/templates';
import { templatePreview } from '../../shared/composition/templates';
import { createEnvironment, localValue } from '../../preview2/projections';
import { Children } from '../../preview2/nodes/Children';
import { RenderCtx } from '../../preview2/render-context';
import { ComponentLibraryContext, previewSources } from '../../preview2/component-library';
import { createSelectionStore } from '../../preview2/selection-store';
import { libraryById } from '../../shared/composition/components';

/** The picker embeds the real node renderer, without the stage chrome or a second tile implementation. */
export default function TemplatePreview({ template }: { template: MakerTemplate }) {
  const preview = useMemo(() => templatePreview(template), [template]);
  const store = useMemo(createSelectionStore, []);
  const house = useMemo(() => {
    const states = new Map<string, (typeof preview.states)[number]>();
    for (const state of preview.states) if (!states.has(state.entityId)) states.set(state.entityId, state);
    return { states };
  }, [preview]);
  const overlay = useMemo(() => ({ entities: {}, local: {} }), []);
  const context = useMemo(() => ({ mode: 'use' as const, house, overlay, env: createEnvironment({ dataSources: previewSources(preview.document), localState: preview.document.localState }, house, overlay), store, field: (id: string) => preview.document.localState?.find(field => field.id === id), local: (id: string) => localValue(preview.document, overlay, id), run: () => {}, previous: new Map(), stateStyles: preview.document.stateStyles }), [preview, house, overlay, store]);
  const card = template.entry.node.type !== 'state-tile';
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(card ? 180 : 96);
  useEffect(() => {
    const element = inner.current;
    if (!card || !element) return;
    const measure = () => setHeight(Math.max(160, Math.ceil(element.scrollHeight * .625)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [card, preview]);
  return <div inert aria-hidden="true" data-preview-embed data-card={card ? '' : undefined} className="w2-template-preview sh-preview2" style={{ width: card ? 300 : 184, height: card ? height : 96 }}>
    <div ref={inner} className="w2-template-canvas" style={card ? { width: 480, transform: 'scale(.625)', transformOrigin: 'top left' } : undefined}>
      <RenderCtx.Provider value={context}><ComponentLibraryContext.Provider value={libraryById(preview.document)}><Children nodes={preview.document.pages[0].components}/></ComponentLibraryContext.Provider></RenderCtx.Provider>
    </div>
  </div>;
}
