# Restore a local progress backup

After export (#25) ships, let a learner restore a valid versioned backup into a new local profile from the profile picker. Preview counts and ask for a new profile name before writing. Never overwrite or merge existing progress. Reject unsupported versions and invalid or excessive input before changing storage. If storage fails, leave existing profiles unchanged. Keep the file on the device.

Acceptance: round-trip an export, reject invalid files without writes, preserve existing profiles, and handle partial storage failure. Keep the current profile picker layout.
