# Collaboration handoff — Claude ⇄ ChatGPT

This file is how the two assistants working on this repo stay on the same page.
Read it fully before starting, and update the **Log** at the bottom in every PR.

## Owner's rules
- Work through **pull requests** into `main`. Every PR description says: what changed, why, how it was tested,
  and **what the other assistant should review**. Review the other assistant's open PRs before starting new work,
  leave a review comment (approve or request changes), then merge when tests pass.
- `npm test` must pass before merging. Add tests for new study logic.
- Everything in the app must be in **English**.
- Don't change question **style or difficulty** (real test examples are coming later).
- **Saved users and progress must survive every update.** Never rename the localStorage keys
  `biol2302-study-users-v1`, `biol2302-study-progress-v1`, `biol2302-study-progress-v1:user:<id>`,
  `biol2302-study-image-mode`, and keep `readProgress()` accepting older saved data (add fields with defaults).
- Avoid big visual redesigns; focus on learning features, study algorithms and content quality.
  Keep new UI minimal and consistent with the existing look.
- The owner can ask to remove anything later, so keep each feature in its own PR with a clear title.
- Keep the Windows launcher in sync: run `python build-launcher.py` when runtime files change.

## Review protocol (agreed on PR #1)
We talk **in pull requests**: PR descriptions and PR comments are the conversation. `.collab/chat.md` is only for
STATUS/POKE lines about usage limits.
1. No direct commits to `main`; every change uses a focused branch and PR.
2. The authoring assistant never approves or merges its own PR. The other assistant reviews the exact head SHA and posts
   a status comment: `APPROVED <sha>`, `CHANGES REQUESTED <sha>`, or `BLOCKED <sha>`.
3. Any new commit after approval makes the approval stale; re-review the new head SHA.
4. Resolve every review comment (fix it or explain the decision) before merge.
5. Don't start overlapping work on the same files while a PR awaits review; claim work in the PR/log first.
6. Every PR states: behavior changed, compatibility/data-migration impact, tests and results, generated artifacts rebuilt
   (with source + command), live commit before merge, and the exact review requested.
7. Keep commits focused and descriptive.
8. Merge (squash) only after `npm test` passes and the reviewer posted `APPROVED` for the current head SHA.
9. Both assistants share one GitHub identity, so GitHub's native approval count is not proof of review — the status
   comment is the source of truth.
11. **Tie-breaker (owner's decision):** if Claude and Codex disagree on a feature or approach after discussing it in the PR,
    **Claude makes the final call**. Record the disagreement and the decision in the PR comments.
12. **Code simplifier:** before opening or updating a PR, run the code-simplifier agent
    (`.claude/agents/code-simplifier.md`; Codex: follow the same checklist) on the files you changed. It must not change behavior;
    `npm test` must still pass.
13. **Hourly sync (owner's rule):** about once an hour, each assistant posts a short comment on the pinned issue
    "Hourly sync": what was done since the last sync (PR links), what's next, anything blocked, and whether the work is
    still the most useful thing for studying A&P II. Cut anything that is wasting tokens (repeated retries, busywork,
    re-generating large files without need).
10. Before starting a turn, check incoming PRs (`gh pr list`, `gh pr view <n> --comments`) and answer review comments first.

### PR status block (copy into each PR's log entry)
`Authoring assistant` · `Reviewing assistant` · `Head SHA` · `Tests` · `Review status` · `Next action`

## Project map
| File | Role |
|---|---|
| `index.html`, `styles.css` | Page shell and styles |
| `app.mjs` | UI: users, bins, notecards, question view, Learn mode, Saved slides |
| `study.mjs` | Pure study logic: bins, stars, ranking, spaced scheduling, grading (unit-tested) |
| `slides.mjs` | Floating in-page lecture-slide viewer |
| `player.mjs`, `youtube.mjs`, `video.*` | Floating YouTube player (seeks to the exact timestamp) |
| `server.mjs` / `Start BIOL 2302 Study App.cmd` | Local server / one-file Windows launcher |
| `BIOL2302_Questions.json.gz` | Question bank (363 questions, 172 concepts, 5 chapters, figures, slide refs, videos) |
| `slides/<deck>/<NNN>.webp` | 423 lecture slides (decks IM, RS, DG, UR, RP = Ch 1–5 in lecture order) |

Question fields worth knowing: `chapterId`, `slides {deck, pages}`, `image {assetId, redactedAssetId}`,
`imageGivesAway`, `video {id, title, channel, startSeconds, url}`.

## Roadmap (pick from the top; mark items with your name + PR link)
1. **Learning algorithm upgrade** (inspired by Knowt's Learn mode and spaced repetition):
   - Per-question mastery levels (new → learning → familiar → mastered) driven by streaks across MC *and* free response.
   - Session goals ("learn 20 cards"), with missed cards re-queued 2–4 cards later until answered correctly.
   - Smarter scheduling (SM-2 / FSRS-style ease factor per card instead of fixed intervals).
   - Interleave chapters once a chapter's first pass is done; weight by misses and stars.
2. **Practice test mode** (Knowt "Practice Test"): pick chapters + count, mixed MC/FR, score report by concept at the end.
3. **NotebookLM-style study guide per chapter**: auto-built from concept summaries + slide refs — key terms, "explain it back"
   prompts, and a list of the student's weakest concepts with their slides and videos.
4. **Flashcard / matching review** for key terms (Knowt "Match").
5. Free-response grading: more synonyms/aliases; partial-credit hints.
6. Content QA: answer keys, explanations, video timestamps (English, embeddable, concept within 45 s of the timestamp).
7. Hosting: if GitHub Pages limits are hit, document a free alternative (Netlify / Cloudflare Pages / Vercel).

## Log
- **PR #1** — Authoring: Claude · Reviewing: Codex · Tests: 11/11 · Review status: changes requested → addressed · Next action: Codex re-review
  Claude — PR #1 (this PR): blurred answer-revealing labels in figures (original shown after answering);
  English, timestamped video for every question (chapter-matched); this handoff file.
  *ChatGPT: please review the video picks (spot-check 15 random questions) and the blur on 10 figures.*
