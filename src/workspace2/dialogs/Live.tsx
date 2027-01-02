import { createId as uid } from '../../shared/ids';
import { removeCompositionItem, replaceAt } from '../../composition-editor';
import { activityTints, type CompositionDocument } from '../../shared/composition/schema';
import { emptyExtensions } from '../../routes-editor';
import { Field, PlainSelect } from '../../ui';
import { usePush } from '../kit';
import { ObjectRows, useRows } from '../rows';
import { PushRow } from './parts';

type Activity = CompositionDocument['liveActivities'][number];
type Media = NonNullable<CompositionDocument['extensions']>['media'][number];

function TintField({ value, path, onChange }: { value: string; path: string; onChange: (next: string) => void }) {
  const custom = !activityTints.some(token => token === value);
  const choices = [{ value: 'engine', label: 'Engine' }, { value: 'neutral', label: 'Neutral' }, { value: 'teal', label: 'Teal' }, { value: 'cyan', label: 'Cyan' }, { value: 'blue', label: 'Blue' }, { value: 'purple', label: 'Purple' }, { value: 'pink', label: 'Pink' }, { value: 'green', label: 'Green' }, { value: 'orange', label: 'Orange' }, { value: 'yellow', label: 'Yellow' }, { value: 'custom', label: 'Custom' }];
  return <div className="field-leaf" data-field-path={path}>
    <Field label="Tint"><PlainSelect label="Tint" value={custom ? 'custom' : value} options={choices} onChange={next => onChange(next === 'custom' ? '#000000' : next)}/></Field>
    {custom && <Field label="Custom color" hint={!/^#[0-9A-Fa-f]{6}$/.test(value) ? 'Use #RRGGBB (six hex digits).' : undefined}>
      <input value={value} placeholder="#RRGGBB" aria-invalid={!/^#[0-9A-Fa-f]{6}$/.test(value)}
        onChange={event => onChange(event.target.value)}/>
    </Field>}
  </div>;
}

function ActivityFields({ id }: { id: string }) {
  const { document, onChange } = useRows();
  const push = usePush();
  const at = document.liveActivities.findIndex(item => item.id === id);
  if (at < 0) return null;
  return <>
    <ObjectRows path={['liveActivities', at]} owner="activity" overrides={{ tint: ({ path, value }) => <TintField value={String(value)} path={path.join('/')} onChange={next => onChange(replaceAt(document, path, next))}/> }}/>
    <div className="w2-row"><button type="button" className="w2-danger" onClick={() => { onChange(removeCompositionItem(document, ['liveActivities'], at)); push?.pop(); }}>Remove Activity</button></div>
  </>;
}

/** Media has no id of its own, and its entity is one of the fields, so it is found by its place in the list. */
function MediaFields({ at }: { at: number }) {
  const { document, onChange } = useRows();
  const push = usePush();
  if (!document.extensions?.media[at]) return null;
  return <>
    <ObjectRows path={['extensions', 'media', at]} owner="media-notification"/>
    <div className="w2-row"><button type="button" className="w2-danger" onClick={() => { onChange(removeCompositionItem(document, ['extensions', 'media'], at)); push?.pop(); }}>Remove Media</button></div>
  </>;
}

/** Project > Live Activities (spec 5.7): one row per job, then the media that notifies. */
export default function Live() {
  const { document, onChange } = useRows();
  const push = usePush();
  const media = document.extensions?.media ?? [];
  const addActivity = () => {
    const taken = new Set(document.liveActivities.map(item => item.jobId));
    let jobId = 'new-activity', n = 1;
    while (taken.has(jobId)) jobId = `new-activity-${++n}`;
    const made: Activity = { id: uid('activity'), jobId, type: 'activity-presentation@1', title: 'New activity', symbol: 'circle.dashed', tint: 'neutral', source: 'activity-engine@1', privacy: 'system-sensitive@1', updates: 'engine@1', intents: 'engine-safe@1' };
    onChange({ ...document, liveActivities: [...document.liveActivities, made] });
    push?.push({ title: made.title, body: <ActivityFields id={made.id}/> });
  };
  const addMedia = () => {
    const made: Media = { entityId: 'camera.demo_entry', title: 'Entry', liveLabel: 'Live', unavailableLabel: 'Unavailable' };
    const extensions = document.extensions ?? emptyExtensions();
    onChange({ ...document, extensions: { ...extensions, media: [...extensions.media, made] } });
    push?.push({ title: made.title, body: <MediaFields at={extensions.media.length}/> });
  };
  return <div className="w2-live">
    {document.liveActivities.length === 0 ? <p className="w2-empty">No Live Activities.</p> : <ul className="w2-list">{document.liveActivities.map(item =>
      <PushRow key={item.id} title={item.title} detail={item.jobId} onOpen={() => push?.push({ title: item.title, body: <ActivityFields id={item.id}/> })}/>)}</ul>}
    <div className="w2-actions"><button type="button" disabled={document.liveActivities.length >= 16} onClick={addActivity}>Add Activity</button></div>
    <section aria-label="Media notifications" className="w2-group"><h3 className="w2-group-title">Media notifications</h3>
      {media.length > 0 && <ul className="w2-list">{media.map((item, at) => <PushRow key={at} title={item.title} detail={item.entityId}
        onOpen={() => push?.push({ title: item.title, body: <MediaFields at={at}/> })}/>)}</ul>}
      <div className="w2-actions"><button type="button" disabled={media.length >= 32} onClick={addMedia}>Add Media</button></div>
    </section>
  </div>;
}
