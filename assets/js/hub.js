import { HUB_CONFIG } from './config.js';
import { readAllSitesSummary } from './progress-adapter.js';
import {
  exportBackupPayload,
  validateBackupPayload,
  restoreBackupPayload
} from './backup-manager.js';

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
  return raw === 'examweek' ? 'examweek' : 'normal';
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
    summary.planner
  ].some(site => site.status === 'error');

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
      showBackupToast(`匯入成功！已還原 ${result.restoredKeys.length} 項學習紀錄${skipNote}。`);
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

  document.querySelectorAll('.study-mode-btn').forEach(btn => {
    const isActive = btn.dataset.studyMode === normalized;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
  });

  const tracksWrap = document.getElementById('tracks-wrap');
  if (tracksWrap) {
    tracksWrap.setAttribute('data-study-mode', normalized);
  }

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
  const refreshAllViews = () => {
    hubData = readHubData();
    renderKidCheckin(hubData, twDateString(new Date()));
    renderParentSummary();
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
  initModeTabs(renderParentSummary);
  refreshAllViews();
}

if (typeof document !== 'undefined') {
  bootstrap();
}
