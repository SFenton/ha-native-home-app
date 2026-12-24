import { describe, expect, it } from 'vitest';
import { adjust, bubbleText, crossesDetent, formatSwipe, releasePlans, snap, valueAtX } from '../src/preview2/tile-swipe';
import { defaultDetent, detentOf, isMultipleOf, swipeSteps } from '../src/shared/composition/tile-swipe';

const percent = { min: 0, max: 100, step: 1 };
const setpoint = { min: 60, max: 85, step: 0.5 };

describe('the maths of a tile swipe', () => {
  it('reads the value at x, absolute, at the three computed tile widths', () => {
    for (const width of [150, 179, 192]) {
      expect(valueAtX(0, width, percent)).toBe(0);
      expect(valueAtX(width, width, percent)).toBe(100);
      expect(valueAtX(width / 2, width, percent)).toBe(50);
    }
    expect(valueAtX(179 * 0.4, 179, percent)).toBe(40);
    expect(valueAtX(150 * 0.123, 150, percent)).toBe(12);
  });
  it('clamps a finger past both edges', () => {
    expect(valueAtX(-40, 150, percent)).toBe(0);
    expect(valueAtX(400, 150, percent)).toBe(100);
    expect(valueAtX(10, 0, percent)).toBe(0);
  });
  it('snaps to the step: 1 and 0.5, with no float noise', () => {
    expect(snap(12.6, percent)).toBe(13);
    expect(snap(72.26, setpoint)).toBe(72.5);
    expect(snap(72.24, setpoint)).toBe(72);
    expect(valueAtX(75, 150, setpoint)).toBe(72.5);
    expect(snap(33, { min: 0, max: 100, step: 10 })).toBe(30);
    expect(snap(0.3, { min: 0, max: 1, step: 0.1 })).toBe(0.3);
  });
  it('mirrors right to left: the minimum stays on the leading edge', () => {
    expect(valueAtX(0, 150, percent, true)).toBe(100);
    expect(valueAtX(150, 150, percent, true)).toBe(0);
    expect(valueAtX(37.5, 150, percent, true)).toBe(75);
  });
  // The map runs across the tile's DRAWN track — the band and grabber's track, inset from the tile's edges by whatever the tile
  // reserves (a chevron, a disc strip): the track's visual ends are the range's ends, not the tile's full width.
  it('maps across the drawn track: its visual ends are the range\'s ends', () => {
    const track = { leading: 3, trailing: 64 }; // a tile reserving a disc strip: the track spans [3, 136] of a 200-wide tile
    expect(valueAtX(3, 200, percent, false, track)).toBe(0);
    expect(valueAtX(136, 200, percent, false, track)).toBe(100);
    expect(valueAtX(69.5, 200, percent, false, track)).toBe(50);
    // The tile's full-width midpoint is not the track's midpoint: 100 of 200 sits at 73% of the [3, 136] track.
    expect(valueAtX(100, 200, percent, false, track)).toBe(73);
  });
  it('clamps a finger past either end of the drawn track', () => {
    const track = { leading: 3, trailing: 64 };
    expect(valueAtX(-40, 200, percent, false, track)).toBe(0);
    expect(valueAtX(240, 200, percent, false, track)).toBe(100);
    // A tile that reserves the whole width has no map: the minimum.
    expect(valueAtX(50, 60, percent, false, { leading: 30, trailing: 40 })).toBe(0);
  });
  it('mirrors right to left across the drawn track: the minimum stays on the leading edge', () => {
    const track = { leading: 3, trailing: 64 };
    expect(valueAtX(3, 200, percent, true, track)).toBe(100);
    expect(valueAtX(136, 200, percent, true, track)).toBe(0);
    expect(valueAtX(69.5, 200, percent, true, track)).toBe(50);
    // A finger past the trailing edge clamps to the minimum; past the leading edge, to the maximum.
    expect(valueAtX(240, 200, percent, true, track)).toBe(0);
    expect(valueAtX(-40, 200, percent, true, track)).toBe(100);
  });
  it('ticks when the snapped value crosses a detent line, either way, ends included', () => {
    const range = percent;
    expect(crossesDetent(5, 15, range, 10)).toBe(true);
    expect(crossesDetent(15, 5, range, 10)).toBe(true);
    expect(crossesDetent(11, 19, range, 10)).toBe(false);
    expect(crossesDetent(95, 100, range, 10)).toBe(true);
    expect(crossesDetent(5, 0, range, 10)).toBe(true);
    expect(crossesDetent(0, 0, range, 10)).toBe(false);
    expect(crossesDetent(0, 5, range, 10)).toBe(false);
    expect(crossesDetent(10, 9, range, 10)).toBe(true);
    // A fast flick across many lines is one tick for the sample.
    expect(crossesDetent(2, 98, range, 10)).toBe(true);
  });
  it('has no tick on the first sample', () => {
    expect(crossesDetent(undefined, 50, percent, 10)).toBe(false);
  });
  it('steps a detent at a time and stops at the ends', () => {
    expect(adjust(45, 1, percent, 10)).toBe(55);
    expect(adjust(45, -1, percent, 10)).toBe(35);
    expect(adjust(95, 1, percent, 10)).toBe(100);
    expect(adjust(3, -1, percent, 10)).toBe(0);
    expect(adjust(72, 1, setpoint, 1)).toBe(73);
  });
  it('plans nothing for a release at the shown value', () => {
    expect(releasePlans(40, 40)).toBe(false);
    expect(releasePlans(40, 41)).toBe(true);
    expect(releasePlans(undefined, 41)).toBe(true);
    expect(releasePlans(72.5, 72.5)).toBe(false);
  });
  it('writes the value\'s words: "Off" at 0 on the light tile, the format elsewhere', () => {
    expect(bubbleText('state', 0, undefined)).toBe('0');
    expect(bubbleText('state', 45, undefined)).toBe('45');
    expect(bubbleText('state', 0, undefined, 'Dark')).toBe('Dark');
    expect(bubbleText('state', 45, undefined, undefined)).toBe('45');
    expect(bubbleText('state', 72.5, '{value}°')).toBe('72.5°');
    expect(formatSwipe(undefined, 3)).toBe('3');
    expect(formatSwipe('{value}%', 0.1 + 0.2)).toBe('0.3%');
  });
  it('counts the range: steps, the default detent and its multiples', () => {
    expect(swipeSteps(percent)).toBe(100);
    expect(swipeSteps(setpoint)).toBe(50);
    expect(defaultDetent(percent)).toBe(10);
    expect(defaultDetent(setpoint)).toBe(2.5);
    expect(defaultDetent({ min: 0, max: 100, step: 3 })).toBe(12);
    expect(detentOf({ range: percent, detent: 20 })).toBe(20);
    expect(isMultipleOf(1, 0.5)).toBe(true);
    expect(isMultipleOf(0.3, 0.1)).toBe(true);
    expect(isMultipleOf(7, 5)).toBe(false);
  });
});
