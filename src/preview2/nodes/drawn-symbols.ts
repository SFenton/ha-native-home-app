import { createLucideIcon } from 'lucide-react';

/** SF symbols with no lucide glyph that reads as them, drawn on the same 24 point box. A filled part takes the ink and no stroke. */
const dot = (cx: number, cy: number, r: number): [elementName: 'circle', attrs: Record<string, string>] =>
  ['circle', { cx: String(cx), cy: String(cy), r: String(r), fill: 'currentColor', stroke: 'none', key: `${cx}-${cy}` }];

/** `aqi.medium`: a hexagon of dots, larger towards the middle. */
export const AqiMedium = createLucideIcon('AqiMedium', [
  dot(12, 12, 1.45),
  ...([[12, 7.2], [16.1, 9.6], [16.1, 14.4], [12, 16.8], [7.9, 14.4], [7.9, 9.6]] as const).map(([x, y]) => dot(x, y, 1.25)),
  ...([[12, 2.4], [16.1, 4.8], [20.2, 7.2], [20.2, 12], [20.2, 16.8], [16.1, 19.2], [12, 21.6], [7.9, 19.2], [3.8, 16.8], [3.8, 12], [3.8, 7.2], [7.9, 4.8]] as const).map(([x, y]) => dot(x, y, .95)),
]);

/** `air.purifier`: a cabinet with a grille, a lamp and air leaving its side. */
export const AirPurifier = createLucideIcon('AirPurifier', [
  ['path', { d: 'M16 13v5.5a2.5 2.5 0 0 1-2.5 2.5h-8A2.5 2.5 0 0 1 3 18.5V5.5A2.5 2.5 0 0 1 5.5 3h8A2.5 2.5 0 0 1 15.8 4.5', key: 'body' }],
  ['path', { d: 'M5.5 21v1M13.5 21v1M6 14.5h3M10.5 14.5h2.5M6 17.5h3M10.5 17.5h2.5', key: 'grille' }],
  ['path', { d: 'M11 7c3 1.5 5.5-1.5 10 0M11 10.5c3 1.5 5.5-1.5 10 0', key: 'air' }],
  dot(6.8, 6.8, 1.1),
]);

/** The alert severities' filled SF symbols: the cutout follows the alert ground, not the icon ink. */
const cutout = 'var(--sh-alert-cutout, #fff)';
export const AlertInfo = createLucideIcon('AlertInfo', [
  ['circle', { cx: '12', cy: '12', r: '10', fill: 'currentColor', stroke: 'none', key: 'disc' }],
  ['path', { d: 'M12 11v6', stroke: cutout, strokeWidth: '2', strokeLinecap: 'round', key: 'stem' }],
  ['circle', { cx: '12', cy: '7.5', r: '1.2', fill: cutout, stroke: 'none', key: 'dot' }],
]);
export const AlertWarning = createLucideIcon('AlertWarning', [
  ['path', { d: 'M10.3 3.9a2 2 0 0 1 3.4 0l8 14A2 2 0 0 1 20 21H4a2 2 0 0 1-1.7-3.1z', fill: 'currentColor', stroke: 'none', key: 'triangle' }],
  ['path', { d: 'M12 9v5', stroke: cutout, strokeWidth: '2', strokeLinecap: 'round', key: 'stem' }],
  ['circle', { cx: '12', cy: '17.5', r: '1.1', fill: cutout, stroke: 'none', key: 'dot' }],
]);
export const AlertError = createLucideIcon('AlertError', [
  ['circle', { cx: '12', cy: '12', r: '10', fill: 'currentColor', stroke: 'none', key: 'disc' }],
  ['path', { d: 'M12 6.5v7', stroke: cutout, strokeWidth: '2', strokeLinecap: 'round', key: 'stem' }],
  ['circle', { cx: '12', cy: '17', r: '1.2', fill: cutout, stroke: 'none', key: 'dot' }],
]);
