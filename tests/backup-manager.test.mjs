import test from 'node:test';
import assert from 'node:assert/strict';

import { MANAGED_STORAGE_KEYS } from '../assets/js/progress-adapter.js';
import {
  BACKUP_SCHEMA_VERSION,
  exportBackupPayload,
  validateBackupPayload,
  restoreBackupPayload
} from '../assets/js/backup-manager.js';

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    }
  };
}

test('test_export_includes_only_whitelisted_keys_with_schemaVersion_1', () => {
  const now = new Date('2026-12-14T12:34:56.000Z');
  const storage = createMemoryStorage({
    'jhsee-hub-v1': '{"2026-12-14":{"en":true}}',
    'jhsee.adventure.v1': '{"version":1}',
    'jhseePlanner.v1.settings': '{"dailyMinutes":60}',
    'unrelated.stock.key': '{"secret":"do-not-export"}',
    'quiz-bank-user': 'ignore-me'
  });

  const payload = exportBackupPayload(storage, now, 'https://alger68.github.io');

  assert.equal(BACKUP_SCHEMA_VERSION, 1);
  assert.equal(payload.schemaVersion, 1);
  assert.equal(payload.exportedAt, '2026-12-14T12:34:56.000Z');
  assert.equal(payload.origin, 'https://alger68.github.io');
  assert.deepEqual(payload.keys, {
    'jhsee-hub-v1': '{"2026-12-14":{"en":true}}',
    'jhsee.adventure.v1': '{"version":1}',
    'jhseePlanner.v1.settings': '{"dailyMinutes":60}'
  });
  for (const key of Object.keys(payload.keys)) {
    assert.ok(MANAGED_STORAGE_KEYS.includes(key));
  }
});

test('test_validate_rejects_invalid_json_wrong_version_or_non_string_values', () => {
  assert.equal(validateBackupPayload('{bad json').ok, false);
  assert.equal(validateBackupPayload(null).ok, false);
  assert.equal(validateBackupPayload([]).ok, false);

  assert.equal(
    validateBackupPayload({
      schemaVersion: 2,
      exportedAt: '2026-12-14T00:00:00.000Z',
      keys: {}
    }).ok,
    false
  );

  assert.equal(
    validateBackupPayload({
      schemaVersion: 1,
      exportedAt: 12345,
      keys: {}
    }).ok,
    false
  );

  assert.equal(
    validateBackupPayload({
      schemaVersion: 1,
      exportedAt: '2026-12-14T00:00:00.000Z',
      keys: []
    }).ok,
    false
  );

  assert.equal(
    validateBackupPayload({
      schemaVersion: 1,
      exportedAt: '2026-12-14T00:00:00.000Z',
      keys: {
        'jhsee-hub-v1': { nested: 'object-instead-of-string' }
      }
    }).ok,
    false
  );

  const valid = validateBackupPayload(
    JSON.stringify({
      schemaVersion: 1,
      exportedAt: '2026-12-14T00:00:00.000Z',
      origin: 'https://alger68.github.io',
      keys: {
        'jhsee-hub-v1': '{}'
      }
    })
  );
  assert.equal(valid.ok, true);
  assert.equal(valid.payload.schemaVersion, 1);
});

test('test_restore_writes_only_whitelisted_keys_and_preserves_unrelated_keys', () => {
  const storage = createMemoryStorage({
    'unrelated-site-key': 'keep-this-untouched',
    'jhsee-hub-v1': '{"old":true}'
  });

  const backup = {
    schemaVersion: 1,
    exportedAt: '2026-12-14T00:00:00.000Z',
    origin: 'https://alger68.github.io',
    keys: {
      'jhsee-hub-v1': '{"2026-12-14":{"en":true,"all":true}}',
      'jh-study-notes.progress.v1': '{"answers":{"q1":"a"}}',
      'malicious-unknown-key': 'should-be-skipped',
      'unrelated-site-key': 'should-not-overwrite'
    }
  };

  const result = restoreBackupPayload(storage, JSON.stringify(backup));

  assert.equal(result.ok, true);
  assert.deepEqual(result.restoredKeys, ['jhsee-hub-v1', 'jh-study-notes.progress.v1']);
  assert.deepEqual(result.skippedKeys, ['malicious-unknown-key', 'unrelated-site-key']);

  assert.equal(storage.getItem('jhsee-hub-v1'), '{"2026-12-14":{"en":true,"all":true}}');
  assert.equal(storage.getItem('jh-study-notes.progress.v1'), '{"answers":{"q1":"a"}}');
  assert.equal(storage.getItem('unrelated-site-key'), 'keep-this-untouched');
  assert.equal(storage.getItem('malicious-unknown-key'), null);
});

test('test_failed_validation_never_mutates_storage', () => {
  const initial = {
    'jhsee-hub-v1': '{"2026-12-14":{"en":true}}',
    'unrelated-key': 'preserve-me'
  };
  const storage = createMemoryStorage(initial);

  const badInputs = [
    'not-json',
    JSON.stringify({ schemaVersion: 99, exportedAt: '2026-12-14T00:00:00.000Z', keys: { 'jhsee-hub-v1': '{}' } }),
    JSON.stringify({ schemaVersion: 1, exportedAt: '2026-12-14T00:00:00.000Z', keys: { 'jhsee-hub-v1': 42 } })
  ];

  for (const bad of badInputs) {
    const res = restoreBackupPayload(storage, bad);
    assert.equal(res.ok, false);
    assert.ok(typeof res.error === 'string' && res.error.length > 0);
    assert.deepEqual(res.restoredKeys, []);
    assert.deepEqual(res.skippedKeys, []);
    assert.deepEqual(Object.fromEntries(storage.store), initial);
  }
});
