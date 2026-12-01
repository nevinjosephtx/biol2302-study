import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, defaultPace, levelCounts, masteryLevel, newProgress, readProgress, recordAnswer, retractAnswer } from './study.mjs';

test('mastery uses the existing streak and recall requirement', () => {
  const progress = newProgress();
  const question = { id: 'a' };
  const level = () => masteryLevel(progress.records.a);
  const answer = (correct, mode) => recordAnswer(progress, question, correct, mode, true, 0);
  assert.equal(level(), 'new');
  answer(true, 'mc');
  assert.equal(level(), 'learning');
  answer(true, 'mc');
  assert.equal(level(), 'familiar');
  answer(true, 'mc');
  assert.equal(level(), 'familiar');
  answer(true, 'fr');
  assert.equal(level(), 'mastered');
  answer(false, 'fr');
  assert.equal(level(), 'learning');
  assert.deepEqual(levelCounts(progress, [question, { id: 'b' }]), {
    new: 1, learning: 1, familiar: 0, mastered: 0,
  });
});

test('version 1 progress from before SM-2 loads, migrates with defaults, and keeps scheduling', () => {
  const day = 1000 * DAY;
  const old = { version: 1, turn: 7, learned: { A1: true }, focus: {}, completedCheckIns: {},
    records: { A1: {
      status: 'correct', attempts: 3, correctCount: 2, misses: 1, streak: 2, recallWins: 1, mastered: false,
      lastAt: day, dueAt: day + 6 * DAY, readyAfterTurn: 5,
      last: { previous: { status: 'incorrect', attempts: 2, correctCount: 1, misses: 1, streak: 0, recallWins: 0,
        mastered: false, lastAt: day - DAY, dueAt: day - DAY, readyAfterTurn: 3 }, turn: 7, at: day, mode: 'fr' },
    } } };
  const p = readProgress(JSON.stringify(old));
  assert.equal(p.version, 2);
  assert.equal(p.records.A1.ease, 2.5);
  assert.equal(p.records.A1.interval, 6);
  assert.equal(p.records.A1.reps, 1);
  assert.equal(p.records.A1.last.previous.ease, 2.5);
  assert.deepEqual(p.pace, defaultPace());
  assert.equal(masteryLevel(p.records.A1), 'familiar');

  recordAnswer(p, { id: 'A1' }, true, 'mc', true, day);
  assert.equal(p.records.A1.reps, 2);
  assert.equal(p.records.A1.streak, 3);
  assert.equal(p.records.A1.dueAt, day + 6 * DAY);
  assert.equal(p.turn, 8);
  assert.equal(retractAnswer(p, { id: 'A1' }), true);
  assert.equal(p.records.A1.streak, 2);
  assert.equal(p.turn, 7);
  assert.equal(p.learned.A1, true);

  assert.equal(readProgress(JSON.stringify({ ...old, version: 9 })).turn, 0);
});

test('a card counts as new once, at its first Learn pass, not again after a browse answer', () => {
  const p = newProgress();
  const card = { id: 'X' };
  const t = 1000 * DAY;
  recordAnswer(p, card, false, 'mc', false, t);
  assert.equal(p.pace.newToday, 0);
  recordAnswer(p, card, true, 'mc', true, t + 60000);
  assert.equal(p.pace.newToday, 1);
  recordAnswer(p, card, true, 'fr', true, t + 120000);
  assert.equal(p.pace.newToday, 1);
});
