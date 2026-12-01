// Practice test (Knowt-style): pick chapters, a length and a format, answer every question
// without feedback, then get one score report by chapter and by concept.
import { gradeWritten } from './study.mjs';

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
  return picked.map((q, i) => ({ id: q.id, format: formatAt(i), answer: '', result: undefined }));
}

// true = correct, false = incorrect (blank answers count as incorrect),
// null = a written answer that needs the student to compare it with the model answer.
export function gradeItem(question, item) {
  if (!item.answer.trim()) return false;
  if (item.format === 'mc') return item.answer === question.multipleChoice.correctChoiceId;
  const grade = gradeWritten(question, item.answer);
  return grade === 'review' ? null : grade === 'correct';
}

// Only graded, non-blank answers change saved progress. A skipped question still counts as
// incorrect in the score, but it is not proof the student got it wrong, so it stays out of the bins.
export const countsTowardProgress = item => Boolean(item.answer.trim()) && typeof item.result === 'boolean';

export function testReport(data, items) {
  const byId = new Map(data.questions.map(q => [q.id, q]));
  const chapters = new Map();
  const concepts = new Map();
  const tally = (map, key, base, result) => {
    if (!map.has(key)) map.set(key, { ...base, correct: 0, total: 0, pending: 0 });
    const row = map.get(key);
    row.total += 1;
    row.correct += result === true;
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
  const rate = row => row.correct / row.total;
  return {
    total: items.length,
    correct,
    pending,
    percent: items.length ? Math.round(100 * correct / items.length) : 0,
    chapters: [...chapters.values()].sort((a, b) => a.number - b.number),
    // Weakest first: lowest share correct, then the concepts with the most questions missed.
    concepts: [...concepts.values()].sort((a, b) => rate(a) - rate(b)
      || (b.total - b.correct) - (a.total - a.correct) || a.id.localeCompare(b.id)),
  };
}
