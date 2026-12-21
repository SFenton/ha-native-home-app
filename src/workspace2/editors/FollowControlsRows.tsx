import { useState } from 'react';
import { replaceAt, valueAt, type EditorPath } from '../../composition-editor';
import { childLists, expandRef } from '../../shared/composition/components';
import type { CompositionNode } from '../../shared/composition/schema';
import { FOLLOW_TARGETS_MAX, type FollowDisplay, type FollowMode, type FollowPolicy } from '../../shared/composition/continuous-follow';
import { useRows } from '../rows';
import { useWorkspaceData } from '../pickers/WorkspaceData';
import { followChecks, followLanes } from '../commit-checks';
import { ChoiceRow } from '../SegmentRow';
import { Switch } from './controls';

const modes = [{ value: 'none', label: 'No Follow' }, { value: 'snap', label: 'Snap Together' }, { value: 'scale', label: 'Scale Proportionally' }];
const displays = [{ value: 'own', label: 'Own Value' }, { value: 'mean', label: 'Average of Linked' }, { value: 'max', label: 'Brightest Linked' }];
const eligible = (node: CompositionNode) => node.type === 'state-tile' ? Boolean(node.props.swipe && node.binding.projection === undefined) : node.type === 'bound-control' && 'kind' in node.props && node.props.kind === 'slider';
const follow = (node: CompositionNode): FollowPolicy | undefined => node.type === 'state-tile' ? node.props.swipe?.follow : node.type === 'bound-control' && 'follow' in node.props ? node.props.follow : undefined;
const title = (node: CompositionNode) => 'title' in node ? node.title : node.id;
export function FollowControlsRows({ path }: { path: EditorPath }) {
  const { document, onChange, onSelect } = useRows();
  const { house } = useWorkspaceData();
  const [open, setOpen] = useState(false);
  const nodePath = path.slice(0, path.at(-2) === 'swipe' ? -3 : -2);
  const current = valueAt(document, nodePath) as CompositionNode | undefined;
  const policy = valueAt(document, path) as FollowPolicy | undefined;
  const surfaceIndex = path.findIndex((part, index) => ['pages', 'modals', 'levels'].includes(String(part)) && typeof path[index + 1] === 'number');
  const surface = surfaceIndex < 0 ? undefined : valueAt(document, path.slice(0, surfaceIndex + 2)) as { components: CompositionNode[] } | undefined;
  const library = path[0] === 'componentLibrary';
  const entries: { node: CompositionNode; repeat: boolean }[] = [];
  const visit = (node: CompositionNode, repeat = false) => {
    if (node.type === 'component-ref') {
      const component = document.componentLibrary?.find(item => item.id === node.componentId);
      if (component) visit(expandRef(node, component), repeat);
      return;
    }
    if (eligible(node)) entries.push({ node, repeat });
    for (const list of childLists(node)) list.nodes.forEach(child => visit(child, repeat || node.type === 'repeat'));
  };
  if (surface) surface.components.forEach(node => visit(node));
  const currentId = current?.id;
  const parent = entries.find(({ node }) => follow(node)?.targets.includes(currentId ?? '') && node.id !== currentId);
  const available = entries.filter(({ node, repeat }) => node.id !== currentId && !repeat && !follow(node) && !entries.some(other => other.node.id !== currentId && other.node.id !== node.id && follow(other.node)?.targets.includes(node.id)));
  const selected = policy?.targets ?? [];
  const checks = library ? [] : followChecks({ follow: policy, lanes: followLanes(policy, entries), house });
  const write = (next: FollowPolicy | undefined) => {
    if (next) { onChange(replaceAt(document, path, next)); return; }
    const holder = valueAt(document, path.slice(0, -1)) as Record<string, unknown>;
    const { follow: _old, ...rest } = holder;
    void _old;
    onChange(replaceAt(document, path.slice(0, -1), rest));
  };
  const mode = (next: FollowMode) => { if (policy) write({ ...policy, mode: next, display: next !== 'none' && policy.display === 'own' ? 'mean' : policy.display }); };
  const display = (next: FollowDisplay) => { if (policy && (next !== 'own' || policy.mode === 'none')) write({ ...policy, display: next }); };
  const targets = (next: string[]) => {
    if (!next.length && policy?.mode === 'none' && policy.display === 'own') write(undefined);
    else if (policy) write({ ...policy, targets: next });
  };
  return <section className="w2-follow" aria-label="Linked Controls" data-testid="follow-controls" data-field-path={path.join('/')}>
    {library ? <p className="w2-caption">Link sibling controls on each page or sheet where this template is placed.</p> : <>
      <Switch label="Link Other Controls" checked={Boolean(policy)} onChange={on => { if (on) { setOpen(true); write({ targets: [], mode: 'scale', display: 'mean' }); } else write(undefined); }}/>
      {policy && <>
        <h3 className="w2-group-title">Linked Controls</h3>
        <button type="button" className="w2-add-row" aria-expanded={open} onClick={() => setOpen(!open)}><span className="w2-row-label">Controls</span><span className="w2-summary">{selected.length ? `${selected.length} linked` : 'None'}</span></button>
        {open && <div role="group" aria-label="Controls">
          {available.length >= 2 && <div className="w2-follow-actions"><button type="button" onClick={() => targets(available.slice(0, FOLLOW_TARGETS_MAX).map(item => item.node.id))}>Select All</button><button type="button" onClick={() => targets([])}>Clear</button></div>}
          {entries.filter(item => !item.repeat && item.node.id !== currentId).map(({ node }) => {
            const own = follow(node), owner = entries.find(item => item.node.id !== currentId && item.node.id !== node.id && follow(item.node)?.targets.includes(node.id));
            const checked = selected.includes(node.id);
            const atLimit = !checked && selected.length >= FOLLOW_TARGETS_MAX;
            const reason = own ? 'Has its own linked controls' : owner ? `Follows ${title(owner.node)}` : atLimit ? `Maximum ${FOLLOW_TARGETS_MAX} linked controls` : undefined;
            return <label key={node.id} className="w2-follow-target" title={reason}><input type="checkbox" aria-label={title(node)} checked={checked} disabled={Boolean(reason)} onChange={event => targets(event.target.checked ? [...selected, node.id].slice(0, FOLLOW_TARGETS_MAX) : selected.filter(id => id !== node.id))}/><span>{title(node)}</span><small>{node.id}</small>{reason && <small>{reason}</small>}</label>;
          })}
        </div>}
        <ChoiceRow label="When Dragged" value={policy.mode} options={modes} onChange={value => mode(value as FollowMode)}/>
        <ChoiceRow label="Shows" value={policy.display} options={displays.map(item => ({ ...item, ...(item.value === 'own' && policy.mode !== 'none' ? { unavailable: 'Turn off following to show this control’s own value.' } : {}) }))} onChange={value => display(value as FollowDisplay)}/>
        {policy.mode !== 'none' && <p className="w2-caption">Each linked control sends with its own Sends setting; this control does not send its own action.</p>}
        {checks.map(check => <p key={check.id} className="w2-caption" role="note" data-tone={check.tone}>{check.text}</p>)}
      </>}
      {parent && <div className="w2-follow-parent"><span>Follows {title(parent.node)} · {modes.find(item => item.value === follow(parent.node)?.mode)?.label}</span><button type="button" onClick={() => onSelect?.(`node:${parent.node.id}`)}>Show</button></div>}
    </>}
  </section>;
}
