// Content QA for the question bank: answer keys, grading, slide refs, figures and videos.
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

test('verified videos have a YouTube id, a whole-second start and a matching URL', () => {
  const videos = questions.filter(q => q.video);
  assert.equal(videos.length, bank.qa.verifiedVideoCount);
  for (const { id, video, videoStatus } of questions) {
    assert.equal(videoStatus === 'verified', Boolean(video), id);
    if (!video) continue;
    assert.match(video.id, /^[\w-]{11}$/, id);
    assert.ok(Number.isInteger(video.startSeconds) && video.startSeconds >= 0, `${id} start`);
    assert.ok(video.url.includes(video.id), `${id} url`);
    assert.equal(new URL(video.url).searchParams.get('t'), video.startSeconds + 's', `${id} url must carry its timestamp`);
  }
});

test('every question links an English video at a timestamp (owner rule)', () => {
  const without = questions.filter(q => !q.video).map(q => q.id);
  assert.deepEqual(without, [], 'questions without a timestamped video');
});
