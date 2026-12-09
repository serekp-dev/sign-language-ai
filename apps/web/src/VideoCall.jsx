import React, { useEffect, useRef, useState } from 'react';
import Brand, { BrandMark } from './Brand.jsx';
import { openCall } from './callConnection';
import { setSigningCredential } from './cuteSigner';
import SigningAvatar from './SigningAvatar';

async function callApi(path, body) {
  const response = await fetch('/v1/calls/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.detail || 'The call could not start. Try again.');
  return data;
}

const roomPattern = /^[A-Za-z0-9_-]{32}$/;
const localOrigin = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

function readRoom(value, base = location.origin) {
  const text = value.trim();
  if (roomPattern.test(text)) return text;
  try {
    const url = new URL(text, base);
    const code = url.pathname.match(/^\/join\/([A-Za-z0-9_-]{32})\/?$/)?.[1] || url.searchParams.get('room');
    return roomPattern.test(code || '') ? code : '';
  } catch {
    return '';
  }
}

export default function VideoCall() {
  const [initialRoom, setInitialRoom] = useState(() => readRoom(location.href));
  const localVideo = useRef(null);
  const remoteVideo = useRef(null);
  const inviteField = useRef(null);
  const capture = useRef(null);
  const connection = useRef(null);
  const active = useRef(true);
  const [seat, setSeat] = useState(null);
  const [invite, setInvite] = useState(initialRoom);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [starting, setStarting] = useState(false);
  const [mic, setMic] = useState(true);
  const [camera, setCamera] = useState(true);
  const [remote, setRemote] = useState(null);
  const [showAvatar, setShowAvatar] = useState(false);
  const [ready, setReady] = useState(false);
  const [text, setText] = useState('');
  const [caption, setCaption] = useState(null);
  const [incoming, setIncoming] = useState(null);
  const [translating, setTranslating] = useState(false);
  const [copied, setCopied] = useState(false);

  function finish(message = 'Call ended.') {
    connection.current?.close();
    connection.current = null;
    capture.current?.getTracks().forEach(track => track.stop());
    capture.current = null;
    setSigningCredential('');
    setSeat(null);
    setRemote(null);
    setCaption(null);
    setIncoming(null);
    setTranslating(false);
    setReady(false);
    setInvite('');
    setInitialRoom('');
    setText('');
    setCopied(false);
    setStatus(message);
    history.replaceState(null, '', '/?call=1');
  }

  useEffect(() => {
    document.title = initialRoom ? 'Join a video call · ISL Connect' : 'Video calls · ISL Connect';
  }, [initialRoom]);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      connection.current?.close();
      capture.current?.getTracks().forEach(track => track.stop());
      setSigningCredential('');
    };
  }, []);

  useEffect(() => {
    if (!seat) return;
    localVideo.current.srcObject = capture.current;
    localVideo.current.play().catch(() => {});
    connection.current = openCall(seat, capture.current, {
      onRemote: setRemote,
      onStatus: setStatus,
      onError: setError,
      onEnded: message => finish(message || 'The other participant ended the call.'),
      onEvent: message => {
        if (message.type === 'caption') setCaption(message);
        if (message.type === 'sequence') setIncoming(message);
        if (message.type === 'translating') setTranslating(message.active);
        if (message.type === 'error') { setError(message.message); setTranslating(false); }
      },
    });
    return () => {
      connection.current?.close();
      connection.current = null;
    };
  }, [seat]);

  useEffect(() => {
    if (!remoteVideo.current) return;
    remoteVideo.current.srcObject = remote;
    remoteVideo.current.play().catch(() => {});
  }, [remote]);

  async function start(join, withDevices = true) {
    setError('');
    setStatus('');
    setStarting(true);
    let stream;
    try {
      const room = join ? readRoom(invite) : '';
      if (join && !room) throw new Error('Enter a complete ISL Connect invitation link or room code.');
      if (join && /^https?:\/\//i.test(invite.trim()) && new URL(invite.trim()).origin !== location.origin) {
        throw new Error('Open the original invitation link in your browser to join that call.');
      }
      if (withDevices && !navigator.mediaDevices?.getUserMedia) throw new Error('Open the HTTPS invitation link to use your camera.');
      stream = withDevices
        ? await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
        : new MediaStream();
      if (!active.current) { stream.getTracks().forEach(track => track.stop()); return; }
      const ticket = join ? sessionStorage.getItem('isl.call.' + room) : null;
      const result = await callApi(join ? 'rooms/' + encodeURIComponent(room) + '/join' : 'rooms', { ticket });
      if (!active.current) { stream.getTracks().forEach(track => track.stop()); return; }
      capture.current = stream;
      sessionStorage.setItem('isl.call.' + result.room, result.ticket);
      history.replaceState(null, '', '/?call=1&room=' + encodeURIComponent(result.room));
      setSigningCredential(result.ticket);
      setMic(withDevices);
      setCamera(withDevices);
      setShowAvatar(false);
      setSeat(result);
    } catch (failure) {
      stream?.getTracks().forEach(track => track.stop());
      if (active.current) setError(failure.name === 'NotAllowedError'
        ? 'Allow camera and microphone access, or continue without devices.'
        : failure.name === 'NotFoundError' ? 'Connect a camera and microphone, then try again.' : failure.message);
    } finally {
      if (active.current) setStarting(false);
    }
  }

  async function leave() {
    const current = seat;
    finish('You left the call.');
    try { await callApi('rooms/' + current.room + '/leave', { ticket: current.ticket }); }
    catch { /* The call can already be closed by the other participant. */ }
  }

  function toggle(kind) {
    const enabled = kind === 'audio' ? !mic : !camera;
    capture.current?.getTracks().filter(track => track.kind === kind).forEach(track => { track.enabled = enabled; });
    if (kind === 'audio') setMic(enabled); else setCamera(enabled);
  }

  function sign(event) {
    event.preventDefault();
    setError('');
    if (!connection.current?.sendText(text.trim())) {
      setError('The call is reconnecting. Try sending again in a moment.');
      return;
    }
    setTranslating(true);
  }

  const link = seat ? new URL('/join/' + seat.room, location.origin).href : '';
  const shareable = location.protocol === 'https:' && !localOrigin;
  const hasMicrophone = !!capture.current?.getAudioTracks().length;
  const hasCamera = !!capture.current?.getVideoTracks().length;

  return (
    <div className="connect-call-shell">
      <header className="connect-call-header">
        <Brand href={import.meta.env.MODE === 'project-public' ? '/?studio=1' : '/?call=1'} />
        {import.meta.env.MODE === 'project-public' && <nav className="connect-nav" aria-label="Communication tools"><a href="/?studio=1">Workspace</a></nav>}
        <span>One-to-one video calls</span>
      </header>
      <main className={seat ? 'call-page' : 'connect-call-lobby'}>
      {!seat && <div className="connect-lobby-grid">
        <section className="connect-call-hero">
          <div><BrandMark />
            <h1>{initialRoom ? 'You’re invited to a video call' : 'Start a video call'}</h1>
            <p>{initialRoom ? 'Join one-to-one in your browser. No account needed.' : 'Talk face to face and share typed captions with Indian Sign Language playback.'}</p>
          </div>
        </section>
        <div className="connect-call-entry">
          {error && <p className="notice error" role="alert">{error}</p>}
          {status && <p className="notice" role="status">{status}</p>}
          {initialRoom ? <section className="card">
            <h2>Ready to join?</h2>
            <p>Your browser will ask to use your camera and microphone when you join.</p>
            <div className="button-row">
              <button className="connect-primary" disabled={starting} onClick={() => start(true)}>{starting ? 'Joining call…' : 'Join call'}</button>
              <button className="quiet" disabled={starting} onClick={() => start(true, false)}>Join without devices</button>
            </div>
            <p className="detail"><a href="/?call=1">Start your own call</a></p>
          </section> : <>
            <section className="card">
              <h2>Create a call</h2><p>Start the call, then send the invitation to one other person.</p>
              <div className="button-row">
                <button className="connect-primary" disabled={starting} onClick={() => start(false)}>{starting ? 'Opening call…' : 'Start call'}</button>
                <button className="quiet" disabled={starting} onClick={() => start(false, false)}>Start without devices</button>
              </div>
            </section>
            <section className="card"><h2>Have an invitation?</h2>
              <form onSubmit={event => { event.preventDefault(); start(true); }}>
                <label>Invitation link or room code<input required value={invite} onChange={event => setInvite(event.target.value)} /></label>
                <button disabled={starting}>{starting ? 'Joining call…' : 'Join call'}</button>
              </form>
            </section>
          </>}
          {!shareable && <p className="connect-call-tip">You’re using a local call page. Start from the public HTTPS call page to invite someone on another device.</p>}
        </div>
      </div>}
      {seat && <>
      <section className="intro call-heading">
        <h1>Your conversation</h1>
        <p className="connection-state" role="status">{status}</p>
      </section>
      {error && <p className="notice error" role="alert">{error}</p>}
      {seat.role === 'host' && <section className="card call-invite">
        <label>Share this invitation<input ref={inviteField} readOnly value={link} onFocus={event => event.target.select()} /></label>
        <div className="connect-call-share">
          <button onClick={async () => {
            try { await navigator.clipboard.writeText(link); setCopied(true); }
            catch {
              inviteField.current?.focus();
              inviteField.current?.select();
              setError('The invitation is selected. Press Ctrl+C or use your device’s Copy command.');
            }
          }}>{copied ? 'Invitation copied' : 'Copy invitation'}</button>
          {shareable && navigator.share && <button className="quiet" onClick={async () => {
            try { await navigator.share({ title: 'Join my ISL Connect call', url: link }); }
            catch (failure) { if (failure.name !== 'AbortError') setError('Could not open sharing. Try copying the link.'); }
          }}>Share link</button>}
        </div>
        <p className="detail" role="status">{copied ? 'Link copied. Send it to the person you’d like to invite. ' : ''}
          {shareable ? 'Anyone with the link can take the guest seat.' : 'This link is for a second browser or profile on this computer.'}
          {' '}Expires at {new Date(seat.expires_at * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</p>
      </section>}
        <div className="call-stage">
          <section className="participant local-participant" aria-label="Your video">
            <video ref={localVideo} autoPlay playsInline muted className={!camera ? 'camera-hidden' : ''} />
            {!camera && <span className="video-placeholder">Your camera is off</span>}
            <span className="participant-name">You{!mic ? ' - microphone muted' : ''}</span>
          </section>
          <section className="participant remote-participant" aria-label="Other participant video">
            <video ref={remoteVideo} autoPlay playsInline />
            {!remote && <span className="video-placeholder">Waiting for your guest</span>}
            <span className="participant-name">Other participant</span>
          </section>
          {showAvatar && <aside className="call-avatar" aria-label="Floating ISL signing assistant">
            <SigningAvatar incoming={incoming} compact onReady={setReady} onCaption={setCaption} />
          </aside>}
          <div className="call-captions" aria-live="polite">
            {caption ? <><strong>{caption.from === seat.role ? 'You' : 'Other participant'}</strong> {caption.text}</>
              : 'Type a message below to play signs on both screens.'}
          </div>
        </div>
        <div className="call-controls" aria-label="Call controls">
          <button className="quiet" disabled={!hasMicrophone} aria-pressed={!mic} onClick={() => toggle('audio')}>{mic ? 'Mute microphone' : 'Unmute microphone'}</button>
          <button className="quiet" disabled={!hasCamera} aria-pressed={!camera} onClick={() => toggle('video')}>{camera ? 'Turn camera off' : 'Turn camera on'}</button>
          <button className="quiet" aria-expanded={showAvatar} onClick={() => {
            if (showAvatar) setReady(false);
            setShowAvatar(value => !value);
          }}>{showAvatar ? 'Hide avatar' : 'Show avatar'}</button>
          <button className="quiet" onClick={() => { setError(''); connection.current?.reconnect(); }}>Reconnect</button>
          <button className="end-call" onClick={leave}>End call</button>
        </div>
        <div className="call-bottom">
          <section className="card signing-controls">
            <form onSubmit={sign}>
              <label>Message to sign<input value={text} onChange={event => setText(event.target.value)} required maxLength={300} /></label>
              <button disabled={!ready || translating || !text.trim()}>{translating ? 'Preparing signs...' : 'Send and sign'}</button>
            </form>
            <p className="detail">{showAvatar ? 'Typed text is sent to SignPlug for research signing. The other participant can show the avatar on their screen.'
              : 'Select Show avatar to prepare typed messages for signing.'}</p>
          </section>
        </div>
      </>}
    </main>
    </div>
  );
}
