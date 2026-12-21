import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MANAGED_STORAGE_KEYS,
  readAllSitesSummary
} from '../assets/js/progress-adapter.js';

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  const writes = [];
  return {
    store,
    writes,
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      writes.push(['setItem', key, value]);
      store.set(key, String(value));
    },
    removeItem(key) {
      writes.push(['removeItem', key]);
      store.delete(key);
    },
    clear() {
      writes.push(['clear']);
      store.clear();
    }
  };
}

test('test_empty_storage_returns_hasAnyData_false_without_throwing', () => {
  const storage = createMemoryStorage();
  const now = new Date('2026-12-14T12:00:00+08:00');
  const summary = readAllSitesSummary(storage, now);

  assert.equal(summary.hasAnyData, false);

  assert.equal(summary.hub.status, 'empty');
  assert.equal(summary.hub.todayDoneCount, 0);
  assert.deepEqual(summary.hub.todaySteps, { en: false, all: false, plan: false });
  assert.equal(summary.hub.streakDays, 0);
  assert.equal(summary.hub.recent7Days.length, 7);
  assert.equal(summary.hub.recent7Days[6].date, '2026-12-14');
  assert.ok(summary.hub.recent7Days.every(day => day.count === 0));

  assert.equal(summary.allSubjects.status, 'empty');
  assert.equal(summary.allSubjects.level, null);
  assert.equal(summary.allSubjects.exp, null);
  assert.equal(summary.allSubjects.wrongCount, 0);
  assert.equal(summary.allSubjects.examReportCount, 0);
  assert.equal(summary.allSubjects.latestMockSummary, null);

  assert.equal(summary.english.status, 'empty');
  assert.equal(summary.english.completedDaysCount, 0);
  assert.equal(summary.english.totalDays, 250);
  assert.equal(summary.english.xp, 0);
  assert.equal(summary.english.streakDays, 0);
  assert.equal(summary.english.pendingWrongCount, 0);
  assert.equal(summary.english.officialExamCount, 0);

  assert.equal(summary.planner.status, 'empty');
  assert.equal(summary.planner.diagnosticCount, 0);
  assert.equal(summary.planner.practiceLogCount, 0);
  assert.equal(summary.planner.pendingReviewCount, 0);
  assert.equal(summary.planner.studyNotesAnsweredCount, 0);

  assert.equal(summary.completeNotes.status, 'empty');
  assert.equal(summary.completeNotes.masteredCount, 0);
  assert.equal(summary.completeNotes.totalUnits, 35);

  assert.ok(Object.isFrozen(MANAGED_STORAGE_KEYS));
  assert.ok(MANAGED_STORAGE_KEYS.includes('hk116_mastered_v1'));
  assert.ok(MANAGED_STORAGE_KEYS.includes('jhsee-hub-v1'));
  assert.ok(MANAGED_STORAGE_KEYS.includes('jhsee.adventure.v1'));
  assert.ok(MANAGED_STORAGE_KEYS.includes('jhseeStateV2'));
  assert.ok(MANAGED_STORAGE_KEYS.includes('jhseeOfficialExamsV1'));
  assert.ok(MANAGED_STORAGE_KEYS.includes('jhseePlanner.v1.diagnostics'));
  assert.ok(MANAGED_STORAGE_KEYS.includes('jh-study-notes.progress.v1'));
});

test('test_corrupt_json_in_one_site_isolates_error_and_reads_other_sites', () => {
  const storage = createMemoryStorage({
    'jhsee-hub-v1': JSON.stringify({
      '2026-12-14': { en: true, all: false, plan: true }
    }),
    'jhsee.adventure.v1': '{not valid json!!!',
    'jhseeStateV2': JSON.stringify({
      version: 2,
      xp: 320,
      legacyDone: [1, 2],
      activityDates: ['2026-12-13', '2026-12-14'],
      completions: { 3: { first: { day: 3 }, last: { day: 3 }, best: 100 } },
      wrong: {},
      attempts: []
    }),
    'jhseePlanner.v1.diagnostics': JSON.stringify([{ id: 'diag-1', date: '2026-12-01' }])
  });

  const summary = readAllSitesSummary(storage, new Date('2026-12-14T10:00:00+08:00'));

  assert.equal(summary.hasAnyData, true);
  assert.equal(summary.allSubjects.status, 'error');
  assert.equal(summary.allSubjects.level, null);
  assert.equal(summary.allSubjects.wrongCount, 0);

  assert.equal(summary.hub.status, 'ok');
  assert.equal(summary.hub.todayDoneCount, 2);

  assert.equal(summary.english.status, 'ok');
  assert.equal(summary.english.completedDaysCount, 3);
  assert.equal(summary.english.xp, 320);

  assert.equal(summary.planner.status, 'ok');
  assert.equal(summary.planner.diagnosticCount, 1);
});

test('test_valid_multi_site_storage_extracts_streak_mistakes_and_progress', () => {
  const now = new Date('2026-12-14T21:00:00+08:00');
  const storage = createMemoryStorage({
    'jhsee-hub-v1': JSON.stringify({
      '2026-12-11': { en: true, all: true, plan: true },
      '2026-12-12': { en: true, all: true, plan: true },
      '2026-12-13': { en: true, all: true, plan: true },
      '2026-12-14': { en: true, all: false, plan: false }
    }),
    'jhsee.adventure.v1': JSON.stringify({
      version: 1,
      player: { level: 7, exp: 1850 },
      subjectProgress: { math: { cleared: 3 } },
      wrongQuestions: [
        { questionId: 'm-1', resolved: false },
        { questionId: 'm-2', resolved: true },
        { questionId: 'e-1' }
      ],
      examReports: [{ id: 'r1' }, { id: 'r2' }],
      mockExamRecords: [
        {
          id: 'mock-1',
          date: '2026-10-15',
          title: '第一次模考',
          grades: { chinese: 'B++', english: 'A', math: 'B+', social: 'A', science: 'B' }
        },
        {
          id: 'mock-2',
          date: '2026-12-01',
          title: '第二次模考',
          grades: { chinese: 'A', english: 'A+', math: 'A', social: 'A', science: 'B++' }
        }
      ]
    }),
    'jhseeStateV2': JSON.stringify({
      version: 2,
      xp: 940,
      legacyDone: [1, 2, 3],
      activityDates: ['2026-12-11', '2026-12-12', '2026-12-13'],
      completions: {
        3: { first: { day: 3 }, last: { day: 3 }, best: 90 },
        4: { first: { day: 4 }, last: { day: 4 }, best: 100 },
        5: { first: { day: 5 }, last: { day: 5 }, best: 80 }
      },
      wrong: {
        '4:q1': { day: 4, questionId: 'q1', stage: 1, due: '2026-12-14' },
        '4:q2': { day: 4, questionId: 'q2', stage: 2, due: '2026-12-20' },
        '5:q1': { day: 5, questionId: 'q1', stage: 5, due: '2026-12-01' }
      },
      attempts: []
    }),
    'jhseeOfficialExamsV1': JSON.stringify({
      version: 1,
      drafts: {},
      attempts: [{ attemptId: '114:1' }, { attemptId: '115:1' }]
    }),
    'jhseePlanner.v1.diagnostics': JSON.stringify([{ id: 'd1' }, { id: 'd2' }]),
    'jhseePlanner.v1.practiceLogs': JSON.stringify([{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }]),
    'jhseePlanner.v1.reviewSchedule': JSON.stringify([
      { itemId: 'r1', nextReviewAt: '2026-12-14', deleted: false, mastered: false },
      { itemId: 'r2', nextReviewAt: '2026-12-10', deleted: true, mastered: false },
      { itemId: 'r3', nextReviewAt: '2026-12-18', deleted: false, mastered: false },
      { itemId: 'r4', nextReviewAt: '2026-12-12', deleted: false, mastered: true }
    ]),
    'jh-study-notes.progress.v1': JSON.stringify({
      app: 'jh-study-notes',
      schemaVersion: 1,
      read: ['u1'],
      starred: [],
      answers: { q1: 'a', q2: 'b', q3: 'c', q4: 'd' },
      font: 0
    })
  });

  const summary = readAllSitesSummary(storage, now);

  assert.equal(summary.hasAnyData, true);

  assert.equal(summary.hub.status, 'ok');
  assert.equal(summary.hub.todayDoneCount, 1);
  assert.deepEqual(summary.hub.todaySteps, { en: true, all: false, plan: false });
  assert.equal(summary.hub.streakDays, 3);
  assert.equal(summary.hub.recent7Days.length, 7);
  assert.deepEqual(summary.hub.recent7Days.slice(-4), [
    { date: '2026-12-11', count: 3 },
    { date: '2026-12-12', count: 3 },
    { date: '2026-12-13', count: 3 },
    { date: '2026-12-14', count: 1 }
  ]);

  assert.equal(summary.allSubjects.status, 'ok');
  assert.equal(summary.allSubjects.level, 7);
  assert.equal(summary.allSubjects.exp, 1850);
  assert.equal(summary.allSubjects.wrongCount, 2);
  assert.equal(summary.allSubjects.examReportCount, 2);
  assert.ok(summary.allSubjects.latestMockSummary.includes('第二次模考'));
  assert.ok(summary.allSubjects.latestMockSummary.includes('2026-12-01'));

  assert.equal(summary.english.status, 'ok');
  assert.equal(summary.english.completedDaysCount, 5);
  assert.equal(summary.english.totalDays, 250);
  assert.equal(summary.english.xp, 940);
  assert.equal(summary.english.streakDays, 3);
  assert.equal(summary.english.pendingWrongCount, 1);
  assert.equal(summary.english.officialExamCount, 2);

  assert.equal(summary.planner.status, 'ok');
  assert.equal(summary.planner.diagnosticCount, 2);
  assert.equal(summary.planner.practiceLogCount, 3);
  assert.equal(summary.planner.pendingReviewCount, 1);
  assert.equal(summary.planner.studyNotesAnsweredCount, 4);
});

test('test_readAllSitesSummary_never_mutates_storage', () => {
  const initial = {
    'jhsee-hub-v1': JSON.stringify({ '2026-12-14': { en: true, all: true, plan: true } }),
    'jhsee.adventure.v1': '{broken',
    'jhseeState': JSON.stringify({ xp: 50, done: [1, 2] }),
    'unrelated-key': 'keep-me'
  };
  const storage = createMemoryStorage(initial);
  const throwingStorage = {
    getItem: key => storage.getItem(key),
    setItem() {
      throw new Error('setItem must never be called');
    },
    removeItem() {
      throw new Error('removeItem must never be called');
    },
    clear() {
      throw new Error('clear must never be called');
    }
  };

  const summary = readAllSitesSummary(throwingStorage, new Date('2026-12-14T12:00:00+08:00'));

  assert.equal(storage.writes.length, 0);
  assert.equal(summary.english.status, 'ok');
  assert.equal(summary.english.completedDaysCount, 2);
  assert.equal(summary.english.xp, 50);
  assert.deepEqual(Object.fromEntries(storage.store), initial);
});

test('test_completeNotes_reads_mastered_units_and_isolates_corrupt_json', () => {
  const okStorage = createMemoryStorage({
    hk116_mastered_v1: JSON.stringify(['elite-01', 'math-01', 'math-01', 'science-03'])
  });
  const okSummary = readAllSitesSummary(okStorage, new Date('2026-12-22T12:00:00+08:00'));
  assert.equal(okSummary.hasAnyData, true);
  assert.equal(okSummary.completeNotes.status, 'ok');
  assert.equal(okSummary.completeNotes.masteredCount, 3);
  assert.equal(okSummary.completeNotes.totalUnits, 35);

  const badStorage = createMemoryStorage({
    hk116_mastered_v1: '{bad-json'
  });
  const badSummary = readAllSitesSummary(badStorage, new Date('2026-12-22T12:00:00+08:00'));
  assert.equal(badSummary.completeNotes.status, 'error');
  assert.equal(badSummary.hub.status, 'empty');
});
