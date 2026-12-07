import React, { useEffect, useRef, useState } from 'react';
import { openCall } from './callConnection';
import { setSigningCredential } from './cuteSigner';
import SigningAvatar from './SigningAvatar';
import { SpeechCapture, SpeechOutputControls, useSpeechVoice } from './SpeechControls';
import SignVoicePanel from './SignVoicePanel';
import { prepareSpeechText } from './speechPhrases';
import vocabulary from '../../../content/vocabulary.json';

async function callApi(path, body) {
  const response = await fetch('/v1/calls/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.detail || 'The call could not start. Try again.');
  return data;
}

function readRoom(value) {
  const text = value.trim();
  try { return new URL(text).searchParams.get('room') || text; } catch { return text; }
}

export default function VideoCall() {
  const initialRoom = new URLSearchParams(location.search).get('room') || '';
  const localVideo = useRef(null);
  const remoteVideo = useRef(null);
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
  const [showAvatar, setShowAvatar] = useState(true);
  const [ready, setReady] = useState(false);
  const [text, setText] = useState('He wants to eat now.');
  const [caption, setCaption] = useState(null);
  const [incoming, setIncoming] = useState(null);
  const [translating, setTranslating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [communicationMode, setCommunicationMode] = useState('text-to-sign');
  const [speechNotice, setSpeechNotice] = useState('');
  const [readAloud, setReadAloud] = useState(false);
  const [spokenLanguage, setSpokenLanguage] = useState('en-IN');
  const incomingVoice = useSpeechVoice(spokenLanguage);
  const readAloudState = useRef(null);
  readAloudState.current = { enabled: readAloud, voice: incomingVoice };
  const spokenMessages = useRef(new Set());

  function finish(message = 'Call ended.') {
    connection.current?.close();
    connection.current = null;
    capture.current?.getTracks().forEach(track => track.stop());
    capture.current = null;
    setSigningCredential('');
    incomingVoice.stop();
    setSeat(null);
    setRemote(null);
    setCaption(null);
    setIncoming(null);
    setTranslating(false);
    setReady(false);
    setInvite('');
    setStatus(message);
    history.replaceState(null, '', '/?call=1');
  }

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
        if (message.type === 'caption') {
          setCaption(message);
          if (message.confirmed && message.from !== seat.role && readAloudState.current.enabled
              && !spokenMessages.current.has(message.message_id)) {
            spokenMessages.current.add(message.message_id);
            if (spokenMessages.current.size > 200) spokenMessages.current.delete(spokenMessages.current.values().next().value);
            readAloudState.current.voice.speak(message.text, message.language);
          }
        }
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

  async function start(join) {
    setError('');
    setStatus('');
    setStarting(true);
    let stream;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Open the HTTPS invitation link to use your camera.');
      stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      if (!active.current) { stream.getTracks().forEach(track => track.stop()); return; }
      const room = readRoom(invite);
      const ticket = join ? sessionStorage.getItem('isl.call.' + room) : null;
      const result = await callApi(join ? 'rooms/' + encodeURIComponent(room) + '/join' : 'rooms', { ticket });
      if (!active.current) { stream.getTracks().forEach(track => track.stop()); return; }
      capture.current = stream;
      sessionStorage.setItem('isl.call.' + result.room, result.ticket);
      history.replaceState(null, '', '/?call=1&room=' + encodeURIComponent(result.room));
      setSigningCredential(result.ticket);
      setMic(true);
      setCamera(true);
      setShowAvatar(true);
      setSeat(result);
    } catch (failure) {
      stream?.getTracks().forEach(track => track.stop());
      if (active.current) setError(failure.name === 'NotAllowedError'
        ? 'Allow camera and microphone access, then try again.'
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

  const link = seat ? new URL('/?call=1&room=' + seat.room, location.origin).href : '';

  return (
    <main className={seat ? 'call-page' : undefined}>
      <section className="intro call-heading">
        <div><div className="eyebrow">ISL Connect</div><h1>{seat ? 'Your conversation' : 'Start a video call'}</h1></div>
        {seat && <p className="connection-state" role="status">{status}</p>}
      </section>
      {error && <p className="notice error" role="alert">{error}</p>}
      {!seat && <>
        <p>Invite one person to a call with the signing assistant. Camera and microphone access starts when you join.</p>
        {status && <p className="notice" role="status">{status}</p>}
        <div className="grid">
          <section className="card"><h2>Start a conversation</h2>
            <p>Create a link to share with your second device or another person.</p>
            <button disabled={starting} onClick={() => start(false)}>{starting ? 'Opening devices...' : 'Start call'}</button>
          </section>
          <section className="card"><h2>Join a conversation</h2>
            <form onSubmit={event => { event.preventDefault(); start(true); }}>
              <label>Invitation link<input required value={invite} onChange={event => setInvite(event.target.value)} /></label>
              <button disabled={starting}>{starting ? 'Opening devices...' : 'Join call'}</button>
            </form>
          </section>
        </div>
        <p className="detail">For the first test, connect both devices to the same Wi-Fi. Test rooms last one hour. Typed messages go to the SignPlug research service for signing. The avatar uses a fixed facial expression.</p>
      </>}
      {seat && <>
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
          <aside className="call-avatar" aria-label="Floating ISL signing assistant" style={{ display: showAvatar ? undefined : 'none' }}>
            <SigningAvatar incoming={incoming} compact onReady={setReady} onCaption={setCaption} />
          </aside>
          <div className="call-captions" aria-live="polite">
            {caption ? <><strong>{caption.from === seat.role ? 'You' : 'Other participant'}</strong> {caption.text}</>
              : 'Type a message below to play signs on both screens.'}
          </div>
        </div>
        <div className="call-controls" aria-label="Call controls">
          <button className="quiet" aria-pressed={!mic} onClick={() => toggle('audio')}>{mic ? 'Mute microphone' : 'Unmute microphone'}</button>
          <button className="quiet" aria-pressed={!camera} onClick={() => toggle('video')}>{camera ? 'Turn camera off' : 'Turn camera on'}</button>
          <button className="quiet" onClick={() => setShowAvatar(value => !value)}>{showAvatar ? 'Hide avatar' : 'Show avatar'}</button>
          <button className="quiet" onClick={() => { setError(''); connection.current?.reconnect(); }}>Reconnect</button>
          <button className="end-call" onClick={leave}>End call</button>
        </div>
        <div className="call-bottom">
          <section className="card signing-controls">
            <label>Communication mode<select aria-label="Communication mode" value={communicationMode} onChange={event => setCommunicationMode(event.target.value)}>
              <option value="text-to-sign">Text → Sign</option>
              <option value="voice-to-sign">Voice → Sign</option>
              <option value="sign-to-voice">Sign → Voice</option>
            </select></label>
            {communicationMode === 'voice-to-sign' && <SpeechCapture enabled={mic && !incomingVoice.speaking} onFinal={(value, language) => {
              const result = prepareSpeechText(value, language, vocabulary.entries);
              setText(result.text);
              setSpeechNotice(result.kind === 'caption-only'
                ? 'Hindi caption: ' + value + '. No draft phrase match. Type an English message to sign.'
                : result.kind === 'draft-phrase'
                  ? 'Draft Hindi phrase matched. Review the English message before sending.'
                  : 'Voice captured. Review the message, then select Send and sign.');
            }} />}
            {speechNotice && communicationMode === 'voice-to-sign' && <p className="notice" role="status">{speechNotice}</p>}
            {communicationMode === 'sign-to-voice' ? <SignVoicePanel videoRef={localVideo} enabled={camera} ticket={seat.ticket}
              onConfirm={({ text: confirmed, language }) => connection.current?.sendConfirmed(confirmed, language) || false} /> : <>
            <form onSubmit={sign}>
              <label>Message to sign<input value={text} onChange={event => setText(event.target.value)} required maxLength={300} /></label>
              <button disabled={!ready || translating || !text.trim()}>{translating ? 'Preparing signs...' : 'Send and sign'}</button>
            </form>
            <p className="detail">Both participants receive the typed caption and avatar motion. Typed text is sent to SignPlug. The call media is streamed between participants.</p>
            </>}
            <label className="check-label"><input type="checkbox" checked={readAloud} onChange={event => {
              setReadAloud(event.target.checked); if (!event.target.checked) incomingVoice.stop();
            }} />Read incoming confirmed replies aloud</label>
            {readAloud && <SpeechOutputControls language={spokenLanguage} setLanguage={setSpokenLanguage} voice={incomingVoice} />}
          </section>
          <section className="card call-invite">
            <label>Share this invitation<input readOnly value={link} onFocus={event => event.target.select()} /></label>
            <button className="quiet" onClick={async () => {
              try { await navigator.clipboard.writeText(link); setCopied(true); }
              catch { setError('Select the invitation field and copy the link.'); }
            }}>{copied ? 'Invitation copied' : 'Copy invitation'}</button>
            <p className="detail">Open it on a second device. Invitation expires at {new Date(seat.expires_at * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</p>
          </section>
        </div>
      </>}
    </main>
  );
}
