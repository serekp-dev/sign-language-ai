import React, { useEffect, useRef, useState } from 'react';
import AvatarTest from './AvatarTest';
import SignVoicePanel from './SignVoicePanel';
import { setSigningCredential } from './cuteSigner';

function releaseSeat(seat) {
  if (seat) fetch('/v1/calls/rooms/' + seat.room + '/leave', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticket: seat.ticket }), keepalive: true,
  }).catch(() => {});
}

function CameraVoice({ ticket }) {
  const video = useRef(null);
  const capture = useRef(null);
  const active = useRef(true);
  const [camera, setCamera] = useState(false);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  function stop() {
    capture.current?.getTracks().forEach(track => track.stop()); capture.current = null;
    if (video.current) video.current.srcObject = null;
    setCamera(false);
  }
  useEffect(() => {
    active.current = true;
    const hide = () => stop();
    window.addEventListener('pagehide', hide);
    return () => {
      active.current = false; window.removeEventListener('pagehide', hide);
      capture.current?.getTracks().forEach(track => track.stop());
    };
  }, []);
  async function start() {
    setOpening(true); setError('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Use the HTTPS preview link to access your camera.');
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      if (!active.current) { stream.getTracks().forEach(track => track.stop()); return; }
      capture.current = stream; video.current.srcObject = stream;
      await video.current.play();
      stream.getVideoTracks()[0].addEventListener('ended', () => { if (active.current && capture.current === stream) stop(); }, { once: true });
      setCamera(true);
    } catch (failure) {
      if (active.current) {
        stop(); setError(failure.name === 'NotAllowedError' ? 'Camera access was denied. Allow it and try again.' : failure.message);
      }
    } finally { if (active.current) setOpening(false); }
  }
  return <main>
    <section className="intro"><h1>Sign to voice.</h1><p>One letter or digit at a time. Your confirmation controls what is spoken.</p></section>
    <div className="signer-layout">
      <section className="card">
        <div className="framing-preview"><video className="webcam" ref={video} muted playsInline aria-label="Signing camera preview" /><div className="framing-guide" aria-hidden="true" /></div>
        <p>Keep your shoulders and both hands inside the guide. Use even lighting and an uncluttered background.</p>
        <p role="status">{camera ? 'Camera live' : 'Camera off'}</p>
        {camera ? <button className="quiet" onClick={stop}>Stop camera</button>
          : <button disabled={opening} onClick={start}>{opening ? 'Opening camera…' : 'Start camera'}</button>}
        {error && <p className="notice error" role="alert">{error}</p>}
      </section>
      <section className="card"><SignVoicePanel videoRef={video} enabled={camera} ticket={ticket} /></section>
    </div>
  </main>;
}

export default function ConversionLab({ initialMode }) {
  const [mode, setMode] = useState(initialMode);
  const [consent, setConsent] = useState(false);
  const [seat, setSeat] = useState(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const currentSeat = useRef(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    const hide = () => releaseSeat(currentSeat.current);
    window.addEventListener('pagehide', hide);
    return () => {
      active.current = false; window.removeEventListener('pagehide', hide);
      releaseSeat(currentSeat.current); currentSeat.current = null; setSigningCredential('');
    };
  }, []);
  useEffect(() => {
    if (!seat) return;
    const timer = setTimeout(() => {
      releaseSeat(currentSeat.current); currentSeat.current = null; setSigningCredential(''); setSeat(null);
      setError('Your one-hour preview session expired. Start a new preview to continue.');
    }, Math.max(0, seat.expires_at * 1000 - Date.now()));
    return () => clearTimeout(timer);
  }, [seat]);
  async function start() {
    setStarting(true); setError('');
    try {
      const response = await fetch('/v1/calls/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || 'The preview could not start.');
      if (!active.current) { releaseSeat(data); return; }
      currentSeat.current = data; setSigningCredential(data.ticket); setSeat(data);
    } catch (failure) { if (active.current) setError(failure.message); }
    finally { if (active.current) setStarting(false); }
  }
  function change(value) { setMode(value); history.replaceState(null, '', '/?mode=' + value); }
  return <>
    <header className="header"><a className="brand" href="/"><span className="mark">ISL</span> Connect</a>
      <label className="mode-select">Communication mode<select aria-label="Communication mode" value={mode} onChange={event => change(event.target.value)}>
        <option value="voice-to-sign">Voice → Sign</option><option value="sign-to-voice">Sign → Voice</option>
      </select></label>
    </header>
    {!seat ? <main>
      <section className="intro"><div className="eyebrow">Before you start</div><h1>{mode === 'voice-to-sign' ? 'Voice to sign.' : 'Sign to voice.'}</h1></section>
      <section className="card consent-card">
        <p>This is a research preview. Generated signing needs Deaf ISL review. Sign recognition suggests only A–Z and 0–9 and may be wrong.</p>
        <p>Voice input may send microphone audio to your browser's speech provider. English text or matched draft Hindi phrases are sent to the SignPlug research service for avatar motion. Camera recognition sends hand landmarks to this server. Read-aloud may use a remote voice provider.</p>
        <p>No call media is recorded by this app. Temporary processing still occurs, and third-party retention policies apply. You can use text input without enabling a microphone or camera.</p>
        <label className="check-label"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />I understand these limitations and agree to start this research preview.</label>
        <button disabled={!consent || starting} onClick={start}>{starting ? 'Starting preview…' : 'Start preview'}</button>
      </section>
    </main> : mode === 'voice-to-sign' ? <AvatarTest speechMode /> : <CameraVoice ticket={seat.ticket} />}
    {error && <p className="notice error preview-error" role="alert">{error}</p>}
  </>;
}
