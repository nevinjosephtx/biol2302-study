// Content QA for the question bank: answer keys, grading, slide refs and figures.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { gradeWritten } from './study.mjs';

const bank = JSON.parse(gunzipSync(await readFile(new URL('./BIOL2302_Questions.json.gz', import.meta.url))).toString('utf8'));
const questions = bank.questions;
const chapters = new Map(bank.chapters.map(chapter => [chapter.id, chapter]));

test('every question has a unique id and links to a real concept, unit and chapter', () => {
  const concepts = new Set(bank.concepts.map(concept => concept.id));
  const units = new Set(bank.units.map(unit => unit.id));
  assert.equal(new Set(questions.map(q => q.id)).size, questions.length);
  assert.equal(bank.qa.questionCount, questions.length);
  for (const q of questions) {
    assert.ok(concepts.has(q.conceptId), `${q.id} concept ${q.conceptId}`);
    assert.ok(units.has(q.unitId), `${q.id} unit ${q.unitId}`);
    assert.ok(chapters.has(q.chapterId), `${q.id} chapter ${q.chapterId}`);
  }
});

test('multiple choice has four distinct choices and a consistent answer key', () => {
  for (const { id, multipleChoice: mc } of questions) {
    assert.equal(mc.choices.length, 4, id);
    assert.equal(new Set(mc.choices.map(choice => choice.id)).size, 4, `${id} choice ids`);
    assert.equal(new Set(mc.choices.map(choice => choice.text.trim().toLowerCase())).size, 4, `${id} choice texts`);
    const correct = mc.choices.find(choice => choice.id === mc.correctChoiceId);
    assert.equal(correct?.text, mc.correctText, `${id} correctText`);
  }
});

test('free-response keys grade as correct and no wrong choice grades as correct', () => {
  for (const q of questions) {
    const { modelAnswer, acceptedAnswers } = q.freeResponse;
    assert.ok(acceptedAnswers.length > 0, `${q.id} accepted answers`);
    for (const answer of [modelAnswer, ...acceptedAnswers]) assert.equal(gradeWritten(q, answer), 'correct', `${q.id}: ${answer}`);
    for (const choice of q.multipleChoice.choices) {
      if (choice.id !== q.multipleChoice.correctChoiceId) assert.notEqual(gradeWritten(q, choice.text), 'correct', `${q.id}: ${choice.text}`);
    }
  }
});

test('slide refs point at existing slides in the question chapter deck', () => {
  for (const { id, chapterId, slides } of questions) {
    assert.equal(slides.deck, chapterId, id);
    for (const page of slides.pages) {
      assert.ok(page >= 1 && page <= chapters.get(chapterId).slideCount, `${id} page ${page}`);
      assert.ok(existsSync(new URL(`./slides/${slides.deck}/${String(page).padStart(3, '0')}.webp`, import.meta.url)), `${id} slide ${page}`);
    }
  }
});

test('figures and their redacted versions exist in the bank assets', () => {
  for (const { id, image } of questions) {
    for (const key of ['assetId', 'redactedAssetId']) {
      if (image?.[key]) assert.ok(bank.assets[image[key]]?.data, `${id} ${key} ${image[key]}`);
    }
  }
});

test('the figure slide named in each asset id is listed in the question slide refs', () => {
  for (const { id, image, slides } of questions) {
    const match = image?.assetId?.match(/^([A-Za-z]+)_s(\d+)_/);
    if (!match || match[1] !== slides.deck) continue;
    assert.ok(slides.pages.includes(Number(match[2])), `${id} figure slide ${match[2]} missing from ${slides.pages}`);
  }
});

test('the bank has no non-breaking spaces and no placeholder text shown to students', async () => {
  const raw = gunzipSync(await readFile(new URL('./BIOL2302_Questions.json.gz', import.meta.url))).toString('utf8');
  assert.ok(!raw.includes(' '), 'U+00A0 found');
  for (const placeholder of ['Optional — appears in deck figures only.', 'No lecture figure for this topic.']) {
    assert.ok(!raw.includes(placeholder), placeholder);
  }
});

test('IM43-Q1 points at the negative selection slide, not positive selection', () => {
  const q = questions.find(item => item.id === 'IM43-Q1');
  assert.deepEqual(q.slides.pages, [85]);
  assert.equal(q.image.caption, 'Lecture slide 85 · Thymic positive and negative selection');
  assert.equal(q.source.locator, 'Slide 85');
});

test('UR08-Q2 key is Collecting tubule everywhere and RS10-Q2 has no typo choice', () => {
  const ur = questions.find(item => item.id === 'UR08-Q2');
  assert.equal(ur.multipleChoice.correctText, 'Collecting tubule');
  assert.equal(ur.freeResponse.modelAnswer, 'Collecting tubule');
  assert.ok(ur.freeResponse.acceptedAnswers.includes('Collecting tubule'));
  assert.ok(!JSON.stringify(ur).includes('Connecting tubule'));
  const rs = questions.find(item => item.id === 'RS10-Q2');
  assert.ok(!JSON.stringify(rs).includes('Less air force'));
  assert.ok(rs.multipleChoice.choices.some(choice => choice.text === 'Less force of air'));
});

test('UR13-Q3 key no longer uses the absolute "less reabsorption" wording', () => {
  const q = questions.find(item => item.id === 'UR13-Q3');
  assert.ok(!JSON.stringify(q.multipleChoice).includes('less reabsorption'));
  assert.equal(q.multipleChoice.correctText, 'More substances in urine and a smaller fraction of filtrate reabsorbed');
  assert.equal(q.freeResponse.modelAnswer, q.multipleChoice.correctText);
});
