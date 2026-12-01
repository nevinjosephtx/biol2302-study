# BIOL 2302 Study

A local study app for the Immune, Respiratory, Urinary, Digestive, and Reproductive units. The repository includes the complete bank of 363 practice questions and their embedded figures. Each question has a multiple-choice version and a free-response version.

## Start on Windows

1. Install [Node.js 20 or newer](https://nodejs.org/en/download) if needed.
2. Extract the ZIP. Open the `biol2302-study` folder in a terminal.
3. Run:

   ```powershell
   npm.cmd start
   ```

4. Open [http://127.0.0.1:4173](http://127.0.0.1:4173). Keep the terminal open while you study. Use **Ctrl+C** to stop the server.

On macOS or Linux, use `npm start`. There are no package dependencies to install. If port 4173 is in use on Windows, run `$env:PORT = '4174'` and then `npm.cmd start`. Use the address printed by the server. Choose the same address each time to see your saved progress.

## Study controls

- **Default, Correct, Incorrect** are always accessible in the sidebar. Checking an answer moves the card and keeps its feedback visible. **Change to correct** or **Change to incorrect** updates the result without counting another attempt.
- **Free response** checks the model answer and recognized equivalents. When the wording needs judgment, compare it with the supplied model and mark the result yourself.
- **Picture-in-Picture** is available before you answer in desktop Chrome. It opens the timestamped video in Chrome's movable, always-on-top window. Chrome's top bar lets you return to the study tab. Browsers without native support use a draggable player inside the page. Click a lecture figure to enlarge it.
- Questions and progress work offline on the local server. Videos need internet access and the uploader's permission for embedded playback. If playback fails, use Retry or copy the address.
- The browser saves progress for this local address. Different browser profiles or ports have separate progress.

## Learn mode

Choose Learn with **All units** for a first pass through the course, or choose a unit to focus on. Mixed format starts with recognition and gives you free-response practice as you progress. The format selector lets you choose either format on any question.

Missed cards become eligible again after three intervening attempts. A first correct answer becomes eligible after six intervening attempts. Review after a second consecutive correct answer is scheduled a day later. A card becomes mastered after three consecutive correct answers, including at least one free-response success, and stays in the longer-term review queue. **Practice ahead** is available when the queue has no eligible card.

At the end of the first Learn pass through each unit, choose the concepts you need the most help with. The check-in shows topics with more misses first. Your selections move earlier in upcoming reviews, including reviews from a unit you have just finished.

The study routine adapts the mixed practice, corrections, and spaced review described in [Knowt Learn](https://help.knowt.com/en/articles/10714631-how-do-i-use-learn-mode) and [Knowt Spaced Repetition](https://help.knowt.com/en/articles/10714645-how-do-i-use-spaced-repetition-mode), plus the answer feedback and missed-card review described in [Google's NotebookLM study controls](https://support.google.com/gemininotebook/answer/16958963?hl=en).

## Create a private GitHub repository

The question file includes course lecture figures. Keep the repository private unless you have permission to share those materials. Run these commands from the extracted `biol2302-study` folder with Git and GitHub CLI installed.

```powershell
gh auth login --hostname github.com --web
git init -b main
git add .
git commit -m "Add BIOL 2302 local study app"
gh repo create biol2302-study --private --source=. --remote=origin --push
```

You can then use **Code → Download ZIP** on GitHub or clone the private repository while signed in.

```powershell
gh repo clone YOUR-GITHUB-USERNAME/biol2302-study
cd biol2302-study
npm.cmd start
```

## Run the checks

```powershell
npm.cmd test
```

The app loads `BIOL2302_Questions.json` directly. Schema version 1 contains units, concepts, questions, verified video references, and an image catalog keyed by asset ID.
