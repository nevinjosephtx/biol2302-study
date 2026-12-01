import test from 'node:test';
import assert from 'node:assert/strict';
import { startLearnSession, learnSessionStatus, recordLearnSessionAnswer, shouldDeferLearnQuestion } from './learn-session.mjs';
import { newProgress, nextLearn } from './study.mjs';
import { correctLearnSessionAnswer } from './learn-session.mjs';

test('correcting a grade replaces the attempt and keeps credit from other correct answers', () => {
  const session = startLearnSession(10);
  recordLearnSessionAnswer(session, 'a', true);
  recordLearnSessionAnswer(session, 'a', true);
  correctLearnSessionAnswer(session, 'a', true, false);
  assert.equal(session.correctIds.size, 1);
  correctLearnSessionAnswer(session, 'a', false, true);
  assert.equal(session.correctIds.size, 1);
  assert.equal(session.attempts, 2);
  recordLearnSessionAnswer(session, 'b', true);
  correctLearnSessionAnswer(session, 'b', true, false);
  assert.equal(session.correctIds.has('b'), false);
});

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
