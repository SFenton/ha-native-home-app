import { useEffect, useMemo, useRef, useState } from 'react';
import type { MakerTemplate } from '../../shared/composition/templates';
import { templatePreview } from '../../shared/composition/templates';
import { createEnvironment, localValue } from '../../preview2/projections';
import { Children } from '../../preview2/nodes/Children';
import { RenderCtx } from '../../preview2/render-context';
import { ComponentLibraryContext, previewSources } from '../../preview2/component-library';
import { createSelectionStore } from '../../preview2/selection-store';
import { libraryById } from '../../shared/composition/components';
import { evaluatePipeline } from '../../shared/composition/pipeline';
import { demoLive } from '../data/samples';
import type { Json } from '../../shared/types';
import type { RecordsAnswer } from '../../preview2/flow-records';
import type { House } from '../../preview2/projections';
import { SceneGround } from '../../preview2/SceneGround';

/** The picker embeds the real node renderer, without the stage chrome or a second tile implementation. */
export default function TemplatePreview({ template }: { template: MakerTemplate }) {
  const preview = useMemo(() => templatePreview(template), [template]);
  const store = useMemo(createSelectionStore, []);
  const clock = useMemo(() => ({ now: '2026-11-12T12:00:00', utcOffsetMinutes: 0, timeZone: 'UTC' }), []);
  const sources = useMemo(() => previewSources(preview.document), [preview]);
  const answers = useMemo(() => new Map(sources.flatMap(source => {
    if (source.kind !== 'model' || source.model !== 'pipeline@1') return [];
    const request = source.inputs.request, key = source.id.split('~').at(-1) ?? source.id;
    const response = template.sample.responses?.[key] ?? (request.type === 'ha-subscription' ? demoLive(request, '2026-11-12', 12) : undefined);
    if (response === undefined) return [];
    const run = evaluatePipeline(source.inputs, response, { clock });
    return run.status === 'ok' ? [[source.id, run.output] as const] : [];
  })), [sources, template, clock]);
  const house = useMemo<House>(() => {
    const states = new Map<string, typeof preview.states[number]>();
    for (const state of preview.states) if (!states.has(state.entityId)) states.set(state.entityId, state);
    return { states, flowAnswer: id => answers.has(id) ? { status: 'value', output: answers.get(id) as Json } : undefined };
  }, [preview, answers]);
  const records = useMemo(() => ({ sources, use: (id: string): RecordsAnswer => { const value = answers.get(id); return Array.isArray(value) ? { state: value.length ? 'ready' : 'empty', records: value } : { state: 'loading', records: [] }; } }), [sources, answers]);
  const overlay = useMemo(() => ({ entities: {}, local: {} }), []);
  const context = useMemo(() => ({ mode: 'use' as const, house, overlay, env: createEnvironment({ dataSources: sources, localState: preview.document.localState }, house, overlay, undefined, clock), store, records, field: (id: string) => preview.document.localState?.find(field => field.id === id), local: (id: string) => localValue(preview.document, overlay, id), run: () => {}, previous: new Map(), stateStyles: preview.document.stateStyles }), [preview, house, overlay, store, sources, clock, records]);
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
      <RenderCtx.Provider value={context}><ComponentLibraryContext.Provider value={libraryById(preview.document)}>
        {preview.document.modals[0] ? <section className="sh-sheet" data-appearance={preview.document.modals[0].presentation.appearance} data-ground={typeof preview.document.modals[0].layout.ground === 'object' ? 'scene' : undefined} style={{ minHeight: 180 }}>
          {typeof preview.document.modals[0].layout.ground === 'object' && <SceneGround preset={preview.document.modals[0].layout.ground.preset} top/>}
          <div className="sh-scroll"><Children nodes={preview.document.modals[0].components}/></div>
        </section> : <Children nodes={preview.document.pages[0].components}/>}
      </ComponentLibraryContext.Provider></RenderCtx.Provider>
    </div>
  </div>;
}
