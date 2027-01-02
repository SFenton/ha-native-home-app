import { describe, expect, it } from 'vitest';
import { project, unproject, inRegion, commitRect, nudge, clampPan, zoomAt, type Transform } from '../src/shared/composition/picture-surface-geometry';
const t: Transform = { width: 400, height: 200, aspect: 2, scale: 2.5, pan: [10, -5] };
describe('picture surface geometry', () => {
  it('round trips every quarter turn and flip', () => { for (const rotationDegrees of [0, 90, 180, 270] as const) for (const flipHorizontal of [false, true]) for (const flipVertical of [false, true]) { const v = { ...t, orientation: { rotationDegrees, flipHorizontal, flipVertical } }; expect(unproject(project([.2, .3], v), v)[0]).toBeCloseTo(.2, 12); } });
  it('uses even-odd rings and commits rounded editable rectangles', () => { expect(inRegion([.5, .5], [[[0, 0], [1, 0], [1, 1], [0, 1]], [[.2, .2], [.8, .2], [.8, .8], [.2, .8]]])).toBe(false); expect(commitRect([.111111, .111111, .3, .3])).toEqual([.11112, .11112, .3, .3]); });
  it('nudges at least two percent and clamps zoom', () => { expect(nudge([.1, .1, .3, .3], [1, 0], t)[0]).toBeCloseTo(.12); expect(zoomAt(t, 100, [200, 100], 1, 10).scale).toBe(10); expect(clampPan([1000, 1000], t)[0]).toBeLessThan(1000); });
});
