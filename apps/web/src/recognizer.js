import { HandLandmarker } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';

export async function openRecognizer(video, report, options = {}) {
  const detector = await HandLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
    baseOptions: { modelAssetPath: '/hand_landmarker.task', delegate: 'CPU' },
    runningMode: 'VIDEO',
    numHands: 2,
  });
  const frame = document.createElement('canvas');
  frame.width = video.videoWidth;
  frame.height = video.videoHeight;
  const context = frame.getContext('2d');
  context.translate(frame.width, 0);
  context.scale(-1, 1);

  let previous = null;
  let matches = 0;
  let timer;
  const request = new AbortController();

  async function recognize() {
    if (!request.signal.aborted) {
      try {
        context.drawImage(video, 0, 0, frame.width, frame.height);
        const { landmarks, handedness } = detector.detectForVideo(frame, performance.now());
        const readable = landmarks.length > 0 && handedness.every(([side]) => side.score >= 0.6);
        if (!readable) {
          previous = null;
          matches = 0;
          report('Show your hands clearly in the preview.');
          options.onPrediction?.(null);
        } else {
          const points = landmarks.map(hand => hand.map(({ x, y, z }) => [x, y, z]));
          const index = landmarks.length > 1 && handedness[1][0].categoryName === 'Left' ? 1 : 0;
          const response = await fetch('/v1/recognition/alphabet', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...options.headers },
            body: JSON.stringify({ right: points[index], left: points[1 - index] ?? null }),
            signal: request.signal,
          });
          if (!response.ok) throw new Error('The local recognition service is unavailable.');
          const { prediction, score } = await response.json();
          matches = prediction === previous && prediction ? matches + 1 : 1;
          previous = prediction;
          report(prediction && matches >= 3 ? 'Prediction: ' + prediction : 'Uncertain. Hold one sign steady.');
          options.onPrediction?.(prediction && matches >= 3 ? { prediction, score } : null);
        }
      } catch (error) {
        if (!request.signal.aborted) { report(error.message); options.onPrediction?.(null); }
      }
      if (!request.signal.aborted) timer = setTimeout(recognize, options.intervalMs ?? 250);
    }
  }

  timer = setTimeout(recognize, 0);
  return () => {
    request.abort();
    clearTimeout(timer);
    detector.close();
  };
}
