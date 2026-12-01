// The three bins shown in the app. 'flagged' is the "Starred + Incorrect" bin:
// every starred question plus every question whose latest answer was wrong.
export const BINS = ['default', 'correct', 'flagged'];
export const DAY = 24 * 60 * 60 * 1000;

// Storage version 2 adds per-card SM-2 fields (ease, interval, reps) and the daily pace counters.
// Version 1 saves are still read; their records are migrated with defaults in readProgress.
export const PROGRESS_VERSION = 2;
export const DAILY_NEW_TARGET = 15;   // new cards the Learn queue boosts per local day
export const REVIEWS_PER_NEW = 3;     // after this many reviews in a row, a new card is offered (about 1 new per 3 reviews)
const EASE_START = 2.5;
const EASE_MIN = 1.3;
const MAX_INTERVAL_DAYS = 180;
const CORRECT_GAP = 6;                // answers before a correct card can come back in Learn
const MISS_GAP = 3;                   // answers before a missed card is requeued

export function defaultPace(day = 0) {
  return { day, newToday: 0, reviewsSinceNew: 0 };
}

export function newProgress() {
  return { version: PROGRESS_VERSION, turn: 0, records: {}, learned: {}, focus: {}, completedCheckIns: {}, starred: {}, saved: [], pace: defaultPace(), archived: {} };
}

// Local calendar day as an integer (yyyymmdd), so "today's" new-card count resets at local midnight.
export function dayKey(now) {
  const d = new Date(now);
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

const isPace = pace => pace && Number.isInteger(pace.day) && Number.isInteger(pace.newToday)
  && Number.isInteger(pace.reviewsSinceNew);

// Records saved before SM-2 have no ease, interval or reps. Fill them from what was saved.
function migrateRecord(record) {
  if (!record || typeof record !== 'object' || !('status' in record)) return record;
  const streak = Number.isInteger(record.streak) ? record.streak : 0;
  const span = Number.isFinite(record.dueAt) && Number.isFinite(record.lastAt)
    ? Math.max(0, Math.round((record.dueAt - record.lastAt) / DAY)) : 0;
  return {
    ...record,
    ease: Number.isFinite(record.ease) ? Math.max(EASE_MIN, record.ease) : EASE_START,
    interval: Number.isFinite(record.interval) ? record.interval : span,
    reps: Number.isInteger(record.reps) ? record.reps : Math.max(0, streak - 1),
  };
}

export function readProgress(raw) {
  try {
    const saved = JSON.parse(raw);
    if ((saved?.version === 1 || saved?.version === PROGRESS_VERSION) && Number.isInteger(saved.turn) && saved.records
        && saved.learned && saved.focus && saved.completedCheckIns) {
      saved.version = PROGRESS_VERSION;
      saved.starred ??= {};
      saved.saved = Array.isArray(saved.saved) ? saved.saved : [];
      saved.pace = isPace(saved.pace) ? saved.pace : defaultPace();
      saved.archived ??= {};
      for (const id of Object.keys(saved.records)) {
        saved.records[id] = migrateRecord(saved.records[id]);
        const last = saved.records[id]?.last;
        if (last) last.previous = migrateRecord(last.previous);
      }
      return saved;
    }
  } catch {
    // Start a new local record if the browser's old copy cannot be read.
  }
  return newProgress();
}

// Archived questions stay out of normal study lists while preserving every
// answer, learning, star, and saved-slide record for a later restore.
export function isArchived(progress, id) {
  return Boolean(progress.archived?.[id]);
}

export function archiveQuestion(progress, id, now = Date.now()) {
  progress.archived ??= {};
  progress.archived[id] = now;
  return true;
}

export function restoreQuestion(progress, id) {
  if (!isArchived(progress, id)) return false;
  delete progress.archived[id];
  return true;
}

// Latest answer status of a question: 'default' (never answered), 'correct' or 'incorrect'.
export function binOf(progress, id) {
  return progress.records[id]?.status ?? 'default';
}

export function isStarred(progress, id) {
  return Boolean(progress.starred?.[id]);
}

export function toggleStar(progress, id) {
  progress.starred ??= {};
  if (progress.starred[id]) delete progress.starred[id];
  else progress.starred[id] = Date.now();
  return isStarred(progress, id);
}

export function missesOf(progress, id) {
  return progress.records[id]?.misses ?? 0;
}

// Which of the three app bins a question sits in. Starred questions always live in
// "Starred + Incorrect", whatever their last answer was.
export function binFor(progress, id) {
  const status = binOf(progress, id);
  return isStarred(progress, id) || status === 'incorrect' ? 'flagged' : status;
}

// Ranking inside "Starred + Incorrect": most times wrong first; ties broken by
// incorrect + starred, then starred only, then incorrect only.
export function flaggedTier(progress, id) {
  const starred = isStarred(progress, id);
  const wrong = binOf(progress, id) === 'incorrect';
  if (starred && wrong) return 0;
  if (starred) return 1;
  return 2;
}

export function compareFlagged(progress, a, b) {
  return missesOf(progress, b.id) - missesOf(progress, a.id)
    || flaggedTier(progress, a.id) - flaggedTier(progress, b.id)
    || a.number - b.number;
}

// Saved slide sets: references only (deck + page numbers), never image copies.
export function isSaved(progress, id) {
  return progress.saved.some(item => item.id === id);
}

export function toggleSaved(progress, question, now = Date.now()) {
  const at = progress.saved.findIndex(item => item.id === question.id);
  if (at >= 0) {
    progress.saved.splice(at, 1);
    return false;
  }
  const { deck, pages } = question.slides;
  progress.saved.push({ id: question.id, deck, pages: pages.slice(0, 5), at: now });
  return true;
}

// Quality grades follow SM-2: 5 = recalled a free-response answer, 4 = picked the right choice, 2 = missed.
export function nextEase(ease, quality) {
  const delta = 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02);
  return Math.max(EASE_MIN, Math.round((ease + delta) * 100) / 100);
}

function schedule(previous, correct, mode, turn, now) {
  const streak = correct ? (previous?.streak ?? 0) + 1 : 0;
  const recallWins = correct ? (previous?.recallWins ?? 0) + Number(mode === 'fr') : 0;
  const mastered = streak >= 3 && recallWins > 0;
  const ease = nextEase(previous?.ease ?? EASE_START, correct ? (mode === 'fr' ? 5 : 4) : 2);
  let reps = previous?.reps ?? 0;
  let interval = previous?.interval ?? 0;
  let dueAt = now;
  if (!correct) {
    // Lapse: a short relearn step (due at once, but requeued after MISS_GAP answers).
    // The interval halves and the repetition count is kept, so the card is not reset to zero.
    interval = Math.max(1, Math.round(interval / 2));
  } else if (reps === 0 && streak < 2) {
    // The first correct answer is a learning step: back after CORRECT_GAP answers, no spacing yet.
    interval = 0;
  } else {
    interval = reps === 0 ? 1 : reps === 1 ? 6 : Math.min(MAX_INTERVAL_DAYS, Math.round(interval * ease));
    reps += 1;
    dueAt = now + interval * DAY;
  }
  return {
    status: correct ? 'correct' : 'incorrect',
    attempts: (previous?.attempts ?? 0) + 1,
    correctCount: (previous?.correctCount ?? 0) + Number(correct),
    misses: (previous?.misses ?? 0) + Number(!correct),
    streak,
    recallWins,
    mastered,
    ease,
    interval,
    reps,
    lastAt: now,
    dueAt,
    readyAfterTurn: turn + (correct ? CORRECT_GAP : MISS_GAP),
  };
}

// Pace counters for the new-card mix. Only the first pass through a card counts as new.
function paceOn(progress, now) {
  const pace = isPace(progress.pace) ? progress.pace : defaultPace();
  const day = dayKey(now);
  return pace.day === day ? pace : { day, newToday: 0, reviewsSinceNew: pace.reviewsSinceNew };
}

export function recordAnswer(progress, question, correct, mode, fromLearn, now = Date.now()) {
  const { last, ...previous } = progress.records[question.id] ?? {};
  const learnedBefore = Boolean(progress.learned[question.id]);
  const pace = paceOn(progress, now);
  const prior = isPace(progress.pace) ? { ...progress.pace } : defaultPace();
  progress.turn++;
  // A card is new only once: its first Learn pass. Browse or test answers to an unlearned card
  // leave the pace alone, so that first pass is the one that counts.
  if (fromLearn && !learnedBefore) progress.pace = { day: pace.day, newToday: pace.newToday + 1, reviewsSinceNew: 0 };
  else if (learnedBefore) progress.pace = { ...pace, reviewsSinceNew: pace.reviewsSinceNew + 1 };
  else progress.pace = pace;
  progress.records[question.id] = {
    ...schedule(previous, correct, mode, progress.turn, now),
    last: { previous, turn: progress.turn, at: now, mode, learnedBefore, pace: prior },
  };
  if (fromLearn) progress.learned[question.id] = true;
  return progress.records[question.id];
}

// "Answer again" undoes the latest attempt so the next answer replaces it instead of adding to it.
// Streak, attempts, turn, first-pass credit and pace all return to their values before that attempt.
export function retractAnswer(progress, question) {
  const record = progress.records[question.id];
  if (!record?.last) return false;
  const { previous, turn, learnedBefore, pace } = record.last;
  if (previous?.status) progress.records[question.id] = previous;
  else delete progress.records[question.id];
  if (progress.turn === turn) progress.turn = turn - 1;
  if (learnedBefore === false) delete progress.learned[question.id];
  if (pace) progress.pace = pace;
  return true;
}

export function overrideAnswer(progress, question, correct, now = Date.now()) {
  const record = progress.records[question.id];
  if (!record?.last) return recordAnswer(progress, question, correct, 'mc', false, now);
  progress.records[question.id] = {
    ...schedule(record.last.previous, correct, record.last.mode, record.last.turn, record.last.at),
    last: record.last,
  };
  return progress.records[question.id];
}

const IRREGULAR_PLURALS = new Map([
  ['mitochondria', 'mitochondrion'], ['bronchi', 'bronchus'], ['alveoli', 'alveolus'],
  ['nuclei', 'nucleus'], ['vertebrae', 'vertebra'], ['cilia', 'cilium'],
  ['testes', 'testis'], ['gases', 'gas'], ['axes', 'axis'], ['vertices', 'vertex'],
  ['analyses', 'analysis'],
  // Same in singular and plural, so the -ies rule must not touch them.
  ['series', 'series'], ['species', 'species'],
]);

// Singular of one word, applied to both key and reply: "cells" and "cell", "tubes" and "tube",
// "ovaries" and "ovary", "sinuses" and "sinus". Words ending in -ss, -us or -is keep their ending.
function singular(word) {
  if (IRREGULAR_PLURALS.has(word)) return IRREGULAR_PLURALS.get(word);
  if (word.length <= 3) return word;
  if (/[^aeiou]ies$/.test(word)) return word.slice(0, -3) + 'y';
  if (/(?:[nr]uses|sses|ches|shes|xes)$/.test(word)) return word.slice(0, -2);
  if (!word.endsWith('s') || /(?:ss|us|is)$/.test(word)) return word;
  return word.slice(0, -1);
}

export function normalize(text) {
  const trimmed = text.normalize('NFKC').toLowerCase().trim().replace(/\.$/, '').trim();
  return trimmed
    .replace(/[−–]/g, '-')
    .replace(/\b(centimeters|millimeters|milliliters)\b/g, word => ({centimeters:'cm',millimeters:'mm',milliliters:'ml'})[word])
    .replace(/\s*\bpercent\b/g, '%')
    .replace(/\s+%/g, '%')
    // "the" always goes; "a"/"an" go unless they stand alone as a lone letter, as the vitamin "A" in "A, D, E, K".
    .replace(/(^|\s)the(?=\s)/g, ' ')
    .replace(/(^|\s)(an?)(?=\s+(?!\p{L}(?:\s|$))\S)/gu, ' ')
    .replace(/^\s*(?:in|within)\s+/, '')
    .replace(/[^\p{L}\p{N}.%<>+-]+/gu, ' ')
    .replace(/(?<=\d)(?=[a-z])/g, ' ')
    .replace(/\bmm hg\b/g, 'mmhg')
    .replace(/\s+and\s+|\s\+\s/g, ' ')
    .replace(/\s+/g, ' ').trim()
    .split(' ').map(singular).join(' ');
}

const aliases = new Map([
  ['glucose', ['dextrose']],
  ['glomerular capsule', ["bowman's capsule", 'bowman capsule']],
  ['interstitial cells', ['leydig cells']],
  ['coating a pathogen to enhance phagocytosis', ['opsonization']],
  ['bicarbonate', ['hco3-', 'hco3']],
  ['chloride', ['cl-', 'cl']],
  ['uterine tube', ['fallopian tube', 'oviduct']],
  ['glucose and galactose', ['galactose and glucose']],
  ['fluid, exudate, or pus', ['fluid', 'exudate', 'pus']],
  ['submandibular', ['submandibular gland']],
  ['trachea', ['windpipe']],
  ['three', ['3']],
  ['75%', ['75 percent', '75']],
  ['200 helper t cells/mm³', ['200', '200 cells/mm3', '200 helper t cells per cubic millimeter']],
  ['3600 ml', ['3,600 mL', '3.6 L', '3600']],
  ['200 mg/dl', ['200', '200 milligrams per deciliter']],
]);

function answerForms(answer) {
  const clean = answer.normalize('NFKC').trim().replace(/\.$/, '').trim();
  const plain = clean.replace(/\s*\([^)]*\)$/, '').trim();
  const match = clean.match(/\(([^)]+)\)$/);
  const forms = [clean, plain];
  if (match && /^[A-Z][A-Z\d +/−-]{1,10}$/.test(match[1])) forms.push(match[1]);
  for (const key of [clean.toLowerCase(), plain.toLowerCase()]) {
    forms.push(...(aliases.get(key) ?? []));
  }
  return forms.map(normalize);
}

const splitList = text => text.normalize('NFKC').trim().replace(/\.$/, '')
  .split(/\s*[,;]\s*(?:and\s+|or\s+|&\s+|\+\s+)?|\s+(?:and|&|\+)\s+/i).map(normalize).filter(Boolean);

// Letter lists such as "A, D, E, K" name a set of letters, so "A D E K" and "ADEK" name it too.
// A plain run of letters counts only when typed as a reply, never as a key.
function letterKey(text, run = false) {
  const clean = text.normalize('NFKC').trim().replace(/\.$/, '').trim();
  const parts = clean.replace(/\s*(?:,|&|\+|\band\b)\s*/gi, ' ').trim().split(/\s+/);
  if (parts.length >= 2 && parts.every(part => /^[a-z]$/i.test(part))) {
    return parts.join('').toLowerCase().split('').sort().join('');
  }
  if (run && /^[a-z]{2,6}$/i.test(clean)) return clean.toLowerCase().split('').sort().join('');
  return null;
}

function sameLetters(question, input) {
  const reply = letterKey(input, true);
  return Boolean(reply) && question.freeResponse.acceptedAnswers.some(answer => letterKey(answer) === reply);
}

// A noun shared by every item of a list answer: "sinuses" in "Frontal, ethmoidal, and maxillary sinuses".
function sharedNoun(items) {
  const lastWords = items.at(-1).split(' ');
  const othersAreSingleWords = items.slice(0, -1).every(item => !item.includes(' '));
  if (lastWords.length < 2 || !othersAreSingleWords) return '';
  return lastWords.slice(1).join(' ');
}

const sortedWithout = (items, noun) =>
  items.map(item => noun && item.endsWith(` ${noun}`) ? item.slice(0, -noun.length - 1) : item).sort();

const ORDERED_PROMPT = /\border\b|\bfrom\b.+\bto\b/i;

// Accepts a list answer in any order ("aortic and carotid bodies"), unless the prompt asks for a sequence.
function sameList(question, input) {
  if (ORDERED_PROMPT.test(question.freeResponse.prompt)) return false;
  const reply = splitList(input);
  if (reply.length < 2) return false;
  return question.freeResponse.acceptedAnswers.some(answer => {
    const expected = splitList(answer);
    if (expected.length !== reply.length) return false;
    const noun = sharedNoun(expected);
    const want = sortedWithout(expected, noun);
    return sortedWithout(reply, noun).every((item, i) => item === want[i]);
  });
}

// A list in the wrong sequence, or with its items paired wrongly ("high HDL and low LDL" for
// "high LDL and low HDL"), contradicts the key even though it repeats the same words.
function contradictsList(question, input) {
  const reply = splitList(input);
  if (reply.length < 2) return false;
  const ordered = ORDERED_PROMPT.test(question.freeResponse.prompt);
  return question.freeResponse.acceptedAnswers.some(answer => {
    const expected = splitList(answer);
    if (expected.length !== reply.length) return false;
    const sameItems = [...reply].sort().join('|') === [...expected].sort().join('|');
    if (sameItems) return ordered && reply.some((item, i) => item !== expected[i]);
    const paired = [reply, expected].every(items => items.every(item => item.includes(' ')));
    const words = items => items.flatMap(item => item.split(' ')).sort().join(' ');
    return paired && words(reply) === words(expected);
  });
}

export function gradeWritten(question, input) {
  const reply = normalize(input);
  if (!reply) return 'review';
  const expected = question.freeResponse.acceptedAnswers.flatMap(answerForms);
  if (expected.includes(reply) || sameList(question, input) || sameLetters(question, input)) return 'correct';
  if (contradictsList(question, input)) return 'incorrect';
  const mcAnswer = question.multipleChoice.correctText;
  if (answerForms(mcAnswer).some(answer => expected.includes(answer))) {
    const alternatives = question.multipleChoice.choices.filter(choice => choice.id !== question.multipleChoice.correctChoiceId);
    if (alternatives.some(choice => answerForms(choice.text).includes(reply))) return 'incorrect';
  }
  // Answers that aren't exact matches can still be valid paraphrases. Let the student compare.
  return 'review';
}

export function availableUnit(data, progress) {
  return data.units.find(u => data.questions.some(q => q.unitId === u.id
    && !isArchived(progress, q.id) && !progress.learned[q.id]))?.id ?? null;
}

// A check-in is offered once every question of a chapter has had its first pass in Learn.
// Questions belong to a chapter by chapterId (falling back to unitId for data without chapters).
export function nextCheckIn(data, progress) {
  const groups = data.chapters ?? data.units.filter(u => u.id !== 'INT');
  return groups.find(g => {
    if (progress.completedCheckIns[g.id]) return false;
    const questions = data.questions.filter(q => (q.chapterId ?? q.unitId) === g.id
      && !isArchived(progress, q.id));
    return questions.length > 0 && questions.every(q => progress.learned[q.id]);
  }) ?? null;
}

export function saveCheckIn(progress, unitId, conceptIds, now = Date.now()) {
  progress.completedCheckIns[unitId] = true;
  for (const conceptId of conceptIds) progress.focus[conceptId] = now;
}

// Order of the Learn queue:
//   1. cards whose requeue gap has passed come before cards still inside it (the gap is a preference,
//      so a gap-blocked card is still served when nothing else is left: no "nothing is due" stall);
//   2. twice-missed cards go behind other cards;
//   3. focus, then a boosted new card, then missed reviews, then other due reviews, then new cards,
//      then practice-ahead cards.
// The new-card boost offers a first-pass card after REVIEWS_PER_NEW reviews, until DAILY_NEW_TARGET
// new cards have been started today.
// `skip` removes cards for good (e.g. cards already passed in a concept run). `exclude` is soft: the
// card just answered goes last, and is still served when nothing else qualifies.
export function nextLearn(data, progress, { unitId = null, conceptId = null, exclude = null, skip = [], ahead = false, now = Date.now(), shouldDefer = null } = {}) {
  const active = unitId ?? availableUnit(data, progress);
  const excluded = new Set([exclude].flat().filter(Boolean));
  const skipIds = new Set(skip);
  const previous = data.questions.find(q => q.id === [exclude].flat().filter(Boolean).at(-1));
  const previousChapter = previous && (previous.chapterId ?? previous.unitId);
  const mixChapters = !unitId && !active && Boolean(previousChapter);
  const pace = paceOn(progress, now);
  const boostNew = pace.reviewsSinceNew >= REVIEWS_PER_NEW && pace.newToday < DAILY_NEW_TARGET;
  const candidates = [];
  for (const q of data.questions) {
    if (isArchived(progress, q.id)) continue;
    if (conceptId && q.conceptId !== conceptId) continue;
    if (skipIds.has(q.id) || (unitId && q.unitId !== unitId && q.chapterId !== unitId)) continue;
    const justAnswered = excluded.has(q.id) ? 1 : 0;
    const record = progress.records[q.id];
    const seenInLearn = Boolean(progress.learned[q.id]);
    const focused = (progress.focus[q.conceptId] ?? 0) > (record?.lastAt ?? 0);
    const firstPass = !seenInLearn && (!active || q.unitId === active || q.chapterId === active);
    const due = Boolean(record) && record.dueAt <= now;
    const rank = focused ? 0
      : firstPass && boostNew ? 1
      : due && record.status === 'incorrect' ? 2
      : due && seenInLearn ? 3
      : firstPass ? 4
      : ahead ? 5 : null;
    if (rank === null) continue;
    const blocked = Boolean(record) && record.readyAfterTurn > progress.turn;
    const repeatsChapter = mixChapters && rank >= 2 && rank <= 3
      && (q.chapterId ?? q.unitId) === previousChapter;
    candidates.push({
      q, rank, justAnswered, blocked: Number(blocked), time: record?.dueAt ?? 0,
      deferred: shouldDefer?.(q.id) ? 1 : 0, repeatsChapter,
    });
  }
  candidates.sort((a,b) => a.justAnswered - b.justAnswered || a.blocked - b.blocked
    || a.deferred - b.deferred || a.rank - b.rank
    || Number(a.repeatsChapter) - Number(b.repeatsChapter) || a.time - b.time || a.q.number - b.q.number);
  return candidates[0]?.q ?? null;
}

// Score/progress for one chapter (lecture deck).
// Derive mastery from the existing answer record so older saves need no migration.
export function masteryLevel(record) {
  if (!record) return 'new';
  if (record.mastered) return 'mastered';
  return record.streak >= 2 ? 'familiar' : 'learning';
}

export function levelCounts(progress, questions) {
  const counts = { new: 0, learning: 0, familiar: 0, mastered: 0 };
  for (const question of questions) {
    counts[masteryLevel(progress.records[question.id])]++;
  }
  return counts;
}

export function chapterStats(data, progress, chapterId) {
  const qs = data.questions.filter(q => (q.chapterId ?? q.unitId) === chapterId
    && !isArchived(progress, q.id));
  let answered = 0, correct = 0, mastered = 0, misses = 0;
  for (const q of qs) {
    const r = progress.records[q.id];
    if (!r) continue;
    answered += 1;
    correct += r.status === 'correct';
    mastered += Boolean(r.mastered);
    misses += r.misses ?? 0;
  }
  return { total: qs.length, answered, correct, mastered, misses,
    score: answered ? Math.round(100 * correct / answered) : 0 };
}

// Concepts offered at a chapter's check-in: those with a question in that chapter (chapterId, else unitId).
export function unitTopicStats(data, progress, chapterId) {
  return data.concepts.filter(c => data.questions.some(q => q.conceptId === c.id
    && (q.chapterId ?? q.unitId) === chapterId && !isArchived(progress, q.id))).map(c => {
    const questions = data.questions.filter(q => q.conceptId === c.id && !isArchived(progress, q.id));
    const misses = questions.reduce((n,q) => n + (progress.records[q.id]?.misses ?? 0), 0);
    const mastered = questions.filter(q => progress.records[q.id]?.mastered).length;
    return { ...c, misses, mastered };
  }).sort((a,b) => b.misses - a.misses || a.mastered - b.mastered || a.id.localeCompare(b.id));
}
