import type { EditorPath } from '../../composition-editor';
import type { FormFlowCamera } from '../../shared/composition/form-flow';
import type { Draft } from '../editors/draft';
import { TextInput } from '../editors/controls';
import { SelectMenu } from '../SelectMenu';
import ConditionField from '../expr/ConditionField';
import ActionList from './ActionList';

const Row = ({ label, children }: { label: string; children: React.ReactNode }) =>
  <div className="w2-picker-row"><span className="w2-row-label">{label}</span>{children}</div>;

/** What a camera field takes from the feed, and what runs with it. */
export default function CameraFields({ draft, path, itemName, camera, onChange, onType, operations, steps, draftKeys }: {
  draft: Draft; path: EditorPath; itemName: string; camera: FormFlowCamera; onChange(camera: FormFlowCamera): void;
  onType(type: FormFlowCamera['type']): void; operations?: readonly string[]; steps: readonly string[]; draftKeys: readonly string[];
}) {
  const number = (key: string, label: string, value: number) => <Row label={label}>
    <TextInput label={label} number value={String(value)} onCommit={raw => {
      if (raw !== '' && Number.isFinite(Number(raw))) onChange({ ...camera, [key]: Number(raw) } as FormFlowCamera);
    }}/></Row>;
  return <>
    <Row label="Takes"><SelectMenu label="Takes" value={camera.type} options={[
      { value: 'detect', label: 'A Value It Sees' }, { value: 'photo', label: 'A Photo' },
    ]} onChange={type => { if (type !== camera.type) onType(type as FormFlowCamera['type']); }}/></Row>
    {camera.type === 'detect' ? <>
      <Row label="Formats"><TextInput label="Formats" value={camera.formats.join(', ')} placeholder="org.iso.QRCode" onCommit={raw => {
        const formats = raw.split(',').map(item => item.trim()).filter(Boolean);
        if (formats.length) onChange({ ...camera, formats });
      }}/></Row>
      <Row label="While Looking"><TextInput label="While Looking" value={camera.activityText ?? ''} maxLength={80} onCommit={activityText => {
        const { activityText: _previous, ...rest } = camera;
        onChange(activityText ? { ...rest, activityText } : rest);
      }}/></Row>
      {number('cooldownMs', 'Cooldown (ms)', camera.cooldownMs)}
      <ConditionField label="Look When" path={[...path, 'armedWhen']} place="enable" itemName={itemName}/>
    </> : <>
      <Row label="Button"><TextInput label="Button" value={camera.shutterLabel} maxLength={40}
        onCommit={shutterLabel => { if (shutterLabel) onChange({ ...camera, shutterLabel }); }}/></Row>
      {number('maxSide', 'Longest Side (px)', camera.maxSide)}
      {number('quality', 'Quality', camera.quality)}
    </>}
    <ActionList draft={draft} path={[...path, camera.type === 'detect' ? 'onValue' : 'onCapture']}
      actions={camera.type === 'detect' ? camera.onValue : camera.onCapture} operations={operations} steps={steps} draftKeys={draftKeys}/>
  </>;
}
