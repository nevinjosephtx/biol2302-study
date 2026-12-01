// Two independent question decks. Each deck keeps its own saved progress; the users list is shared.
// Pure helpers only: no DOM or storage access here, so app.mjs and the tests can both use them.

export const DECK_STORAGE_KEY = 'biol2302-study-deck';
export const CONTINUE_USER_KEY = 'biol2302-study-continue-user';
export const DECKS = [
  { key: 'v1', name: 'Original bank', route: 'questions.json', file: 'BIOL2302_Questions.json.gz' },
  { key: 'ap2', name: 'Test-style deck', route: 'deck2.json', file: 'AP2_Concept_Deck.json.gz' },
];

const DEFAULT_KEY = 'v1';
const isKnown = key => DECKS.some(d => d.key === key);

// The ?deck= URL parameter wins over the saved choice. An unknown deck name falls back to 'v1'.
export function pickDeck(search, stored) {
  const fromUrl = new URLSearchParams(search ?? '').get('deck');
  const chosen = fromUrl !== null ? fromUrl : stored;
  return isKnown(chosen) ? chosen : DEFAULT_KEY;
}

export function deckInfo(key) {
  return DECKS.find(d => d.key === key) ?? DECKS[0];
}

// Accepts a deck key ('ap2') or a DECKS entry ({ key: 'ap2', ... }).
export function progressKey(deck, userId) {
  const key = typeof deck === 'string' ? deck : deck?.key;
  if (key === DEFAULT_KEY) return 'biol2302-study-progress-v1:user:' + userId;
  return 'biol2302-study-progress-v1:deck:' + key + ':user:' + userId;
}

export function answerModes(q) {
  return Array.isArray(q?.answerModes) && q.answerModes.length ? q.answerModes : ['mc', 'fr'];
}

export function allowsWritten(q) {
  return answerModes(q).includes('fr');
}

export function formatFor(q, wanted) {
  return wanted === 'fr' && allowsWritten(q) ? 'fr' : 'mc';
}

// picks = { rowId: optionId }. A missing pick counts as wrong.
export function matchResult(q, picks) {
  const rows = (q?.matching?.rows ?? []).map(row => {
    const raw = picks && typeof picks === 'object' ? picks[row.id] : undefined;
    const picked = raw ? raw : null;
    return { id: row.id, correct: picked !== null && picked === row.correctOptionId, picked, correctOptionId: row.correctOptionId };
  });
  return { correct: rows.length > 0 && rows.every(r => r.correct), rows };
}
