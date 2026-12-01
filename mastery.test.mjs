import test from 'node:test';
import assert from 'node:assert/strict';
import { levelCounts, masteryLevel, newProgress, recordAnswer } from './study.mjs';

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
