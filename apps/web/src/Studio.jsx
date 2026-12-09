import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import StudioCamera from './StudioCamera';
import Brand from './Brand.jsx';
import { useSpeechInput } from './useSpeechInput';
import './studio.css';

const SigningAvatar = lazy(() => import('./SigningAvatar.jsx'));
const modes = [
  ['conversation', 'Conversation'],
  ['speech', 'Speech to sign'],
  ['sign', 'Sign to speech'],
];
const MAX_DRAFT = 300;
const collecting = import.meta.env.DEV && ['localhost', '127.0.0.1'].includes(location.hostname)
  && new URLSearchParams(location.search).has('collect');
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' });

export default function Studio() {
  const [mode, setMode] = useState('conversation');
  const [paused, setPaused] = useState(false);
  const [theme, setTheme] = useState('system');
  const [large, setLarge] = useState(false);
  const [cameraSide, setCameraSide] = useState('user');
  const [language, setLanguage] = useState('en-IN');
  const [voice, setVoice] = useState('');
  const [voices, setVoices] = useState([]);
  const [capabilities, setCapabilities] = useState(null);
  const [capabilityError, setCapabilityError] = useState(false);
  const [capabilityAttempt, setCapabilityAttempt] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [draft, setDraft] = useState('');
  const [avatarEnabled, setAvatarEnabled] = useState(false);
  const [sequence, setSequence] = useState(null);
  const [signing, setSigning] = useState(false);
  const [signError, setSignError] = useState('');
  const [sendStatus, setSendStatus] = useState('');
  const [reply, setReply] = useState('');
  const [suggestion, setSuggestion] = useState(null);
  const [replyError, setReplyError] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [lastSpoken, setLastSpoken] = useState(null);
  const [history, setHistory] = useState([]);
  const camera = useRef(null);
  const translation = useRef(null);
  const utterance = useRef(null);
  const speech = useSpeechInput(text => {
    setTranscript(current => (current + ' ' + text).trim().slice(-1800));
    setDraft(current => {
      const next = (current + ' ' + text).trim();
      return next.length <= MAX_DRAFT ? next : current;
    });
  });
  const synthesis = window.speechSynthesis;

  useEffect(() => {
    const request = new AbortController();
    setCapabilityError(false);
    fetch('/v1/studio/capabilities', { signal: request.signal })
      .then(response => {
        if (!response.ok) throw new Error('Capability check failed');
        return response.json();
      }).then(setCapabilities).catch(() => {
        if (!request.signal.aborted) setCapabilityError(true);
      });
    return () => request.abort();
  }, [capabilityAttempt]);

  useEffect(() => {
    if (!synthesis) return undefined;
    const refresh = () => setVoices(synthesis.getVoices());
    refresh();
    synthesis.addEventListener('voiceschanged', refresh);
    return () => {
      synthesis.removeEventListener('voiceschanged', refresh);
      utterance.current = null;
      synthesis.cancel();
    };
  }, [synthesis]);

  useEffect(() => () => translation.current?.abort(), []);

  function addTurn(speaker, text, gloss = '') {
    const message = { id: crypto.randomUUID(), speaker, text, gloss, time: new Date() };
    setHistory(current => [...current.slice(-99), message]);
  }

  function stopVoice() {
    utterance.current = null;
    synthesis?.cancel();
    setSpeaking(false);
  }

  function stopTranslation() {
    const request = translation.current;
    translation.current = null;
    request?.abort();
    setSigning(false);
  }

  function selectMode(value) {
    if (value === 'sign') { speech.stop(); stopTranslation(); }
    if (value === 'speech') { camera.current?.stop(); stopVoice(); }
    setMode(value);
  }

  function togglePause() {
    if (!paused) {
      speech.stop();
      camera.current?.stop();
      stopVoice();
      stopTranslation();
    }
    setPaused(!paused);
  }

  async function sign() {
    const text = draft.trim();
    if (paused || translation.current || !text || !avatarEnabled || language !== 'en-IN') return;
    const request = new AbortController();
    translation.current = request;
    setSigning(true);
    setSignError('');
    setSendStatus('');
    speech.stop();
    const timeout = setTimeout(() => request.abort('timeout'), 47000);
    try {
      const response = await fetch('/v1/signing/translate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sentence: text }), signal: request.signal,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || 'The signing service is unavailable.');
      if (data.frames.length < 2) throw new Error('The service returned no playable signing motion.');
      if (translation.current !== request) return;
      setSequence({ sequence: data, text });
      addTurn('Speech / text', text, data.gloss);
      setSendStatus('Research signing sequence received.');
    } catch (failure) {
      if (translation.current === request) {
        setSignError(request.signal.reason === 'timeout' ? 'Signing timed out. You can share this as text.' : failure.message);
      }
    } finally {
      clearTimeout(timeout);
      if (translation.current === request) {
        translation.current = null;
        setSigning(false);
      }
    }
  }

  function shareText(speaker, value) {
    if (!value.trim() || paused) return;
    addTurn(speaker, value.trim());
    setSendStatus('Message added to this conversation.');
  }

  const availableVoices = voices.filter(item => item.lang.toLowerCase().split('-')[0] === language.slice(0, 2));

  function speak(message, addToHistory) {
    if (paused || !message.text.trim()) return;
    setReplyError('');
    if (!synthesis || !window.SpeechSynthesisUtterance) {
      setReplyError('Speech playback is unavailable in this browser. You can share the reply as text.');
      return;
    }
    speech.stop();
    stopVoice();
    const next = new SpeechSynthesisUtterance(message.text);
    next.lang = message.language;
    next.voice = voices.find(item => item.voiceURI === message.voice)
      || voices.find(item => item.lang.toLowerCase() === message.language.toLowerCase()) || null;
    utterance.current = next;
    next.onstart = () => {
      if (utterance.current !== next) return;
      setLastSpoken(message);
      if (addToHistory) addTurn('Sign / reply', message.text);
    };
    next.onend = () => {
      if (utterance.current === next) { utterance.current = null; setSpeaking(false); }
    };
    next.onerror = () => {
      if (utterance.current === next) {
        utterance.current = null;
        setReplyError('Speech playback failed. Try another voice or share the reply as text.');
        setSpeaking(false);
      }
    };
    setSpeaking(true);
    synthesis.speak(next);
  }

  return (
    <div className={'studio-theme' + (large ? ' studio-large' : '')} data-theme={theme}>
      <a className="studio-skip" href="#studio-main">Skip to workspace</a>
      <header className="studio-top">
        <Brand />
        <nav className="connect-nav" aria-label="Other communication tools"><a href="/video-call">Video call</a><a href="/?accounts=1">Accounts &amp; rooms</a></nav>
      </header>
      <main className="studio-main" id="studio-main">
        <div className="studio-heading">
          <div><p className="studio-kicker">Indian Sign Language</p>
            <h1>Communication workspace</h1>
            <p>Use speech, signing or text to take turns on this device.</p></div>
          <button className="studio-secondary" onClick={togglePause}>{paused ? 'Resume conversation' : 'Pause conversation'}</button>
        </div>
        {paused && <p className="studio-notice" role="status">Conversation paused. Resume to use the microphone, camera or playback.</p>}
        {capabilityError && <p className="studio-notice" role="status">Could not check ISL services. <button className="studio-link" onClick={() => setCapabilityAttempt(value => value + 1)}>Retry service check</button></p>}
        <nav className="studio-modes" aria-label="Communication mode">
          {modes.map(([value, label]) => <button key={value} aria-pressed={mode === value} onClick={() => selectMode(value)}>{label}</button>)}
        </nav>
        <div className="studio-grid">
          <section className="studio-card" aria-labelledby="speech-title" hidden={mode === 'sign'}>
            <h2 id="speech-title">Speech to sign</h2>
            <p>Speak or type, then review the message before sharing it.</p>
            <div className="studio-actions">
              {(speech.listening || speech.pending) ? <button className="studio-secondary" onClick={speech.stop}>Stop microphone</button>
                : <button disabled={paused || speaking} onClick={() => speech.start(language)}>Start microphone</button>}
              <span className="studio-status" role="status">{speech.listening ? 'Listening…' : speech.pending ? 'Connecting to microphone…' : 'Microphone off'}</span>
            </div>
            <p className="studio-hint">Your browser may send audio to its speech recognition provider.</p>
            {speech.error && <p className="studio-error" role="alert">{speech.error}</p>}
            {(transcript || speech.interim) && <div className="studio-transcript">
              <strong>Live transcript</strong><p>{transcript} <em>{speech.interim}</em></p>
            </div>}
            <label htmlFor="studio-draft">Message to share</label>
            <textarea id="studio-draft" rows="3" maxLength={MAX_DRAFT} value={draft} onChange={event => setDraft(event.target.value)} />
            {transcript.length > MAX_DRAFT && <p className="studio-hint">Long transcripts can be shared in parts. The message field holds 300 characters.</p>}
            <div className="studio-actions">
              <button onClick={() => shareText('Speech / text', draft)} disabled={paused || !draft.trim()}>Share as text</button>
              <button className="studio-secondary" onClick={() => { setDraft(''); setTranscript(''); }} disabled={!draft && !transcript}>Clear message</button>
            </div>
            {capabilities?.research_avatar && <details className="studio-research" open={avatarEnabled || undefined}>
              <summary>Research signing avatar</summary>
              <p>SignPlug receives the English text you send. Its research output has no signer verification in this app.</p>
              {!avatarEnabled ? <button className="studio-secondary" disabled={paused} onClick={() => setAvatarEnabled(true)}>Enable research avatar</button>
                : <>
                  <div className="studio-actions">
                    <button disabled={paused || signing || !draft.trim() || language !== 'en-IN'} onClick={sign}>{signing ? 'Requesting signing…' : 'Send English text to SignPlug'}</button>
                    <button className="studio-secondary" onClick={() => { stopTranslation(); setSequence(null); setAvatarEnabled(false); }}>Disable avatar</button>
                  </div>
                  {language !== 'en-IN' && <p>Choose English (India) to send a message for research signing.</p>}
                  {signError && <p className="studio-error" role="alert">{signError}</p>}
                  {sequence && <p className="studio-hint">Source message: {sequence.text}</p>}
                  <Suspense fallback={<p role="status">Loading signing player…</p>}>
                    <SigningAvatar incoming={sequence} suspended={paused || mode === 'sign'} />
                  </Suspense>
                </>}
            </details>}
            {capabilities && !capabilities.research_avatar && <p className="studio-hint">Research signing is unavailable in this deployment.</p>}
          </section>
          <section className="studio-card" aria-labelledby="sign-title" hidden={mode === 'speech'}>
            <h2 id="sign-title">Sign to speech</h2>
            <p>{capabilities?.phrase_model_configured ? 'Capture one phrase, then review and edit the suggested reply.' : 'Type a reply to share or speak aloud.'}</p>
            {collecting && <p className="studio-notice">Local data collection. Capture only with the signer's consent. Landmark files download to this device.</p>}
            <StudioCamera ref={camera} paused={paused} facingMode={cameraSide} collecting={collecting}
              installed={capabilities?.holistic_bundle_present} phraseModel={capabilities?.phrase_model_configured}
              onInference={() => { setSuggestion(null); setReplyError(''); }}
              onError={setReplyError} onResult={setSuggestion} />
            {capabilities && !capabilities.phrase_model_configured && <p className="studio-hint">No ISL phrase model is installed.</p>}
            {suggestion && <div className="studio-notice">
              <p role="status">{suggestion.text ? 'Suggested phrase: ' + suggestion.text : 'Unknown or uncertain gesture.'} {Math.round(suggestion.score * 100)}% model score.</p>
              {suggestion.text && <button className="studio-secondary" disabled={paused} onClick={() => {
                setReply(suggestion.text); setSuggestion(null);
              }}>Use suggestion</button>}
            </div>}
            <label htmlFor="studio-reply">Reply to review</label>
            <textarea id="studio-reply" rows="3" maxLength={MAX_DRAFT} value={reply} onChange={event => setReply(event.target.value)} />
            {replyError && <p className="studio-error" role="alert">{replyError}</p>}
            <div className="studio-actions">
              {speaking ? <button onClick={stopVoice}>Stop speech</button>
                : <button onClick={() => speak({ text: reply.trim(), language, voice }, true)} disabled={paused || !reply.trim()}>Speak reply</button>}
              <button className="studio-secondary" onClick={() => speak(lastSpoken, false)} disabled={paused || speaking || !lastSpoken}>Repeat speech</button>
              <button className="studio-secondary" onClick={() => shareText('Sign / reply', reply)} disabled={paused || !reply.trim()}>Share reply as text</button>
            </div>
          </section>
        </div>
        <div className="studio-grid studio-bottom">
          <section className="studio-card" aria-labelledby="history-title">
            <div className="studio-heading studio-section-heading">
              <h2 id="history-title">Conversation history</h2>
              <button className="studio-link" disabled={!history.length} onClick={() => { setHistory([]); setSendStatus('History cleared.'); }}>Clear history</button>
            </div>
            <p className="studio-visually-hidden" role="status">{sendStatus}</p>
            {history.length === 0 ? <p>Messages shared on this page will appear here.</p> : <ol className="studio-history">
              {history.map(message => <li key={message.id}>
                <div><strong>{message.speaker}</strong><time dateTime={message.time.toISOString()}>{timeFormat.format(message.time)}</time></div>
                <p dir="auto">{message.text}</p>
                {message.gloss && <p className="studio-hint">Research gloss: {message.gloss}</p>}
              </li>)}
            </ol>}
          </section>
          <section className="studio-card" aria-labelledby="settings-title">
            <h2 id="settings-title">Settings</h2>
            <div className="studio-settings">
              <label>Sign language<select aria-label="Sign language" value="isl" disabled><option value="isl">Indian Sign Language</option></select></label>
              <label>Spoken language<select aria-label="Spoken language" value={language} onChange={event => {
                speech.stop(); stopVoice(); stopTranslation(); setVoice(''); setLanguage(event.target.value);
              }}>
                <option value="en-IN">English (India)</option><option value="hi-IN">Hindi (India)</option>
              </select></label>
              <label>Voice<select aria-label="Voice" value={voice} onChange={event => setVoice(event.target.value)}>
                <option value="">Browser language default</option>
                {availableVoices.map(item => <option key={item.voiceURI} value={item.voiceURI}>{item.name} ({item.lang})</option>)}
              </select></label>
              <label>Camera<select aria-label="Camera" value={cameraSide} onChange={event => {
                camera.current?.stop(); setCameraSide(event.target.value);
              }}><option value="user">Front camera</option><option value="environment">Rear camera</option></select></label>
              <label>Theme<select aria-label="Theme" value={theme} onChange={event => setTheme(event.target.value)}>
                <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
              </select></label>
              <label className="studio-check"><input type="checkbox" checked={large} onChange={event => setLarge(event.target.checked)} /> Larger text</label>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
