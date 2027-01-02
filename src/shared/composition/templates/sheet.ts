import type { CompositionDocument, ComponentRefNode } from '../schema';
import { compositionSymbol } from '../workspace';
import type { MakerTemplate } from './types';
import type { Operand } from '../expression';


export function templateSheet(document: CompositionDocument, template: MakerTemplate, ref: ComponentRefNode): CompositionDocument['modals'][number] {
  const metadata = template.sheet;
  if (!metadata) throw new Error('This template is not a sheet.');
  const id = `viewer-${ref.id}`, page = document.pages[0];
  let ground = metadata.ground ?? 'host';
  if (typeof ground === 'object') {
    const rewrite = (operand: Operand): Operand => {
      if (operand.type === 'read' && operand.from.type === 'source') {
        const sourceId = operand.from.type === 'source' ? operand.from.sourceId : undefined; const source = template.entry.sources?.find(item => item.id === sourceId);
        if (source?.kind === 'ha-entity' && source.entityId.type === 'literal') {
          const question = template.questions.find(item => item.fields.some(field => field.source === source.id));
          const entity = question && ref.args?.[question.param] || source.entityId.value;
          const found = document.dataSources.find(item => item.kind === 'ha-entity' && item.entityId.type === 'literal' && item.entityId.value === entity);
          let id = found?.id ?? entity;
          if (!found) { const taken = new Set(document.dataSources.map(item => item.id)); let n = 1; while (taken.has(id)) id = `${entity}-${++n}`; document.dataSources.push({ id, kind: 'ha-entity', entityId: { type: 'literal', value: entity } }); }
          return { ...operand, from: { ...operand.from, sourceId: id } };
        }
      }
      if (operand.type === 'map') return { ...operand, of: rewrite(operand.of), cases: operand.cases.map(item => ({ ...item, then: rewrite(item.then) })), otherwise: rewrite(operand.otherwise) };
      if (operand.type === 'choose') return { ...operand, cases: operand.cases.map(item => ({ ...item, then: rewrite(item.then) })), otherwise: rewrite(operand.otherwise) };
      return operand;
    };
    ground = { ...ground, preset: rewrite(ground.preset) };
  }
  return { id, title: metadata.title, icon: compositionSymbol(metadata.icon), parameters: {}, toolbar: { type: 'replace', groups: [] },
    layout: { ...page.layout, ...(metadata.maxWidth ? { maxWidth: { type: 'points', value: metadata.maxWidth } } : {}), ground },
    presentation: { type: 'sheet', width: metadata.width, height: { type: 'full' }, appearance: metadata.ground ? 'dark' : 'system', placement: 'canonical-sheet@1', grabber: 'canonical', navigation: 'local-stack@1', close: { type: 'close', visibility: 'root-only', placement: 'trailing', rail: 'keep-horizontal-when-allowed', guard: { type: 'none' } } },
    components: [ref] } as CompositionDocument['modals'][number];
}
