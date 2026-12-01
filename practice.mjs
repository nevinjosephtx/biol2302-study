// Practice test (Knowt-style): pick chapters, a length and a format, answer every question
// without feedback, then get one score report by chapter and by concept.
import { gradeWritten } from './study.mjs?v=decks-1';
import { formatFor, matchResult } from './decks.mjs?v=decks-1';

export const TEST_SIZES = [10, 20, 30, 50];

// Small seeded generator so a test can be rebuilt exactly in tests.
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Questions are dealt one concept at a time (round robin) so a short test covers as many
// concepts as possible instead of repeating one concept's three questions.
export function buildTest(data, { chapterIds = [], count = 20, format = 'mixed', seed = Date.now() } = {}) {
  const random = seededRandom(seed);
  const chosen = new Set(chapterIds);
  const pool = shuffle(data.questions.filter(q => !chosen.size || chosen.has(q.chapterId)), random);
  const byConcept = new Map();
  for (const q of pool) {
    if (!byConcept.has(q.conceptId)) byConcept.set(q.conceptId, []);
    byConcept.get(q.conceptId).push(q);
  }
  const groups = [...byConcept.values()];
  const picked = [];
  while (picked.length < count && groups.some(g => g.length)) {
    for (const group of groups) {
      if (group.length && picked.length < count) picked.push(group.shift());
    }
  }
  // Mixed tests: every third question is free response.
  const formatAt = i => {
    if (format !== 'mixed') return format;
    return i % 3 === 2 ? 'fr' : 'mc';
  };
  // A question that does not allow free response is never given 'fr' (see decks.mjs answerModes).
  return picked.map((q, i) => ({ id: q.id, format: formatFor(q, formatAt(i)), answer: '', result: undefined }));
}

// A string answer (mc choice id or written text) or a match picks object ({rowId: optionId}).
const hasAnswer = answer => {
  if (typeof answer === 'string') return Boolean(answer.trim());
  return Boolean(answer) && typeof answer === 'object' && Object.values(answer).some(Boolean);
};

// true = correct, false = incorrect (blank answers count as incorrect),
// null = a written answer that needs the student to compare it with the model answer.
export function gradeItem(question, item) {
  if (question.kind === 'match') {
    return hasAnswer(item.answer) ? matchResult(question, item.answer).correct : false;
  }
  if (!hasAnswer(item.answer)) return false;
  if (typeof item.answer !== 'string') return false;
  if (item.format === 'mc') return item.answer === question.multipleChoice.correctChoiceId;
  const grade = gradeWritten(question, item.answer);
  return grade === 'review' ? null : grade === 'correct';
}

// Only graded, non-blank answers change saved progress. A skipped question still counts as
// incorrect in the score, but it is not proof the student got it wrong, so it stays out of the bins.
export const countsTowardProgress = item => hasAnswer(item.answer) && typeof item.result === 'boolean';

// Number of answers that were typed as free response and still need the student to mark them.
export function answeredCount(items) {
  return items.filter(item => hasAnswer(item.answer)).length;
}

// Headline for the results page. While written answers are pending, the score is not final.
export function testHeadline(report) {
  return report.pending
    ? `${report.correct} correct, ${report.pending} to mark`
    : `${report.correct} / ${report.total} correct · ${report.percent}%`;
}

// Concepts with at least one wrong or skipped answer, weakest first. Pending answers are not wrong.
export function weakestConcepts(report, limit = 8) {
  return report.concepts.filter(c => c.incorrect > 0).slice(0, limit);
}

export function testReport(data, items) {
  const byId = new Map(data.questions.map(q => [q.id, q]));
  const chapters = new Map();
  const concepts = new Map();
  const tally = (map, key, base, result) => {
    if (!map.has(key)) map.set(key, { ...base, correct: 0, incorrect: 0, total: 0, pending: 0 });
    const row = map.get(key);
    row.total += 1;
    row.correct += result === true;
    row.incorrect += result === false;
    row.pending += result === null;
  };
  let correct = 0, pending = 0;
  for (const item of items) {
    const q = byId.get(item.id);
    correct += item.result === true;
    pending += item.result === null;
    const chapter = data.chapters.find(c => c.id === q.chapterId);
    tally(chapters, q.chapterId, { id: q.chapterId, number: chapter?.number, name: chapter?.name }, item.result);
    const concept = data.concepts.find(c => c.id === q.conceptId);
    tally(concepts, q.conceptId, { id: q.conceptId, title: concept?.title ?? q.title, chapterId: q.chapterId }, item.result);
  }
  // A pending written answer does not lower a concept's rate until it has been marked.
  const rate = row => (row.total - row.pending ? row.correct / (row.total - row.pending) : 1);
  return {
    total: items.length,
    correct,
    pending,
    percent: items.length ? Math.round(100 * correct / items.length) : 0,
    chapters: [...chapters.values()].sort((a, b) => a.number - b.number),
    // Weakest first: lowest share correct, then the concepts with the most wrong or skipped answers.
    concepts: [...concepts.values()].sort((a, b) => rate(a) - rate(b)
      || a.pending - b.pending
      || b.incorrect - a.incorrect || a.id.localeCompare(b.id)),
  };
}
