const DAY_MS = 86400000;
const TW_OFFSET_MS = 8 * 3600000;

export const PAPER_MISTAKES_KEY = 'jhsee-paper-mistakes-v1';
export const PAPER_MISTAKES_VERSION = 1;

export const SUBJECT_OPTIONS = Object.freeze(['國文', '英文', '數學', '自然', '社會', '其他']);
export const SOURCE_TYPE_OPTIONS = Object.freeze(['段考', '模考', '作業', '練習卷', '課本習作', '其他']);
export const MISTAKE_TYPE_OPTIONS = Object.freeze([
  '觀念不懂',
  '計算粗心',
  '看錯題目',
  '步驟跳步',
  '背誦遺忘',
  '時間不夠',
  '其他'
]);
export const STATUS_OPTIONS = Object.freeze(['待重做', '已重做待確認', '已克服']);

const SUBJECT_SET = new Set(SUBJECT_OPTIONS);
const SOURCE_TYPE_SET = new Set(SOURCE_TYPE_OPTIONS);
const MISTAKE_TYPE_SET = new Set(MISTAKE_TYPE_OPTIONS);
const STATUS_SET = new Set(STATUS_OPTIONS);

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function toValidDate(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(date.getTime())) {
    throw new Error('Invalid date provided');
  }
  return date;
}

function twDateKey(now = new Date()) {
  const date = toValidDate(now);
  return new Date(date.getTime() + TW_OFFSET_MS).toISOString().slice(0, 10);
}

function isValidDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return (
    utc.getUTCFullYear() === y &&
    utc.getUTCMonth() === m - 1 &&
    utc.getUTCDate() === d
  );
}

function generateId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `pm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function compareMistakes(a, b) {
  const dateCmp = String(a?.redoDate ?? '').localeCompare(String(b?.redoDate ?? ''));
  if (dateCmp !== 0) return dateCmp;
  return String(a?.createdAt ?? '').localeCompare(String(b?.createdAt ?? ''));
}

function normalizeOptionalString(value) {
  if (value === undefined || value === null) return '';
  return typeof value === 'string' ? value.trim() : String(value).trim();
}

export function addTaiwanDays(baseDateStr, days) {
  if (!isValidDateString(baseDateStr)) {
    throw new Error(`Invalid baseDateStr: ${baseDateStr}`);
  }
  if (!Number.isInteger(days)) {
    throw new Error(`days must be an integer, got: ${days}`);
  }
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const ms = Date.UTC(y, m - 1, d) + days * DAY_MS;
  return new Date(ms).toISOString().slice(0, 10);
}

export function defaultRedoDate(now = new Date()) {
  return addTaiwanDays(twDateKey(now), 7);
}

export function validateMistakeInput(input) {
  const errors = {};
  const data = isPlainObject(input) ? input : {};

  const subject = typeof data.subject === 'string' ? data.subject.trim() : '';
  if (!SUBJECT_SET.has(subject)) {
    errors.subject = '請選擇有效的科目';
  }

  const unit = typeof data.unit === 'string' ? data.unit.trim() : '';
  if (!unit) {
    errors.unit = '請填寫單元或章節名稱';
  }

  const sourceType = typeof data.sourceType === 'string' ? data.sourceType.trim() : '';
  if (!SOURCE_TYPE_SET.has(sourceType)) {
    errors.sourceType = '請選擇有效的來源類型';
  }

  const mistakeType = typeof data.mistakeType === 'string' ? data.mistakeType.trim() : '';
  if (!MISTAKE_TYPE_SET.has(mistakeType)) {
    errors.mistakeType = '請選擇有效的錯因分類';
  }

  const redoDate = typeof data.redoDate === 'string' ? data.redoDate.trim() : '';
  if (!isValidDateString(redoDate)) {
    errors.redoDate = '請選擇有效的重做日期（YYYY-MM-DD）';
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      subject,
      unit,
      sourceType,
      sourceNote: normalizeOptionalString(data.sourceNote),
      questionRef: normalizeOptionalString(data.questionRef),
      mistakeType,
      note: normalizeOptionalString(data.note),
      correctIdea: normalizeOptionalString(data.correctIdea),
      redoDate
    }
  };
}

export function createPaperMistake(input, now = new Date()) {
  const validation = validateMistakeInput(input);
  if (!validation.ok) {
    const message = Object.values(validation.errors).join('；');
    throw new Error(`Invalid paper mistake input: ${message}`);
  }

  const iso = toValidDate(now).toISOString();
  return {
    id: generateId(),
    ...validation.value,
    status: '待重做',
    redoCount: 0,
    lastRedoAt: null,
    createdAt: iso,
    updatedAt: iso
  };
}

export function updatePaperMistake(existing, input, now = new Date()) {
  if (!isPlainObject(existing)) {
    throw new Error('Existing paper mistake must be an object');
  }
  const mergedInput = {
    subject: existing.subject,
    unit: existing.unit,
    sourceType: existing.sourceType,
    sourceNote: existing.sourceNote,
    questionRef: existing.questionRef,
    mistakeType: existing.mistakeType,
    note: existing.note,
    correctIdea: existing.correctIdea,
    redoDate: existing.redoDate,
    ...(isPlainObject(input) ? input : {})
  };

  const validation = validateMistakeInput(mergedInput);
  if (!validation.ok) {
    const message = Object.values(validation.errors).join('；');
    throw new Error(`Invalid paper mistake update: ${message}`);
  }

  const iso = toValidDate(now).toISOString();
  return {
    ...existing,
    ...validation.value,
    updatedAt: iso
  };
}

export function markRedoComplete(item, now = new Date()) {
  const date = toValidDate(now);
  const iso = date.toISOString();
  const twToday = twDateKey(date);
  const prevCount = Number.isInteger(item.redoCount) && item.redoCount >= 0 ? item.redoCount : 0;
  const newRedoCount = prevCount + 1;
  const suggestedRedoDate = addTaiwanDays(twToday, newRedoCount === 1 ? 7 : 21);

  const updated = {
    ...item,
    redoCount: newRedoCount,
    lastRedoAt: iso,
    status: '已重做待確認',
    redoDate: suggestedRedoDate,
    updatedAt: iso
  };

  return {
    item: updated,
    suggestedRedoDate
  };
}

export function markOvercome(item, now = new Date()) {
  const iso = toValidDate(now).toISOString();
  return {
    ...item,
    status: '已克服',
    updatedAt: iso
  };
}

export function reopenMistake(item, now = new Date()) {
  const iso = toValidDate(now).toISOString();
  return {
    ...item,
    status: '待重做',
    updatedAt: iso
  };
}

export function isOverdueMistake(item, todayStr = twDateKey(new Date())) {
  if (!item || item.status === '已克服') {
    return false;
  }
  return typeof item.redoDate === 'string' && item.redoDate <= todayStr;
}

export function filterAndSortMistakes(
  items,
  { subject = '全部', status = '未克服' } = {},
  todayStr = twDateKey(new Date())
) {
  const list = Array.isArray(items) ? items : [];
  return list
    .filter(item => {
      if (!item) return false;
      if (subject !== '全部' && item.subject !== subject) {
        return false;
      }
      if (status === '全部') return true;
      if (status === '未克服') return item.status !== '已克服';
      if (status === '逾期') return isOverdueMistake(item, todayStr);
      return item.status === status;
    })
    .slice()
    .sort(compareMistakes);
}

export function summarizeMistakes(items, todayStr = twDateKey(new Date())) {
  const list = Array.isArray(items) ? items : [];
  let openCount = 0;
  let overdueCount = 0;
  let overcomeCount = 0;

  for (const item of list) {
    if (!item) continue;
    if (item.status === '已克服') {
      overcomeCount += 1;
    } else {
      openCount += 1;
      if (isOverdueMistake(item, todayStr)) {
        overdueCount += 1;
      }
    }
  }

  return {
    totalCount: list.length,
    openCount,
    overdueCount,
    overcomeCount
  };
}

export function selectMistakesForPrint(
  items,
  { scope = 'due_and_todo', selectedSubject = '全部' } = {},
  todayStr = twDateKey(new Date())
) {
  const list = Array.isArray(items) ? items : [];
  const filtered = list.filter(item => {
    if (!item) return false;
    if (scope === 'due_and_todo') {
      return item.status === '待重做' || isOverdueMistake(item, todayStr);
    }
    if (scope === 'all_open') {
      return item.status !== '已克服';
    }
    if (scope === 'selected_subject') {
      return item.status !== '已克服' && (selectedSubject === '全部' || item.subject === selectedSubject);
    }
    return false;
  });

  return filtered.slice().sort(compareMistakes);
}

export function groupMistakesBySubject(items) {
  const list = Array.isArray(items) ? items : [];
  const groups = new Map(SUBJECT_OPTIONS.map(subject => [subject, []]));

  for (const item of list) {
    if (!item) continue;
    const key = SUBJECT_SET.has(item.subject) ? item.subject : '其他';
    groups.get(key).push(item);
  }

  const result = [];
  for (const subject of SUBJECT_OPTIONS) {
    const bucket = groups.get(subject);
    if (bucket.length > 0) {
      result.push({
        subject,
        items: bucket.slice().sort(compareMistakes)
      });
    }
  }
  return result;
}

function validateStoredItem(item, index) {
  if (!isPlainObject(item)) {
    return { ok: false, error: `第 ${index + 1} 筆錯題不是物件` };
  }
  if (typeof item.id !== 'string' || !item.id.trim()) {
    return { ok: false, error: `第 ${index + 1} 筆錯題缺少有效的 id` };
  }

  const optionalKeys = ['unit', 'note', 'sourceNote', 'questionRef', 'correctIdea'];
  for (const key of optionalKeys) {
    if (item[key] !== undefined && typeof item[key] !== 'string') {
      return { ok: false, error: `第 ${index + 1} 筆錯題欄位 ${key} 必須為字串` };
    }
  }

  const baseCheck = validateMistakeInput(item);
  let baseValue;
  if (baseCheck.ok) {
    baseValue = baseCheck.value;
  } else {
    // Backward compatibility: allow legacy Phase 2 items with empty unit when note is non-empty
    const errorKeys = Object.keys(baseCheck.errors);
    const hasLegacyNote = typeof item.note === 'string' && item.note.trim().length > 0;
    if (errorKeys.length === 1 && errorKeys[0] === 'unit' && hasLegacyNote) {
      baseValue = {
        subject: item.subject.trim(),
        unit: '',
        sourceType: item.sourceType.trim(),
        sourceNote: normalizeOptionalString(item.sourceNote),
        questionRef: normalizeOptionalString(item.questionRef),
        mistakeType: item.mistakeType.trim(),
        note: item.note.trim(),
        correctIdea: normalizeOptionalString(item.correctIdea),
        redoDate: item.redoDate.trim()
      };
    } else {
      return { ok: false, error: `第 ${index + 1} 筆錯題欄位無效` };
    }
  }

  if (!STATUS_SET.has(item.status)) {
    return { ok: false, error: `第 ${index + 1} 筆錯題狀態無效` };
  }
  if (!Number.isInteger(item.redoCount) || item.redoCount < 0) {
    return { ok: false, error: `第 ${index + 1} 筆錯題 redoCount 無效` };
  }
  if (item.lastRedoAt !== null && typeof item.lastRedoAt !== 'string') {
    return { ok: false, error: `第 ${index + 1} 筆錯題 lastRedoAt 無效` };
  }
  if (typeof item.createdAt !== 'string' || !item.createdAt.trim()) {
    return { ok: false, error: `第 ${index + 1} 筆錯題 createdAt 無效` };
  }
  if (typeof item.updatedAt !== 'string' || !item.updatedAt.trim()) {
    return { ok: false, error: `第 ${index + 1} 筆錯題 updatedAt 無效` };
  }

  return {
    ok: true,
    item: {
      id: item.id,
      ...baseValue,
      status: item.status,
      redoCount: item.redoCount,
      lastRedoAt: item.lastRedoAt,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt
    }
  };
}

export function validatePaperMistakesStore(rawJsonOrObj) {
  let parsed = rawJsonOrObj;
  if (typeof rawJsonOrObj === 'string') {
    try {
      parsed = JSON.parse(rawJsonOrObj);
    } catch {
      return { ok: false, error: '紙本錯題資料不是有效的 JSON 格式' };
    }
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: '紙本錯題資料根節點必須是物件' };
  }
  if (parsed.version !== PAPER_MISTAKES_VERSION) {
    return { ok: false, error: `不支援的紙本錯題資料版本（預期 version=${PAPER_MISTAKES_VERSION}）` };
  }
  if (!Array.isArray(parsed.items)) {
    return { ok: false, error: '紙本錯題資料缺少有效的 items 陣列' };
  }

  const normalizedItems = [];
  for (let i = 0; i < parsed.items.length; i += 1) {
    const check = validateStoredItem(parsed.items[i], i);
    if (!check.ok) {
      return { ok: false, error: check.error };
    }
    normalizedItems.push(check.item);
  }

  return {
    ok: true,
    store: {
      version: PAPER_MISTAKES_VERSION,
      items: normalizedItems
    }
  };
}

function isIncomingNewer(localUpdatedAt, incomingUpdatedAt) {
  const localMs = Date.parse(localUpdatedAt);
  const incomingMs = Date.parse(incomingUpdatedAt);
  if (Number.isFinite(localMs) && Number.isFinite(incomingMs)) {
    return incomingMs > localMs;
  }
  return String(incomingUpdatedAt ?? '') > String(localUpdatedAt ?? '');
}

export function mergePaperMistakesItems(localItems, incomingItems) {
  const localList = Array.isArray(localItems) ? localItems : [];
  const incomingList = Array.isArray(incomingItems) ? incomingItems : [];

  const byId = new Map();
  for (const item of localList) {
    if (item && typeof item.id === 'string') {
      byId.set(item.id, item);
    }
  }

  let addedCount = 0;
  let updatedCount = 0;

  for (const incoming of incomingList) {
    if (!incoming || typeof incoming.id !== 'string') continue;
    if (!byId.has(incoming.id)) {
      byId.set(incoming.id, incoming);
      addedCount += 1;
    } else {
      const existing = byId.get(incoming.id);
      if (isIncomingNewer(existing.updatedAt, incoming.updatedAt)) {
        byId.set(incoming.id, incoming);
        updatedCount += 1;
      }
    }
  }

  return {
    items: Array.from(byId.values()),
    addedCount,
    updatedCount
  };
}

export function loadPaperMistakes(storage) {
  const empty = { version: PAPER_MISTAKES_VERSION, items: [] };
  if (!storage || typeof storage.getItem !== 'function') {
    return empty;
  }
  const raw = storage.getItem(PAPER_MISTAKES_KEY);
  if (raw == null) {
    return empty;
  }
  const validation = validatePaperMistakesStore(raw);
  return validation.ok ? validation.store : empty;
}

export function savePaperMistakes(storage, items) {
  if (!storage || typeof storage.setItem !== 'function') {
    return { ok: false, error: '目前環境不支援寫入 localStorage。' };
  }
  if (!Array.isArray(items)) {
    return { ok: false, error: 'items 必須為陣列。' };
  }
  try {
    const payload = { version: PAPER_MISTAKES_VERSION, items };
    storage.setItem(PAPER_MISTAKES_KEY, JSON.stringify(payload));
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}
