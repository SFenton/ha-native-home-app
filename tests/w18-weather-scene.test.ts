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
  it('rotates arrow directions and compiles optional forecast placeholders', () => {
    const dial = (direction:'toward'|'from') => layoutDial({width:100,sweep:{start:270,length:360},scale:'degrees',pointer:{kind:'arrow',direction,value:0}});
    expect(dial('toward').needle?.rotation).toBe(360); expect(dial('from').needle?.rotation).toBe(540);
    const result = installTemplate(createCompositionDocument('w18'), weatherForecast);
    const ref = templateRef(weatherForecast,'ref',result.installed);
    expect(ref.args).toMatchObject({air:'sensor.placeholder_unconfigured',outlook:'sensor.placeholder_unconfigured'});
    expect(compileCompositionDocument({...result.document,pages:[{...result.document.pages[0],components:[ref]}]}).capabilities).toContain('sh.arc-waveform@1');
  });
});
