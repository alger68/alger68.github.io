const DAY_MS = 86400000;
const TW_OFFSET_MS = 8 * 3600000;
const ENGLISH_TOTAL_DAYS = 250;
const COMPLETE_NOTES_TOTAL_UNITS = 35;

const PLANNER_EXTRA_KEYS = Object.freeze([
  'jhseePlanner.v1.profile',
  'jhseePlanner.v1.settings',
  'jhseePlanner.v1.dailyTasks',
  'jhseePlanner.v1.miniChecks',
  'jhseePlanner.v1.mastery',
  'jhseePlanner.v1.ui'
]);

export const MANAGED_STORAGE_KEYS = Object.freeze([
  'jhsee-hub-v1',
  'jhsee.adventure.v1',
  'jhseeStateV2',
  'jhseeState',
  'jhseeOfficialExamsV1',
  'jhseeSpeechPreferencesV1',
  'jhseePlanner.v1.profile',
  'jhseePlanner.v1.diagnostics',
  'jhseePlanner.v1.settings',
  'jhseePlanner.v1.dailyTasks',
  'jhseePlanner.v1.practiceLogs',
  'jhseePlanner.v1.reviewSchedule',
  'jhseePlanner.v1.miniChecks',
  'jhseePlanner.v1.mastery',
  'jhseePlanner.v1.ui',
  'jh-study-notes.progress.v1',
  'jhsee-paper-mistakes-v1',
  'jhsee-writing-nonmc-v1',
  'hk116_mastered_v1',
  'hk116_exam_date',
  'hk116_theme',
  'hk116_sister_mastered_v1',
  'hk116_sister_exam_date'
]);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseJsonObject(raw, label) {
  const parsed = JSON.parse(raw);
  if (!isPlainObject(parsed)) {
    throw new Error(`${label} must be a JSON object`);
  }
  return parsed;
}

function parseJsonArray(raw, label) {
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error(`${label} must be a JSON array`);
  }
  return parsed;
}

function twDateKey(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  const ms = date.getTime();
  if (!Number.isFinite(ms)) {
    throw new Error('Invalid date passed to readAllSitesSummary');
  }
  return new Date(ms + TW_OFFSET_MS).toISOString().slice(0, 10);
}

function addDays(dateStr, days) {
  return new Date(Date.parse(`${dateStr}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

function safeGetItem(storage, key) {
  if (!storage || typeof storage.getItem !== 'function') {
    return null;
  }
  return storage.getItem(key);
}

function buildEmptyRecent7Days(today) {
  const days = [];
  for (let i = 6; i >= 0; i -= 1) {
    days.push({ date: addDays(today, -i), count: 0 });
  }
  return days;
}

function readHubSummary(storage, today) {
  const base = {
    status: 'empty',
    todayDoneCount: 0,
    todaySteps: { en: false, all: false, plan: false },
    streakDays: 0,
    recent7Days: buildEmptyRecent7Days(today)
  };
  try {
    const raw = safeGetItem(storage, 'jhsee-hub-v1');
    if (raw == null) return base;
    const data = parseJsonObject(raw, 'jhsee-hub-v1');

    const countDay = day => {
      const rec = data[day];
      if (!isPlainObject(rec)) return 0;
      return ['en', 'all', 'plan'].filter(k => Boolean(rec[k])).length;
    };

    const todayRec = isPlainObject(data[today]) ? data[today] : {};
    const todaySteps = {
      en: Boolean(todayRec.en),
      all: Boolean(todayRec.all),
      plan: Boolean(todayRec.plan)
    };
    const todayDoneCount = countDay(today);

    let streakDays = 0;
    let cursor = todayDoneCount < 3 ? addDays(today, -1) : today;
    while (countDay(cursor) === 3) {
      streakDays += 1;
      cursor = addDays(cursor, -1);
    }

    const recent7Days = [];
    for (let i = 6; i >= 0; i -= 1) {
      const date = addDays(today, -i);
      recent7Days.push({ date, count: countDay(date) });
    }

    return {
      status: 'ok',
      todayDoneCount,
      todaySteps,
      streakDays,
      recent7Days
    };
  } catch {
    return { ...base, status: 'error' };
  }
}

function formatLatestMockSummary(records) {
  const valid = records.filter(isPlainObject);
  if (valid.length === 0) return null;
  const sorted = valid
    .slice()
    .sort((a, b) => String(a.date ?? '').localeCompare(String(b.date ?? '')));
  const latest = sorted.at(-1);
  const title = typeof latest.title === 'string' && latest.title.trim()
    ? latest.title.trim()
    : '模擬考';
  const date = typeof latest.date === 'string' && latest.date.trim()
    ? latest.date.trim()
    : '';
  return date ? `${title}（${date}）` : title;
}

function readAllSubjectsSummary(storage) {
  const base = {
    status: 'empty',
    level: null,
    exp: null,
    wrongCount: 0,
    examReportCount: 0,
    latestMockSummary: null
  };
  try {
    const raw = safeGetItem(storage, 'jhsee.adventure.v1');
    if (raw == null) return base;
    const data = parseJsonObject(raw, 'jhsee.adventure.v1');
    if ('version' in data && data.version !== 1) {
      throw new Error('Unsupported All-Subjects state version');
    }
    if (data.player !== undefined && !isPlainObject(data.player)) {
      throw new Error('Invalid player field');
    }
    if (data.wrongQuestions !== undefined && !Array.isArray(data.wrongQuestions)) {
      throw new Error('Invalid wrongQuestions field');
    }
    if (data.examReports !== undefined && !Array.isArray(data.examReports)) {
      throw new Error('Invalid examReports field');
    }
    if (data.mockExamRecords !== undefined && !Array.isArray(data.mockExamRecords)) {
      throw new Error('Invalid mockExamRecords field');
    }

    const level = Number.isFinite(data.player?.level) ? data.player.level : null;
    const exp = Number.isFinite(data.player?.exp) ? data.player.exp : null;
    const wrongCount = (data.wrongQuestions ?? []).filter(item => item && !item.resolved).length;
    const examReportCount = (data.examReports ?? []).length;
    const latestMockSummary = formatLatestMockSummary(data.mockExamRecords ?? []);

    return {
      status: 'ok',
      level,
      exp,
      wrongCount,
      examReportCount,
      latestMockSummary
    };
  } catch {
    return { ...base, status: 'error' };
  }
}

function computeDateStreak(activityDates, today) {
  const dates = new Set(
    activityDates.filter(d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
  );
  let cursor = today;
  let count = 0;
  if (!dates.has(cursor)) {
    cursor = addDays(cursor, -1);
  }
  while (dates.has(cursor)) {
    count += 1;
    cursor = addDays(cursor, -1);
  }
  return count;
}

function readEnglishSummary(storage, today) {
  const base = {
    status: 'empty',
    completedDaysCount: 0,
    totalDays: ENGLISH_TOTAL_DAYS,
    xp: 0,
    streakDays: 0,
    pendingWrongCount: 0,
    officialExamCount: 0
  };
  try {
    const rawV2 = safeGetItem(storage, 'jhseeStateV2');
    const rawLegacy = rawV2 == null ? safeGetItem(storage, 'jhseeState') : null;
    const rawExams = safeGetItem(storage, 'jhseeOfficialExamsV1');

    if (rawV2 == null && rawLegacy == null && rawExams == null) {
      return base;
    }

    let completedDaysCount = 0;
    let xp = 0;
    let streakDays = 0;
    let pendingWrongCount = 0;
    let officialExamCount = 0;

    if (rawV2 != null) {
      const v2 = parseJsonObject(rawV2, 'jhseeStateV2');
      const legacyDone = Array.isArray(v2.legacyDone)
        ? v2.legacyDone.filter(d => Number.isInteger(d) && d > 0)
        : [];
      const completionDays = isPlainObject(v2.completions)
        ? Object.keys(v2.completions)
          .map(Number)
          .filter(d => Number.isInteger(d) && d > 0)
        : [];
      completedDaysCount = new Set([...legacyDone, ...completionDays]).size;
      xp = Number.isFinite(v2.xp) ? Math.max(0, Math.floor(v2.xp)) : 0;
      streakDays = Array.isArray(v2.activityDates)
        ? computeDateStreak(v2.activityDates, today)
        : 0;
      if (isPlainObject(v2.wrong)) {
        pendingWrongCount = Object.values(v2.wrong).filter(w => {
          if (!isPlainObject(w)) return false;
          const stage = Number.isInteger(w.stage) ? w.stage : 0;
          const dueOk = typeof w.due !== 'string' || w.due <= today;
          return stage < 5 && dueOk;
        }).length;
      }
    } else if (rawLegacy != null) {
      const legacy = parseJsonObject(rawLegacy, 'jhseeState');
      const legacyDone = Array.isArray(legacy.done)
        ? legacy.done.filter(d => Number.isInteger(d) && d > 0)
        : [];
      completedDaysCount = new Set(legacyDone).size;
      xp = Number.isFinite(legacy.xp) ? Math.max(0, Math.floor(legacy.xp)) : 0;
    }

    if (rawExams != null) {
      const exams = parseJsonObject(rawExams, 'jhseeOfficialExamsV1');
      if (exams.attempts !== undefined && !Array.isArray(exams.attempts)) {
        throw new Error('Invalid jhseeOfficialExamsV1.attempts');
      }
      officialExamCount = (exams.attempts ?? []).length;
    }

    return {
      status: 'ok',
      completedDaysCount,
      totalDays: ENGLISH_TOTAL_DAYS,
      xp,
      streakDays,
      pendingWrongCount,
      officialExamCount
    };
  } catch {
    return { ...base, status: 'error' };
  }
}

function readPlannerSummary(storage, today) {
  const base = {
    status: 'empty',
    diagnosticCount: 0,
    practiceLogCount: 0,
    pendingReviewCount: 0,
    studyNotesAnsweredCount: 0
  };
  try {
    const rawDiag = safeGetItem(storage, 'jhseePlanner.v1.diagnostics');
    const rawLogs = safeGetItem(storage, 'jhseePlanner.v1.practiceLogs');
    const rawReview = safeGetItem(storage, 'jhseePlanner.v1.reviewSchedule');
    const rawNotes = safeGetItem(storage, 'jh-study-notes.progress.v1');
    const extraRaws = PLANNER_EXTRA_KEYS.map(key => safeGetItem(storage, key));

    const hasAnyKey = rawDiag != null
      || rawLogs != null
      || rawReview != null
      || rawNotes != null
      || extraRaws.some(v => v != null);

    if (!hasAnyKey) return base;

    for (const rawExtra of extraRaws) {
      if (rawExtra != null) JSON.parse(rawExtra);
    }

    const diagnostics = rawDiag != null
      ? parseJsonArray(rawDiag, 'jhseePlanner.v1.diagnostics')
      : [];
    const practiceLogs = rawLogs != null
      ? parseJsonArray(rawLogs, 'jhseePlanner.v1.practiceLogs')
      : [];
    const reviewSchedule = rawReview != null
      ? parseJsonArray(rawReview, 'jhseePlanner.v1.reviewSchedule')
      : [];
    const studyNotes = rawNotes != null
      ? parseJsonObject(rawNotes, 'jh-study-notes.progress.v1')
      : null;

    if (studyNotes?.answers !== undefined && !isPlainObject(studyNotes.answers)) {
      throw new Error('Invalid jh-study-notes.progress.v1.answers');
    }

    const pendingReviewCount = reviewSchedule.filter(item => {
      if (!isPlainObject(item)) return false;
      if (item.deleted || item.mastered) return false;
      return typeof item.nextReviewAt !== 'string' || item.nextReviewAt <= today;
    }).length;

    const studyNotesAnsweredCount = studyNotes?.answers
      ? Object.keys(studyNotes.answers).length
      : 0;

    return {
      status: 'ok',
      diagnosticCount: diagnostics.length,
      practiceLogCount: practiceLogs.length,
      pendingReviewCount,
      studyNotesAnsweredCount
    };
  } catch {
    return { ...base, status: 'error' };
  }
}

function readCompleteNotesSummary(storage) {
  const base = {
    status: 'empty',
    masteredCount: 0,
    totalUnits: COMPLETE_NOTES_TOTAL_UNITS
  };
  try {
    const raw = safeGetItem(storage, 'hk116_mastered_v1');
    if (raw == null) return base;
    const arr = parseJsonArray(raw, 'hk116_mastered_v1');
    const uniqueIds = new Set(arr.filter(id => typeof id === 'string' && id.trim().length > 0));
    return {
      status: 'ok',
      masteredCount: uniqueIds.size,
      totalUnits: COMPLETE_NOTES_TOTAL_UNITS
    };
  } catch {
    return { ...base, status: 'error' };
  }
}

/**
 * Strictly read-only cross-site summary reader across the same-origin JHSEE apps.
 */
export function readAllSitesSummary(storage, now = new Date()) {
  const today = twDateKey(now);
  const hub = readHubSummary(storage, today);
  const allSubjects = readAllSubjectsSummary(storage);
  const english = readEnglishSummary(storage, today);
  const planner = readPlannerSummary(storage, today);
  const completeNotes = readCompleteNotesSummary(storage);

  const hasAnyData = [hub, allSubjects, english, planner, completeNotes].some(
    site => site.status === 'ok'
  );

  return {
    hasAnyData,
    hub,
    allSubjects,
    english,
    planner,
    completeNotes
  };
}
