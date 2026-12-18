import { defaultRedoDate } from './paper-mistakes.js';
import { WRITING_RUBRIC_GROUPS } from './writing-nonmc-data.js';

const DAY_MS = 86400000;
const TW_OFFSET_MS = 8 * 3600000;

export const WRITING_NONMC_KEY = 'jhsee-writing-nonmc-v1';
export const WRITING_NONMC_VERSION = 1;

const SESSION_KIND_SET = new Set(['writing', 'math']);
const MASTERY_STATUS_SET = new Set(['learning', 'mastered']);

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

function addDays(dateStr, days) {
  return new Date(Date.parse(`${dateStr}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

function generateSessionId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `wn-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isIncomingNewer(localUpdatedAt, incomingUpdatedAt) {
  const localMs = Date.parse(localUpdatedAt);
  const incomingMs = Date.parse(incomingUpdatedAt);
  if (Number.isFinite(localMs) && Number.isFinite(incomingMs)) {
    return incomingMs > localMs;
  }
  return String(incomingUpdatedAt ?? '') > String(localUpdatedAt ?? '');
}

function createEmptyStore() {
  return {
    version: WRITING_NONMC_VERSION,
    sessions: [],
    mastery: {}
  };
}

/**
 * 5-stage JHSEE 45-minute writing timer guidance.
 */
export function getWritingTimerPhase(elapsedSeconds) {
  const sec = Number.isFinite(elapsedSeconds) ? Math.max(0, elapsedSeconds) : 0;

  if (sec < 300) {
    return {
      id: 'outline',
      label: '審題與列綱',
      advice: '先圈關鍵詞、定一句立意、列出開頭與兩個事例。',
      tone: 'info'
    };
  }
  if (sec < 2100) {
    return {
      id: 'draft',
      label: '專心寫作',
      advice: '照綱要流暢書寫，多用具體畫面與個人感受。',
      tone: 'active'
    };
  }
  if (sec < 2400) {
    return {
      id: 'ending',
      label: '收尾與回扣',
      advice: '完成結尾段落，記得回扣題目核心。',
      tone: 'warn'
    };
  }
  if (sec < 2700) {
    return {
      id: 'review',
      label: '檢查錯字與標點',
      advice: '從頭默讀一遍，檢查錯別字、標點與字數。',
      tone: 'alert'
    };
  }
  return {
    id: 'done',
    label: '時間到！請停筆檢核',
    advice: '打開下方六級分檢核表，和大人一起對照看看。',
    tone: 'done'
  };
}

/**
 * Evaluate the 12-item writing self-check rubric (4 groups x 3 items).
 * Strictly self-check guidance — NOT official grading.
 */
export function evaluateWritingRubric(checks = {}) {
  const input = isPlainObject(checks) ? checks : {};
  const groupCounts = {
    stance: 0,
    structure: 0,
    wording: 0,
    mechanics: 0
  };

  let totalChecked = 0;
  for (const group of WRITING_RUBRIC_GROUPS) {
    let count = 0;
    for (const item of group.items) {
      if (Boolean(input[item.id])) {
        count += 1;
      }
    }
    groupCounts[group.id] = count;
    totalChecked += count;
  }

  let suggestedLevel = '補強衝 4 級';
  if (
    groupCounts.stance === 3 &&
    groupCounts.structure === 3 &&
    groupCounts.wording === 3 &&
    groupCounts.mechanics === 3
  ) {
    suggestedLevel = '6 級分潛力';
  } else if (
    groupCounts.stance === 3 &&
    groupCounts.structure === 3 &&
    totalChecked >= 8
  ) {
    suggestedLevel = '5 級分水準';
  } else if (
    groupCounts.stance >= 2 &&
    groupCounts.structure >= 2 &&
    groupCounts.wording >= 2 &&
    groupCounts.mechanics >= 2
  ) {
    suggestedLevel = '4 級分穩健';
  }

  return {
    totalChecked,
    totalPossible: 12,
    groupCounts,
    suggestedLevel,
    disclaimer: '此為自主檢核參考，不等同心測中心正式評分。'
  };
}

/**
 * Build a valid input payload for createPaperMistake() from a Math Non-MC problem.
 */
export function buildMathMistakeInput(problem, failedCheckLabels = [], now = new Date()) {
  const safeProblem = isPlainObject(problem) ? problem : {};
  const cleanFailed = Array.isArray(failedCheckLabels)
    ? failedCheckLabels.map(label => String(label ?? '').trim()).filter(Boolean)
    : [];

  const unit =
    typeof safeProblem.unit === 'string' && safeProblem.unit.trim()
      ? safeProblem.unit.trim()
      : (cleanFailed[0] || '數學非選題');

  const questionRef =
    typeof safeProblem.title === 'string' ? safeProblem.title.trim() : '';

  const trapNote =
    typeof safeProblem.commonTrap === 'string' ? safeProblem.commonTrap.trim() : '';

  const note =
    cleanFailed.length > 0
      ? `待補強步驟：${cleanFailed.join('、')}`
      : (trapNote || '非選解題步驟需補強');

  const correctIdea =
    typeof safeProblem.finalAnswer === 'string' ? safeProblem.finalAnswer.trim() : '';

  return {
    subject: '數學',
    unit,
    sourceType: '練習卷',
    sourceNote: '實驗天地・數學非選',
    questionRef,
    mistakeType: '步驟跳步',
    note,
    correctIdea,
    redoDate: defaultRedoDate(now)
  };
}

function validateSessionRecord(session, index) {
  if (!isPlainObject(session)) {
    return { ok: false, error: `第 ${index + 1} 筆練習紀錄不是物件` };
  }
  if (typeof session.id !== 'string' || !session.id.trim()) {
    return { ok: false, error: `第 ${index + 1} 筆練習紀錄缺少有效的 id` };
  }
  if (!SESSION_KIND_SET.has(session.kind)) {
    return { ok: false, error: `第 ${index + 1} 筆練習紀錄 kind 無效` };
  }
  if (typeof session.itemId !== 'string' || !session.itemId.trim()) {
    return { ok: false, error: `第 ${index + 1} 筆練習紀錄缺少有效的 itemId` };
  }
  if (session.title !== undefined && typeof session.title !== 'string') {
    return { ok: false, error: `第 ${index + 1} 筆練習紀錄 title 必須為字串` };
  }
  if (session.summary !== undefined && typeof session.summary !== 'string') {
    return { ok: false, error: `第 ${index + 1} 筆練習紀錄 summary 必須為字串` };
  }
  const duration = session.durationSeconds === undefined ? 0 : session.durationSeconds;
  if (typeof duration !== 'number' || !Number.isFinite(duration) || duration < 0) {
    return { ok: false, error: `第 ${index + 1} 筆練習紀錄 durationSeconds 無效` };
  }
  if (typeof session.createdAt !== 'string' || !session.createdAt.trim()) {
    return { ok: false, error: `第 ${index + 1} 筆練習紀錄 createdAt 無效` };
  }
  if (typeof session.updatedAt !== 'string' || !session.updatedAt.trim()) {
    return { ok: false, error: `第 ${index + 1} 筆練習紀錄 updatedAt 無效` };
  }

  return {
    ok: true,
    session: {
      id: session.id.trim(),
      kind: session.kind,
      itemId: session.itemId.trim(),
      title: typeof session.title === 'string' ? session.title.trim() : '',
      durationSeconds: Math.round(duration),
      summary: typeof session.summary === 'string' ? session.summary.trim() : '',
      createdAt: session.createdAt,
      updatedAt: session.updatedAt
    }
  };
}

export function validateWritingNonMcStore(raw) {
  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, error: '寫作與數學非選資料不是有效的 JSON 格式' };
    }
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: '寫作與數學非選資料根節點必須是物件' };
  }
  if (parsed.version !== WRITING_NONMC_VERSION) {
    return {
      ok: false,
      error: `不支援的寫作與數學非選資料版本（預期 version=${WRITING_NONMC_VERSION}）`
    };
  }
  if (!Array.isArray(parsed.sessions)) {
    return { ok: false, error: '寫作與數學非選資料缺少有效的 sessions 陣列' };
  }
  if (!isPlainObject(parsed.mastery)) {
    return { ok: false, error: '寫作與數學非選資料缺少有效的 mastery 物件' };
  }

  const normalizedSessions = [];
  for (let i = 0; i < parsed.sessions.length; i += 1) {
    const check = validateSessionRecord(parsed.sessions[i], i);
    if (!check.ok) {
      return { ok: false, error: check.error };
    }
    normalizedSessions.push(check.session);
  }

  const normalizedMastery = {};
  for (const [itemId, entry] of Object.entries(parsed.mastery)) {
    if (!itemId.trim()) {
      return { ok: false, error: 'mastery 包含空白的 itemId' };
    }
    if (!isPlainObject(entry)) {
      return { ok: false, error: `mastery[${itemId}] 必須是物件` };
    }
    if (!MASTERY_STATUS_SET.has(entry.status)) {
      return { ok: false, error: `mastery[${itemId}] 狀態無效` };
    }
    if (typeof entry.updatedAt !== 'string' || !entry.updatedAt.trim()) {
      return { ok: false, error: `mastery[${itemId}] 缺少有效的 updatedAt` };
    }
    normalizedMastery[itemId] = {
      status: entry.status,
      updatedAt: entry.updatedAt
    };
  }

  return {
    ok: true,
    store: {
      version: WRITING_NONMC_VERSION,
      sessions: normalizedSessions,
      mastery: normalizedMastery
    }
  };
}

export function loadWritingNonMcStore(storage) {
  const empty = createEmptyStore();
  if (!storage || typeof storage.getItem !== 'function') {
    return empty;
  }
  const raw = storage.getItem(WRITING_NONMC_KEY);
  if (raw == null) {
    return empty;
  }
  const check = validateWritingNonMcStore(raw);
  return check.ok ? check.store : empty;
}

export function saveWritingNonMcStore(storage, store) {
  if (!storage || typeof storage.setItem !== 'function') {
    return { ok: false, error: '目前環境不支援寫入 localStorage。' };
  }
  const check = validateWritingNonMcStore(store);
  if (!check.ok) {
    return { ok: false, error: check.error };
  }
  try {
    storage.setItem(WRITING_NONMC_KEY, JSON.stringify(check.store));
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

export function addPracticeSession(store, sessionInput, now = new Date()) {
  const baseCheck = validateWritingNonMcStore(store);
  const baseStore = baseCheck.ok ? baseCheck.store : createEmptyStore();

  const input = isPlainObject(sessionInput) ? sessionInput : {};
  const kind = input.kind;
  const itemId = typeof input.itemId === 'string' ? input.itemId.trim() : '';
  if (!SESSION_KIND_SET.has(kind)) {
    throw new Error(`Invalid session kind: ${kind}`);
  }
  if (!itemId) {
    throw new Error('sessionInput.itemId is required');
  }

  const iso = toValidDate(now).toISOString();
  const durationSeconds =
    typeof input.durationSeconds === 'number' &&
    Number.isFinite(input.durationSeconds) &&
    input.durationSeconds >= 0
      ? Math.round(input.durationSeconds)
      : 0;

  const session = {
    id:
      typeof input.id === 'string' && input.id.trim()
        ? input.id.trim()
        : generateSessionId(),
    kind,
    itemId,
    title: typeof input.title === 'string' ? input.title.trim() : '',
    durationSeconds,
    summary: typeof input.summary === 'string' ? input.summary.trim() : '',
    createdAt: iso,
    updatedAt: iso
  };

  return {
    version: WRITING_NONMC_VERSION,
    sessions: [...baseStore.sessions, session],
    mastery: { ...baseStore.mastery }
  };
}

export function setProblemMastery(store, itemId, status, now = new Date()) {
  const baseCheck = validateWritingNonMcStore(store);
  const baseStore = baseCheck.ok ? baseCheck.store : createEmptyStore();

  const cleanId = typeof itemId === 'string' ? itemId.trim() : '';
  if (!cleanId) {
    throw new Error('itemId is required');
  }
  if (!MASTERY_STATUS_SET.has(status)) {
    throw new Error(`Invalid mastery status: ${status}`);
  }

  const iso = toValidDate(now).toISOString();
  return {
    version: WRITING_NONMC_VERSION,
    sessions: baseStore.sessions.slice(),
    mastery: {
      ...baseStore.mastery,
      [cleanId]: {
        status,
        updatedAt: iso
      }
    }
  };
}

/**
 * Count practice sessions recorded within the last 7 Taiwan calendar days (inclusive of today).
 */
export function countWeeklySessions(store, now = new Date()) {
  const sessions = Array.isArray(store?.sessions) ? store.sessions : [];
  const today = twDateKey(now);
  const windowStart = addDays(today, -6);

  let count = 0;
  for (const session of sessions) {
    if (!session || typeof session.createdAt !== 'string') continue;
    const ms = Date.parse(session.createdAt);
    if (!Number.isFinite(ms)) continue;
    const sessionDay = twDateKey(new Date(ms));
    if (sessionDay >= windowStart && sessionDay <= today) {
      count += 1;
    }
  }
  return count;
}

/**
 * Merge local and incoming writing/non-MC stores:
 * - sessions merged by id, keeping strictly newer updatedAt (tie keeps local)
 * - mastery merged by itemId, keeping strictly newer updatedAt (tie keeps local)
 */
export function mergeWritingNonMcStores(localStore, incomingStore) {
  const localCheck = validateWritingNonMcStore(localStore);
  const incomingCheck = validateWritingNonMcStore(incomingStore);
  const local = localCheck.ok ? localCheck.store : createEmptyStore();
  const incoming = incomingCheck.ok ? incomingCheck.store : createEmptyStore();

  const sessionMap = new Map();
  for (const s of local.sessions) {
    sessionMap.set(s.id, s);
  }

  let addedSessions = 0;
  let updatedSessions = 0;

  for (const s of incoming.sessions) {
    if (!sessionMap.has(s.id)) {
      sessionMap.set(s.id, s);
      addedSessions += 1;
    } else {
      const existing = sessionMap.get(s.id);
      if (isIncomingNewer(existing.updatedAt, s.updatedAt)) {
        sessionMap.set(s.id, s);
        updatedSessions += 1;
      }
    }
  }

  const mergedMastery = { ...local.mastery };
  let updatedMastery = 0;

  for (const [itemId, entry] of Object.entries(incoming.mastery)) {
    if (!Object.prototype.hasOwnProperty.call(mergedMastery, itemId)) {
      mergedMastery[itemId] = entry;
      updatedMastery += 1;
    } else if (isIncomingNewer(mergedMastery[itemId].updatedAt, entry.updatedAt)) {
      mergedMastery[itemId] = entry;
      updatedMastery += 1;
    }
  }

  return {
    store: {
      version: WRITING_NONMC_VERSION,
      sessions: Array.from(sessionMap.values()),
      mastery: mergedMastery
    },
    addedSessions,
    updatedSessions,
    updatedMastery
  };
}
