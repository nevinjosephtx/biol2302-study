# Local study progress backup

Add an Export progress action to the existing profile controls. Download a versioned JSON snapshot of the active learner’s progress only, without profile names, identifiers, or other profiles. No uploads, network calls, or storage migration.

First slice is export only. Discuss import separately because overwriting current progress needs clear conflict handling.

Acceptance: export preserves the current profile’s progress, excludes other profiles and identity fields, and leaves saved data untouched. Verify with two local profiles and an empty profile.
