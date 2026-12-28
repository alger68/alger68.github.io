import test from 'node:test';
import assert from 'node:assert/strict';

import { HUB_CONFIG } from '../assets/js/config.js';
import {
  twDateString,
  formatBackupFilename,
  formatBackupDateLabel,
  computeExamCountdown,
  normalizeStudyMode,
  getTodayStepsForMode,
  getBrotherSprintPlan
} from '../assets/js/hub.js';

test('test_hub_config_exports_frozen_expected_contract', () => {
  assert.equal(Object.isFrozen(HUB_CONFIG), true);
  assert.equal(Object.isFrozen(HUB_CONFIG.sites), true);
  assert.equal(HUB_CONFIG.examDateISO, '2027-05-15T08:20:00+08:00');
  assert.equal(HUB_CONFIG.examLabel, '預定 2027/5/15（六）–5/16（日），以心測中心簡章為準');
  assert.equal(HUB_CONFIG.hubStorageKey, 'jhsee-hub-v1');
  assert.equal(HUB_CONFIG.studyModeStorageKey, 'jhsee-hub-mode-v1');
  assert.equal(HUB_CONFIG.juniorHighNotesUrl, 'https://junior-high-study-notes.vercel.app/curriculum');
  assert.equal(HUB_CONFIG.sites.completeNotes, '/JHSEE-Complete-Notes/');
  assert.equal(HUB_CONFIG.sites.studyNotes, '/JHSEE-Study-Planner/assets/study-notes/');
  assert.equal(HUB_CONFIG.sites.allSubjects, '/JHSEE-All-Subjects/');
  assert.equal(HUB_CONFIG.sites.english, '/JHSEE-English-Adventure/');
  assert.equal(HUB_CONFIG.sites.englishDownloads, '/JHSEE-English-Adventure/downloads/');
  assert.equal(HUB_CONFIG.sites.planner, '/JHSEE-Study-Planner/');
  assert.equal(HUB_CONFIG.sites.writingNonMc, '/writing-nonmc/');
  assert.equal(HUB_CONFIG.sites.tools, '/tools/');
});

test('test_tw_date_and_backup_filename_use_taiwan_timezone', () => {
  // 2026-12-14T16:30:00Z is 2026-12-15 00:30 in Taiwan (+08:00)
  const sample = new Date('2026-12-14T16:30:00Z');
  assert.equal(twDateString(sample), '2026-12-15');
  assert.equal(formatBackupFilename(sample), 'jhsee-backup-2026-12-15.json');
  assert.equal(formatBackupDateLabel(sample.toISOString()), '2026/12/15 00:30（台灣時間）');
  assert.equal(formatBackupDateLabel('not-a-date'), 'not-a-date');
});

test('test_computeExamCountdown_uses_taiwan_calendar_dates_and_handles_boundaries', () => {
  // 2026-12-18 -> 2027-05-15 = 148 days = 21 週 1 天 (MUSE anchor 148)
  const day148 = computeExamCountdown(HUB_CONFIG.examDateISO, new Date('2026-12-18T10:00:00+08:00'));
  assert.deepEqual(day148, {
    daysLeft: 148,
    weeks: 21,
    remDays: 1,
    weeksText: '21 週 1 天',
    isExamDayOrPast: false
  });

  // 2026-12-19 -> 2027-05-15 = 147 days = 21 週 (MUSE anchor 147, exact division)
  const day147 = computeExamCountdown(HUB_CONFIG.examDateISO, new Date('2026-12-19T10:00:00+08:00'));
  assert.deepEqual(day147, {
    daysLeft: 147,
    weeks: 21,
    remDays: 0,
    weeksText: '21 週',
    isExamDayOrPast: false
  });

  // 2027-05-13T16:30:00Z is 2027-05-14 00:30 in Taiwan -> 1 day left (< 1 week, MUSE anchor 1)
  const oneDayBefore = computeExamCountdown(HUB_CONFIG.examDateISO, new Date('2027-05-13T16:30:00Z'));
  assert.deepEqual(oneDayBefore, {
    daysLeft: 1,
    weeks: 0,
    remDays: 1,
    weeksText: '',
    isExamDayOrPast: false
  });

  // 6 days before -> < 1 week, weeksText empty (MUSE anchor 6)
  const sixDaysBefore = computeExamCountdown(HUB_CONFIG.examDateISO, new Date('2027-05-09T10:00:00+08:00'));
  assert.deepEqual(sixDaysBefore, {
    daysLeft: 6,
    weeks: 0,
    remDays: 6,
    weeksText: '',
    isExamDayOrPast: false
  });

  // Exactly 7 days before -> 1 週 (exact division, no remainder, MUSE anchor 7)
  const sevenDaysBefore = computeExamCountdown(HUB_CONFIG.examDateISO, new Date('2027-05-08T10:00:00+08:00'));
  assert.deepEqual(sevenDaysBefore, {
    daysLeft: 7,
    weeks: 1,
    remDays: 0,
    weeksText: '1 週',
    isExamDayOrPast: false
  });

  // 8 days before -> 1 週 1 天
  const eightDaysBefore = computeExamCountdown(HUB_CONFIG.examDateISO, new Date('2027-05-07T23:59:00+08:00'));
  assert.deepEqual(eightDaysBefore, {
    daysLeft: 8,
    weeks: 1,
    remDays: 1,
    weeksText: '1 週 1 天',
    isExamDayOrPast: false
  });

  // Exam day itself (even before 08:20) -> 0 days left, isExamDayOrPast = true
  const examDay = computeExamCountdown(HUB_CONFIG.examDateISO, new Date('2027-05-15T06:00:00+08:00'));
  assert.deepEqual(examDay, {
    daysLeft: 0,
    weeks: 0,
    remDays: 0,
    weeksText: '',
    isExamDayOrPast: true
  });

  // After exam day -> clamped to 0
  const pastExam = computeExamCountdown(HUB_CONFIG.examDateISO, new Date('2027-05-20T12:00:00+08:00'));
  assert.deepEqual(pastExam, {
    daysLeft: 0,
    weeks: 0,
    remDays: 0,
    weeksText: '',
    isExamDayOrPast: true
  });
});

test('test_normalizeStudyMode_defaults_invalid_values_to_normal', () => {
  assert.equal(normalizeStudyMode('examweek'), 'examweek');
  assert.equal(normalizeStudyMode('normal'), 'normal');
  assert.equal(normalizeStudyMode(null), 'normal');
  assert.equal(normalizeStudyMode(undefined), 'normal');
  assert.equal(normalizeStudyMode(''), 'normal');
  assert.equal(normalizeStudyMode('EXAMWEEK'), 'normal');
  assert.equal(normalizeStudyMode('invalid'), 'normal');
});

test('test_getTodayStepsForMode_preserves_keys_and_55min_total_in_both_modes', () => {
  const sumMinutes = steps => steps.reduce((acc, s) => {
    const match = s.sub.match(/約\s*(\d+)\s*分鐘/);
    assert.ok(match, `Expected minutes in "${s.sub}"`);
    return acc + Number(match[1]);
  }, 0);

  const normalSteps = getTodayStepsForMode('normal', HUB_CONFIG);
  assert.deepEqual(normalSteps.map(s => s.key), ['en', 'all', 'plan']);
  assert.equal(sumMinutes(normalSteps), 55);
  assert.equal(normalSteps[0].title, '英文每日一課');
  assert.equal(normalSteps[0].href, '/JHSEE-English-Adventure/');
  assert.equal(normalSteps[0].cta, '開始');
  assert.equal(normalSteps[0].external, false);
  assert.equal(normalSteps[1].title, '全科今日任務');
  assert.equal(normalSteps[1].href, '/JHSEE-All-Subjects/');
  assert.equal(normalSteps[2].title, '讀書計畫打卡');
  assert.equal(normalSteps[2].href, '/JHSEE-Study-Planner/');

  const examSteps = getTodayStepsForMode('examweek', HUB_CONFIG);
  assert.deepEqual(examSteps.map(s => s.key), ['en', 'all', 'plan']);
  assert.equal(sumMinutes(examSteps), 55);
  assert.equal(examSteps[0].title, '階硯筆記複習（段考範圍）');
  assert.equal(examSteps[0].href, HUB_CONFIG.juniorHighNotesUrl);
  assert.equal(examSteps[0].cta, '前往 ↗');
  assert.equal(examSteps[0].external, true);
  assert.equal(examSteps[1].title, '知識小站章節檢測');
  assert.equal(examSteps[1].href, '/JHSEE-Study-Planner/assets/study-notes/');
  assert.equal(examSteps[1].cta, '開始');
  assert.equal(examSteps[1].external, false);
  assert.equal(examSteps[2].title, '錯題重看＋打卡');
  assert.equal(examSteps[2].href, '/JHSEE-Study-Planner/');
  assert.equal(examSteps[2].cta, '開始');
  assert.equal(examSteps[2].external, false);

  // Invalid mode falls back to normal
  assert.deepEqual(getTodayStepsForMode('unknown', HUB_CONFIG), normalSteps);
});

test('test_dual_learner_modes_and_brother_sprint_plan', () => {
  assert.equal(normalizeStudyMode('sister'), 'sister');
  assert.equal(normalizeStudyMode('all'), 'all');
  assert.equal(normalizeStudyMode('SISTER'), 'normal');

  assert.match(getBrotherSprintPlan(10).phaseLabel, /最後 2 週/);
  assert.match(getBrotherSprintPlan(45).phaseLabel, /考前 60 天/);
  assert.match(getBrotherSprintPlan(120).phaseLabel, /總複習黃金期/);
  assert.match(getBrotherSprintPlan(200).phaseLabel, /穩紮穩打衝刺期/);
});
