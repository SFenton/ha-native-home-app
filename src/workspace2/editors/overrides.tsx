import type { Json } from '../../shared/types';
import { replaceAt, selectedVariant, valueAt, type EditorPath } from '../../composition-editor';
import { acceptedDomains, bindEntity, bindSource, nodeSourceId, sourceChoices, sourceEntity } from '../add/sources';
import { EntityField, IconField } from '../pickers/PickerField';
import SourceField from '../pickers/SourceField';
import { schemaAt, useEntityNames, useRows, type RowOverride } from '../rows';
import { boundControlKinds, withBoundControlFace, withBoundControlKind } from './boundControl';
import { ChoiceRow } from '../SegmentRow';
import { LabeledRow, TextInput } from './controls';
import { SelectField } from '../../ui';
import { valueWords } from '../labels';
import type { BoundControlKind } from '../../shared/composition/bound-control';
import { ActionRow } from './ActionEditor';
import ConditionField from '../expr/ConditionField';
import VisibilityField, { allowsStateVisibility } from '../expr/VisibilityField';
import { words } from '../expr/words';
import BadgeField from '../expr/BadgeField';
import { FallbackTab, OpensOn } from '../expr/OpensOn';
import { EmptyMessageRow, isList, RefreshableRow, RowsFromRow, StateText } from '../data/ListStates';
import { RecordsFromRow } from '../data/RecordsFrom';
import { FormPresentationRow } from '../FormPresentationRow';
import { isOverviewPowerPair } from '../../shared/composition/overview-tile-edit';
import type { CompositionNode, RepeatNode, RepeatPaging } from '../../shared/composition/schema';
import { FormFlowFallbackRow, FormFlowRow } from '../flow-form/FormFlowRow';
import { FollowControlsRows } from './FollowControlsRows';
import { HttpRequestPicker } from '../connections/HttpRequestPicker';
import { HttpOperands } from '../connections/HttpValues';
import ScheduleEditorFields from './ScheduleEditorFields';
import BoundInputFields from './BoundInputFields';

/** The domains an entity field offers for a node type (spec 8.1: pre-set to the domains a field accepts). */
const domainsFor: Record<string, readonly string[]> = { 'action-tile': ['switch', 'input_boolean'], 'camera-tile': ['camera'], 'weather-panel': ['weather'] };

/**
 * The deep editors for the rows every node and page shares (spec section 8): the icon picker, the entity picker for a node's
 * data, the action editor ("When tapped") and the rule builder ("Visible when"). `path` is the node's own path; a field the
 * pickers cannot serve (a source that is not one entity) declines, and the generated control is used.
 */
export function useDeepRows(path: EditorPath): Record<string, RowOverride> {
  const { document, onChange } = useRows();
  const node = valueAt(document, path) as { type?: string; title?: string; binding?: { sourceId?: string } } | undefined;
  const names = useEntityNames();
  const overview = node?.type === 'state-tile' ? (node as Extract<CompositionNode, { type: 'state-tile' }>).props.overviewFace : undefined;
  const paging = node?.type === 'repeat' ? (node as RepeatNode).props.paging : undefined;
  const stack = node?.type === 'stack' ? node as Extract<CompositionNode, { type: 'stack' }> : undefined;
  const setPaging = (value: RepeatPaging) => onChange(replaceAt(document, [...path, 'props', 'paging'], value));
  const pagingButtonName = (key: 'previousLabel' | 'nextLabel', fallback: string): RowOverride => ({ label }) => {
    if (paging?.buttons !== 'regular-width') return null;
    return <LabeledRow label={label}><TextInput label={label} value={paging[key] ?? ''} placeholder={fallback} maxLength={240} onCommit={raw => {
      const { [key]: _name, ...rest } = paging;
      const name = raw.trim();
      setPaging(name ? { ...rest, [key]: name } : rest);
    }}/></LabeledRow>;
  };
  const optionalChoice = (fallback: string, choice: { value: string; label: string }): RowOverride => ({ path: at, value, label }) => {
    const parent = at.slice(0, -1);
    const key = String(at.at(-1));
    return <SelectField label={label} value={value === choice.value ? choice.value : ''}
      options={[{ value: '', label: fallback }, choice]} onChange={next => {
        const { [key]: _previous, ...rest } = valueAt(document, parent) as Record<string, Json>;
        onChange(replaceAt(document, parent, next === choice.value ? { ...rest, [key]: next } : rest));
      }}/>;
  };
  const itemName = node?.title ?? '';
  const action = ({ path: at, label }: { path: EditorPath; label: string }) => {
    const parent = valueAt(document, at.slice(0, -1)) as Json, parentSchema = selectedVariant(schemaAt(document, at.slice(0, -1)), parent);
    const bedSidePowerDisc = node?.type === 'state-tile' && at.at(-3) === 'discs' && at.at(-1) === 'action';
    return <ActionRow label={label} path={at} schema={schemaAt(document, at)} optional={!parentSchema.required?.includes(String(at.at(-1)))
      && node?.type !== 'action-tile'
      && !(at.at(-2) === 'overviewFace' && overview?.powerSourceId)}
      boundSourceId={node?.binding?.sourceId} bedSidePowerDisc={bedSidePowerDisc} itemName={itemName}/>;
  };
  // The data a node reads: the entity picker (friendly name first, the id second) with a "Models" group for the sources that are not one entity.
  const entity: RowOverride = ({ label, path: at }) => {
    const id = nodeSourceId(document, path);
    const choices = sourceChoices(document, path);
    return <SourceField label={label} path={at.join('/')} current={document.dataSources.find(source => source.id === id)} acceptsEntity={choices.acceptsEntity} models={choices.models}
      domains={domainsFor[String(node?.type)]} restrict={acceptedDomains(document, path, domainsFor)} onPickEntity={row => onChange(bindEntity(document, path, row.entityId))} onPickSource={sourceId => onChange(bindSource(document, path, sourceId))}/>;
  };
  return {
    'props.swipe.follow': ({ path: at }) => <FollowControlsRows path={at}/>,
    'props.follow': ({ path: at }) => <FollowControlsRows path={at}/>,
    action, onAction: action, offAction: action, quickLinksAction: action, profileAction: action,
    visibleWhen: ({ path: at, label }) => allowsStateVisibility(document, path)
      ? <VisibilityField label={label} path={path} itemName={itemName}/>
      : <ConditionField label={label} path={at} place="show" policy="show" itemName={itemName}/>,
    badge: ({ path: at, label }) => <BadgeField path={at} label={label} itemName={itemName}/>,
    enabledWhen: ({ path: at, label }) => <ConditionField label={label} path={[...at, 'condition']} place="enable" policy="enable" itemName={itemName}/>,
    activeWhen: ({ path: at, label }) => <ConditionField label={label} path={at} place="active" none={words.fromStyle} itemName={itemName}/>,
    filledWhen: ({ path: at, label }) => <ConditionField label={label} path={at} place="filled" none={words.fromStyle} itemName={itemName}/>,
    errorWhen: ({ path: at, label }) => <ConditionField label={label} path={at} place="error" none={words.fromStyle} itemName={itemName}/>,
    'icon.name': ({ path: at, value, label }) => <IconField label={label} symbol={String(value)} path={at.join('/')} onPick={symbol => onChange(replaceAt(document, at, symbol))}/>,
    ...(node?.type === 'bound-control' ? {
      // Changing the kind drops the fields the new kind does not use, so a Toggle never keeps a button's "When tapped".
      'props.kind': ({ path: at, value, label }: { path: EditorPath; value: Json; label: string }) => <><SelectField label={label} value={String(value)}
        options={boundControlKinds.map(kind => ({ value: kind, label: valueWords(kind) }))} onChange={kind => onChange(withBoundControlKind(document, path, kind as BoundControlKind))}/><BoundInputFields path={[...path, 'props']}/></>,
      // A toggle chooses between switch and check mark; a choice chooses between dropdown pill and segmented buttons.
      'props.face': ({ value, label }: { path: EditorPath; value: Json; label: string }) => {
        const props = valueAt(document, [...path, 'props']) as { kind?: string; options?: unknown[] } | undefined;
        if (props?.kind === 'choice') {
          const fallback = (props.options?.length ?? 0) <= 4 ? 'segmented' : 'dropdown';
          return <ChoiceRow label="Style" value={typeof value === 'string' ? value : fallback}
            options={[{ value: 'dropdown', label: 'Dropdown' }, { value: 'segmented', label: 'Segmented' }]}
            onChange={face => onChange(withBoundControlFace(document, path, face as 'dropdown' | 'segmented'))}/>;
        }
        return <ChoiceRow label={label} value={String(value)} options={[{ value: 'switch', label: 'Switch' }, { value: 'check', label: 'Check Mark' }]}
          onChange={face => onChange(withBoundControlFace(document, path, face as 'switch' | 'check'))}/>;
      },
    } : {}),
    ...(node?.type === 'schedule-editor' ? { 'props.storage': () => <ScheduleEditorFields path={[...path, 'props']}/> } : {}),
    ...(node?.type === 'local-tabs' ? { 'props.automatic': () => <OpensOn path={path} itemName={itemName}/>, 'props.fallbackTabId': () => <FallbackTab path={path}/> } : {}),
    ...(isList(node?.type) ? {
      // The List (studio-ux2, L-data): one inspector for `row-collection` and the app's own `collection`.
      'props.providerId': ({ label }: { label: string }) => <RowsFromRow path={path} label={label}/>,
      'props.refreshable': () => <RefreshableRow path={path}/>,
      'props.emptyMessage': () => <EmptyMessageRow path={path} itemName={itemName}/>,
      'props.rowAction': ({ path: at }: { path: EditorPath; label: string }) => action({ path: at, label: 'Row tapped' }),
      ...Object.fromEntries(['loadingText', 'emptyText', 'staleText', 'errorText', 'unavailableText'].map(key => [`props.${key}`, ({ path: at, value, label }: { path: EditorPath; value: Json; label: string }) =>
        <StateText node={String((valueAt(document, path) as { id: string }).id)} field={key} label={label} path={at} value={String(value ?? '')}/>])),
    } : {}),
    // The Repeat (`sh.repeat@1`): the records flow it draws, and the five words of its states.
    ...(node?.type === 'repeat' ? {
      'props.layout': () => null,
      'props.sections': () => null, 'props.search': () => null, 'props.filters': () => null, 'props.sort': () => null, 'props.swipeActions': () => null, 'props.checkable': () => null,
      'props.noMatchText': () => null, 'props.resetLabel': () => null,
      'props.providerId': ({ label }: { label: string }) => <RecordsFromRow path={path} label={label}/>,
      'props.placeholder.presentation': optionalChoice('Visible loading caption', { value: 'decorative', label: 'Decorative placeholders (spoken loading text)' }),
      'props.messageStyle': optionalChoice('Centered body', { value: 'leading-footnote', label: 'Leading footnote' }),
      'props.stalePresentation': optionalChoice('Show', { value: 'hidden', label: 'Hide' }),
      ...(paging ? {
        'props.paging.sizing': ({ label }: { label: string }) => <SelectField label={label} value={paging.sizing ?? ''}
          options={[{ value: '', label: 'Row width' }, { value: 'window-class', label: 'Window size class' }]} onChange={value => {
            const { sizing: _sizing, ...rest } = paging;
            setPaging(value === 'window-class' ? { ...rest, sizing: value } : rest);
          }}/>,
        'props.paging.buttons': ({ label }: { label: string }) => <SelectField label={label} value={paging.buttons ?? 'never'}
          options={[{ value: 'never', label: 'Never' }, { value: 'regular-width', label: 'At regular width' }]} onChange={value => {
            const { buttons: _buttons, buttonPlacement: _placement, previousLabel: _previous, nextLabel: _next, ...rest } = paging;
            setPaging(value === 'regular-width' ? { ...paging, buttons: value } : rest);
          }}/>,
        'props.paging.buttonPlacement': ({ label }: { label: string }) => paging.buttons !== 'regular-width' ? null
          : <SelectField label={label} value={paging.buttonPlacement ?? ''} options={[{ value: '', label: 'Beside the indicator' }, { value: 'edges', label: 'Strip edges' }]}
            onChange={value => {
              const { buttonPlacement: _placement, ...rest } = paging;
              setPaging(value === 'edges' ? { ...rest, buttonPlacement: value } : rest);
            }}/>,
        'props.paging.previousLabel': pagingButtonName('previousLabel', 'Previous page'),
        'props.paging.nextLabel': pagingButtonName('nextLabel', 'Next page'),
      } : {}),
      ...Object.fromEntries(['loadingText', 'emptyText', 'staleText', 'errorText', 'unavailableText'].map(key => [`props.${key}`, ({ path: at, value, label }: { path: EditorPath; value: Json; label: string }) =>
        <StateText node={String((valueAt(document, path) as { id: string }).id)} field={key} label={label} path={at} value={String(value ?? '')}/>])),
    } : {}),
    ...(node?.type === 'form' ? {
      'props.presentation': ({ path: at, label }) => <FormPresentationRow nodePath={path} fieldPath={at} label={label}/>,
      'props.flow': ({ path: at, label }) => <FormFlowRow nodePath={path} fieldPath={at} label="Form Flow"/>,
      'props.fallback': ({ path: at, label }) => <FormFlowFallbackRow nodePath={path} fieldPath={at} label={label}/>,
    } : {}),
    ...(node?.type === 'remote-image' ? { 'props.image': ({ path: at, value }) => <><HttpRequestPicker value={String((value as { requestId?: string })?.requestId ?? '')}
      onChange={requestId => onChange(replaceAt(document, at, { type: 'http-request', requestId, params: (value as { params?: unknown })?.params ?? {} }))}/>
      <HttpOperands label="Parameters (operand JSON)" value={(value as { params?: Record<string, import('../../shared/composition/schema').Operand> })?.params ?? {}}
        onChange={params => onChange(replaceAt(document, at, { type: 'http-request', requestId: (value as { requestId?: string })?.requestId ?? '', params }))}/></> } : {}),
    ...(stack ? {
      'props.actionScope': ({ label }: { label: string }) => !stack.action ? null : <SelectField
        label={label} value={stack.props.actionScope ?? ''} options={[{ value: '', label: 'Whole stack' }, { value: 'background', label: 'Passive space' }]}
        onChange={value => {
          const { actionScope: _scope, ...rest } = stack.props;
          onChange(replaceAt(document, [...path, 'props'], value === 'background' ? { ...rest, actionScope: value } : rest));
        }}/>,
    } : {}),
    'binding.sourceId': entity, 'props.sourceId': entity,
    'binding.entityId': ({ label, path: at, value }) => <EntityField label={label} path={at.join('/')} entityId={typeof value === 'string' ? value : undefined}
      domains={domainsFor[String(node?.type)]} restrict={acceptedDomains(document, path, domainsFor)} onPick={row => onChange(bindEntity(document, path, row.entityId))}/>,
    ...(overview ? {
      'props.overviewFace.powerSourceId': ({ label, path: at }: { label: string; path: EditorPath }) => {
        const status = document.dataSources.find(source => source.id === node?.binding?.sourceId);
        const powers = document.dataSources.filter(source => isOverviewPowerPair(status, source));
        const options = [{ value: '', label: 'None' }, ...powers.map(source => {
          const entityId = sourceEntity(source);
          const name = entityId && names.get(entityId);
          return { value: source.id, label: name ? `${name} · ${source.id}` : source.id };
        })];
        const value = overview.powerSourceId ?? '';
        if (value && !powers.some(source => source.id === value)) options.push({ value, label: value });
        const disabled = !value && (!overview.action || !powers.length);
        return <><SelectField label={label} value={value} options={options} disabled={disabled} onChange={id => {
          const { powerSourceId: _previous, ...face } = overview;
          onChange(replaceAt(document, at.slice(0, -1), id ? { ...face, powerSourceId: id } : face));
        }}/>
          {disabled && <p className="w2-caption">{overview.action ? 'No Light model matches this status source.' : 'Set where the tile opens before adding Power.'}</p>}</>;
      },
    } : {}),
  };
}
