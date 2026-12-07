export function prepareSpeechText(text, language, entries) {
  const original = text.trim().slice(0, 300);
  if (language === 'en-IN') return { text: original, kind: 'english', original };
  const normalize = value => value.normalize('NFC').trim().replace(/[।.!?]+$/u, '').replace(/\s+/gu, ' ');
  if (language === 'hi-IN') {
    const entry = entries.find(value => normalize(value.hindi_label) === normalize(original));
    if (entry) return { text: entry.english_label, kind: 'draft-phrase', original, meaningId: entry.meaning_id };
  }
  return { text: '', kind: 'caption-only', original };
}
