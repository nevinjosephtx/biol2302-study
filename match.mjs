// Match (Knowt-style): pair each short question prompt with its answer as fast as possible.
// Pure functions over the question bank and saved progress. Read-only: nothing here changes progress.

import { isStarred, missesOf } from './study.mjs';

export const ROUND_SIZE = 6;
const MAX_ANSWER_WORDS = 6;
// Prompts that only make sense next to their figure, and answers that point at other choices.
const NEEDS_FIGURE = /figure|image|shown|diagram|label|arrow|this (slide|graph)/i;
const REFERS_TO_CHOICES = /^(neither|both|all of|none of)\b/i;

const answerKey = text => text.trim().toLowerCase();

// Every question whose multiple-choice prompt and short correct answer stand alone as a pair.
export function matchPairs(data, chapterId = null) {
  return data.questions
    .filter(q => !chapterId || (q.chapterId ?? q.unitId) === chapterId)
    .filter(q => {
      const { prompt, correctText } = q.multipleChoice;
      return correctText.split(/\s+/).length <= MAX_ANSWER_WORDS
        && !NEEDS_FIGURE.test(prompt) && !REFERS_TO_CHOICES.test(correctText);
    })
    .map(q => ({ id: q.id, conceptId: q.conceptId, prompt: q.multipleChoice.prompt, answer: q.multipleChoice.correctText }));
}

function shuffle(items, random) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Picks a round of pairs with distinct answers (so every match is unambiguous).
// Missed and starred questions are more likely to appear.
export function buildRound(data, progress, { chapterId = null, size = ROUND_SIZE, random = Math.random } = {}) {
  const weight = p => 1 + missesOf(progress, p.id) + 2 * isStarred(progress, p.id);
  // Weighted order without replacement: smaller key = earlier (Efraimidis–Spirakis).
  const ordered = matchPairs(data, chapterId)
    .map(p => ({ p, key: -Math.log(1 - random()) / weight(p) }))
    .sort((a, b) => a.key - b.key)
    .map(x => x.p);
  const pairs = [], answers = new Set();
  for (const p of ordered) {
    if (pairs.length === size) break;
    if (answers.has(answerKey(p.answer))) continue;
    answers.add(answerKey(p.answer));
    pairs.push(p);
  }
  return { pairs, prompts: shuffle(pairs.map(p => p.id), random), answers: shuffle(pairs.map(p => p.id), random) };
}

export function startMatch(round, now = Date.now()) {
  return { round, matched: [], mistakes: 0, missedIds: [], startedAt: now, finishedAt: null };
}

// Tries one prompt (question id) against one answer tile (the id of the question it belongs to).
export function tryMatch(state, promptId, answerId, now = Date.now()) {
  const alreadyMatched = state.matched.includes(promptId) || state.matched.includes(answerId);
  if (state.finishedAt || alreadyMatched) return { state, correct: false };
  if (promptId !== answerId) {
    const missedIds = state.missedIds.includes(promptId) ? state.missedIds : [...state.missedIds, promptId];
    return { state: { ...state, mistakes: state.mistakes + 1, missedIds }, correct: false };
  }
  const matched = [...state.matched, promptId];
  const finishedAt = matched.length === state.round.pairs.length ? now : null;
  return { state: { ...state, matched, finishedAt }, correct: true };
}

// One click on the board. Board = { game, selected:{side,id}|null, wrong:[promptId, answerId]|null }.
// A click on the selected tile clears it, a click on the same side moves the selection, and a click on
// the other side tries the pair. `wrong` holds the last wrong pair so the UI can flag it until the next click.
export function pickTile(board, side, id, now = Date.now()) {
  const { selected } = board;
  if (!selected || selected.side === side) {
    const same = selected?.side === side && selected.id === id;
    return { ...board, selected: same ? null : { side, id }, wrong: null };
  }
  const [promptId, answerId] = side === 'answer' ? [selected.id, id] : [id, selected.id];
  const { state, correct } = tryMatch(board.game, promptId, answerId, now);
  return { game: state, selected: null, wrong: correct ? null : [promptId, answerId] };
}

// Round result. The UI shows matches and mistakes only (no timed modes); seconds is kept for tests/analytics.
export function matchScore(state) {
  const seconds = ((state.finishedAt ?? state.startedAt) - state.startedAt) / 1000 + state.mistakes;
  return { seconds: Math.round(seconds * 10) / 10, mistakes: state.mistakes, missedIds: state.missedIds };
}
