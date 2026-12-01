import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBackupProgress } from './progress-backup.mjs';
import { newProgress } from './study.mjs';

const backup = progress => JSON.stringify({ format: 'biol2302-progress', version: 1, progress });

test('an empty progress export round-trips through structural validation', () => {
  const progress = newProgress();
  assert.deepEqual(parseBackupProgress(backup(progress)), progress);
});

test('restore rejects malformed progress instead of silently resetting it', () => {
  const progress = newProgress();
  for (const override of [{ version: 99 }, { turn: -1 }, { records: [] }, { focus: null }]) {
    assert.throws(() => parseBackupProgress(backup({ ...progress, ...override })));
  }
});

test('restore rejects malformed answer records and saved slides', () => {
  const progress = newProgress();
  assert.throws(() => parseBackupProgress(backup({ ...progress, records: { q: null } })), /answer record/);
  assert.throws(() => parseBackupProgress(backup({ ...progress, saved: [{ id: 'q', deck: 'IM', pages: [0] }] })), /saved slide/);
});
