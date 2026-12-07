import React, { useCallback, useEffect, useRef, useState } from 'react';

export function SpeechCapture({ onFinal, enabled = true }) {
  const controller = useRef(null);
  const callback = useRef(onFinal);
  callback.current = onFinal;
  const [language, setLanguage] = useState('en-IN');
  const [consent, setConsent] = useState(false);
  const [listening, setListening] = useState(false);
  const [partial, setPartial] = useState('');
  const [error, setError] = useState('');
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  const cancel = useCallback(() => {
    const current = controller.current;
    controller.current = null;
    current?.abort();
    setListening(false);
    setPartial('');
  }, []);
  useEffect(() => {
    if (!enabled) cancel();
  }, [enabled, cancel]);
  useEffect(() => {
    const hide = () => cancel();
    window.addEventListener('pagehide', hide);
    return () => {
      window.removeEventListener('pagehide', hide);
      const current = controller.current;
      controller.current = null;
      current?.abort();
    };
  }, [cancel]);

  function start() {
    if (!Recognition || !consent || !enabled || controller.current) return;
    setError('');
    setPartial('');
    const recognition = new Recognition();
    controller.current = recognition;
    recognition.lang = language;
    recognition.interimResults = true;
    recognition.continuous = false;
    let finalText = '';
    let failed = false;
    recognition.onresult = event => {
      if (controller.current !== recognition) return;
      const results = Array.from(event.results);
      finalText = results.filter(value => value.isFinal).map(value => value[0].transcript).join(' ');
      setPartial(results.map(value => value[0].transcript).join(' '));
    };
    recognition.onerror = event => {
      if (controller.current !== recognition) return;
      failed = true;
      const messages = {
        'not-allowed': 'Microphone permission was denied. Allow access, then try again.',
        'service-not-allowed': 'This browser speech service is unavailable. Type your message instead.',
        'no-speech': 'No speech detected. Try a short phrase or type your message.',
        'network': 'The browser speech service could not connect. Type your message instead.',
        'language-not-supported': 'This speech language is unavailable in your browser.',
      };
      setError(messages[event.error] || 'Speech capture stopped. Try again or type your message.');
    };
    recognition.onend = () => {
      if (controller.current !== recognition) return;
      controller.current = null;
      setListening(false);
      if (!failed && finalText.trim()) callback.current(finalText.trim().slice(0, 300), language);
    };
    try { recognition.start(); setListening(true); }
    catch { controller.current = null; setError('Speech capture could not start. Try again or type your message.'); }
  }

  return <section className="speech-capture" aria-label="Voice input">
    <label>Speech language<select aria-label="Speech language" value={language} disabled={listening} onChange={event => setLanguage(event.target.value)}>
      <option value="en-IN">English (India)</option><option value="hi-IN">हिन्दी (भारत)</option>
    </select></label>
    <label className="check-label"><input type="checkbox" checked={consent} onChange={event => {
      setConsent(event.target.checked); if (!event.target.checked) cancel();
    }} />Allow my browser's speech service to process microphone audio. Audio may be sent to its provider.</label>
    {!Recognition && <p className="notice">Live speech input is unavailable in this browser. You can still type your message.</p>}
    {!enabled && <p className="detail">Voice input is paused while the microphone is muted or read-aloud is playing.</p>}
    <div className="button-row">
      {listening
        ? <><button type="button" onClick={() => controller.current?.stop()}>Finish listening</button><button type="button" className="quiet" onClick={cancel}>Cancel listening</button></>
        : <button type="button" disabled={!Recognition || !consent || !enabled} onClick={start}>Start listening</button>}
    </div>
    <p role="status" className="speech-status">{listening ? 'Listening… ' : 'Microphone transcription off. '}{partial}</p>
    {error && <p className="notice error" role="alert">{error}</p>}
  </section>;
}

export function useSpeechVoice(language) {
  const [voices, setVoices] = useState([]);
  const [voiceURI, setVoiceURI] = useState('');
  const [remoteConsent, setRemoteConsent] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const mounted = useRef(true);
  const available = Boolean(window.speechSynthesis && window.SpeechSynthesisUtterance);
  useEffect(() => {
    mounted.current = true;
    if (!available) return;
    const update = () => setVoices(window.speechSynthesis.getVoices());
    update();
    window.speechSynthesis.addEventListener('voiceschanged', update);
    return () => {
      mounted.current = false;
      window.speechSynthesis.removeEventListener('voiceschanged', update);
      window.speechSynthesis.cancel();
    };
  }, [available]);
  const options = voices.filter(voice => voice.lang.toLowerCase().split('-')[0] === language.split('-')[0]);
  useEffect(() => {
    if (options.some(voice => voice.voiceURI === voiceURI)) return;
    const preferred = options.find(voice => voice.localService && voice.lang.toLowerCase() === language.toLowerCase())
      || options.find(voice => voice.localService) || options[0];
    setVoiceURI(preferred?.voiceURI || '');
  }, [voices, language, voiceURI]);
  const voice = options.find(value => value.voiceURI === voiceURI);
  const canSpeak = available && Boolean(voice) && (voice.localService || remoteConsent);
  const speak = useCallback((text, textLanguage = language) => {
    setError('');
    if (!available || !voice) { setError('No matching voice is installed. Your text remains available.'); return false; }
    if (!voice.localService && !remoteConsent) { setError('Allow the remote voice service before using this voice.'); return false; }
    if (voice.lang.toLowerCase().split('-')[0] !== textLanguage.toLowerCase().split('-')[0]) {
      setError('Choose a spoken language matching this message before reading it aloud.'); return false;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.onstart = () => { if (mounted.current) { setSpeaking(true); setStatus('Speaking confirmed text…'); } };
    utterance.onend = () => { if (mounted.current) { setSpeaking(false); setStatus('Finished speaking.'); } };
    utterance.onerror = event => {
      if (mounted.current) {
        setSpeaking(false);
        if (!['canceled', 'interrupted'].includes(event.error)) setError('Read-aloud failed. The confirmed text is still shown.');
      }
    };
    window.speechSynthesis.speak(utterance);
    return true;
  }, [available, voice, remoteConsent, language]);
  function stop() { window.speechSynthesis?.cancel(); setSpeaking(false); setStatus('Speech stopped.'); }
  return { available, options, voiceURI, setVoiceURI, remoteConsent, setRemoteConsent, voice, canSpeak, speak, stop, speaking, status, error };
}

export function SpeechOutputControls({ language, setLanguage, voice }) {
  return <div className="speech-output">
    <label>Spoken language<select aria-label="Spoken language" value={language} onChange={event => { voice.stop(); setLanguage(event.target.value); }}>
      <option value="en-IN">English (India)</option><option value="hi-IN">हिन्दी (भारत)</option>
    </select></label>
    <label>Voice<select aria-label="Voice" value={voice.voiceURI} onChange={event => voice.setVoiceURI(event.target.value)} disabled={!voice.options.length}>
      {!voice.options.length && <option value="">No matching voice available</option>}
      {voice.options.map(value => <option key={value.voiceURI} value={value.voiceURI}>{value.name} · {value.lang} · {value.localService ? 'on device' : 'remote service'}</option>)}
    </select></label>
    {voice.voice && !voice.voice.localService && <label className="check-label"><input type="checkbox"
      checked={voice.remoteConsent} onChange={event => { voice.setRemoteConsent(event.target.checked); if (!event.target.checked) voice.stop(); }} />
      Allow the remote voice service to process confirmed text.</label>}
    {!voice.available && <p className="notice">Read-aloud is unavailable in this browser. Use the confirmed text.</p>}
    {voice.available && !voice.options.length && <p className="detail">Install a voice for this language, or select another spoken language.</p>}
    {voice.speaking && <button type="button" className="quiet" onClick={voice.stop}>Stop speaking</button>}
    {voice.status && <p role="status">{voice.status}</p>}
    {voice.error && <p className="notice error" role="alert">{voice.error}</p>}
  </div>;
}
