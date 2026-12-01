import { mountVideo } from './youtube.mjs?v=decks-1';

const panel = document.querySelector('#mini-player');
const bar = panel.querySelector('.player-bar');
const handle = document.querySelector('#player-grip');
const closeButton = document.querySelector('#player-close');
const screen = document.querySelector('#player-screen');
const title = document.querySelector('#player-title');
const status = document.querySelector('#player-status');
const actions = document.querySelector('#player-actions');

let current = null;
let trigger = null;
let unmount = null;
let drag = null;

function showStatus(text, showActions = false) {
  status.textContent = text;
  status.hidden = !text;
  actions.hidden = !showActions;
  if (panel.style.left && !panel.hidden) {
    const bounds = panel.getBoundingClientRect();
    place(bounds.left, bounds.top);
  }
}

function place(x, y) {
  const maxX = Math.max(0, window.innerWidth - panel.offsetWidth);
  const maxY = Math.max(0, window.innerHeight - panel.offsetHeight);
  panel.style.right = 'auto';
  panel.style.bottom = 'auto';
  panel.style.left = Math.max(0, Math.min(x, maxX)) + 'px';
  panel.style.top = Math.max(0, Math.min(y, maxY)) + 'px';
}

function openInline(video, button = trigger) {
  unmount?.();
  current = video;
  trigger = button;
  panel.hidden = false;
  title.textContent = video.title;
  title.title = video.title;
  unmount = mountVideo(screen,video,showStatus);
  const bounds = panel.getBoundingClientRect();
  place(bounds.left, bounds.top);
  closeButton.focus();
}

function closeVideo(restoreFocus = true) {
  unmount?.();
  unmount = null;
  panel.hidden = true;
  current = null;
  if (restoreFocus && trigger?.isConnected) trigger.focus();
}

export async function openVideo(video, button) {
  if (!/^[A-Za-z0-9_-]{11}$/.test(video.id)) return;
  const api = window.documentPictureInPicture;
  if (api) {
    try {
      const pip = api.window ?? await api.requestWindow({ width: 436, height: 258 });
      const doc = pip.document;
      doc.title = video.title;
      doc.body.style.margin = '0';
      doc.body.style.background = '#08151f';
      const direct = new URL('video.html',location.href);
      direct.searchParams.set('id',video.id);
      direct.searchParams.set('start',String(video.startSeconds ?? 0));
      const frame = doc.createElement('iframe');
      frame.title = video.title;
      frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.src = direct.toString();
      frame.style.width = '100vw';
      frame.style.height = '100vh';
      frame.style.border = '0';
      frame.style.display = 'block';
      doc.body.replaceChildren(frame);
      if (!panel.hidden) closeVideo(false);
      return;
    } catch {
      // A browser can disable native Picture-in-Picture. Keep the video in the study page.
      api.window?.close();
    }
  }
  openInline(video,button);
}

closeButton.addEventListener('click', () => closeVideo());
document.querySelector('#player-retry').addEventListener('click', () => {
  if (current) openInline(current,trigger);
});
document.querySelector('#player-copy').addEventListener('click', async () => {
  if (!current) return;
  try {
    await navigator.clipboard.writeText(current.url);
    showStatus('Video address copied.', true);
  } catch {
    showStatus(current.url, true);
  }
});

bar.addEventListener('pointerdown', event => {
  if (event.button !== 0 || event.target.closest('#player-close')) return;
  const bounds = panel.getBoundingClientRect();
  drag = { id: event.pointerId, dx: event.clientX - bounds.left, dy: event.clientY - bounds.top };
  bar.setPointerCapture(event.pointerId);
});
bar.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  place(event.clientX - drag.dx, event.clientY - drag.dy);
});
bar.addEventListener('lostpointercapture', () => { drag = null; });
handle.addEventListener('keydown', event => {
  const directions = { ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1] };
  const move = directions[event.key];
  if (!move) return;
  event.preventDefault();
  const bounds = panel.getBoundingClientRect();
  const amount = event.shiftKey ? 40 : 12;
  place(bounds.left + move[0] * amount, bounds.top + move[1] * amount);
});
window.addEventListener('resize', () => {
  if (panel.hidden) return;
  const bounds = panel.getBoundingClientRect();
  place(bounds.left, bounds.top);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !panel.hidden && panel.contains(document.activeElement)) closeVideo();
});
