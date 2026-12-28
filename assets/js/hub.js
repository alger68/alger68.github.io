import { HUB_CONFIG } from './config.js';
import { readAllSitesSummary } from './progress-adapter.js';
import {
  exportBackupPayload,
  validateBackupPayload,
  restoreBackupPayload
} from './backup-manager.js';
import {
  SUBJECT_OPTIONS,
  SOURCE_TYPE_OPTIONS,
  MISTAKE_TYPE_OPTIONS,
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
  loadPaperMistakes,
  savePaperMistakes
} from './paper-mistakes.js';
import {
  loadWritingNonMcStore,
  countWeeklySessions
} from './writing-nonmc-core.js';

const TW_OFFSET_MS = 8 * 3600000;
const DAY_MS = 86400000;

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function twDateString(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  return new Date(date.getTime() + TW_OFFSET_MS).toISOString().slice(0, 10);
}

export function formatBackupFilename(now = new Date()) {
  return `jhsee-backup-${twDateString(now)}.json`;
}

export function formatBackupDateLabel(exportedAt) {
  const ms = Date.parse(exportedAt);
  if (!Number.isFinite(ms)) return String(exportedAt || '未知時間');
  const tw = new Date(ms + TW_OFFSET_MS);
  const y = tw.getUTCFullYear();
  const m = pad2(tw.getUTCMonth() + 1);
  const d = pad2(tw.getUTCDate());
  const hh = pad2(tw.getUTCHours());
  const mm = pad2(tw.getUTCMinutes());
  return `${y}/${m}/${d} ${hh}:${mm}（台灣時間）`;
}

export function computeExamCountdown(examDateISO, now = new Date()) {
  const todayDay = twDateString(now);
  const examDay = twDateString(new Date(examDateISO));
  const daysLeft = Math.max(
    0,
    Math.round((Date.parse(`${examDay}T00:00:00Z`) - Date.parse(`${todayDay}T00:00:00Z`)) / DAY_MS)
  );
  const weeks = Math.floor(daysLeft / 7);
  const remDays = daysLeft % 7;
  const weeksText = weeks > 0
    ? (remDays > 0 ? `${weeks} 週 ${remDays} 天` : `${weeks} 週`)
    : '';
  return {
    daysLeft,
    weeks,
    remDays,
    weeksText,
    isExamDayOrPast: daysLeft <= 0
  };
}

export function normalizeStudyMode(raw) {
  if (raw === 'examweek') return 'examweek';
  if (raw === 'sister') return 'sister';
  if (raw === 'all') return 'all';
  return 'normal';
}

export function getBrotherSprintPlan(daysLeft) {
  const days = Number.isFinite(daysLeft) ? Math.max(0, Math.floor(daysLeft)) : 0;
  if (days <= 14) {
    return {
      phaseLabel: '🔥 最後 2 週穩心衝刺',
      subtitle: '只刷錯題與 5A++ 救命卡，調好作息、不再碰偏題怪題。'
    };
  }
  if (days <= 60) {
    return {
      phaseLabel: '⚡ 考前 60 天關鍵拉分',
      subtitle: '每週維持非選寫作與數學非選練手感，搭配限時模考抓配速。'
    };
  }
  if (days <= 150) {
    return {
      phaseLabel: '🎯 總複習黃金期',
      subtitle: '五科錯題復仇＋每週非選必練＋救命卡速刷，穩定往 5A++ 推進。'
    };
  }
  return {
    phaseLabel: '🚀 穩紮穩打衝刺期',
    subtitle: '每天照三步驟累積手感，把錯題與非選提早變成拿分強項。'
  };
}

export function getTodayStepsForMode(mode, config = HUB_CONFIG) {
  const normalized = normalizeStudyMode(mode);
  const sites = (config && config.sites) || HUB_CONFIG.sites;
  const notesUrl = (config && typeof config.juniorHighNotesUrl === 'string' && config.juniorHighNotesUrl.trim())
    ? config.juniorHighNotesUrl.trim()
    : HUB_CONFIG.juniorHighNotesUrl;

  if (normalized === 'examweek') {
    return [
      {
        key: 'en',
        title: '階硯筆記複習（段考範圍）',
        sub: '國七～九單元筆記與均一影片（需通行碼），約 20 分鐘',
        href: notesUrl,
        cta: '前往 ↗',
        external: true
      },
      {
        key: 'all',
        title: '知識小站章節檢測',
        sub: '永和國中版本重點卡＋章節測驗，約 30 分鐘',
        href: sites.studyNotes || '/JHSEE-Study-Planner/assets/study-notes/',
        cta: '開始',
        external: false
      },
      {
        key: 'plan',
        title: '錯題重看＋打卡',
        sub: '看弱點、整理明天段考複習，約 5 分鐘',
        href: sites.planner || '/JHSEE-Study-Planner/',
        cta: '開始',
        external: false
      }
    ];
  }

  return [
    {
      key: 'en',
      title: '英文每日一課',
      sub: '一篇短文＋單字片語，約 20 分鐘',
      href: sites.english || '/JHSEE-English-Adventure/',
      cta: '開始',
      external: false
    },
    {
      key: 'all',
      title: '全科今日任務',
      sub: '五科闖關或錯題復仇，約 30 分鐘',
      href: sites.allSubjects || '/JHSEE-All-Subjects/',
      cta: '開始',
      external: false
    },
    {
      key: 'plan',
      title: '讀書計畫打卡',
      sub: '看弱點、排明天，約 5 分鐘',
      href: sites.planner || '/JHSEE-Study-Planner/',
      cta: '開始',
      external: false
    }
  ];
}

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined && text !== null) el.textContent = String(text);
  return el;
}

function initThemeToggle() {
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;
  const root = document.documentElement;
  const media = window.matchMedia('(prefers-color-scheme: dark)');

  function currentTheme() {
    const explicit = root.getAttribute('data-theme');
    if (explicit === 'dark' || explicit === 'light') return explicit;
    return media.matches ? 'dark' : 'light';
  }

  function syncLabel() {
    const isDark = currentTheme() === 'dark';
    btn.textContent = isDark ? '☀️ 淺色' : '🌙 深色';
    btn.setAttribute('aria-pressed', String(isDark));
  }

  btn.addEventListener('click', () => {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    syncLabel();
  });

  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', syncLabel);
  }
  syncLabel();
}

function initCountdown() {
  const labelEl = document.getElementById('exam-label');
  if (labelEl) labelEl.textContent = HUB_CONFIG.examLabel;

  const cdContainer = document.getElementById('countdown');
  if (!cdContainer) return;

  function renderCountdown() {
    const { daysLeft, weeksText, isExamDayOrPast } = computeExamCountdown(
      HUB_CONFIG.examDateISO,
      new Date()
    );
    cdContainer.textContent = '';
    if (isExamDayOrPast) {
      cdContainer.append(createEl('span', 'countdown-examday', '加油！今天就是會考 💪'));
      return;
    }
    if (weeksText) {
      cdContainer.append(
        '116 會考 2027/5/15（六）・還剩 ',
        createEl('b', '', String(daysLeft)),
        ' 天（',
        createEl('b', '', weeksText),
        '）'
      );
    } else {
      cdContainer.append(
        '116 會考 2027/5/15（六）・還剩 ',
        createEl('b', '', String(daysLeft)),
        ' 天'
      );
    }
  }

  renderCountdown();
  window.setInterval(renderCountdown, 60000);
}

function initPhases(today) {
  document.querySelectorAll('#phases .phase').forEach(phase => {
    const from = phase.dataset.from;
    const to = phase.dataset.to;
    if (from && to && today >= from && today <= to) {
      phase.classList.add('now');
      if (!phase.querySelector('.badge')) {
        phase.prepend(createEl('span', 'badge', '現在'));
      }
    }
  });
}

function renderJuniorHighNotesCard() {
  const slot = document.getElementById('notes-card-slot');
  if (!slot) return;
  slot.textContent = '';

  const url = typeof HUB_CONFIG.juniorHighNotesUrl === 'string'
    ? HUB_CONFIG.juniorHighNotesUrl.trim()
    : '';
  const hasUrl = url.length > 0;

  const card = document.createElement(hasUrl ? 'a' : 'div');
  card.className = hasUrl ? 'site is-external' : 'site is-pending';
  card.style.setProperty('--c', 'var(--purple)');
  if (hasUrl) {
    card.href = url;
    card.target = '_blank';
    card.rel = 'noopener noreferrer';
  } else {
    card.setAttribute('aria-disabled', 'true');
  }

  if (hasUrl) {
    const openGroup = createEl('span', 'open-group');
    openGroup.append(createEl('span', 'external-pill', '外部站'));
    const arrow = createEl('span', 'open', '↗');
    arrow.setAttribute('aria-hidden', 'true');
    openGroup.append(arrow);
    card.append(openGroup);
  } else {
    card.append(createEl('span', 'status-pill', '私人部署接入中'));
  }

  const head = createEl('div', 'head');
  const ico = createEl('span', 'ico', '📚');
  ico.setAttribute('aria-hidden', 'true');
  const titleWrap = document.createElement('div');
  titleWrap.append(
    createEl('h3', '', '國中課程筆記（階硯）'),
    createEl('span', 'kind', '國七～國九六學期・家庭通行碼保護')
  );
  head.append(ico, titleWrap);

  const desc = createEl(
    'p',
    '',
    '國七～國九六學期筆記、均一教學影片與每單元 20 題觀念小測驗，搭配家庭通行碼安心存取。'
  );

  const chips = createEl('div', 'chips');
  if (hasUrl) {
    chips.append(createEl('span', 'chip chip-badge', '需通行碼'));
  } else {
    chips.append(createEl('span', 'chip chip-badge', '即將上線（需家庭通行碼）'));
  }
  chips.append(
    createEl('span', 'chip', '六學期筆記'),
    createEl('span', 'chip', '均一影片'),
    createEl('span', 'chip', '單元 20 題')
  );

  card.append(head, desc, chips);
  slot.append(card);
}

function readHubData() {
  try {
    const raw = window.localStorage.getItem(HUB_CONFIG.hubStorageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeHubData(data) {
  try {
    window.localStorage.setItem(HUB_CONFIG.hubStorageKey, JSON.stringify(data));
  } catch {
    // Ignore storage quota / privacy mode write errors gracefully
  }
}

function countSteps(data, day) {
  const rec = data[day];
  if (!rec || typeof rec !== 'object') return 0;
  return ['en', 'all', 'plan'].filter(k => Boolean(rec[k])).length;
}

function renderKidCheckin(data, today) {
  const rec = data[today] && typeof data[today] === 'object' ? data[today] : {};
  document.querySelectorAll('#today .step').forEach(el => {
    const key = el.dataset.k;
    const isDone = Boolean(rec[key]);
    el.classList.toggle('done', isDone);
    const btn = el.querySelector('.check');
    if (btn) btn.setAttribute('aria-pressed', String(isDone));
  });

  let streak = 0;
  let cursorDate = new Date();
  if (countSteps(data, today) < 3) {
    cursorDate = new Date(cursorDate.getTime() - DAY_MS);
  }
  while (countSteps(data, twDateString(cursorDate)) === 3) {
    streak += 1;
    cursorDate = new Date(cursorDate.getTime() - DAY_MS);
  }

  const streakEl = document.getElementById('streak');
  if (streakEl) streakEl.textContent = String(streak);

  const weekEl = document.getElementById('week');
  if (weekEl) {
    weekEl.textContent = '';
    for (let i = 6; i >= 0; i -= 1) {
      const dayStr = twDateString(new Date(Date.now() - i * DAY_MS));
      const c = countSteps(data, dayStr);
      const dot = document.createElement('i');
      if (c === 3) dot.className = 'on';
      else if (c > 0) dot.className = 'part';
      dot.title = `${dayStr}：完成 ${c}/3 步驟`;
      weekEl.append(dot);
    }
  }
}

function buildSummaryCard({ title, color, status, badgeText, primaryText, lines }) {
  const card = createEl('article', `summary-card is-${status}`);
  card.style.setProperty('--c', color);

  const head = createEl('div', 'summary-head');
  head.append(
    createEl('h3', '', title),
    createEl('span', 'summary-state', badgeText)
  );

  const body = createEl('div', 'summary-metrics');
  if (primaryText) {
    body.append(createEl('div', 'big', primaryText));
  }
  for (const line of lines) {
    body.append(createEl('div', 'subline', line));
  }

  card.append(head, body);
  return card;
}

function renderParentSummary() {
  const emptyEl = document.getElementById('parent-empty');
  const gridEl = document.getElementById('parent-summary-grid');
  if (!emptyEl || !gridEl) return;

  const summary = readAllSitesSummary(window.localStorage, new Date());
  const hasError = [
    summary.hub,
    summary.allSubjects,
    summary.english,
    summary.planner,
    summary.completeNotes
  ].some(site => site && site.status === 'error');

  emptyEl.hidden = summary.hasAnyData;
  gridEl.textContent = '';

  if (!summary.hasAnyData && !hasError) {
    return;
  }

  // 1. Hub card
  const hub = summary.hub;
  if (hub.status === 'error') {
    gridEl.append(buildSummaryCard({
      title: '🎯 總基地今日三步驟',
      color: 'var(--gold)',
      status: 'error',
      badgeText: '讀取異常',
      lines: ['此站本機打卡資料格式異常，不影響其他網站讀取。']
    }));
  } else if (hub.status === 'empty') {
    gridEl.append(buildSummaryCard({
      title: '🎯 總基地今日三步驟',
      color: 'var(--gold)',
      status: 'empty',
      badgeText: '尚無紀錄',
      lines: ['尚未在此瀏覽器勾選今日三步驟。']
    }));
  } else {
    const stepBadges = [
      `英文 ${hub.todaySteps.en ? '✓' : '○'}`,
      `全科 ${hub.todaySteps.all ? '✓' : '○'}`,
      `計畫 ${hub.todaySteps.plan ? '✓' : '○'}`
    ].join(' · ');
    gridEl.append(buildSummaryCard({
      title: '🎯 總基地今日三步驟',
      color: 'var(--gold)',
      status: 'ok',
      badgeText: `連續 ${hub.streakDays} 天`,
      primaryText: `今日完成 ${hub.todayDoneCount} / 3`,
      lines: [stepBadges]
    }));
  }

  // 2. All Subjects card
  const all = summary.allSubjects;
  if (all.status === 'error') {
    gridEl.append(buildSummaryCard({
      title: '⚔️ 116 會考大冒險',
      color: 'var(--red)',
      status: 'error',
      badgeText: '讀取異常',
      lines: ['全科冒險本機紀錄格式異常，不影響其他網站讀取。']
    }));
  } else if (all.status === 'empty') {
    gridEl.append(buildSummaryCard({
      title: '⚔️ 116 會考大冒險',
      color: 'var(--red)',
      status: 'empty',
      badgeText: '尚無紀錄',
      lines: ['尚無全科闖關或模擬考紀錄。']
    }));
  } else {
    const lvText = all.level !== null ? `Lv.${all.level}` : 'Lv.—';
    const expText = all.exp !== null ? `EXP ${all.exp}` : 'EXP —';
    const lines = [
      `待複習錯題：${all.wrongCount} 題 · 模考報告：${all.examReportCount} 份`
    ];
    if (all.latestMockSummary) {
      lines.push(`最近模考：${all.latestMockSummary}`);
    }
    gridEl.append(buildSummaryCard({
      title: '⚔️ 116 會考大冒險',
      color: 'var(--red)',
      status: 'ok',
      badgeText: expText,
      primaryText: lvText,
      lines
    }));
  }

  // 3. English card
  const en = summary.english;
  if (en.status === 'error') {
    gridEl.append(buildSummaryCard({
      title: '📘 會考英文每日冒險',
      color: 'var(--blue)',
      status: 'error',
      badgeText: '讀取異常',
      lines: ['英文每日冒險本機紀錄格式異常，不影響其他網站讀取。']
    }));
  } else if (en.status === 'empty') {
    gridEl.append(buildSummaryCard({
      title: '📘 會考英文每日冒險',
      color: 'var(--blue)',
      status: 'empty',
      badgeText: '尚無紀錄',
      lines: ['尚無英文每日一課進度。']
    }));
  } else {
    const lines = [
      `待複習錯題：${en.pendingWrongCount} 題 · 累積 XP：${en.xp}`
    ];
    if (en.officialExamCount > 0) {
      lines.push(`歷屆試題練習：${en.officialExamCount} 次`);
    }
    gridEl.append(buildSummaryCard({
      title: '📘 會考英文每日冒險',
      color: 'var(--blue)',
      status: 'ok',
      badgeText: `連續 ${en.streakDays} 天`,
      primaryText: `${en.completedDaysCount} / ${en.totalDays} 天`,
      lines
    }));
  }

  // 4. Planner card
  const pl = summary.planner;
  if (pl.status === 'error') {
    gridEl.append(buildSummaryCard({
      title: '🗓️ 會考讀書計畫',
      color: 'var(--green)',
      status: 'error',
      badgeText: '讀取異常',
      lines: ['讀書計畫本機紀錄格式異常，不影響其他網站讀取。']
    }));
  } else if (pl.status === 'empty') {
    gridEl.append(buildSummaryCard({
      title: '🗓️ 會考讀書計畫',
      color: 'var(--green)',
      status: 'empty',
      badgeText: '尚無紀錄',
      lines: ['尚無診斷、練習或課程筆記紀錄。']
    }));
  } else {
    gridEl.append(buildSummaryCard({
      title: '🗓️ 會考讀書計畫',
      color: 'var(--green)',
      status: 'ok',
      badgeText: `待複習 ${pl.pendingReviewCount} 筆`,
      primaryText: `診斷 ${pl.diagnosticCount} 次 · 練習 ${pl.practiceLogCount} 筆`,
      lines: [`課程筆記已作答：${pl.studyNotesAnsweredCount} 題`]
    }));
  }

  // 5. Complete Notes card
  const cn = summary.completeNotes;
  if (cn) {
    if (cn.status === 'error') {
      gridEl.append(buildSummaryCard({
        title: '📖 116 會考完整筆記',
        color: 'var(--gold)',
        status: 'error',
        badgeText: '讀取異常',
        lines: ['完整筆記本機紀錄格式異常，不影響其他網站讀取。']
      }));
    } else if (cn.status === 'empty') {
      gridEl.append(buildSummaryCard({
        title: '📖 116 會考完整筆記',
        color: 'var(--gold)',
        status: 'empty',
        badgeText: '尚無紀錄',
        lines: ['尚無 35 單元精熟勾選紀錄，點開筆記開始複習。']
      }));
    } else {
      const pct = Math.round((cn.masteredCount / cn.totalUnits) * 100);
      gridEl.append(buildSummaryCard({
        title: '📖 116 會考完整筆記',
        color: 'var(--gold)',
        status: 'ok',
        badgeText: `精熟 ${pct}%`,
        primaryText: `${cn.masteredCount} / ${cn.totalUnits} 單元`,
        lines: ['五科總複習＋5A++ 精華進度已自動納入本機備份。']
      }));
    }
  }
}

function showBackupToast(message, isError = false) {
  const toast = document.getElementById('backup-toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.toggle('is-error', isError);
  toast.hidden = false;
}

function initBackupControls(onRestored) {
  const exportBtn = document.getElementById('btn-export-backup');
  const importBtn = document.getElementById('btn-import-backup');
  const fileInput = document.getElementById('input-import-backup');

  if (exportBtn) {
    exportBtn.addEventListener('click', () => {
      const now = new Date();
      const payload = exportBackupPayload(window.localStorage, now, window.location.origin);
      const filename = formatBackupFilename(now);
      const keyCount = Object.keys(payload.keys).length;
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8'
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      if (keyCount === 0) {
        showBackupToast(`已下載 ${filename}（目前本機尚無學習紀錄，匯出空白備份檔）。`);
      } else {
        showBackupToast(`已匯出全站學習備份（共 ${keyCount} 項紀錄）：${filename}`);
      }
    });
  }

  if (importBtn && fileInput) {
    importBtn.addEventListener('click', () => {
      fileInput.click();
    });

    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!file) return;

      let text;
      try {
        text = await file.text();
      } catch {
        showBackupToast('讀取檔案失敗，請確認檔案可正常開啟。', true);
        return;
      }

      const validation = validateBackupPayload(text);
      if (!validation.ok) {
        showBackupToast(`匯入失敗：${validation.error}`, true);
        return;
      }

      const keyCount = Object.keys(validation.payload.keys).length;
      const exportedLabel = formatBackupDateLabel(validation.payload.exportedAt);
      const confirmed = window.confirm(
        `確定要匯入這份全站學習備份嗎？\n\n` +
        `• 匯出時間：${exportedLabel}\n` +
        `• 包含紀錄：${keyCount} 項\n\n` +
        `這會覆寫本瀏覽器中對應的會考學習進度，但不會影響其他網頁資料。`
      );
      if (!confirmed) {
        showBackupToast('已取消匯入，本機資料未更動。');
        return;
      }

      const result = restoreBackupPayload(window.localStorage, validation.payload);
      if (!result.ok) {
        showBackupToast(`還原失敗：${result.error}`, true);
        return;
      }

      onRestored();
      const skipNote = result.skippedKeys.length > 0
        ? `（略過 ${result.skippedKeys.length} 個非白名單鍵值）`
        : '';
      let mergeNote = '';
      if (result.paperMistakesMerge?.mode === 'preserved_existing') {
        mergeNote = `（此備份不含錯題小記，原有 ${result.paperMistakesMerge.existingCount} 筆紀錄已保留）`;
      } else if (result.paperMistakesMerge?.mode === 'merged') {
        mergeNote = `（錯題小記已依 ID 合併，目前共 ${result.paperMistakesMerge.totalCount} 筆）`;
      }
      showBackupToast(`匯入成功！已還原 ${result.restoredKeys.length} 項學習紀錄${skipNote}${mergeNote}。`);
    });
  }
}

function initModeTabs(onEnterParent) {
  const tabs = Array.from(document.querySelectorAll('.mode-tab'));
  const kidPanel = document.getElementById('view-kid');
  const parentPanel = document.getElementById('view-parent');

  function activate(mode, focusTab = false) {
    const isParent = mode === 'parent';
    tabs.forEach(tab => {
      const selected = tab.dataset.mode === (isParent ? 'parent' : 'kid');
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected && focusTab) tab.focus();
    });
    if (kidPanel) kidPanel.hidden = isParent;
    if (parentPanel) parentPanel.hidden = !isParent;
    if (isParent) onEnterParent();
  }

  tabs.forEach(tab => {
    tab.addEventListener('click', () => activate(tab.dataset.mode));
    tab.addEventListener('keydown', event => {
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        const nextMode = tab.dataset.mode === 'kid' ? 'parent' : 'kid';
        activate(nextMode, true);
      }
    });
  });

  if (window.location.hash === '#parent') {
    activate('parent');
  } else {
    activate('kid');
  }

  return { activate };
}

function populateSelect(selectEl, options, placeholderText = null) {
  if (!selectEl) return;
  selectEl.textContent = '';
  if (placeholderText !== null) {
    const ph = document.createElement('option');
    ph.value = '';
    ph.textContent = placeholderText;
    selectEl.append(ph);
  }
  for (const opt of options) {
    const el = document.createElement('option');
    el.value = opt;
    el.textContent = opt;
    selectEl.append(el);
  }
}

function formatCountdownForPrint(now = new Date()) {
  const { daysLeft, weeksText, isExamDayOrPast } = computeExamCountdown(
    HUB_CONFIG.examDateISO,
    now
  );
  if (isExamDayOrPast) {
    return '今天就是會考';
  }
  if (weeksText) {
    return `還剩 ${daysLeft} 天（${weeksText}）`;
  }
  return `還剩 ${daysLeft} 天`;
}

function getPrintScopeLabel(scope, selectedSubject) {
  if (scope === 'all_open') return '未克服全部';
  if (scope === 'selected_subject') return `已選科目（${selectedSubject}）`;
  return '到期與待重做';
}

function buildPrintSheet(selectedItems, { scope, selectedSubject }, now = new Date()) {
  const sheet = document.getElementById('print-sheet');
  if (!sheet) return;
  sheet.textContent = '';

  const header = createEl('header', 'print-header');
  header.append(createEl('h1', '', '116 錯題重做清單'));

  const meta = createEl('div', 'print-meta');
  meta.append(
    createEl('span', '', `列印日期：${twDateString(now)}`),
    createEl('span', '', `會考倒數：${formatCountdownForPrint(now)}`),
    createEl('span', '', `範圍：${getPrintScopeLabel(scope, selectedSubject)}`),
    createEl('span', '', `共 ${selectedItems.length} 題`)
  );
  header.append(meta);
  sheet.append(header);

  const groups = groupMistakesBySubject(selectedItems);
  for (const group of groups) {
    const section = createEl('section', 'print-group');
    section.append(
      createEl('h3', 'print-subject-title', `${group.subject}（${group.items.length} 題）`)
    );

    const table = createEl('table', 'print-table');
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    const cols = [
      { cls: 'print-col-check', label: '☐' },
      { cls: 'print-col-unit', label: '單元／題目' },
      { cls: 'print-col-cause', label: '錯因' },
      { cls: 'print-col-write', label: '手寫訂正' },
      { cls: 'print-col-date', label: '重做日' }
    ];
    for (const col of cols) {
      const th = createEl('th', col.cls, col.label);
      th.scope = 'col';
      headRow.append(th);
    }
    thead.append(headRow);
    table.append(thead);

    const tbody = document.createElement('tbody');
    for (const item of group.items) {
      const tr = document.createElement('tr');

      const tdCheck = createEl('td', 'print-col-check', '☐');

      const tdUnit = createEl('td', 'print-col-unit');
      const unitParts = [item.unit, item.sourceType, item.sourceNote, item.questionRef]
        .filter(Boolean);
      tdUnit.textContent = unitParts.join(' · ') || item.sourceType;

      const tdCause = createEl('td', 'print-col-cause');
      const causeText = item.note ? `[${item.mistakeType}] ${item.note}` : `[${item.mistakeType}]`;
      tdCause.append(createEl('div', '', causeText));
      if (item.correctIdea) {
        tdCause.append(createEl('div', 'print-cell-sub', `正確做法：${item.correctIdea}`));
      }

      const tdWrite = createEl('td', 'print-col-write', '');
      const tdDate = createEl('td', 'print-col-date', item.redoDate);

      tr.append(tdCheck, tdUnit, tdCause, tdWrite, tdDate);
      tbody.append(tr);
    }
    table.append(tbody);
    section.append(table);
    sheet.append(section);
  }

  const sitesSummary = readAllSitesSummary(window.localStorage, now);
  const onlineBox = createEl('section', 'print-online-summary');
  onlineBox.append(createEl('h4', '', '線上同網域 4 站待複習摘要（唯讀）'));
  const onlineList = document.createElement('ul');
  const formatSiteCount = (site, textFn) => {
    if (site.status === 'ok') return textFn(site);
    if (site.status === 'error') return '讀取異常';
    return '尚無紀錄';
  };
  onlineList.append(
    createEl('li', '', `116 會考大冒險：${formatSiteCount(sitesSummary.allSubjects, s => `待複習錯題 ${s.wrongCount} 題`)}`),
    createEl('li', '', `英文每日冒險：${formatSiteCount(sitesSummary.english, s => `待複習錯題 ${s.pendingWrongCount} 題`)}`),
    createEl('li', '', `讀書計畫：${formatSiteCount(sitesSummary.planner, s => `待複習排程 ${s.pendingReviewCount} 筆`)}`),
    createEl('li', '', `總基地今日三步驟：${formatSiteCount(sitesSummary.hub, s => `今日完成 ${s.todayDoneCount} / 3`)}`)
  );
  onlineBox.append(onlineList);
  sheet.append(onlineBox);

  sheet.append(
    createEl('p', 'print-footer', '註：線上各站詳細題目請於各網站內練習；階硯筆記在 Vercel 獨立存放，不在本清單內。')
  );
}

function initPaperMistakesUI() {
  const summaryPill = document.getElementById('mistakes-summary-pill');
  const toggleBtn = document.getElementById('btn-toggle-mistake-form');
  const toastEl = document.getElementById('mistakes-toast');
  const formWrap = document.getElementById('mistake-form-wrap');
  const formEl = document.getElementById('mistake-form');
  const formTitle = document.getElementById('mistake-form-title');
  const submitBtn = document.getElementById('btn-submit-mistake');
  const cancelBtn = document.getElementById('btn-cancel-mistake');

  const fieldSubject = document.getElementById('mf-subject');
  const fieldSourceType = document.getElementById('mf-source-type');
  const fieldMistakeType = document.getElementById('mf-mistake-type');
  const fieldRedoDate = document.getElementById('mf-redo-date');
  const fieldNote = document.getElementById('mf-note');
  const fieldUnit = document.getElementById('mf-unit');
  const fieldSourceNote = document.getElementById('mf-source-note');
  const fieldQuestionRef = document.getElementById('mf-question-ref');
  const fieldCorrectIdea = document.getElementById('mf-correct-idea');

  const filterSubjectEl = document.getElementById('filter-mistake-subject');
  const filterStatusEl = document.getElementById('filter-mistake-status');
  const printScopeEl = document.getElementById('print-scope');
  const printBtn = document.getElementById('btn-print-mistakes');
  const printEmptyHint = document.getElementById('print-empty-hint');
  const listEl = document.getElementById('mistakes-list');
  const kidOverdueHint = document.getElementById('kid-overdue-hint');

  if (!formEl || !listEl) {
    return { refresh: () => {} };
  }

  populateSelect(fieldSubject, SUBJECT_OPTIONS, '請選擇科目');
  populateSelect(fieldSourceType, SOURCE_TYPE_OPTIONS, '請選擇來源類型');
  populateSelect(fieldMistakeType, MISTAKE_TYPE_OPTIONS, '請選擇錯因分類');
  populateSelect(filterSubjectEl, ['全部', ...SUBJECT_OPTIONS]);
  if (filterSubjectEl) filterSubjectEl.value = '全部';

  const requiredFieldMap = {
    subject: { input: fieldSubject, error: document.getElementById('err-subject') },
    unit: { input: fieldUnit, error: document.getElementById('err-unit') },
    sourceType: { input: fieldSourceType, error: document.getElementById('err-sourceType') },
    mistakeType: { input: fieldMistakeType, error: document.getElementById('err-mistakeType') },
    redoDate: { input: fieldRedoDate, error: document.getElementById('err-redoDate') }
  };

  let items = loadPaperMistakes(window.localStorage).items;
  let editingId = null;
  let formOpen = false;
  let filterSubject = '全部';
  let filterStatus = '未克服';
  let printScope = 'due_and_todo';

  function showMistakesToast(message, isError = false) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.toggle('is-error', isError);
    toastEl.hidden = false;
  }

  function clearFieldError(key) {
    const entry = requiredFieldMap[key];
    if (!entry) return;
    if (entry.input) {
      entry.input.classList.remove('is-invalid');
      entry.input.removeAttribute('aria-invalid');
    }
    if (entry.error) {
      entry.error.textContent = '';
      entry.error.hidden = true;
    }
  }

  function clearAllErrors() {
    Object.keys(requiredFieldMap).forEach(clearFieldError);
  }

  function showValidationErrors(errors) {
    clearAllErrors();
    let firstInvalid = null;
    for (const [key, msg] of Object.entries(errors)) {
      const entry = requiredFieldMap[key];
      if (!entry) continue;
      if (entry.input) {
        entry.input.classList.add('is-invalid');
        entry.input.setAttribute('aria-invalid', 'true');
        if (!firstInvalid) firstInvalid = entry.input;
      }
      if (entry.error) {
        entry.error.textContent = msg;
        entry.error.hidden = false;
      }
    }
    if (firstInvalid) firstInvalid.focus();
  }

  function resetFormFields() {
    if (fieldSubject) fieldSubject.value = '';
    if (fieldSourceType) fieldSourceType.value = '';
    if (fieldMistakeType) fieldMistakeType.value = '';
    if (fieldRedoDate) fieldRedoDate.value = defaultRedoDate(new Date());
    if (fieldNote) fieldNote.value = '';
    if (fieldUnit) fieldUnit.value = '';
    if (fieldSourceNote) fieldSourceNote.value = '';
    if (fieldQuestionRef) fieldQuestionRef.value = '';
    if (fieldCorrectIdea) fieldCorrectIdea.value = '';
    clearAllErrors();
  }

  function setFormOpen(open, editItem = null) {
    formOpen = open;
    editingId = editItem ? editItem.id : null;
    if (formWrap) formWrap.hidden = !open;
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-expanded', String(open));
      toggleBtn.textContent = open ? '－ 收合表單' : '＋ 記一題錯題';
    }

    if (!open) {
      resetFormFields();
      return;
    }

    clearAllErrors();
    if (editItem) {
      if (formTitle) formTitle.textContent = '編輯紙本錯題';
      if (submitBtn) submitBtn.textContent = '儲存修改';
      if (cancelBtn) cancelBtn.textContent = '取消編輯';
      if (fieldSubject) fieldSubject.value = editItem.subject || '';
      if (fieldSourceType) fieldSourceType.value = editItem.sourceType || '';
      if (fieldMistakeType) fieldMistakeType.value = editItem.mistakeType || '';
      if (fieldRedoDate) fieldRedoDate.value = editItem.redoDate || defaultRedoDate(new Date());
      if (fieldNote) fieldNote.value = editItem.note || '';
      if (fieldUnit) fieldUnit.value = editItem.unit || '';
      if (fieldSourceNote) fieldSourceNote.value = editItem.sourceNote || '';
      if (fieldQuestionRef) fieldQuestionRef.value = editItem.questionRef || '';
      if (fieldCorrectIdea) fieldCorrectIdea.value = editItem.correctIdea || '';
    } else {
      if (formTitle) formTitle.textContent = '新增紙本錯題';
      if (submitBtn) submitBtn.textContent = '儲存錯題';
      if (cancelBtn) cancelBtn.textContent = '收合';
      resetFormFields();
    }
  }

  function persistItems(nextItems) {
    const res = savePaperMistakes(window.localStorage, nextItems);
    if (!res.ok) {
      showMistakesToast(`儲存失敗：${res.error}`, true);
      return false;
    }
    items = nextItems;
    return true;
  }

  function buildMistakeCard(item, today) {
    const overdue = isOverdueMistake(item, today);
    const isOvercome = item.status === '已克服';
    const card = createEl(
      'article',
      `mistake-card${overdue ? ' is-overdue' : ''}${isOvercome ? ' is-overcome' : ''}`
    );
    card.dataset.id = item.id;

    const head = createEl('div', 'mistake-card-head');
    head.append(createEl('span', 'mistake-subject-chip', item.subject));
    head.append(
      createEl(
        'span',
        `mistake-status-badge${isOvercome ? ' is-overcome' : ''}`,
        item.status
      )
    );
    if (overdue) {
      head.append(createEl('span', 'mistake-overdue-badge', '⚠️ 到期'));
    }

    const meta = createEl('div', 'mistake-meta');
    const redoText = item.redoCount > 0
      ? `重做日 ${item.redoDate}・已重做 ${item.redoCount} 次`
      : `重做日 ${item.redoDate}`;
    meta.append(createEl('span', '', redoText));

    const detailParts = [item.unit, item.sourceType, item.sourceNote, item.questionRef]
      .filter(Boolean);
    if (detailParts.length > 0) {
      meta.append(createEl('span', '', detailParts.join(' · ')));
    }

    const body = createEl('div', 'mistake-body');
    const noteLine = document.createElement('div');
    noteLine.append(createEl('span', 'mistake-type-tag', item.mistakeType));
    if (item.note) {
      noteLine.append(createEl('span', 'mistake-note', item.note));
    }
    body.append(noteLine);

    if (item.correctIdea) {
      body.append(createEl('div', 'mistake-correct-idea', `正確做法：${item.correctIdea}`));
    }

    const actions = createEl('div', 'mistake-actions');
    const addBtn = (action, label, extraClass = '') => {
      const btn = createEl('button', `mistake-btn${extraClass ? ` ${extraClass}` : ''}`, label);
      btn.type = 'button';
      btn.dataset.action = action;
      btn.dataset.id = item.id;
      actions.append(btn);
    };

    if (!isOvercome) {
      addBtn('redo', '重做完成', 'is-primary');
      addBtn('overcome', '已克服', 'is-ok');
      addBtn('edit', '編輯');
      addBtn('delete', '刪除', 'is-danger');
    } else {
      addBtn('reopen', '退回待重做', 'is-primary');
      addBtn('edit', '編輯');
      addBtn('delete', '刪除', 'is-danger');
    }

    card.append(head, meta, body, actions);
    return card;
  }

  function render() {
    const now = new Date();
    const today = twDateString(now);
    const summary = summarizeMistakes(items, today);

    if (summaryPill) {
      summaryPill.textContent = `未克服 ${summary.openCount} 題・到期 ${summary.overdueCount} 題`;
      summaryPill.classList.toggle('has-overdue', summary.overdueCount > 0);
    }

    if (kidOverdueHint) {
      if (summary.overdueCount > 0) {
        kidOverdueHint.textContent = `📌 今天有 ${summary.overdueCount} 題紙本錯題到期重做`;
        kidOverdueHint.hidden = false;
      } else {
        kidOverdueHint.textContent = '';
        kidOverdueHint.hidden = true;
      }
    }

    // Update print button & print sheet
    const selectedForPrint = selectMistakesForPrint(
      items,
      { scope: printScope, selectedSubject: filterSubject },
      today
    );
    if (printBtn) {
      printBtn.textContent = `🖨️ 列印 A4 錯題清單（${selectedForPrint.length} 題）`;
      printBtn.disabled = selectedForPrint.length === 0;
    }
    if (printEmptyHint) {
      printEmptyHint.hidden = selectedForPrint.length > 0;
    }
    buildPrintSheet(
      selectedForPrint,
      { scope: printScope, selectedSubject: filterSubject },
      now
    );

    // Render mistake list
    listEl.textContent = '';
    if (items.length === 0) {
      listEl.append(
        createEl(
          'div',
          'mistakes-empty',
          '還沒有錯題紀錄。段考或練習卷發回來，把錯的那一題記一句話就好。'
        )
      );
      return;
    }

    const filtered = filterAndSortMistakes(
      items,
      { subject: filterSubject, status: filterStatus },
      today
    );
    if (filtered.length === 0) {
      listEl.append(
        createEl('div', 'mistakes-empty', '目前篩選條件下沒有符合的錯題。')
      );
      return;
    }

    for (const item of filtered) {
      listEl.append(buildMistakeCard(item, today));
    }
  }

  for (const [key, entry] of Object.entries(requiredFieldMap)) {
    if (!entry.input) continue;
    const evt = entry.input.tagName === 'SELECT' ? 'change' : 'input';
    entry.input.addEventListener(evt, () => clearFieldError(key));
  }

  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      setFormOpen(!formOpen, null);
    });
  }

  if (cancelBtn) {
    cancelBtn.addEventListener('click', () => {
      setFormOpen(false, null);
    });
  }

  formEl.addEventListener('submit', event => {
    event.preventDefault();
    const input = {
      subject: fieldSubject ? fieldSubject.value : '',
      sourceType: fieldSourceType ? fieldSourceType.value : '',
      mistakeType: fieldMistakeType ? fieldMistakeType.value : '',
      redoDate: fieldRedoDate ? fieldRedoDate.value : '',
      note: fieldNote ? fieldNote.value : '',
      unit: fieldUnit ? fieldUnit.value : '',
      sourceNote: fieldSourceNote ? fieldSourceNote.value : '',
      questionRef: fieldQuestionRef ? fieldQuestionRef.value : '',
      correctIdea: fieldCorrectIdea ? fieldCorrectIdea.value : ''
    };

    const validation = validateMistakeInput(input);
    if (!validation.ok) {
      showValidationErrors(validation.errors);
      return;
    }

    const now = new Date();
    if (editingId) {
      const idx = items.findIndex(it => it.id === editingId);
      if (idx === -1) {
        setFormOpen(false, null);
        render();
        return;
      }
      const updated = updatePaperMistake(items[idx], validation.value, now);
      const next = items.slice();
      next[idx] = updated;
      if (persistItems(next)) {
        setFormOpen(false, null);
        showMistakesToast('已更新這筆錯題紀錄。');
        render();
      }
    } else {
      const created = createPaperMistake(validation.value, now);
      const next = [...items, created];
      if (persistItems(next)) {
        setFormOpen(false, null);
        showMistakesToast('已新增一筆紙本錯題。');
        render();
      }
    }
  });

  if (filterSubjectEl) {
    filterSubjectEl.addEventListener('change', () => {
      filterSubject = filterSubjectEl.value || '全部';
      render();
    });
  }

  if (filterStatusEl) {
    filterStatusEl.addEventListener('change', () => {
      filterStatus = filterStatusEl.value || '未克服';
      render();
    });
  }

  if (printScopeEl) {
    printScopeEl.addEventListener('change', () => {
      printScope = printScopeEl.value || 'due_and_todo';
      render();
    });
  }

  if (printBtn) {
    printBtn.addEventListener('click', () => {
      const now = new Date();
      const selected = selectMistakesForPrint(
        items,
        { scope: printScope, selectedSubject: filterSubject },
        twDateString(now)
      );
      if (selected.length === 0) return;
      buildPrintSheet(
        selected,
        { scope: printScope, selectedSubject: filterSubject },
        now
      );
      window.print();
    });
  }

  listEl.addEventListener('click', event => {
    const btn = event.target instanceof Element ? event.target.closest('button[data-action]') : null;
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;
    const idx = items.findIndex(it => it.id === id);
    if (idx === -1) return;
    const target = items[idx];
    const now = new Date();

    if (action === 'redo') {
      const { item: updated, suggestedRedoDate } = markRedoComplete(target, now);
      const next = items.slice();
      next[idx] = updated;
      if (persistItems(next)) {
        showMistakesToast(
          `已完成重做（累計 ${updated.redoCount} 次），建議下次重做日：${suggestedRedoDate}。`
        );
        render();
      }
    } else if (action === 'overcome') {
      const updated = markOvercome(target, now);
      const next = items.slice();
      next[idx] = updated;
      if (persistItems(next)) {
        showMistakesToast('已標記為「已克服」！');
        render();
      }
    } else if (action === 'reopen') {
      const updated = reopenMistake(target, now);
      const next = items.slice();
      next[idx] = updated;
      if (persistItems(next)) {
        showMistakesToast('已退回「待重做」。');
        render();
      }
    } else if (action === 'edit') {
      setFormOpen(true, target);
      if (formWrap) {
        formWrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      if (fieldUnit) fieldUnit.focus();
    } else if (action === 'delete') {
      if (!window.confirm('確定刪除這筆錯題紀錄？')) return;
      const next = items.filter(it => it.id !== id);
      if (persistItems(next)) {
        if (editingId === id) {
          setFormOpen(false, null);
        }
        showMistakesToast('已刪除這筆錯題紀錄。');
        render();
      }
    }
  });

  function refresh() {
    items = loadPaperMistakes(window.localStorage).items;
    render();
  }

  setFormOpen(false, null);
  render();
  return { refresh };
}

function readStudyMode() {
  try {
    return normalizeStudyMode(window.localStorage.getItem(HUB_CONFIG.studyModeStorageKey));
  } catch {
    return 'normal';
  }
}

function writeStudyMode(mode) {
  try {
    window.localStorage.setItem(HUB_CONFIG.studyModeStorageKey, normalizeStudyMode(mode));
  } catch {
    // Ignore storage quota / privacy mode write errors gracefully
  }
}

function applyStudyMode(mode) {
  const normalized = normalizeStudyMode(mode);

  if (document.body) {
    document.body.setAttribute('data-study-mode', normalized);
  }

  document.querySelectorAll('.study-mode-btn').forEach(btn => {
    const isActive = btn.dataset.studyMode === normalized;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
  });

  const tracksWrap = document.getElementById('tracks-wrap');
  if (tracksWrap) {
    tracksWrap.setAttribute('data-study-mode', normalized);
  }

  const sisterBanner = document.getElementById('sister-calm-banner');
  if (sisterBanner) {
    sisterBanner.hidden = normalized !== 'sister';
  }

  const brotherCard = document.getElementById('brother-sprint-card');
  if (brotherCard) {
    brotherCard.hidden = normalized !== 'normal';
    if (normalized === 'normal') {
      const { daysLeft } = computeExamCountdown(HUB_CONFIG.examDateISO, new Date());
      const plan = getBrotherSprintPlan(daysLeft);
      const phaseEl = document.getElementById('brother-sprint-phase');
      const subEl = document.getElementById('brother-sprint-sub');
      if (phaseEl) phaseEl.textContent = plan.phaseLabel;
      if (subEl) subEl.textContent = plan.subtitle;
    }
  }

  const sisterCard = document.getElementById('sister-rhythm-card');
  if (sisterCard) {
    sisterCard.hidden = normalized !== 'sister';
  }

  const todayHeading = document.getElementById('today-heading');
  const todayEl = document.getElementById('today');
  const hideToday = normalized === 'sister';
  if (todayHeading) todayHeading.hidden = hideToday;
  if (todayEl) todayEl.hidden = hideToday;

  const steps = getTodayStepsForMode(normalized, HUB_CONFIG);
  steps.forEach(step => {
    const row = document.querySelector(`#today .step[data-k="${step.key}"]`);
    if (!row) return;
    const titleEl = row.querySelector('.txt b');
    const subEl = row.querySelector('.txt small');
    const checkBtn = row.querySelector('.check');
    const goLink = row.querySelector('.go');

    if (titleEl) titleEl.textContent = step.title;
    if (subEl) subEl.textContent = step.sub;
    if (checkBtn) checkBtn.setAttribute('aria-label', `完成${step.title}`);
    if (goLink) {
      goLink.href = step.href;
      goLink.textContent = step.cta;
      if (step.external) {
        goLink.target = '_blank';
        goLink.rel = 'noopener noreferrer';
      } else {
        goLink.removeAttribute('target');
        goLink.removeAttribute('rel');
      }
    }
  });
}

function initStudyModeToggle() {
  const buttons = Array.from(document.querySelectorAll('.study-mode-btn'));
  const initialMode = readStudyMode();
  applyStudyMode(initialMode);

  buttons.forEach(btn => {
    btn.addEventListener('click', () => {
      const nextMode = normalizeStudyMode(btn.dataset.studyMode);
      writeStudyMode(nextMode);
      applyStudyMode(nextMode);
    });
  });
}

function bootstrap() {
  const today = twDateString(new Date());
  initThemeToggle();
  initCountdown();
  initPhases(today);
  renderJuniorHighNotesCard();
  initStudyModeToggle();

  let hubData = readHubData();
  const paperMistakesUI = initPaperMistakesUI();
  const renderWritingNonMcBadge = () => {
    const store = loadWritingNonMcStore(window.localStorage);
    const weeklyCount = countWeeklySessions(store, new Date());
    const text = `本週已練 ${weeklyCount} 次`;
    const badgeEl = document.getElementById('writing-nonmc-weekly-badge');
    if (badgeEl) badgeEl.textContent = text;
    const brotherBadgeEl = document.getElementById('brother-nonmc-badge');
    if (brotherBadgeEl) brotherBadgeEl.textContent = text;
  };
  const refreshAllViews = () => {
    hubData = readHubData();
    renderKidCheckin(hubData, twDateString(new Date()));
    renderParentSummary();
    paperMistakesUI.refresh();
    renderWritingNonMcBadge();
  };

  document.querySelectorAll('#today .step .check').forEach(btn => {
    btn.addEventListener('click', () => {
      const stepEl = btn.closest('.step');
      const key = stepEl && stepEl.dataset.k;
      if (!key) return;
      const currentToday = twDateString(new Date());
      hubData = readHubData();
      hubData[currentToday] = hubData[currentToday] && typeof hubData[currentToday] === 'object'
        ? hubData[currentToday]
        : {};
      hubData[currentToday][key] = !hubData[currentToday][key];
      writeHubData(hubData);
      renderKidCheckin(hubData, currentToday);
      renderParentSummary();
    });
  });

  const resetBtn = document.getElementById('reset-hub');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      if (window.confirm('確定清除本頁所有打卡紀錄？（不影響其他學習網站的進度）')) {
        hubData = {};
        writeHubData(hubData);
        refreshAllViews();
      }
    });
  }

  initBackupControls(refreshAllViews);
  const modeTabs = initModeTabs(() => {
    renderParentSummary();
    paperMistakesUI.refresh();
  });

  const jumpToPaperMistakes = () => {
    modeTabs.activate('parent');
    try {
      window.history.replaceState(null, '', '#parent');
    } catch {
      // Ignore history API errors in restricted environments
    }
    const section = document.getElementById('paper-mistakes-section');
    if (section) {
      section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const kidJumpBtn = document.getElementById('kid-jump-mistakes');
  if (kidJumpBtn) {
    kidJumpBtn.addEventListener('click', jumpToPaperMistakes);
  }

  const brotherJumpBtn = document.getElementById('brother-jump-mistakes');
  if (brotherJumpBtn) {
    brotherJumpBtn.addEventListener('click', jumpToPaperMistakes);
  }

  const sisterJumpBtn = document.getElementById('sister-jump-mistakes');
  if (sisterJumpBtn) {
    sisterJumpBtn.addEventListener('click', jumpToPaperMistakes);
  }

  const kidOverdueHint = document.getElementById('kid-overdue-hint');
  if (kidOverdueHint) {
    kidOverdueHint.addEventListener('click', jumpToPaperMistakes);
  }

  refreshAllViews();
}

if (typeof document !== 'undefined') {
  bootstrap();
}
