import React, { useEffect, useRef, useState } from 'react';

const recognizeSigns = new URLSearchParams(location.search).has('recognize');

export default function CameraTest() {
  const stopRecognition = useRef(null);
  const [prediction, setPrediction] = useState('');
  const video = useRef(null);
  const stream = useRef(null);
  const active = useRef(true);
  const [state, setState] = useState('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false; stopRecognition.current?.();
      stream.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function stop() {
    stopRecognition.current?.();
    stopRecognition.current = null;
    setPrediction('');
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    video.current.srcObject = null;
    setState('idle');
  }

  async function start() {
    setError('');
    setState('requesting');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Open this test on localhost or over HTTPS.');
      }
      const capture = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' }, audio: false,
      });
      if (!active.current) {
        capture.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = capture;
      video.current.srcObject = capture;
      await video.current.play();
      capture.getVideoTracks()[0].addEventListener('ended', () => {
        if (active.current && stream.current === capture) stop();
      }, { once: true });
      setState('live');
      if (recognizeSigns) {
        setPrediction('Loading hand tracking...');
        try {
          const { openRecognizer } = await import('./recognizer');
          const close = await openRecognizer(video.current, setPrediction);
          if (active.current && stream.current === capture) stopRecognition.current = close;
          else close();
        } catch (failure) {
          if (active.current && stream.current === capture) {
            setPrediction('Could not load hand tracking: ' + failure.message);
          }
        }
      }
    } catch (failure) {
      if (!active.current) return;
      stop();
      const messages = {
        NotAllowedError: 'Camera access was denied. Allow access in your browser and Windows camera settings.',
        NotFoundError: 'No webcam was found.',
        NotReadableError: 'The camera could not open. Close other apps using it and try again.',
      };
      setError(messages[failure.name] || failure.message);
    }
  }

  return (
    <main>
      <section className="intro">
        <a href="/">Back to conversation rooms</a>
        <h1>{recognizeSigns ? 'ISL recognition test' : 'Webcam test'}</h1>
        <p>{recognizeSigns ? 'Video stays in this browser. Hand landmarks are sent to this server for experimental recognition.' : 'The video stays in this browser.'}</p>
        {recognizeSigns
          ? <p>Try one ISL letter or digit at a time. Keep both hands visible for two-handed signs.</p>
          : <a href="/?camera=1&amp;recognize=1">Test ISL recognition</a>}
      </section>
      <section className="card camera-card">
        <video ref={video} muted playsInline className="webcam" aria-label="Live webcam preview" />
        <p role="status">{{
          idle: 'Camera off',
          requesting: 'Waiting for camera permission',
          live: 'Camera live',
        }[state]}</p>
        {recognizeSigns && <p role="status">{prediction}</p>}
        {error && <p className="notice error" role="alert">{error}</p>}
        {state === 'live'
          ? <button onClick={stop}>Stop camera</button>
          : <button onClick={start} disabled={state === 'requesting'}>Start camera</button>}
      </section>
    </main>
  );
}




