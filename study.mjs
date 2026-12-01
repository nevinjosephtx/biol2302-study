// The three bins shown in the app. 'flagged' is the "Starred + Incorrect" bin:
// every starred question plus every question whose latest answer was wrong.
export const BINS = ['default', 'correct', 'flagged'];
export const DAY = 24 * 60 * 60 * 1000;

export function newProgress() {
  return { version: 1, turn: 0, records: {}, learned: {}, focus: {}, completedCheckIns: {}, starred: {}, saved: [] };
}

export function readProgress(raw) {
  try {
    const saved = JSON.parse(raw);
    if (saved?.version === 1 && Number.isInteger(saved.turn) && saved.records
        && saved.learned && saved.focus && saved.completedCheckIns) {
      saved.starred ??= {};
      saved.saved = Array.isArray(saved.saved) ? saved.saved : [];
      return saved;
    }
  } catch {
    // Start a new local record if the browser's old copy cannot be read.
  }
  return newProgress();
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

function schedule(previous, correct, mode, turn, now) {
  const streak = correct ? (previous?.streak ?? 0) + 1 : 0;
  const recallWins = correct ? (previous?.recallWins ?? 0) + Number(mode === 'fr') : 0;
  const mastered = streak >= 3 && recallWins > 0;
  const interval = streak < 2 ? 0 : streak === 2 ? DAY : Math.min(30, 3 * (2 ** Math.min(4, streak - 3))) * DAY;
  return {
    status: correct ? 'correct' : 'incorrect',
    attempts: (previous?.attempts ?? 0) + 1,
    correctCount: (previous?.correctCount ?? 0) + Number(correct),
    misses: (previous?.misses ?? 0) + Number(!correct),
    streak,
    recallWins,
    mastered,
    lastAt: now,
    dueAt: now + interval,
    readyAfterTurn: turn + (correct ? 6 : 3),
  };
}

export function recordAnswer(progress, question, correct, mode, fromLearn, now = Date.now()) {
  const { last, ...previous } = progress.records[question.id] ?? {};
  progress.turn++;
  progress.records[question.id] = {
    ...schedule(previous, correct, mode, progress.turn, now),
    last: { previous, turn: progress.turn, at: now, mode },
  };
  if (fromLearn) progress.learned[question.id] = true;
  return progress.records[question.id];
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
  return data.units.find(u => data.questions.some(q => q.unitId === u.id && !progress.learned[q.id]))?.id ?? null;
}

export function nextCheckIn(data, progress) {
  return data.units.find(u => u.id !== 'INT' && !progress.completedCheckIns[u.id]
    && data.questions.filter(q => q.unitId === u.id).every(q => progress.learned[q.id])) ?? null;
}

export function saveCheckIn(progress, unitId, conceptIds, now = Date.now()) {
  progress.completedCheckIns[unitId] = true;
  for (const conceptId of conceptIds) progress.focus[conceptId] = now;
}

export function nextLearn(data, progress, { unitId = null, conceptId = null, exclude = null, ahead = false, now = Date.now(), shouldDefer = null } = {}) {
  const active = unitId ?? availableUnit(data, progress);
  const previous = exclude && data.questions.find(q => q.id === exclude);
  const previousChapter = previous && (previous.chapterId ?? previous.unitId);
  const mixChapters = !unitId && !active && Boolean(previousChapter);
  const candidates = [];
  for (const q of data.questions) {
    if (conceptId && q.conceptId !== conceptId) continue;
    if (q.id === exclude || (unitId && q.unitId !== unitId && q.chapterId !== unitId)) continue;
    const record = progress.records[q.id];
    const seenInLearn = Boolean(progress.learned[q.id]);
    const focused = (progress.focus[q.conceptId] ?? 0) > (record?.lastAt ?? 0);
    const gapPassed = !record || record.readyAfterTurn <= progress.turn;
    const due = record && record.dueAt <= now && gapPassed;
    const focusReady = focused && gapPassed;
    const firstPass = !seenInLearn && (!active || q.unitId === active || q.chapterId === active);
    const rank = focusReady ? 0 : due && record.status === 'incorrect' ? 1
      : due && seenInLearn ? 2 : firstPass ? 3 : ahead ? 4 : null;
    if (rank === null) continue;
    const repeatsChapter = mixChapters && rank > 0 && rank < 3
      && (q.chapterId ?? q.unitId) === previousChapter;
    candidates.push({ q, rank, time: record?.dueAt ?? 0, deferred: shouldDefer?.(q.id) ? 1 : 0, repeatsChapter });
  }
  candidates.sort((a,b) => a.deferred - b.deferred || a.rank - b.rank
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
  const qs = data.questions.filter(q => (q.chapterId ?? q.unitId) === chapterId);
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

export function unitTopicStats(data, progress, unitId) {
  return data.concepts.filter(c => c.unitId === unitId).map(c => {
    const questions = data.questions.filter(q => q.conceptId === c.id);
    const misses = questions.reduce((n,q) => n + (progress.records[q.id]?.misses ?? 0), 0);
    const mastered = questions.filter(q => progress.records[q.id]?.mastered).length;
    return { ...c, misses, mastered };
  }).sort((a,b) => b.misses - a.misses || a.mastered - b.mastered || a.id.localeCompare(b.id));
}
