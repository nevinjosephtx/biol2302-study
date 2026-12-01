import test from 'node:test';
import assert from 'node:assert/strict';
import { startLearnSession, learnSessionStatus, recordLearnSessionAnswer, shouldDeferLearnQuestion } from './learn-session.mjs';
import { newProgress, nextLearn } from './study.mjs';
import { correctLearnSessionAnswer } from './learn-session.mjs';

test('targeted Learn does not fall back to another concept', () => {
  const questions = [
    { id: 'other', number: 1, unitId: 'u', conceptId: 'other' },
    { id: 'target', number: 2, unitId: 'u', conceptId: 'target' },
  ];
  const data = { questions, units: [{ id: 'u' }] };
  const progress = newProgress();
  assert.equal(nextLearn(data, progress).id, 'other');
  assert.equal(nextLearn(data, progress, { conceptId: 'target' }).id, 'target');
  assert.equal(nextLearn(data, progress, { conceptId: 'target', exclude: 'target', ahead: true }), null);
});

test('due reviews mix chapters only after the first pass and within the same priority', () => {
  const questions = [
    { id: 'last', number: 1, unitId: 'a' },
    { id: 'same', number: 2, unitId: 'a' },
    { id: 'other', number: 3, unitId: 'b' },
  ];
  const data = { questions, units: [{ id: 'a' }, { id: 'b' }] };
  const progress = newProgress();
  const options = { exclude: 'last', now: 10 };
  for (const { id } of questions) {
    progress.learned[id] = true;
    progress.records[id] = { status: 'correct', dueAt: 0, readyAfterTurn: 0 };
  }
  assert.equal(nextLearn(data, progress, options).id, 'other');
  assert.equal(nextLearn(data, progress, { ...options, unitId: 'a' }).id, 'same');
  assert.equal(nextLearn({ ...data, questions: questions.slice(0, 2) }, progress, options).id, 'same');
  delete progress.learned.other;
  assert.equal(nextLearn(data, progress, options).id, 'same');
  progress.learned.other = true;
  progress.records.same.status = 'incorrect';
  assert.equal(nextLearn(data, progress, options).id, 'same');
});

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
