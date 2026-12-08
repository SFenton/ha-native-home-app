import { FAKE_CAPTURE } from '../fixtures/formflow-story';

export default function SimulatedCapture({ label, disabled, onCapture }: {
  label: string; disabled?: boolean; onCapture: (dataUrl: string) => void;
}) {
  return <div className="sh-flow-camera">
    <span className="sh-flow-camera-label">Simulated camera</span>
    <button type="button" disabled={disabled} onClick={() => onCapture(FAKE_CAPTURE)}>{label}</button>
  </div>;
}
