import React, { useEffect, useRef, useState } from 'react';
import { createCuteSigner } from './cuteSigner';

export default function SigningAvatar({ incoming, compact = false, onCaption, onReady, suspended = false }) {
  const holder = useRef(null);
  const player = useRef(null);
  const queue = useRef([]);
  const current = useRef(null);
  const latest = useRef(null);
  const isSuspended = useRef(suspended);
  isSuspended.current = suspended;
  const callbacks = useRef({ onCaption, onReady });
  callbacks.current = { onCaption, onReady };
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [playback, setPlayback] = useState({ frame: 0, total: 0, playing: false, gloss: '' });
  const [gloss, setGloss] = useState('');
  const [fingerspelled, setFingerspelled] = useState('');

  function playNext() {
    if (!player.current || isSuspended.current || current.current || !queue.current.length) return;
    const item = queue.current.shift();
    current.current = item;
    latest.current = item;
    setGloss(item.sequence.gloss);
    setFingerspelled(item.sequence.items.filter(value => value.kind === 'fingerspell').map(value => value.gloss).join(', '));
    callbacks.current.onCaption?.(item);
    player.current.play(item.sequence);
  }

  useEffect(() => {
    const request = new AbortController();
    setReady(false);
    callbacks.current.onReady?.(false);
    createCuteSigner(holder.current, request.signal, state => {
      if (request.signal.aborted) return;
      setPlayback(state);
      if (current.current && state.total > 1 && state.frame === state.total - 1 && !state.playing) {
        current.current = null;
        queueMicrotask(playNext);
      }
    }).then(value => {
      if (request.signal.aborted) { value.dispose(); return; }
      player.current = value;
      setReady(true);
      callbacks.current.onReady?.(true);
      playNext();
    }).catch(failure => {
      if (!request.signal.aborted) setError(failure.message);
    });
    return () => {
      request.abort();
      player.current?.dispose();
      player.current = null;
    };
  }, [attempt]);

  useEffect(() => {
    if (!incoming) return;
    queue.current.push(incoming);
    playNext();
  }, [incoming]);

  useEffect(() => {
    if (suspended) player.current?.hold();
    else playNext();
  }, [suspended]);

  function replay() {
    if (!latest.current) return;
    current.current = latest.current;
    callbacks.current.onCaption?.(latest.current);
    player.current.replay();
  }

  return (
    <>
      <div className="cute-signer" ref={holder} />
      <p role="status">{!ready ? 'Loading avatar...' : playback.playing ? 'Signing'
        : playback.total > 1 ? playback.frame === playback.total - 1 ? 'Finished' : 'Paused' : 'Ready to sign'}</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      {!compact && gloss && <p className="signed-gloss">{gloss}</p>}
      {fingerspelled && <p className="detail">Fingerspelling used for {fingerspelled}.</p>}
      <p className="active-gloss" aria-live="off">{playback.gloss}</p>
      <div className="button-row">
        <button className="quiet" disabled={suspended || playback.total < 2 || playback.frame === playback.total - 1} onClick={() => player.current?.pause()}>
          {playback.playing ? 'Pause' : 'Play'}</button>
        <button className="quiet" disabled={suspended || playback.total < 2} onClick={replay}>Replay</button>
        <button className="quiet" onClick={() => holder.current.requestFullscreen?.().catch(() => setError('Your browser could not enlarge the player.'))}>Enlarge</button>
        {!ready && error && <button className="quiet" onClick={() => { setError(''); setAttempt(value => value + 1); }}>Retry avatar</button>}
      </div>
      {compact ? <progress className="signing-progress" aria-label="Signing progress" value={playback.frame} max={Math.max(1, playback.total - 1)} />
        : playback.total > 1 && <p className="detail">Frame {playback.frame + 1} of {playback.total}</p>}
    </>
  );
}
