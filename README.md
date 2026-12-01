# BIOL 2302 Study

A local study app for the Immune, Respiratory, Urinary, Digestive, and Reproductive units. The repository includes the complete bank of 363 practice questions and their embedded figures. Each question has a multiple-choice version and a free-response version.

## Start on Windows

**[Download the Windows launcher](https://github.com/nevinjosephtx/biol2302-study/raw/refs/heads/main/Start%20BIOL%202302%20Study%20App.cmd)**

When the download finishes, double-click **Start BIOL 2302 Study App.cmd**. The file contains the complete app and question bank. You can keep it in Downloads or move it to your desktop.

If you prefer the full repository, [download the latest ZIP](https://github.com/nevinjosephtx/biol2302-study/archive/refs/heads/main.zip) and double-click **Start BIOL 2302 Study App.cmd** inside it in Windows File Explorer. Replace any earlier copy named **Start Study App.cmd** with the new launcher.

The launcher opens [http://127.0.0.1:4173](http://127.0.0.1:4173), using Chrome when installed. Keep the launcher window open while studying, and close it when finished. The launcher uses Windows PowerShell, so it requires no additional packages or administrator setup.

Your bins and Learn progress survive closing the browser or launcher. Relaunch with the same browser profile to continue. Clearing site data for the local address clears its saved progress.

On macOS or Linux, install [Node.js 20 or newer](https://nodejs.org/en/download), run `npm start`, and open the printed address. The same command is available on Windows as `npm.cmd start` if you prefer using Node.

## Study controls

- **Default, Correct, Incorrect** are always accessible in the sidebar. Checking an answer moves the card and keeps its feedback visible. **Change to correct** or **Change to incorrect** updates the result without counting another attempt.
- **Free response** checks the model answer and recognized equivalents. When the wording needs judgment, compare it with the supplied model and mark the result yourself.
- **Picture-in-Picture** is available before you answer in desktop Chrome. It opens the timestamped video in Chrome's movable, always-on-top window. Chrome's top bar lets you return to the study tab. Browsers without native support use a draggable player inside the page. Click a lecture figure to enlarge it.
- Questions and progress work offline on the local server. Videos need internet access and the uploader's permission for embedded playback. If playback fails, use Retry or copy the address.
- Different browser profiles and local addresses have separate saved progress.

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

The Windows launcher includes the runtime files and question bank. After changing them, use `python build-launcher.py` to refresh the launcher. The question bank is also available as `BIOL2302_Questions.json.gz` for the Node version.
