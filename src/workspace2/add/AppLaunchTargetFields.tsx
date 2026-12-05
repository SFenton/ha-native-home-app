import type { CompositionDocument } from '../../shared/composition/schema';
import { appLaunchCatalog, appLaunchSources, type AppLaunchTarget } from '../../shared/composition/app-launch-tile-edit';
import { SelectField, TextField } from '../../ui';

/** Choose only Media Remote sources. An installed provider can only be checked by the reader. */
export default function AppLaunchTargetFields({ document, target, onChange }: {
  document: CompositionDocument; target: AppLaunchTarget; onChange: (target: AppLaunchTarget) => void;
}) {
  const sources = appLaunchSources(document);
  if (!sources.length) return <p className="w2-caption">Add a Media Remote model in Data first.</p>;
  const source = sources.find(item => item.id === target.sourceId);
  const catalog = source && appLaunchCatalog(document, source);
  const appOptions = [{ value: '', label: 'Choose an App' }, ...(catalog ?? []).map(app => ({ value: app.title, label: app.title }))];
  if (target.key && catalog && !catalog.some(app => app.title === target.key)) {
    appOptions.push({ value: target.key, label: `${target.key} (not in catalog)` });
  }
  return <>
    <SelectField label="Media Remote" value={target.sourceId} options={[
      { value: '', label: 'Choose a Source' },
      ...sources.map(item => ({ value: item.id, label: `${item.id} (${item.inputs.providerId})` })),
    ]} onChange={sourceId => onChange({ sourceId, key: '' })}/>
    {source && (catalog ? <>
      <SelectField label="App" value={target.key} options={appOptions}
        onChange={key => onChange({ ...target, key })}/>
      {!catalog.length && <p className="w2-caption">No app from this catalog can be used for this tile.</p>}
    </> : <>
      <TextField label="App Key" value={target.key} maxLength={80} onChange={key => onChange({ ...target, key })}/>
      <p className="w2-caption">This catalog is installed on the app. Enter its exact app title; the reader checks it before accepting the tile.</p>
    </>)}
  </>;
}
