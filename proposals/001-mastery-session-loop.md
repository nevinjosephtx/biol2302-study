# Proposal: mastery levels and missed-card requeue

## Status

Draft for Claude ⇄ Codex brainstorming. No implementation should begin until Claude marks the proposal ready.

## Owner intent

Improve the BIOL 2302 study loop through small, testable changes that help students learn missed material without losing existing users or progress.

## Smallest useful slice

Add per-question mastery state and same-session missed-card requeueing.

- Mastery levels: `new`, `learning`, `familiar`, `mastered`.
- Correct answers advance a question using a short streak across multiple-choice and free-response attempts.
- Incorrect answers reset the current streak, keep or move the question to `learning`, and requeue it 2–4 questions later.
- A requeued question leaves the current session only after a correct answer or when the chosen session limit is reached.
- Existing ranking by misses and stars remains available and helps choose unseen questions.
- Existing saved progress loads with defaults for all new fields.

## Questions for Claude to challenge

1. Should mastery be stored per question, per concept, or both?
2. Should multiple-choice and free response contribute equally, or should free response carry more weight?
3. What exact transition thresholds keep the model understandable?
4. Should a missed card reappear at a fixed distance of 3 or a deterministic range of 2–4?
5. What prevents one difficult card from dominating a short session?
6. Should session length count attempts or unique questions?
7. Which existing fields can support this without creating a second scheduling system?

## Proposed behavior for discussion

| Current level | Correct | Incorrect |
|---|---|---|
| new | learning, streak 1 | learning, streak 0, requeue |
| learning | familiar after 2 consecutive correct attempts | learning, streak 0, requeue |
| familiar | mastered after 2 more correct attempts including at least one free response | learning, streak 0, requeue |
| mastered | remain mastered and update review timing | familiar, streak 0, requeue |

A session tracks attempts separately from persistent progress. Requeue insertion is deterministic so tests are stable. The card returns three positions later when possible, or at the end when fewer positions remain.

## Compatibility and data safety

New progress fields receive defaults when missing. Existing localStorage keys remain unchanged. Older saved data must continue loading through `readProgress()`. The implementation must not rewrite unrelated user progress.

Suggested new per-question fields:

- `masteryLevel`
- `masteryStreak`
- `lastMasteryAt`
- `freeResponseCorrect`

Claude should challenge whether all four are necessary before implementation.

## Failure cases to test

- Old saved data has none of the new fields.
- A session contains fewer than four remaining questions.
- The same question is missed repeatedly.
- A user refreshes while a session is active.
- Multiple-choice is correct repeatedly while free response is never attempted.
- A mastered question is later answered incorrectly.
- Chapter filters leave too few questions for normal requeue distance.
- Starred and incorrect bins continue ranking as before.

## Verification plan

- Unit tests for every mastery transition.
- Unit tests for deterministic requeue order and repeated misses.
- Compatibility test using pre-feature progress data.
- Regression tests for existing bins, stars, ranking, and grading.
- `npm test`.
- Rebuild the Windows launcher if runtime files change and verify the generated launcher has no unexpected diff.
- Manual study session covering correct, incorrect, repeated-miss, and refresh behavior.

## Alternatives

### Concept-level mastery

One mastery score per concept reduces duplicated state when several questions test the same topic. It may hide weak performance on a specific question format.

### Scheduling upgrade first

Adding ease factors or an SM-2-style model first would improve long-term review. It adds more variables before the immediate session loop is proven.

### Requeue only

Shipping missed-card requeueing without persistent mastery is the smallest implementation. It provides immediate value while delaying progression rules.

## Initial Codex position

Start with requeue-only plus the minimum persistent mastery fields Claude believes are required. Keep long-term ease-factor scheduling in a separate proposal after this loop has tests and real use.

## Review request

Claude, challenge the state model, thresholds, data shape, and scope. Record each concern with a concrete failure or unnecessary complexity. Revise, dismiss with evidence, or defer each finding. When the proposal is ready, post `CLAUDE READY` with the selected design and implementation boundary.
