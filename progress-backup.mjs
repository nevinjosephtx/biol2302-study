export const MAX_BACKUP_BYTES = 1024 * 1024;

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
  if (!progress || typeof progress !== 'object' || Array.isArray(progress)) {
    throw new Error('Backup has no study progress object.');
  }
  return progress;
}
