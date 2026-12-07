import React, { useEffect, useRef, useState } from 'react';
import { SpeechOutputControls, useSpeechVoice } from './SpeechControls';

export default function SignVoicePanel({ videoRef, enabled = true, ticket = '', onConfirm }) {
  const close = useRef(null);
  const generation = useRef(0);
  const mounted = useRef(true);
  const [consent, setConsent] = useState(false);
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [candidate, setCandidate] = useState(null);
  const [status, setStatus] = useState('Sign suggestions are off.');
  const [draft, setDraft] = useState('');
  const [language, setLanguage] = useState('en-IN');
  const [error, setError] = useState('');
  const voice = useSpeechVoice(language);

  function stop() {
    generation.current += 1;
    close.current?.(); close.current = null;
    setRunning(false); setLoading(false); setCandidate(null);
    setStatus('Sign suggestions are off.');
  }
  useEffect(() => { if (!enabled) stop(); }, [enabled]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; generation.current += 1; close.current?.(); };
  }, []);

  async function start() {
    if (!consent || !enabled || loading || running) return;
    if (!videoRef.current?.videoWidth) { setError('Start your camera first, then enable sign suggestions.'); return; }
    const attempt = ++generation.current;
    setError(''); setLoading(true); setStatus('Loading hand tracking…');
    try {
      const { openRecognizer } = await import('./recognizer');
      const release = await openRecognizer(videoRef.current, text => {
        if (mounted.current && generation.current === attempt) setStatus(text);
      }, {
        intervalMs: 500,
        headers: ticket ? { Authorization: 'Bearer ' + ticket } : {},
        onPrediction: value => {
          if (mounted.current && generation.current === attempt) setCandidate(value);
        },
      });
      if (!mounted.current || generation.current !== attempt) { release(); return; }
      close.current = release; setRunning(true); setLoading(false);
    } catch (failure) {
      if (mounted.current && generation.current === attempt) { setLoading(false); setError(failure.message); }
    }
  }

  function confirm() {
    const text = draft.trim();
    if (!text || !voice.canSpeak) return;
    if (onConfirm && onConfirm({ text, language }) === false) {
      setError('The call is reconnecting. Your text is saved here; try again shortly.'); return;
    }
    voice.speak(text);
  }

  return <section className="sign-voice-panel" aria-label="Sign to voice controls">
    <p className="notice">Experimental A–Z / 0–9 suggestions only. They can be wrong. Add letters yourself, review the message, then confirm speech. Everyday signs and sentences are not recognized.</p>
    <label className="check-label"><input type="checkbox" checked={consent} onChange={event => {
      setConsent(event.target.checked); if (!event.target.checked) stop();
    }} />Allow hand landmarks to be sent to this demo server. Camera video stays in this browser unless you are in a video call.</label>
    {running || loading
      ? <button type="button" className="quiet" onClick={stop}>Stop sign suggestions</button>
      : <button type="button" disabled={!consent || !enabled} onClick={start}>Start sign suggestions</button>}
    <p role="status">{status}</p>
    <div className="suggestion-box"><span>Suggested character</span><strong>{candidate?.prediction || '—'}</strong>
      <button type="button" className="quiet" disabled={!candidate || draft.length >= 300} onClick={() => {
        setDraft(value => (value + candidate.prediction).slice(0, 300)); setCandidate(null);
      }}>Add suggestion</button>
    </div>
    <label>Confirmed message<textarea aria-label="Confirmed message" value={draft} maxLength={300} rows={3}
      onChange={event => setDraft(event.target.value)} placeholder="Build a word from suggestions, or type and correct it." /></label>
    <div className="button-row">
      <button type="button" className="quiet" disabled={!draft} onClick={() => setDraft(value => (value + ' ').slice(0, 300))}>Add space</button>
      <button type="button" className="quiet" disabled={!draft} onClick={() => { setDraft(''); voice.stop(); }}>Clear message</button>
    </div>
    <SpeechOutputControls language={language} setLanguage={setLanguage} voice={voice} />
    {onConfirm && <p className="detail">Confirming also sends this text to the other participant. They can enable read-aloud using their own browser voice service.</p>}
    <button type="button" disabled={!draft.trim() || !voice.canSpeak} onClick={confirm}>{onConfirm ? 'Confirm, speak and send' : 'Confirm and speak'}</button>
    {error && <p className="notice error" role="alert">{error}</p>}
  </section>;
}
