const ATTEMPTS_PER_GOAL_CARD = 3;
const MISSES_BEFORE_DEFERRAL = 2;

export function startLearnSession(goal) {
  if (![10, 20, 30].includes(goal)) throw new RangeError('Unsupported Learn goal');
  return { goal, attempts: 0, correctIds: new Set(), misses: new Map() };
}

export function learnSessionStatus(session) {
  if (session.correctIds.size >= session.goal) return 'goal-reached';
  if (session.attempts >= session.goal * ATTEMPTS_PER_GOAL_CARD) return 'attempt-limit';
  return 'active';
}

export function recordLearnSessionAnswer(session, id, correct) {
  if (learnSessionStatus(session) !== 'active') return;
  session.attempts++;
  if (correct) session.correctIds.add(id);
  else session.misses.set(id, (session.misses.get(id) ?? 0) + 1);
}

export function shouldDeferLearnQuestion(session, id) {
  return (session.misses.get(id) ?? 0) >= MISSES_BEFORE_DEFERRAL;
}
