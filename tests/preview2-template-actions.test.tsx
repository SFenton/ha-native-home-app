// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import homeDomains from '../src/preview2/fixtures/home-domains.json';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { emptyOverlay, houseFrom, type Overlay } from '../src/preview2/projections';
import type { CompositionDocument } from '../src/shared/composition/schema';
import { installTemplate, securitySystem, templateRef } from '../src/shared/composition/templates';

afterEach(cleanup);
const home = homeDomains.document as unknown as CompositionDocument;
const base = home.pages[0];
const installed = installTemplate(home, securitySystem);
const ref = (id: string) => templateRef(securitySystem, id, installed.installed, { entityId: `alarm_control_panel.demo_${id}` });
const document_ = { ...installed.document, navigation: { ...home.navigation, tabs: [], initialPageId: base.id, initialTabId: null },
  pages: [{ ...base, toolbar: { type: 'inherit' }, components: [ref('one'), ref('two')] }], modals: [] } as unknown as CompositionDocument;
const house = houseFrom({ states: ['one', 'two'].map(name => ({ entityId: `alarm_control_panel.demo_${name}`, name, state: 'disarmed' })) });

function Shown() {
  const [overlay, setOverlay] = useState<Overlay>(emptyOverlay);
  return <Preview2 document={document_} mode="use" surface={{ kind: 'page', id: base.id }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
    window={previewWindows[0]} bezel={false} house={house} overlay={overlay} onOverlayChange={setOverlay}/>;
}
const states = (container: HTMLElement) => [...container.querySelectorAll('.sh-text-title2')].map(item => item.textContent);

describe('an action ruled by a source its template owns', () => {
  it('runs for the place that was pressed, and asks first where it says so', () => {
    const { container } = render(<Shown/>);
    expect(states(container)).toEqual(['Disarmed', 'Disarmed']);
    fireEvent.click(screen.getAllByRole('button', { name: /^Away/ })[1]);
    expect(states(container)).toEqual(['Disarmed', 'Armed Away']);
    fireEvent.click(screen.getAllByRole('button', { name: /^Disarm/ })[1]);
    expect(screen.getByTestId('sim-alert').textContent).toContain('Disarm the Security System?');
    expect(states(container)).toEqual(['Disarmed', 'Armed Away']);
  });
});
