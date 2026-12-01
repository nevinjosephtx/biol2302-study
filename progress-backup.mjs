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
  return progress;
}
