# BIOL 2302 Study App — handoff for ChatGPT (Dec 1, 2026)

Paste this whole file into the other chat. It is self-contained.

## Where things are
- Repo: https://github.com/nevinjosephtx/biol2302-study (branch `main`; every push rebuilds GitHub Pages)
- Live site: https://nevinjosephtx.github.io/biol2302-study/
- Local repo on Nevin's PC: `C:\Users\nevin\projects\biol2302-study`; work files (slide PNGs/text, OCR) in `C:\Users\nevin\projects\biol2302-work`
- Run tests: `npm test` (84 tests, all passing on `main`). After changing any runtime file, run `python build-launcher.py` to rebuild `Start BIOL 2302 Study App.cmd`, then commit both.

## Owner's rules (keep all)
- English only. Don't change question style or difficulty. No timed modes. No big UI redesigns.
- Never rename storage keys: `biol2302-study-users-v1`, `biol2302-study-progress-v1`, `biol2302-study-progress-v1:user:<id>`, `biol2302-study-image-mode`. `readProgress()` must keep accepting older saved data (it now migrates v1 → v2).
- Workflow: just execute; commit and push to `main` when a step is done and tested.
- **Figures:** blur ONLY text that gives away the answer — the answer itself, a paraphrase/abbreviation/number of it, a label matching a wrong choice (lets students eliminate), or text that is the answer to another question sharing the same figure or concept (before or after it). Never blur picture areas or the whole image. After the student answers (right or wrong) the figure crossfades (~0.4 s) from the blurred version to the original. If a figure needs no blurring it has no `redactedAssetId` and shows the original with no animation.

## Done and live on `main` today
1. Learn crash fixed (`opts` → `optionsMarkup`) + `smoke.test.mjs` that fails on calls to undeclared helpers.
2. Learn algorithm: no "Nothing is due" deadlock (soft-exclude fallback), requeue gap respected by practice-ahead/focus, "Answer again" replaces the attempt (no double count), new-card share (1 new per 3 reviews, daily target 15), SM-2 scheduler (ease 2.5, min 1.3, lapses → relearn step), check-in by `chapterId`, concept-focus runs keep missed cards until passed. Storage version 2 with migration. 30-day sim: all 363 first-passed by day 29 at 50 answers/day.
3. (Figures — see "In progress".)
4. Free-response grading: trailing periods, lists ("and", "+", "&", "ADEK"), plurals/irregulars, leading "In the", units/unicode (mmHg, %, HCO₃⁻), wrong order/pairs → incorrect. 0 of 1,089 distractors grade correct.
5. Match mode removed completely. Practice Test: "x correct, y to mark" headline; pending answers not counted wrong; live answered counter.
6. Content: UR13-Q3 key reworded ("More in urine, smaller fraction reabsorbed"), RS10-Q2 typo, RS36-Q3 explanation, IM02 slide refs include slide 9, IM43-Q1 → slide 85 (negative selection), placeholder captions replaced, RP21-Q1 locator. 103 short explanations rewritten from lecture slides (reviewed). UI: search resets on Switch user + "N in other bins" note, Pages loads `.gz` first, no save before a user is picked, Study Guide "Explain it back" has a Show answer button, clearer missed-question wording, "Slides may contain the answer" note before answering.
- Videos feature removed completely (owner decision): player/youtube/video files, buttons, CSP hosts, and `video`/`videoStatus`/`verifiedVideoCount` in the bank.
- Figure display: no whole-image blur; crossfade blurred → original after answering (`figure-fade.test.mjs`).

## In progress (not yet on `main`)
- **Figure blurring (plan step 3).** New scripts `tools/ocr.py` (RapidOCR + Tesseract, 3x upscale) and `tools/redact.py` were written in a separate worktree (not yet committed). Being rebuilt from ORIGINAL images using only confident OCR text boxes that match targets + ~310 hand-placed text-only boxes. Then: visual check of all 356 figure questions (readable giveaway? any picture area blurred?), fix rejects, replace `BIOL2302_Questions.json.gz` on `main`, rebuild launcher, push.
  - Known: the IM06-Q1/IM02 figure contains a "Notification Center" pop-up baked into the image (screenshot artifact) — needs a clean re-crop from the slide.
  - Figures that may not match their question (check against slides): RS21-Q2 (mRNA vaccine shows chest X-ray), RS30-Q1 (CPAP shows respiratory-center diagram), RS39-Q2 (CO₂ terms shows O₂ curve), IM38-Q2, RS14-Q1.

## Still to do after figures
- Step 8: re-test the live site in every mode (Browse, Learn, Test, Study Guide, Saved slides, figures), fix anything new.
- Owner asked for a short "why this is better than the ~2 a.m. Dec 1 version (commit `b10db55`)" summary.

## Minor open notes
- "cause"/"causes" still don't match in grading (goes to review, not wrong).
- `Start BIOL 2302 Study App.cmd` is ~55 MB (over GitHub's 50 MB recommendation; pushes still work).
- `/favicon.ico` 404 in the console (harmless).
- Old branch `claude/videos` still exists on GitHub (unused).
