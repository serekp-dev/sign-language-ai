import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

const MAX_FRAMES = 80;
const MIN_FRAMES = 8;
const CAMERA_ERRORS = {
  NotAllowedError: 'Camera access was denied. Check your browser permissions.',
  NotFoundError: 'No camera was found.',
  NotReadableError: 'The camera is in use or could not be opened.',
};

function trackingDots(canvas, groups) {
  const brush = canvas.getContext('2d');
  brush.clearRect(0, 0, canvas.width, canvas.height);
  groups.forEach((group, index) => {
    brush.fillStyle = ['#f4ce8c', '#8df3da', '#dacaef'][index];
    for (const { x, y, visibility } of group) {
      if (index === 0 && visibility < 0.55) continue;
      brush.beginPath();
      brush.arc(x * canvas.width, y * canvas.height, index === 0 ? 3 : 2.25, 0, 2 * Math.PI);
      brush.fill();
    }
  });
}

export default forwardRef(function StudioCamera({ paused, facingMode, installed, phraseModel, onResult,
  collecting, onInference, onError }, ref) {
  const video = useRef(null);
  const overlay = useRef(null);
  const capture = useRef(null);
  const tracking = useRef(null);
  const recording = useRef(null);
  const inference = useRef(null);
  const mounted = useRef(false);
  const [camera, setCamera] = useState('off');
  const [tracker, setTracker] = useState('');
  const [error, setError] = useState('');
  const [recordingNow, setRecordingNow] = useState(false);
  const [working, setWorking] = useState(false);

  function release() {
    const session = capture.current;
    capture.current = null;
    session?.stream?.getTracks().forEach(track => track.stop());
    tracking.current?.close();
    tracking.current = null;
    clearTimeout(recording.current?.timer);
    recording.current = null;
    inference.current?.abort();
    inference.current = null;
    if (video.current) video.current.srcObject = null;
  }

  function stop() {
    release();
    setCamera('off');
    setTracker('');
    setRecordingNow(false);
    setWorking(false);
    if (overlay.current) trackingDots(overlay.current, []);
  }

  useImperativeHandle(ref, () => ({ stop }));
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; release(); };
  }, []);

  async function recognize(frames) {
    setRecordingNow(false);
    if (frames.length < MIN_FRAMES) {
      onError('Too few usable frames. Keep your shoulders and hands visible and try again.');
      return;
    }
    setWorking(true);
    const request = new AbortController();
    inference.current = request;
    const timeout = setTimeout(() => request.abort('timeout'), 20000);
    try {
      const response = await fetch('/v1/studio/recognize', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ frames }), signal: request.signal,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Recognition failed. Try again.');
      if (inference.current === request) onResult(result);
    } catch (failure) {
      if (inference.current === request) {
        onError(request.signal.reason === 'timeout' ? 'Recognition timed out. Try again.' : failure.message);
      }
    } finally {
      clearTimeout(timeout);
      if (inference.current === request) {
        inference.current = null;
        setWorking(false);
      }
    }
  }

  function endClip() {
    const clip = recording.current;
    if (!clip) return;
    recording.current = null;
    clearTimeout(clip.timer);
    if (collecting) {
      setRecordingNow(false);
      if (clip.frames.length < MIN_FRAMES) {
        onError('Too few usable frames. Keep your shoulders and hands visible and try again.');
        return;
      }
      const blob = new Blob([JSON.stringify({ schema: 'isl-holistic-v1', frames: clip.frames })], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const download = document.createElement('a');
      download.href = url;
      download.download = 'isl-clip-' + crypto.randomUUID() + '.json';
      download.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    void recognize(clip.frames);
  }

  function startTracker(session) {
    if (!installed) {
      setTracker('Whole-body tracking bundle is unavailable. You can type your reply.');
      return;
    }
    if (!window.createImageBitmap || !window.OffscreenCanvas) {
      setTracker('This browser cannot run background camera tracking.');
      return;
    }
    setTracker('Loading whole-body tracking…');
    const worker = new Worker(new URL('./holistic.worker.js', import.meta.url), { type: 'module' });
    let timer;
    let setup;
    let closed = false;
    let lastVideoTime = -1;
    const close = () => {
      closed = true;
      clearTimeout(timer);
      clearTimeout(setup);
      worker.terminate();
    };
    tracking.current = { close, ready: false };
    function fail(message) {
      if (closed) return;
      close();
      tracking.current = null;
      clearTimeout(recording.current?.timer);
      recording.current = null;
      setRecordingNow(false);
      trackingDots(overlay.current, []);
      setTracker(message);
    }
    async function frame() {
      if (closed) return;
      const source = video.current;
      if (source.readyState < 2 || source.currentTime === lastVideoTime) {
        timer = setTimeout(frame, 100);
        return;
      }
      lastVideoTime = source.currentTime;
      try {
        const bitmap = await createImageBitmap(source);
        if (closed) { bitmap.close(); return; }
        worker.postMessage({ type: 'frame', bitmap, time: performance.now() }, [bitmap]);
      } catch {
        fail('The camera frame could not be tracked.');
      }
    }
    worker.onerror = () => fail('Background camera tracking could not run.');
    worker.onmessage = ({ data }) => {
      if (closed || capture.current !== session) return;
      if (data.type === 'error') { fail(data.message); return; }
      if (data.type === 'ready') {
        clearTimeout(setup);
        tracking.current.ready = true;
        setTracker('Tracking ready. Keep shoulders and hands in view.');
        void frame();
        return;
      }
      trackingDots(overlay.current, data.groups);
      const clip = recording.current;
      if (clip) {
        if (data.features) clip.frames.push(data.features);
        if (clip.frames.length >= MAX_FRAMES) endClip();
      }
      timer = setTimeout(frame, 80);
    };
    setup = setTimeout(() => fail('Loading whole-body tracking timed out.'), 20000);
    worker.postMessage({ type: 'initialize' });
  }

  async function start() {
    if (capture.current || paused) return;
    const session = { stream: null };
    capture.current = session;
    setCamera('requesting');
    setError('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access requires HTTPS or localhost.');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode, width: { ideal: 640 }, height: { ideal: 480 } },
      });
      if (!mounted.current || capture.current !== session) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      session.stream = stream;
      video.current.srcObject = stream;
      await video.current.play();
      if (capture.current !== session) return;
      stream.getVideoTracks()[0].addEventListener('ended', () => {
        if (capture.current === session) { stop(); setError('The camera disconnected.'); }
      }, { once: true });
      overlay.current.width = video.current.videoWidth;
      overlay.current.height = video.current.videoHeight;
      setCamera('live');
      startTracker(session);
    } catch (failure) {
      if (capture.current !== session) return;
      stop();
      setError(CAMERA_ERRORS[failure.name] || failure.message);
    }
  }

  return <>
    <div className={'studio-preview' + (facingMode === 'user' ? ' mirrored' : '')}>
      <video ref={video} muted playsInline aria-label="Live camera preview" />
      <canvas ref={overlay} aria-hidden="true" />
      {camera !== 'live' && <span>Camera is off</span>}
    </div>
    <p className="studio-status" role="status">{camera === 'requesting' ? 'Waiting for camera permission…'
      : recordingNow ? 'Capturing a phrase…' : working ? 'Recognizing the phrase…' : tracker}</p>
    {error && <p className="studio-error" role="alert">{error}</p>}
    <div className="studio-actions">
      {camera === 'off' ? <button disabled={paused} onClick={start}>Start camera</button>
        : <button className="studio-secondary" onClick={stop}>{camera === 'requesting' ? 'Cancel camera request' : 'Stop camera'}</button>}
      {(phraseModel || collecting) && (recordingNow
        ? <button onClick={endClip}>{collecting ? 'Download landmark clip' : 'Finish phrase'}</button>
        : <button disabled={camera !== 'live' || !tracking.current?.ready || working || paused} onClick={() => {
          onInference();
          recording.current = { frames: [], timer: setTimeout(endClip, 8000) };
          setRecordingNow(true);
        }}>Capture phrase</button>)}
    </div>
  </>;
});
