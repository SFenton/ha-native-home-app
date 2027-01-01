import { useMemo } from 'react';
import type { MakerTemplate } from '../../shared/composition/templates';
import { templatePreview } from '../../shared/composition/templates';
import { createEnvironment } from '../../preview2/projections';
import { Children } from '../../preview2/nodes/Children';
import { RenderCtx } from '../../preview2/render-context';
import { ComponentLibraryContext, previewSources } from '../../preview2/component-library';
import { createSelectionStore } from '../../preview2/selection-store';
import { libraryById } from '../../shared/composition/components';

/** The picker embeds the real node renderer, without the stage chrome or a second tile implementation. */
export default function TemplatePreview({ template }: { template: MakerTemplate }) {
  const preview = useMemo(() => templatePreview(template), [template]);
  const store = useMemo(createSelectionStore, []);
  const house = useMemo(() => ({ states: new Map(preview.states.slice(0, 1).map(state => [state.entityId, state])) }), [preview]);
  const overlay = useMemo(() => ({ entities: {}, local: {} }), []);
  const context = useMemo(() => ({ mode: 'use' as const, house, overlay, env: createEnvironment({ dataSources: previewSources(preview.document) }, house, overlay), store, field: () => undefined, local: () => undefined, run: () => {}, previous: new Map(), stateStyles: preview.document.stateStyles }), [preview, house, overlay, store]);
  const card = template.entry.node.type !== 'state-tile';
  return <div inert aria-hidden="true" data-preview-embed className="w2-template-preview sh-preview2" style={{ width: card ? 300 : 184, height: card ? 160 : 96 }}>
    <RenderCtx.Provider value={context}><ComponentLibraryContext.Provider value={libraryById(preview.document)}><Children nodes={preview.document.pages[0].components}/></ComponentLibraryContext.Provider></RenderCtx.Provider>
  </div>;
}
