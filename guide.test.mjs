import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import {
  bankSourceOrder, chapterGuide, conceptStatus, displayText, figureAssetId, noMatchNote, pairChapter, parseBankBytes,
  plural, practiceQuestionId, questionMatchesSearch, weakDetail,
} from './guide.mjs';
import { newProgress, recordAnswer, toggleStar } from './study.mjs';

const q = (id, conceptId, chapterId, page, extra = {}) => ({
  id, number: Number(id.slice(1)), conceptId, chapterId, unitId: chapterId, title: id, concept: '', explanation: '',
  slides: { deck: chapterId, pages: [page] }, ...extra,
});

const bankBytes = readFileSync(new URL('./BIOL2302_Questions.json.gz', import.meta.url));
const bank = JSON.parse(gunzipSync(bankBytes));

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


test('local hosts try questions.json first; other hosts (GitHub Pages) try the .gz first', () => {
  assert.deepEqual(bankSourceOrder('localhost'), ['questions.json', 'BIOL2302_Questions.json.gz']);
  assert.deepEqual(bankSourceOrder('127.0.0.1'), ['questions.json', 'BIOL2302_Questions.json.gz']);
  assert.deepEqual(bankSourceOrder('nevinjosephtx.github.io'), ['BIOL2302_Questions.json.gz', 'questions.json']);
});

test('bank bytes parse from gzip and from plain JSON', async () => {
  const fromGzip = await parseBankBytes(new Uint8Array(bankBytes));
  assert.equal(fromGzip.questions.length, bank.questions.length);
  const plain = new TextEncoder().encode(JSON.stringify({ schemaVersion: 1, questions: [1] }));
  assert.deepEqual(await parseBankBytes(plain), { schemaVersion: 1, questions: [1] });
  const small = await parseBankBytes(new Uint8Array(gzipSync('{"ok":true}')));
  assert.deepEqual(small, { ok: true });
});

test('placeholder captions and locators never reach the student', () => {
  assert.equal(displayText('Optional — appears in deck figures only.'), '');
  assert.equal(displayText('No lecture figure for this topic.'), '');
  assert.equal(displayText('  Lecture slide 9 · Table · source PDF p. 5 '), 'Lecture slide 9 · Table · source PDF p. 5');
  assert.equal(displayText(undefined), '');
  // Every placeholder caption in the real bank is filtered; no real caption is.
  for (const q of bank.questions) {
    const caption = q.image?.caption ?? '';
    if (/appears in deck figures only|No lecture figure/i.test(caption)) assert.equal(displayText(caption), '', q.id);
    else if (caption) assert.equal(displayText(caption), caption.trim(), q.id);
  }
});

test('study guide weak-spot wording reads plainly and handles plurals', () => {
  assert.equal(weakDetail({ incorrect: 1, misses: 1, starred: 0 }), '1 question missed last time · 1 earlier miss');
  assert.equal(weakDetail({ incorrect: 2, misses: 3, starred: 1 }), '2 questions missed last time · 3 earlier misses · 1 starred');
  assert.equal(weakDetail({ incorrect: 0, misses: 0, starred: 2 }), '2 starred');
  assert.equal(plural(1, 'miss', 'misses'), '1 miss');
  assert.equal(plural(0, 'question'), '0 questions');
});

test('search matches ID, title and prompts, case-insensitively', () => {
  const q = { id: 'IM43-Q1', title: 'Ig classes', multipleChoice: { prompt: 'Which antibody crosses the placenta?' }, freeResponse: { prompt: 'Explain IgG.' } };
  assert.equal(questionMatchesSearch(q, ''), true);
  assert.equal(questionMatchesSearch(q, ' im43 '), true);
  assert.equal(questionMatchesSearch(q, 'PLACENTA'), true);
  assert.equal(questionMatchesSearch(q, 'lysozyme'), false);
});

test('no-match note says where the matches are', () => {
  assert.equal(noMatchNote(0), 'No matches');
  assert.equal(noMatchNote(1), 'No matches in this bin · 1 in another bin');
  assert.equal(noMatchNote(4), 'No matches in this bin · 4 in other bins');
});

test('the figure is the blurred copy before answering and the original after, for every question', () => {
  let checked = 0;
  for (const q of bank.questions) {
    if (!q.image?.assetId) continue;
    checked += 1;
    const before = figureAssetId(q.image, bank.assets, false);
    const after = figureAssetId(q.image, bank.assets, true);
    assert.equal(after, q.image.assetId, q.id);
    assert.ok(bank.assets[after], q.id);
    assert.ok(bank.assets[before], q.id);
    if (q.image.redactedAssetId) assert.equal(before, q.image.redactedAssetId, q.id);
    else assert.equal(before, q.image.assetId, q.id);
  }
  assert.ok(checked > 300);
});
