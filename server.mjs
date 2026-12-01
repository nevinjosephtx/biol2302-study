import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';

const routes = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.mjs', ['app.mjs', 'text/javascript; charset=utf-8']],
  ['/study.mjs', ['study.mjs', 'text/javascript; charset=utf-8']],
  ['/learn-session.mjs', ['learn-session.mjs', 'text/javascript; charset=utf-8']],
  ['/practice.mjs', ['practice.mjs', 'text/javascript; charset=utf-8']],
  ['/guide.mjs', ['guide.mjs', 'text/javascript; charset=utf-8']],
  ['/player.mjs', ['player.mjs', 'text/javascript; charset=utf-8']],
  ['/youtube.mjs', ['youtube.mjs', 'text/javascript; charset=utf-8']],
  ['/video.mjs', ['video.mjs', 'text/javascript; charset=utf-8']],
  ['/video.html', ['video.html', 'text/html; charset=utf-8']],
  ['/slides.mjs', ['slides.mjs', 'text/javascript; charset=utf-8']],
  ['/decks.mjs', ['decks.mjs', 'text/javascript; charset=utf-8']],
  ['/video-references.mjs', ['video-references.mjs', 'text/javascript; charset=utf-8']],
  // Compressed data files: the JSON routes are gunzipped here; the raw .gz routes serve the file as stored.
  ['/questions.json', ['BIOL2302_Questions.json.gz', 'application/json; charset=utf-8', 'gunzip']],
  ['/deck2.json', ['AP2_Concept_Deck.json.gz', 'application/json; charset=utf-8', 'gunzip']],
  ['/BIOL2302_Questions.json.gz', ['BIOL2302_Questions.json.gz', 'application/gzip']],
  ['/AP2_Concept_Deck.json.gz', ['AP2_Concept_Deck.json.gz', 'application/gzip']],
  ['/health', [null, 'text/plain; charset=utf-8']],
]);
// Lecture slide images: /slides/<deck>/<NNN>.webp (fixed pattern, so no path traversal).
for (const [deck, count] of [['IM', 96], ['RS', 106], ['DG', 94], ['UR', 68], ['RP', 59]]) {
  for (let n = 1; n <= count; n++) {
    const file = `slides/${deck}/${String(n).padStart(3, '0')}.webp`;
    routes.set('/' + file, [file, 'image/webp']);
  }
}
const decompress = promisify(gunzip);
const gunzipped = new Map();
function loadGunzipped(file) {
  if (!gunzipped.has(file)) {
    const pending = readFile(new URL(file, import.meta.url)).then(decompress).catch(error => {
      gunzipped.delete(file);
      throw error;
    });
    gunzipped.set(file, pending);
  }
  return gunzipped.get(file);
}

const port = Number(process.env.PORT || '4173');
const host = '127.0.0.1';
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a number from 1 to 65535.');
}

const server = createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  if (req.headers.host !== `${host}:${port}` && req.headers.host !== `localhost:${port}`) {
    res.writeHead(400).end('Use the local study address.');
    return;
  }
  const route = routes.get(req.url.split('?')[0]);
  if (!route) {
    res.writeHead(404).end();
    return;
  }

  const [file, type, transform] = route;
  try {
    let body;
    if (file === null) {
      body = Buffer.from('biol2302-study');
    } else if (transform === 'gunzip') {
      body = await loadGunzipped(file);
    } else {
      body = await readFile(new URL(file, import.meta.url));
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': body.length,
      'Cache-Control': file?.startsWith('slides/') ? 'max-age=86400' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Content-Security-Policy': [
        "default-src 'self'",
        "script-src 'self' https://www.youtube.com https://s.ytimg.com",
        "style-src 'self'",
        "img-src 'self' data:",
        "frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com",
        "object-src 'none'",
        "base-uri 'none'",
        file === 'video.html' ? "frame-ancestors 'self'" : "frame-ancestors 'none'",
      ].join('; '),
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(500).end('A required study file could not be read. Extract the complete ZIP and try again.');
  }
});

server.on('error', error => {
  console.error(error.code === 'EADDRINUSE'
    ? `Port ${port} is already in use. Close the other server or set PORT to a free port.`
    : error.message);
  process.exitCode = 1;
});
server.listen(port, host, () => console.log(`BIOL 2302 study app � http://${host}:${port}`));
