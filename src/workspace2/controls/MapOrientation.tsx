import { replaceAt } from '../../composition-editor';
import { LabeledRow, Switch, TextInput } from '../editors/controls';
import { useRows } from '../rows';
import { mapNodeAt } from './mapControls';
import type { EditorPath } from '../../composition-editor';

/**
 * The map's Orientation group: Flip Horizontally and Flip Vertically (both on is the owner's "invert") beside the vacuum's Rotation. It edits the
 * vacuum source, the one piece every map, area editor and report of that vacuum reads, so it is set once; a Linked tag names that source
 * (`sh.surface-orientation@1`, `build/design/vacuum-map-ctl.md`, Orientation).
 */
export default function MapOrientation({ path }: { path: EditorPath }) {
  const { document, onChange } = useRows();
  const map = mapNodeAt(document, path);
  if (!map) return null;
  const flip = map.primitive.orientation;
  const horizontal = flip?.flipHorizontal === true, vertical = flip?.flipVertical === true;
  const rotation = flip?.rotationDegrees ?? 0;
  const orientation = (rotationDegrees: number, flipHorizontal: boolean, flipVertical: boolean) => onChange(replaceAt(document, [...map.primitivePath, 'orientation'], { rotationDegrees, flipHorizontal, flipVertical } as never));
  return <section className="w2-group" data-group="orientation" aria-label="Orientation">
    <h3 className="w2-group-title">Orientation</h3>
    <div className="w2-row"><Switch label="Flip Horizontally" checked={horizontal} onChange={on => orientation(rotation, on, vertical)}/></div>
    <div className="w2-row"><Switch label="Flip Vertically" checked={vertical} onChange={on => orientation(rotation, horizontal, on)}/></div>
    <div className="w2-row"><LabeledRow label="Rotation"><TextInput number label="Rotation" value={String(rotation)}
      onCommit={text => { const value = Number(text); if ([0, 90, 180, 270].includes(value)) orientation(value, horizontal, vertical); }}/></LabeledRow></div>
    <p className="w2-caption">Badges and buttons never mirror.</p>
  </section>;
}
