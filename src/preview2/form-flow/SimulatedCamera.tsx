import { useState } from 'react';
import { ScanLine } from 'lucide-react';
import type { FormFlowCamera } from '../../shared/composition/form-flow';
import { FAKE_CAPTURE } from '../fixtures/formflow-story';

/** The app's camera card without hardware: a typed value stands in for a detected one, a tiny JPEG for a photo. */
export default function SimulatedCamera({ label, camera, armed, onValue, onCapture }: {
  label: string; camera: FormFlowCamera; armed: boolean; onValue: (value: string) => void; onCapture: (dataUrl: string) => void;
}) {
  const [value, setValue] = useState('1234567890123');
  return <div className="sh-flow-camera" role="group" aria-label={label}>
    <div className="sh-flow-camera-card" data-armed={armed || undefined}>
      <ScanLine size={56} strokeWidth={1.25} aria-hidden/>
      {camera.type === 'detect' && <>
        <input aria-label="Simulated value" value={value} onChange={event => setValue(event.target.value)}/>
        <button type="button" data-testid="formCamera.simulate" disabled={!armed} onClick={() => onValue(value)}>Simulate</button>
        {armed && camera.activityText && <span className="sh-flow-camera-pill"><i className="sh-spinner"/>{camera.activityText}</span>}
      </>}
    </div>
    {camera.type === 'photo' && <button type="button" disabled={!armed} onClick={() => onCapture(FAKE_CAPTURE)}>{camera.shutterLabel}</button>}
  </div>;
}
