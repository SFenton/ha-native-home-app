import camera from '../tests/fixtures/camera-composition.json';
import { CAMERA_LIVE_PROJECTION, videoCameraSourceCapability } from '../src/shared/composition/camera';
import { node, writeFamily } from './tilecontract-lib';

const { sourceId, controls } = camera.viewer.props;
writeFamily('video-camera', [{
  name: 'pending-video-camera-with-controls',
  note: 'A camera-backed Video can own its typed control strip without changing the viewer layout or the camera session.',
  components: [node('demo-video', 'video', { binding: { sourceId, projection: CAMERA_LIVE_PROJECTION }, props: { controls } })],
  needs: ['video-camera-source'], reject: false,
}], { 'video-camera-source': videoCameraSourceCapability }, [camera.source]);
