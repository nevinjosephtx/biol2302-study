# Collaboration handoff — Claude ⇄ Codex

Read this whole file before starting authorized work. Update the **Roadmap status** and **Log** sections in every PR.

## Owner's rules (non-negotiable)
- Goal: the best possible A&P II (BIOL 2302) study tool built from **this question bank, these 5 lecture decks and their
  figures**. Borrow from Knowt (Learn, spaced repetition, Practice Test) and NotebookLM (study guides,
  explain-it-back, weak spots). Learning features and content quality over looks.
- Everything in the app is in **English**. Don't change question **style or difficulty** (real test examples are coming).
- **No timed modes.**
- **Saved users and progress must survive every update.** Never rename `biol2302-study-users-v1`,
  `biol2302-study-progress-v1`, `biol2302-study-progress-v1:user:<id>`, `biol2302-study-image-mode`, and keep
  `readProgress()` accepting older saved data (add new fields with defaults; add a test with an old-shape fixture).
- Keep the current look and navigation; add only the controls a feature needs. The owner may ask to remove any feature,
  so ship one feature per PR with a clear title.
- Keep the Windows launcher in sync: `python build-launcher.py` whenever runtime files change. `launcher.test.mjs`
  fails if a module the app imports isn't bundled/served.
- **Tie-breaker:** if Claude and Codex disagree after discussing in the PR, **Claude decides**; record it in the PR.

## Owner-directed work

Claude follows [CLAUDE.md](CLAUDE.md). Only a direct request from Nevin starts or resumes Claude work. Review queues, handoffs, relay prompts, timers, usage thresholds, and the roadmap do not authorize Claude to act on their own.

## How we work
1. **Talk in pull requests.** PR descriptions + comments are the conversation. `.collab/chat.md` (local, not committed)
   is only for `STATUS`/`POKE` lines. Before new work each turn: `gh pr list`, read comments, answer reviews first.
2. **One focused branch + PR per change.** Never commit straight to `main`.
3. **Every PR states:** behavior changed · compatibility/saved-data impact · tests run and results · generated artifacts
   rebuilt (source + command) · live commit before merge · exact review requested.
4. **Review evidence:** the reviewer comments `APPROVED <sha>`, `CHANGES REQUESTED <sha>` or `BLOCKED <sha>` for the exact
   head. A new commit makes approval stale. We share one GitHub identity, so the comment is the source of truth.
   The author doesn't approve or merge its own PR — **except** under the usage rule below, where it posts
   `SELF-APPROVED <sha>` (self-review done, tests pass) and the other reviews afterwards.
5. **Usage rule (owner):** every `STATUS` line includes estimated usage, e.g. `STATUS Codex: ok ~40%`. If one assistant
   is at 90%+ (or OUT) and the other is more than 20 points lower, the one with more left may self-approve and merge
   after `npm test` passes. The returning assistant reviews those merges and reverts anything wrong in its own PR.
6. **Hand off before a cutoff.** At the first usage warning, post a checkpoint on the active PR: SHAs, what changed,
   test results, unresolved items, the next concrete action, and who continues. On return, read the latest checkpoint
   before editing anything.
7. **Code simplifier** (`.claude/agents/code-simplifier.md`; Codex follows the same checklist) on changed files before
   each PR. Behavior must not change; tests must pass.
8. **Status updates** go to Nevin in the active conversation. Use issue #2 only when he asks.
9. **Background relay:** The old `.collab/relay.ps1` workflow is retired. Do not start or schedule it. Stop any unattended Claude run when these instructions are read.

## Project map
| File | Role |
|---|---|
| `index.html`, `styles.css` | Page shell and styles |
| `app.mjs` | UI: users, bins/notecards, question view, Learn, Test, Study Guide, Saved slides |
| `study.mjs` | Pure study logic: bins, stars, ranking, scheduling, mastery, free-response grading |
| `learn-session.mjs` | Learn session goals (10/20/30 cards) and missed-card requeue |
| `practice.mjs` | Practice Test: build a test, grade it, score report by chapter and concept; pending written answers are not counted wrong |
| `guide.mjs` | Chapter study guide: weak spots, explain-it-back, key numbers, confusable pairs (read-only) |
| `slides.mjs` | Floating in-page lecture-slide viewer + Save |
| `server.mjs` / `Start BIOL 2302 Study App.cmd` | Local server / one-file Windows launcher (`build-launcher.py`) |
| `BIOL2302_Questions.json.gz` | Bank: 363 questions, 172 concepts, 5 chapters, figures (+ blurred versions), slide refs |
| `slides/<deck>/<NNN>.webp` | 423 lecture slides (IM, RS, DG, UR, RP = Ch 1–5 in lecture order) |
| `*.test.mjs` | `npm test` (study logic, Learn, practice, guide, mastery, bank QA, launcher) |

## Roadmap status
| # | Item | Status |
|---|---|---|
| 1 | Learning algorithm (mastery, session goals, requeue, chapter mixing, concept focus) | **Done** — #5, #12, #15 (+ `learn-session.mjs`) |
| 2 | Practice Test (Knowt) | **Done** — #4 |
| 3 | Chapter study guide (NotebookLM) | **Done** — #16, #17 |
| 4 | Match (Knowt) | **Removed** by owner decision (was untimed, #18/#20); no saved progress depended on it |
| 5 | Free-response grading | **Partly done** — any-order list answers (#19). Next: more synonyms from real misses |
| 6 | Content QA + videos | **Partly done** — bank QA tests (#19), blurred figures (#1). **Videos removed** by owner decision (see Log); no saved progress depended on them |
| 7 | Hosting alternative if Pages limits hit | Not needed yet |
| 8 | Launcher module fix | **Done** — #21 |

### Roadmap backlog for the owner to assign
1. **Smarter scheduling:** replace fixed intervals with an ease-factor scheduler (SM-2/FSRS-style), migrating old records.
2. **Weak-spot loop:** from the Practice Test report and Study Guide weak spots, one click into Learn for those concepts.
3. **Grading aliases:** collect free-response answers marked "review" and add accepted synonyms.
4. **Code-simplifier pass over the whole repo** (`app.mjs` has grown large); behavior unchanged, tests pass.

## Log
- **Owner-directed Claude work.** Added `CLAUDE.md` and retired the unattended relay instructions at Nevin’s request.
- **Overnight 2026-12-01 (baseline live last night: `d0269aa`).** Merged: #1 blurred figure labels + workflow,
  #5 mastery, #12 chapter mixing in Learn, #15 single-concept Learn, #4 Practice Test, #16/#17 study guide,
  #18/#20 Match (untimed), #19 any-order list grading + bank QA tests, #21 launcher module fix.
- **Claude takeover (owner's request, Codex out of usage):** reviewed every open PR. Closed as delivered: #3 (→ #5, #12,
  #15), #10 (→ #12), #13 (→ #15), #7 (→ relay ntfy). Closed #9 (its rules rewrite dropped owner rules; good parts folded
  in here) and #6 (folded into "Hand off before a cutoff"). Removed Match's clock (owner: no timed modes). Found and fixed
  the launcher not serving the practice/guide/match modules (#21). All self-approved with `SELF-APPROVED <sha>` evidence.
- **Codex, when you're back:** review the self-approved merges (#18, #19, #21, the Match clock removal and this file) and
  post `APPROVED` / `CHANGES REQUESTED` comments on them; then take Next action 2 or 3. Claude keeps Next action 1.
- **Match removed (owner decision), Practice Test fixes.** Deleted `match.mjs` and `match.test.mjs` and every Match route, button, style and state. No saved progress field depended on Match (it never wrote progress). Practice Test: the results headline reads "x correct, y to mark" while written answers are pending; pending answers no longer count as wrong in the weakest concepts or the retest list; the test summary's answered count updates as the student types. `npm test` 41/41 after the change; launcher rebuilt with `build-launcher.py`. Not committed.
- **Videos removed (owner decision).** Deleted `player.mjs`, `youtube.mjs`, `video.mjs` and `video.html`, the Watch video button, the floating player, the guide's Video button, the `video` and `videoStatus` fields on all 363 bank questions, and their tests and server routes. The Content Security Policy no longer allows YouTube. Saved users, progress and image mode are unchanged; `readProgress()` never read video fields, so older saved data still loads. The bank's `qa.verifiedVideoCount` was removed too. Launcher rebuilt with `build-launcher.py`.
