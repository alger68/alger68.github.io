import test from 'node:test';
import assert from 'node:assert/strict';

import { HUB_CONFIG } from '../assets/js/config.js';
import {
  twDateString,
  formatBackupFilename,
  formatBackupDateLabel
} from '../assets/js/hub.js';

test('test_hub_config_exports_frozen_expected_contract', () => {
  assert.equal(Object.isFrozen(HUB_CONFIG), true);
  assert.equal(Object.isFrozen(HUB_CONFIG.sites), true);
  assert.equal(HUB_CONFIG.examDateISO, '2027-05-15T08:20:00+08:00');
  assert.equal(HUB_CONFIG.hubStorageKey, 'jhsee-hub-v1');
  assert.equal(HUB_CONFIG.juniorHighNotesUrl, 'https://junior-high-study-notes.vercel.app');
  assert.equal(HUB_CONFIG.sites.studyNotes, '/JHSEE-Study-Planner/assets/study-notes/');
  assert.equal(HUB_CONFIG.sites.allSubjects, '/JHSEE-All-Subjects/');
  assert.equal(HUB_CONFIG.sites.english, '/JHSEE-English-Adventure/');
  assert.equal(HUB_CONFIG.sites.englishDownloads, '/JHSEE-English-Adventure/downloads/');
  assert.equal(HUB_CONFIG.sites.planner, '/JHSEE-Study-Planner/');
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
