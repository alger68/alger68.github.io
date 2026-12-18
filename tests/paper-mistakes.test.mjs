import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PAPER_MISTAKES_KEY,
  PAPER_MISTAKES_VERSION,
  SUBJECT_OPTIONS,
  SOURCE_TYPE_OPTIONS,
  MISTAKE_TYPE_OPTIONS,
  STATUS_OPTIONS,
  addTaiwanDays,
  defaultRedoDate,
  validateMistakeInput,
  createPaperMistake,
  updatePaperMistake,
  markRedoComplete,
  markOvercome,
  reopenMistake,
  isOverdueMistake,
  filterAndSortMistakes,
  summarizeMistakes,
  selectMistakesForPrint,
  groupMistakesBySubject,
  validatePaperMistakesStore,
  mergePaperMistakesItems,
  loadPaperMistakes,
  savePaperMistakes
} from '../assets/js/paper-mistakes.js';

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

test('test_validateMistakeInput_rejects_missing_required_fields', () => {
  assert.equal(PAPER_MISTAKES_KEY, 'jhsee-paper-mistakes-v1');
  assert.equal(PAPER_MISTAKES_VERSION, 1);
  assert.equal(Object.isFrozen(SUBJECT_OPTIONS), true);
  assert.equal(Object.isFrozen(SOURCE_TYPE_OPTIONS), true);
  assert.equal(Object.isFrozen(MISTAKE_TYPE_OPTIONS), true);
  assert.equal(Object.isFrozen(STATUS_OPTIONS), true);

  const missingAll = validateMistakeInput({});
  assert.equal(missingAll.ok, false);
  assert.ok(missingAll.errors.subject);
  assert.ok(missingAll.errors.unit);
  assert.ok(missingAll.errors.sourceType);
  assert.ok(missingAll.errors.mistakeType);
  assert.equal(missingAll.errors.note, undefined);
  assert.ok(missingAll.errors.redoDate);

  const invalidDate = validateMistakeInput({
    subject: '數學',
    unit: '一元二次方程式',
    sourceType: '段考',
    mistakeType: '計算粗心',
    note: '移項忘記變號',
    redoDate: '2026-02-30'
  });
  assert.equal(invalidDate.ok, false);
  assert.ok(invalidDate.errors.redoDate);

  // Tap-based quick entry: unit required, note optional
  const noteOptional = validateMistakeInput({
    subject: '數學',
    unit: '畢氏定理',
    sourceType: '段考',
    mistakeType: '步驟跳步',
    redoDate: '2026-12-26'
  });
  assert.equal(noteOptional.ok, true);
  assert.equal(noteOptional.value.unit, '畢氏定理');
  assert.equal(noteOptional.value.note, '');

  const valid = validateMistakeInput({
    subject: '數學',
    unit: '  一元二次方程式  ',
    sourceType: '段考',
    sourceNote: '  二上第二次段考  ',
    questionRef: '  第 12 題  ',
    mistakeType: '觀念不懂',
    note: '  配方法常數項加錯  ',
    correctIdea: '  兩邊同加 (b/2)^2  ',
    redoDate: '2026-12-21'
  });
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.value, {
    subject: '數學',
    unit: '一元二次方程式',
    sourceType: '段考',
    sourceNote: '二上第二次段考',
    questionRef: '第 12 題',
    mistakeType: '觀念不懂',
    note: '配方法常數項加錯',
    correctIdea: '兩邊同加 (b/2)^2',
    redoDate: '2026-12-21'
  });
});

test('test_create_and_overdue_check_treat_today_as_overdue', () => {
  // 2026-12-18T16:30:00Z is 2026-12-19 00:30 in Taiwan (UTC+8) -> +7 days = 2026-12-26
  const now = new Date('2026-12-18T16:30:00Z');
  assert.equal(defaultRedoDate(now), '2026-12-26');
  assert.equal(addTaiwanDays('2026-12-30', 3), '2027-01-02');

  const item = createPaperMistake(
    {
      subject: '英文',
      unit: '關係代名詞',
      sourceType: '練習卷',
      mistakeType: '看錯題目',
      note: '關係代名詞 which/that 誤選',
      redoDate: '2026-12-19'
    },
    now
  );

  assert.ok(typeof item.id === 'string' && item.id.length > 0);
  assert.equal(item.status, '待重做');
  assert.equal(item.redoCount, 0);
  assert.equal(item.lastRedoAt, null);
  assert.equal(item.createdAt, '2026-12-18T16:30:00.000Z');
  assert.equal(item.updatedAt, '2026-12-18T16:30:00.000Z');

  // Today (redoDate === todayStr) counts as overdue
  assert.equal(isOverdueMistake(item, '2026-12-19'), true);
  // Past date counts as overdue
  assert.equal(isOverdueMistake(item, '2026-12-20'), true);
  // Future date is not overdue
  assert.equal(isOverdueMistake(item, '2026-12-18'), false);
  // Overcome item is never overdue
  const overcome = markOvercome(item, now);
  assert.equal(isOverdueMistake(overcome, '2026-12-20'), false);

  // Storage round-trip
  const storage = createMemoryStorage();
  assert.deepEqual(loadPaperMistakes(storage), { version: 1, items: [] });
  const saved = savePaperMistakes(storage, [item]);
  assert.equal(saved.ok, true);
  assert.deepEqual(loadPaperMistakes(storage), { version: 1, items: [item] });
});

test('test_status_transitions_redo_count_and_7_21_day_suggestions', () => {
  const t0 = new Date('2026-12-18T02:00:00Z'); // 2026-12-18 TW
  const created = createPaperMistake(
    {
      subject: '自然',
      unit: '浮力與阿基米德原理',
      sourceType: '模考',
      mistakeType: '觀念不懂',
      note: '浮力與排開液體體積混淆',
      redoDate: '2026-12-21'
    },
    t0
  );

  // 1st redo -> +7 days
  const t1 = new Date('2026-12-21T02:00:00Z'); // 2026-12-21 TW
  const firstRedo = markRedoComplete(created, t1);
  assert.equal(firstRedo.suggestedRedoDate, '2026-12-28');
  assert.equal(firstRedo.item.redoCount, 1);
  assert.equal(firstRedo.item.status, '已重做待確認');
  assert.equal(firstRedo.item.redoDate, '2026-12-28');
  assert.equal(firstRedo.item.lastRedoAt, t1.toISOString());
  assert.equal(firstRedo.item.updatedAt, t1.toISOString());

  // 2nd redo -> +21 days
  const t2 = new Date('2026-12-28T02:00:00Z'); // 2026-12-28 TW
  const secondRedo = markRedoComplete(firstRedo.item, t2);
  assert.equal(secondRedo.suggestedRedoDate, '2027-01-18');
  assert.equal(secondRedo.item.redoCount, 2);
  assert.equal(secondRedo.item.status, '已重做待確認');
  assert.equal(secondRedo.item.redoDate, '2027-01-18');

  // Update preserves id, redoCount, createdAt
  const t3 = new Date('2026-12-29T02:00:00Z');
  const updated = updatePaperMistake(secondRedo.item, { correctIdea: '畫受力分析圖' }, t3);
  assert.equal(updated.id, created.id);
  assert.equal(updated.redoCount, 2);
  assert.equal(updated.correctIdea, '畫受力分析圖');
  assert.equal(updated.updatedAt, t3.toISOString());

  // Overcome & reopen
  const t4 = new Date('2027-01-18T02:00:00Z');
  const overcome = markOvercome(updated, t4);
  assert.equal(overcome.status, '已克服');
  assert.equal(overcome.updatedAt, t4.toISOString());

  const t5 = new Date('2027-01-20T02:00:00Z');
  const reopened = reopenMistake(overcome, t5);
  assert.equal(reopened.status, '待重做');
  assert.equal(reopened.updatedAt, t5.toISOString());
});

test('test_filter_sort_and_group_by_subject_order', () => {
  const items = [
    {
      id: 'm1',
      subject: '社會',
      unit: '',
      sourceType: '段考',
      sourceNote: '',
      questionRef: '',
      mistakeType: '背誦遺忘',
      note: '清代條約順序',
      correctIdea: '',
      redoDate: '2026-12-22',
      status: '待重做',
      redoCount: 0,
      lastRedoAt: null,
      createdAt: '2026-12-18T01:00:00.000Z',
      updatedAt: '2026-12-18T01:00:00.000Z'
    },
    {
      id: 'm2',
      subject: '國文',
      unit: '',
      sourceType: '作業',
      sourceNote: '',
      questionRef: '',
      mistakeType: '看錯題目',
      note: '文言文主語判斷',
      correctIdea: '',
      redoDate: '2026-12-19',
      status: '已重做待確認',
      redoCount: 1,
      lastRedoAt: '2026-12-18T00:00:00.000Z',
      createdAt: '2026-12-17T02:00:00.000Z',
      updatedAt: '2026-12-18T00:00:00.000Z'
    },
    {
      id: 'm3',
      subject: '國文',
      unit: '',
      sourceType: '段考',
      sourceNote: '',
      questionRef: '',
      mistakeType: '背誦遺忘',
      note: '形音義錯字',
      correctIdea: '',
      redoDate: '2026-12-19',
      status: '待重做',
      redoCount: 0,
      lastRedoAt: null,
      createdAt: '2026-12-17T01:00:00.000Z',
      updatedAt: '2026-12-17T01:00:00.000Z'
    },
    {
      id: 'm4',
      subject: '數學',
      unit: '',
      sourceType: '段考',
      sourceNote: '',
      questionRef: '',
      mistakeType: '計算粗心',
      note: '已克服題目',
      correctIdea: '',
      redoDate: '2026-12-10',
      status: '已克服',
      redoCount: 2,
      lastRedoAt: '2026-12-15T00:00:00.000Z',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-15T00:00:00.000Z'
    }
  ];

  const openSorted = filterAndSortMistakes(items, { subject: '全部', status: '未克服' }, '2026-12-19');
  assert.deepEqual(openSorted.map(i => i.id), ['m3', 'm2', 'm1']);

  const allSorted = filterAndSortMistakes(items, { subject: '全部', status: '全部' }, '2026-12-19');
  assert.deepEqual(allSorted.map(i => i.id), ['m4', 'm3', 'm2', 'm1']);

  const chineseTodo = filterAndSortMistakes(items, { subject: '國文', status: '待重做' }, '2026-12-19');
  assert.deepEqual(chineseTodo.map(i => i.id), ['m3']);

  const summary = summarizeMistakes(items, '2026-12-19');
  assert.deepEqual(summary, {
    totalCount: 4,
    openCount: 3,
    overdueCount: 2,
    overcomeCount: 1
  });

  const grouped = groupMistakesBySubject(openSorted);
  assert.deepEqual(grouped.map(g => g.subject), ['國文', '社會']);
  assert.deepEqual(grouped[0].items.map(i => i.id), ['m3', 'm2']);
  assert.deepEqual(grouped[1].items.map(i => i.id), ['m1']);
});

test('test_selectMistakesForPrint_supports_all_three_scopes', () => {
  const items = [
    {
      id: 'todo-future',
      subject: '數學',
      unit: '',
      sourceType: '段考',
      sourceNote: '',
      questionRef: '',
      mistakeType: '計算粗心',
      note: '待重做但未到期',
      correctIdea: '',
      redoDate: '2026-12-25',
      status: '待重做',
      redoCount: 0,
      lastRedoAt: null,
      createdAt: '2026-12-18T01:00:00.000Z',
      updatedAt: '2026-12-18T01:00:00.000Z'
    },
    {
      id: 'confirm-overdue',
      subject: '英文',
      unit: '',
      sourceType: '模考',
      sourceNote: '',
      questionRef: '',
      mistakeType: '背誦遺忘',
      note: '已重做待確認且今天到期',
      correctIdea: '',
      redoDate: '2026-12-19',
      status: '已重做待確認',
      redoCount: 1,
      lastRedoAt: '2026-12-12T00:00:00.000Z',
      createdAt: '2026-12-10T01:00:00.000Z',
      updatedAt: '2026-12-12T00:00:00.000Z'
    },
    {
      id: 'confirm-future',
      subject: '英文',
      unit: '',
      sourceType: '作業',
      sourceNote: '',
      questionRef: '',
      mistakeType: '觀念不懂',
      note: '已重做待確認且未到期',
      correctIdea: '',
      redoDate: '2026-12-28',
      status: '已重做待確認',
      redoCount: 1,
      lastRedoAt: '2026-12-18T00:00:00.000Z',
      createdAt: '2026-12-11T01:00:00.000Z',
      updatedAt: '2026-12-18T00:00:00.000Z'
    },
    {
      id: 'overcome-item',
      subject: '數學',
      unit: '',
      sourceType: '段考',
      sourceNote: '',
      questionRef: '',
      mistakeType: '計算粗心',
      note: '已克服不應出現在列印',
      correctIdea: '',
      redoDate: '2026-12-10',
      status: '已克服',
      redoCount: 2,
      lastRedoAt: '2026-12-15T00:00:00.000Z',
      createdAt: '2026-12-01T01:00:00.000Z',
      updatedAt: '2026-12-15T00:00:00.000Z'
    }
  ];

  const dueAndTodo = selectMistakesForPrint(items, { scope: 'due_and_todo' }, '2026-12-19');
  assert.deepEqual(dueAndTodo.map(i => i.id), ['confirm-overdue', 'todo-future']);

  const allOpen = selectMistakesForPrint(items, { scope: 'all_open' }, '2026-12-19');
  assert.deepEqual(allOpen.map(i => i.id), ['confirm-overdue', 'todo-future', 'confirm-future']);

  const englishOnly = selectMistakesForPrint(
    items,
    { scope: 'selected_subject', selectedSubject: '英文' },
    '2026-12-19'
  );
  assert.deepEqual(englishOnly.map(i => i.id), ['confirm-overdue', 'confirm-future']);

  const allSubjectsSelected = selectMistakesForPrint(
    items,
    { scope: 'selected_subject', selectedSubject: '全部' },
    '2026-12-19'
  );
  assert.deepEqual(allSubjectsSelected.map(i => i.id), ['confirm-overdue', 'todo-future', 'confirm-future']);
});

test('test_mergePaperMistakesItems_picks_newer_updatedAt_and_preserves_unique', () => {
  const baseItem = {
    subject: '數學',
    unit: '幾何',
    sourceType: '段考',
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

  const localItems = [
    { ...baseItem, id: 'only-local', note: '本地獨有', updatedAt: '2026-12-18T01:00:00.000Z' },
    { ...baseItem, id: 'shared-local-newer', note: '本地較新', updatedAt: '2026-12-19T10:00:00.000Z' },
    { ...baseItem, id: 'shared-incoming-newer', note: '本地較舊', updatedAt: '2026-12-18T10:00:00.000Z' },
    { ...baseItem, id: 'shared-tie', note: '本地平手', updatedAt: '2026-12-18T12:00:00.000Z' }
  ];

  const incomingItems = [
    { ...baseItem, id: 'only-incoming', note: '匯入獨有', updatedAt: '2026-12-18T02:00:00.000Z' },
    { ...baseItem, id: 'shared-local-newer', note: '匯入較舊', updatedAt: '2026-12-18T10:00:00.000Z' },
    { ...baseItem, id: 'shared-incoming-newer', note: '匯入較新', updatedAt: '2026-12-20T10:00:00.000Z' },
    { ...baseItem, id: 'shared-tie', note: '匯入平手', updatedAt: '2026-12-18T12:00:00.000Z' }
  ];

  const merged = mergePaperMistakesItems(localItems, incomingItems);
  assert.equal(merged.addedCount, 1);
  assert.equal(merged.updatedCount, 1);
  assert.equal(merged.items.length, 5);

  const byId = new Map(merged.items.map(i => [i.id, i]));
  assert.equal(byId.get('only-local').note, '本地獨有');
  assert.equal(byId.get('only-incoming').note, '匯入獨有');
  assert.equal(byId.get('shared-local-newer').note, '本地較新');
  assert.equal(byId.get('shared-incoming-newer').note, '匯入較新');
  assert.equal(byId.get('shared-tie').note, '本地平手');

  // validatePaperMistakesStore rejects invalid structures
  assert.equal(validatePaperMistakesStore('not-json').ok, false);
  assert.equal(validatePaperMistakesStore({ version: 2, items: [] }).ok, false);
  assert.equal(validatePaperMistakesStore({ version: 1, items: 'bad' }).ok, false);
  assert.equal(validatePaperMistakesStore({ version: 1, items: [{ id: '' }] }).ok, false);
  assert.equal(validatePaperMistakesStore({ version: 1, items: merged.items }).ok, true);

  // Backward compatibility: legacy stored item with empty unit and non-empty note STILL validates
  const legacyItem = {
    ...baseItem,
    id: 'legacy-1',
    unit: '',
    note: '舊版只有填錯因筆記',
    updatedAt: '2026-12-18T00:00:00.000Z'
  };
  const legacyCheck = validatePaperMistakesStore({ version: 1, items: [legacyItem] });
  assert.equal(legacyCheck.ok, true);
  assert.equal(legacyCheck.store.items[0].note, '舊版只有填錯因筆記');
  assert.equal(legacyCheck.store.items[0].unit, '');
});
