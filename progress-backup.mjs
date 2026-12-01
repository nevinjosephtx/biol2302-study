export const MAX_BACKUP_BYTES = 1024 * 1024;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

// Validate the file envelope before examining any study records.
export function parseBackupEnvelope(text) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > MAX_BACKUP_BYTES) {
    throw new Error('Backup must be a JSON file no larger than 1 MB.');
  }
  const backup = JSON.parse(text);
  if (backup?.format !== 'biol2302-progress' || backup.version !== 1) {
    throw new Error('Unsupported study backup format.');
  }
  const progress = backup.progress;
  if (!isObject(progress)) {
    throw new Error('Backup has no study progress object.');
  }
  return progress;
}

// The normal save loader silently resets invalid saves. Restore must reject them.
export function parseBackupProgress(text) {
  const progress = parseBackupEnvelope(text);
  if (![1, 2].includes(progress.version) || !Number.isSafeInteger(progress.turn) || progress.turn < 0) {
    throw new Error('Unsupported or invalid study progress.');
  }
  for (const field of ['records', 'learned', 'focus', 'completedCheckIns']) {
    if (!Object.hasOwn(progress, field) || !isObject(progress[field])) {
      throw new Error('Backup is missing a required study progress section.');
    }
  }
  for (const record of Object.values(progress.records)) {
    if (!isObject(record) || !['correct', 'incorrect'].includes(record.status)) {
      throw new Error('Backup contains an invalid answer record.');
    }
  }
  if (Object.hasOwn(progress, 'saved') && (!Array.isArray(progress.saved) || progress.saved.some(item =>
    !isObject(item) || typeof item.id !== 'string' || typeof item.deck !== 'string'
    || !Array.isArray(item.pages) || item.pages.some(page => !Number.isSafeInteger(page) || page < 1)
  ))) {
    throw new Error('Backup contains an invalid saved slide.');
  }
  return progress;
}

export function saveRestoredProfile(storage, usersKey, progressKey, user, progress) {
  const users = JSON.parse(storage.getItem(usersKey) ?? '[]');
  if (!Array.isArray(users) || users.some(existing =>
    existing.id === user.id || existing.name.toLowerCase() === user.name.toLowerCase()
  ) || storage.getItem(progressKey) !== null) {
    throw new Error('Choose a new profile name before restoring.');
  }
  storage.setItem(progressKey, JSON.stringify(progress));
  try {
    storage.setItem(usersKey, JSON.stringify([...users, user]));
  } catch (error) {
    storage.removeItem(progressKey);
    throw error;
  }
}
