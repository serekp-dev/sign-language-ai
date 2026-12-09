import { HolisticLandmarker } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';

const poseIndices = [0, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24];
const faceIndices = [1, 10, 13, 14, 33, 46, 52, 61, 70, 105, 263, 276, 282, 291, 300, 334];
const handIndices = Array.from({ length: 21 }, (_, index) => index);
let detector;

function normalize(pose, face, left, right) {
  const a = pose[11];
  const b = pose[12];
  if (!a || !b || a.visibility < 0.55 || b.visibility < 0.55) return null;
  if (left.length === 0 && right.length === 0) return null;
  const width = Math.hypot(a.x - b.x, a.y - b.y);
  if (width < 0.04) return null;
  const xyz = ['x', 'y', 'z'];
  const coordinates = (points, indices) => indices.flatMap(index => {
    const point = points[index];
    if (!point) return [0, 0, 0];
    return xyz.map(axis => {
      const value = (point[axis] - (a[axis] + b[axis]) / 2) / width;
      return Number.isFinite(value) ? Math.round(Math.max(-8, Math.min(8, value)) * 10000) / 10000 : 0;
    });
  });
  return [
    ...coordinates(pose, poseIndices), ...coordinates(face, faceIndices),
    ...coordinates(left, handIndices), ...coordinates(right, handIndices),
  ];
}

self.onmessage = async ({ data }) => {
  if (data.type === 'initialize') {
    try {
      detector = await HolisticLandmarker.createFromOptions({
        wasmLoaderPath: new URL(wasmLoaderPath, self.location).href,
        wasmBinaryPath: new URL(wasmBinaryPath, self.location).href,
      }, {
        baseOptions: { modelAssetPath: new URL('/holistic_landmarker.task', self.location).href },
        runningMode: 'VIDEO',
      });
      self.postMessage({ type: 'ready' });
    } catch {
      self.postMessage({ type: 'error', message: 'Whole-body tracking could not load. Check that the MediaPipe Holistic bundle is installed.' });
    }
    return;
  }
  const { bitmap, time } = data;
  try {
    const result = detector.detectForVideo(bitmap, time);
    const pose = result.poseLandmarks[0] ?? [];
    const face = result.faceLandmarks[0] ?? [];
    const left = result.leftHandLandmarks[0] ?? [];
    const right = result.rightHandLandmarks[0] ?? [];
    self.postMessage({
      type: 'tracked', features: normalize(pose, face, left, right),
      groups: [poseIndices.map(index => pose[index]).filter(Boolean), left, right],
    });
  } catch {
    self.postMessage({ type: 'error', message: 'Tracking stopped. Restart the camera to try again.' });
  } finally {
    bitmap.close();
  }
};
