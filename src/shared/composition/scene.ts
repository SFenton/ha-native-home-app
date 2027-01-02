export const scenePresets = ['sunny', 'night', 'clouds', 'fog', 'rain', 'storm', 'snow', 'wind', 'exceptional', 'neutral'] as const;
export type ScenePreset = typeof scenePresets[number];
export interface ScenePalette { top: [number, number, number]; bottom: [number, number, number] }
import palettes from '../../../contract/corpus/scene/palettes.json' with { type: 'json' };
export const scenePalettes = palettes as Record<ScenePreset, ScenePalette>;
export const resolveScenePreset = (value: unknown, previous: ScenePreset = 'neutral'): ScenePreset =>
  typeof value === 'string' && (scenePresets as readonly string[]).includes(value) ? value as ScenePreset : value === undefined ? previous : 'neutral';
export const scenePalette = (preset: ScenePreset, contrast = false): ScenePalette => {
  const palette = scenePalettes[preset];
  return contrast ? { top: palette.top.map(value => Math.round(value * .88)) as ScenePalette['top'], bottom: palette.bottom.map(value => Math.round(value * .88)) as ScenePalette['bottom'] } : palette;
};
export const sceneGradient = (preset: ScenePreset, contrast = false): string => {
  const palette = scenePalette(preset, contrast);
  return `linear-gradient(180deg, rgb(${palette.top.join(',')}), rgb(${palette.bottom.join(',')}))`;
};
