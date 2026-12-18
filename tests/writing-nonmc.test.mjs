import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WRITING_FOUR_STEPS,
  WRITING_RUBRIC_GROUPS,
  WRITING_PROMPTS,
  MATH_STEP_CHECKS,
  MATH_TRAPS,
  MATH_NONMC_PROBLEMS
} from '../assets/js/writing-nonmc-data.js';
import {
  WRITING_NONMC_KEY,
  WRITING_NONMC_VERSION,
  getWritingTimerPhase,
  evaluateWritingRubric,
  buildMathMistakeInput,
  loadWritingNonMcStore,
  saveWritingNonMcStore,
  addPracticeSession,
  setProblemMastery,
  countWeeklySessions,
  validateWritingNonMcStore,
  mergeWritingNonMcStores
} from '../assets/js/writing-nonmc-core.js';
import {
  createPaperMistake,
  validateMistakeInput
} from '../assets/js/paper-mistakes.js';
import { MANAGED_STORAGE_KEYS } from '../assets/js/progress-adapter.js';
import {
  exportBackupPayload,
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
    }
  };
}

test('test_getWritingTimerPhase_covers_all_five_stages', () => {
  const p0 = getWritingTimerPhase(0);
  assert.equal(p0.id, 'outline');
  assert.equal(p0.label, '審題與列綱');
  assert.equal(p0.tone, 'info');

  assert.equal(getWritingTimerPhase(299).id, 'outline');
  assert.equal(getWritingTimerPhase(-10).id, 'outline');

  const p1 = getWritingTimerPhase(300);
  assert.equal(p1.id, 'draft');
  assert.equal(p1.label, '專心寫作');
  assert.equal(p1.tone, 'active');
  assert.equal(getWritingTimerPhase(2099).id, 'draft');

  const p2 = getWritingTimerPhase(2100);
  assert.equal(p2.id, 'ending');
  assert.equal(p2.label, '收尾與回扣');
  assert.equal(p2.tone, 'warn');
  assert.equal(getWritingTimerPhase(2399).id, 'ending');

  const p3 = getWritingTimerPhase(2400);
  assert.equal(p3.id, 'review');
  assert.equal(p3.label, '檢查錯字與標點');
  assert.equal(p3.tone, 'alert');
  assert.equal(getWritingTimerPhase(2699).id, 'review');

  const p4 = getWritingTimerPhase(2700);
  assert.equal(p4.id, 'done');
  assert.equal(p4.label, '時間到！請停筆檢核');
  assert.equal(p4.tone, 'done');
  assert.equal(getWritingTimerPhase(3600).id, 'done');
});

test('test_evaluateWritingRubric_maps_4_5_6_levels_with_disclaimer', () => {
  const all12 = {};
  for (const group of WRITING_RUBRIC_GROUPS) {
    for (const item of group.items) {
      all12[item.id] = true;
    }
  }

  // 12/12 -> 6 級分潛力
  const level6 = evaluateWritingRubric(all12);
  assert.equal(level6.totalChecked, 12);
  assert.equal(level6.totalPossible, 12);
  assert.deepEqual(level6.groupCounts, { stance: 3, structure: 3, wording: 3, mechanics: 3 });
  assert.equal(level6.suggestedLevel, '6 級分潛力');
  assert.equal(level6.disclaimer, '此為自主檢核參考，不等同心測中心正式評分。');

  // stance=3, structure=3, total=8 -> 5 級分水準
  const level5 = evaluateWritingRubric({
    stance_1: true,
    stance_2: true,
    stance_3: true,
    structure_1: true,
    structure_2: true,
    structure_3: true,
    wording_1: true,
    mechanics_1: true
  });
  assert.equal(level5.totalChecked, 8);
  assert.equal(level5.suggestedLevel, '5 級分水準');
  assert.equal(level5.disclaimer, '此為自主檢核參考，不等同心測中心正式評分。');

  // every group >= 2 (8/12, stance=2) -> 4 級分穩健
  const level4 = evaluateWritingRubric({
    stance_1: true,
    stance_2: true,
    structure_1: true,
    structure_2: true,
    wording_1: true,
    wording_2: true,
    mechanics_1: true,
    mechanics_2: true
  });
  assert.equal(level4.totalChecked, 8);
  assert.equal(level4.suggestedLevel, '4 級分穩健');

  // below threshold -> 補強衝 4 級
  const needWork = evaluateWritingRubric({
    stance_1: true,
    structure_1: true,
    wording_1: true
  });
  assert.equal(needWork.totalChecked, 3);
  assert.equal(needWork.suggestedLevel, '補強衝 4 級');
  assert.equal(needWork.disclaimer, '此為自主檢核參考，不等同心測中心正式評分。');
});

test('test_buildMathMistakeInput_creates_valid_paper_mistake_with_7day_redo', () => {
  // 2026-12-18T16:30:00Z -> 2026-12-19 TW -> +7 days = 2026-12-26
  const now = new Date('2026-12-18T16:30:00Z');
  const problem = MATH_NONMC_PROBLEMS[0];

  const input = buildMathMistakeInput(problem, ['列式', '單位'], now);
  assert.equal(input.subject, '數學');
  assert.equal(input.unit, problem.unit);
  assert.equal(input.sourceType, '練習卷');
  assert.equal(input.sourceNote, '實驗天地・數學非選');
  assert.equal(input.questionRef, problem.title);
  assert.equal(input.mistakeType, '步驟跳步');
  assert.ok(input.note.includes('列式'));
  assert.ok(input.note.includes('單位'));
  assert.equal(input.correctIdea, problem.finalAnswer);
  assert.equal(input.redoDate, '2026-12-26');

  const check = validateMistakeInput(input);
  assert.equal(check.ok, true);

  const created = createPaperMistake(input, now);
  assert.equal(created.status, '待重做');
  assert.equal(created.redoDate, '2026-12-26');
  assert.equal(created.subject, '數學');

  // Without failedCheckLabels, falls back to commonTrap
  const fallbackInput = buildMathMistakeInput(problem, [], now);
  assert.equal(fallbackInput.note, problem.commonTrap);
  assert.equal(validateMistakeInput(fallbackInput).ok, true);
});

test('test_practice_sessions_weekly_count_and_mastery_toggle', () => {
  assert.equal(WRITING_NONMC_KEY, 'jhsee-writing-nonmc-v1');
  assert.equal(WRITING_NONMC_VERSION, 1);
  assert.ok(MANAGED_STORAGE_KEYS.includes(WRITING_NONMC_KEY));

  const storage = createMemoryStorage();
  let store = loadWritingNonMcStore(storage);
  assert.deepEqual(store, { version: 1, sessions: [], mastery: {} });

  // Sessions across dates: 10 days ago (outside 7d window), 6 days ago (inside), today (inside)
  const now = new Date('2026-12-18T12:00:00+08:00');
  store = addPracticeSession(
    store,
    { id: 's-old', kind: 'writing', itemId: 'w-growth', title: '舊練習', durationSeconds: 1800 },
    new Date('2026-12-08T12:00:00+08:00')
  );
  store = addPracticeSession(
    store,
    { id: 's-edge', kind: 'math', itemId: 'm-quad', title: '邊界練習', durationSeconds: 600 },
    new Date('2026-12-12T00:05:00+08:00')
  );
  store = addPracticeSession(
    store,
    { id: 's-today', kind: 'writing', itemId: 'w-tech', title: '今日練習', durationSeconds: 2400 },
    now
  );

  assert.equal(store.sessions.length, 3);
  assert.equal(countWeeklySessions(store, now), 2);

  // Mastery toggle: learning -> mastered
  const t1 = new Date('2026-12-18T13:00:00+08:00');
  store = setProblemMastery(store, 'm-quad', 'learning', t1);
  assert.equal(store.mastery['m-quad'].status, 'learning');

  const t2 = new Date('2026-12-18T14:00:00+08:00');
  store = setProblemMastery(store, 'm-quad', 'mastered', t2);
  assert.equal(store.mastery['m-quad'].status, 'mastered');
  assert.equal(store.mastery['m-quad'].updatedAt, t2.toISOString());

  // Storage round-trip
  const saved = saveWritingNonMcStore(storage, store);
  assert.equal(saved.ok, true);
  const reloaded = loadWritingNonMcStore(storage);
  assert.deepEqual(reloaded, store);
});

test('test_writing_nonmc_backup_merge_and_corrupt_rejection', () => {
  const localStore = {
    version: 1,
    sessions: [
      {
        id: 'only-local',
        kind: 'writing',
        itemId: 'w-growth',
        title: '本地獨有',
        durationSeconds: 1200,
        summary: '',
        createdAt: '2026-12-17T01:00:00.000Z',
        updatedAt: '2026-12-17T01:00:00.000Z'
      },
      {
        id: 'shared-local-newer',
        kind: 'math',
        itemId: 'm-quad',
        title: '本地較新',
        durationSeconds: 500,
        summary: 'local',
        createdAt: '2026-12-17T02:00:00.000Z',
        updatedAt: '2026-12-19T10:00:00.000Z'
      },
      {
        id: 'shared-incoming-newer',
        kind: 'math',
        itemId: 'm-sim',
        title: '本地較舊',
        durationSeconds: 300,
        summary: 'old',
        createdAt: '2026-12-17T03:00:00.000Z',
        updatedAt: '2026-12-18T05:00:00.000Z'
      }
    ],
    mastery: {
      'm-quad': { status: 'mastered', updatedAt: '2026-12-19T10:00:00.000Z' },
      'm-sim': { status: 'learning', updatedAt: '2026-12-18T05:00:00.000Z' }
    }
  };

  const incomingStore = {
    version: 1,
    sessions: [
      {
        id: 'only-incoming',
        kind: 'writing',
        itemId: 'w-team',
        title: '備份新增',
        durationSeconds: 2000,
        summary: '',
        createdAt: '2026-12-18T02:00:00.000Z',
        updatedAt: '2026-12-18T02:00:00.000Z'
      },
      {
        id: 'shared-local-newer',
        kind: 'math',
        itemId: 'm-quad',
        title: '備份較舊',
        durationSeconds: 400,
        summary: 'stale',
        createdAt: '2026-12-17T02:00:00.000Z',
        updatedAt: '2026-12-18T10:00:00.000Z'
      },
      {
        id: 'shared-incoming-newer',
        kind: 'math',
        itemId: 'm-sim',
        title: '備份較新',
        durationSeconds: 700,
        summary: 'fresh',
        createdAt: '2026-12-17T03:00:00.000Z',
        updatedAt: '2026-12-20T05:00:00.000Z'
      }
    ],
    mastery: {
      'm-quad': { status: 'learning', updatedAt: '2026-12-18T10:00:00.000Z' },
      'm-sim': { status: 'mastered', updatedAt: '2026-12-20T05:00:00.000Z' },
      'm-prob': { status: 'mastered', updatedAt: '2026-12-19T01:00:00.000Z' }
    }
  };

  // Direct merge unit check
  const directMerged = mergeWritingNonMcStores(localStore, incomingStore);
  assert.equal(directMerged.addedSessions, 1);
  assert.equal(directMerged.updatedSessions, 1);
  assert.equal(directMerged.updatedMastery, 2);

  // Backup export & restore merge
  const storage = createMemoryStorage({
    'jhsee-hub-v1': '{"2026-12-18":{"en":true}}',
    [WRITING_NONMC_KEY]: JSON.stringify(localStore)
  });

  const exported = exportBackupPayload(storage, new Date('2026-12-18T00:00:00.000Z'));
  assert.ok(Object.prototype.hasOwnProperty.call(exported.keys, WRITING_NONMC_KEY));

  // Old backup without jhsee-writing-nonmc-v1 preserves local data
  const oldBackup = {
    schemaVersion: 1,
    exportedAt: '2026-12-18T00:00:00.000Z',
    keys: {
      'jhsee-hub-v1': '{"2026-12-18":{"en":true,"all":true}}'
    }
  };
  const oldRes = restoreBackupPayload(storage, JSON.stringify(oldBackup));
  assert.equal(oldRes.ok, true);
  assert.deepEqual(oldRes.writingNonMcMerge, {
    mode: 'preserved_existing',
    existingSessions: 3
  });
  assert.deepEqual(loadWritingNonMcStore(storage), localStore);

  // Backup with jhsee-writing-nonmc-v1 merges cleanly
  const mergeBackup = {
    schemaVersion: 1,
    exportedAt: '2026-12-20T06:00:00.000Z',
    keys: {
      'jhsee-hub-v1': '{"2026-12-20":{"en":true}}',
      [WRITING_NONMC_KEY]: JSON.stringify(incomingStore)
    }
  };
  const mergeRes = restoreBackupPayload(storage, JSON.stringify(mergeBackup));
  assert.equal(mergeRes.ok, true);
  assert.equal(mergeRes.writingNonMcMerge.mode, 'merged');
  assert.equal(mergeRes.writingNonMcMerge.totalSessions, 4);
  assert.equal(mergeRes.writingNonMcMerge.addedSessions, 1);
  assert.equal(mergeRes.writingNonMcMerge.updatedSessions, 1);

  const afterMerge = loadWritingNonMcStore(storage);
  const byId = new Map(afterMerge.sessions.map(s => [s.id, s]));
  assert.equal(byId.get('only-local').title, '本地獨有');
  assert.equal(byId.get('only-incoming').title, '備份新增');
  assert.equal(byId.get('shared-local-newer').title, '本地較新');
  assert.equal(byId.get('shared-incoming-newer').title, '備份較新');
  assert.equal(afterMerge.mastery['m-quad'].status, 'mastered');
  assert.equal(afterMerge.mastery['m-sim'].status, 'mastered');
  assert.equal(afterMerge.mastery['m-prob'].status, 'mastered');

  // Corrupt payload rejected with zero mutations
  const snapshotBeforeCorrupt = Object.fromEntries(storage.store);
  const corruptPayloads = [
    JSON.stringify({
      schemaVersion: 1,
      exportedAt: '2026-12-21T00:00:00.000Z',
      keys: {
        'jhsee-hub-v1': '{"mutated":true}',
        [WRITING_NONMC_KEY]: '{broken-json'
      }
    }),
    JSON.stringify({
      schemaVersion: 1,
      exportedAt: '2026-12-21T00:00:00.000Z',
      keys: {
        'jhsee-hub-v1': '{"mutated":true}',
        [WRITING_NONMC_KEY]: JSON.stringify({ version: 99, sessions: [], mastery: {} })
      }
    }),
    JSON.stringify({
      schemaVersion: 1,
      exportedAt: '2026-12-21T00:00:00.000Z',
      keys: {
        'jhsee-hub-v1': '{"mutated":true}',
        [WRITING_NONMC_KEY]: JSON.stringify({
          version: 1,
          sessions: [{ id: 'bad', kind: 'unknown', itemId: 'x', createdAt: 'a', updatedAt: 'a' }],
          mastery: {}
        })
      }
    })
  ];

  for (const bad of corruptPayloads) {
    const res = restoreBackupPayload(storage, bad);
    assert.equal(res.ok, false);
    assert.equal(res.restoredKeys.length, 0);
    assert.deepEqual(Object.fromEntries(storage.store), snapshotBeforeCorrupt);
  }
  assert.equal(validateWritingNonMcStore('not-json').ok, false);
});

test('test_curated_banks_have_6_writing_and_6_math_with_hints_and_junyi', () => {
  assert.equal(WRITING_FOUR_STEPS.length, 4);
  assert.equal(WRITING_RUBRIC_GROUPS.length, 4);
  for (const group of WRITING_RUBRIC_GROUPS) {
    assert.equal(group.items.length, 3);
  }

  assert.equal(WRITING_PROMPTS.length, 6);
  const writingIds = new Set();
  for (const prompt of WRITING_PROMPTS) {
    assert.ok(prompt.id && !writingIds.has(prompt.id));
    writingIds.add(prompt.id);
    assert.ok(prompt.title.length > 0);
    assert.ok(prompt.category.length > 0);
    assert.ok(prompt.promptText.length > 20);
    assert.ok(Array.isArray(prompt.keywords) && prompt.keywords.length >= 3);
    assert.ok(prompt.stanceIdea.length > 0);
    assert.ok(prompt.outlineExample.intro && prompt.outlineExample.body1 && prompt.outlineExample.body2 && prompt.outlineExample.ending);
    assert.ok(prompt.feynmanQuestion.length > 0);
    assert.ok(Array.isArray(prompt.sampleTips) && prompt.sampleTips.length >= 2);
    assert.ok(prompt.junyiUrl.startsWith('https://www.junyiacademy.org/'));
  }

  assert.equal(MATH_STEP_CHECKS.length, 4);
  assert.equal(MATH_TRAPS.length, 6);

  assert.equal(MATH_NONMC_PROBLEMS.length, 6);
  const mathIds = new Set();
  const allowedDifficulties = new Set(['基礎', '進階', '挑戰']);
  for (const prob of MATH_NONMC_PROBLEMS) {
    assert.ok(prob.id && !mathIds.has(prob.id));
    mathIds.add(prob.id);
    assert.ok(prob.unit.length > 0);
    assert.ok(prob.title.length > 0);
    assert.ok(allowedDifficulties.has(prob.difficulty));
    assert.ok(prob.problemText.includes('(1)') && prob.problemText.includes('(2)'));
    assert.equal(prob.hints.length, 3);
    assert.ok(prob.solutionSteps.length >= 4);
    assert.ok(prob.finalAnswer.length > 0);
    assert.ok(prob.scoringPoints.length >= 3);
    assert.ok(prob.commonTrap.length > 0);
    assert.ok(prob.feynmanPrompt.length > 0);
    assert.ok(prob.junyiUrl.startsWith('https://www.junyiacademy.org/'));
  }
});
