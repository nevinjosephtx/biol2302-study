import { mountVideo, watchUrl } from './youtube.mjs?v=decks-1';

const input = new URLSearchParams(location.search);
const start = Number(input.get('start'));
const item = {
  id: input.get('id') ?? '',
  startSeconds: Number.isFinite(start) && start > 0 ? Math.floor(start) : 0,
  title: 'YouTube study video',
};
const feedback = document.querySelector('#pip-feedback');
const status = document.querySelector('#pip-status');
const actions = document.querySelector('#pip-actions');
const screen = document.querySelector('#pip-screen');
let unmount;

function report(message, canRetry) {
  feedback.hidden = !message;
  status.textContent = message;
  actions.hidden = !canRetry;
}

function play() {
  unmount?.();
  if (!/^[A-Za-z0-9_-]{11}$/.test(item.id)) {
    report('This question does not have a valid YouTube address.',false);
    return;
  }
  unmount = mountVideo(screen,item,report);
}

document.querySelector('#pip-retry').addEventListener('click',play);
document.querySelector('#pip-copy').addEventListener('click',async () => {
  const url = watchUrl(item);
  try {
    await navigator.clipboard.writeText(url);
    report('Video address copied.',true);
  } catch {
    report(url,true);
  }
});
window.addEventListener('pagehide',() => unmount?.());
play();
