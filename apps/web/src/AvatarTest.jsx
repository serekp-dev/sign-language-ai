import React, { useEffect, useRef, useState } from 'react';
import { createCuteSigner, signingRequest } from './cuteSigner';

export default function AvatarTest() {
  const holder = useRef(null);
  const player = useRef(null);
  const active = useRef(true);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [sentence, setSentence] = useState('He wants to eat now.');
  const [busy, setBusy] = useState(false);
  const [gloss, setGloss] = useState('');
  const [fingerspelled, setFingerspelled] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [playback, setPlayback] = useState({ frame: 0, total: 0, playing: false, gloss: '' });

  useEffect(() => {
    active.current = true;
    const request = new AbortController();
    setReady(false);
    createCuteSigner(holder.current, request.signal, setPlayback).then(value => {
      if (request.signal.aborted) { value.dispose(); return; }
      player.current = value;
      setReady(true);
    }).catch(failure => {
      if (!request.signal.aborted) setError(failure.message);
    });
    return () => {
      active.current = false;
      request.abort();
      player.current?.dispose();
      player.current = null;
    };
  }, [attempt]);

  async function sign(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const sequence = await signingRequest('translate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sentence: sentence.trim() }),
      });
      if (!active.current) return;
      setGloss(sequence.gloss);
      setFingerspelled(sequence.items.filter(item => item.kind === 'fingerspell').map(item => item.gloss).join(', '));
      player.current.play(sequence);
    } catch (failure) {
      if (active.current) setError(failure.message);
    } finally {
      if (active.current) setBusy(false);
    }
  }

  return (
    <main>
      <section className="intro">
        <a href="/?demo=1">Back to conversation rooms</a>
        <h1>Your signing buddy</h1>
        <p>Type a sentence and watch the avatar sign.</p>
      </section>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="signer-layout">
        <section className="card signing-controls">
          <form onSubmit={sign}>
            <label>Text to sign<textarea value={sentence} onChange={event => setSentence(event.target.value)}
              required maxLength={300} rows={4} /></label>
            <button disabled={!ready || busy || !sentence.trim()}>{busy ? 'Preparing signs...' : 'Sign'}</button>
          </form>
          <p className="detail">Try the example above first.</p>
          <p className="detail">Typed text is sent to SignPlug at IIIT Hyderabad. Internet access is required.</p>
          <p className="detail">This research preview still needs ISL user review. The face has a fixed expression.</p>
          <a href="https://sharif-commits.github.io/SignPlug/" target="_blank" rel="noopener noreferrer">About the signing research</a>
        </section>
        <section className="card signer-card" aria-label="Signing avatar player">
          <div className="cute-signer" ref={holder} />
          <p role="status">{!ready ? 'Loading avatar...' : playback.playing ? 'Signing'
            : playback.total > 1 ? playback.frame === playback.total - 1 ? 'Finished' : 'Paused' : 'Ready to sign'}</p>
          {gloss && <p className="signed-gloss">{gloss}</p>}
          {fingerspelled && <p className="detail">Fingerspelling used for {fingerspelled}.</p>}
          <p className="active-gloss" aria-live="off">{playback.gloss}</p>
          <div className="button-row">
            <button className="quiet" disabled={playback.total < 2 || busy} onClick={() => player.current?.pause()}>
              {playback.playing ? 'Pause' : 'Play'}</button>
            <button className="quiet" disabled={playback.total < 2 || busy} onClick={() => player.current?.replay()}>Replay</button>
            <button className="quiet" onClick={() => holder.current.requestFullscreen?.().catch(() => setError('Your browser could not enlarge the player.'))}>Enlarge</button>
            {!ready && error && <button className="quiet" onClick={() => { setError(''); setAttempt(value => value + 1); }}>Retry avatar</button>}
          </div>
          {playback.total > 1 && <p className="detail">Frame {playback.frame + 1} of {playback.total}</p>}
        </section>
      </div>
    </main>
  );
}
