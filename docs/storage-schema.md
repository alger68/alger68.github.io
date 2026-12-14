# JHSEE Cross-Site `localStorage` Schema & Backup Contract

All four JHSEE learning apps are hosted under the same origin (`https://alger68.github.io`), so they share browser `localStorage`.

This document defines the exact **read-only** schema consumed by [`assets/js/progress-adapter.js`](../assets/js/progress-adapter.js) and the **whitelisted** backup/restore envelope managed by [`assets/js/backup-manager.js`](../assets/js/backup-manager.js).

## Design Invariants

1. **Zero format changes**: Existing apps own and write their own `localStorage` keys. The hub adapter never modifies, migrates, or normalizes keys during reads.
2. **Strictly read-only summary**: `readAllSitesSummary(storage, now)` only calls `storage.getItem(key)` and never invokes `setItem`, `removeItem`, or `clear`.
3. **Per-site error isolation**: Each of the four sites is parsed in an independent `try/catch`. Corrupt JSON or unexpected types in one site yield `status: 'error'` only for that site while the remaining three sites still load.
4. **Whitelist-only backup & restore**: Only keys in `MANAGED_STORAGE_KEYS` are exported or restored. Unrelated keys on `alger68.github.io` (e.g., `stock-research`, `quiz-bank`, etc.) are never read, exported, overwritten, or cleared.
5. **Validate before mutate**: `restoreBackupPayload` runs `validateBackupPayload` first; any validation failure returns `{ ok: false, error, restoredKeys: [], skippedKeys: [] }` without mutating `storage`.

---

## Managed Storage Keys (`MANAGED_STORAGE_KEYS`)

### 1. Hub (`/jhsee/`)

| Key | Value Shape | Fields Read by Adapter |
| --- | --- | --- |
| `jhsee-hub-v1` | `{ [YYYY-MM-DD]: { en?: boolean, all?: boolean, plan?: boolean } }` | Today's 3-step completion (`todaySteps`, `todayDoneCount`), consecutive 3/3 day streak (`streakDays`), and 7-day history (`recent7Days`) using `UTC+8` Taiwan calendar dates. |

### 2. All-Subjects (`/JHSEE-All-Subjects/`)

| Key | Value Shape | Fields Read by Adapter |
| --- | --- | --- |
| `jhsee.adventure.v1` | `{ version: 1, player: { level, exp, ... }, subjectProgress: {}, wrongQuestions: [], examReports: [], mockExamRecords: [], dailyQuest: ... }` | `player.level`, `player.exp`, unresolved `wrongQuestions` count (`!item.resolved`), `examReports.length`, and latest record from `mockExamRecords` sorted by `date`. |

### 3. English Adventure (`/JHSEE-English-Adventure/`)

| Key | Value Shape | Fields Read by Adapter |
| --- | --- | --- |
| `jhseeStateV2` | `{ version: 2, xp, legacyDone: number[], activityDates: string[], completions: { [day]: ... }, wrong: { [day:qId]: { stage, due, ... } }, attempts: [] }` | Unique completed days from `legacyDone` ∪ `completions` (`totalDays: 250`), `xp`, `streakDays` from `activityDates`, and due review items in `wrong` (`stage < 5` and `due <= today`). |
| `jhseeState` | `{ xp?: number, done?: number[] }` | Legacy V1 fallback read only when `jhseeStateV2` is absent (`xp` and `done.length`). |
| `jhseeOfficialExamsV1` | `{ version: 1, drafts: {}, attempts: [] }` | `attempts.length` → `officialExamCount`. |
| `jhseeSpeechPreferencesV1` | `{ rate: number, voice: string }` | Included in backup/restore whitelist; not required for progress summary. |

### 4. Study Planner & Study Notes (`/JHSEE-Study-Planner/`)

| Key | Value Shape | Fields Read by Adapter |
| --- | --- | --- |
| `jhseePlanner.v1.profile` | JSON object | Whitelisted for backup/restore; JSON-validated if present. |
| `jhseePlanner.v1.diagnostics` | Array of diagnostic records | `length` → `diagnosticCount`. |
| `jhseePlanner.v1.settings` | JSON object | Whitelisted for backup/restore; JSON-validated if present. |
| `jhseePlanner.v1.dailyTasks` | Array of daily tasks | Whitelisted for backup/restore; JSON-validated if present. |
| `jhseePlanner.v1.practiceLogs` | Array of practice logs | `length` → `practiceLogCount`. |
| `jhseePlanner.v1.reviewSchedule` | Array of `{ itemId, nextReviewAt, deleted, mastered, ... }` | Count of non-deleted, non-mastered items with `nextReviewAt <= today` → `pendingReviewCount`. |
| `jhseePlanner.v1.miniChecks` | Array of mini-check records | Whitelisted for backup/restore; JSON-validated if present. |
| `jhseePlanner.v1.mastery` | JSON object | Whitelisted for backup/restore; JSON-validated if present. |
| `jhseePlanner.v1.ui` | JSON object | Whitelisted for backup/restore; JSON-validated if present. |
| `jh-study-notes.progress.v1` | `{ app, schemaVersion: 1, read: string[], starred: string[], answers: { [qId]: optionId }, font: number }` | `Object.keys(answers).length` → `studyNotesAnsweredCount`. |

---

## Backup Envelope (`BACKUP_SCHEMA_VERSION = 1`)

```json
{
  "schemaVersion": 1,
  "exportedAt": "2026-12-14T12:00:00.000Z",
  "origin": "https://alger68.github.io",
  "keys": {
    "jhsee-hub-v1": "{\"2026-12-14\":{\"en\":true}}",
    "jhsee.adventure.v1": "{\"version\":1,...}"
  }
}
```

- `schemaVersion`: Must equal `1`.
- `exportedAt`: ISO-8601 timestamp string.
- `origin`: Origin identifier string (defaults to `https://alger68.github.io`).
- `keys`: Plain object mapping whitelisted `localStorage` key names to their raw JSON string values. Unknown keys present during restore are ignored and returned in `skippedKeys`.
