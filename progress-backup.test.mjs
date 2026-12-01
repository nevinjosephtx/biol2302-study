import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBackupProgress, saveRestoredProfile } from './progress-backup.mjs';
import { newProgress } from './study.mjs';

const backup = progress => JSON.stringify({ format: 'biol2302-progress', version: 1, progress });

test('a failed profile-list write leaves existing profiles unchanged', () => {
  const original = JSON.stringify([{ id: 'old', name: 'Existing' }]);
  const entries = new Map([['users', original], ['old-progress', 'original']]);
  let fail = true;
  const storage = {
    getItem: key => entries.get(key) ?? null,
    setItem(key, value) {
      if (fail && key === 'users') throw new Error('Storage full');
      entries.set(key, value);
    },
    removeItem: key => entries.delete(key),
  };
  const user = { id: 'new', name: 'Restored' };
  const progress = newProgress();
  assert.throws(() => saveRestoredProfile(storage, 'users', 'new-progress', user, progress), /Storage full/);
  assert.deepEqual([...entries], [['users', original], ['old-progress', 'original']]);
  fail = false;
  saveRestoredProfile(storage, 'users', 'new-progress', user, progress);
  assert.deepEqual(JSON.parse(entries.get('new-progress')), progress);
  assert.equal(entries.get('old-progress'), 'original');
  assert.throws(() => saveRestoredProfile(storage, 'users', 'other-progress', user, progress), /new profile/);
});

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
