import test from 'node:test';
import assert from 'node:assert/strict';
import { startLearnSession, learnSessionStatus, recordLearnSessionAnswer, shouldDeferLearnQuestion } from './learn-session.mjs';
import { newProgress, nextLearn } from './study.mjs';

test('Learn session counts unique correct cards and stops at the attempt limit', () => {
  const session = startLearnSession(10);
  recordLearnSessionAnswer(session, 'a', true);
  recordLearnSessionAnswer(session, 'a', true);
  for (let attempt = 0; attempt < 28; attempt++) recordLearnSessionAnswer(session, 'b', false);
  recordLearnSessionAnswer(session, 'c', true);
  assert.deepEqual([...session.correctIds], ['a']);
  assert.equal(session.attempts, 30);
  assert.equal(learnSessionStatus(session), 'attempt-limit');
});

test('twice-missed cards go behind other eligible cards but remain available', () => {
  const session = startLearnSession(10);
  recordLearnSessionAnswer(session, 'a', false);
  recordLearnSessionAnswer(session, 'a', false);
  const questions = [{ id: 'a', number: 1, unitId: 'u' }, { id: 'b', number: 2, unitId: 'u' }];
  const progress = newProgress();
  const options = { unitId: 'u', shouldDefer: id => shouldDeferLearnQuestion(session, id) };
  assert.equal(nextLearn({ questions }, progress, options).id, 'b');
  assert.equal(nextLearn({ questions }, progress, { ...options, exclude: 'b' }).id, 'a');
});
