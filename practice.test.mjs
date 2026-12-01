import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildTest, countsTowardProgress, gradeItem, testReport } from './practice.mjs';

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
  assert.equal(report.concepts.at(-1).id, 'IM02');
});
