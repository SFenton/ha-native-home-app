import { useState } from 'react';

export default function SimulatedScanner({ armed, onScan }: { armed: boolean; onScan: (code: string) => void }) {
  const [code, setCode] = useState('1234567890123');
  return <div className="sh-flow-camera" data-armed={armed || undefined}>
    <span className="sh-flow-camera-label">Simulated scanner · {armed ? 'Armed' : 'Disarmed'}</span>
    <label><span className="sh-sr">Simulate scan code</span>
      <input aria-label="Simulate scan code" value={code} onChange={event => setCode(event.target.value)}/></label>
    <button type="button" data-testid="scan.simulate" disabled={!armed} onClick={() => onScan(code)}>Simulate scan</button>
  </div>;
}
