// Chapter study guide (NotebookLM-style): pure functions that turn the question bank and the
// student's saved progress into a per-chapter guide. Read-only: nothing here changes progress.

import { chapterStats, isStarred, missesOf } from './study.mjs?v=decks-1';

export const STATUS_LABELS = { weak:'Needs work', learning:'Learning', mastered:'Mastered', new:'Not started' };
const WEAK_SPOT_LIMIT = 5;

const chapterIdOf = q => q.chapterId ?? q.unitId;
const conceptIdOf = tag => tag.match(/^[A-Z]+\d+/)?.[0] ?? '';

// How the student is doing on one concept, from the records of its questions.
export function conceptStatus(progress, questions) {
  let answered = 0, incorrect = 0, mastered = 0, misses = 0, starred = 0;
  for (const q of questions) {
    const r = progress.records[q.id];
    starred += isStarred(progress, q.id);
    if (!r) continue;
    answered += 1;
    incorrect += r.status === 'incorrect';
    mastered += Boolean(r.mastered);
    misses += r.misses ?? 0;
  }
  let status;
  if (incorrect || starred) status = 'weak';
  else if (!answered) status = 'new';
  else if (mastered === questions.length) status = 'mastered';
  else status = 'learning';
  // Latest answers that are wrong count most, then stars, then every past miss.
  const weakness = 3 * incorrect + 2 * starred + misses;
  return { status, answered, incorrect, mastered, misses, starred, weakness, total: questions.length };
}

// Words that identify a confusable pair, e.g. "Chief vs parietal cells" → ["chief", "parietal"].
function pairTerms(pair) {
  return pair[0].toLowerCase().split(/\s+vs\.?\s+/)
    .map(side => side.replace(/[^a-z0-9 -]/g, ' ').split(/\s+/).filter(w => w.length > 2)[0])
    .filter(Boolean);
}

// The bank lists confusable pairs without a chapter, so each pair goes to the chapter whose
// concept text mentions its terms most often (ties go to the earlier chapter).
export function pairChapter(data, pair) {
  const terms = pairTerms(pair);
  let best = null, bestScore = 0;
  for (const c of data.chapters) {
    const text = data.questions.filter(q => chapterIdOf(q) === c.id)
      .map(q => `${q.title} ${q.concept} ${q.explanation}`).join(' ').toLowerCase();
    const score = terms.reduce((n, term) => n + text.split(term).length - 1, 0);
    if (score > bestScore) { best = c.id; bestScore = score; }
  }
  return best;
}

// The concept's question that most needs practice: wrong last time first, then most missed,
// then the order the questions appear in the bank.
export function practiceQuestionId(progress, concept) {
  const wrongFirst = id => progress.records[id]?.status === 'incorrect' ? 0 : 1;
  return [...concept.questionIds]
    .sort((a, b) => wrongFirst(a) - wrongFirst(b) || missesOf(progress, b) - missesOf(progress, a))[0];
}

// Everything the guide page shows for one chapter.
export function chapterGuide(data, progress, chapterId) {
  const questions = data.questions.filter(q => chapterIdOf(q) === chapterId);
  const byConcept = new Map();
  for (const q of questions) {
    if (!byConcept.has(q.conceptId)) byConcept.set(q.conceptId, []);
    byConcept.get(q.conceptId).push(q);
  }
  const conceptInfo = new Map(data.concepts.map(c => [c.id, c]));
  const firstSlide = qs => Math.min(...qs.map(q => q.slides?.pages[0] ?? Infinity));

  const concepts = [...byConcept].map(([id, qs]) => {
    const info = conceptInfo.get(id) ?? { title: qs[0].title, priority: qs[0].priority, summary: qs[0].concept };
    const pages = [...new Set(qs.flatMap(q => q.slides?.pages ?? []))].sort((a, b) => a - b);
    return {
      id, title: info.title, priority: info.priority, summary: info.summary ?? qs[0].concept,
      questionIds: qs.map(q => q.id), deck: qs.find(q => q.slides)?.slides.deck ?? chapterId, pages,
      video: qs.find(q => q.video)?.video ?? null, firstSlide: firstSlide(qs),
      ...conceptStatus(progress, qs),
    };
  }).sort((a, b) => a.firstSlide - b.firstSlide || a.id.localeCompare(b.id));

  const conceptIds = new Set(concepts.map(c => c.id));
  const counts = { weak:0, learning:0, mastered:0, new:0 };
  concepts.forEach(c => counts[c.status]++);
  return {
    chapterId,
    stats: chapterStats(data, progress, chapterId),
    counts,
    concepts,
    weakSpots: concepts.filter(c => c.status === 'weak')
      .sort((a, b) => b.weakness - a.weakness || a.firstSlide - b.firstSlide).slice(0, WEAK_SPOT_LIMIT),
    // "Explain it back" prompts: the high-priority concepts, in lecture order.
    explainBack: concepts.filter(c => c.priority === 'HIGH'),
    keyNumbers: (data.references?.numbers ?? []).filter(([, , tag]) => conceptIds.has(conceptIdOf(tag)))
      .map(([label, value, tag]) => ({ label, value, conceptId: conceptIdOf(tag) })),
    confusablePairs: (data.references?.confusablePairs ?? []).filter(pair => pairChapter(data, pair) === chapterId)
      .map(([pair, difference]) => ({ pair, difference })),
  };
}

export const LOCAL_HOSTNAMES = ['localhost', '127.0.0.1', '[::1]'];

// Local server: the plain JSON first. Static hosting (GitHub Pages) has no questions.json,
// so the compressed bank goes first there and the plain file is only a fallback.
export function bankSourceOrder(hostname) {
  return LOCAL_HOSTNAMES.includes(hostname)
    ? ['questions.json', 'BIOL2302_Questions.json.gz']
    : ['BIOL2302_Questions.json.gz', 'questions.json'];
}

// Accepts gzip or plain JSON bytes and returns the parsed bank.
export async function parseBankBytes(bytes) {
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(stream).text());
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

// Helper for the caption, figure-hint and alt text: generator placeholders never reach students.
const PLACEHOLDER_PATTERNS = [
  /\bappears in deck figures only\b/i,
  /\bno lecture (figure|picture|image)\b/i,
];

export function displayText(text) {
  const value = String(text ?? '').trim();
  if (!value || PLACEHOLDER_PATTERNS.some(pattern => pattern.test(value))) return '';
  return value;
}

export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

// Same matching rule the question list uses (ID, title and both prompts).
export function questionMatchesSearch(question, search) {
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  return (question.id + ' ' + question.title + ' ' + question.multipleChoice.prompt + ' ' + question.freeResponse.prompt)
    .toLowerCase().includes(needle);
}

// Status line under the search box when the search has no matches in the current bin.
export function noMatchNote(elsewhere) {
  if (!elsewhere) return 'No matches';
  return `No matches in this bin · ${elsewhere === 1 ? '1 in another bin' : `${elsewhere} in other bins`}`;
}

// Which picture to show: before answering, the blurred copy when the bank has one;
// after answering (right, wrong or still to compare) always the original.
export function figureAssetId(image, assets, answered) {
  if (!answered && image?.redactedAssetId && assets[image.redactedAssetId]) return image.redactedAssetId;
  return image?.assetId;
}

// Study guide: what a concept's weak-spot line says, in plain words.
export function weakDetail(x) {
  return [
    x.incorrect && `${plural(x.incorrect, 'question')} missed last time`,
    x.misses && `${x.misses} earlier ${x.misses === 1 ? 'miss' : 'misses'}`,
    x.starred && `${x.starred} starred`,
  ].filter(Boolean).join(' · ');
}
