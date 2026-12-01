export const BINS = ['default', 'correct', 'incorrect'];
export const DAY = 24 * 60 * 60 * 1000;

export function newProgress() {
  return { version: 1, turn: 0, records: {}, learned: {}, focus: {}, completedCheckIns: {} };
}

export function readProgress(raw) {
  try {
    const saved = JSON.parse(raw);
    if (saved?.version === 1 && Number.isInteger(saved.turn) && saved.records
        && saved.learned && saved.focus && saved.completedCheckIns) {
      return saved;
    }
  } catch {
    // Start a new local record if the browser's old copy cannot be read.
  }
  return newProgress();
}

export function binOf(progress, id) {
  return progress.records[id]?.status ?? 'default';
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

export function normalize(text) {
  return text
    .normalize('NFKC').toLowerCase()
    .replace(/\b(centimeters|millimeters|milliliters)\b/g, word => ({centimeters:'cm',millimeters:'mm',milliliters:'ml'})[word])
    .replace(/(^|\s)(a|an|the)(?=\s)/g, ' ')
    .replace(/[^\p{L}\p{N}.%<>+−–-]+/gu, ' ')
    .replace(/(?<=\d)(?=[a-z])/g, ' ')
    .replace(/\s+/g, ' ').trim().replace(/\.$/, '');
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
  const plain = answer.replace(/\s*\([^)]*\)\s*$/, '').trim();
  const match = answer.match(/\(([^)]+)\)\s*$/);
  const forms = [answer, plain];
  if (match && /^[A-Z][A-Z\d +/⁻-]{1,10}$/.test(match[1])) forms.push(match[1]);
  for (const key of [answer.toLowerCase(), plain.toLowerCase().replace(/\.$/,'')]) {
    forms.push(...(aliases.get(key) ?? []));
  }
  return forms.map(normalize);
}

export function gradeWritten(question, input) {
  const reply = normalize(input);
  if (!reply) return 'review';
  const expected = question.freeResponse.acceptedAnswers.flatMap(answerForms);
  if (expected.includes(reply)) return 'correct';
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

export function nextLearn(data, progress, { unitId = null, exclude = null, ahead = false, now = Date.now() } = {}) {
  const active = unitId ?? availableUnit(data, progress);
  const candidates = [];
  for (const q of data.questions) {
    if (q.id === exclude || (unitId && q.unitId !== unitId)) continue;
    const record = progress.records[q.id];
    const seenInLearn = Boolean(progress.learned[q.id]);
    const focused = (progress.focus[q.conceptId] ?? 0) > (record?.lastAt ?? 0);
    const gapPassed = !record || record.readyAfterTurn <= progress.turn;
    const due = record && record.dueAt <= now && gapPassed;
    const focusReady = focused && gapPassed;
    const firstPass = !seenInLearn && (!active || q.unitId === active);
    const rank = focusReady ? 0 : due && record.status === 'incorrect' ? 1
      : due && seenInLearn ? 2 : firstPass ? 3 : ahead ? 4 : null;
    if (rank !== null) candidates.push({ q, rank, time: record?.dueAt ?? 0 });
  }
  candidates.sort((a,b) => a.rank - b.rank || a.time - b.time || a.q.number - b.q.number);
  return candidates[0]?.q ?? null;
}

export function unitTopicStats(data, progress, unitId) {
  return data.concepts.filter(c => c.unitId === unitId).map(c => {
    const questions = data.questions.filter(q => q.conceptId === c.id);
    const misses = questions.reduce((n,q) => n + (progress.records[q.id]?.misses ?? 0), 0);
    const mastered = questions.filter(q => progress.records[q.id]?.mastered).length;
    return { ...c, misses, mastered };
  }).sort((a,b) => b.misses - a.misses || a.mastered - b.mastered || a.id.localeCompare(b.id));
}
