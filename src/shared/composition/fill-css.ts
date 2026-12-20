/**
 * The CSS a solid look draws as: `rgb()` for an exact colour, `light-dark()` of two `rgb()` for a `solid-appearance` pair
 * (`sh.solid-appearance@1`). `light-dark()` follows the `color-scheme` of the element the colour lands on, so the preview needs no appearance state of its own.
 * Anything that is not an exact colour (the standard fill, a rule, nothing) is undefined.
 */
type Rgb = { type?: string; red?: number; green?: number; blue?: number };
type Look = Rgb | { type?: string; light?: Rgb; dark?: Rgb } | undefined | null;

const channels = (fill: Rgb | undefined) => fill?.type === 'solid-rgb' ? `rgb(${fill.red} ${fill.green} ${fill.blue})` : undefined;

/** The CSS colour of `fill`, or undefined when it is not an exact colour. */
export function solidColor(fill: unknown): string | undefined {
  const look = fill as Look;
  if (look?.type === 'solid-appearance') {
    const pair = look as { light?: Rgb; dark?: Rgb }, light = channels(pair.light), dark = channels(pair.dark);
    return light && dark ? `light-dark(${light}, ${dark})` : undefined;
  }
  return channels(look as Rgb | undefined);
}

type RGB = [number, number, number];
const dark: RGB = [28, 28, 30], white: RGB = [255, 255, 255];
const color = (rgb: RGB) => `#${rgb.map(channel => channel.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
const rgb = (fill: Rgb | undefined): RGB | undefined => fill?.type === 'solid-rgb' && typeof fill.red === 'number' && typeof fill.green === 'number' && typeof fill.blue === 'number' ? [fill.red, fill.green, fill.blue] : undefined;
const over = (front: RGB, back: RGB, opacity: number): RGB => front.map((channel, index) => channel * opacity + back[index] * (1 - opacity)) as RGB;
const luminance = (value: RGB) => value.map(channel => {
  const c = channel / 255;
  return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
}).reduce((sum, channel, index) => sum + channel * [.2126, .7152, .0722][index], 0);
/** WCAG contrast, also useful to test ink composited against a resolved ground. */
export function contrast(a: RGB, b: RGB): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}
export const alphaInk = (ink: string, alpha: number) => `color-mix(in srgb, ${ink} ${alpha * 100}%, transparent)`;
const backgrounds = (fill: RGB, surface: 'page' | 'sheet') => surface === 'sheet' ? [fill] : ([ [117.3, 117.3, 117.3], [17, 23, 35] ] as RGB[]).map(back => over(fill, over(dark, back, .50), .78));
const choose = (fill: RGB, surface: 'page' | 'sheet') => {
  const grounds = backgrounds(fill, surface);
  const score = (ink: RGB) => Math.min(...grounds.map(ground => contrast(ink, ground)));
  return score(white) >= score(dark) ? white : dark;
};
const tokens = (ink: RGB) => ({
  primary: color(ink), secondary: alphaInk(color(ink), .85), glyph: alphaInk(color(ink), .85),
  restDiscBg: ink === white ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.10)', restDiscGlyph: color(ink),
  restDiscOnGlyph: ink === white ? '#1C1C1E' : '#FFFFFF',
});
const pairToken = (a: string, b: string) => `light-dark(${a}, ${b})`;
/** The ground's primary, secondary, glyph and rest-disc inks, matching the native analytic finish. */
export function onGroundInk(fill: unknown, surface: 'page' | 'sheet' = 'page') {
  const look = fill as Look;
  if (look?.type === 'solid-appearance') {
    const pair = look as { light?: Rgb; dark?: Rgb }, light = rgb(pair.light), dark = rgb(pair.dark);
    if (!light || !dark) return undefined;
    const a = tokens(choose(light, surface)), b = tokens(choose(dark, surface));
    return Object.fromEntries(Object.entries(a).map(([key, value]) => [key, pairToken(value, b[key as keyof typeof b])])) as ReturnType<typeof tokens>;
  }
  const exact = rgb(look as Rgb | undefined);
  return exact ? tokens(choose(exact, surface)) : undefined;
}
