import { MANAGED_STORAGE_KEYS } from './progress-adapter.js';
import {
  PAPER_MISTAKES_KEY,
  validatePaperMistakesStore,
  mergePaperMistakesItems,
  loadPaperMistakes,
  savePaperMistakes
} from './paper-mistakes.js';
import {
  WRITING_NONMC_KEY,
  validateWritingNonMcStore,
  mergeWritingNonMcStores,
  loadWritingNonMcStore,
  saveWritingNonMcStore
} from './writing-nonmc-core.js';

export const BACKUP_SCHEMA_VERSION = 1;

const MANAGED_KEY_SET = new Set(MANAGED_STORAGE_KEYS);

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Export all existing whitelisted JHSEE keys from storage without touching unrelated keys.
 */
export function exportBackupPayload(
  storage,
  now = new Date(),
  origin = 'https://alger68.github.io'
) {
  const date = now instanceof Date ? now : new Date(now);
  const exportedAt = Number.isFinite(date.getTime())
    ? date.toISOString()
    : new Date().toISOString();

  const keys = {};
  if (storage && typeof storage.getItem === 'function') {
    for (const key of MANAGED_STORAGE_KEYS) {
      const value = storage.getItem(key);
      if (value !== null && value !== undefined) {
        keys[key] = String(value);
      }
    }
  }

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt,
    origin: typeof origin === 'string' ? origin : 'https://alger68.github.io',
    keys
  };
}

/**
 * Validate a JSON backup string or object before touching storage.
 */
export function validateBackupPayload(rawJson) {
  let parsed = rawJson;
  if (typeof rawJson === 'string') {
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      return { ok: false, error: '備份檔不是有效的 JSON 格式。' };
    }
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: '備份檔根節點必須是 JSON 物件。' };
  }

  if (parsed.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `不支援的備份版本（預期 schemaVersion=${BACKUP_SCHEMA_VERSION}）。`
    };
  }

  if (typeof parsed.exportedAt !== 'string') {
    return { ok: false, error: '備份檔缺少有效的 exportedAt 時間字串。' };
  }

  if (!isPlainObject(parsed.keys)) {
    return { ok: false, error: '備份檔缺少有效的 keys 物件。' };
  }

  for (const [key, value] of Object.entries(parsed.keys)) {
    if (typeof value !== 'string') {
      return {
        ok: false,
        error: `備份鍵值「${key}」必須為字串，未寫入任何資料。`
      };
    }
  }

  if (Object.prototype.hasOwnProperty.call(parsed.keys, PAPER_MISTAKES_KEY)) {
    const mistakesValidation = validatePaperMistakesStore(parsed.keys[PAPER_MISTAKES_KEY]);
    if (!mistakesValidation.ok) {
      return {
        ok: false,
        error: '紙本錯題資料格式無效'
      };
    }
  }

  if (Object.prototype.hasOwnProperty.call(parsed.keys, WRITING_NONMC_KEY)) {
    const writingValidation = validateWritingNonMcStore(parsed.keys[WRITING_NONMC_KEY]);
    if (!writingValidation.ok) {
      return {
        ok: false,
        error: '寫作與數學非選練習資料格式無效'
      };
    }
  }

  return { ok: true, payload: parsed };
}

/**
 * Restore whitelisted keys from a validated backup payload, preserving all unrelated keys.
 */
export function restoreBackupPayload(storage, rawOrPayload) {
  const validation = validateBackupPayload(rawOrPayload);
  if (!validation.ok) {
    return {
      ok: false,
      error: validation.error,
      restoredKeys: [],
      skippedKeys: []
    };
  }

  if (!storage || typeof storage.setItem !== 'function') {
    return {
      ok: false,
      error: '目前環境不支援寫入 localStorage。',
      restoredKeys: [],
      skippedKeys: []
    };
  }

  const restoredKeys = [];
  const skippedKeys = [];
  const hasIncomingMistakes = Object.prototype.hasOwnProperty.call(
    validation.payload.keys,
    PAPER_MISTAKES_KEY
  );
  const hasIncomingWritingNonMc = Object.prototype.hasOwnProperty.call(
    validation.payload.keys,
    WRITING_NONMC_KEY
  );
  let paperMistakesMerge;
  let writingNonMcMerge;

  try {
    for (const [key, value] of Object.entries(validation.payload.keys)) {
      if (key === PAPER_MISTAKES_KEY) {
        const incomingCheck = validatePaperMistakesStore(value);
        const localStore = loadPaperMistakes(storage);
        const merged = mergePaperMistakesItems(localStore.items, incomingCheck.store.items);
        const saved = savePaperMistakes(storage, merged.items);
        if (!saved.ok) {
          throw new Error(saved.error || '寫入紙本錯題資料失敗');
        }
        restoredKeys.push(key);
        paperMistakesMerge = {
          mode: 'merged',
          totalCount: merged.items.length,
          addedCount: merged.addedCount,
          updatedCount: merged.updatedCount
        };
      } else if (key === WRITING_NONMC_KEY) {
        const incomingCheck = validateWritingNonMcStore(value);
        const localStore = loadWritingNonMcStore(storage);
        const merged = mergeWritingNonMcStores(localStore, incomingCheck.store);
        const saved = saveWritingNonMcStore(storage, merged.store);
        if (!saved.ok) {
          throw new Error(saved.error || '寫入寫作與數學非選練習資料失敗');
        }
        restoredKeys.push(key);
        writingNonMcMerge = {
          mode: 'merged',
          totalSessions: merged.store.sessions.length,
          addedSessions: merged.addedSessions,
          updatedSessions: merged.updatedSessions,
          masteryCount: Object.keys(merged.store.mastery).length,
          updatedMastery: merged.updatedMastery
        };
      } else if (MANAGED_KEY_SET.has(key)) {
        storage.setItem(key, value);
        restoredKeys.push(key);
      } else {
        skippedKeys.push(key);
      }
    }

    if (!hasIncomingMistakes) {
      paperMistakesMerge = {
        mode: 'preserved_existing',
        existingCount: loadPaperMistakes(storage).items.length
      };
    }

    if (!hasIncomingWritingNonMc) {
      writingNonMcMerge = {
        mode: 'preserved_existing',
        existingSessions: loadWritingNonMcStore(storage).sessions.length
      };
    }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      restoredKeys,
      skippedKeys
    };
  }

  return {
    ok: true,
    restoredKeys,
    skippedKeys,
    paperMistakesMerge,
    writingNonMcMerge
  };
}
