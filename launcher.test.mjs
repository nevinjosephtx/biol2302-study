import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';

// Every module the app imports must be bundled into the Windows launcher and served by both servers.
test('all imported modules are bundled and served by the launcher and local server', async () => {
  const files = (await readdir(new URL('.', import.meta.url))).filter(f => f.endsWith('.mjs') && !f.endsWith('.test.mjs'));
  const imported = new Set();
  for (const f of files) {
    const src = await readFile(new URL(f, import.meta.url), 'utf8');
    for (const m of src.matchAll(/from '\.\/([\w-]+\.mjs)'/g)) imported.add(m[1]);
  }
  imported.add('app.mjs'); imported.add('video.mjs');
  const builder = await readFile(new URL('build-launcher.py', import.meta.url), 'utf8');
  const server = await readFile(new URL('server.mjs', import.meta.url), 'utf8');
  const launcher = (await readFile(new URL('Start BIOL 2302 Study App.cmd', import.meta.url), 'utf8')).split('# BUNDLE START')[0];
  for (const m of imported) {
    assert.ok(builder.includes(`"${m}"`), `${m} missing from build-launcher.py`);
    assert.ok(server.includes(`'/${m}'`), `${m} missing from server.mjs routes`);
  }
  assert.match(launcher, /FullName -like '\*\.mjs'/, 'launcher must serve every bundled .mjs module');
});
