// Deterministic browser fixtures. No microphone speech or cloud ASR is tested here.
function installSpeechMocks() {
  window.speechStarts = 0;
  window.spokenTexts = [];
  window.speechCancels = 0;
  class Recognition {
    start() { window.speechStarts += 1; window.testSpeech = this; }
    stop() { this.onend?.(); }
    abort() { this.onend?.(); }
    emit(text, final) {
      const value = [{ transcript: text }];
      value.isFinal = final;
      this.onresult?.({ results: [value], resultIndex: 0 });
      if (final) this.onend?.();
    }
  }
  window.SpeechRecognition = Recognition;
  window.webkitSpeechRecognition = Recognition;
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  const voices = [
    { voiceURI: 'fixture-en', name: 'Test English', lang: 'en-IN', localService: true },
    { voiceURI: 'fixture-hi', name: 'Test Hindi', lang: 'hi-IN', localService: true },
    { voiceURI: 'fixture-remote', name: 'Test remote English', lang: 'en-IN', localService: false },
  ];
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
    getVoices: () => voices, addEventListener() {}, removeEventListener() {},
    cancel() { window.speechCancels += 1; },
    speak(utterance) {
      window.spokenTexts.push({ text: utterance.text, lang: utterance.lang });
      utterance.onstart?.();
      setTimeout(() => utterance.onend?.(), 20);
    },
  } });
}
module.exports = { installSpeechMocks };
