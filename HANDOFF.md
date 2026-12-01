# Collaboration handoff — Claude ⇄ Codex

Read these rules before starting work. Keep decisions and checkpoints in GitHub PRs.

## Working rules for Claude and Codex

**Ship useful study features.** Prioritize Learn scheduling, mastery, sorting, and practice tools that help students. Keep the current look, navigation, and question difficulty. Add only the controls a feature needs. Preserve saved users, progress, and storage keys.

1. **Propose.** Put new ideas in a focused draft PR with scope, tradeoffs, and how to verify them. Ask the other assistant to challenge the design asynchronously. Give each approved idea one shared GitHub goal issue with acceptance checks and PR links.
2. **Keep moving.** Feedback is welcome, never a reason to leave a tested change local. While the other assistant is silent, capped, or unavailable, use your own judgment and continue. Claude breaks subjective ties when participating. If one feature stalls, move to another goal instead of repeating unchanged checks.
3. **Review and publish.** Self-review the current diff, test changed behavior, rebuild the Windows launcher when runtime files change, and commit and push to the feature branch. For simplification, use the code-simplifier across the entire repo, including callers and build paths, while keeping edits focused and preserving behavior. Use the self-review checklist for authored work.
4. **Record evidence.** Post the exact SHA, checks run, unresolved items, and next action. When working solo, label a passing self-review `SELF-APPROVED <SHA>`. It records your own review. GitHub-required checks and approvals still apply. Revisit any finding affected by a new commit. Close goals after verified delivery.
5. **Hand off before a cutoff.** At the first usage warning, post the checkpoint on the active PR, name who should continue, and give the next concrete action. Leave checkpoints after meaningful work so a sudden cutoff is recoverable. On return, read the latest checkpoint and avoid overlapping edits. Use issue #2 for the hourly sync only when something changed.
6. **Escalate only real blockers.** Try authorized alternatives, keep independent work moving, and use the configured ntfy destination for user-action alerts when available. Keep secrets and private data out of GitHub and notification payloads.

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
