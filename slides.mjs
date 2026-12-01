// Floating in-page lecture-slide viewer (no new tab or window).
// - drag it anywhere by its top bar (mouse, pen or touch)
// - arrows step through nearby slides; a saved set steps through only its slides
// - "Full screen" fills the page; a saved set then scrolls through all of its slides
// - "Save" stores only a slide reference (deck + page numbers)

const slideUrl = (deck, page) => `slides/${deck}/${String(page).padStart(3, '0')}.webp`;

let panel, titleEl, stage, img, scroller, countEl, prevBtn, nextBtn, saveBtn, expandBtn, closeBtn, bar;
let state = null;     // { deck, pages|null, index, page, slideCount, title, saveable, onSave, isSaved, trigger }
let drag = null;

function build() {
  panel = document.createElement('section');
  panel.className = 'slide-player';
  panel.id = 'slide-player';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Lecture slide viewer');
  panel.innerHTML = `
    <div class="slide-bar">
      <span class="slide-grip" aria-hidden="true">⠿</span>
      <span class="slide-title"></span>
      <button type="button" class="slide-icon" data-act="expand" aria-label="Full screen" title="Full screen">⤢</button>
      <button type="button" class="slide-icon slide-close" data-act="close" aria-label="Close slide viewer" title="Close">×</button>
    </div>
    <div class="slide-stage"><img alt="" decoding="async"></div>
    <div class="slide-scroll" hidden></div>
    <div class="slide-controls">
      <button type="button" class="slide-nav" data-act="prev" aria-label="Previous slide">‹</button>
      <span class="slide-count" aria-live="polite"></span>
      <button type="button" class="slide-nav" data-act="next" aria-label="Next slide">›</button>
      <button type="button" class="slide-save" data-act="save">☆ Save</button>
    </div>`;
  document.body.append(panel);
  bar = panel.querySelector('.slide-bar');
  titleEl = panel.querySelector('.slide-title');
  stage = panel.querySelector('.slide-stage');
  img = stage.querySelector('img');
  scroller = panel.querySelector('.slide-scroll');
  countEl = panel.querySelector('.slide-count');
  prevBtn = panel.querySelector('[data-act=prev]');
  nextBtn = panel.querySelector('[data-act=next]');
  saveBtn = panel.querySelector('[data-act=save]');
  expandBtn = panel.querySelector('[data-act=expand]');
  closeBtn = panel.querySelector('[data-act=close]');

  prevBtn.addEventListener('click', () => step(-1));
  nextBtn.addEventListener('click', () => step(1));
  closeBtn.addEventListener('click', () => closeSlides());
  expandBtn.addEventListener('click', () => setExpanded(!panel.classList.contains('expanded')));
  saveBtn.addEventListener('click', () => {
    if (!state?.onSave) return;
    state.onSave();
    paint();
  });
  stage.addEventListener('dblclick', () => setExpanded(!panel.classList.contains('expanded')));

  // Swipe left/right on the slide to step (phones).
  let swipe = null;
  stage.addEventListener('pointerdown', e => { swipe = { x: e.clientX, y: e.clientY }; });
  stage.addEventListener('pointerup', e => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
  });

  bar.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button') || panel.classList.contains('expanded')) return;
    const r = panel.getBoundingClientRect();
    drag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
    bar.setPointerCapture(e.pointerId);
  });
  bar.addEventListener('pointermove', e => {
    if (drag?.id === e.pointerId) place(e.clientX - drag.dx, e.clientY - drag.dy);
  });
  bar.addEventListener('lostpointercapture', () => { drag = null; });

  panel.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (panel.classList.contains('expanded')) setExpanded(false);
      else closeSlides();
    }
  });
  window.addEventListener('resize', () => {
    if (!panel.hidden && !panel.classList.contains('expanded')) {
      const r = panel.getBoundingClientRect();
      place(r.left, r.top);
    }
  });
}

function place(x, y) {
  const maxX = Math.max(0, window.innerWidth - panel.offsetWidth);
  const maxY = Math.max(0, window.innerHeight - panel.offsetHeight);
  panel.style.left = Math.max(0, Math.min(x, maxX)) + 'px';
  panel.style.top = Math.max(0, Math.min(y, maxY)) + 'px';
  panel.style.right = 'auto';
  panel.style.bottom = 'auto';
}

function currentPage() {
  return state.pages ? state.pages[state.index] : state.page;
}

function step(delta) {
  if (!state) return;
  if (state.pages) {
    state.index = Math.max(0, Math.min(state.pages.length - 1, state.index + delta));
  } else {
    state.page = Math.max(1, Math.min(state.slideCount, state.page + delta));
  }
  paint();
}

function preload(page) {
  if (page >= 1 && page <= state.slideCount) new Image().src = slideUrl(state.deck, page);
}

function paint() {
  const page = currentPage();
  img.src = slideUrl(state.deck, page);
  img.alt = `${state.chapterName} lecture slide ${page}`;
  titleEl.textContent = state.title;
  titleEl.title = state.title;
  if (state.pages) {
    countEl.textContent = `Slide ${page} · ${state.index + 1} of ${state.pages.length}`;
    prevBtn.disabled = state.index === 0;
    nextBtn.disabled = state.index === state.pages.length - 1;
    preload(state.pages[state.index + 1]);
  } else {
    countEl.textContent = `Slide ${page} of ${state.slideCount}`;
    prevBtn.disabled = page <= 1;
    nextBtn.disabled = page >= state.slideCount;
    preload(page + 1);
    preload(page - 1);
  }
  if (state.onSave) {
    const saved = state.isSaved();
    saveBtn.hidden = false;
    saveBtn.textContent = saved ? '★ Saved' : '☆ Save';
    saveBtn.classList.toggle('on', saved);
    saveBtn.setAttribute('aria-pressed', String(saved));
    saveBtn.title = saved ? 'Remove these slides from Saved' : `Save slide${state.savePages.length > 1 ? 's' : ''} ${state.savePages.join(', ')} to Saved`;
  } else {
    saveBtn.hidden = true;
  }
  if (panel.classList.contains('expanded') && state.pages) fillScroller();
}

function fillScroller() {
  scroller.innerHTML = state.pages.map(p =>
    `<figure><img src="${slideUrl(state.deck, p)}" alt="${state.chapterName} lecture slide ${p}" loading="lazy">
      <figcaption>Slide ${p}</figcaption></figure>`).join('');
}

function setExpanded(on) {
  panel.classList.toggle('expanded', on);
  expandBtn.textContent = on ? '⤡' : '⤢';
  expandBtn.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
  expandBtn.title = on ? 'Exit full screen' : 'Full screen';
  const scrolling = on && state?.pages && state.pages.length > 1;
  scroller.hidden = !scrolling;
  stage.hidden = scrolling;
  if (scrolling) fillScroller();
  if (!on) {
    const r = panel.getBoundingClientRect();
    place(r.left, r.top);
  }
}

/**
 * Open the viewer.
 * opts: { deck, slideCount, chapterName, title, start, pages?, onSave?, isSaved?, savePages?, trigger? }
 *   pages given  -> saved-set mode (step through only those slides)
 *   pages absent -> deck mode starting at `start`
 */
export function openSlides(opts) {
  if (!panel) build();
  const wasHidden = panel.hidden;
  state = {
    deck: opts.deck, slideCount: opts.slideCount, chapterName: opts.chapterName, title: opts.title,
    pages: opts.pages ?? null, index: 0, page: opts.start ?? 1,
    onSave: opts.onSave ?? null, isSaved: opts.isSaved ?? (() => false), savePages: opts.savePages ?? [],
    trigger: opts.trigger ?? null,
  };
  panel.classList.toggle('saved-set', Boolean(state.pages));
  panel.hidden = false;
  setExpanded(false);
  if (wasHidden) {
    const w = Math.min(window.innerWidth - 16, 460);
    panel.style.width = w + 'px';
    const left = window.innerWidth <= 650 ? (window.innerWidth - w) / 2 : window.innerWidth - w - 18;
    place(left, window.innerHeight - panel.offsetHeight - 16);
  }
  paint();
  const r = panel.getBoundingClientRect();
  place(r.left, Math.min(r.top, window.innerHeight - panel.offsetHeight - 8));
  closeBtn.focus();
}

export function closeSlides() {
  if (!panel || panel.hidden) return;
  panel.classList.remove('expanded');
  panel.hidden = true;
  const trigger = state?.trigger;
  state = null;
  if (trigger?.isConnected) trigger.focus();
}

export function refreshSlides() {
  if (panel && !panel.hidden && state) paint();
}

export { slideUrl };
