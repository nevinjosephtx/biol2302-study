# BIOL 2302 study app — plan for the next session

Paste this whole file into a new Claude Code chat (or tell it: "Read NEXT-SESSION-PLAN.md in
C:\Users\nevin\projects\biol2302-study and execute it"). It is self-contained.

## Where everything is
| What | Location |
|---|---|
| GitHub repo | https://github.com/nevinjosephtx/biol2302-study (public) |
| Live site (GitHub Pages, rebuilds on every push to `main`) | https://nevinjosephtx.github.io/biol2302-study/ |
| Local repo | `C:\Users\nevin\projects\biol2302-study` |
| Work files (not in git): slide PNGs + slide text, OCR word boxes, scratch | `C:\Users\nevin\projects\biol2302-work` (`png\<deck>\NNN.png`, `png\<deck>.json`, `ocrboxes.json`) |
| Lecture decks (source of the slides) | `C:\Users\nevin\Downloads\AP II *.pptx` (Immune, Respiratory, Digestive, Urinary, Reproductive) |
| Build scripts (now in the repo) | `tools\` — `export.ps1` (decks → PNG + text), `towebp.py`, `ocrboxes.ps1` (Windows OCR with word boxes), `enrich.py` (slide refs, chapters), `redact.py` (blur answer words), `apply-videos.py` (write videos into the bank) |
| Collaboration files | `HANDOFF.md` (rules/map/roadmap), `.collab\relay.ps1` (Claude⇄Codex relay, currently STOPPED), ntfy topic in `.collab\ntfy-topic.txt` |

Key app files: `app.mjs` (UI), `study.mjs` (bins, stars, scheduling, mastery, grading), `learn-session.mjs`,
`practice.mjs` (Test), `guide.mjs` (Study Guide), `match.mjs`, `slides.mjs` (slide viewer), `player.mjs`/`youtube.mjs`
(video mini-player), `server.mjs`, `build-launcher.py` → `Start BIOL 2302 Study App.cmd`, bank `BIOL2302_Questions.json.gz`.
Run `npm test` (43 tests on `main`). Rebuild the launcher with `python build-launcher.py` whenever runtime files change.

## Owner's rules (keep all of these)
- Everything in English. Don't change question style or difficulty (real test examples are coming later). No timed modes.
- Saved users and progress must survive every update: never rename `biol2302-study-users-v1`,
  `biol2302-study-progress-v1`, `biol2302-study-progress-v1:user:<id>`, `biol2302-study-image-mode`; keep
  `readProgress()` accepting older saved data.
- No big UI redesigns; only the controls a fix needs.
- **Workflow: just execute.** No PR ceremony needed — commit and push to `main` when a step is done and tested.
- **How the work is done (owner's instruction):** the main chat runs as an **orchestrator on Opus at medium effort**.
  It does not do the changes itself — it splits every step below into small, independent tasks and hands them to
  **swarms of Haiku agents** (Agent tool, `model: "haiku"`), running several in parallel. Haiku agents make the code and
  content changes AND do all the checking/testing; the orchestrator plans, assigns, reviews their diffs, resolves
  conflicts, runs `npm test`, and pushes.
  - Give each Haiku agent: the exact files it may touch (no two agents on the same file at once), the goal, the tests to
    add, and "report the diff summary + test results; don't commit or push" — the orchestrator commits.
  - Use separate Haiku agents to verify the work of the agents that made the change (never self-check).
  - Browser agents create their own tab (`tabs_create`), never touch other tabs, and never run broad `taskkill`.
- Give the owner a plan before executing new feature work; this file IS the approved plan for the items below.

## Current state (end of last session)
- `main` @ `26de6f7`. Features live: bins + stars + "Starred + Incorrect" ranking + notecards, users, slide viewer +
  Saved slides, picture modes + blurred figure labels (137 questions), Learn (goals, requeue, mastery, chapter mix,
  concept focus), Practice Test, Chapter Study Guide, Match (untimed — to be REMOVED in step 5), any-order list grading, bank QA tests.
- **Learn mode is broken on the live site** (crash, see step 1).
- Branch `claude/videos` (pushed): `watchUrl` always adds `&t=Ns`; tests requiring a timestamped English video for every
  question (they fail until step 7 is done); `tools\`.
- Video picks found so far live in the **built-in browser's storage for youtube.com** (same Claude desktop app):
  - `localStorage.__vres` — first pass, all 363 picks, but known bad ones (e.g. DG19-Q3 Portuguese video, IM26 lipids).
  - `localStorage.__vres2` — stricter pass, ~123 good picks before it was stopped at 266/363 (143 had no match).
  Format: `{qid: {v: videoId, t: startSeconds, s: score, how, ch: chapterTitle, title, channel}}`.
  Read them with the browser `javascript_tool` on a youtube.com tab. If lost, re-run the method in step 7.
- Codex (ChatGPT) collaboration is paused; the relay is stopped. Not needed for this plan.

## The plan — do in this order, test each step, push to `main`

### 1. Fix the Learn crash (critical, 5 minutes)
- `app.mjs` line ~293: `${opts([...])}` → `${optionsMarkup([...])}` (the helper is `optionsMarkup`, line ~239).
- Add a smoke test (Node + a tiny DOM stub, or a Haiku browser agent) that opens every mode: Browse, Learn, Test,
  Study Guide, Saved slides — so a missing-name crash can't ship again.
- Verify on the live site after Pages rebuilds (Learn opens, no console errors).

### 2. Learn algorithm fixes (worst-rated feature: reliability 2/10, usefulness 4/10)
Bugs found by the Learn tester:
- **Deadlock:** "Nothing is due" while a missed card waits for its 3-answer gap (gap only advances on answers).
  Fix: if the only waiting cards are blocked by the answer gap, serve them anyway (or count gap in time + answers).
- **Practice ahead / concept focus bypass the requeue gap** (rank 4 ignores `readyAfterTurn`). Respect the gap.
- **"Answer again" counts as a new attempt** (turn +2, budget −2, streak +1 with no spacing → instant mastery).
  Fix: "Answer again" replaces the attempt (like the override does), never adds a streak.
- **New material starves:** due reviews always outrank first-pass cards; 30-day sim at 75% accuracy only first-passed
  45/363. Fix: guarantee a share of new cards per session (e.g. 1 new per 2–3 reviews, a daily new-card target).
- **Scheduling:** replace fixed intervals (0,1,3,6,12,24,30 d) with an ease-factor scheduler (SM-2 style: per-card ease,
  lapses use a short relearn step instead of resetting to 0). Migrate old records with defaults.
- Minor: chapter bar shows accuracy not progress (show answered/total for the bar, keep accuracy as text); check-in
  fires on `unitId` while INT cards belong to a chapter — use `chapterId`; "No more cards" never shows for multi-card concepts.
- Tests: deterministic 30-day simulations (all 363 first-passed within N days at 75% accuracy, no deadlock, no
  double-count), plus old-progress fixtures.

### 3. Figures: blur every answer-revealing label (owner decision: BLUR, then show the original after answering)
- Only 137/356 figures have a blurred version; testers saw answers readable before answering (IM01-Q1 "Mast cells",
  IM10-Q1 "Antigenic determinants"). `imageGivesAway` is false for all.
- Find out why `tools\redact.py` missed them (e.g. IM01-Q1 key "mast" should match OCR "Mast cells": check
  `ocrboxes.json` has words for that asset, the stop-word/length filters, and that answer keys with 4-letter words match).
- Re-run blurring on **all** figures: blur words that match the correct answer AND words that match the other choices
  (so the blur can't be used to guess). Short label lines → blur the whole label. Keep blur subtle (Gaussian over the
  text box only).
- Then send **Haiku agents** over every figure in batches (they can view images): for each question, look at the
  blurred image + the question + answer and report any label that still reveals the answer. Fix flagged ones (manual
  boxes if OCR missed them) and re-check until clean.
- 15 questions explicitly need the figure ("shown", "table", "diagram"…): prioritize these and check them by eye.
- Reference slides can also show the answer before answering: before the question is answered, open the viewer on a
  slide whose text doesn't contain the answer, or show a "slides may contain the answer" note on the Reference button.
- Original (unblurred) image always appears after answering, right or wrong.

### 4. Free-response grading (5/10)
From the content tester (`gradeWritten` / `normalize` in `study.mjs`):
- Bug: trailing period after `)` leaves a trailing space → "Glossopharyngeal (IX)." goes to review (32 answers).
  Fix: strip the final period before trimming.
- Lists: strip "and" in the plain path; treat "+" and "&" as list separators ("glucose and galactose" = "glucose + galactose");
  "A D E K"/"ADEK" for vitamin lists.
- Singular/plural ("mast cells" vs "mast cell", "uterine tubes", "mitochondrion"), leading phrases ("In the thymus" →
  "thymus"), units/abbreviations ("759 mmHg", "85 percent", "HCO₃⁻" unicode vs "HCO3-", "RV", "CA").
- Wrong ordered sequences and wrong pairs should grade incorrect, not "review", when they clearly contradict the key.
- Add every tester example as a test; keep 0 false positives (all 1,089 distractors must stay not-correct).

### 5. Remove the Match feature completely (owner decision) + Practice Test fixes
- **Remove Match:** delete `match.mjs` and `match.test.mjs`; remove the Match button/mode, `renderMatch`,
  `newMatchRound`, `pickMatchTile`, `matchResultMarkup`, `view.match*` state and the `match.mjs` import from `app.mjs`;
  remove Match styles from `styles.css`, the route from `server.mjs`, the entry in `build-launcher.py`; update
  `HANDOFF.md` (roadmap/project map) and any tests that reference Match. Match never wrote saved progress, so no data
  migration is needed — but confirm no saved field depends on it. Rebuild the launcher; `launcher.test.mjs` must pass.
- Practice Test: headline should say "x correct, y to mark" while written answers are pending, and "Weakest concepts"
  must not count pending answers as wrong. Fix the header counter lagging by one.

### 6. Content and small bugs
- Verify against the lecture slides, then fix: **UR08-Q2** key "Collecting tubule" (likely "Connecting tubule"),
  **UR13-Q3** "less reabsorption" wording (absolute reabsorption rises with GFR; fraction falls), **RS10-Q2** "Less air
  force" typo, **RS36-Q3** one-word explanation.
- ~103 explanations are under 45 characters: expand them from the slide text (`biol2302-work\png\<deck>.json`) —
  1–3 sentences, same facts, no new difficulty. Use Haiku agents to draft, you review.
- Wrong reference slides: **IM02-Q1..Q4** should include slide 9 (Table 22.1); **IM43-Q1** slide 84 vs negative selection
  — find the right slide; re-run a check of every question's slide refs vs its figure slide (figure asset id contains
  `<deck>_s<N>`).
- Placeholder text shown to students: IM43-Q1 "Optional — appears in deck figures only.", RS35-Q1 "No lecture figure
  for this topic." — hide these captions/locators in the UI or replace with a real reference.
- RP21-Q1 source locator; search box keeps text and stays bin-scoped after "Switch user" (reset `view.search`, and when a
  search finds matches in other bins say so); `questions.json` 404 noise on Pages (try the .gz first when not on localhost);
  2 non-breaking spaces in the bank.
- Study Guide: "Explain it back" should hide the model answer until the student types/thinks first (reveal button);
  fix the title typo "Ice, acute vs chronic inflammation"; clearer wording than "1 wrong last time · 1 past miss".
- "Progress could not be saved" banner flashed once before choosing a user — don't save before a user is picked.

### 7. Videos (owner's top content priority)
Rule: every question links an **English** YouTube video, embeddable, with a timestamp where the concept is explained
**within 45 s**; no link without `&t=Ns`.
Method that works (no API key; TubeAlfred has ~49 credits and its transcript endpoint was bot-blocked):
1. In the built-in browser on a youtube.com tab, `fetch('/results?search_query=…')` and parse `ytInitialData`
   `videoRenderer`s; for candidates `fetch('/watch?v=ID')` and parse chapters (`chapterRenderer`,
   `macroMarkersListItemRenderer` → start seconds + title) and caption tracks (`ytInitialPlayerResponse`).
2. English = an **ASR** caption track exists and is `en*`; reject titles with Spanish/Portuguese words.
3. Relevance = the video's title/chapters contain ≥2 distinctive words from the concept summary; pick the chapter whose
   title best matches the question's answer/title words (answer word = 3 pts, title word = 2 pts, need ≥3). The chapter
   start is the timestamp. Short clips ≤75 s with a strong title match may use `t=0`.
4. Queries: `<concept title> <domain>` and `<question title> <answer> <domain>` with domain =
   immunology / respiratory physiology / digestive system physiology / renal physiology kidney / reproductive physiology.
5. The strict pass was too strict (143/266 no match): for questions without a strict match, fall back to the best
   `__vres` pick **only if** a Haiku agent confirms it, else search with more queries (synonyms, the concept summary,
   "Crash Course"/"Ninja Nerd"/"Osmosis"/"Khan Academy" + topic). JS tool calls time out at 45 s — run the loop in the
   page in the background (`window.__job = (async()=>{…})()`) and poll.
6. **Haiku agents verify every pick** in batches: English? on-topic for THIS question? Would the chapter start explain it
   within 45 s? They return only rejects; re-search those.
7. Export picks to `videos.json` (`{"q": {qid: [id, t, score, how, chapter]}, "v": {id: [title, channel, len]}}`),
   run `python tools\apply-videos.py BIOL2302_Questions.json.gz videos.json` on branch `claude/videos`, `npm test`
   (tests require a video for all 363), rebuild the launcher, merge to `main`, push.

### 8. Re-test
Re-run the five Haiku testers (bins/users, Learn, Practice Test, guide/slides/pictures, content/grading) on the live site
after the fixes; fix anything new; then give the owner a short before/after summary.
