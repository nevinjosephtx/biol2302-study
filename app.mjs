import {
  BINS, availableUnit, binOf, binFor, chapterStats, compareFlagged, levelCounts, masteryLevel, gradeWritten, isSaved, isStarred,
  missesOf, nextCheckIn, nextLearn, overrideAnswer, readProgress, recordAnswer, retractAnswer, saveCheckIn,
  archiveQuestion, isArchived, restoreQuestion,
  toggleSaved, toggleStar, unitTopicStats,
} from './study.mjs?v=decks-1';
import { TEST_SIZES, answeredCount, buildTest, countsTowardProgress, gradeItem, testHeadline, testReport, weakestConcepts } from './practice.mjs?v=decks-1';
import { startLearnSession, learnSessionStatus, recordLearnSessionAnswer, correctLearnSessionAnswer, retractLearnSessionAnswer, shouldDeferLearnQuestion } from './learn-session.mjs?v=decks-1';
import { openVideo } from './player.mjs?v=decks-1';
import { openSlides, refreshSlides, slideUrl } from './slides.mjs?v=decks-1';
import {
  STATUS_LABELS, LOCAL_HOSTNAMES, chapterGuide, displayText, figureAssetId, noMatchNote, parseBankBytes,
  practiceQuestionId, questionMatchesSearch, weakDetail,
} from './guide.mjs?v=decks-1';
import { CONTINUE_USER_KEY, DECKS, DECK_STORAGE_KEY, allowsWritten, deckInfo, formatFor, matchResult, pickDeck, progressKey } from './decks.mjs?v=decks-1';
import { withOriginalVideos } from './video-references.mjs?v=decks-1';

const $ = selector => document.querySelector(selector);
const $all = selector => [...document.querySelectorAll(selector)];
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[ch]);
// Progress is stored per user, in this browser, on this computer (localStorage).
// It survives refreshes and restarts and is only changed by answering/overriding.
const legacyKey = 'biol2302-study-progress-v1';
const usersKey = 'biol2302-study-users-v1';
// Deck v1 keeps its original progress key names; the other deck uses progressKey (decks.mjs).
const userStoreKey = id => legacyKey + ':user:' + id;
const progressKeyFor = user => (deck?.key === 'v1' ? userStoreKey(user.id) : progressKey(deck, user.id));
let deck = null;
let storeKey = null;
let currentUser = null;
let learnSession = null;
let learnConcept = null;
const binLabels = { default:'Default', correct:'Correct', flagged:'Starred + Incorrect' };
const CARD_BINS = new Set(['correct','flagged']);
const imageModeKey = 'biol2302-study-image-mode';
const IMAGE_MODES = [['off','No images'],['reveal','Reveal on tap'],['on','Images on']];
const view = {
  mode:'browse', bin:'default', filter:'', search:'', learnUnit:'',
  learnFormat:'mixed', browseFormat:'mc', format:'mc', question:null, response:null,
  choice:null, writing:'', checkIn:null, savedView:false, archivedView:false, guideChapter:null, revealed:false,
  // Practice test in progress (kept in memory until finished or a new test is started).
  test:null, testSetup:{ chapters:[], count:20, format:'mixed' },
  // Match-question picks for the question on screen: { rowId: optionId }.
  picks:{},
};
let data;
let byId;
let units;
let chapters;
let progress;
let imageMode = 'reveal';
try {
  const savedMode = localStorage.getItem(imageModeKey);
  if (IMAGE_MODES.some(([key]) => key === savedMode)) imageMode = savedMode;
} catch { /* keep the default */ }

const chapterOf = q => chapters.get(q.chapterId ?? q.unitId);
const lectureOrder = (a, b) => chapterOf(a).number - chapterOf(b).number
  || (a.slides?.pages[0] ?? 0) - (b.slides?.pages[0] ?? 0) || a.number - b.number;
const problemName = q => q.title.replace(/\s*\([^)]*\)\s*$/, '');
const redMark = id => missesOf(progress, id) > 2;
const missBadge = id => {
  const n = missesOf(progress, id);
  return n ? `<span class="miss-badge${n > 2 ? ' hot' : ''}" title="Answered wrong ${n} time${n === 1 ? '' : 's'}">✗${n}${n > 2 ? ' 🔴' : ''}</span>` : '';
};
const savedName = q => {
  const c = chapterOf(q);
  const n = missesOf(progress, q.id);
  return `${c.name} – ${problemName(q)} – Ch ${c.number} – ✗${n}${n > 2 ? ' 🔴' : ''}`;
};

function save() {
  // Nothing is written until a user has been picked, so no banner can show before that.
  if (!storeKey || !currentUser) return;
  try {
    localStorage.setItem(storeKey, JSON.stringify(progress));
  } catch {
    $('#storage-warning').hidden = false;
  }
}

function activeData() {
  const questions = data.questions.filter(q => !isArchived(progress, q.id));
  const unitIds = new Set(questions.map(q => q.unitId));
  const conceptIds = new Set(questions.map(q => q.conceptId));
  return {
    ...data,
    units: data.units.filter(unit => unitIds.has(unit.id)),
    concepts: data.concepts.filter(concept => conceptIds.has(concept.id)),
    questions,
  };
}

function browseList() {
  const list = data.questions.filter(q => !isArchived(progress, q.id) && binFor(progress, q.id) === view.bin
    && (!view.filter || q.chapterId === view.filter)
    && questionMatchesSearch(q, view.search));
  return list.sort(view.bin === 'flagged' ? (a, b) => compareFlagged(progress, a, b) : lectureOrder);
}

function openQuestionSlides(q, trigger) {
  const c = chapterOf(q);
  openSlides({
    deck: q.slides.deck, slideCount: chapters.get(q.slides.deck).slideCount, chapterName: c.name,
    title: `Ch ${c.number} · ${c.name} · ${problemName(q)}`, start: q.slides.pages[0], trigger,
    savePages: q.slides.pages,
    isSaved: () => isSaved(progress, q.id),
    onSave: () => { toggleSaved(progress, q); save(); renderRail(); if (view.savedView) renderSaved(); },
  });
}

function openSavedSlides(item, trigger) {
  const q = byId.get(item.id);
  const c = chapters.get(item.deck);
  openSlides({
    deck: item.deck, slideCount: c.slideCount, chapterName: c.name, title: q ? savedName(q) : c.name,
    pages: item.pages, trigger,
  });
}

// Deck questions can say which answer formats they allow (answerModes). tf and match questions are choice-only.
const hasPicture = q => Boolean(q.image?.assetId);
const pictureRequired = q => hasPicture(q) && Boolean(q.image.required);
const isChoiceOnly = q => q?.kind === 'tf' || q?.kind === 'match';
const questionFormat = (q, wanted) => (isChoiceOnly(q) ? 'mc' : formatFor(q, wanted));
const canWrite = q => !isChoiceOnly(q) && allowsWritten(q);
// A typed answer is text; a match answer is an object of row picks.
const hasAnswer = answer => typeof answer === 'string'
  ? answer.trim() !== '' : Boolean(answer) && Object.values(answer).some(Boolean);
const blankAnswer = q => (q?.kind === 'match' ? {} : '');

function initQuestion(question) {
  view.question = question;
  view.revealed = false;
  view.response = null;
  view.choice = null;
  view.writing = '';
  view.picks = {};
  if (view.mode === 'browse') {
    view.format = questionFormat(question, view.browseFormat);
  } else if (view.learnFormat !== 'mixed') {
    view.format = questionFormat(question, view.learnFormat);
  } else {
    const record = question && progress.records[question.id];
    view.format = questionFormat(question, record?.correctCount > 0 || (record?.attempts ?? 0) >= 2 ? 'fr' : 'mc');
  }
}

function openBrowse(question = null) {
  learnConcept = null;
  view.mode = 'browse';
  view.checkIn = null;
  view.savedView = false;
  view.archivedView = false;
  view.guideChapter = null;
  if (question) view.bin = binFor(progress, question.id);
  // Correct and Starred + Incorrect open as a grid of notecards; Default opens the first question.
  initQuestion(question ?? (CARD_BINS.has(view.bin) ? null : browseList()[0] ?? null));
  render();
}

function openSaved() {
  learnConcept = null;
  view.mode = 'browse';
  view.savedView = true;
  view.archivedView = false;
  view.guideChapter = null;
  view.question = null;
  render();
}

function openArchived() {
  learnConcept = null;
  view.mode = 'browse';
  view.savedView = false;
  view.archivedView = true;
  view.guideChapter = null;
  view.checkIn = null;
  view.question = null;
  render();
}

// The study guide opens on the filtered chapter, else the chapter Learn is on, else Ch 1.
function openGuide(chapterId = view.filter || availableUnit(data, progress) || data.chapters[0].id) {
  view.mode = 'browse';
  view.savedView = false;
  view.archivedView = false;
  view.checkIn = null;
  view.guideChapter = chapters.has(chapterId) ? chapterId : data.chapters[0].id;
  view.question = null;
  render();
}

// Concept practice ends once every card of the concept has been answered correctly in this run;
// a missed card stays in the run and comes back after its requeue gap.
function markConceptPass(id, correct) {
  if (!learnConcept?.passed || correct === null) return;
  if (correct) learnConcept.passed.add(id);
  else learnConcept.passed.delete(id);
}

function openLearn({ exclude = null, ahead = false } = {}) {
  view.mode = 'learn';
  view.savedView = false;
  view.archivedView = false;
  view.guideChapter = null;
  const finished = learnSession && learnSessionStatus(learnSession) !== 'active';
  view.checkIn = finished || learnConcept ? null : nextCheckIn(activeData(), progress);
  const question = finished || view.checkIn ? null : nextLearn(activeData(), progress, {
    exclude, skip: [...(learnConcept?.passed ?? [])], ahead: ahead || Boolean(learnConcept), unitId: view.learnUnit || null,
    conceptId: learnConcept?.id,
    shouldDefer: learnSession ? id => shouldDeferLearnQuestion(learnSession, id) : null,
  });
  initQuestion(question);
  render();
}

function renderRail() {
  const counts = { default:0, correct:0, flagged:0 };
  const active = activeData();
  active.questions.forEach(q => counts[binFor(progress,q.id)]++);
  const archivedCount = data.questions.length - active.questions.length;
  const inBins = view.mode === 'browse' && !view.savedView && !view.archivedView && !view.guideChapter;
  $('#bin-buttons').innerHTML = BINS.map(bin => `
    <button type="button" class="bin ${inBins && view.bin === bin ? 'active' : ''}"
      aria-pressed="${inBins && view.bin === bin}" data-bin="${bin}">
      <span>${binLabels[bin]}</span><span>${counts[bin]}</span>
    </button>`).join('') + `
    <button type="button" class="bin saved-bin ${view.savedView ? 'active' : ''}" aria-pressed="${view.savedView}" id="open-saved">
      <span>Saved slides</span><span>${progress.saved.length}</span>
    </button>
    <button type="button" class="bin saved-bin ${view.archivedView ? 'active' : ''}" aria-pressed="${view.archivedView}" id="open-archived">
      <span>Removed questions</span><span>${archivedCount}</span>
    </button>
    <button type="button" class="bin ${view.guideChapter ? 'active' : ''}" aria-pressed="${Boolean(view.guideChapter)}" id="open-guide">
      <span>Chapter study guide</span><span aria-hidden="true">📘</span>
    </button>`;
  $all('[data-bin]').forEach(button => button.addEventListener('click', () => {
    view.bin = button.dataset.bin;
    openBrowse();
    $(`[data-bin="${view.bin}"]`)?.focus();
  }));
  $('#open-saved').addEventListener('click', () => { openSaved(); $('#open-saved')?.focus(); });
  $('#open-archived').addEventListener('click', () => { openArchived(); $('#question-heading')?.focus(); });
  $('#open-guide').addEventListener('click', () => { openGuide(); $('#question-heading')?.focus(); });

  $('#chapter-progress').innerHTML = data.chapters.map(c => {
    const s = chapterStats(active, progress, c.id);
    const levels = levelCounts(progress, active.questions.filter(q => (q.chapterId ?? q.unitId) === c.id));
    const pct = s.total ? Math.round(100 * s.answered / s.total) : 0;
    return `<button type="button" class="chapter-row ${view.filter === c.id ? 'active' : ''}" data-chapter="${c.id}"
        title="Show only Ch ${c.number} · ${esc(c.name)}">
      <span class="chapter-name">Ch ${c.number} · ${esc(c.name)}</span>
      <span class="chapter-meta">${levels.new} new · ${levels.learning} learning · ${levels.familiar} familiar · ${levels.mastered} mastered</span>
      <span class="chapter-score">${s.answered ? s.score + '%' : '—'}</span>
      <span class="chapter-bar" aria-hidden="true"><span data-pct="${pct}"></span></span>
      <span class="chapter-meta">${s.answered}/${s.total} answered · ${s.correct} correct · ${s.mastered} mastered</span>
    </button>`;
  }).join('');
  $all('.chapter-bar [data-pct]').forEach(bar => { bar.style.width = bar.dataset.pct + '%'; });
  $all('[data-chapter]').forEach(button => button.addEventListener('click', () => {
    if (view.guideChapter) { openGuide(button.dataset.chapter); return; }
    view.filter = view.filter === button.dataset.chapter ? '' : button.dataset.chapter;
    $('#unit-filter').value = view.filter;
    if (view.mode === 'learn') { view.learnUnit = view.filter; openLearn(); } else openBrowse();
  }));

  const visible = browseList();
  const searching = view.search.trim() !== '';
  const elsewhere = searching && !visible.length
    ? data.questions.filter(q => !isArchived(progress, q.id) && binFor(progress, q.id) !== view.bin
      && (!view.filter || q.chapterId === view.filter) && questionMatchesSearch(q, view.search)).length
    : 0;
  $('#list-status').textContent = view.archivedView ? 'Removed questions are listed in the main panel.'
    : !visible.length && searching
    ? noMatchNote(elsewhere)
    : visible.length + (visible.length === 1 ? ' question' : ' questions')
      + (view.bin === 'flagged' ? ' · most-missed first' : ' · in lecture order');
  const list = $('#question-list');
  const scroll = list.scrollTop;
  let lastChapter = null;
  // During a practice test the rail must not point at (and name) the current question.
  const currentId = view.mode === 'test' ? null : view.question?.id;
  list.innerHTML = view.archivedView ? '' : visible.map(q => {
    const c = chapterOf(q);
    const head = view.bin !== 'flagged' && c.id !== lastChapter
      ? `<p class="list-chapter">Ch ${c.number} · ${esc(c.name)}</p>` : '';
    lastChapter = c.id;
    return `${head}<button type="button" data-card="${q.id}" class="${currentId === q.id ? 'active' : ''}"
      ${currentId === q.id ? 'aria-current="true"' : ''}>
      <strong>${isStarred(progress,q.id) ? '<span class="star-mark" aria-label="Starred">★</span> ' : ''}${q.id}
        ${missBadge(q.id)}</strong>
      <span>${esc(q.title)}</span>
    </button>`;
  }).join('');
  list.scrollTop = scroll;
  list.querySelectorAll('[data-card]').forEach(button => {
    button.addEventListener('click', () => {
      openBrowse(byId.get(button.dataset.card));
      $('#question-heading')?.focus();
    });
  });
}

const optionsMarkup = (items, selected) => items.map(([id,name]) =>
  `<option value="${id}" ${selected === id ? 'selected' : ''}>${esc(name)}</option>`).join('');

function renderSummary() {
  for (const mode of ['browse','learn','test']) {
    $(`#${mode}-mode`).classList.toggle('active',view.mode === mode);
    $(`#${mode}-mode`).setAttribute('aria-pressed',String(view.mode === mode));
  }
  const el = $('#summary');
  if (view.mode === 'test') {
    el.innerHTML = `<div class="summary"><p><strong>Practice test</strong><span id="test-state">${testState(view.test)}</span></p>
      <p>No feedback until you finish, like the real exam</p></div>`;
    return;
  }
  if (view.mode === 'browse' && view.archivedView) {
    const count = data.questions.filter(q => isArchived(progress, q.id)).length;
    el.innerHTML = `<div class="summary"><p><strong>Removed questions</strong> · ${count} saved for this user and deck</p>
      <p>Restore a question to return it to your study queues.</p></div>`;
    return;
  }
  if (view.mode === 'browse') {
    const scope = view.filter ? ` · Ch ${chapters.get(view.filter).number} · ${esc(chapters.get(view.filter).name)}` : '';
    if (view.guideChapter) {
      const c = chapters.get(view.guideChapter);
      el.innerHTML = `<div class="summary"><p><strong>Study guide</strong> · Ch ${c.number} · ${esc(c.name)}</p>
          <p>Built from your answers so far</p></div>`;
      return;
    }
    el.innerHTML = view.savedView
      ? `<div class="summary"><p><strong>Saved slides</strong> · ${progress.saved.length} saved</p>
          <p>Grouped by chapter</p></div>`
      : `<div class="summary"><p><strong>${binLabels[view.bin]}</strong>${scope} · ${browseList().length} available</p>
          <p>${activeData().questions.length} questions available in the study bank</p></div>`;
    return;
  }
  const activeBank = activeData();
  const activeIds = new Set(activeBank.questions.map(q => q.id));
  const mastered = Object.entries(progress.records).filter(([id, record]) => activeIds.has(id) && record.mastered).length;
  const active = view.learnUnit || availableUnit(activeBank, progress);
  const activeName = active && (chapters.get(active) ? `Ch ${chapters.get(active).number} · ${chapters.get(active).name}` : units.get(active)?.name);
  const inActive = q => q.chapterId === active || q.unitId === active;
  const firstPass = active ? activeBank.questions.filter(q => inActive(q) && progress.learned[q.id]).length : null;
  const activeInfo = active
    ? ` · ${esc(activeName)} first pass ${firstPass}/${activeBank.questions.filter(inActive).length}`
    : '';
  el.innerHTML = `<div class="summary">
    <p><strong>${mastered} / ${activeBank.questions.length} mastered</strong>${activeInfo}</p>
    ${learnConcept ? `<p>Practicing ${esc(learnConcept.title)} · <button type="button" id="leave-concept" class="button subtle">Return to regular Learn</button></p>` : ''}
    ${learnSession ? `<p role="status">Session: ${learnSession.correctIds.size}/${learnSession.goal} cards correct · ${learnSession.attempts}/${learnSession.goal * 3} attempts</p>` : ''}
    <div class="learn-controls">
      <label class="visually-hidden" for="learn-goal">Learn session goal</label>
      <select id="learn-goal">${optionsMarkup([['','No session goal'],['10','Learn 10 cards'],['20','Learn 20 cards'],['30','Learn 30 cards']], String(learnSession?.goal ?? ''))}</select>
      <label class="visually-hidden" for="learn-unit">Learn unit</label>
      <select id="learn-unit">${optionsMarkup([['','All chapters'],...data.chapters.map(c => [c.id,`Ch ${c.number} · ${c.name}`])],view.learnUnit)}</select>
      <label class="visually-hidden" for="learn-format">Learn answer format</label>
      <select id="learn-format">${optionsMarkup([['mixed','Mixed formats'],['mc','Multiple choice'],['fr','Free response']],view.learnFormat)}</select>
    </div></div>`;
  $('#learn-unit').addEventListener('change', event => {
    learnConcept = null;
    view.learnUnit = event.target.value;
    view.filter = view.learnUnit;
    $('#unit-filter').value = view.filter;
    openLearn();
    $('#learn-unit')?.focus();
  });
  $('#leave-concept')?.addEventListener('click', () => {
    learnConcept = null;
    openLearn();
    $('#question-heading')?.focus();
  });
  $('#learn-goal').addEventListener('change', event => {
    learnSession = event.target.value ? startLearnSession(Number(event.target.value)) : null;
    openLearn();
    $('#learn-goal')?.focus();
  });
  $('#learn-format').addEventListener('change', event => {
    view.learnFormat = event.target.value;
    if (!view.response && view.question) initQuestion(view.question);
    render();
    $('#learn-format')?.focus();
  });
}

function renderCheckIn(u) {
  const topics = unitTopicStats(activeData(), progress, u.id);
  $('#surface').innerHTML = `
    <article class="sheet">
      <p class="eyebrow">${esc(u.name)} · First pass complete</p>
      <h2 tabindex="-1" id="question-heading">What do you need the most help with?</h2>
      <p class="checkin-help">Pick any concepts you want to see sooner. Topics with more missed answers appear first.</p>
      <form id="check-in-form">
        <p id="concept-selection-status" role="status"></p>
        <fieldset class="topic-list">
          <legend class="visually-hidden">Concepts to prioritize</legend>
          ${topics.map(c => `<label class="topic">
            <input type="checkbox" name="topic" value="${c.id}">
            <span><strong>${esc(c.title)}</strong><small>${c.id} · ${c.misses} missed · ${c.mastered}/${c.questionCount} mastered</small></span>
          </label>`).join('')}
        </fieldset>
        <div class="row actions">
          <button type="submit" class="button primary">Prioritize and continue</button>
          <button type="submit" id="practice-concept" class="button subtle">Practice one selected concept</button>
          <button type="button" class="button subtle" id="skip-check-in">Continue without selecting</button>
        </div>
      </form>
    </article>`;
  const finish = topics => {
    saveCheckIn(progress,u.id,topics);
    save();
    if (view.learnUnit === u.id) view.learnUnit = '';
    openLearn();
    $('#question-heading')?.focus();
  };
  $('#check-in-form').addEventListener('submit',event => {
    event.preventDefault();
    const selected = new FormData(event.currentTarget).getAll('topic');
    if (event.submitter?.id === 'practice-concept') {
      const concept = selected.length === 1 && topics.find(topic => topic.id === selected[0]);
      if (!concept) {
        $('#concept-selection-status').textContent = 'Select exactly one concept to practice.';
        return;
      }
      learnConcept = { ...concept, passed: new Set() };
      openLearn();
      $('#question-heading')?.focus();
      return;
    }
    finish(selected);
  });
  $('#skip-check-in').addEventListener('click',() => finish([]));
}

function renderEmpty() {
  const studying = view.mode === 'learn';
  const sessionStatus = studying && learnSession && learnSessionStatus(learnSession);
  if (sessionStatus && sessionStatus !== 'active') {
    $('#surface').innerHTML = `<article class="sheet notice">
      <h2 id="question-heading" tabindex="-1">${sessionStatus === 'goal-reached' ? 'Session goal reached' : 'Session attempt limit reached'}</h2>
      <button type="button" id="restart-learn" class="button primary">Start another session</button>
    </article>`;
    $('#restart-learn').addEventListener('click', () => {
      learnSession = startLearnSession(learnSession.goal);
      openLearn();
      $('#question-heading')?.focus();
    });
    return;
  }
  if (studying && learnConcept) {
    $('#surface').innerHTML = `<article class="sheet notice">
      <h2 id="question-heading" tabindex="-1">No more cards for ${esc(learnConcept.title)}</h2>
      <p>Use “Return to regular Learn” to continue studying other concepts.</p>
    </article>`;
    return;
  }
  const activeQuestions = activeData().questions;
  const scope = view.learnUnit ? activeQuestions.filter(q => q.unitId === view.learnUnit) : activeQuestions;
  const nextDates = scope.map(q => progress.records[q.id]?.dueAt).filter(d => d > Date.now());
  const next = nextDates.length ? new Date(Math.min(...nextDates)).toLocaleString([],{
    weekday:'short', hour:'numeric', minute:'2-digit',
  }) : '';
  $('#surface').innerHTML = `
    <article class="sheet notice">
      <h2 id="question-heading" tabindex="-1">${studying ? 'Nothing is due in this queue right now' : 'No questions in this view'}</h2>
      <p>${studying
        ? next ? 'The next scheduled review is ' + esc(next) + '. You can also practice ahead.'
          : 'You can practice ahead to review an item before its usual turn.'
        : view.search || view.filter ? 'Try a different search or unit filter.'
          : 'Questions move into this bin as you answer and review them.'}</p>
      ${studying ? '<button type="button" id="ahead" class="button primary">Practice ahead</button>' : ''}
    </article>`;
  $('#ahead')?.addEventListener('click', () => {
    openLearn({ ahead:true });
    $('#question-heading')?.focus();
  });
}

function shownChoices(q) {
  const choices = q.multipleChoice.choices;
  const rotates = !q.kind || q.kind === 'mc' || q.kind === 'tf';
  if (view.mode === 'browse' || !rotates || !choices.length) return choices;
  const offset = (q.number * 7 + (progress.records[q.id]?.attempts ?? 0) - Number(!!view.response && view.response.correct !== null)) % choices.length;
  return choices.slice(offset).concat(choices.slice(0,offset));
}

// Before answering, figures use the version with answer-revealing labels blurred.
const assetUrl = (q, answered = false) => {
  const asset = data.assets[figureAssetId(q.image, data.assets, answered)];
  return asset ? 'data:' + asset.mimeType + ';base64,' + asset.data : null;
};

const giveawayIcon = q => q.imageGivesAway
  ? '<span class="giveaway" title="This picture shows the answer" aria-label="This picture shows the answer">👁 shows answer</span>' : '';

function slideRefButton(q, id = 'slide-ref') {
  const c = chapterOf(q);
  const pages = q.slides.pages;
  const label = (pages.length > 1 ? 'Slides ' + pages.join(', ') : 'Slide ' + pages[0]) + ` · Ch ${c.number} ${c.name}`;
  return `<button type="button" class="slide-ref" id="${id}" title="Open the lecture slide in the slide viewer">
    <span class="slide-ref-icon" aria-hidden="true"></span>Reference: ${esc(label)}</button>`;
}

function imageModeMarkup() {
  return `<div class="image-mode" role="group" aria-label="Slide pictures">
    <span class="image-mode-label">Pictures</span>
    ${IMAGE_MODES.map(([key,label]) => `<button type="button" data-image-mode="${key}"
      class="${imageMode === key ? 'active' : ''}" aria-pressed="${imageMode === key}">${label}</button>`).join('')}
  </div>`;
}

function timeLabel(seconds) {
  return seconds ? ' · ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,'0') : '';
}

function figureMarkup(q) {
  const answered = Boolean(view.response);
  // A new answer may fade once; later re-renders of the same answer keep the settled picture.
  if (!answered) view.figureFaded = null;
  const url = assetUrl(q, answered);
  if (!url) return '';
  // A required figure is part of the question, so it is shown whatever the picture mode is.
  const required = pictureRequired(q);
  if (imageMode === 'off' && !required) {
    return `<figure class="visual hidden-figure"><div class="figure-placeholder">
      <p>Pictures are off.</p>${giveawayIcon(q)}</div></figure>`;
  }
  const visibleBeforeAnswer = required || imageMode === 'on' || view.revealed;
  const show = visibleBeforeAnswer || answered;
  if (!show) {
    return `<figure class="visual hidden-figure"><div class="figure-placeholder">
      <button type="button" class="button" id="reveal-image">Reveal image</button>
      ${giveawayIcon(q)}
      <p class="muted">Shown automatically after you answer.</p></div></figure>`;
  }
  // Shown blurred before answering: keep the blurred picture underneath and fade the original in over it.
  const blurredUrl = answered && visibleBeforeAnswer && q.image.redactedAssetId && data.assets[q.image.redactedAssetId]
    ? assetUrl(q, false) : null;
  if (blurredUrl) {
    const fresh = view.figureFaded !== q.id;
    view.figureFaded = q.id;
    return `<figure class="visual figure-fade">
    <div class="figure-frame"><button type="button" id="figure-preview" aria-label="Enlarge lecture figure">
      <img class="fade-base" src="${blurredUrl}" alt="" aria-hidden="true" decoding="async">
      <img class="fade-top${fresh ? ' fading' : ''}" src="${url}" alt="${esc(q.image.alt)}" decoding="async">
    </button></div>
    <figcaption>${giveawayIcon(q)} ${esc(displayText(q.image.caption))}</figcaption>
    <dialog id="figure-dialog" class="preview-dialog" aria-label="Enlarged course figure">
      <form method="dialog" class="row"><button type="submit" class="button">Close figure</button></form>
      <img alt="${esc(q.image.alt)}">
    </dialog>
  </figure>`;
  }
  return `<figure class="visual">
    <div class="figure-frame"><button type="button" id="figure-preview" aria-label="Enlarge lecture figure">
      <img src="${url}" alt="${esc(q.image.alt)}" decoding="async">
    </button></div>
    <figcaption>${giveawayIcon(q)} ${esc(displayText(q.image.caption))}</figcaption>
    <dialog id="figure-dialog" class="preview-dialog" aria-label="Enlarged course figure">
      <form method="dialog" class="row"><button type="submit" class="button">Close figure</button></form>
      <img alt="${esc(q.image.alt)}">
    </dialog>
  </figure>`;
}

// Enlarge, reveal and picture-mode controls rendered by figureMarkup/imageModeMarkup.
function bindFigure(rerender) {
  $('#figure-preview')?.addEventListener('click',() => {
    const dialog = $('#figure-dialog');
    // The enlarged picture is the original (top layer) once a crossfade is in play, never the blurred base.
    dialog.querySelector('img').src = $('#figure-preview img:not(.fade-base)').src;
    dialog.showModal();
  });
  $('#reveal-image')?.addEventListener('click',() => { view.revealed = true; rerender(); $('#figure-preview')?.focus(); });
  $all('[data-image-mode]').forEach(button => button.addEventListener('click',() => {
    imageMode = button.dataset.imageMode;
    try { localStorage.setItem(imageModeKey, imageMode); } catch { /* setting only lasts this visit */ }
    rerender();
    $(`[data-image-mode="${imageMode}"]`)?.focus();
  }));
}

function cardThumb(q) {
  const url = assetUrl(q);
  if (url && (imageMode !== 'off' || pictureRequired(q))) return `<img src="${url}" alt="" loading="lazy" decoding="async">`;
  return `<img src="${slideUrl(q.slides.deck, q.slides.pages[0])}" alt="" loading="lazy" decoding="async">`;
}

// Notecards for the Correct and Starred + Incorrect bins.
function renderCards() {
  const list = browseList();
  const empty = !list.length;
  $('#surface').innerHTML = `
    <section class="cards-view" aria-labelledby="question-heading">
      <h2 class="cards-title" id="question-heading" tabindex="-1">${binLabels[view.bin]}
        <span class="muted">· ${list.length} card${list.length === 1 ? '' : 's'}${view.bin === 'flagged' ? ' · most-missed first' : ''}</span></h2>
      ${empty ? `<div class="sheet notice"><p>${view.bin === 'flagged'
        ? 'Star a question or miss one and it will show up here.'
        : 'Questions you answer correctly show up here.'}</p></div>` : ''}
      <div class="card-grid">
        ${list.map((q, i) => {
          const c = chapterOf(q);
          const wrong = binOf(progress, q.id) === 'incorrect';
          return `<button type="button" class="notecard${redMark(q.id) ? ' hot' : ''}" data-open="${q.id}" data-i="${Math.min(i, 20)}">
            <span class="notecard-img">${cardThumb(q)}</span>
            <span class="notecard-body">
              <span class="notecard-tags">
                <span class="tag">Ch ${c.number} · ${esc(c.name)}</span>
                ${isStarred(progress, q.id) ? '<span class="tag star">★ Starred</span>' : ''}
                ${wrong ? '<span class="tag wrong">Incorrect</span>' : ''}
                ${missBadge(q.id)}
              </span>
              <strong>${esc(q.title)}</strong>
              <small>${q.id}</small>
            </span>
          </button>`;
        }).join('')}
      </div>
    </section>`;
  $all('[data-open]').forEach(card => card.style.setProperty('--i', card.dataset.i));
  $all('[data-open]').forEach(button => button.addEventListener('click', () => {
    openBrowse(byId.get(button.dataset.open));
    $('#question-heading')?.focus();
  }));
}

function renderArchived() {
  const list = data.questions.filter(q => isArchived(progress, q.id)).sort(lectureOrder);
  $('#surface').innerHTML = `
    <section class="saved-view archive-view" aria-labelledby="question-heading">
      <h2 class="cards-title" id="question-heading" tabindex="-1">Removed questions</h2>
      <p class="muted">Removed questions stay saved for this user and deck. Restore one to return it to your bins and study queues.</p>
      ${list.length ? `<ul class="archive-list">${list.map(q => {
        const c = chapterOf(q);
        return `<li class="archive-item">
          <span><strong>${esc(q.title)}</strong><small>${esc(q.multipleChoice.prompt)}</small><small>Ch ${c.number} · ${esc(c.name)} · ${esc(q.id)}</small></span>
          <button type="button" class="button subtle" data-restore="${esc(q.id)}" aria-label="Restore ${esc(q.title)} (${esc(q.id)})">Restore</button>
        </li>`;
      }).join('')}</ul>` : '<div class="sheet notice"><p>No questions have been removed.</p></div>'}
    </section>`;
  $all('[data-restore]').forEach(button => button.addEventListener('click', () => {
    restoreQuestion(progress, button.dataset.restore);
    save();
    render();
    $('#question-heading')?.focus();
  }));
}

function renderSaved() {
  const groups = data.chapters.map(c => ({
    c, items: progress.saved.filter(item => item.deck === c.id)
      .map(item => ({ item, q: byId.get(item.id) })).filter(x => x.q)
      .sort((a, b) => missesOf(progress, b.q.id) - missesOf(progress, a.q.id) || a.q.number - b.q.number),
  })).filter(g => g.items.length);
  $('#surface').innerHTML = `
    <section class="saved-view">
      <h2 class="cards-title" id="question-heading" tabindex="-1">Saved slides</h2>
      ${groups.length ? '' : `<div class="sheet notice"><p>Nothing saved yet. Open a question’s reference slide and press
        <strong>☆ Save</strong> to keep just the slides for that question here.</p></div>`}
      ${groups.map(({ c, items }) => `
        <section class="saved-group">
          <h3><span class="tag">Ch ${c.number}</span> ${esc(c.name)} <span class="muted">· ${items.length}</span></h3>
          <ul class="saved-list">
            ${items.map(({ item, q }) => `<li class="saved-item${redMark(q.id) ? ' hot' : ''}">
              <button type="button" class="saved-open" data-saved="${q.id}">
                <img src="${slideUrl(item.deck, item.pages[0])}" alt="" loading="lazy">
                <span><strong>${esc(savedName(q))}</strong>
                <small>Slide${item.pages.length > 1 ? 's' : ''} ${item.pages.join(', ')} · ${q.id}</small></span>
              </button>
              ${isArchived(progress, q.id) ? '<span class="tag">Removed</span>'
                : `<button type="button" class="button subtle saved-question" data-question="${q.id}">Question</button>`}
              <button type="button" class="button subtle saved-remove" data-remove="${q.id}" aria-label="Remove ${esc(savedName(q))} from Saved">Remove</button>
            </li>`).join('')}
          </ul>
        </section>`).join('')}
    </section>`;
  $all('[data-saved]').forEach(button => button.addEventListener('click', () => {
    openSavedSlides(progress.saved.find(item => item.id === button.dataset.saved), button);
  }));
  $all('[data-question]').forEach(button => button.addEventListener('click', () => {
    openBrowse(byId.get(button.dataset.question));
    $('#question-heading')?.focus();
  }));
  $all('[data-remove]').forEach(button => button.addEventListener('click', () => {
    toggleSaved(progress, byId.get(button.dataset.remove));
    save();
    render();
    refreshSlides();
  }));
}

// NotebookLM-style chapter guide (logic in guide.mjs). Read-only: nothing here changes progress.
function renderGuide() {
  const c = chapters.get(view.guideChapter);
  const g = chapterGuide(activeData(), progress, c.id);
  const byConcept = new Map(g.concepts.map(x => [x.id, x]));
  const actions = x => `<div class="row guide-actions">
      ${x.pages.length ? `<button type="button" class="button subtle" data-guide-slides="${x.id}">Slides ${x.pages.join(', ')}</button>` : ''}
      ${x.video ? `<button type="button" class="button subtle" data-guide-video="${x.id}">Video</button>` : ''}
      <button type="button" class="button subtle" data-guide-question="${x.id}">Practice a question</button>
    </div>`;
  $('#surface').innerHTML = `
    <section class="saved-view guide-view">
      <h2 class="cards-title" id="question-heading" tabindex="-1">Study guide · Ch ${c.number} · ${esc(c.name)}</h2>
      <div class="row guide-head">
        <label for="guide-chapter" class="visually-hidden">Study guide chapter</label>
        <select id="guide-chapter">${data.chapters.map(ch =>
          `<option value="${ch.id}" ${ch.id === c.id ? 'selected' : ''}>Ch ${ch.number} · ${esc(ch.name)}</option>`).join('')}</select>
        <p class="muted">${g.concepts.length} concepts: ${Object.entries(g.counts).map(([k, n]) => `${n} ${STATUS_LABELS[k].toLowerCase()}`).join(' · ')}
          · ${g.stats.answered}/${g.stats.total} questions answered</p>
      </div>

      <section class="saved-group">
        <h3>Weak spots <span class="muted">· ${g.weakSpots.length} of ${g.counts.weak} shown, ranked by wrong answers, stars and past misses</span></h3>
        ${g.weakSpots.length ? `<ol class="guide-list">${g.weakSpots.map(x => `<li class="sheet">
            <p><strong>${esc(x.title)}</strong> <span class="tag wrong">${STATUS_LABELS[x.status]}</span></p>
            <p class="muted">${esc(weakDetail(x))}</p>
            <p>${esc(x.summary)}</p>${actions(x)}</li>`).join('')}</ol>`
          : `<p class="muted">No weak spots yet: nothing in this chapter is currently wrong or starred.</p>`}
      </section>

      <section class="saved-group">
        <h3>Explain it back <span class="muted">· high-priority concepts, in lecture order</span></h3>
        <ol class="guide-list">${g.explainBack.map(x => `<li>
          <details><summary>Explain in your own words: <strong>${esc(x.title)}</strong></summary>
            <label class="field-label" for="explain-${x.id}">Your explanation</label>
            <textarea id="explain-${x.id}" rows="3" placeholder="Explain it in your own words first"></textarea>
            <button type="button" class="button subtle" data-reveal>Show answer</button>
            <div class="model-answer" tabindex="-1" hidden><p>${esc(x.summary)}</p></div>${actions(x)}</details></li>`).join('')}</ol>
      </section>

      ${g.keyNumbers.length ? `<section class="saved-group">
        <h3>Key numbers</h3>
        <ul class="guide-list">${g.keyNumbers.map(n => `<li><strong>${esc(n.label)}:</strong> ${esc(n.value)}
          <span class="muted">· ${esc(byConcept.get(n.conceptId)?.title ?? n.conceptId)}</span></li>`).join('')}</ul>
      </section>` : ''}

      ${g.confusablePairs.length ? `<section class="saved-group">
        <h3>Don’t mix these up</h3>
        <ul class="guide-list">${g.confusablePairs.map(p => `<li><strong>${esc(p.pair)}:</strong> ${esc(p.difference)}</li>`).join('')}</ul>
      </section>` : ''}

      <section class="saved-group">
        <h3>All concepts <span class="muted">· in lecture order</span></h3>
        <ul class="guide-list">${g.concepts.map(x => `<li>
          <details><summary><span class="tag${x.status === 'weak' ? ' wrong' : ''}">${STATUS_LABELS[x.status]}</span> ${esc(x.title)}
            <span class="muted">· ${x.answered}/${x.total} answered</span></summary>
            <p>${esc(x.summary)}</p>${actions(x)}</details></li>`).join('')}</ul>
      </section>
    </section>`;

  $('#guide-chapter').addEventListener('change', event => { openGuide(event.target.value); $('#guide-chapter')?.focus(); });
  $all('[data-reveal]').forEach(button => button.addEventListener('click', () => {
    const answer = button.closest('details').querySelector('.model-answer');
    answer.hidden = false;
    button.hidden = true;
    answer.focus();
  }));
  $all('[data-guide-slides]').forEach(button => button.addEventListener('click', () => {
    const x = byConcept.get(button.dataset.guideSlides);
    const deck = chapters.get(x.deck);
    openSlides({ deck: x.deck, slideCount: deck.slideCount, chapterName: deck.name,
      title: `Ch ${c.number} · ${c.name} · ${x.title}`, pages: x.pages, trigger: button });
  }));
  $all('[data-guide-video]').forEach(button => button.addEventListener('click', () =>
    openVideo(byConcept.get(button.dataset.guideVideo).video, button)));
  $all('[data-guide-question]').forEach(button => button.addEventListener('click', () => {
    openBrowse(byId.get(practiceQuestionId(progress, byConcept.get(button.dataset.guideQuestion))));
    $('#question-heading')?.focus();
  }));
}

// Match questions: one row per prompt, each with a dropdown of every option (same list for every row).
function matchMarkup(q) {
  const answered = Boolean(view.response);
  const grades = new Map(matchResult(q, view.picks).rows.map(row => [row.id, row]));
  const options = q.matching.options.map(o => [o.id, o.text]);
  const textOf = id => q.matching.options.find(o => o.id === id)?.text ?? '';
  return `<div class="match-rows" role="group" aria-label="Match each row">
    ${q.matching.rows.map(row => {
      const grade = grades.get(row.id);
      const state = answered ? (grade.correct ? ' right' : ' wrong') : '';
      return `<div class="match-row${state}">
        <label class="match-label" for="match-${esc(row.id)}">${esc(row.label)}</label>
        <select id="match-${esc(row.id)}" data-row="${esc(row.id)}" ${answered ? 'disabled' : ''}>
          <option value="">Choose…</option>${optionsMarkup(options, view.picks[row.id] ?? '')}
        </select>
        ${answered && !grade.correct ? `<p class="match-correct">Correct: ${esc(row.correctText || textOf(row.correctOptionId))}</p>` : ''}
      </div>`;
    }).join('')}
  </div>`;
}

// Every row needs a pick before a match question can be checked.
const canCheck = q => (q.kind === 'match'
  ? q.matching.rows.every(row => Boolean(view.picks[row.id]))
  : view.format === 'fr' ? Boolean(view.writing.trim()) : Boolean(view.choice));

// Keeps view.picks in step with the dropdowns; onPick runs after every change.
function bindMatchRows(onPick) {
  $all('select[data-row]').forEach(select => select.addEventListener('change', () => {
    if (select.value) view.picks[select.dataset.row] = select.value;
    else delete view.picks[select.dataset.row];
    onPick();
  }));
}

function answerMarkup(q) {
  if (q.kind === 'match') return matchMarkup(q);
  const disabled = view.response ? 'disabled' : '';
  if (view.format === 'mc') {
    return `<fieldset class="choices" aria-label="Answer choices" ${disabled}>
      ${shownChoices(q).map((choice,i) => {
        let resultClass = '';
        if (view.response) resultClass = choice.id === q.multipleChoice.correctChoiceId ? 'correct-option'
          : choice.id === view.choice ? 'missed-option' : '';
        return `<label class="choice ${resultClass}">
          <input type="radio" name="choice" value="${choice.id}" ${choice.id === view.choice ? 'checked' : ''}>
          <span class="letter">${'ABCD'[i]}</span><span class="choice-text">${esc(choice.text)}</span>
        </label>`;
      }).join('')}
    </fieldset>`;
  }
  return `<label class="field-label" for="written">Your answer</label>
    <textarea id="written" placeholder="Type your response" ${disabled}>${esc(view.writing)}</textarea>`;
}

function feedbackMarkup(q) {
  if (!view.response) return '';
  const { correct } = view.response;
  const model = view.format === 'mc' ? q.multipleChoice.correctText : q.freeResponse.modelAnswer;
  const title = correct === null ? 'Compare your answer' : correct ? 'Correct' : 'Incorrect';
  const buttons = correct === null ? `
    <button class="button primary" id="mark-correct" type="button">Mark correct</button>
    <button class="button" id="mark-incorrect" type="button">Mark incorrect</button>`
    : `<button class="button" id="override" type="button">Change to ${correct ? 'incorrect' : 'correct'}</button>
       <button class="button subtle" id="try-again" type="button">Answer again</button>`;
  return `<section class="feedback ${correct === null ? '' : correct ? 'correct' : 'incorrect'}"
      id="feedback" tabindex="-1" aria-label="Answer feedback">
    <h3>${title}</h3>
    <p><strong>${view.format === 'fr' ? 'Model answer' : 'Correct answer'}</strong> · ${esc(model)}</p>
    <p>${esc(q.explanation)}</p>
    <details><summary>Concept, common pitfall, and source</summary>
      <p>${esc(q.concept)}</p><p><strong>Common pitfall</strong> · ${esc(q.commonPitfall)}</p>
      <p class="muted">${slideRefButton(q, 'slide-ref-2')} ${esc(q.source.locator)}</p>
    </details>
    ${view.mode === 'learn' && correct === false && view.format === 'fr' ? `
      <details><summary>Retype the model answer</summary>
        <label for="retype">Practice the corrected answer</label>
        <input id="retype" type="text" autocomplete="off">
        <p class="muted" id="retype-state" role="status"></p>
      </details>` : ''}
    <div class="row actions">${buttons}</div>
  </section>`;
}

function browseNeighbors(q) {
  const list = browseList();
  const at = list.findIndex(item => item.id === q.id);
  if (at < 0) return { previous: null, next: list[0] ?? null };
  return { previous: list[at - 1] ?? null, next: list[at + 1] ?? null };
}

function renderQuestion(q) {
  const fromLearn = view.mode === 'learn';
  const neighbors = fromLearn ? null : browseNeighbors(q);
  const pending = view.response?.correct === null;
  const nextText = fromLearn ? 'Next review' : 'Next question';
  const format = view.format === 'fr' ? q.freeResponse : q.multipleChoice;
  const videoMarkup = q.video ? `<button type="button" class="video-trigger" id="watch-video"
    title="${esc(q.video.title)} — ${esc(q.video.channel)}"><span class="pip-icon" aria-hidden="true"></span>
    Watch video${timeLabel(q.video.startSeconds)}</button>`
    : '';
  const c = chapterOf(q);
  const starred = isStarred(progress, q.id);
  const backToCards = !fromLearn && CARD_BINS.has(view.bin)
    ? `<button type="button" class="button subtle back-cards" id="back-cards">← ${binLabels[view.bin]} cards</button>` : '';
  $('#surface').innerHTML = `
    <article class="sheet">
      ${backToCards}
      <div class="eyebrow">
        <span>Ch ${c.number} · ${esc(c.name)} · ${q.priority === 'HIGH' ? 'High priority · ' : ''}${q.id} ${missBadge(q.id)}</span>
        <span class="card-index">Question ${q.number} of ${data.questions.length}</span>
      </div>
      <div class="title-row">
        <h2 tabindex="-1" id="question-heading">${esc(q.title)}</h2>
        ${!isArchived(progress, q.id) ? '<button type="button" class="button subtle" id="archive-question">Remove question</button>' : ''}
        <button type="button" class="star-toggle ${starred ? 'on' : ''}" id="star-toggle" aria-pressed="${starred}"
          title="${starred ? 'Unstar (moves out of Starred + Incorrect unless it was answered wrong)' : 'Star this question (adds it to Starred + Incorrect)'}">
          <span aria-hidden="true">${starred ? '★' : '☆'}</span> ${starred ? 'Starred' : 'Star'}</button>
      </div>
      <p class="chapter-meta">Mastery: ${masteryLevel(progress.records[q.id])}</p>
      ${hasPicture(q) && !pictureRequired(q) ? imageModeMarkup() : ''}
      <div class="question-grid ${hasPicture(q) ? '' : 'no-image'}">
        ${figureMarkup(q)}
        <div class="answer-pane">
          ${canWrite(q) ? `<div class="format" role="group" aria-label="Answer format">
            ${[['mc','Multiple choice'],['fr','Free response']].map(([key,label]) =>
              `<button type="button" class="${view.format === key ? 'active' : ''}" data-format="${key}"
                aria-pressed="${view.format === key}" ${view.response ? 'disabled' : ''}>${label}</button>`).join('')}
          </div>` : ''}
          <p class="prompt">${esc(format.prompt)}</p>
          <p class="ref-line">${videoMarkup}${slideRefButton(q)}${view.response ? '' : '<span class="ref-note">Slides may contain the answer</span>'}</p>
          ${displayText(q.figureCue) ? `<details class="hint"><summary>Figure hint</summary><p>${esc(displayText(q.figureCue))}</p></details>` : ''}
          <form id="answer-form">
            ${answerMarkup(q)}
            ${view.response ? '' : `<div class="row actions">
              <button type="submit" class="button primary" id="check-answer" ${canCheck(q) ? '' : 'disabled'}>Check answer</button>
              ${view.format === 'fr' ? '<button type="button" class="button subtle" id="show-answer">Show model answer</button>' : ''}
            </div>`}
          </form>
          ${feedbackMarkup(q)}
        </div>
      </div>
      <div class="question-footer">
        ${fromLearn ? '<span class="muted">Missed questions come back a few cards later until you get them right.</span>'
          : `<button type="button" class="button" id="previous-question" ${neighbors.previous ? '' : 'disabled'}>Previous</button>`}
        <button type="button" class="button" id="next-question"
          ${pending || (fromLearn ? !view.response : !neighbors.next) ? 'disabled' : ''}>${nextText} →</button>
      </div>
    </article>`;

  bindFigure(() => renderQuestion(q));
  $('#watch-video')?.addEventListener('click',event => openVideo(q.video,event.currentTarget));
  $all('.slide-ref').forEach(button => button.addEventListener('click',event => openQuestionSlides(q,event.currentTarget)));
  $('#back-cards')?.addEventListener('click',() => { openBrowse(); $('#question-heading')?.focus(); });
  $('#archive-question')?.addEventListener('click', () => {
    let next = null;
    if (!fromLearn) {
      const current = browseList();
      const at = current.findIndex(item => item.id === q.id);
      next = current[at + 1] ?? current[at - 1] ?? null;
    }
    archiveQuestion(progress, q.id);
    save();
    if (fromLearn) openLearn({ exclude:q.id });
    else openBrowse(next);
    $('#question-heading')?.focus();
  });
  $('#star-toggle').addEventListener('click',() => {
    toggleStar(progress,q.id);
    save();
    renderRail();
    renderQuestion(q);
    $('#star-toggle')?.focus();
  });
  $all('[data-format]').forEach(button => button.addEventListener('click',() => {
    view.format = button.dataset.format;
    if (!fromLearn) view.browseFormat = view.format;
    renderQuestion(q);
    $all('[data-format]').find(b => b.dataset.format === view.format)?.focus();
  }));
  $all('input[name=choice]').forEach(input => input.addEventListener('change', () => {
    view.choice = input.value;
    $('#check-answer').disabled = false;
  }));
  $('#written')?.addEventListener('input', event => {
    view.writing = event.target.value;
    $('#check-answer').disabled = !view.writing.trim();
  });
  bindMatchRows(() => { $('#check-answer').disabled = !canCheck(q); });
  const reveal = correct => {
    view.response = { correct };
    if (correct !== null) {
      recordAnswer(progress,q,correct,view.format,fromLearn);
      if (fromLearn && learnSession) recordLearnSessionAnswer(learnSession, q.id, correct);
      if (fromLearn) markConceptPass(q.id, correct);
      save();
    }
    render();
    $('#feedback')?.focus();
  };
  $('#answer-form').addEventListener('submit',event => {
    event.preventDefault();
    if (view.response) return;
    if (q.kind === 'match') {
      if (canCheck(q)) reveal(matchResult(q, view.picks).correct);
    } else if (view.format === 'mc' && view.choice) {
      reveal(view.choice === q.multipleChoice.correctChoiceId);
    } else if (view.format === 'fr' && view.writing.trim()) {
      const grade = gradeWritten(q,view.writing);
      reveal(grade === 'review' ? null : grade === 'correct');
    }
  });
  $('#show-answer')?.addEventListener('click',() => reveal(null));
  $('#mark-correct')?.addEventListener('click',() => reveal(true));
  $('#mark-incorrect')?.addEventListener('click',() => reveal(false));
  $('#override')?.addEventListener('click',() => {
    const previous = view.response.correct;
    view.response.correct = !view.response.correct;
    if (fromLearn && learnSession) {
      correctLearnSessionAnswer(learnSession, q.id, previous, view.response.correct);
    }
    overrideAnswer(progress,q,view.response.correct);
    if (fromLearn) markConceptPass(q.id, view.response.correct);
    save();
    render();
    $('#feedback')?.focus();
  });
  $('#retype')?.addEventListener('input',event => {
    const exactly = gradeWritten(q,event.target.value) === 'correct';
    $('#retype-state').textContent = exactly ? 'Matches the model answer.' : '';
  });
  $('#try-again')?.addEventListener('click',() => {
    // Replace this attempt: undo what it recorded, then let the next answer count once.
    retractAnswer(progress,q);
    if (fromLearn && learnSession) retractLearnSessionAnswer(learnSession, q.id, view.response.correct);
    if (fromLearn) learnConcept?.passed?.delete(q.id);
    save();
    initQuestion(q);
    render();
    $('#question-heading')?.focus();
  });
  $('#previous-question')?.addEventListener('click',() => {
    if (!neighbors.previous) return;
    openBrowse(neighbors.previous);
    $('#question-heading')?.focus();
  });
  $('#next-question').addEventListener('click',() => {
    if (fromLearn) openLearn({ exclude:q.id });
    else if (neighbors.next) openBrowse(neighbors.next);
    $('#question-heading')?.focus();
  });
}

function openTest() {
  view.mode = 'test';
  view.savedView = false;
  view.archivedView = false;
  view.guideChapter = null;
  view.checkIn = null;
  render();
}

function startTest(items) {
  view.test = { items, at:0, done:false };
  view.question = null;
  render();
  $('#question-heading')?.focus();
}

// Summary line for a test in progress or finished (kept in one place so the live count can update it).
function testState(t) {
  if (!t) return ' · pick chapters and a length';
  if (t.done) return ` · ${t.items.length} questions · finished`;
  return ` · ${t.items.length} questions · ${answeredCount(t.items)} answered`;
}

function renderTest() {
  const t = view.test;
  if (!t) renderTestSetup();
  else if (t.done) renderTestReport(t);
  else renderTestQuestion(t);
}

function renderTestSetup() {
  const s = view.testSetup;
  const picked = new Set(s.chapters);
  const active = activeData();
  if (!active.questions.length) {
    $('#surface').innerHTML = `<article class="sheet notice">
      <h2 id="question-heading" tabindex="-1">No active questions are available</h2>
      <p>Restore a removed question before building a practice test.</p>
    </article>`;
    return;
  }
  $('#surface').innerHTML = `
    <article class="sheet">
      <p class="eyebrow">Practice test</p>
      <h2 id="question-heading" tabindex="-1">Build a practice test</h2>
      <p class="checkin-help">Questions are spread across as many concepts as possible. You get no feedback until you
        finish; then you see your score by chapter and your weakest concepts. Answered questions also count toward
        your bins; skipped ones only count in the score.</p>
      <form id="test-form">
        <fieldset class="topic-list">
          <legend>Chapters (leave all unchecked for every chapter)</legend>
          ${data.chapters.map(c => {
            const count = active.questions.filter(q => q.chapterId === c.id).length;
            return `<label class="topic">
            <input type="checkbox" name="chapter" value="${c.id}" ${picked.has(c.id) && count ? 'checked' : ''} ${count ? '' : 'disabled'}>
            <span><strong>Ch ${c.number} · ${esc(c.name)}</strong>
            <small>${count} questions${count ? '' : ' · all removed'}</small></span>
          </label>`;
          }).join('')}
        </fieldset>
        <div class="row test-options">
          <label for="test-count">Questions</label>
          <select id="test-count">${optionsMarkup(TEST_SIZES.map(n => [String(n), String(n)]), String(s.count))}</select>
          <label for="test-format">Format</label>
          <select id="test-format">${optionsMarkup([['mixed','Mixed (⅓ free response)'],['mc','Multiple choice'],['fr','Free response']], s.format)}</select>
        </div>
        <div class="row actions"><button type="submit" class="button primary">Start test</button></div>
      </form>
    </article>`;
  $('#test-form').addEventListener('submit', event => {
    event.preventDefault();
    s.chapters = new FormData(event.currentTarget).getAll('chapter');
    s.count = Number($('#test-count').value);
    s.format = $('#test-format').value;
    startTest(buildTest(activeData(), { chapterIds:s.chapters, count:s.count, format:s.format }));
  });
}

function renderTestQuestion(t) {
  const item = t.items[t.at];
  const q = byId.get(item.id);
  const c = chapterOf(q);
  if (view.question !== q) view.revealed = false;
  view.question = q;
  view.response = null;
  item.format = questionFormat(q, item.format);
  view.format = item.format;
  if (q.kind === 'match') {
    // The row picks live in the item itself, so they are graded from it when the test finishes.
    if (!item.answer || typeof item.answer !== 'object') item.answer = {};
    view.picks = item.answer;
    view.choice = null;
    view.writing = '';
  } else {
    view.choice = item.answer || null;
    view.writing = item.answer;
  }
  const last = t.at === t.items.length - 1;
  const answeredText = () => `${answeredCount(t.items)} of ${t.items.length} answered`;
  $('#surface').innerHTML = `
    <article class="sheet">
      <div class="eyebrow">
        <span>Ch ${c.number} · ${esc(c.name)} · ${item.format === 'fr' ? 'Free response' : 'Multiple choice'}</span>
        <span class="card-index">Question ${t.at + 1} of ${t.items.length}</span>
      </div>
      <h2 tabindex="-1" id="question-heading">Question ${t.at + 1}</h2>
      ${hasPicture(q) && !pictureRequired(q) ? imageModeMarkup() : ''}
      <div class="question-grid ${hasPicture(q) ? '' : 'no-image'}">
        ${figureMarkup(q)}
        <div class="answer-pane">
          <p class="prompt">${esc((item.format === 'fr' ? q.freeResponse : q.multipleChoice).prompt)}</p>
          <form id="answer-form">${answerMarkup(q)}</form>
        </div>
      </div>
      <div class="question-footer">
        <button type="button" class="button" id="test-previous" ${t.at ? '' : 'disabled'}>Previous</button>
        <span class="muted" id="test-answered" role="status">${answeredText()}</span>
        <button type="button" class="button${last ? ' primary' : ''}" id="test-next">${last ? 'Finish test' : 'Next question →'}</button>
      </div>
      <div class="row actions">
        ${last ? '' : '<button type="button" class="button subtle" id="test-finish">Finish now</button>'}
        <button type="button" class="button subtle" id="test-quit">Quit test</button>
      </div>
    </article>`;
  bindFigure(() => renderTestQuestion(t));
  const answer = value => {
    item.answer = value;
    $('#test-answered').textContent = answeredText();
    $('#test-state').textContent = testState(t);
  };
  $all('input[name=choice]').forEach(input => input.addEventListener('change', () => answer(input.value)));
  $('#written')?.addEventListener('input', event => answer(event.target.value));
  bindMatchRows(() => answer(view.picks));
  const go = step => { t.at += step; render(); $('#question-heading')?.focus(); };
  $('#answer-form').addEventListener('submit', event => { event.preventDefault(); if (!last) go(1); });
  $('#test-previous').addEventListener('click', () => go(-1));
  $('#test-next').addEventListener('click', () => last ? finishTest(t) : go(1));
  $('#test-finish')?.addEventListener('click', () => finishTest(t));
  $('#test-quit').addEventListener('click', () => {
    if (!confirm('Quit this test? Nothing from it will be saved.')) return;
    view.test = null;
    view.question = null;
    render();
    $('#question-heading')?.focus();
  });
}

function finishTest(t) {
  const blank = t.items.length - answeredCount(t.items);
  if (blank && !confirm(`${blank} question${blank === 1 ? ' is' : 's are'} unanswered and will count as incorrect. Finish anyway?`)) return;
  for (const item of t.items) {
    const q = byId.get(item.id);
    item.result = gradeItem(q, item);
    if (countsTowardProgress(item)) recordAnswer(progress, q, item.result, item.format, false);
  }
  save();
  t.done = true;
  view.question = null;
  render();
  $('#question-heading')?.focus();
}

function renderTestReport(t) {
  const r = testReport(data, t.items);
  const weak = weakestConcepts(r);
  // Only real misses (wrong or skipped) are offered for retest; written answers still to mark are not.
  const missed = t.items.filter(i => i.result === false);
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const yourAnswer = (q, item) => {
    if (q.kind === 'match') {
      if (!hasAnswer(item.answer)) return '';
      return q.matching.rows.map(row => `${row.label}: ${q.matching.options.find(o => o.id === item.answer[row.id])?.text ?? '—'}`).join(' · ');
    }
    return item.format === 'mc'
      ? q.multipleChoice.choices.find(choice => choice.id === item.answer)?.text ?? '' : item.answer.trim();
  };
  $('#surface').innerHTML = `
    <article class="sheet test-report">
      <p class="eyebrow">Practice test · results</p>
      <h2 id="question-heading" tabindex="-1">${testHeadline(r)}</h2>
      ${r.pending ? `<p class="checkin-help">${plural(r.pending, 'written answer')} could not be auto-graded.
        Compare with the model answer below and mark each one.</p>` : ''}
      <h3>By chapter</h3>
      <ul class="test-rows">${r.chapters.map(c => `<li>
        <span>Ch ${c.number} · ${esc(c.name)}</span><strong>${c.correct}/${c.total}</strong>
        <span class="chapter-bar" aria-hidden="true"><span data-pct="${Math.round(100 * c.correct / c.total)}"></span></span>
      </li>`).join('')}</ul>
      <h3>Weakest concepts</h3>
      ${weak.length ? `<ul class="test-rows">${weak.map(c => `<li>
        <span><strong>${esc(c.title)}</strong> <small class="muted">${c.id}</small></span><strong>${c.correct}/${c.total}</strong>
        <button type="button" class="button subtle" data-concept-slides="${c.id}">Slides</button>
      </li>`).join('')}</ul>` : `<p>${r.pending ? 'No wrong answers so far. Mark the written answers above to finish the report.' : 'No missed concepts — nice work.'}</p>`}
      <h3>Every question</h3>
      <ol class="test-review">${t.items.map((item, i) => {
        const q = byId.get(item.id);
        let state = 'pending';
        if (item.result === true) state = 'correct';
        else if (item.result === false) state = 'incorrect';
        return `<li class="${state}">
          <p><strong>${{ correct:'✓', incorrect:'✗', pending:'?' }[state]}</strong>
            ${esc((item.format === 'fr' ? q.freeResponse : q.multipleChoice).prompt)}</p>
          <p>Your answer: ${esc(yourAnswer(q, item)) || '<em>blank</em>'}</p>
          <p>${item.format === 'fr' ? 'Model answer' : 'Correct answer'}: ${esc(item.format === 'fr'
            ? q.freeResponse.modelAnswer : q.multipleChoice.correctText)}</p>
          <div class="row actions">
            ${state === 'pending' ? `<button type="button" class="button primary" data-mark="${i}" data-value="1">Mark correct</button>
              <button type="button" class="button" data-mark="${i}" data-value="">Mark incorrect</button>` : ''}
            <button type="button" class="button subtle" data-review="${q.id}">Open in Browse</button>
          </div>
        </li>`;
      }).join('')}</ol>
      <div class="row actions">
        <button type="button" class="button primary" id="test-new">New test</button>
        ${missed.length ? `<button type="button" class="button" id="test-missed">Retest the ${plural(missed.length, 'missed question')}</button>` : ''}
      </div>
    </article>`;
  $all('.test-report [data-pct]').forEach(bar => { bar.style.width = bar.dataset.pct + '%'; });
  $all('[data-concept-slides]').forEach(button => button.addEventListener('click', () => {
    openQuestionSlides(byId.get(t.items.find(i => byId.get(i.id).conceptId === button.dataset.conceptSlides).id), button);
  }));
  $all('[data-mark]').forEach(button => button.addEventListener('click', () => {
    const item = t.items[Number(button.dataset.mark)];
    item.result = Boolean(button.dataset.value);
    recordAnswer(progress, byId.get(item.id), item.result, item.format, false);
    save();
    render();
    $('#question-heading')?.focus();
  }));
  $all('[data-review]').forEach(button => button.addEventListener('click', () => {
    openBrowse(byId.get(button.dataset.review));
    $('#question-heading')?.focus();
  }));
  $('#test-new').addEventListener('click', () => { view.test = null; render(); $('#question-heading')?.focus(); });
  $('#test-missed')?.addEventListener('click', () => startTest(missed.map(item => ({
    id:item.id, format:item.format, answer:blankAnswer(byId.get(item.id)), result:undefined,
  }))));
}

function render() {
  renderRail();
  renderSummary();
  if (view.mode === 'test') renderTest();
  else if (view.guideChapter) renderGuide();
  else if (view.archivedView) renderArchived();
  else if (view.savedView) renderSaved();
  else if (view.checkIn) renderCheckIn(view.checkIn);
  else if (view.question) renderQuestion(view.question);
  else if (view.mode === 'browse' && CARD_BINS.has(view.bin)) renderCards();
  else renderEmpty();
}

// Works with the local server (the selected deck's JSON route) and with static hosting such as
// GitHub Pages, where the compressed bank is fetched and unzipped in the browser.
// Static hosting tries the compressed file first to avoid a missing JSON route.
async function loadBank(info) {
  const sources = LOCAL_HOSTNAMES.includes(location.hostname) ? [info.route, info.file] : [info.file, info.route];
  for (const url of sources) {
    try {
      const response = await fetch(url, { cache: 'no-cache' });
      if (response.ok) return await parseBankBytes(new Uint8Array(await response.arrayBuffer()));
    } catch { /* try the next source */ }
  }
  throw new Error('Question data could not be loaded.');
}

function readUsers() {
  try {
    const list = JSON.parse(localStorage.getItem(usersKey) || '[]');
    return Array.isArray(list) ? list.filter(u => u && typeof u.id === 'string' && typeof u.name === 'string') : [];
  } catch {
    return [];
  }
}

function writeUsers(list) {
  try {
    localStorage.setItem(usersKey, JSON.stringify(list));
  } catch {
    $('#storage-warning').hidden = false;
  }
}

function useUser(user) {
  learnConcept = null;
  learnSession = null;
  currentUser = user;
  storeKey = progressKeyFor(user);
  try {
    const raw = localStorage.getItem(storeKey);
    progress = readProgress(raw);
    // Never silently overwrite saved progress: if an old copy exists but could not be read,
    // keep a backup of it before this session starts saving.
    if (raw && progress.turn === 0 && !Object.keys(progress.records).length && raw.length > 120) {
      try { localStorage.setItem(storeKey + ':backup:' + Date.now(), raw); } catch { /* no room for a backup */ }
    }
  } catch {
    progress = readProgress(null);
    $('#storage-warning').hidden = false;
  }
  $('#who-name').textContent = user.name;
  $('#who-now').hidden = false;
  document.title = 'BIOL 2302 Study · ' + deck.name + ' · ' + user.name;
}

function chooseUser() {
  return new Promise(resolve => {
    const users = readUsers();
    const overlay = document.createElement('div');
    overlay.className = 'who-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'who-title');
    const list = users.map(u => `<button type="button" class="who-user" data-id="${esc(u.id)}">
        <span class="who-avatar" aria-hidden="true">${esc(u.name.trim().charAt(0).toUpperCase() || '?')}</span>
        <span><strong>${esc(u.name)}</strong></span></button>`).join('');
    overlay.innerHTML = `<div class="who-card">
      <h2 id="who-title">Who’s studying?</h2>
      <p class="muted">Pick your name to continue where you left off, or create a new user.
        Each person’s bins are saved separately in this browser.</p>
      ${users.length ? `<div class="who-list">${list}</div>` : ''}
      <form class="who-new" novalidate>
        <label for="who-input">New user</label>
        <div class="who-row">
          <input id="who-input" maxlength="40" autocomplete="off" placeholder="Your name">
          <button type="submit">Create</button>
        </div>
        <p class="who-error" role="alert" hidden></p>
      </form>
    </div>`;
    document.body.append(overlay);
    const done = user => {
      overlay.remove();
      resolve(user);
    };
    overlay.querySelectorAll('.who-user').forEach(button => button.addEventListener('click', () => {
      done(users.find(u => u.id === button.dataset.id));
    }));
    overlay.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      const input = overlay.querySelector('#who-input');
      const error = overlay.querySelector('.who-error');
      const name = input.value.trim().replace(/\s+/g, ' ');
      if (!name) {
        error.textContent = 'Type a name first.';
        error.hidden = false;
        return;
      }
      const existing = users.find(u => u.name.toLowerCase() === name.toLowerCase());
      if (existing) {
        error.textContent = `“${existing.name}” already exists — pick it from the list above.`;
        error.hidden = false;
        return;
      }
      const user = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), name };
      // The first profile inherits pre-profile progress only in the Original bank.
      if (!users.length) {
        try {
          const legacy = localStorage.getItem(legacyKey);
          if (legacy) localStorage.setItem(userStoreKey(user.id), legacy);
        } catch { /* nothing to migrate */ }
      }
      writeUsers([...users, user]);
      done(user);
    });
    (overlay.querySelector('.who-user') || overlay.querySelector('#who-input')).focus();
  });
}

function readStoredDeck() {
  try { return localStorage.getItem(DECK_STORAGE_KEY); } catch { return null; }
}

function chooseDeck(preferred) {
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'who-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'deck-title');
    overlay.innerHTML = `<div class="who-card">
      <h2 id="deck-title">Choose a deck</h2>
      <p class="muted">Each deck saves your progress separately.</p>
      <div class="who-list">${DECKS.map(info => `
        <button type="button" class="who-user" data-deck="${esc(info.key)}">
          <span><strong>${esc(info.name)}</strong>
          <small>${info.key === 'ap2' ? 'Questions in test-style formats' : 'The original set of practice questions'}</small></span>
        </button>`).join('')}</div>
    </div>`;
    document.body.append(overlay);
    const buttons = [...overlay.querySelectorAll('[data-deck]')];
    buttons.forEach(button => button.addEventListener('click', () => {
      overlay.remove();
      resolve(button.dataset.deck);
    }));
    (buttons.find(button => button.dataset.deck === preferred) ?? buttons[0]).focus();
  });
}

// Keep the current profile when switching decks from the header.
function switchDeck(event) {
  try {
    save();
    localStorage.setItem(DECK_STORAGE_KEY, event.target.value);
    if (currentUser) sessionStorage.setItem(CONTINUE_USER_KEY, currentUser.id);
  } catch { $('#storage-warning').hidden = false; }
  const url = new URL(location.href);
  url.searchParams.set('deck', event.target.value);
  history.replaceState(null, '', url);
  location.reload();
}

// After a deck switch the same user continues without the "Who's studying?" dialog.
function continuingUser() {
  let continueId = null;
  try {
    continueId = sessionStorage.getItem(CONTINUE_USER_KEY);
    sessionStorage.removeItem(CONTINUE_USER_KEY);
  } catch { /* no session storage: show the dialog */ }
  return continueId ? readUsers().find(u => u.id === continueId) : null;
}

async function start() {
  const preferred = pickDeck(location.search, readStoredDeck());
  const continuing = continuingUser();
  const user = continuing ?? await chooseUser();
  deck = deckInfo(continuing ? preferred : await chooseDeck(preferred));
  try { localStorage.setItem(DECK_STORAGE_KEY, deck.key); } catch { /* the choice only lasts this visit */ }
  const url = new URL(location.href);
  if (url.searchParams.has('deck')) {
    url.searchParams.set('deck', deck.key);
    history.replaceState(null, '', url);
  }
  document.title = 'BIOL 2302 Study · ' + deck.name;
  data = await loadBank(deck);
  if (data.schemaVersion !== 1 || !data.questions.length) throw new Error('Invalid question data.');
  if (deck.key === 'v1') data = withOriginalVideos(data);
  byId = new Map(data.questions.map(q => [q.id,q]));
  units = new Map(data.units.map(u => [u.id,u]));
  chapters = new Map(data.chapters.map(c => [c.id,c]));
  if (window.matchMedia('(max-width: 650px)').matches) $('#chapter-panel').open = false;
  $('.top-inner').insertAdjacentHTML('beforeend', `<div class="who-now" id="who-now" hidden>
    <span class="who-label">Studying as <strong id="who-name"></strong></span>
    <button type="button" id="switch-user">Switch user</button>
    <label class="deck-switch"><span class="who-label">Deck</span>
      <select id="deck-select">${DECKS.map(d => `<option value="${d.key}" ${d.key === deck.key ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select>
    </label></div>`);
  $('#deck-select').addEventListener('change', switchDeck);
  useUser(user);
  $('#switch-user').addEventListener('click', () => {
    save();
    location.reload();
  });
  $('#unit-filter').insertAdjacentHTML('beforeend',
    data.chapters.map(c => `<option value="${c.id}">Ch ${c.number} · ${esc(c.name)}</option>`).join(''));
  $('#unit-filter').addEventListener('change',event => {
    view.filter = event.target.value;
    if (view.mode === 'learn') { view.learnUnit = view.filter; openLearn(); } else openBrowse();
  });
  $('#search-box').addEventListener('input',event => {
    view.search = event.target.value;
    openBrowse();
  });
  $('#browse-mode').addEventListener('click',() => openBrowse());
  $('#learn-mode').addEventListener('click',() => openLearn());
  $('#test-mode').addEventListener('click',() => openTest());
  openBrowse();
}

start().catch(error => {
  $('#surface').innerHTML = `<div class="sheet notice" role="alert">
    <h2>The study app could not load</h2><p>${esc(error.message)}</p>
    <p>Extract the complete repository and open the address printed by <code>npm start</code>.</p>
  </div>`;
});
