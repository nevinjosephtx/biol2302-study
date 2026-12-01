import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { answeredCount, buildTest, countsTowardProgress, gradeItem, testHeadline, testReport, weakestConcepts } from './practice.mjs';

test('only graded, non-blank answers count toward saved progress', () => {
  assert.equal(countsTowardProgress({ answer: '', result: false }), false);
  assert.equal(countsTowardProgress({ answer: '  ', result: false }), false);
  assert.equal(countsTowardProgress({ answer: 'some text', result: null }), false);
  assert.equal(countsTowardProgress({ answer: 'b', result: false }), true);
  assert.equal(countsTowardProgress({ answer: 'some text', result: true }), true);
});

const bank = JSON.parse(gunzipSync(await readFile(new URL('./BIOL2302_Questions.json.gz', import.meta.url))).toString('utf8'));
const byId = new Map(bank.questions.map(q => [q.id, q]));

test('a practice test is reproducible, stays in the chosen chapters and has no repeats', () => {
  const options = { chapterIds: ['RS', 'DG'], count: 30, format: 'mixed', seed: 42 };
  const items = buildTest(bank, options);
  assert.deepEqual(items, buildTest(bank, options));
  assert.equal(items.length, 30);
  assert.equal(new Set(items.map(i => i.id)).size, 30);
  assert.ok(items.every(i => ['RS', 'DG'].includes(byId.get(i.id).chapterId)));
  assert.notDeepEqual(items.map(i => i.id), buildTest(bank, { ...options, seed: 43 }).map(i => i.id));
});

test('short tests cover distinct concepts before repeating one', () => {
  const items = buildTest(bank, { chapterIds: ['IM'], count: 20, seed: 7 });
  assert.equal(new Set(items.map(i => byId.get(i.id).conceptId)).size, 20);
});

test('format choice: mixed is about one third free response; fixed formats stay fixed', () => {
  const mixed = buildTest(bank, { count: 30, seed: 1 });
  assert.equal(mixed.filter(i => i.format === 'fr').length, 10);
  assert.ok(buildTest(bank, { count: 10, format: 'mc', seed: 1 }).every(i => i.format === 'mc'));
  assert.ok(buildTest(bank, { count: 10, format: 'fr', seed: 1 }).every(i => i.format === 'fr'));
});

test('asking for more questions than a chapter has returns the whole chapter once', () => {
  const total = bank.questions.filter(q => q.chapterId === 'UR').length;
  const items = buildTest(bank, { chapterIds: ['UR'], count: 500, seed: 3 });
  assert.equal(items.length, total);
  assert.equal(new Set(items.map(i => i.id)).size, total);
});

test('grading: MC by key, blank is wrong, exact written answers are auto-graded, paraphrases need review', () => {
  const q = bank.questions.find(x => x.id === 'IM01-Q1');
  const wrongChoice = q.multipleChoice.choices.find(c => c.id !== q.multipleChoice.correctChoiceId).id;
  assert.equal(gradeItem(q, { format: 'mc', answer: q.multipleChoice.correctChoiceId }), true);
  assert.equal(gradeItem(q, { format: 'mc', answer: wrongChoice }), false);
  assert.equal(gradeItem(q, { format: 'mc', answer: '' }), false);
  assert.equal(gradeItem(q, { format: 'fr', answer: '  ' }), false);
  assert.equal(gradeItem(q, { format: 'fr', answer: 'Mast cell' }), true);
  assert.equal(gradeItem(q, { format: 'fr', answer: 'a cell that sits in connective tissue' }), null);
});

test('the report scores by chapter and lists the weakest concepts first', () => {
  const ids = ['IM01-Q1', 'IM01-Q2', 'IM02-Q1', 'RS01-Q1'].filter(id => byId.has(id));
  assert.equal(ids.length, 4);
  const results = { 'IM01-Q1': false, 'IM01-Q2': false, 'IM02-Q1': true, 'RS01-Q1': null };
  const report = testReport(bank, ids.map(id => ({ id, format: 'mc', answer: 'A', result: results[id] })));
  assert.equal(report.total, 4);
  assert.equal(report.correct, 1);
  assert.equal(report.pending, 1);
  assert.equal(report.percent, 25);
  assert.deepEqual(report.chapters.map(c => [c.id, c.correct, c.total, c.pending]), [['IM', 1, 3, 0], ['RS', 0, 1, 1]]);
  assert.equal(report.concepts[0].id, 'IM01');
  // RS01 has only a pending answer, so it is not a miss: it sorts with the perfect concept, not ahead of it.
  assert.deepEqual(report.concepts.map(c => c.id), ['IM01', 'IM02', 'RS01']);
});

test('the headline says "x correct, y to mark" while written answers are pending and hides the percent', () => {
  const ids = ['IM01-Q1', 'IM01-Q2', 'IM02-Q1', 'RS01-Q1'];
  const items = (results) => ids.map((id, i) => ({ id, format: 'mc', answer: 'A', result: results[i] }));
  const pending = testReport(bank, items([true, false, null, null]));
  assert.equal(testHeadline(pending), '1 correct, 2 to mark');
  const finished = testReport(bank, items([true, false, true, false]));
  assert.equal(testHeadline(finished), '2 / 4 correct · 50%');
});

test('pending written answers are not counted as wrong in the weakest concepts', () => {
  // IM01: one wrong, one pending -> a real miss. IM02: one correct, one pending -> no miss at all.
  const items = [
    { id: 'IM01-Q1', format: 'mc', answer: 'A', result: false },
    { id: 'IM01-Q2', format: 'fr', answer: 'x', result: null },
    { id: 'IM02-Q1', format: 'mc', answer: 'A', result: true },
    { id: 'RS01-Q1', format: 'fr', answer: 'x', result: null },
  ];
  const report = testReport(bank, items);
  const im02 = report.concepts.find(c => c.id === 'IM02');
  assert.equal(im02.incorrect, 0);
  assert.deepEqual(weakestConcepts(report).map(c => c.id), ['IM01']);
  assert.equal(report.concepts.find(c => c.id === 'RS01').incorrect, 0);
});

test('a concept with a pending answer ranks by its graded answers only', () => {
  // IM01: one correct and one pending -> 1 of 1 graded, so it is not weaker than IM02 (1 of 2 graded).
  const im01 = bank.questions.filter(q => q.conceptId === 'IM01').slice(0, 2);
  const im02 = bank.questions.filter(q => q.conceptId === 'IM02').slice(0, 2);
  assert.equal(im01.length, 2);
  assert.equal(im02.length, 2);
  const items = [
    { id: im01[0].id, format: 'mc', answer: 'A', result: true },
    { id: im01[1].id, format: 'fr', answer: 'x', result: null },
    { id: im02[0].id, format: 'mc', answer: 'A', result: false },
    { id: im02[1].id, format: 'mc', answer: 'A', result: true },
  ];
  const report = testReport(bank, items);
  assert.deepEqual(report.concepts.map(c => c.id), ['IM02', 'IM01']);
  assert.deepEqual(weakestConcepts(report).map(c => c.id), ['IM02']);
});

test('answeredCount counts typed answers and ignores blank ones', () => {
  assert.equal(answeredCount([{ answer: '' }, { answer: '   ' }, { answer: 'b' }, { answer: 'Mast cell' }]), 2);
  assert.equal(answeredCount([]), 0);
});

const fixedModes = (ids, answerModes) => ({ questions: ids.map(id => ({
  id, conceptId: 'C-' + id, chapterId: 'X', answerModes,
  multipleChoice: { prompt: 'p', choices: [], correctChoiceId: 'a', correctText: 't' },
})) });

test('buildTest never gives free response to a question whose answerModes lacks fr', () => {
  const data = fixedModes(['M1', 'M2', 'M3', 'M4', 'M5', 'M6'], ['mc']);
  for (const seed of [1, 2, 3]) {
    const fr = buildTest(data, { count: 6, format: 'fr', seed });
    assert.ok(fr.every(item => item.format === 'mc'));
    const mixed = buildTest(data, { count: 6, format: 'mixed', seed });
    assert.ok(mixed.every(item => item.format === 'mc'));
  }
  const both = fixedModes(['F1', 'F2', 'F3'], ['mc', 'fr']);
  assert.equal(buildTest(both, { count: 3, format: 'mixed', seed: 1 })
    .filter(item => item.format === 'fr').length, 1);
});

test('grading match items: blank and partial picks are wrong; every row must be correct', () => {
  const question = {
    id: 'MT', kind: 'match', conceptId: 'C', chapterId: 'X',
    multipleChoice: { prompt: 'Match', choices: [], correctChoiceId: null, correctText: 'A-one; B-two' },
    matching: {
      instruction: 'Match',
      rows: [
        { id: 'r1', label: 'A', correctOptionId: 'o1', correctText: 'one' },
        { id: 'r2', label: 'B', correctOptionId: 'o2', correctText: 'two' },
      ],
      options: [{ id: 'o1', text: 'one' }, { id: 'o2', text: 'two' }],
    },
  };
  assert.equal(gradeItem(question, { format: 'mc', answer: {} }), false);
  assert.equal(gradeItem(question, { format: 'mc', answer: { r1: 'o1' } }), false);
  assert.equal(gradeItem(question, { format: 'mc', answer: { r1: 'o1', r2: 'o1' } }), false);
  assert.equal(gradeItem(question, { format: 'mc', answer: { r1: 'o1', r2: 'o2' } }), true);
  assert.equal(gradeItem(question, { format: 'mc', answer: '' }), false);
  assert.equal(gradeItem(bank.questions.find(q => q.id === 'IM01-Q1'), { format: 'mc', answer: {} }), false);
});

test('matching picks count as answered only after at least one row has a selection', () => {
  assert.equal(answeredCount([{ answer: {} }, { answer: { r1: '' } }]), 0);
  assert.equal(answeredCount([{ answer: { r1: 'o1' } }, { answer: { r1: '', r2: 'o2' } }]), 2);
  assert.equal(countsTowardProgress({ answer: {}, result: true }), false);
  assert.equal(countsTowardProgress({ answer: { r1: '' }, result: false }), false);
  assert.equal(countsTowardProgress({ answer: { r1: 'o1' }, result: false }), true);
  assert.equal(countsTowardProgress({ answer: { r1: 'o1' }, result: null }), false);
});
