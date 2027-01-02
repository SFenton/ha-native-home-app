import { createElement, type ReactNode } from 'react';

type SymbolArt = { leadingInset: number; inheritsInk?: boolean; art: ReactNode };
const el = (tag: string, props: Record<string, unknown> = {}, ...children: ReactNode[]) => createElement(tag, props, ...children);
const cloud = (x = 0, y = 0, color = '#e5edf7') => el('g', { transform: `translate(${x} ${y})` }, el('path', { d: 'M13 43h34c8 0 12-5 12-11 0-7-5-11-11-11-2-9-8-14-17-14-10 0-17 7-18 16C5 23 1 28 1 34c0 5 5 9 12 9Z', fill: color, stroke: '#8fa7c3', strokeOpacity: .8, strokeWidth: 1.5, strokeLinejoin: 'round' }));
const sun = (x = 0, y = 0, r = 11) => el('g', { transform: `translate(${x} ${y})` }, el('g', { stroke: '#ffb627', strokeWidth: 3, strokeLinecap: 'round' }, ...Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return el('path', { key: i, d: `M${Math.cos(a) * (r + 4)} ${Math.sin(a) * (r + 4)}L${Math.cos(a) * (r + 8)} ${Math.sin(a) * (r + 8)}` }); })), el('circle', { r, fill: '#ffcc37', stroke: '#ffdf75', strokeWidth: 1.5 }));
const moon = (x = 0, y = 0) => el('g', { transform: `translate(${x} ${y})` }, el('path', { d: 'M11-16C0-17-9-8-8 3-7 15 7 19 16 10 3 10-3 0 11-16Z', fill: '#ffe28b' }));
const star = (x: number, y: number, size = 4) => el('path', { d: `M${x} ${y-size}l${size*.3} ${size*.7} ${size*.7} ${size*.3}-${size*.7} ${size*.3}-${size*.3} ${size*.7}-${size*.3}-${size*.7}-${size*.7}-${size*.3} ${size*.7}-${size*.3}Z`, fill: '#ffe28b' });
const rain = (heavy = false) => el('g', { stroke: '#59b6ff', strokeWidth: heavy ? 4 : 3, strokeLinecap: 'round' }, ...[18, 31, 44].map((x, index) => el('path', { key: x, d: `M${x} ${43 + index % 2 * 3}l-4 10` })));
const snow = () => el('g', { stroke: '#81d8ff', strokeWidth: 2.5, strokeLinecap: 'round' }, ...[18, 32, 46].map(x => el('g', { key: x }, el('path', { d: `M${x} 44v13M${x-5} 47l10 7M${x+5} 47l-10 7` }))));
const bolt = () => el('path', { d: 'M34 29L22 43h10l-3 15 15-20H33l4-9Z', fill: '#ffd23b', stroke: '#ffea84', strokeWidth: 1 });
const fog = () => el('g', { stroke: '#b8d5ea', strokeWidth: 3, strokeLinecap: 'round' }, ...[47, 54, 60].map(y => el('path', { key: y, d: `M10 ${y}h43` })));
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
  'cloud.sleet.fill': art(.075, cloud(3, -1), rain(), el('circle', { cx: 39, cy: 55, r: 3, fill: '#a8e9ff' })),
  'cloud.bolt.fill': art(.075, cloud(3, -1), bolt()),
  'cloud.bolt.rain.fill': art(.075, cloud(3, -1), bolt(), rain()),
  'cloud.fog.fill': art(.075, cloud(3, -3), fog()),
  'cloud.hail.fill': art(.075, cloud(3, -1), ...[18, 32, 46].map((x, i) => el('circle', { key: x, cx: x, cy: 48 + i % 2 * 7, r: 3.5, fill: '#b7edff' }))),
  wind: { leadingInset: .128125, inheritsInk: true, art: el('g', { stroke: 'currentColor', strokeWidth: 4, strokeLinecap: 'round', fill: 'none' }, el('path', { d: 'M10 22h32c12 0 12-15 2-15-5 0-8 3-8 6M8 33h42M12 44h22c10 0 10 13 2 13-4 0-6-2-7-4' })) },
  'smoke.fill': art(.05, el('g', { fill: 'none', stroke: '#bcc9db', strokeWidth: 5, strokeLinecap: 'round' }, el('path', { d: 'M8 50c12-9 17 8 28-1s12-13 20-8M8 33c12-9 17 8 28-1s12-13 20-8M8 16c12-9 17 8 28-1s12-13 20-8' }))),
  'exclamationmark.triangle.fill': art(.1, el('path', { d: 'M29 7c1-2 5-2 7 0l24 44c1 3 0 5-3 5H7c-3 0-4-2-2-5Z', fill: '#ffcc37', stroke: '#ffe494', strokeWidth: 2 }), el('path', { d: 'M32 22v16', stroke: '#5b3900', strokeWidth: 5, strokeLinecap: 'round' }), el('circle', { cx: 32, cy: 46, r: 3, fill: '#5b3900' })),
};
export const weatherSymbol = (condition: string): string => ({ sunny: 'sun.max.fill', 'clear-night': 'moon.stars.fill', partlycloudy: 'cloud.sun.fill', cloudy: 'cloud.fill', rainy: 'cloud.rain.fill', pouring: 'cloud.heavyrain.fill', snowy: 'cloud.snow.fill', 'snowy-rainy': 'cloud.sleet.fill', lightning: 'cloud.bolt.fill', 'lightning-rainy': 'cloud.bolt.rain.fill', fog: 'cloud.fog.fill', hail: 'cloud.hail.fill', windy: 'wind', 'windy-variant': 'wind', exceptional: 'exclamationmark.triangle.fill' }[condition] ?? 'cloud.fill');
