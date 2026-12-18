import { HUB_CONFIG } from '../assets/js/config.js';
import { computeExamCountdown, twDateString } from '../assets/js/hub.js';
import {
  WRITING_FOUR_STEPS,
  WRITING_RUBRIC_GROUPS,
  WRITING_PROMPTS,
  MATH_STEP_CHECKS,
  MATH_TRAPS,
  MATH_NONMC_PROBLEMS
} from '../assets/js/writing-nonmc-data.js';
import {
  getWritingTimerPhase,
  evaluateWritingRubric,
  buildMathMistakeInput,
  loadWritingNonMcStore,
  saveWritingNonMcStore,
  addPracticeSession,
  setProblemMastery,
  countWeeklySessions
} from '../assets/js/writing-nonmc-core.js';
import {
  loadPaperMistakes,
  savePaperMistakes,
  createPaperMistake
} from '../assets/js/paper-mistakes.js';

const TOTAL_WRITING_SECONDS = 45 * 60;
const TW_OFFSET_MS = 8 * 3600000;

const state = {
  activeTab: 'writing',
  activeWritingId: WRITING_PROMPTS[0].id,
  activeMathId: MATH_NONMC_PROBLEMS[0].id,
  timerElapsedSeconds: 0,
  timerRunning: false,
  timerHandle: null,
  rubricSelf: {},
  rubricParent: {},
  mathRevealedHints: 0,
  mathSolutionShown: false,
  mathStepChecks: {
    setup: true,
    compute: true,
    unit: true,
    answer: true
  },
  store: loadWritingNonMcStore(window.localStorage)
};

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined && text !== null) el.textContent = String(text);
  return el;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatTimerMMSS(remainingSeconds) {
  const safe = Math.max(0, Math.floor(remainingSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${pad2(mins)}:${pad2(secs)}`;
}

function formatCountdownText(now = new Date()) {
  const { daysLeft, weeksText, isExamDayOrPast } = computeExamCountdown(
    HUB_CONFIG.examDateISO,
    now
  );
  if (isExamDayOrPast) return '今天就是會考 💪';
  if (weeksText) return `還剩 ${daysLeft} 天（${weeksText}）`;
  return `還剩 ${daysLeft} 天`;
}

function formatSessionTime(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const tw = new Date(ms + TW_OFFSET_MS);
  const m = pad2(tw.getUTCMonth() + 1);
  const d = pad2(tw.getUTCDate());
  const hh = pad2(tw.getUTCHours());
  const mm = pad2(tw.getUTCMinutes());
  return `${m}/${d} ${hh}:${mm}`;
}

function getActiveWritingPrompt() {
  return WRITING_PROMPTS.find(p => p.id === state.activeWritingId) || WRITING_PROMPTS[0];
}

function getActiveMathProblem() {
  return MATH_NONMC_PROBLEMS.find(p => p.id === state.activeMathId) || MATH_NONMC_PROBLEMS[0];
}

function persistStore(nextStore) {
  const res = saveWritingNonMcStore(window.localStorage, nextStore);
  if (!res.ok) {
    showToast(`儲存失敗：${res.error}`, { isError: true });
    return false;
  }
  state.store = nextStore;
  updateHeaderStats();
  renderReviewTab();
  return true;
}

function showToast(message, { isError = false, linkHref = '', linkText = '' } = {}) {
  const toast = document.getElementById('lab-toast');
  if (!toast) return;
  toast.textContent = '';
  toast.classList.toggle('is-error', isError);
  toast.append(createEl('span', '', message));
  if (linkHref && linkText) {
    const link = createEl('a', 'toast-link', linkText);
    link.href = linkHref;
    toast.append(link);
  }
  toast.hidden = false;
}

/* THEME TOGGLE */
function initThemeToggle() {
  const btn = document.getElementById('lab-theme-toggle');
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

/* HEADER STATS */
function updateHeaderStats() {
  const now = new Date();
  const cdEl = document.getElementById('hero-countdown');
  if (cdEl) {
    cdEl.textContent = `116 會考・${formatCountdownText(now)}`;
  }

  const weeklyEl = document.getElementById('hero-weekly-count');
  if (weeklyEl) {
    const count = countWeeklySessions(state.store, now);
    weeklyEl.textContent = `本週已練 ${count} 次`;
  }

  const learningCount = Object.values(state.store.mastery || {}).filter(
    entry => entry && entry.status === 'learning'
  ).length;
  const badgeEl = document.getElementById('review-count-badge');
  if (badgeEl) {
    badgeEl.textContent = String(learningCount);
    badgeEl.classList.toggle('is-zero', learningCount === 0);
  }
}

/* TABS */
function activateTab(tabName, focusTab = false) {
  state.activeTab = tabName;
  const tabs = Array.from(document.querySelectorAll('.lab-tab'));
  tabs.forEach(tab => {
    const selected = tab.dataset.tab === tabName;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    if (selected && focusTab) tab.focus();
  });

  const panelWriting = document.getElementById('panel-writing');
  const panelMath = document.getElementById('panel-math');
  const panelReview = document.getElementById('panel-review');
  const printBar = document.getElementById('print-bar');

  if (panelWriting) panelWriting.hidden = tabName !== 'writing';
  if (panelMath) panelMath.hidden = tabName !== 'math';
  if (panelReview) panelReview.hidden = tabName !== 'review';
  if (printBar) printBar.hidden = tabName === 'review';

  if (tabName === 'review') {
    renderReviewTab();
  }
  renderPrintExamSheet();
}

function initTabs() {
  const tabs = Array.from(document.querySelectorAll('.lab-tab'));
  const order = ['writing', 'math', 'review'];

  tabs.forEach(tab => {
    tab.addEventListener('click', () => activateTab(tab.dataset.tab));
    tab.addEventListener('keydown', event => {
      const idx = order.indexOf(tab.dataset.tab);
      if (idx === -1) return;
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        activateTab(order[(idx + 1) % order.length], true);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        activateTab(order[(idx - 1 + order.length) % order.length], true);
      } else if (event.key === 'Home') {
        event.preventDefault();
        activateTab(order[0], true);
      } else if (event.key === 'End') {
        event.preventDefault();
        activateTab(order[order.length - 1], true);
      }
    });
  });
}

/* TIMER */
function renderTimer() {
  const remaining = Math.max(0, TOTAL_WRITING_SECONDS - state.timerElapsedSeconds);
  const phase = getWritingTimerPhase(state.timerElapsedSeconds);
  const pct = Math.min(100, (state.timerElapsedSeconds / TOTAL_WRITING_SECONDS) * 100);

  const displayEl = document.getElementById('timer-display');
  const badgeEl = document.getElementById('timer-phase-badge');
  const adviceEl = document.getElementById('timer-phase-advice');
  const fillEl = document.getElementById('timer-progress-fill');
  const startBtn = document.getElementById('btn-timer-start');
  const pauseBtn = document.getElementById('btn-timer-pause');

  if (displayEl) displayEl.textContent = formatTimerMMSS(remaining);
  if (badgeEl) {
    badgeEl.textContent = phase.label;
    badgeEl.className = `phase-badge tone-${phase.tone}`;
  }
  if (adviceEl) adviceEl.textContent = phase.advice;
  if (fillEl) {
    fillEl.style.width = `${pct.toFixed(1)}%`;
    fillEl.className = `timer-progress-fill tone-${phase.tone}`;
  }

  document.querySelectorAll('.stage-chip').forEach(chip => {
    chip.classList.toggle('is-active', chip.dataset.stage === phase.id);
  });

  if (startBtn) {
    startBtn.disabled = state.timerRunning || remaining === 0;
    startBtn.textContent = state.timerElapsedSeconds > 0 && !state.timerRunning ? '▶ 繼續' : '▶ 開始';
  }
  if (pauseBtn) {
    pauseBtn.disabled = !state.timerRunning;
  }
}

function stopTimerInterval() {
  if (state.timerHandle !== null) {
    window.clearInterval(state.timerHandle);
    state.timerHandle = null;
  }
  state.timerRunning = false;
}

function initTimer() {
  const startBtn = document.getElementById('btn-timer-start');
  const pauseBtn = document.getElementById('btn-timer-pause');
  const resetBtn = document.getElementById('btn-timer-reset');
  const logBtn = document.getElementById('btn-writing-log');

  if (startBtn) {
    startBtn.addEventListener('click', () => {
      if (state.timerRunning || state.timerElapsedSeconds >= TOTAL_WRITING_SECONDS) return;
      state.timerRunning = true;
      renderTimer();
      state.timerHandle = window.setInterval(() => {
        state.timerElapsedSeconds += 1;
        if (state.timerElapsedSeconds >= TOTAL_WRITING_SECONDS) {
          state.timerElapsedSeconds = TOTAL_WRITING_SECONDS;
          stopTimerInterval();
        }
        renderTimer();
      }, 1000);
    });
  }

  if (pauseBtn) {
    pauseBtn.addEventListener('click', () => {
      stopTimerInterval();
      renderTimer();
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      stopTimerInterval();
      state.timerElapsedSeconds = 0;
      renderTimer();
    });
  }

  if (logBtn) {
    logBtn.addEventListener('click', () => {
      const prompt = getActiveWritingPrompt();
      const rubric = evaluateWritingRubric(state.rubricSelf);
      const parentCount = Object.values(state.rubricParent).filter(Boolean).length;
      const mins = Math.max(1, Math.round(state.timerElapsedSeconds / 60));
      const timeLabel = state.timerElapsedSeconds > 0 ? `計時 ${mins} 分鐘` : '未計時練習';
      const summary = `${timeLabel}・自評 ${rubric.totalChecked}/12（${rubric.suggestedLevel}）・大人陪改 ${parentCount}/12`;

      const nextStore = addPracticeSession(
        state.store,
        {
          kind: 'writing',
          itemId: prompt.id,
          title: prompt.title,
          durationSeconds: state.timerElapsedSeconds,
          summary
        },
        new Date()
      );
      if (persistStore(nextStore)) {
        showToast(`已紀錄寫作練習：「${prompt.title}」（${summary}）`);
      }
    });
  }

  renderTimer();
}

/* WRITING TAB */
function renderWritingFourSteps() {
  const container = document.getElementById('writing-four-steps');
  if (!container) return;
  container.textContent = '';
  for (const step of WRITING_FOUR_STEPS) {
    const card = createEl('div', 'step-mini-card');
    card.append(createEl('strong', '', step.title), createEl('p', '', step.desc));
    container.append(card);
  }
}

function getMasteryStatus(itemId) {
  return state.store.mastery?.[itemId]?.status || null;
}

function renderWritingPromptList() {
  const listEl = document.getElementById('writing-prompt-list');
  if (!listEl) return;
  listEl.textContent = '';

  for (const prompt of WRITING_PROMPTS) {
    const isActive = prompt.id === state.activeWritingId;
    const status = getMasteryStatus(prompt.id);

    const btn = createEl('button', `selector-pill${isActive ? ' is-active' : ''}`);
    btn.type = 'button';
    btn.setAttribute('aria-pressed', String(isActive));

    const main = createEl('div', 'selector-pill-main');
    const meta = createEl('div', 'selector-pill-meta');
    meta.append(createEl('span', '', prompt.category));
    if (status === 'learning') meta.append(createEl('span', '', '・待重練'));
    else if (status === 'mastered') meta.append(createEl('span', '', '・已掌握'));
    main.append(meta, createEl('span', 'selector-pill-title', prompt.title));

    const dot = createEl(
      'span',
      `mastery-dot${status ? ` is-${status}` : ''}`
    );
    dot.setAttribute('aria-hidden', 'true');

    btn.append(main, dot);
    btn.addEventListener('click', () => {
      state.activeWritingId = prompt.id;
      renderWritingPromptList();
      renderWritingPromptDetail();
      renderPrintExamSheet();
    });
    listEl.append(btn);
  }
}

function renderWritingPromptDetail() {
  const container = document.getElementById('writing-prompt-detail');
  if (!container) return;
  container.textContent = '';

  const prompt = getActiveWritingPrompt();
  const status = getMasteryStatus(prompt.id);

  const badges = createEl('div', 'detail-badges');
  badges.append(createEl('span', 'pill pill-gold', prompt.category));
  if (status === 'learning') {
    badges.append(createEl('span', 'pill pill-warn', '🔄 標記還沒懂'));
  } else if (status === 'mastered') {
    badges.append(createEl('span', 'pill pill-ok', '✅ 已掌握（費曼過關）'));
  }

  const titleEl = createEl('h3', 'detail-title', `題目：${prompt.title}`);

  const promptBox = createEl('div', 'prompt-box');
  promptBox.append(createEl('p', '', prompt.promptText));

  const kwRow = createEl('div', 'keywords-row');
  kwRow.append(createEl('span', 'keywords-label', '圈關鍵詞：'));
  for (const kw of prompt.keywords) {
    kwRow.append(createEl('span', 'keyword-chip', kw));
  }

  // Collapsible outline & stance guidance
  const guideFold = createEl('details', 'fold');
  guideFold.append(createEl('summary', '', '💡 審題引導與示範綱要'));
  const guideBody = createEl('div', 'fold-body');
  guideBody.append(
    createEl('p', '', `核心立意參考：${prompt.stanceIdea}`)
  );

  const outlineList = createEl('ul', 'outline-list');
  const outlineRows = [
    ['開頭破題', prompt.outlineExample.intro],
    ['中段一（事件起因）', prompt.outlineExample.body1],
    ['中段二（轉折反思）', prompt.outlineExample.body2],
    ['結尾回扣', prompt.outlineExample.ending]
  ];
  for (const [label, text] of outlineRows) {
    const li = document.createElement('li');
    li.append(createEl('strong', '', `${label}：`), document.createTextNode(text));
    outlineList.append(li);
  }
  guideBody.append(outlineList);

  const tipsTitle = createEl('strong', '', '寫作小提醒：');
  const tipsList = createEl('ul', 'scoring-list');
  for (const tip of prompt.sampleTips) {
    tipsList.append(createEl('li', '', tip));
  }
  guideBody.append(tipsTitle, tipsList);
  guideFold.append(guideBody);

  // Feynman parent discussion box
  const feynmanBox = createEl('div', 'feynman-box');
  feynmanBox.append(
    createEl('div', 'feynman-head', '🗣️ 費曼親子討論（寫之前先用 1 分鐘講給大人聽！）'),
    createEl('p', 'feynman-text', prompt.feynmanQuestion)
  );
  const junyiLink = createEl('a', 'junyi-link', '📺 前往均一教育平台看寫作教學 ↗');
  junyiLink.href = prompt.junyiUrl;
  junyiLink.target = '_blank';
  junyiLink.rel = 'noopener noreferrer';
  feynmanBox.append(junyiLink);

  // Mastery toggle buttons
  const actions = createEl('div', 'action-row');
  const btnLearning = createEl(
    'button',
    `btn btn-warn${status === 'learning' ? ' is-selected' : ''}`,
    '🔄 標記還沒懂／之後再練'
  );
  btnLearning.type = 'button';
  btnLearning.addEventListener('click', () => {
    const nextStore = setProblemMastery(state.store, prompt.id, 'learning', new Date());
    if (persistStore(nextStore)) {
      renderWritingPromptList();
      renderWritingPromptDetail();
      showToast(`已將「${prompt.title}」加入「不懂反覆練」清單。`);
    }
  });

  const btnMastered = createEl(
    'button',
    `btn btn-ok${status === 'mastered' ? ' is-selected' : ''}`,
    '✅ 已掌握（費曼過關）'
  );
  btnMastered.type = 'button';
  btnMastered.addEventListener('click', () => {
    const nextStore = setProblemMastery(state.store, prompt.id, 'mastered', new Date());
    if (persistStore(nextStore)) {
      renderWritingPromptList();
      renderWritingPromptDetail();
      showToast(`太棒了！「${prompt.title}」已標記為精熟掌握。`);
    }
  });

  actions.append(btnLearning, btnMastered);
  container.append(badges, titleEl, promptBox, kwRow, guideFold, feynmanBox, actions);
}

function renderRubricBanner() {
  const banner = document.getElementById('rubric-result-banner');
  if (!banner) return;
  banner.textContent = '';

  const res = evaluateWritingRubric(state.rubricSelf);
  const parentCount = Object.values(state.rubricParent).filter(Boolean).length;

  const top = createEl('div', 'rubric-banner-top');
  top.append(
    createEl('span', 'rubric-level', `自主檢核參考：${res.suggestedLevel}`),
    createEl('span', 'rubric-score', `小孩自評 ${res.totalChecked} / ${res.totalPossible}・大人陪改 ${parentCount} / 12`)
  );

  const breakdown = createEl('div', 'rubric-breakdown');
  breakdown.append(
    createEl('span', '', `立意取材 ${res.groupCounts.stance}/3`),
    createEl('span', '', `結構組織 ${res.groupCounts.structure}/3`),
    createEl('span', '', `遣詞造句 ${res.groupCounts.wording}/3`),
    createEl('span', '', `錯別字格式 ${res.groupCounts.mechanics}/3`)
  );

  const disclaimer = createEl('p', 'rubric-disclaimer', res.disclaimer);
  banner.append(top, breakdown, disclaimer);
}

function renderRubricTable() {
  const body = document.getElementById('rubric-table-body');
  if (!body) return;
  body.textContent = '';

  for (const group of WRITING_RUBRIC_GROUPS) {
    body.append(createEl('div', 'rubric-group-title', group.title));
    for (const item of group.items) {
      const row = createEl('div', 'rubric-row');
      row.append(createEl('div', 'rubric-item-label', item.label));

      const selfLabel = createEl('label', 'check-cell');
      selfLabel.setAttribute('aria-label', `小孩自評：${item.label}`);
      const selfInput = document.createElement('input');
      selfInput.type = 'checkbox';
      selfInput.checked = Boolean(state.rubricSelf[item.id]);
      selfInput.addEventListener('change', () => {
        state.rubricSelf[item.id] = selfInput.checked;
        renderRubricBanner();
      });
      selfLabel.append(selfInput);

      const parentLabel = createEl('label', 'check-cell');
      parentLabel.setAttribute('aria-label', `大人陪改：${item.label}`);
      const parentInput = document.createElement('input');
      parentInput.type = 'checkbox';
      parentInput.checked = Boolean(state.rubricParent[item.id]);
      parentInput.addEventListener('change', () => {
        state.rubricParent[item.id] = parentInput.checked;
        renderRubricBanner();
      });
      parentLabel.append(parentInput);

      row.append(selfLabel, parentLabel);
      body.append(row);
    }
  }

  renderRubricBanner();
}

function initRubricReset() {
  const btn = document.getElementById('btn-rubric-reset');
  if (!btn) return;
  btn.addEventListener('click', () => {
    state.rubricSelf = {};
    state.rubricParent = {};
    renderRubricTable();
    showToast('已清除六級分檢核表勾選。');
  });
}

/* MATH TAB */
function renderMathStepChecksGuide() {
  const container = document.getElementById('math-step-checks');
  if (!container) return;
  container.textContent = '';
  for (const step of MATH_STEP_CHECKS) {
    const card = createEl('div', 'step-mini-card');
    card.append(createEl('strong', '', `✓ ${step.label}`), createEl('p', '', step.desc));
    container.append(card);
  }
}

function renderMathTraps() {
  const container = document.getElementById('math-traps-list');
  if (!container) return;
  container.textContent = '';
  for (const trap of MATH_TRAPS) {
    const card = createEl('div', 'trap-card');
    card.append(createEl('strong', '', `⚠️ ${trap.title}`), createEl('p', '', trap.tip));
    container.append(card);
  }
}

function resetMathProblemInteraction() {
  state.mathRevealedHints = 0;
  state.mathSolutionShown = false;
  state.mathStepChecks = {
    setup: true,
    compute: true,
    unit: true,
    answer: true
  };
}

function renderMathProblemList() {
  const listEl = document.getElementById('math-problem-list');
  if (!listEl) return;
  listEl.textContent = '';

  for (const problem of MATH_NONMC_PROBLEMS) {
    const isActive = problem.id === state.activeMathId;
    const status = getMasteryStatus(problem.id);

    const btn = createEl('button', `selector-pill${isActive ? ' is-active' : ''}`);
    btn.type = 'button';
    btn.setAttribute('aria-pressed', String(isActive));

    const main = createEl('div', 'selector-pill-main');
    const meta = createEl('div', 'selector-pill-meta');
    meta.append(
      createEl('span', '', problem.unit),
      createEl('span', '', `・${problem.difficulty}`)
    );
    if (status === 'learning') meta.append(createEl('span', '', '・待重練'));
    else if (status === 'mastered') meta.append(createEl('span', '', '・已掌握'));
    main.append(meta, createEl('span', 'selector-pill-title', problem.title));

    const dot = createEl('span', `mastery-dot${status ? ` is-${status}` : ''}`);
    dot.setAttribute('aria-hidden', 'true');

    btn.append(main, dot);
    btn.addEventListener('click', () => {
      state.activeMathId = problem.id;
      resetMathProblemInteraction();
      renderMathProblemList();
      renderMathProblemDetail();
      renderPrintExamSheet();
    });
    listEl.append(btn);
  }
}

function renderMathProblemDetail() {
  const container = document.getElementById('math-problem-detail');
  if (!container) return;
  container.textContent = '';

  const problem = getActiveMathProblem();
  const status = getMasteryStatus(problem.id);

  const badges = createEl('div', 'detail-badges');
  badges.append(
    createEl('span', 'pill pill-gold', problem.unit),
    createEl('span', 'pill', `難度：${problem.difficulty}`)
  );
  if (status === 'learning') {
    badges.append(createEl('span', 'pill pill-warn', '🔄 標記還沒懂'));
  } else if (status === 'mastered') {
    badges.append(createEl('span', 'pill pill-ok', '✅ 精熟過關'));
  }

  const titleEl = createEl('h3', 'detail-title', problem.title);

  const problemBox = createEl('div', 'prompt-box');
  for (const line of problem.problemText.split('\n')) {
    if (line.trim()) {
      problemBox.append(createEl('p', '', line));
    }
  }

  // Khan Academy Hint Ladder
  const hintLadder = createEl('div', 'hint-ladder');
  const hintButtons = createEl('div', 'hint-buttons');
  const hintLabels = [
    '💡 看提示 1（列式方向）',
    '💡 看提示 2（關鍵轉換）',
    '💡 看提示 3（驗算提醒）'
  ];

  hintLabels.forEach((label, idx) => {
    const hBtn = createEl(
      'button',
      `btn ${state.mathRevealedHints > idx ? 'btn-gold' : 'btn-secondary'}`,
      label
    );
    hBtn.type = 'button';
    hBtn.addEventListener('click', () => {
      state.mathRevealedHints = Math.max(state.mathRevealedHints, idx + 1);
      renderMathProblemDetail();
    });
    hintButtons.append(hBtn);
  });

  hintLadder.append(hintButtons);

  for (let i = 0; i < state.mathRevealedHints && i < problem.hints.length; i += 1) {
    hintLadder.append(createEl('div', 'hint-box', problem.hints[i]));
  }

  const solBtn = createEl(
    'button',
    `btn ${state.mathSolutionShown ? 'btn-ok' : 'btn-primary'}`,
    state.mathSolutionShown ? '🙈 收合完整步驟詳解' : '👁️ 展開完整步驟詳解與給分點'
  );
  solBtn.type = 'button';
  solBtn.addEventListener('click', () => {
    state.mathSolutionShown = !state.mathSolutionShown;
    renderMathProblemDetail();
  });
  hintLadder.append(solBtn);

  if (state.mathSolutionShown) {
    const solBox = createEl('div', 'solution-box');
    solBox.append(createEl('h4', '', '📝 完整解題步驟'));
    const stepsOl = createEl('ol', 'solution-steps');
    for (const s of problem.solutionSteps) {
      stepsOl.append(createEl('li', '', s));
    }
    solBox.append(stepsOl);

    solBox.append(createEl('div', 'solution-final', `參考答案：${problem.finalAnswer}`));

    solBox.append(createEl('h4', '', '🎯 會考步驟給分點'));
    const scoreUl = createEl('ul', 'scoring-list');
    for (const pt of problem.scoringPoints) {
      scoreUl.append(createEl('li', '', pt));
    }
    solBox.append(scoreUl);

    solBox.append(createEl('div', 'solution-trap', `⚠️ 常見扣分陷阱：${problem.commonTrap}`));
    hintLadder.append(solBox);
  }

  // Feynman check + Junyi link
  const feynmanBox = createEl('div', 'feynman-box');
  feynmanBox.append(
    createEl('div', 'feynman-head', '🗣️ 費曼檢核（蓋上詳解，用自己的話講出關鍵步驟！）'),
    createEl('p', 'feynman-text', problem.feynmanPrompt)
  );
  const junyiLink = createEl('a', 'junyi-link', '📺 前往均一教育平台複習此單元 ↗');
  junyiLink.href = problem.junyiUrl;
  junyiLink.target = '_blank';
  junyiLink.rel = 'noopener noreferrer';
  feynmanBox.append(junyiLink);

  // Interactive 4-Step Self-Check
  const checkBox = createEl('div', 'math-check-box');
  checkBox.append(createEl('strong', '', '步驟分自我檢核（勾選自己有做到的步驟，未勾選會帶進錯題小記）：'));
  const checkGrid = createEl('div', 'math-check-grid');
  for (const step of MATH_STEP_CHECKS) {
    const lbl = createEl('label', 'math-check-item');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = Boolean(state.mathStepChecks[step.id]);
    cb.addEventListener('change', () => {
      state.mathStepChecks[step.id] = cb.checked;
    });
    lbl.append(cb, createEl('span', '', step.label));
    checkGrid.append(lbl);
  }
  checkBox.append(checkGrid);

  // Action buttons
  const actions = createEl('div', 'action-row');

  const btnAddMistake = createEl('button', 'btn btn-gold', '📌 一鍵記進紙本錯題小記');
  btnAddMistake.type = 'button';
  btnAddMistake.addEventListener('click', () => {
    const uncheckedLabels = MATH_STEP_CHECKS
      .filter(step => !state.mathStepChecks[step.id])
      .map(step => step.label);
    const now = new Date();
    const input = buildMathMistakeInput(problem, uncheckedLabels, now);
    const created = createPaperMistake(input, now);
    const loaded = loadPaperMistakes(window.localStorage);
    const res = savePaperMistakes(window.localStorage, [...loaded.items, created]);
    if (res.ok) {
      showToast('已加入紙本錯題小記（預設 7 天後重做）', {
        linkHref: '/#parent',
        linkText: '前往大人總覽查看 →'
      });
    } else {
      showToast(`加入錯題小記失敗：${res.error}`, { isError: true });
    }
  });

  const btnLearning = createEl(
    'button',
    `btn btn-warn${status === 'learning' ? ' is-selected' : ''}`,
    '🔄 標記還沒懂（加入反覆練）'
  );
  btnLearning.type = 'button';
  btnLearning.addEventListener('click', () => {
    const nextStore = setProblemMastery(state.store, problem.id, 'learning', new Date());
    if (persistStore(nextStore)) {
      renderMathProblemList();
      renderMathProblemDetail();
      showToast(`已將「${problem.title}」加入「不懂反覆練」清單。`);
    }
  });

  const btnMastered = createEl(
    'button',
    `btn btn-ok${status === 'mastered' ? ' is-selected' : ''}`,
    '✅ 我講得出來了（精熟過關）'
  );
  btnMastered.type = 'button';
  btnMastered.addEventListener('click', () => {
    const nextStore = setProblemMastery(state.store, problem.id, 'mastered', new Date());
    if (persistStore(nextStore)) {
      renderMathProblemList();
      renderMathProblemDetail();
      showToast(`太棒了！「${problem.title}」已標記為精熟過關。`);
    }
  });

  const btnLogMath = createEl('button', 'btn btn-primary', '✅ 紀錄這次練習');
  btnLogMath.type = 'button';
  btnLogMath.addEventListener('click', () => {
    const checkedCount = MATH_STEP_CHECKS.filter(s => state.mathStepChecks[s.id]).length;
    const summary = `${problem.unit}・步驟自檢 ${checkedCount}/4・看提示 ${state.mathRevealedHints} 段`;
    const nextStore = addPracticeSession(
      state.store,
      {
        kind: 'math',
        itemId: problem.id,
        title: problem.title,
        durationSeconds: 0,
        summary
      },
      new Date()
    );
    if (persistStore(nextStore)) {
      showToast(`已紀錄數學非選練習：「${problem.title}」（${summary}）`);
    }
  });

  actions.append(btnAddMistake, btnLearning, btnMastered, btnLogMath);
  container.append(badges, titleEl, problemBox, hintLadder, feynmanBox, checkBox, actions);
}

/* TAB 3: REVIEW & RECENT SESSIONS */
function findItemMetaById(itemId) {
  const w = WRITING_PROMPTS.find(p => p.id === itemId);
  if (w) return { kind: 'writing', label: '國文寫作', sub: w.category, title: w.title, id: w.id };
  const m = MATH_NONMC_PROBLEMS.find(p => p.id === itemId);
  if (m) return { kind: 'math', label: '數學非選', sub: `${m.unit}・${m.difficulty}`, title: m.title, id: m.id };
  return null;
}

function renderReviewTab() {
  const listEl = document.getElementById('review-learning-list');
  const sessionsEl = document.getElementById('recent-sessions-list');
  const summaryPill = document.getElementById('mastery-summary-pill');

  const totalItems = WRITING_PROMPTS.length + MATH_NONMC_PROBLEMS.length;
  const mastery = state.store.mastery || {};
  const masteredCount = Object.values(mastery).filter(e => e && e.status === 'mastered').length;
  if (summaryPill) {
    summaryPill.textContent = `已掌握 ${masteredCount} / ${totalItems} 題`;
  }

  if (listEl) {
    listEl.textContent = '';
    const learningIds = Object.entries(mastery)
      .filter(([, entry]) => entry && entry.status === 'learning')
      .sort((a, b) => String(b[1].updatedAt || '').localeCompare(String(a[1].updatedAt || '')))
      .map(([id]) => id);

    if (learningIds.length === 0) {
      listEl.append(
        createEl(
          'div',
          'empty-box',
          '太棒了！目前沒有標記「還沒懂」的題目。練習時遇到卡關，隨時點「標記還沒懂」就會收在這裡反覆練。'
        )
      );
    } else {
      for (const itemId of learningIds) {
        const meta = findItemMetaById(itemId);
        if (!meta) continue;

        const card = createEl('article', 'review-card');
        const top = createEl('div', 'review-card-top');
        top.append(
          createEl('span', 'pill pill-gold', meta.label),
          createEl('span', 'pill', meta.sub)
        );
        const title = createEl('h3', 'review-card-title', meta.title);

        const actions = createEl('div', 'action-row');
        const jumpBtn = createEl('button', 'btn btn-primary', '→ 立即重練這題');
        jumpBtn.type = 'button';
        jumpBtn.addEventListener('click', () => {
          if (meta.kind === 'writing') {
            state.activeWritingId = meta.id;
            renderWritingPromptList();
            renderWritingPromptDetail();
            activateTab('writing');
            document.getElementById('writing-prompt-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          } else {
            state.activeMathId = meta.id;
            resetMathProblemInteraction();
            renderMathProblemList();
            renderMathProblemDetail();
            activateTab('math');
            document.getElementById('math-problem-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        });

        const doneBtn = createEl('button', 'btn btn-ok', '✅ 標記已掌握');
        doneBtn.type = 'button';
        doneBtn.addEventListener('click', () => {
          const nextStore = setProblemMastery(state.store, meta.id, 'mastered', new Date());
          if (persistStore(nextStore)) {
            renderWritingPromptList();
            renderWritingPromptDetail();
            renderMathProblemList();
            renderMathProblemDetail();
            showToast(`「${meta.title}」已移出待重練清單，標記為已掌握！`);
          }
        });

        actions.append(jumpBtn, doneBtn);
        card.append(top, title, actions);
        listEl.append(card);
      }
    }
  }

  if (sessionsEl) {
    sessionsEl.textContent = '';
    const sessions = (state.store.sessions || [])
      .slice()
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .slice(0, 10);

    if (sessions.length === 0) {
      sessionsEl.append(
        createEl('div', 'empty-box', '還沒有練習紀錄。完成寫作或數學非選後，點「✅ 紀錄這次練習」就會累積在這裡。')
      );
    } else {
      for (const s of sessions) {
        const row = createEl('div', 'session-item');
        const main = createEl('div', 'session-item-main');
        const kindLabel = s.kind === 'writing' ? '✍️ 寫作' : '📐 數學非選';
        main.append(
          createEl('div', 'session-item-title', `${kindLabel}｜${s.title || s.itemId}`),
          createEl('div', 'session-item-sub', s.summary || '已完成練習')
        );
        const dateEl = createEl('span', 'session-item-date', formatSessionTime(s.createdAt));
        row.append(main, dateEl);
        sessionsEl.append(row);
      }
    }
  }
}

/* DUAL A4 PRINT SHEETS */
function getPrintSelection() {
  const scopeEl = document.getElementById('print-scope-select');
  const scope = scopeEl ? scopeEl.value : 'current_tab';

  if (scope === 'both_all') {
    return {
      writingPrompts: WRITING_PROMPTS,
      mathProblems: MATH_NONMC_PROBLEMS,
      scopeLabel: '國文寫作＋數學非選全套'
    };
  }
  if (scope === 'current_item') {
    if (state.activeTab === 'math') {
      const p = getActiveMathProblem();
      return {
        writingPrompts: [],
        mathProblems: [p],
        scopeLabel: `數學非選單題（${p.title}）`
      };
    }
    const w = getActiveWritingPrompt();
    return {
      writingPrompts: [w],
      mathProblems: [],
      scopeLabel: `國文寫作單題（${w.title}）`
    };
  }
  // current_tab
  if (state.activeTab === 'math') {
    return {
      writingPrompts: [],
      mathProblems: MATH_NONMC_PROBLEMS,
      scopeLabel: '數學非選全部 6 題'
    };
  }
  return {
    writingPrompts: WRITING_PROMPTS,
    mathProblems: [],
    scopeLabel: '國文寫作全部 6 題'
  };
}

function buildPrintHeader(title, scopeLabel, now) {
  const header = createEl('header', 'print-header');
  header.append(createEl('h1', '', title));
  const meta = createEl('div', 'print-meta');
  meta.append(
    createEl('span', '', `列印日期：${twDateString(now)}`),
    createEl('span', '', `116 會考倒數：${formatCountdownText(now)}`),
    createEl('span', '', `範圍：${scopeLabel}`)
  );
  header.append(meta);
  return header;
}

/**
 * STRICT RULE: #print-exam-sheet contains ONLY problem statements + clean blank workspace
 * (>= 40mm lined/grid blank box per problem; ZERO hints, ZERO answers, ZERO solution steps!).
 */
function renderPrintExamSheet(now = new Date()) {
  const sheet = document.getElementById('print-exam-sheet');
  if (!sheet) return;
  sheet.textContent = '';

  const { writingPrompts, mathProblems, scopeLabel } = getPrintSelection();
  sheet.append(buildPrintHeader('116 會考考題練習卷（學生作答用）', scopeLabel, now));

  if (writingPrompts.length > 0) {
    sheet.append(createEl('h2', 'print-section-title', '壹、國文寫作測驗（每題建議 45 分鐘）'));
    writingPrompts.forEach((p, idx) => {
      const block = createEl('article', 'print-problem-block');
      block.append(createEl('h3', 'print-problem-title', `${idx + 1}. 【${p.category}】${p.title}`));
      const body = createEl('div', 'print-problem-body');
      body.append(createEl('p', '', p.promptText));
      block.append(body);
      block.append(createEl('div', 'print-workspace-label', '作答區（可先於空白處列綱要再書寫）：'));
      block.append(createEl('div', 'print-workspace-writing', ''));
      sheet.append(block);
    });
  }

  if (mathProblems.length > 0) {
    sheet.append(createEl('h2', 'print-section-title', '貳、數學非選擇題（請寫出完整列式與計算過程）'));
    mathProblems.forEach((p, idx) => {
      const block = createEl('article', 'print-problem-block');
      block.append(createEl('h3', 'print-problem-title', `${idx + 1}. 【${p.unit}｜${p.difficulty}】${p.title}`));
      const body = createEl('div', 'print-problem-body');
      for (const line of p.problemText.split('\n')) {
        if (line.trim()) body.append(createEl('p', '', line));
      }
      block.append(body);
      block.append(createEl('div', 'print-workspace-label', '解題計算區（請寫明設未知數、過程與答句）：'));
      block.append(createEl('div', 'print-workspace-math', ''));
      sheet.append(block);
    });
  }

  sheet.append(
    createEl('p', 'print-footer', '本考題練習卷專供學生計時手寫作答，不含任何提示或解答。')
  );
}

/**
 * #print-answer-sheet contains full step-by-step solutions, final answers,
 * scoring checkpoints, common traps, 6-level rubric checklist, and Feynman parent prompts.
 */
function renderPrintAnswerSheet(now = new Date()) {
  const sheet = document.getElementById('print-answer-sheet');
  if (!sheet) return;
  sheet.textContent = '';

  const { writingPrompts, mathProblems, scopeLabel } = getPrintSelection();
  sheet.append(buildPrintHeader('116 會考詳解與評分卷（大人陪改對答案用）', scopeLabel, now));

  if (writingPrompts.length > 0) {
    sheet.append(createEl('h2', 'print-section-title', '壹、國文寫作引導、費曼討論題與六級分檢核表'));

    writingPrompts.forEach((p, idx) => {
      const block = createEl('article', 'print-problem-block');
      block.append(createEl('h3', 'print-problem-title', `${idx + 1}. 【${p.category}】${p.title}`));

      const stance = createEl('p', 'print-answer-sub');
      stance.append(createEl('strong', '', '核心立意方向：'), document.createTextNode(p.stanceIdea));
      block.append(stance);

      const outlineUl = createEl('ul', 'print-answer-list');
      outlineUl.append(
        createEl('li', '', `開頭破題：${p.outlineExample.intro}`),
        createEl('li', '', `中段一：${p.outlineExample.body1}`),
        createEl('li', '', `中段二：${p.outlineExample.body2}`),
        createEl('li', '', `結尾回扣：${p.outlineExample.ending}`)
      );
      block.append(outlineUl);

      const feynman = createEl('p', 'print-answer-sub');
      feynman.append(createEl('strong', '', '🗣️ 費曼親子討論題：'), document.createTextNode(p.feynmanQuestion));
      block.append(feynman);

      sheet.append(block);
    });

    // 6-level rubric checklist table
    const rubricBlock = createEl('article', 'print-problem-block');
    rubricBlock.append(createEl('h3', 'print-problem-title', '國文寫作六級分雙欄檢核表（自主檢核參考）'));
    const table = createEl('table', 'print-rubric-table');
    const thead = document.createElement('thead');
    const trHead = document.createElement('tr');
    trHead.append(
      createEl('th', '', '向度'),
      createEl('th', '', '檢核標準'),
      createEl('th', 'print-rubric-check', '小孩自評'),
      createEl('th', 'print-rubric-check', '大人陪改')
    );
    thead.append(trHead);
    table.append(thead);

    const tbody = document.createElement('tbody');
    for (const group of WRITING_RUBRIC_GROUPS) {
      for (const item of group.items) {
        const tr = document.createElement('tr');
        tr.append(
          createEl('td', '', group.title),
          createEl('td', '', item.label),
          createEl('td', 'print-rubric-check', '☐'),
          createEl('td', 'print-rubric-check', '☐')
        );
        tbody.append(tr);
      }
    }
    table.append(tbody);
    rubricBlock.append(table);
    rubricBlock.append(createEl('p', 'print-answer-sub', '註：此為自主檢核參考，不等同心測中心正式評分。'));
    sheet.append(rubricBlock);
  }

  if (mathProblems.length > 0) {
    sheet.append(createEl('h2', 'print-section-title', '貳、數學非選完整詳解、給分點與費曼提問'));
    mathProblems.forEach((p, idx) => {
      const block = createEl('article', 'print-problem-block');
      block.append(createEl('h3', 'print-problem-title', `${idx + 1}. 【${p.unit}｜${p.difficulty}】${p.title}`));

      const ansP = createEl('p', 'print-answer-sub');
      ansP.append(createEl('strong', '', '參考答案：'), document.createTextNode(p.finalAnswer));
      block.append(ansP);

      const stepsTitle = createEl('p', 'print-answer-sub');
      stepsTitle.append(createEl('strong', '', '完整步驟：'));
      block.append(stepsTitle);
      const stepsOl = createEl('ol', 'print-answer-list');
      for (const s of p.solutionSteps) {
        stepsOl.append(createEl('li', '', s));
      }
      block.append(stepsOl);

      const scoreTitle = createEl('p', 'print-answer-sub');
      scoreTitle.append(createEl('strong', '', '給分檢查點：'));
      block.append(scoreTitle);
      const scoreUl = createEl('ul', 'print-answer-list');
      for (const pt of p.scoringPoints) {
        scoreUl.append(createEl('li', '', pt));
      }
      block.append(scoreUl);

      const trapP = createEl('p', 'print-answer-sub');
      trapP.append(createEl('strong', '', '常見扣分陷阱：'), document.createTextNode(p.commonTrap));
      block.append(trapP);

      const feynmanP = createEl('p', 'print-answer-sub');
      feynmanP.append(createEl('strong', '', '🗣️ 費曼檢核提問：'), document.createTextNode(p.feynmanPrompt));
      block.append(feynmanP);

      sheet.append(block);
    });
  }

  sheet.append(
    createEl('p', 'print-footer', '本詳解與評分卷供家長與孩子核對步驟、討論觀念使用；錯題建議 7 天後再重做一次。')
  );
}

function initPrintButtons() {
  const examBtn = document.getElementById('btn-print-exam');
  const answerBtn = document.getElementById('btn-print-answer');
  const scopeSelect = document.getElementById('print-scope-select');

  if (scopeSelect) {
    scopeSelect.addEventListener('change', () => {
      renderPrintExamSheet();
    });
  }

  if (examBtn) {
    examBtn.addEventListener('click', () => {
      const now = new Date();
      document.body.dataset.printMode = 'exam';
      renderPrintExamSheet(now);
      window.print();
    });
  }

  if (answerBtn) {
    answerBtn.addEventListener('click', () => {
      const now = new Date();
      document.body.dataset.printMode = 'answer';
      renderPrintAnswerSheet(now);
      window.print();
    });
  }

  // Keep exam sheet pre-rendered for safe fallback if user triggers Ctrl/Cmd+P directly
  renderPrintExamSheet();
}

function bootstrap() {
  initThemeToggle();
  updateHeaderStats();
  initTabs();
  initTimer();
  renderWritingFourSteps();
  renderWritingPromptList();
  renderWritingPromptDetail();
  renderRubricTable();
  initRubricReset();
  renderMathStepChecksGuide();
  renderMathTraps();
  renderMathProblemList();
  renderMathProblemDetail();
  renderReviewTab();
  initPrintButtons();
}

if (typeof document !== 'undefined') {
  bootstrap();
}
