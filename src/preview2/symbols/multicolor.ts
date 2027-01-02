import { createElement, type ReactNode } from 'react';

type SymbolArt = { leadingInset: number; inheritsInk?: boolean; art: ReactNode };
const el = (tag: string, props: Record<string, unknown> = {}, ...children: ReactNode[]) => createElement(tag, props, ...children);
const cloudPath = 'M13 43h34c8 0 12-5 12-11 0-7-5-11-11-11-2-9-8-14-17-14-10 0-17 7-18 16C5 23 1 28 1 34c0 5 5 9 12 9Z';
const cloud = (x = 0, y = 0) => el('g', { transform: `translate(${x} ${y})` },
  el('path', { d: cloudPath, fill: 'var(--sh-mc-cloud-bottom, #d8e3f1)' }),
  el('path', { d: cloudPath, transform: 'translate(1 -1) scale(.96)', fill: 'var(--sh-mc-cloud-top, #ffffff)', opacity: .85 }),
  el('path', { d: cloudPath, fill: 'none', stroke: 'var(--sh-mc-cloud-stroke, #8fa7c3)', strokeOpacity: .8, strokeWidth: 1.2, strokeLinejoin: 'round' }));
const sun = (x = 0, y = 0, r = 11) => el('g', { transform: `translate(${x} ${y})` }, el('g', { stroke: 'var(--sh-mc-sun-ray, #ffb627)', strokeWidth: 3, strokeLinecap: 'round' }, ...Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return el('path', { key: i, d: `M${Math.cos(a) * (r + 4)} ${Math.sin(a) * (r + 4)}L${Math.cos(a) * (r + 8)} ${Math.sin(a) * (r + 8)}` }); })), el('circle', { r, fill: 'var(--sh-mc-sun, #ffcc37)', stroke: 'var(--sh-mc-sun-edge, #ffdf75)', strokeWidth: 1.5 }));
const moon = (x = 0, y = 0) => el('g', { transform: `translate(${x} ${y})` },
  el('path', { d: 'M11-16C0-17-9-8-8 3-7 15 7 19 16 10 3 10-3 0 11-16Z', fill: 'var(--sh-mc-moon-bottom, #d6b6ff)', stroke: 'var(--sh-mc-moon-edge, #c8d7ee)', strokeWidth: .8 }),
  el('path', { d: 'M11-16C0-17-9-8-8 3-7 15 7 19 16 10 3 10-3 0 11-16Z', transform: 'translate(.5 -.5) scale(.92)', fill: 'var(--sh-mc-moon-top, #ffe6a3)', opacity: .8 }));
const star = (x: number, y: number, size = 4) => el('path', { d: `M${x} ${y-size}l${size*.3} ${size*.7} ${size*.7} ${size*.3}-${size*.7} ${size*.3}-${size*.3} ${size*.7}-${size*.3}-${size*.7}-${size*.7}-${size*.3} ${size*.7}-${size*.3}Z`, fill: 'var(--sh-mc-star, #fff8d6)' });
const rain = (heavy = false) => el('g', { stroke: 'var(--sh-mc-precip, #59b6ff)', strokeWidth: heavy ? 4 : 3, strokeLinecap: 'round' }, ...[18, 31, 44].map((x, index) => el('path', { key: x, d: `M${x} ${43 + index % 2 * 3}l-4 10` })));
const snow = () => el('g', { stroke: 'var(--sh-mc-precip, #81d8ff)', strokeWidth: 2.5, strokeLinecap: 'round' }, ...[18, 32, 46].map(x => el('g', { key: x }, el('path', { d: `M${x} 44v13M${x-5} 47l10 7M${x+5} 47l-10 7` }))));
const bolt = () => el('path', { d: 'M34 29L22 43h10l-3 15 15-20H33l4-9Z', fill: 'var(--sh-mc-bolt, #ffcc37)', stroke: 'var(--sh-mc-bolt-edge, #ffea84)', strokeWidth: 1 });
const fog = () => el('g', { stroke: 'var(--sh-mc-fog, #b8d5ea)', strokeWidth: 3, strokeLinecap: 'round' }, ...[47, 54, 60].map(y => el('path', { key: y, d: `M10 ${y}h43` })));
const art = (leadingInset: number, ...children: ReactNode[]): SymbolArt => ({ leadingInset, art: el('g', {}, ...children) });
export const MULTICOLOR_SYMBOLS: Record<string, SymbolArt> = {
  'sun.max.fill': art(.075, sun(32, 32, 15)),
  'moon.stars.fill': art(.125, moon(28, 33), star(45, 15, 6), star(50, 33, 4), star(38, 47, 3)),
  'cloud.sun.fill': art(.05625, sun(42, 22, 11), cloud(3, 8)),
  'cloud.moon.fill': art(.059375, moon(43, 22), star(51, 10, 3), cloud(3, 8)),
  'cloud.fill': art(.075, cloud(3, 3)),
  'cloud.rain.fill': art(.075, cloud(3, -1), rain()),
  'cloud.moon.rain.fill': art(.059375, moon(43, 17), star(52, 8, 3), cloud(3, 0), rain()),
  'cloud.heavyrain.fill': art(.075, cloud(3, -1), rain(true)),
  'cloud.snow.fill': art(.075, cloud(3, -1), snow()),
  'cloud.sleet.fill': art(.075, cloud(3, -1), rain(), el('circle', { cx: 39, cy: 55, r: 3, fill: 'var(--sh-mc-precip, #a8e9ff)' })),
  'cloud.bolt.fill': art(.075, cloud(3, -1), bolt()),
  'cloud.bolt.rain.fill': art(.075, cloud(3, -1), bolt(), rain()),
  'cloud.fog.fill': art(.075, cloud(3, -3), fog()),
  'cloud.hail.fill': art(.075, cloud(3, -1), ...[18, 32, 46].map((x, i) => el('circle', { key: x, cx: x, cy: 48 + i % 2 * 7, r: 3.5, fill: 'var(--sh-mc-precip, #b7edff)' }))),
  wind: { leadingInset: .128125, inheritsInk: true, art: el('g', { stroke: 'currentColor', strokeWidth: 4, strokeLinecap: 'round', fill: 'none' }, el('path', { d: 'M10 22h32c12 0 12-15 2-15-5 0-8 3-8 6M8 33h42M12 44h22c10 0 10 13 2 13-4 0-6-2-7-4' })) },
  'smoke.fill': art(.05,
    el('path', { d: 'M4 37c-2-8 3-15 11-15 1-8 8-13 15-10 6 2 8 7 8 12 6 0 10 4 10 9 0 7-6 11-13 11H13c-5 0-8-3-9-7Z', fill: 'var(--sh-mc-cloud-bottom, #c6d4e7)', stroke: 'var(--sh-mc-cloud-stroke, #8fa7c3)', strokeWidth: 1.2 }),
    el('path', { d: 'M17 51c-2-7 2-13 9-15 0-8 7-14 15-12 6 1 10 6 10 12 6 1 10 6 10 12 0 7-6 12-14 12H27c-5 0-9-4-10-9Z', fill: 'var(--sh-mc-cloud-top, #f1f6fd)', stroke: 'var(--sh-mc-cloud-stroke, #8fa7c3)', strokeWidth: 1.2 }),
    el('path', { d: 'M27 38c1-6 6-10 12-9 5 1 8 5 8 10', fill: 'none', stroke: 'var(--sh-mc-cloud-top, #fff)', strokeWidth: 2, strokeLinecap: 'round', opacity: .8 })),
  'exclamationmark.triangle.fill': art(.1, el('path', { d: 'M29 7c1-2 5-2 7 0l24 44c1 3 0 5-3 5H7c-3 0-4-2-2-5Z', fill: 'var(--sh-mc-sun, #ffcc37)', stroke: 'var(--sh-mc-sun-edge, #ffe494)', strokeWidth: 2 }), el('path', { d: 'M32 22v16', stroke: '#5b3900', strokeWidth: 5, strokeLinecap: 'round' }), el('circle', { cx: 32, cy: 46, r: 3, fill: '#5b3900' })),
};
export const weatherSymbol = (condition: string): string => ({ sunny: 'sun.max.fill', 'clear-night': 'moon.stars.fill', partlycloudy: 'cloud.sun.fill', cloudy: 'cloud.fill', rainy: 'cloud.rain.fill', pouring: 'cloud.heavyrain.fill', snowy: 'cloud.snow.fill', 'snowy-rainy': 'cloud.sleet.fill', lightning: 'cloud.bolt.fill', 'lightning-rainy': 'cloud.bolt.rain.fill', fog: 'cloud.fog.fill', hail: 'cloud.hail.fill', windy: 'wind', 'windy-variant': 'wind', exceptional: 'exclamationmark.triangle.fill' }[condition] ?? 'cloud.fill');
