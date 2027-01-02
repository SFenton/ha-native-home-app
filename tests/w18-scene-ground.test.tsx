// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SceneGround } from '../src/preview2/SceneGround';
import { RenderCtx } from '../src/preview2/render-context';
import { createEnvironment } from '../src/preview2/projections';
import { createSelectionStore } from '../src/preview2/selection-store';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import TemplatePreview from '../src/workspace2/add/TemplatePreview';
import { weatherForecast } from '../src/shared/composition/templates/weather-forecast';

const calls = vi.hoisted(() => ({ draw: vi.fn(() => true), dispose: vi.fn() }));
vi.mock('../src/preview2/scene-gl', () => ({ SceneGL: class { draw = calls.draw; dispose = calls.dispose; } }));
afterEach(() => { vi.unstubAllGlobals(); calls.draw.mockClear(); });

it('redraws a changed preset at t=4 under reduced motion', () => {
  vi.stubGlobal('navigator', { userAgent: 'test' });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {} }));
  const document = createCompositionDocument('scene');
  const context = { mode:'use' as const, house:{}, overlay:{entities:{},local:{}}, env:createEnvironment(document,{}), store:createSelectionStore(), field:()=>undefined, local:()=>undefined, run:()=>{}, previous:new Map() };
  const view = (preset:string) => <RenderCtx.Provider value={context}><SceneGround preset={{type:'literal',value:preset}} top/></RenderCtx.Provider>;
  const mounted = render(view('sunny'));
  expect(calls.draw).toHaveBeenCalledWith(4,'sunny','sunny',1,false);
  mounted.rerender(view('rain'));
  expect(calls.draw).toHaveBeenLastCalledWith(4,'rain','rain',1,false);
  mounted.unmount(); expect(calls.dispose).toHaveBeenCalled();
});

it('renders a populated sheet and scene inside Ready-Made preview', () => {
  const view = render(<TemplatePreview template={weatherForecast}/>);
  expect(view.container.querySelector('.sh-sheet')).not.toBeNull();
  expect(view.container.querySelector('.sh-scene-ground')).not.toBeNull();
  expect(view.container.textContent).toContain('Highlights');
  expect(view.container.textContent).toContain('Next 24 Hours');
});
