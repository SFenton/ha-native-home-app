import type { EditorPath } from '../../composition-editor';
import MapButtons from './MapButtons';
import MapOrientation from './MapOrientation';

export default function PictureSurfaceInspector({ path }: { path: EditorPath }) {
  return <><MapOrientation path={path}/><MapButtons path={path}/></>;
}
