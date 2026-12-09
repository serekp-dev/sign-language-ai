import { useEffect, useRef, useState } from 'react';

const problems = {
  'not-allowed': 'Microphone access was denied. Check browser permissions or type below.',
  'service-not-allowed': 'This browser has disabled speech recognition. You can type below.',
  'audio-capture': 'A microphone could not be opened. Check your microphone or type below.',
  'language-not-supported': 'The browser does not support this recognition language.',
  network: 'The speech recognition service lost its connection. Start the microphone to retry.',
};

export function useSpeechInput(onText) {
  const active = useRef(null);
  const callback = useRef(onText);
  callback.current = onText;
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  function release() {
    const session = active.current;
    active.current = null;
    if (!session) return;
    clearTimeout(session.retry);
    session.engine.abort();
  }

  function stop() {
    release();
    setListening(false);
    setPending(false);
    setInterim('');
  }

  useEffect(() => release, []);

  function start(language) {
    if (active.current) return;
    setError('');
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      setError('Live transcription is unavailable in this browser. You can type below.');
      return;
    }
    const engine = new Recognition();
    const session = { engine, retry: null, restarts: 0 };
    active.current = session;
    engine.lang = language;
    engine.continuous = true;
    engine.interimResults = true;
    setPending(true);
    engine.onstart = () => {
      if (active.current !== session) return;
      setListening(true);
      setPending(false);
    };
    engine.onresult = event => {
      if (active.current !== session) return;
      session.restarts = 0;
      const draft = [];
      const final = [];
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const text = result[0]?.transcript.trim();
        if (text) (result.isFinal ? final : draft).push(text);
      }
      if (final.length) callback.current(final.join(' '));
      setInterim(draft.join(' '));
    };
    engine.onerror = event => {
      if (active.current !== session || event.error === 'no-speech') return;
      setError(problems[event.error] || 'Speech recognition stopped. Start the microphone to try again.');
      stop();
    };
    function listen() {
      if (active.current !== session) return;
      try {
        engine.start();
      } catch {
        setError('The microphone could not start. Try again or type below.');
        stop();
      }
    }
    engine.onend = () => {
      if (active.current !== session) return;
      setListening(false);
      setInterim('');
      if (++session.restarts > 3) {
        setError('The browser stopped listening. Start the microphone to resume.');
        stop();
        return;
      }
      setPending(true);
      session.retry = setTimeout(listen, 350);
    };
    listen();
  }

  return { listening, pending, interim, error, start, stop };
}
