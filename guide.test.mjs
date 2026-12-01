import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { chapterGuide, conceptStatus, pairChapter, practiceQuestionId } from './guide.mjs';
import { newProgress, recordAnswer, toggleStar } from './study.mjs';

const q = (id, conceptId, chapterId, page, extra = {}) => ({
  id, number: Number(id.slice(1)), conceptId, chapterId, unitId: chapterId, title: id, concept: '', explanation: '',
  slides: { deck: chapterId, pages: [page] }, ...extra,
});

const data = {
  chapters: [{ id: 'A' }, { id: 'B' }],
  concepts: [
    { id: 'A01', title: 'Late concept', priority: 'HIGH', summary: 'late' },
    { id: 'A02', title: 'Early concept', priority: 'LOW', summary: 'early' },
    { id: 'B01', title: 'Other chapter', priority: 'HIGH', summary: 'b' },
  ],
  questions: [
    q('q1', 'A01', 'A', 9), q('q2', 'A01', 'A', 12),
    q('q3', 'A02', 'A', 2, { explanation: 'chief cells and parietal cells' }),
    q('q4', 'B01', 'B', 1, { explanation: 'histamine' }),
  ],
  references: {
    numbers: [['Rate', '5 L/min', 'A02 slide 2'], ['Other', '1', 'B01']],
    confusablePairs: [['Chief vs parietal cells', 'pepsinogen vs HCl'], ['Histamine vs heparin', 'x']],
  },
};

test('concept status: new, learning, weak from a miss or a star', () => {
  const progress = newProgress();
  const qs = [data.questions[0], data.questions[1]];
  assert.equal(conceptStatus(progress, qs).status, 'new');
  recordAnswer(progress, qs[0], true, 'mc', false, 0);
  assert.equal(conceptStatus(progress, qs).status, 'learning');
  toggleStar(progress, qs[1].id);
  assert.equal(conceptStatus(progress, qs).status, 'weak');
  toggleStar(progress, qs[1].id);
  recordAnswer(progress, qs[1], false, 'mc', false, 0);
  const status = conceptStatus(progress, qs);
  assert.equal(status.status, 'weak');
  assert.ok(status.weakness > 0);
});

test('chapter guide orders concepts by lecture slide and reports weak spots', () => {
  const progress = newProgress();
  recordAnswer(progress, data.questions[0], false, 'mc', false, 0);
  const guide = chapterGuide(data, progress, 'A');
  assert.deepEqual(guide.concepts.map(c => c.id), ['A02', 'A01']);
  assert.deepEqual(guide.concepts[1].pages, [9, 12]);
  assert.deepEqual(guide.weakSpots.map(c => c.id), ['A01']);
  assert.deepEqual(guide.explainBack.map(c => c.id), ['A01']);
  assert.deepEqual(guide.counts, { weak: 1, learning: 0, mastered: 0, new: 1 });
  assert.deepEqual(guide.keyNumbers, [{ label: 'Rate', value: '5 L/min', conceptId: 'A02' }]);
  assert.deepEqual(guide.confusablePairs.map(p => p.pair), ['Chief vs parietal cells']);
});

test('confusable pairs go to the chapter that mentions their terms', () => {
  assert.equal(pairChapter(data, ['Histamine vs heparin']), 'B');
  assert.equal(pairChapter(data, ['Unrelated vs nothing']), null);
});

test('guide builds for every chapter of the real bank and never changes progress', () => {
  const bank = JSON.parse(gunzipSync(readFileSync(new URL('./BIOL2302_Questions.json.gz', import.meta.url))));
  const progress = newProgress();
  const before = JSON.stringify(progress);
  let concepts = 0;
  for (const chapter of bank.chapters) {
    const guide = chapterGuide(bank, progress, chapter.id);
    assert.ok(guide.concepts.length > 0, chapter.id);
    assert.ok(guide.concepts.every(c => c.status === 'new' && c.title && c.pages.length));
    concepts += guide.concepts.length;
  }
  assert.equal(concepts, new Set(bank.questions.map(x => x.conceptId)).size);
  assert.equal(JSON.stringify(progress), before);
});

test('practice picks the question wrong last time, then the most missed, then bank order', () => {
  const progress = newProgress();
  const concept = { questionIds: ['x1', 'x2', 'x3'] };
  assert.equal(practiceQuestionId(progress, concept), 'x1');
  progress.records.x2 = { status: 'correct', misses: 4 };
  assert.equal(practiceQuestionId(progress, concept), 'x2');
  progress.records.x3 = { status: 'incorrect', misses: 1 };
  assert.equal(practiceQuestionId(progress, concept), 'x3');
  assert.deepEqual(concept.questionIds, ['x1', 'x2', 'x3']);
});
