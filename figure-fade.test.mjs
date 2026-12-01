import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { displayText, figureAssetId } from './guide.mjs';

// app.mjs starts itself on import, so the figure code is read from its source and evaluated here.
const src = readFileSync(new URL('./app.mjs', import.meta.url), 'utf8');
const start = src.indexOf('// Before answering, figures use');
const end = src.indexOf('// Enlarge, reveal and picture-mode controls');
assert.ok(start > 0 && end > start, 'figure section markers found in app.mjs');
const pictureHelpers = src.slice(src.indexOf('const hasPicture ='), src.indexOf('\n', src.indexOf('const pictureRequired =')));
const section = pictureHelpers + '\n' + src.slice(start, end);

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[ch]);

function makeFigure({ assets, imageMode, view }) {
  const data = { assets };
  const factory = new Function('data', 'imageMode', 'view', 'esc', 'displayText', 'figureAssetId',
    `${section}\nreturn figureMarkup;`);
  const figureMarkup = factory(data, imageMode, view, esc, displayText, figureAssetId);
  return figureMarkup;
}

const assetsFor = q => ({
  [q.image.assetId]: { mimeType: 'image/png', data: 'ORIGINAL' },
  [q.image.redactedAssetId]: { mimeType: 'image/png', data: 'REDACTED' },
});

const bank = JSON.parse(gunzipSync(readFileSync(new URL('./BIOL2302_Questions.json.gz', import.meta.url))));
const withRedacted = bank.questions.find(q => q.image?.redactedAssetId && q.image?.assetId);
const plainFigure = bank.questions.find(q => q.image?.assetId && !q.image?.redactedAssetId);
assert.ok(withRedacted, 'bank has a figure with a redacted asset');

// Only the visible figure frame: the enlarge dialog keeps its own img, which is not counted.
const imgs = html => [...html.split('<dialog')[0].matchAll(/<img\b[^>]*>/g)].map(m => m[0]);

test('before answering, the figure shows one image: the redacted version', () => {
  const q = withRedacted;
  const view = { response: null, revealed: false };
  const html = makeFigure({ assets: assetsFor(q), imageMode: 'on', view })(q);
  const list = imgs(html);
  assert.equal(list.length, 1);
  assert.match(list[0], /REDACTED/);
  assert.equal(list[0].includes('ORIGINAL'), false);
  assert.doesNotMatch(html, /figure-fade|fading|fade-base/);
});

test('the first render after answering stacks redacted under original and marks the fade once', () => {
  const q = withRedacted;
  const view = { response: { correct: true }, revealed: false };
  const render = makeFigure({ assets: assetsFor(q), imageMode: 'on', view });
  const html = render(q);
  const list = imgs(html);
  assert.equal(list.length, 2);
  assert.match(html, /<figure class="visual figure-fade">/);
  assert.match(list[0], /fade-base/);
  assert.match(list[1], /fade-top fading/);
  assert.equal(view.figureFaded, q.id);
  assert.match(html, /id="figure-preview"/);
  assert.match(html, /<dialog id="figure-dialog"/);
});

test('re-rendering the same answer (e.g. star toggle) keeps the settled picture and does not restart the fade', () => {
  const q = withRedacted;
  const view = { response: { correct: false }, revealed: false };
  const render = makeFigure({ assets: assetsFor(q), imageMode: 'on', view });
  render(q);
  const again = render(q);
  const list = imgs(again);
  assert.equal(list.length, 2);
  assert.doesNotMatch(again, /fading/);
  assert.match(list[1], /fade-top/);
});

test('a new answer after the answer was retracted fades again', () => {
  const q = withRedacted;
  const view = { response: { correct: true }, revealed: false };
  const render = makeFigure({ assets: assetsFor(q), imageMode: 'on', view });
  render(q);
  view.response = null;
  render(q);
  view.response = { correct: true };
  assert.match(render(q), /fade-top fading/);
});

test('when the figure was hidden before answering, the original is shown alone with no fade', () => {
  const q = withRedacted;
  const view = { response: { correct: true }, revealed: false };
  const html = makeFigure({ assets: assetsFor(q), imageMode: 'reveal', view })(q);
  const list = imgs(html);
  assert.equal(list.length, 1);
  assert.match(list[0], /ORIGINAL/);
  assert.equal(list[0].includes('REDACTED'), false);
  assert.doesNotMatch(html, /figure-fade|fading|fade-base/);
});

test('a figure revealed by tap before answering crossfades after the answer', () => {
  const q = withRedacted;
  const view = { response: { correct: true }, revealed: true };
  const html = makeFigure({ assets: assetsFor(q), imageMode: 'reveal', view })(q);
  assert.equal(imgs(html).length, 2);
  assert.match(html, /fade-top fading/);
});

test('a question with no redacted asset shows just the original, with no fade', () => {
  assert.ok(plainFigure, 'bank has a figure without a redacted asset');
  const q = plainFigure;
  const view = { response: { correct: true }, revealed: false };
  const assets = { [q.image.assetId]: { mimeType: 'image/png', data: 'ORIGINAL' } };
  const html = makeFigure({ assets, imageMode: 'on', view })(q);
  assert.equal(imgs(html).length, 1);
  assert.doesNotMatch(html, /figure-fade|fading|fade-base/);
});

test('the figure CSS has no blur and reduced motion turns the fade off', async () => {
  const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /filter:\s*blur/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.notecard, \.figure-fade \.fade-top\.fading/);
});
