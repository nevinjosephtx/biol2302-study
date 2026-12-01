import {
  BINS, availableUnit, binOf, gradeWritten, nextCheckIn, nextLearn, overrideAnswer,
  readProgress, recordAnswer, saveCheckIn, unitTopicStats,
} from './study.mjs';
import { openVideo } from './player.mjs';

const $ = selector => document.querySelector(selector);
const $all = selector => [...document.querySelectorAll(selector)];
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[ch]);
// Progress is stored per user, in this browser, on this computer (localStorage).
// It survives refreshes and restarts and is only changed by answering/overriding.
const legacyKey = 'biol2302-study-progress-v1';
const usersKey = 'biol2302-study-users-v1';
const userStoreKey = id => legacyKey + ':user:' + id;
let storeKey = null;
let currentUser = null;
const binLabels = { default:'Default', correct:'Correct', incorrect:'Incorrect' };
const view = {
  mode:'browse', bin:'default', filter:'', search:'', learnUnit:'',
  learnFormat:'mixed', browseFormat:'mc', format:'mc', question:null, response:null,
  choice:null, writing:'', checkIn:null,
};
let data;
let byId;
let units;
let progress;

function save() {
  if (!storeKey) return;
  try {
    localStorage.setItem(storeKey, JSON.stringify(progress));
  } catch {
    $('#storage-warning').hidden = false;
  }
}

function browseList() {
  const search = view.search.trim().toLowerCase();
  return data.questions.filter(q => binOf(progress, q.id) === view.bin
    && (!view.filter || q.unitId === view.filter)
    && (!search || (q.id + ' ' + q.title + ' ' + q.multipleChoice.prompt + ' ' + q.freeResponse.prompt)
      .toLowerCase().includes(search)));
}

function initQuestion(question) {
  view.question = question;
  view.response = null;
  view.choice = null;
  view.writing = '';
  if (view.mode === 'browse') {
    view.format = view.browseFormat;
  } else if (view.learnFormat !== 'mixed') {
    view.format = view.learnFormat;
  } else {
    const record = question && progress.records[question.id];
    view.format = record?.correctCount > 0 || (record?.attempts ?? 0) >= 2 ? 'fr' : 'mc';
  }
}

function openBrowse(question = null) {
  view.mode = 'browse';
  view.checkIn = null;
  if (question) view.bin = binOf(progress, question.id);
  initQuestion(question ?? browseList()[0] ?? null);
  render();
}

function openLearn({ exclude = null, ahead = false } = {}) {
  view.mode = 'learn';
  view.checkIn = nextCheckIn(data, progress);
  const question = view.checkIn ? null : nextLearn(data, progress, {
    exclude, ahead, unitId: view.learnUnit || null,
  });
  initQuestion(question);
  render();
}

function renderRail() {
  const counts = { default:0, correct:0, incorrect:0 };
  data.questions.forEach(q => counts[binOf(progress,q.id)]++);
  $('#bin-buttons').innerHTML = BINS.map(bin => `
    <button type="button" class="bin ${view.mode === 'browse' && view.bin === bin ? 'active' : ''}"
      aria-pressed="${view.mode === 'browse' && view.bin === bin}" data-bin="${bin}">
      <span>${binLabels[bin]}</span><span>${counts[bin]}</span>
    </button>`).join('');
  $all('[data-bin]').forEach(button => button.addEventListener('click', () => {
    view.bin = button.dataset.bin;
    openBrowse();
    $(`[data-bin="${view.bin}"]`)?.focus();
  }));

  const visible = browseList();
  $('#list-status').textContent = visible.length + (visible.length === 1 ? ' question' : ' questions');
  const list = $('#question-list');
  const scroll = list.scrollTop;
  list.innerHTML = visible.map(q => `
    <button type="button" data-card="${q.id}" class="${view.question?.id === q.id ? 'active' : ''}"
      ${view.question?.id === q.id ? 'aria-current="true"' : ''}>
      <strong>${q.priority === 'HIGH' ? '★ ' : ''}${q.id}</strong>
      <span>${esc(q.title)}</span>
    </button>`).join('');
  list.scrollTop = scroll;
  list.querySelectorAll('[data-card]').forEach(button => {
    button.addEventListener('click', () => {
      openBrowse(byId.get(button.dataset.card));
      $('#question-heading')?.focus();
    });
  });
}

function renderSummary() {
  $('#browse-mode').classList.toggle('active',view.mode === 'browse');
  $('#learn-mode').classList.toggle('active',view.mode === 'learn');
  $('#browse-mode').setAttribute('aria-pressed',String(view.mode === 'browse'));
  $('#learn-mode').setAttribute('aria-pressed',String(view.mode === 'learn'));
  const el = $('#summary');
  if (view.mode === 'browse') {
    el.innerHTML = `<div class="summary"><p><strong>${binLabels[view.bin]} bin</strong> · ${browseList().length} available</p>
      <p>${data.questions.length} questions in the study bank</p></div>`;
    return;
  }
  const mastered = Object.values(progress.records).filter(r => r.mastered).length;
  const active = view.learnUnit || availableUnit(data, progress);
  const firstPass = active ? data.questions.filter(q => q.unitId === active && progress.learned[q.id]).length : null;
  const activeInfo = active
    ? ` · ${esc(units.get(active).name)} first pass ${firstPass}/${units.get(active).questionCount}`
    : '';
  const opts = (items, selected) => items.map(([id,name]) =>
    `<option value="${id}" ${selected === id ? 'selected' : ''}>${esc(name)}</option>`).join('');
  el.innerHTML = `<div class="summary">
    <p><strong>${mastered} / ${data.questions.length} mastered</strong>${activeInfo}</p>
    <div class="learn-controls">
      <label class="visually-hidden" for="learn-unit">Learn unit</label>
      <select id="learn-unit">${opts([['','All units'],...data.units.map(u => [u.id,u.name])],view.learnUnit)}</select>
      <label class="visually-hidden" for="learn-format">Learn answer format</label>
      <select id="learn-format">${opts([['mixed','Mixed formats'],['mc','Multiple choice'],['fr','Free response']],view.learnFormat)}</select>
    </div></div>`;
  $('#learn-unit').addEventListener('change', event => {
    view.learnUnit = event.target.value;
    openLearn();
    $('#learn-unit')?.focus();
  });
  $('#learn-format').addEventListener('change', event => {
    view.learnFormat = event.target.value;
    if (!view.response && view.question) initQuestion(view.question);
    render();
    $('#learn-format')?.focus();
  });
}

function renderCheckIn(u) {
  const topics = unitTopicStats(data, progress, u.id);
  $('#surface').innerHTML = `
    <article class="sheet">
      <p class="eyebrow">${esc(u.name)} · First pass complete</p>
      <h2 tabindex="-1" id="question-heading">What do you need the most help with?</h2>
      <p class="checkin-help">Pick any concepts you want to see sooner. Topics with more missed answers appear first.</p>
      <form id="check-in-form">
        <fieldset class="topic-list">
          <legend class="visually-hidden">Concepts to prioritize</legend>
          ${topics.map(c => `<label class="topic">
            <input type="checkbox" name="topic" value="${c.id}">
            <span><strong>${esc(c.title)}</strong><small>${c.id} · ${c.misses} missed · ${c.mastered}/${c.questionCount} mastered</small></span>
          </label>`).join('')}
        </fieldset>
        <div class="row actions">
          <button type="submit" class="button primary">Prioritize and continue</button>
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
    finish(new FormData(event.currentTarget).getAll('topic'));
  });
  $('#skip-check-in').addEventListener('click',() => finish([]));
}

function renderEmpty() {
  const studying = view.mode === 'learn';
  const scope = view.learnUnit ? data.questions.filter(q => q.unitId === view.learnUnit) : data.questions;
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
  if (view.mode === 'browse') return choices;
  const offset = (q.number * 7 + (progress.records[q.id]?.attempts ?? 0) - Number(!!view.response && view.response.correct !== null)) % 4;
  return choices.slice(offset).concat(choices.slice(0,offset));
}

function timeLabel(seconds) {
  return seconds ? ' · ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,'0') : '';
}

function figureMarkup(q) {
  const asset = data.assets[q.image.assetId];
  if (!asset) return '';
  const url = 'data:' + asset.mimeType + ';base64,' + asset.data;
  return `<figure class="visual">
    <div class="figure-frame"><button type="button" id="figure-preview" aria-label="Enlarge lecture figure">
      <img src="${url}" alt="${esc(q.image.alt)}" decoding="async">
    </button></div>
    <figcaption>${esc(q.image.caption)}</figcaption>
    <dialog id="figure-dialog" class="preview-dialog" aria-label="Enlarged course figure">
      <form method="dialog" class="row"><button type="submit" class="button">Close figure</button></form>
      <img alt="${esc(q.image.alt)}">
    </dialog>
  </figure>`;
}

function answerMarkup(q) {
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
      <p class="muted">${esc(q.source.locator)}${q.source.pages.length ? ' · Source PDF p. ' + q.source.pages.join(', ') : ''}</p>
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
  return {
    previous: list.findLast(item => item.number < q.number),
    next: list.find(item => item.number > q.number) ?? list.find(item => item.id !== q.id),
  };
}

function renderQuestion(q) {
  const fromLearn = view.mode === 'learn';
  const neighbors = fromLearn ? null : browseNeighbors(q);
  const pending = view.response?.correct === null;
  const nextText = fromLearn ? 'Next review' : 'Next question';
  const format = view.format === 'fr' ? q.freeResponse : q.multipleChoice;
  const videoMarkup = q.video ? `<button type="button" class="video-trigger" id="watch-video"
    title="${esc(q.video.title)}"><span class="pip-icon" aria-hidden="true"></span>
    Picture-in-Picture${timeLabel(q.video.startSeconds)}</button>`
    : '<span class="muted">no verified video found</span>';
  $('#surface').innerHTML = `
    <article class="sheet">
      <div class="eyebrow">
        <span>${esc(units.get(q.unitId).name)} · ${q.priority === 'HIGH' ? '★ High priority · ' : ''}${q.id}</span>
        <span class="card-index">Question ${q.number} of ${data.questions.length}</span>
      </div>
      <h2 tabindex="-1" id="question-heading">${esc(q.title)}</h2>
      <div class="question-grid ${q.image.assetId ? '' : 'no-image'}">
        ${figureMarkup(q)}
        <div class="answer-pane">
          <div class="format" role="group" aria-label="Answer format">
            ${[['mc','Multiple choice'],['fr','Free response']].map(([key,label]) =>
              `<button type="button" class="${view.format === key ? 'active' : ''}" data-format="${key}"
                aria-pressed="${view.format === key}" ${view.response ? 'disabled' : ''}>${label}</button>`).join('')}
          </div>
          <p class="prompt">${esc(format.prompt)}</p>
          <p class="video-line">${videoMarkup}</p>
          ${q.figureCue ? `<details class="hint"><summary>Figure hint</summary><p>${esc(q.figureCue)}</p></details>` : ''}
          ${!q.image.assetId ? `<p class="muted">${esc(q.image.caption)}</p>` : ''}
          <form id="answer-form">
            ${answerMarkup(q)}
            ${view.response ? '' : `<div class="row actions">
              <button type="submit" class="button primary" id="check-answer" ${(view.format === 'fr' ? view.writing.trim() : view.choice) ? '' : 'disabled'}>Check answer</button>
              ${view.format === 'fr' ? '<button type="button" class="button subtle" id="show-answer">Show model answer</button>' : ''}
            </div>`}
          </form>
          ${feedbackMarkup(q)}
        </div>
      </div>
      <div class="question-footer">
        ${fromLearn ? '<span class="muted">Missed questions come back sooner.</span>'
          : `<button type="button" class="button" id="previous-question" ${neighbors.previous ? '' : 'disabled'}>Previous</button>`}
        <button type="button" class="button" id="next-question"
          ${pending || (fromLearn ? !view.response : !neighbors.next) ? 'disabled' : ''}>${nextText} →</button>
      </div>
    </article>`;

  $('#figure-preview')?.addEventListener('click',() => {
    const dialog = $('#figure-dialog');
    dialog.querySelector('img').src = $('#figure-preview img').src;
    dialog.showModal();
  });
  $('#watch-video')?.addEventListener('click',event => openVideo(q.video,event.currentTarget));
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
  const reveal = correct => {
    view.response = { correct };
    if (correct !== null) {
      recordAnswer(progress,q,correct,view.format,fromLearn);
      save();
    }
    render();
    $('#feedback')?.focus();
  };
  $('#answer-form').addEventListener('submit',event => {
    event.preventDefault();
    if (view.response) return;
    if (view.format === 'mc' && view.choice) {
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
    view.response.correct = !view.response.correct;
    overrideAnswer(progress,q,view.response.correct);
    save();
    render();
    $('#feedback')?.focus();
  });
  $('#retype')?.addEventListener('input',event => {
    const exactly = gradeWritten(q,event.target.value) === 'correct';
    $('#retype-state').textContent = exactly ? 'Matches the model answer.' : '';
  });
  $('#try-again')?.addEventListener('click',() => {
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

function render() {
  renderRail();
  renderSummary();
  if (view.checkIn) renderCheckIn(view.checkIn);
  else if (view.question) renderQuestion(view.question);
  else renderEmpty();
}

// Works with the local server (/questions.json) and with static hosting such as
// GitHub Pages, where the compressed bank is fetched and unzipped in the browser.
async function loadBank() {
  try {
    const response = await fetch('questions.json', { cache: 'no-cache' });
    if (response.ok && (response.headers.get('content-type') || '').includes('json')) return await response.json();
  } catch { /* fall through to the compressed file */ }
  const response = await fetch('BIOL2302_Questions.json.gz', { cache: 'no-cache' });
  if (!response.ok) throw new Error('Question data could not be loaded.');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(stream).text());
  }
  return JSON.parse(new TextDecoder().decode(bytes));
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

function userStats(user) {
  let p;
  try { p = readProgress(localStorage.getItem(userStoreKey(user.id))); } catch { p = readProgress(null); }
  const counts = { correct:0, incorrect:0 };
  for (const q of data.questions) {
    const bin = binOf(p, q.id);
    if (bin in counts) counts[bin] += 1;
  }
  return counts;
}

function useUser(user) {
  currentUser = user;
  storeKey = userStoreKey(user.id);
  try {
    progress = readProgress(localStorage.getItem(storeKey));
  } catch {
    progress = readProgress(null);
    $('#storage-warning').hidden = false;
  }
  $('#who-name').textContent = user.name;
  $('#who-now').hidden = false;
  document.title = 'BIOL 2302 Study · ' + user.name;
}

function chooseUser() {
  return new Promise(resolve => {
    const users = readUsers();
    const overlay = document.createElement('div');
    overlay.className = 'who-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'who-title');
    const list = users.map(u => {
      const s = userStats(u);
      return `<button type="button" class="who-user" data-id="${esc(u.id)}">
        <span class="who-avatar" aria-hidden="true">${esc(u.name.trim().charAt(0).toUpperCase() || '?')}</span>
        <span><strong>${esc(u.name)}</strong>
        <small>${s.correct} correct · ${s.incorrect} incorrect</small></span></button>`;
    }).join('');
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
      overlay.classList.add('closing');
      setTimeout(() => overlay.remove(), 180);
      useUser(user);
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
      // First user on a browser that used the app before profiles existed keeps that progress.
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

async function start() {
  data = await loadBank();
  if (data.schemaVersion !== 1 || !data.questions.length) throw new Error('Invalid question data.');
  byId = new Map(data.questions.map(q => [q.id,q]));
  units = new Map(data.units.map(u => [u.id,u]));
  $('.top-inner').insertAdjacentHTML('beforeend', `<div class="who-now" id="who-now" hidden>
    <span class="who-label">Studying as <strong id="who-name"></strong></span>
    <button type="button" id="switch-user">Switch user</button></div>`);
  await chooseUser();
  $('#switch-user').addEventListener('click', async () => {
    save();
    await chooseUser();
    view.bin = 'default';
    view.question = null;
    view.checkIn = null;
    openBrowse();
  });
  $('#unit-filter').insertAdjacentHTML('beforeend',
    data.units.map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join(''));
  $('#unit-filter').addEventListener('change',event => {
    view.filter = event.target.value;
    openBrowse();
  });
  $('#search-box').addEventListener('input',event => {
    view.search = event.target.value;
    openBrowse();
  });
  $('#browse-mode').addEventListener('click',() => openBrowse());
  $('#learn-mode').addEventListener('click',() => openLearn());
  openBrowse();
}

start().catch(error => {
  $('#surface').innerHTML = `<div class="sheet notice" role="alert">
    <h2>The study app could not load</h2><p>${esc(error.message)}</p>
    <p>Extract the complete repository and open the address printed by <code>npm start</code>.</p>
  </div>`;
});
