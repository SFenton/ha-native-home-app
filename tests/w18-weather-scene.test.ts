import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { scenePresets, scenePalettes, resolveScenePreset } from '../src/shared/composition/scene';
import { sceneFragment, sceneVertex } from '../src/shared/composition/scene-shader';
import { SceneClock } from '../src/preview2/scene-clock';
import { autoDomain, baselineY, monotonePath } from '../src/shared/composition/chart-math';
import { waveform } from '../src/shared/composition/arc-track-math';
import { layoutDial } from '../src/shared/composition/dial-math';
import { weatherForecast } from '../src/shared/composition/templates/weather-forecast';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import { installTemplate, templateRef } from '../src/shared/composition/templates/install';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { bodyNodes } from '../src/shared/composition/components';

describe('W18 generic scene and visualizations', () => {
  it('shares the exact shader and palette corpus and starts GLSL at byte zero', () => {
    expect(sceneVertex.startsWith('#version 300 es')).toBe(true); expect(sceneFragment.startsWith('#version 300 es')).toBe(true);
    expect(sceneFragment).toContain(readFileSync(new URL('../contract/corpus/scene/atmosphere.shader', import.meta.url), 'utf8').trim());
    expect(scenePalettes).toEqual(JSON.parse(readFileSync(new URL('../contract/corpus/scene/palettes.json', import.meta.url), 'utf8')));
    expect(scenePresets).toHaveLength(10); expect(resolveScenePreset('invalid')).toBe('neutral');
  });
  it('coalesces fades and pauses at a static frame', () => {
    const clock = new SceneClock(); clock.show('sunny'); clock.show('rain'); clock.show('storm'); for (let i=0;i<18;i++) clock.tick(.1);
    expect(clock.current).toBe('storm'); clock.pause('reduceMotion', true); clock.tick(.1); expect(clock.time).toBeCloseTo(1.8);
  });
  it('clears a queued preset when a paused scene snaps to a new target', () => {
    const clock = new SceneClock();
    clock.show('sunny'); clock.show('rain'); clock.pause('hidden', true); clock.show('storm');
    expect(clock.queued).toBeNull(); expect(clock.current).toBe('storm');
    clock.pause('hidden', false); clock.show('clouds');
    for (let index = 0; index < 20; index++) clock.tick(.1);
    expect(clock.current).toBe('clouds'); expect(clock.queued).toBeNull();
  });
  it('uses signed baselines, auto domains and monotone paths', () => {
    expect(autoDomain([10, 20], { padding: 0 })).toEqual({ base: 10, top: 20 });
    expect(baselineY(-20, 40, 60)).toBeCloseTo(40); expect(monotonePath([{x:0,y:1},{x:1,y:3},{x:2,y:2}])).toContain('C');
  });
  it('keeps short, equinox and long day slopes continuous and guards equal crossings', () => {
    for (const hours of [8.5, 12, 15]) {
      const wave = waveform({ box:[100,48], horizon:24, up:'2026-11-12T06:00:00Z', down:new Date(Date.parse('2026-11-12T06:00:00Z')+hours*3600000).toISOString(), now:Date.parse('2026-11-12T12:00:00Z')/1000 });
      expect(wave.marker).not.toBeNull(); expect(wave.points).toHaveLength(64);
    }
    const equal = waveform({box:[100,48],horizon:24,up:'2026-11-12T06:00:00Z',down:'2026-11-12T06:00:00Z',now:0});
    expect(equal.marker).toBeNull(); expect(equal.day).toBe(.5);
  });
  it('keeps midnight below the horizon and matches sunrise and sunset slopes', () => {
    for (const hours of [8.5, 12, 15]) {
      const wave = waveform({box:[100,48],horizon:24,up:'2026-11-12T06:00:00Z',down:new Date(Date.parse('2026-11-12T06:00:00Z')+hours*3600000).toISOString(),now:0});
      expect(wave.points[0][1]).toBe(wave.points.at(-1)![1]); expect(wave.points[0][1]).toBeGreaterThan(24);
      expect(wave.points.every((point, index) => !index || point[0] > wave.points[index-1][0])).toBe(true);
      for (const boundary of [(1-wave.day)/2, (1+wave.day)/2]) {
        const index = wave.points.findIndex(point => point[0] >= boundary);
        const before = (wave.points[index-1][1]-wave.points[index-2][1])/(wave.points[index-1][0]-wave.points[index-2][0]);
        const after = (wave.points[index+1][1]-wave.points[index][1])/(wave.points[index+1][0]-wave.points[index][0]);
        expect(Math.sign(before)).toBe(Math.sign(after)); expect(Math.abs(before/after)).toBeCloseTo(1, 1);
      }
    }
    const equinox = waveform({box:[100,48],horizon:24,up:'2026-11-12T06:00:00Z',down:'2026-11-12T18:00:00Z',now:0});
    expect(equinox.points[0]).toEqual([0,43.2]); expect(equinox.points.at(-1)).toEqual([1,43.2]);
  });
  it('rotates arrow directions and compiles optional forecast placeholders', () => {
    const dial = (direction:'toward'|'from') => layoutDial({width:100,sweep:{start:270,length:360},scale:'degrees',pointer:{kind:'arrow',direction,value:0}});
    expect(dial('toward').needle?.rotation).toBe(360); expect(dial('from').needle?.rotation).toBe(540);
    const result = installTemplate(createCompositionDocument('w18'), weatherForecast);
    const ref = templateRef(weatherForecast,'ref',result.installed);
    expect(ref.args).toMatchObject({air:'sensor.placeholder_unconfigured',outlook:'sensor.placeholder_unconfigured'});
    expect(compileCompositionDocument({...result.document,pages:[{...result.document.pages[0],components:[ref]}]}).capabilities).toContain('sh.arc-waveform@1');
  });
  it('canonicalizes optional empty and None answers without changing valid IDs', () => {
    const installed = installTemplate(createCompositionDocument('w18'), weatherForecast).installed;
    for (const input of ['', '   ', 'None', 'none', 'NONE']) {
      const ref = templateRef(weatherForecast, 'ref', installed, { entities: { air: input, outlook: input } });
      expect(ref.args).toMatchObject({ air: 'sensor.placeholder_unconfigured', outlook: 'sensor.placeholder_unconfigured' });
    }
    expect(templateRef(weatherForecast, 'ref', installed, { entities: { air: 'sensor.demo_air', outlook: 'sensor.demo_outlook' } }).args)
      .toMatchObject({ air: 'sensor.demo_air', outlook: 'sensor.demo_outlook' });
  });
  it('orders waveform points by x and coalesces a fade without replacing its active target', () => {
    const wave = waveform({ box:[100,48], horizon:24, up:'2026-11-12T06:00:00Z', down:'2026-11-12T18:00:00Z', now:1791784800 });
    expect(wave.points[0][0]).toBe(0); expect(wave.points.at(-1)![0]).toBe(1);
    expect(wave.points.every((point, index) => !index || point[0] > wave.points[index - 1][0])).toBe(true);
    const clock = new SceneClock(); clock.show('sunny'); clock.show('rain'); clock.show('storm');
    expect(clock.target).toBe('sunny'); expect(clock.queued).toBe('storm'); clock.tick(.1); expect(clock.target).toBe('sunny');
  });
  it('renders named forecast cards and generic unit-aware daily/hourly visualization', () => {
    const nodes = bodyNodes(weatherForecast.entry.node);
    for (const node of nodes.filter(item => item.type === 'stack' && item.props.surface?.type === 'module')) {
      expect(node.type === 'stack' && node.children.some(child => child.type === 'text' && child.props.style === 'section-title')).toBe(true);
    }
    const daily = nodes.find(node => node.id === 'day-rail-condition');
    expect(daily).toMatchObject({type:'linear-gauge',props:{fill:'span',gradient:'track',domain:{min:{type:'item',path:['weekLow']},max:{type:'item',path:['weekHigh']}},span:{start:{type:'item',path:['low']},size:{type:'item',path:['size']}}}});
    const precipitation = nodes.find(node => node.id === 'day-precip-precipitation');
    expect(precipitation).toMatchObject({type:'linear-gauge',props:{scale:'percent',span:{start:{type:'literal',value:0},size:{type:'item',path:['chance']}}}});
    expect(nodes.find(node => node.id === 'hour-symbol-wind')).toMatchObject({type:'symbol',props:{rotate:{type:'math',op:'add',args:[{type:'item',path:['bearing']},{type:'literal',value:180}]}}});
    expect(nodes.find(node => node.id === 'accum-chart')).toMatchObject({type:'chart',props:{domain:{type:'two-step',minimumStep:{type:'literal',value:.01}},series:{y:{type:'item',path:['total']}}}});
    expect(weatherForecast.entry.flows?.find(flow => flow.id === 'hours')?.inputs.steps).toEqual(expect.arrayContaining([expect.objectContaining({op:'running-sum',into:'total'})]));
  });
});
