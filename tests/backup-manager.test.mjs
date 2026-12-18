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

test('test_restore_old_backup_without_paper_mistakes_preserves_existing_mistakes', () => {
  const existingMistakes = JSON.stringify({
    version: 1,
    items: [
      {
        id: 'pm-local-1',
        subject: '數學',
        unit: '一元二次方程式',
        sourceType: '段考',
        sourceNote: '',
        questionRef: '第 5 題',
        mistakeType: '計算粗心',
        note: '移項忘記變號',
        correctIdea: '',
        redoDate: '2026-12-22',
        status: '待重做',
        redoCount: 0,
        lastRedoAt: null,
        createdAt: '2026-12-18T00:00:00.000Z',
        updatedAt: '2026-12-18T00:00:00.000Z'
      }
    ]
  });

  const storage = createMemoryStorage({
    'jhsee-hub-v1': '{"2026-12-14":{"en":true}}',
    'jhsee-paper-mistakes-v1': existingMistakes
  });

  const oldBackup = {
    schemaVersion: 1,
    exportedAt: '2026-12-15T00:00:00.000Z',
    origin: 'https://alger68.github.io',
    keys: {
      'jhsee-hub-v1': '{"2026-12-15":{"en":true,"all":true}}'
    }
  };

  const result = restoreBackupPayload(storage, JSON.stringify(oldBackup));
  assert.equal(result.ok, true);
  assert.deepEqual(result.restoredKeys, ['jhsee-hub-v1']);
  assert.deepEqual(result.paperMistakesMerge, {
    mode: 'preserved_existing',
    existingCount: 1
  });
  assert.equal(storage.getItem('jhsee-hub-v1'), '{"2026-12-15":{"en":true,"all":true}}');
  assert.equal(storage.getItem('jhsee-paper-mistakes-v1'), existingMistakes);
});

test('test_restore_merges_paper_mistakes_by_id_and_newer_updatedAt', () => {
  const base = {
    subject: '自然',
    unit: '力學',
    sourceType: '模考',
    sourceNote: '',
    questionRef: '',
    mistakeType: '觀念不懂',
    correctIdea: '',
    redoDate: '2026-12-22',
    status: '待重做',
    redoCount: 0,
    lastRedoAt: null,
    createdAt: '2026-12-18T00:00:00.000Z'
  };

  const localStore = {
    version: 1,
    items: [
      { ...base, id: 'keep-local', note: '本地獨有', updatedAt: '2026-12-18T01:00:00.000Z' },
      { ...base, id: 'conflict-local-newer', note: '本地較新', updatedAt: '2026-12-20T00:00:00.000Z' },
      { ...base, id: 'conflict-backup-newer', note: '本地較舊', updatedAt: '2026-12-18T05:00:00.000Z' }
    ]
  };

  const incomingStore = {
    version: 1,
    items: [
      { ...base, id: 'add-from-backup', note: '備份新增', updatedAt: '2026-12-19T00:00:00.000Z' },
      { ...base, id: 'conflict-local-newer', note: '備份較舊', updatedAt: '2026-12-19T00:00:00.000Z' },
      { ...base, id: 'conflict-backup-newer', note: '備份較新', updatedAt: '2026-12-21T00:00:00.000Z' }
    ]
  };

  const storage = createMemoryStorage({
    'jhsee-paper-mistakes-v1': JSON.stringify(localStore)
  });

  const backup = {
    schemaVersion: 1,
    exportedAt: '2026-12-21T01:00:00.000Z',
    origin: 'https://alger68.github.io',
    keys: {
      'jhsee-hub-v1': '{"2026-12-21":{"en":true}}',
      'jhsee-paper-mistakes-v1': JSON.stringify(incomingStore)
    }
  };

  const result = restoreBackupPayload(storage, JSON.stringify(backup));
  assert.equal(result.ok, true);
  assert.deepEqual(result.restoredKeys, ['jhsee-hub-v1', 'jhsee-paper-mistakes-v1']);
  assert.deepEqual(result.paperMistakesMerge, {
    mode: 'merged',
    totalCount: 4,
    addedCount: 1,
    updatedCount: 1
  });

  const merged = JSON.parse(storage.getItem('jhsee-paper-mistakes-v1'));
  assert.equal(merged.version, 1);
  const byId = new Map(merged.items.map(i => [i.id, i]));
  assert.equal(byId.get('keep-local').note, '本地獨有');
  assert.equal(byId.get('add-from-backup').note, '備份新增');
  assert.equal(byId.get('conflict-local-newer').note, '本地較新');
  assert.equal(byId.get('conflict-backup-newer').note, '備份較新');
});

test('test_restore_rejects_corrupt_paper_mistakes_without_mutating_any_key', () => {
  const initial = {
    'jhsee-hub-v1': '{"2026-12-18":{"en":true}}',
    'jhsee-paper-mistakes-v1': JSON.stringify({ version: 1, items: [] }),
    'unrelated-key': 'keep-untouched'
  };
  const storage = createMemoryStorage(initial);

  const corruptBackups = [
    JSON.stringify({
      schemaVersion: 1,
      exportedAt: '2026-12-18T00:00:00.000Z',
      keys: {
        'jhsee-hub-v1': '{"2026-12-19":{"en":true}}',
        'jhsee-paper-mistakes-v1': '{broken-json'
      }
    }),
    JSON.stringify({
      schemaVersion: 1,
      exportedAt: '2026-12-18T00:00:00.000Z',
      keys: {
        'jhsee-hub-v1': '{"2026-12-19":{"en":true}}',
        'jhsee-paper-mistakes-v1': JSON.stringify({ version: 99, items: [] })
      }
    }),
    JSON.stringify({
      schemaVersion: 1,
      exportedAt: '2026-12-18T00:00:00.000Z',
      keys: {
        'jhsee-hub-v1': '{"2026-12-19":{"en":true}}',
        'jhsee-paper-mistakes-v1': JSON.stringify({ version: 1, items: [{ id: 'bad', subject: '未知科目' }] })
      }
    })
  ];

  for (const bad of corruptBackups) {
    const res = restoreBackupPayload(storage, bad);
    assert.equal(res.ok, false);
    assert.equal(res.error, '紙本錯題資料格式無效');
    assert.deepEqual(res.restoredKeys, []);
    assert.deepEqual(res.skippedKeys, []);
    assert.deepEqual(Object.fromEntries(storage.store), initial);
  }
});
