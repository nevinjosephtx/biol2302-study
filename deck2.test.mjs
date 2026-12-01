// Content QA for the test-style deck (AP2_Concept_Deck.json.gz): schema, answer keys, slide refs, figures, titles.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';

const deck = JSON.parse(gunzipSync(await readFile(new URL('./AP2_Concept_Deck.json.gz', import.meta.url))).toString('utf8'));
const questions = deck.questions;
const units = new Set(deck.units.map(unit => unit.id));
const chapters = new Map(deck.chapters.map(chapter => [chapter.id, chapter]));
const concepts = new Set(deck.concepts.map(concept => concept.id));
const assets = deck.assets ?? {};
const assetIds = new Set(Object.keys(assets));
const MAX_SHOWN = 5;
const PROMPT_FIGURE_RE = /\b(this|the) (figure|image|diagram|graph)\b|\bshown (in|here|above|below)\b/i;

// Fail with the count of offending questions and the first few ids.
function assertNoOffenders(offenders, what) {
  const shown = offenders.slice(0, MAX_SHOWN).join(', ');
  assert.equal(offenders.length, 0, `${what}: ${offenders.length} question(s); first: ${shown}`);
}

// Collect ids of questions for which check(q) returns a problem string.
function offendersOf(check) {
  const found = [];
  for (const q of questions) {
    const problem = check(q);
    if (problem) found.push(`${q.id} (${problem})`);
  }
  return found;
}

test('schema: schemaVersion 1, non-empty questions, unique question ids', () => {
  assert.equal(deck.schemaVersion, 1);
  assert.ok(Array.isArray(questions) && questions.length > 0, 'questions is empty');
  const ids = questions.map(q => q.id);
  const duplicates = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
  assert.equal(duplicates.length, 0, `duplicate question ids: ${duplicates.slice(0, MAX_SHOWN).join(', ')}`);
});

test('every question unitId, chapterId and conceptId exists in units, chapters and concepts', () => {
  assertNoOffenders(
    offendersOf(q => {
      if (!units.has(q.unitId)) return `unitId ${q.unitId}`;
      if (!chapters.has(q.chapterId)) return `chapterId ${q.chapterId}`;
      if (!concepts.has(q.conceptId)) return `conceptId ${q.conceptId}`;
      return null;
    }),
    'unknown unit/chapter/concept reference',
  );
});

test('slides: deck is a chapter id and pages is exactly one integer within that chapter slideCount', () => {
  assertNoOffenders(
    offendersOf(q => {
      const chapter = chapters.get(q.slides?.deck);
      if (!chapter) return `slides.deck ${q.slides?.deck} is not a chapter id`;
      if (!Array.isArray(q.slides.pages) || q.slides.pages.length !== 1) return `pages length ${q.slides.pages?.length}`;
      const page = q.slides.pages[0];
      if (!Number.isInteger(page) || page < 1 || page > chapter.slideCount) return `page ${page} outside 1..${chapter.slideCount}`;
      return null;
    }),
    'slide refs out of range',
  );
});

test('mc (or kind absent): 4 distinct choices, correct id is one of them, correctText matches it, fr needs acceptedAnswers', () => {
  const mcQuestions = questions.filter(q => (q.kind ?? 'mc') === 'mc');
  assertNoOffenders(
    mcQuestions.flatMap(q => {
      const problems = [];
      const mc = q.multipleChoice ?? {};
      const choices = mc.choices ?? [];
      if (choices.length !== 4) problems.push(`${choices.length} choices`);
      if (new Set(choices.map(c => c.text?.trim().toLowerCase())).size !== choices.length) problems.push('duplicate choice texts');
      const correct = choices.find(c => c.id === mc.correctChoiceId);
      if (!correct) problems.push(`correctChoiceId ${mc.correctChoiceId} not in choices`);
      else if (correct.text !== mc.correctText) problems.push('correctText differs from correct choice');
      if (Array.isArray(q.answerModes) && q.answerModes.includes('fr')) {
        if (!(q.freeResponse?.acceptedAnswers?.length > 0)) problems.push('fr mode without acceptedAnswers');
      }
      return problems.length ? [`${q.id} (${problems.join('; ')})`] : [];
    }),
    'mc answer-key problems',
  );
});

test('tf: exactly two choices True and False, answerModes is ["mc"]', () => {
  const tfQuestions = questions.filter(q => q.kind === 'tf');
  assert.ok(tfQuestions.length > 0, 'no tf questions found');
  assertNoOffenders(
    tfQuestions.flatMap(q => {
      const choices = q.multipleChoice?.choices ?? [];
      const texts = choices.map(c => c.text?.trim().toLowerCase()).sort().join(',');
      const problems = [];
      if (choices.length !== 2 || texts !== 'false,true') problems.push(`choices ${JSON.stringify(texts)}`);
      if (JSON.stringify(q.answerModes) !== JSON.stringify(['mc'])) problems.push(`answerModes ${JSON.stringify(q.answerModes)}`);
      return problems.length ? [`${q.id} (${problems.join('; ')})`] : [];
    }),
    'tf problems',
  );
});

test('match: 2-8 rows, each correctOptionId exists in options, option ids unique, answerModes ["mc"]', () => {
  const matchQuestions = questions.filter(q => q.kind === 'match');
  assert.ok(matchQuestions.length > 0, 'no match questions found');
  assertNoOffenders(
    matchQuestions.flatMap(q => {
      const problems = [];
      const rows = q.matching?.rows ?? [];
      const options = q.matching?.options ?? [];
      const optionIds = options.map(o => o.id);
      if (rows.length < 2 || rows.length > 8) problems.push(`${rows.length} rows`);
      if (new Set(optionIds).size !== optionIds.length) problems.push('duplicate option ids');
      for (const row of rows) {
        if (!optionIds.includes(row.correctOptionId)) problems.push(`row ${row.id} correctOptionId ${row.correctOptionId} missing`);
      }
      if (JSON.stringify(q.answerModes) !== JSON.stringify(['mc'])) problems.push(`answerModes ${JSON.stringify(q.answerModes)}`);
      return problems.length ? [`${q.id} (${problems.join('; ')})`] : [];
    }),
    'match problems',
  );
});

test('images: assetId is null or in assets, redactedAssetId in assets, required only with assetId', () => {
  assertNoOffenders(
    offendersOf(q => {
      const image = q.image ?? {};
      if (image.assetId != null && !assetIds.has(image.assetId)) return `assetId ${image.assetId} missing`;
      if (image.redactedAssetId != null && !assetIds.has(image.redactedAssetId)) return `redactedAssetId ${image.redactedAssetId} missing`;
      if (image.required && image.assetId == null) return 'image.required without assetId';
      return null;
    }),
    'image asset problems',
  );
});

test('titles are at most 28 characters', () => {
  assertNoOffenders(
    offendersOf(q => (typeof q.title === 'string' && q.title.length <= 28 ? null : `title length ${q.title?.length}: ${q.title}`)),
    'titles too long',
  );
});

test('prompts do not refer to a figure when the question has no image', () => {
  assertNoOffenders(
    offendersOf(q => {
      if (q.image?.assetId != null) return null;
      const prompt = q.multipleChoice?.prompt ?? '';
      return PROMPT_FIGURE_RE.test(prompt) ? `prompt "${prompt.slice(0, 60)}"` : null;
    }),
    'prompts referring to a missing figure',
  );
});

test('qa.problems is an empty array (may fail until the data is final)', () => {
  const problems = deck.qa?.problems ?? [];
  assert.ok(Array.isArray(problems), 'qa.problems is not an array');
  assert.equal(problems.length, 0, `qa.problems is not empty (${problems.length} entries); first: ${problems.slice(0, MAX_SHOWN).join(' | ')}`);
});

test('reviewed duplicates are removed without dropping concept-coverage questions', async () => {
  const mapping = JSON.parse(await readFile(new URL('./tools/deck2/duplicate-questions.json', import.meta.url), 'utf8'));
  const ids = new Set(questions.map(q => q.id));
  for (const [removed, retained] of Object.entries(mapping)) {
    assert.ok(!ids.has(removed), `${removed} is still in the deck`);
    assert.ok(ids.has(retained), `${retained} is missing from the deck`);
  }
  assert.equal(deck.qa.duplicatesRemoved, Object.keys(mapping).length);
  assert.equal(questions.filter(q => q.origin === 'concept-coverage').length, 532);
  assert.deepEqual(deck.qa.conceptsMissing, []);
});
