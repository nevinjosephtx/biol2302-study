import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CONTINUE_USER_KEY, DECKS, DECK_STORAGE_KEY, allowsWritten, answerModes, deckInfo, formatFor, matchResult,
  pickDeck, progressKey,
} from './decks.mjs';

test('storage keys and deck list are fixed', () => {
  assert.equal(DECK_STORAGE_KEY, 'biol2302-study-deck');
  assert.equal(CONTINUE_USER_KEY, 'biol2302-study-continue-user');
  assert.deepEqual(DECKS, [
    { key: 'v1', name: 'Original bank', route: 'questions.json', file: 'BIOL2302_Questions.json.gz' },
    { key: 'ap2', name: 'Test-style deck', route: 'deck2.json', file: 'AP2_Concept_Deck.json.gz' },
  ]);
});

test('pickDeck: URL parameter wins over the saved choice, which wins over the default', () => {
  assert.equal(pickDeck('?deck=ap2', 'v1'), 'ap2');
  assert.equal(pickDeck('?deck=v1', 'ap2'), 'v1');
  assert.equal(pickDeck('', 'ap2'), 'ap2');
  assert.equal(pickDeck('', null), 'v1');
  assert.equal(pickDeck('?other=1', null), 'v1');
  assert.equal(pickDeck('?deck=ap2', null), 'ap2');
});

test('pickDeck: unknown names fall back to v1', () => {
  assert.equal(pickDeck('?deck=nope', 'ap2'), 'v1');
  assert.equal(pickDeck('', 'nope'), 'v1');
  assert.equal(pickDeck('', undefined), 'v1');
});

test('deckInfo returns the matching entry and v1 for unknown keys', () => {
  assert.equal(deckInfo('ap2'), DECKS[1]);
  assert.equal(deckInfo('v1'), DECKS[0]);
  assert.equal(deckInfo('missing'), DECKS[0]);
});

test('progressKey keeps the v1 key unchanged and namespaces ap2', () => {
  assert.equal(progressKey('v1', 'u1'), 'biol2302-study-progress-v1:user:u1');
  assert.equal(progressKey('ap2', 'u1'), 'biol2302-study-progress-v1:deck:ap2:user:u1');
  assert.equal(progressKey(DECKS[0], 'u1'), 'biol2302-study-progress-v1:user:u1');
  assert.equal(progressKey(DECKS[1], 'u1'), 'biol2302-study-progress-v1:deck:ap2:user:u1');
});

test('answerModes defaults to mc and fr; a non-empty array is used as given', () => {
  assert.deepEqual(answerModes({}), ['mc', 'fr']);
  assert.deepEqual(answerModes({ answerModes: [] }), ['mc', 'fr']);
  assert.deepEqual(answerModes({ answerModes: 'mc' }), ['mc', 'fr']);
  assert.deepEqual(answerModes({ answerModes: ['mc'] }), ['mc']);
  assert.deepEqual(answerModes({ answerModes: ['mc', 'fr'] }), ['mc', 'fr']);
});

test('allowsWritten and formatFor only allow free response when the question includes fr', () => {
  assert.equal(allowsWritten({}), true);
  assert.equal(allowsWritten({ answerModes: ['mc'] }), false);
  assert.equal(formatFor({}, 'fr'), 'fr');
  assert.equal(formatFor({}, 'mc'), 'mc');
  assert.equal(formatFor({ answerModes: ['mc'] }, 'fr'), 'mc');
  assert.equal(formatFor({ answerModes: ['mc'] }, 'mc'), 'mc');
});

test('matchResult: every row must be picked correctly', () => {
  const q = { matching: { rows: [
    { id: 'r1', correctOptionId: 'o1' },
    { id: 'r2', correctOptionId: 'o2' },
  ] } };
  assert.deepEqual(matchResult(q, { r1: 'o1', r2: 'o2' }), {
    correct: true,
    rows: [
      { id: 'r1', correct: true, picked: 'o1', correctOptionId: 'o1' },
      { id: 'r2', correct: true, picked: 'o2', correctOptionId: 'o2' },
    ],
  });
  const partial = matchResult(q, { r1: 'o1', r2: 'o1' });
  assert.equal(partial.correct, false);
  assert.deepEqual(partial.rows.map(r => r.correct), [true, false]);
  assert.equal(partial.rows[1].picked, 'o1');
});

test('matchResult: a missing pick is wrong', () => {
  const q = { matching: { rows: [{ id: 'r1', correctOptionId: 'o1' }, { id: 'r2', correctOptionId: 'o2' }] } };
  const result = matchResult(q, { r1: 'o1' });
  assert.equal(result.correct, false);
  assert.deepEqual(result.rows[1], { id: 'r2', correct: false, picked: null, correctOptionId: 'o2' });
  assert.equal(matchResult(q, null).correct, false);
  assert.equal(matchResult(q, {}).correct, false);
});
