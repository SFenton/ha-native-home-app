import { ChevronRight } from 'lucide-react';
import type { CompositionDocument } from '../../shared/composition/schema';
import type { Json } from '../../shared/types';
import { replaceAt, valueAt, type EditorPath } from '../../composition-editor';
import CompositionFields from '../../CompositionFields';
import { SelectField } from '../../ui';
import AdvancedFold from '../AdvancedFold';
import { fixedLine } from '../labels';
import { ChromeGroups } from '../ChromeGroups';
import { usePush } from '../kit';
import { collectLinks, levelOwners } from '../outline';
import { fieldOptions, gatherFixed, ObjectRows, useRows, type RowOverride } from '../rows';
import type { Workspace2 } from '../useWorkspace2';
import { useDeepRows } from '../editors/overrides';
import { LinksList } from './Links';
import { FoldSidesRow } from '../layout/FoldSides';
import { SwitchRow } from './SwitchRow';
import { HideOnThisPage } from './HideOnThisPage';
import { WideWindow } from './WideWindow';
import { newerAppCaption, withoutHiddenItems } from './chromeRules';
import { SegmentRow } from '../SegmentRow';
import { sourceName } from '../dialogs/sources';
import { WEATHER_MODE_SCOPE_CAPABILITY } from '../../shared/composition/weather-mode-scope';
import { SHEET_REVEAL_CAPABILITY, supportsSheetReveal } from '../../shared/composition/sheet-reveal';
import { SHEET_SUBTITLE_CAPABILITY } from '../../shared/composition/sheet-subtitle';
import SheetParameters from './SheetParameters';

type Page = CompositionDocument['pages'][number];
type Modal = CompositionDocument['modals'][number];
type Key = `${'page' | 'modal' | 'node' | 'chrome-item'}:${string}`;

/** "Opened from": the pages and tiles whose actions open this page or sheet; each row goes there (spec 5.2). */
export function OpenedFrom({ document, kind, id, onGo }: { document: CompositionDocument; kind: 'page' | 'modal' | 'level'; id: string; onGo: (key: Key) => void }) {
  // A level is opened by a push, which the links list as a page: it is found by its id.
  const links = collectLinks(document).filter(link => link.to.kind === (kind === 'level' ? 'page' : kind) && link.to.id === id);
  const surfaces = [...document.pages, ...document.modals, ...(document.levels ?? [])];
  const owners = levelOwners(document);
  /** A level has no page of its own in the simulator: its row goes to the sheet that holds it. */
  const fromKey = (from: Exclude<typeof links[number]['from'], { kind: 'chrome' }>): Key => from.kind === 'level' ? `modal:${[...owners.bySheet].find(([, ids]) => ids.includes(from.id))?.[0] ?? from.id}` : `${from.kind}:${from.id}`;
  const via = document.navigation.tabs.filter(tab => kind === 'page' && tab.pageId === id);
  const word = kind === 'page' ? 'page' : kind === 'level' ? 'level' : 'sheet';
  return <section className="w2-group" aria-label="Opened from"><h3 className="w2-group-title">Opened from</h3>
    {links.length + via.length === 0 ? <p className="w2-caption">{`Nothing opens this ${word}.`}</p>
      : <ul className="w2-move-list">
        {via.map(tab => <li key={tab.id}><button type="button" className="w2-link-row" onClick={() => onGo(`page:${id}`)}><span>{tab.label}</span><span className="w2-page-via">Tab</span><ChevronRight size={16} aria-hidden/></button></li>)}
        {links.map((link, at) => <li key={at}><button type="button" className="w2-link-row" onClick={() => onGo(link.from.kind === 'chrome' ? `chrome-item:${link.holder?.id ?? ''}` : link.holder ? `node:${link.holder.id}` : fromKey(link.from))}>
          <span>{link.holder?.title ?? (link.from.kind === 'chrome' ? 'Header' : surfaces.find(item => item.id === link.from.id)?.title)}</span><span className="w2-page-via">{link.from.kind === 'chrome' ? 'Header' : surfaces.find(item => item.id === link.from.id)?.title}</span><ChevronRight size={16} aria-hidden/></button></li>)}
      </ul>}
  </section>;
}

/**
 * Page settings, Sheet settings and Level settings (spec 5.2): the surface's own fields as rows, the split switch, "Opens from outside the app"
 * (the page's links, pushed as a list), "Opened from", and Advanced. A page opens pages beside it by `navigation-columns`; a
 * sheet opens beside the list with `adaptive`, never together with Full screen. A level has the name, the list icon and the header buttons
 * of a sheet, and none of its presentation, tabs, hides or wide-window rows (`sh.sheet-levels@1`).
 */
export default function SurfaceSettings({ ws, kind, path, onGo }: { ws: Workspace2; kind: 'page' | 'modal' | 'level'; path: EditorPath; onGo: (key: Key) => void }) {
  const { document, onChange } = useRows();
  const push = usePush();
  const surface = valueAt(document, path) as Page & Modal;
  const owner = kind === 'page' ? 'page' : 'sheet';
  const skip = (at: EditorPath) => at.at(-1) === 'components' || (kind === 'modal' && at.at(-1) === 'parameters') || (kind === 'page' && at.at(-1) === 'navigation')
    || (kind === 'modal' && at.at(-2) === 'presentation' && at.at(-1) === 'reveal');
  const set = (at: EditorPath, value: Json) => onChange(replaceAt(document, at, value));
  const options = fieldOptions(owner, path);
  const columns = kind === 'page' && surface.navigation.type === 'navigation-columns';
  const presentation = kind === 'modal' ? surface.presentation : undefined;
  const setPresentation = (patch: Partial<Modal['presentation']>) => {
    if (!presentation) return;
    const next = { ...presentation, ...patch };
    if (!next.reveal || !supportsSheetReveal(next)) delete next.reveal;
    set([...path, 'presentation'], next as unknown as Json);
  };
  const setWeatherModeScope = (on: boolean) => {
    if (!presentation) return;
    const next = { ...presentation };
    if (on) next.weatherModeScope = 'presentation';
    else delete next.weatherModeScope;
    set([...path, 'presentation'], next as unknown as Json);
  };
  const weatherSources = document.dataSources.filter(source => source.kind === 'model' && source.model === 'home-weather@1');
  const modalGround: Modal['layout']['ground'] = kind === 'modal' ? (surface as Modal).layout.ground : 'host';
  const sceneGround = typeof modalGround === 'object';
  const setGround = (ground: 'host' | 'scene') => {
    let next = document;
    if (ground === 'scene' && weatherSources[0]) {
      next = replaceAt(next, [...path, 'layout', 'ground'], { type: 'scene', preset: 'weather-atmosphere@1', sourceId: sceneGround && typeof modalGround === 'object' ? modalGround.sourceId : weatherSources[0].id } as Json);
      next = replaceAt(next, [...path, 'presentation'], { ...presentation, appearance: 'dark', adaptive: false, fullScreen: false } as unknown as Json);
    } else next = replaceAt(next, [...path, 'layout', 'ground'], 'host');
    onChange(next);
  };
  const deep = useDeepRows(path);
  /** "Header buttons": the app's, or this surface's own. Pages and sheets both have them. */
  const toolbar: RowOverride = ({ path: at }) => {
      const custom = surface.toolbar.type === 'replace';
      return <>
        <div className="w2-segment" role="group" aria-label="Header buttons" data-field-path={`${at.join('/')}/type`}>
          <span className="w2-row-label">Header buttons</span>
          {(['inherit', 'replace'] as const).map(type => <button key={type} type="button" aria-pressed={surface.toolbar.type === type}
            onClick={() => {
              if (type === surface.toolbar.type) return;
              const next = replaceAt(document, at, (type === 'inherit' ? { type: 'inherit' } : { type: 'replace', groups: [] }) as Json);
              // Custom has no inherited items to drop: the compiler refuses a hidden item beside it, so the list goes (the Tabs switch stays).
              onChange(kind === 'page' && type === 'replace' ? replaceAt(next, path, withoutHiddenItems(valueAt(next, path) as Page) as unknown as Json) : next);
            }}>{type === 'inherit' ? (kind === 'level' ? 'Same as sheet' : 'Same as app') : 'Custom'}</button>)}
        </div>
        {custom && <ChromeGroups path={[...at, 'groups']}/>}
        {kind === 'page' && <HideOnThisPage index={Number(path[1])}/>}
      </>;
  };
  const overrides: Record<string, RowOverride> = { ...deep, toolbar, ...(kind !== 'modal' ? {} : {
    'layout.ground': ({ path: at }) => {
      const ground = modalGround;
      const waiting = newerAppCaption('sh.surface-ground@1');
      return <>
        <SegmentRow label="Ground" path={at.join('/')} value={typeof ground === 'object' ? 'scene' : 'host'} choices={[
          { value: 'host', label: 'App ground' },
          { value: 'scene', label: 'Weather', unavailable: weatherSources.length ? undefined : 'Add a Weather source first.' },
        ]} onPick={setGround}/>
        {waiting && <p className="w2-caption" data-needs-newer-app>{waiting}</p>}
        {typeof ground === 'object' && <>
          <SelectField label="Weather source" value={ground.sourceId} options={[{ value: '', label: 'Choose a Weather source' }, ...weatherSources.map(source => ({ value: source.id, label: sourceName(source) }))]}
            onChange={sourceId => set([...at, 'sourceId'], sourceId)}/>
          <p className="w2-caption">The preview uses a static sky. Native draws the moving atmosphere layers.</p>
        </>}
      </>;
    },
    'presentation.height': ({ path: at }) => {
      const full = surface.presentation.height.type === 'full';
      return <div className="w2-segment" role="group" aria-label="Height" data-field-path={`${at.join('/')}/type`}>
        <span className="w2-row-label">Height</span>
        {(['fitted', 'full'] as const).map(type => <button key={type} type="button" aria-pressed={full === (type === 'full')}
          onClick={() => (type === 'full') !== full && setPresentation({ height: type === 'full' ? { type: 'full' } : { type: 'fitted', follows: 'root', firstOpen: 'canonical@1' }, ...(type === 'fitted' ? { fullScreen: false } : {}) })}>{type === 'full' ? 'Full' : 'Fitted'}</button>)}
      </div>;
    },
    'presentation.adaptive': ({ path: at }) => <SwitchRow label="Open beside the list when there is room" path={at.join('/')} checked={Boolean(presentation?.adaptive) && !presentation?.fullScreen}
      disabled={Boolean(presentation?.fullScreen)} caption={presentation?.fullScreen ? 'Not with Full screen.' : undefined} onChange={on => setPresentation({ adaptive: on })}/>,
    'presentation.fullScreen': ({ path: at }) => <SwitchRow label="Full screen" path={at.join('/')} checked={Boolean(presentation?.fullScreen)}
      onChange={on => setPresentation(on ? { fullScreen: true, adaptive: false, height: { type: 'full' } } : { fullScreen: false })}/>,
  }) };
  const routes = (document.extensions?.routes ?? []).filter(route => route.pageId === surface.id);
  const advancedExtra = columns ? <div className="w2-row"><CompositionFields schema={{ type: 'boolean' }} value={Boolean((surface.navigation as unknown as Record<string, Json>).onDemand)}
    path={[...path, 'navigation', 'onDemand']} label="Start with one pane" document={document} onChange={onChange} onError={ws.studio.setError} options={options}/></div> : kind === 'modal' && surface.presentation.height.type === 'fitted' ? <div className="w2-row"><CompositionFields schema={{ enum: ['root', 'top-page'] }} value={surface.presentation.height.follows}
    path={[...path, 'presentation', 'height', 'follows']} label="Fit to" document={document} onChange={onChange} onError={ws.studio.setError} options={fieldOptions('sheet', path)}/></div> : undefined;
  const weatherModeScopeRow = kind === 'modal' ? <div className="w2-row">
    <SwitchRow label="Reset forecast mode on each open" path={[...path, 'presentation', 'weatherModeScope'].join('/')} checked={presentation?.weatherModeScope === 'presentation'}
      caption="A fresh presentation starts each Weather panel at its authored mode. Panels using the same Weather source share one choice across this sheet and its levels; Back and size changes keep it."
      onChange={setWeatherModeScope}/>
    {newerAppCaption(WEATHER_MODE_SCOPE_CAPABILITY) && <p className="w2-caption" data-needs-newer-app>{newerAppCaption(WEATHER_MODE_SCOPE_CAPABILITY)}</p>}
  </div> : undefined;
  const sheetSubtitleSupport = newerAppCaption(SHEET_SUBTITLE_CAPABILITY);
  const sheetRevealSupport = newerAppCaption(SHEET_REVEAL_CAPABILITY);
  const sheetRevealEligible = presentation && supportsSheetReveal(presentation);
  const sheetRevealRow = presentation ? <div className="w2-row">
    <SwitchRow label="Fade in content together" path={[...path, 'presentation', 'reveal'].join('/')} checked={presentation.reveal === 'grouped'}
      disabled={!sheetRevealEligible}
      caption={sheetRevealEligible ? 'After the sheet opens, its contents fade in as one group. A loading indicator appears only if content is still loading.'
        : 'Available on full-height sheets that do not open beside the list or use Full screen.'}
      onChange={on => setPresentation({ reveal: on ? 'grouped' : undefined })}/>
    {presentation.reveal && sheetRevealSupport && <p className="w2-caption" data-needs-newer-app>{sheetRevealSupport}</p>}
  </div> : undefined;
  return <>
    <ObjectRows path={path} owner={owner} skip={skip} overrides={overrides} groups={['what', 'look', 'behaviour']} extra={{
      look: kind === 'page' ? <FoldSidesRow path={path}/> : undefined, behaviour: presentation && <>{weatherModeScopeRow}{sheetRevealRow}</>,
    }} below={rel => rel.join('.') === 'presentation.subtitle' ? <>
      {sheetSubtitleSupport && <p className="w2-caption" data-needs-newer-app>{sheetSubtitleSupport}</p>}
      <p className="w2-caption">The app shows this on iOS 26 or later. Earlier systems keep the title alone; pushed pages never inherit it.</p>
    </> : undefined}/>
    {kind === 'page' && <WideWindow ws={ws} path={path} index={Number(path[1])}/>}
    {kind === 'modal' && <SheetParameters document={document} modalId={surface.id} onChange={onChange}/>}
    {kind === 'page' && <section className="w2-group"><button type="button" className="w2-disclosure-head" onClick={() => push?.push({
      title: 'Links', body: <LinksList pageId={surface.id}/>,
    })}><span className="w2-row-label w2-wide-label">Opens from outside the app</span><span className="w2-summary">{routes.length}</span><ChevronRight size={16} aria-hidden/></button></section>}
    <OpenedFrom document={document} kind={kind} id={surface.id} onGo={onGo}/>
    <AdvancedFold type={owner} id={surface.id} idPath={[...path, 'id'].join('/')} fixed={fixedLine(gatherFixed(document, path))}>
      <ObjectRows path={path} owner={owner} skip={child => skip(child) || child.at(-1) === 'id'} overrides={overrides} groups={['advanced']} extra={{ advanced: advancedExtra }}/>
    </AdvancedFold>
  </>;
}
