import test from 'node:test';
import assert from 'node:assert/strict';
import { startLearnSession, learnSessionStatus, recordLearnSessionAnswer, shouldDeferLearnQuestion } from './learn-session.mjs';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { DAY, newProgress, nextLearn, recordAnswer, retractAnswer, saveCheckIn } from './study.mjs';
import { correctLearnSessionAnswer, retractLearnSessionAnswer } from './learn-session.mjs';

const bank = JSON.parse(gunzipSync(await readFile(new URL('./BIOL2302_Questions.json.gz', import.meta.url))).toString('utf8'));

test('targeted Learn does not fall back to another concept', () => {
  const questions = [
    { id: 'other', number: 1, unitId: 'u', conceptId: 'other' },
    { id: 'target', number: 2, unitId: 'u', conceptId: 'target' },
  ];
  const data = { questions, units: [{ id: 'u' }] };
  const progress = newProgress();
  assert.equal(nextLearn(data, progress).id, 'other');
  assert.equal(nextLearn(data, progress, { conceptId: 'target' }).id, 'target');
  // The just-answered card is served only when nothing else qualifies; a skipped card never is.
  assert.equal(nextLearn(data, progress, { conceptId: 'target', exclude: 'target', ahead: true }).id, 'target');
  assert.equal(nextLearn(data, progress, { conceptId: 'target', skip: ['target'], ahead: true }), null);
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

const cards = [
  { id: 'A1', number: 1, unitId: 'A', conceptId: 'Ax' },
  { id: 'A2', number: 2, unitId: 'A', conceptId: 'Ay' },
  { id: 'B1', number: 3, unitId: 'B', conceptId: 'Bx' },
  { id: 'B2', number: 4, unitId: 'B', conceptId: 'By' },
];
const sample = { units: [{ id: 'A' }, { id: 'B' }], questions: cards };
const now = 5 * DAY;

test('a requeue-gap card is served when it is the only card waiting', () => {
  const p = newProgress();
  recordAnswer(p, cards[0], false, 'mc', true, now);
  const onlyMissed = { units: [{ id: 'A' }], questions: [cards[0]] };
  assert.equal(nextLearn(onlyMissed, p, { now }).id, 'A1');
  assert.equal(nextLearn(onlyMissed, p, { now, ahead: true }).id, 'A1');
});

test('practice ahead and focus wait for the requeue gap while another card is ready', () => {
  const p = newProgress();
  recordAnswer(p, cards[0], false, 'mc', true, now);     // A1 missed: ready after 3 more answers
  recordAnswer(p, cards[2], true, 'mc', true, now);      // B1 learned
  saveCheckIn(p, 'A', ['Ax'], now + 1);                  // focus on A1's concept
  assert.equal(nextLearn(sample, p, { now: now + 2, ahead: true }).id, 'A2');
  assert.equal(nextLearn(sample, p, { now: now + 2, ahead: true, exclude: 'A2' }).id, 'B2');
});

test('Answer again replaces the attempt: streak, attempts and turn are not added twice', () => {
  const p = newProgress();
  const session = startLearnSession(10);
  recordAnswer(p, cards[0], true, 'fr', true, now);
  recordLearnSessionAnswer(session, 'A1', true);
  retractAnswer(p, cards[0]);
  retractLearnSessionAnswer(session, 'A1', true);
  assert.equal(p.records.A1, undefined);
  assert.equal(p.learned.A1, undefined);
  assert.equal(p.turn, 0);
  assert.equal(session.attempts, 0);
  assert.equal(session.correctIds.size, 0);
  recordAnswer(p, cards[0], true, 'fr', true, now);
  recordLearnSessionAnswer(session, 'A1', true);
  assert.equal(p.records.A1.streak, 1);
  assert.equal(p.records.A1.attempts, 1);
  assert.equal(p.turn, 1);
  assert.equal(session.attempts, 1);
  assert.equal(session.correctIds.size, 1);
});

// Seeded 30-day run over the whole bank. Each day the student answers up to `budget` cards,
// never the card just answered, and sometimes clicks "Answer again" before the committed answer.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function simulate({ seed = 1, days = 30, accuracy = 0.75, budget = 50, retryRate = 0.1 } = {}) {
  const rand = mulberry32(seed);
  const data = { questions: bank.questions, units: bank.units, chapters: bank.chapters, concepts: bank.concepts };
  const progress = newProgress();
  const firstPassDay = new Map();
  const committed = new Map();
  const newPerDay = [];
  let deadlocks = 0;
  let retries = 0;
  for (let day = 0; day < days; day++) {
    const at = day * DAY + 9 * 60 * 60 * 1000;
    let previous = null;
    let newCount = 0;
    for (let i = 0; i < budget; i++) {
      const q = nextLearn(data, progress, { now: at, exclude: previous });
      if (!q) {
        if (Object.entries(progress.records).some(([id, r]) => id !== previous && r.dueAt <= at)) deadlocks++;
        break;
      }
      const mode = rand() < 0.5 ? 'mc' : 'fr';
      const wasNew = !progress.learned[q.id];
      if (rand() < retryRate) {
        recordAnswer(progress, q, rand() < accuracy, mode, true, at);
        retractAnswer(progress, q);
        retries++;
      }
      recordAnswer(progress, q, rand() < accuracy, mode, true, at);
      committed.set(q.id, (committed.get(q.id) ?? 0) + 1);
      if (wasNew) {
        newCount++;
        if (!firstPassDay.has(q.id)) firstPassDay.set(q.id, day + 1);
      }
      previous = q.id;
    }
    newPerDay.push(newCount);
  }
  const attemptsMatch = [...committed].every(([id, n]) => progress.records[id].attempts === n);
  const turnMatches = progress.turn === [...committed.values()].reduce((sum, n) => sum + n, 0);
  return {
    learned: firstPassDay.size,
    lastFirstPassDay: Math.max(0, ...firstPassDay.values()),
    newPerDay, deadlocks, retries, attemptsMatch, turnMatches,
  };
}

test('seeded 30-day simulation first-passes all 363 questions at 75% accuracy with no stall or double count', () => {
  assert.equal(bank.questions.length, 363);
  for (const seed of [1, 2, 3]) {
    const r = simulate({ seed });
    assert.equal(r.learned, 363, `seed ${seed}: first pass count`);
    assert.ok(r.lastFirstPassDay <= 30, `seed ${seed}: last first pass on day ${r.lastFirstPassDay}`);
    assert.equal(r.deadlocks, 0, `seed ${seed}: deadlocks`);
    assert.ok(r.retries > 0, `seed ${seed}: Answer again was exercised`);
    assert.ok(r.attemptsMatch && r.turnMatches, `seed ${seed}: Answer again must not add attempts or turns`);
  }
});

test('a lone missed card is served again right after it was answered, not reported as nothing due', () => {
  const p = newProgress();
  recordAnswer(p, cards[0], false, 'mc', true, now);
  const onlyMissed = { units: [{ id: 'A' }], questions: [cards[0]] };
  assert.equal(nextLearn(onlyMissed, p, { now, exclude: 'A1' }).id, 'A1');
  const quiet = newProgress();
  recordAnswer(quiet, cards[0], true, 'fr', true, now);
  recordAnswer(quiet, cards[0], true, 'fr', true, now + 1);
  // Learned and not due: nothing to serve even though the card was the last one answered.
  assert.equal(nextLearn(onlyMissed, quiet, { now: now + 1, exclude: 'A1' }), null);
});

test('a concept run keeps a missed card in its pool until it is passed', () => {
  const concept = [
    { id: 'Q1', number: 1, unitId: 'U', chapterId: 'U', conceptId: 'c' },
    { id: 'Q2', number: 2, unitId: 'U', chapterId: 'U', conceptId: 'c' },
    { id: 'Q3', number: 3, unitId: 'U', chapterId: 'U', conceptId: 'c' },
  ];
  const data = { units: [{ id: 'U' }], chapters: [{ id: 'U' }], questions: concept };
  const p = newProgress();
  const passed = new Set();
  const answer = (id, correct) => {
    recordAnswer(p, concept.find(q => q.id === id), correct, 'mc', true, now);
    if (correct) passed.add(id); else passed.delete(id);
  };
  const next = exclude => nextLearn(data, p, { conceptId: 'c', exclude, skip: [...passed], ahead: true, now });
  answer('Q1', true);
  answer('Q2', true);
  let card = next(null);
  assert.equal(card.id, 'Q3');
  answer('Q3', false);
  card = next('Q3');
  assert.equal(card?.id, 'Q3', 'the missed card is not reported as No more cards');
  answer('Q3', true);
  assert.equal(next('Q3'), null, 'No more cards once every card has been passed');
});
