const ATTEMPTS_PER_GOAL_CARD = 3;
const MISSES_BEFORE_DEFERRAL = 2;

export function startLearnSession(goal) {
  if (![10, 20, 30].includes(goal)) throw new RangeError('Unsupported Learn goal');
  return { goal, attempts: 0, correctIds: new Set(), correctCounts: new Map(), misses: new Map() };
}

export function learnSessionStatus(session) {
  if (session.correctIds.size >= session.goal) return 'goal-reached';
  if (session.attempts >= session.goal * ATTEMPTS_PER_GOAL_CARD) return 'attempt-limit';
  return 'active';
}

export function recordLearnSessionAnswer(session, id, correct) {
  if (learnSessionStatus(session) !== 'active') return;
  session.attempts++;
  adjustGrade(session, id, correct, 1);
}

function adjustGrade(session, id, correct, delta) {
  const counts = correct ? session.correctCounts : session.misses;
  const count = (counts.get(id) ?? 0) + delta;
  if (count > 0) counts.set(id, count);
  else counts.delete(id);
  if (correct && count > 0) session.correctIds.add(id);
  if (correct && count <= 0) session.correctIds.delete(id);
}

export function correctLearnSessionAnswer(session, id, previous, correct) {
  if (previous === correct) return;
  adjustGrade(session, id, previous, -1);
  adjustGrade(session, id, correct, 1);
}

// "Answer again" removes the attempt it replaces, so it does not use up an attempt or add credit.
export function retractLearnSessionAnswer(session, id, correct) {
  if (session.attempts <= 0) return;
  session.attempts--;
  adjustGrade(session, id, correct, -1);
}

export function shouldDeferLearnQuestion(session, id) {
  return (session.misses.get(id) ?? 0) >= MISSES_BEFORE_DEFERRAL;
}
