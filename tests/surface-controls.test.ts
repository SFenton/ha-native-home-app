import { describe, expect, it } from 'vitest';
import { fitSurfaceControls } from '../src/shared/composition/surface-controls-fit';
import { addButton, moveToCorner, removeButton } from '../src/shared/composition/surface-controls-edit';
import { validateSurfaceControls, type SurfaceControls } from '../src/shared/composition/surface-controls';
const button = (id: string) => ({ id, icon: { type: 'sf-symbol' as const, name: 'plus', rendering: 'canonical' as const, unavailable: 'fallback' as const }, label: id, action: { type: 'surface' as const, command: 'reset-view' as const } });
describe('surface controls', () => {
  it('fits 44pt controls and overflows into More', () => { expect(fitSurfaceControls({ width: 160, height: 300 }, [{ corner: 'top-leading', axis: 'row', count: 5 }])).toEqual([{ corner: 'top-leading', shown: 2, more: true, hidden: 3 }]); });
  it('moves and removes generic controls without a device', () => { const groups: SurfaceControls = [{ corner: 'top-leading', axis: 'row', buttons: [button('a')] }]; expect(moveToCorner(groups, 'a', 'bottom-trailing')[0].corner).toBe('bottom-trailing'); expect(removeButton(groups, 'a')).toEqual([]); expect(addButton(groups, 'top-leading', button('b'))[0].buttons).toHaveLength(2); });
  it('allows rules on surface commands and rejects unsupported commands', () => { const issues: string[] = []; validateSurfaceControls([{ corner: 'top-leading', axis: 'row', buttons: [button('a')] }], { surface: [], navigation: [] }, '/props', code => issues.push(code)); expect(issues).toEqual(['invalid_combination']); });
});
