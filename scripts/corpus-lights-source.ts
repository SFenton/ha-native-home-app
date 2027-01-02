export const corpusLightsSource = (id = 'lights') => ({
  id, kind: 'model', model: 'pipeline@1',
  inputs: { title: 'Lights', parameters: [], request: { type: 'none', value: { type: 'literal', value: { count: 18, total: 24, unavailableCount: 0, state: 'active', stateText: '18 On', isActive: true, phase: 'ready' } } }, steps: [], output: { kind: 'record' },
    schema: { kind: 'object', fields: { count: { shape: { kind: 'number' } }, total: { shape: { kind: 'number' } }, unavailableCount: { shape: { kind: 'number' } }, state: { shape: { kind: 'string' } }, stateText: { shape: { kind: 'string' } }, isActive: { shape: { kind: 'boolean' } }, phase: { shape: { kind: 'string' } } } } },
});

type J = Record<string, any>;
const symbol = (name = 'circle') => ({ type: 'sf-symbol', name, rendering: 'canonical', unavailable: 'fallback' });
const literal = (value: any) => ({ type: 'literal', value });
const read = (sourceId: string, field = 'stateText', as = 'string') => ({ type: 'read', from: { type: 'source', sourceId, path: [field] }, as, missing: 'unavailable' });
const standard = { type: 'standard' };
const style = (entityId: string) => entityId.startsWith('light.') ? 'light-power' : entityId.startsWith('switch.') ? 'switch-plain' : entityId.startsWith('sensor.') ? 'sensor-reading' : entityId.startsWith('cover.') ? 'blind' : entityId.startsWith('lock.') ? 'lock' : entityId.startsWith('vacuum.') ? 'robot-vacuum' : `demo-${entityId.split('.')[0]}`;
/** The W12 cutover for generated public contract fixtures. It leaves unrelated W07/W10/W13 nodes and sources alone. */
export function migrateW12Corpus<T>(input: T): T {
  if (!input || typeof input !== 'object') return input;
  const root = input as J;
  const sources = new Map<string, J>();
  const entityIds = new Map<string, string>();
  const collect = (value: any) => {
    if (!value || typeof value !== 'object') return;
    if (value.kind && value.id) {
      sources.set(value.id, value);
      if (value.model === 'home-status@1' && value.inputs?.entityIds?.[0]?.value) entityIds.set(value.id, value.inputs.entityIds[0].value);
    }
    for (const child of Object.values(value)) if (child && typeof child === 'object') collect(child);
  };
  collect(root);
  const fixed = new Set<string>();
  const rewrite = (value: any): any => {
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(rewrite);
    const out = value as J;
    if (out.kind === 'model' && out.model === 'home-status@1') {
      if (out.id === 'hc-status-climate' && out.inputs?.entityIds?.[0]?.value) {
        out.kind = 'ha-entity'; delete out.model; delete out.inputs; delete out.labels; out.entityId = literal(entityIds.get(out.id)); return out;
      }
      const next = corpusLightsSource(out.id);
      out.model = next.model; out.inputs = next.inputs; delete out.labels; return out;
    }
    if (out.kind === 'model' && out.model === 'room-navigation@1') {
      const records = (out.items ?? []).map((entry: J) => ({ pageId: entry.action?.pageId ?? entry.id, title: entry.title ?? entry.id, icon: entry.icon?.name ?? 'house', fill: '#0D8457' }));
      out.model = 'pipeline@1'; out.inputs = { title: 'Rooms', parameters: [], request: { type: 'none', value: literal(records) }, steps: [], output: { kind: 'records', max: 100 }, schema: { kind: 'array', of: { kind: 'object', fields: { pageId: { shape: { kind: 'string' } }, title: { shape: { kind: 'string' } }, icon: { shape: { kind: 'string' } }, fill: { shape: { kind: 'string' } } } } } };
      delete out.ranking; delete out.visitScriptEntityId; delete out.items; return out;
    }
    if (out.type === 'status-chip') {
      const props = out.props ?? {}, sourceId = props.sourceId;
      const cases = (key: string) => (props.states ?? []).filter((entry: J) => entry.appearance?.[key]).map((entry: J) => ({ when: { type: 'compare', op: 'eq', left: read(sourceId, 'state'), right: literal(entry.state) }, then: entry.appearance[key] }));
      const conditional = (key: string) => cases(key).length ? { type: 'conditional', cases: cases(key), otherwise: props.fallback?.[key] && props.fallback[key].type !== 'standard' ? props.fallback[key] : key === 'icon' ? symbol() : key === 'glyph' ? { type: 'solid-rgb', red: 255, green: 255, blue: 255 } : standard } : props.fallback?.[key] ?? (key === 'icon' ? symbol() : key === 'glyph' ? undefined : standard);
      out.type = 'status-pill'; out.icon = conditional('icon');
      out.props = { value: read(sourceId, sourceId === 'hc-status-climate' ? 'state' : 'stateText'), detail: literal(''), tone: 'neutral', unavailableText: 'Unavailable', ...(props.fallback?.fill || props.states?.length ? { fill: conditional('fill') } : {}), ...(props.fallback?.glyph || props.states?.some((entry: J) => entry.appearance?.glyph) ? { glyph: conditional('glyph') } : {}), ...(props.announcement ? { announcement: props.announcement } : {}) };
      for (const key of Object.keys(out.props)) if (out.props[key] === undefined) delete out.props[key];
    } else if (out.type === 'room-chip') {
      out.type = 'status-pill';
      const props = out.props ?? {}, source = sources.get(out.binding?.sourceId);
      const entity = source?.entityId?.value ?? 'switch.demo_room';
      out.icon ??= symbol('circle');
      out.props = { value: read(out.binding?.sourceId ?? 'room', 'state'), detail: literal(''), tone: 'neutral', unavailableText: 'Unavailable' };
      if (props.action) out.action = props.action;
      delete out.binding;
    } else if (out.type === 'room-card' || out.type === 'room-overview-tile') {
      const props = out.props ?? {}, source = sources.get(out.binding?.sourceId ?? props.sourceId);
      const entity = entityIds.get(out.binding?.sourceId ?? props.sourceId) ?? (source?.kind === 'ha-entity' ? source.entityId?.value : undefined) ?? (props.sourceId === 'lights' ? 'light.demo_lamp' : undefined);
      const entityId = typeof entity === 'string' ? entity : 'switch.demo_room';
      out.type = 'state-tile'; out.icon ??= props.fallback?.icon ?? symbol();
      out.binding = { entityId, styleId: style(entityId) };
      fixed.add(style(entityId));
      if (style(entityId).startsWith('demo-')) {
        const document = root.document ?? root;
        document.stateStyles ??= { type: 'state-styles@1', styles: [] };
        if (!document.stateStyles.styles.some((entry: J) => entry.id === style(entityId))) document.stateStyles.styles.push({ id: style(entityId), name: 'Demo', domain: entityId.split('.')[0], rules: [{ states: ['unavailable'], class: 'unknown', active: false }], fallback: { class: 'resting', active: false } });
      }
      out.props = {};
      if (props.action) out.action = props.action;
      if (props.stateColors?.[0]?.fill) out.offFill = props.stateColors[0].fill;
    } else if (out.type === 'room-section') {
      const props = out.props ?? {};
      out.type = 'section';
      out.props = { header: out.title, footer: '', style: 'plain', density: 'thin', hasGlyphs: false, spacing: { type: 'token', name: 'm' } };
      if (props.visibility) { out.visibleWhen = { type: 'state', sourceId: props.visibility.sourceId, path: ['state'], in: props.visibility.states }; }
    } else if (out.type === 'room-navigation-grid') {
      out.type = 'tile-grid'; delete out.binding;
      out.props = { minimum: 'tile-dynamic-type@1', maxColumns: 4, spacing: { type: 'token', name: 'm' }, equalRowHeights: true, shortRow: 'share', fold: 'page' }; out.children = [];
    } else if (out.type === 'tile-grid' && out.binding?.projection === 'navigation-items@1') {
      delete out.binding; out.children ??= [];
    }
    for (const key of Object.keys(out)) if (key !== 'literal' && out[key] && typeof out[key] === 'object') out[key] = rewrite(out[key]);
    return out;
  };
  rewrite(root);
  if (fixed.size) {
    const document = root.document ?? root;
    document.stateStyles ??= { type: 'state-styles@1', styles: [] };
    for (const id of fixed) if (!document.stateStyles.styles.some((item: J) => item.id === id)) {
      const domain = id === 'light-power' ? 'light' : id === 'sensor-reading' ? 'sensor' : id === 'switch-plain' ? 'switch' : id === 'blind' ? 'cover' : id === 'lock' ? 'lock' : id === 'robot-vacuum' ? 'vacuum' : id.startsWith('demo-') ? id.slice(5) : 'switch';
      document.stateStyles.styles.push({ id, name: id, domain, rules: [{ states: ['unavailable'], class: 'unknown', active: false }], fallback: { class: 'resting', active: false } });
    }
  }
  return root as T;
}
