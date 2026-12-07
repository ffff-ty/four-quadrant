/* ==========================================================================
   四象限 · 时间管理  —  app logic
   Vanilla JS, no dependencies. All data stays in localStorage.
   ========================================================================== */
(function () {
  'use strict';

  const VERSION = '1.0.0';
  const TASKS_KEY = 'fourq.tasks.v1';
  const SETTINGS_KEY = 'fourq.settings.v1';
  const WEEK = ['日', '一', '二', '三', '四', '五', '六'];

  const QUADS = {
    1: { num: '①', name: '重要且紧急', act: '立即做', hint: '突发状况、临近的截止' },
    2: { num: '②', name: '重要不紧急', act: '计划做', hint: '学习、锻炼、长期规划' },
    3: { num: '③', name: '紧急不重要', act: '减少做', hint: '临时会议、别人的急事' },
    4: { num: '④', name: '不重要不紧急', act: '避免做', hint: '无目的地刷手机、凑热闹' }
  };
  const BOARD_ORDER = [2, 1, 4, 3];

  /* ---------------------------------------------------------------- state */
  const state = {
    tasks: [],
    settings: { theme: 'auto' }
  };

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const els = {
    app: $('#app'),
    metaTheme: $('#metaTheme'),
    themeBtn: $('#themeBtn'),
    board: $('#board'),
    chips: {
      today: $('#chipToday'),
      over: $('#chipOver'),
      week: $('#chipWeek')
    },
    views: {
      board: $('#boardView'),
      stats: $('#statsView'),
      settings: $('#settingsView')
    },
    tabs: $$('.tab'),
    addBtn: $('#addBtn'),
    sTodo: $('#sTodo'),
    sToday: $('#sToday'),
    sOver: $('#sOver'),
    sWeekDone: $('#sWeekDone'),
    sTotalDone: $('#sTotalDone'),
    weekChart: $('#weekChart'),
    dist: $('#dist'),
    themeSeg: $('#themeSeg'),
    exportBtn: $('#exportBtn'),
    importBtn: $('#importBtn'),
    importFile: $('#importFile'),
    clearBtn: $('#clearBtn'),
    installPanel: $('#installPanel'),
    installBtn: $('#installBtn'),
    installNote: $('#installNote'),
    layer: $('#sheetLayer'),
    backdrop: $('#backdrop'),
    sheet: $('#taskSheet'),
    sheetTitle: $('#sheetTitle'),
    sheetClose: $('#sheetClose'),
    form: $('#taskForm'),
    fTitle: $('#fTitle'),
    fDate: $('#fDate'),
    fTime: $('#fTime'),
    fNote: $('#fNote'),
    tagImportant: $('#tagImportant'),
    tagUrgent: $('#tagUrgent'),
    preview: $('#quadPreview'),
    deleteBtn: $('#deleteBtn'),
    saveBtn: $('#saveBtn'),
    toast: $('#toast')
  };

  /* ---------------------------------------------------------------- utils */
  const pad = (n) => String(n).padStart(2, '0');
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  function startOfDay(d) {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
  }
  function dayKey(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function parseDue(s) {
    if (!s) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(s);
    if (!m) return null;
    const hasTime = m[4] !== undefined;
    const d = new Date(+m[1], +m[2] - 1, +m[3], hasTime ? +m[4] : 23, hasTime ? +m[5] : 59, 0, 0);
    return isNaN(d.getTime()) ? null : d;
  }
  function isValidDue(s) {
    return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(s) && !!parseDue(s);
  }
  const quadOf = (t) => (t.important && t.urgent ? 1 : t.important ? 2 : t.urgent ? 3 : 4);
  const getTask = (id) => state.tasks.find((t) => t.id === id) || null;

  function setQuad(t, q) {
    t.important = q === 1 || q === 2;
    t.urgent = q === 1 || q === 3;
  }

  function normalize(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 120) : '';
    if (!title) return null;
    const doneAt = raw.doneAt ? String(raw.doneAt) : null;
    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 40) : uid(),
      title: title,
      important: !!raw.important,
      urgent: !!raw.urgent,
      due: isValidDue(raw.due) ? raw.due : null,
      note: typeof raw.note === 'string' ? raw.note.slice(0, 1000) : '',
      done: !!raw.done,
      doneAt: raw.done ? doneAt : null,
      createdAt: raw.createdAt ? String(raw.createdAt) : new Date().toISOString()
    };
  }

  /* --------------------------------------------------------------- storage */
  function load() {
    try {
      const raw = localStorage.getItem(TASKS_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        const list = Array.isArray(data) ? data : data && data.tasks;
        if (Array.isArray(list)) {
          state.tasks = list.map(normalize).filter(Boolean);
        }
      }
      const s = localStorage.getItem(SETTINGS_KEY);
      if (s) {
        const parsed = JSON.parse(s);
        if (parsed && ['auto', 'light', 'dark'].includes(parsed.theme)) state.settings.theme = parsed.theme;
      }
    } catch (err) {
      console.warn('读取本地数据失败', err);
    }
  }

  function save() {
    try {
      localStorage.setItem(TASKS_KEY, JSON.stringify({ version: 1, tasks: state.tasks }));
    } catch (err) {
      console.warn('写入本地数据失败', err);
      toast('保存失败：浏览器存储不可用');
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
    } catch (err) { /* ignore */ }
  }

  /* ---------------------------------------------------------------- dates */
  function dueInfo(t) {
    if (!t.due) return null;
    const due = parseDue(t.due);
    if (!due) return null;
    const now = new Date();
    const hasTime = t.due.length > 10;
    const hhmm = hasTime ? pad(due.getHours()) + ':' + pad(due.getMinutes()) : '';
    const today = startOfDay(now);
    const dDay = startOfDay(due);
    const diff = Math.round((dDay - today) / 86400000);

    if (due.getTime() < now.getTime()) {
      if (diff === 0) return { text: hhmm ? '今天 ' + hhmm + ' 已过' : '今天已过', tone: 'due--over' };
      return { text: '逾期 ' + (-diff) + ' 天', tone: 'due--over' };
    }
    if (diff === 0) {
      if (hasTime) {
        const mins = Math.round((due - now) / 60000);
        if (mins <= 180) return { text: '剩 ' + Math.max(1, mins) + ' 分钟', tone: 'due--over' };
        return { text: '今天 ' + hhmm, tone: mins <= 720 ? 'due--soon' : 'due--today' };
      }
      return { text: '今天', tone: 'due--today' };
    }
    if (diff === 1) return { text: hhmm ? '明天 ' + hhmm : '明天', tone: 'due--today' };
    if (diff === 2) return { text: hhmm ? '后天 ' + hhmm : '后天', tone: '' };
    if (diff < 7) return { text: '周' + WEEK[due.getDay()] + (hhmm ? ' ' + hhmm : ''), tone: '' };
    return { text: (due.getMonth() + 1) + '月' + due.getDate() + '日' + (hhmm ? ' ' + hhmm : ''), tone: '' };
  }

  function weekStart(d) {
    const x = startOfDay(d);
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x;
  }

  /* ---------------------------------------------------------------- toast */
  let toastTimer = null;
  function toast(message, opts) {
    opts = opts || {};
    const node = els.toast;
    node.textContent = '';
    const span = document.createElement('span');
    span.textContent = message;
    node.appendChild(span);
    if (opts.actionLabel && typeof opts.onAction === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-action';
      btn.textContent = opts.actionLabel;
      btn.addEventListener('click', function () {
        opts.onAction();
        hideToast();
      });
      node.appendChild(btn);
    }
    node.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, opts.duration || 3000);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    els.toast.classList.remove('is-show');
  }

  /* ---------------------------------------------------------------- theme */
  const mediaDark = window.matchMedia('(prefers-color-scheme: dark)');

  function resolvedTheme() {
    return state.settings.theme === 'auto' ? (mediaDark.matches ? 'dark' : 'light') : state.settings.theme;
  }

  function applyTheme() {
    const t = resolvedTheme();
    document.documentElement.setAttribute('data-theme', t);
    if (els.metaTheme) els.metaTheme.setAttribute('content', t === 'dark' ? '#0f171a' : '#f6ecdc');
    $$('#themeSeg button').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.themeChoice === state.settings.theme));
    });
    if (els.themeBtn) {
      els.themeBtn.setAttribute('aria-label', t === 'dark' ? '切换到浅色' : '切换到深色');
    }
  }

  function setTheme(theme) {
    state.settings.theme = theme;
    saveSettings();
    applyTheme();
  }

  mediaDark.addEventListener('change', function () {
    if (state.settings.theme === 'auto') applyTheme();
  });

  /* -------------------------------------------------------------- render */
  const expanded = new Set();

  function render() {
    renderChips();
    renderBoard();
    renderStats();
    applyTheme();
  }

  function activeTasks() {
    return state.tasks.filter(function (t) { return !t.done; });
  }

  function dueSort(a, b) {
    const da = parseDue(a.due);
    const db = parseDue(b.due);
    if (da && db) return da - db;
    if (da) return -1;
    if (db) return 1;
    return String(b.createdAt).localeCompare(String(a.createdAt));
  }

  function counts() {
    const now = new Date();
    const today = startOfDay(now);
    let todayCount = 0;
    let overCount = 0;
    activeTasks().forEach(function (t) {
      const d = parseDue(t.due);
      if (!d) return;
      if (d.getTime() < now.getTime()) overCount++;
      else if (startOfDay(d).getTime() === today.getTime()) todayCount++;
    });
    const ws = weekStart(now);
    let weekDone = 0;
    state.tasks.forEach(function (t) {
      if (!t.done || !t.doneAt) return;
      const at = new Date(t.doneAt);
      if (!isNaN(at.getTime()) && at >= ws) weekDone++;
    });
    return { today: todayCount, over: overCount, weekDone: weekDone };
  }

  function renderChips() {
    const c = counts();
    els.chips.today.querySelector('b').textContent = c.today;
    els.chips.over.querySelector('b').textContent = c.over;
    els.chips.week.querySelector('b').textContent = c.weekDone;
    els.chips.over.classList.toggle('has-over', c.over > 0);
  }

  function cardEl(t) {
    const q = quadOf(t);
    const card = document.createElement('article');
    card.className = 'card';
    card.dataset.id = t.id;
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', t.title + (t.done ? '（已完成）' : '，' + QUADS[q].name));
    if (t.done) card.classList.add('is-done');

    const check = document.createElement('button');
    check.type = 'button';
    check.className = 'check';
    check.setAttribute('aria-pressed', String(!!t.done));
    check.setAttribute('aria-label', t.done ? '标记为未完成' : '标记为已完成');
    check.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12.5 9 17l10.5-11"/></svg>';

    const main = document.createElement('div');
    main.className = 'card-main';

    const title = document.createElement('p');
    title.className = 'card-title';
    title.textContent = t.title;
    main.appendChild(title);

    const due = dueInfo(t);
    if (due || t.note) {
      const meta = document.createElement('div');
      meta.className = 'card-meta';
      if (due) {
        const chip = document.createElement('span');
        chip.className = 'due ' + (t.done ? 'due--done' : due.tone);
        chip.textContent = due.text;
        meta.appendChild(chip);
      }
      if (t.note) {
        const nm = document.createElement('span');
        nm.className = 'note-mark';
        nm.textContent = '有备注';
        meta.appendChild(nm);
      }
      main.appendChild(meta);
    }

    const grip = document.createElement('span');
    grip.className = 'grip';
    grip.setAttribute('aria-hidden', 'true');
    grip.innerHTML = '<svg viewBox="0 0 6 10" aria-hidden="true"><circle cx="1.4" cy="1.6" r="1.1"/><circle cx="4.6" cy="1.6" r="1.1"/><circle cx="1.4" cy="5" r="1.1"/><circle cx="4.6" cy="5" r="1.1"/><circle cx="1.4" cy="8.4" r="1.1"/><circle cx="4.6" cy="8.4" r="1.1"/></svg>';

    card.appendChild(check);
    card.appendChild(main);
    card.appendChild(grip);
    return card;
  }

  function emptyEl(q) {
    const wrap = document.createElement('div');
    wrap.className = 'empty';
    const hint = document.createElement('span');
    hint.className = 'empty-hint';
    hint.textContent = QUADS[q].hint;
    const add = document.createElement('span');
    add.className = 'empty-add';
    add.textContent = '＋ 添加第一条';
    wrap.appendChild(hint);
    wrap.appendChild(add);
    return wrap;
  }

  function renderBoard() {
    const scrolls = {};
    $$('.quad-body').forEach(function (el) { scrolls[el.dataset.list] = el.scrollTop; });

    BOARD_ORDER.forEach(function (q) {
      const quad = $('.quad[data-q="' + q + '"]');
      const body = $('.quad-body[data-list="' + q + '"]');
      const countEl = $('.quad-count[data-count="' + q + '"]');
      const all = state.tasks.filter(function (t) { return quadOf(t) === q; });
      const active = all.filter(function (t) { return !t.done; }).sort(dueSort);
      const done = all.filter(function (t) { return t.done; }).sort(function (a, b) {
        return String(b.doneAt || '').localeCompare(String(a.doneAt || ''));
      });

      countEl.textContent = active.length;
      body.textContent = '';

      const foot = quad.querySelector('.quad-foot');
      if (foot) foot.hidden = all.length === 0;

      if (!active.length && !done.length) {
        body.appendChild(emptyEl(q));
      }

      active.forEach(function (t) { body.appendChild(cardEl(t)); });

      if (done.length) {
        const isOpen = expanded.has(q);
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'done-toggle';
        toggle.dataset.q = q;
        toggle.dataset.open = String(isOpen);
        toggle.setAttribute('aria-expanded', String(isOpen));
        const label = document.createElement('span');
        label.textContent = '已完成';
        const num = document.createElement('b');
        num.textContent = done.length;
        toggle.appendChild(label);
        toggle.appendChild(num);
        body.appendChild(toggle);

        if (isOpen) {
          const list = document.createElement('div');
          list.className = 'done-list';
          done.forEach(function (t) { list.appendChild(cardEl(t)); });
          body.appendChild(list);
        }
      }

      body.scrollTop = scrolls[q] || 0;
      body.classList.toggle('has-overflow', body.scrollHeight > body.clientHeight + 2);
      if (quad) quad.setAttribute('aria-label', QUADS[q].name + ' ' + QUADS[q].act + '，' + active.length + ' 项');
    });

    renderChips();
  }

  function renderStats() {
    const c = counts();
    const active = activeTasks();
    els.sTodo.textContent = active.length;
    els.sToday.textContent = c.today;
    els.sOver.textContent = c.over;
    els.sWeekDone.textContent = c.weekDone;
    els.sTotalDone.textContent = state.tasks.filter(function (t) { return t.done; }).length;

    /* last 7 days */
    const days = [];
    const today = startOfDay(new Date());
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      days.push({ date: d, key: dayKey(d), count: 0 });
    }
    const keyIndex = {};
    days.forEach(function (d, i) { keyIndex[d.key] = i; });
    state.tasks.forEach(function (t) {
      if (!t.done || !t.doneAt) return;
      const at = new Date(t.doneAt);
      if (isNaN(at.getTime())) return;
      const k = dayKey(at);
      if (k in keyIndex) days[keyIndex[k]].count++;
    });
    const max = Math.max(1, Math.max.apply(null, days.map(function (d) { return d.count; })));

    els.weekChart.textContent = '';
    days.forEach(function (d) {
      const dayEl = document.createElement('div');
      dayEl.className = 'wc-day';
      if (d.key === dayKey(today)) dayEl.classList.add('is-today');
      if (d.count > 0) dayEl.classList.add('has-done');

      const track = document.createElement('div');
      track.className = 'wc-track';
      const bar = document.createElement('div');
      bar.className = 'wc-bar';
      bar.style.height = d.count ? Math.max(8, Math.round((d.count / max) * 100)) + '%' : '3px';
      track.appendChild(bar);

      const countEl = document.createElement('span');
      countEl.className = 'wc-count';
      countEl.textContent = d.count ? d.count : '';

      const label = document.createElement('span');
      label.className = 'wc-label';
      label.textContent = d.key === dayKey(today) ? '今' : WEEK[d.date.getDay()];

      dayEl.appendChild(countEl);
      dayEl.appendChild(track);
      dayEl.appendChild(label);
      els.weekChart.appendChild(dayEl);
    });

    /* quadrant distribution */
    const perQuad = { 1: 0, 2: 0, 3: 0, 4: 0 };
    active.forEach(function (t) { perQuad[quadOf(t)]++; });
    const qMax = Math.max(1, perQuad[1], perQuad[2], perQuad[3], perQuad[4]);
    els.dist.textContent = '';
    [1, 2, 3, 4].forEach(function (q) {
      const row = document.createElement('div');
      row.className = 'dist-row';
      row.dataset.q = q;

      const label = document.createElement('span');
      label.className = 'dist-label';
      label.textContent = QUADS[q].num + ' ' + QUADS[q].name;

      const track = document.createElement('div');
      track.className = 'dist-track';
      const bar = document.createElement('div');
      bar.className = 'dist-bar';
      bar.style.width = Math.round((perQuad[q] / qMax) * 100) + '%';
      track.appendChild(bar);

      const num = document.createElement('span');
      num.className = 'dist-num';
      num.textContent = perQuad[q];

      row.appendChild(label);
      row.appendChild(track);
      row.appendChild(num);
      els.dist.appendChild(row);
    });
  }

  /* --------------------------------------------------------------- views */
  let currentView = 'board';

  function switchView(name, silent) {
    if (!els.views[name]) name = 'board';
    currentView = name;
    Object.keys(els.views).forEach(function (key) {
      els.views[key].hidden = key !== name;
    });
    els.tabs.forEach(function (tab) {
      tab.setAttribute('aria-selected', String(tab.dataset.view === name));
    });
    if (name === 'stats') renderStats();
    if (name === 'board') renderBoard();
    if (!silent && window.history && history.replaceState) {
      const base = location.pathname + location.search;
      try {
        history.replaceState(null, '', name === 'board' ? base : base + '#' + name);
      } catch (err) { /* ignore */ }
    }
  }

  els.tabs.forEach(function (tab) {
    tab.addEventListener('click', function () { switchView(tab.dataset.view); });
  });

  /* ---------------------------------------------------------------- sheet */
  let editingId = null;
  let layerHideTimer = null;
  const form = { important: false, urgent: false };

  function syncForm() {
    const q = quadOf(form);
    els.tagImportant.setAttribute('aria-pressed', String(form.important));
    els.tagUrgent.setAttribute('aria-pressed', String(form.urgent));
    els.preview.textContent = '将放入 ' + QUADS[q].num + ' ' + QUADS[q].name + ' · ' + QUADS[q].act;
    els.preview.style.color = 'var(--q' + q + '-accent)';
  }

  function openSheet(task, presetQuad) {
    hideToast();
    editingId = task ? task.id : null;
    els.sheetTitle.textContent = task ? '编辑任务' : '新建任务';
    els.saveBtn.textContent = task ? '保存修改' : '添加任务';
    els.deleteBtn.hidden = !task;
    els.fTitle.value = task ? task.title : '';
    els.fNote.value = task ? task.note : '';
    els.fTitle.classList.remove('invalid');

    form.important = task ? !!task.important : presetQuad === 1 || presetQuad === 2;
    form.urgent = task ? !!task.urgent : presetQuad === 1 || presetQuad === 3;

    const parts = task && task.due ? task.due.split('T') : null;
    els.fDate.value = parts ? parts[0] : '';
    els.fTime.value = parts && parts[1] ? parts[1] : '';
    syncForm();

    clearTimeout(layerHideTimer);
    els.layer.hidden = false;
    els.layer.setAttribute('aria-hidden', 'false');
    void els.layer.offsetWidth;
    els.layer.classList.add('is-open');

    if (!task) {
      setTimeout(function () {
        if (els.layer.classList.contains('is-open')) els.fTitle.focus();
      }, 320);
    }
  }

  function closeSheet() {
    if (!els.layer.classList.contains('is-open')) return;
    els.layer.classList.remove('is-open');
    els.layer.setAttribute('aria-hidden', 'true');
    clearTimeout(layerHideTimer);
    layerHideTimer = setTimeout(function () {
      if (!els.layer.classList.contains('is-open')) els.layer.hidden = true;
    }, 320);
    if (document.activeElement && els.layer.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    editingId = null;
  }

  els.addBtn.addEventListener('click', function () { openSheet(null, null); });
  els.sheetClose.addEventListener('click', closeSheet);
  els.backdrop.addEventListener('click', closeSheet);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && els.layer.classList.contains('is-open')) closeSheet();
  });

  els.tagImportant.addEventListener('click', function () {
    form.important = !form.important;
    syncForm();
  });
  els.tagUrgent.addEventListener('click', function () {
    form.urgent = !form.urgent;
    syncForm();
  });

  $$('.quick').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const kind = btn.dataset.quick;
      const d = new Date();
      if (kind === 'today') {
        els.fDate.value = dayKey(d);
      } else if (kind === 'tomorrow') {
        d.setDate(d.getDate() + 1);
        els.fDate.value = dayKey(d);
      } else if (kind === 'weekend') {
        const offset = (6 - ((d.getDay() + 6) % 7));
        if (offset <= 0) { els.fDate.value = dayKey(d); }
        else { d.setDate(d.getDate() + offset); els.fDate.value = dayKey(d); }
      } else {
        els.fDate.value = '';
        els.fTime.value = '';
      }
    });
  });

  els.form.addEventListener('submit', function (e) {
    e.preventDefault();
    const title = els.fTitle.value.trim().replace(/\s+/g, ' ');
    if (!title) {
      els.fTitle.classList.add('invalid');
      els.fTitle.focus();
      toast('先写一句要做什么');
      return;
    }
    const dateVal = els.fDate.value;
    const timeVal = els.fTime.value;
    const due = dateVal ? (timeVal ? dateVal + 'T' + timeVal : dateVal) : null;

    if (editingId) {
      const t = getTask(editingId);
      if (t) {
        t.title = title.slice(0, 120);
        t.note = els.fNote.value.trim().slice(0, 1000);
        t.important = form.important;
        t.urgent = form.urgent;
        t.due = due;
      }
      save();
      closeSheet();
      render();
      toast('已保存');
    } else {
      const t = normalize({
        id: uid(),
        title: title,
        note: els.fNote.value.trim(),
        important: form.important,
        urgent: form.urgent,
        due: due,
        done: false,
        createdAt: new Date().toISOString()
      });
      if (t) {
        state.tasks.push(t);
        save();
        closeSheet();
        render();
        const node = $('.card[data-id="' + t.id + '"]');
        if (node && node.scrollIntoView) {
          try { node.scrollIntoView({ block: 'nearest' }); } catch (err) { /* ignore */ }
        }
        toast('已添加');
      }
    }
    els.fTitle.classList.remove('invalid');
  });

  els.deleteBtn.addEventListener('click', function () {
    if (!editingId) return;
    const idx = state.tasks.findIndex(function (t) { return t.id === editingId; });
    if (idx < 0) return;
    const removed = state.tasks[idx];
    const wasEditing = editingId;
    state.tasks.splice(idx, 1);
    closeSheet();
    save();
    render();
    toast('已删除', {
      actionLabel: '撤销',
      onAction: function () {
        if (getTask(wasEditing)) return;
        state.tasks.splice(Math.min(idx, state.tasks.length), 0, removed);
        save();
        render();
      }
    });
  });

  /* ------------------------------------------------------------- task ops */
  function toggleDone(t) {
    const wasDone = t.done;
    t.done = !t.done;
    t.doneAt = t.done ? new Date().toISOString() : null;
    if (t.done) expanded.add(quadOf(t));
    save();
    render();
    if (!wasDone) {
      toast('完成「' + cut(t.title, 12) + '」', {
        actionLabel: '撤销',
        onAction: function () {
          const cur = getTask(t.id);
          if (!cur) return;
          cur.done = false;
          cur.doneAt = null;
          save();
          render();
        }
      });
    } else {
      toast('已放回待办');
    }
  }

  function cut(str, n) {
    return str.length > n ? str.slice(0, n) + '…' : str;
  }

  /* ---------------------------------------------------------------- board events */
  let suppressClickUntil = 0;
  let press = null;
  let drag = null;

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (drag || press) return;
    const card = e.target.closest('.card');
    if (!card) return;
    if (card.classList.contains('is-done')) return;
    if (e.target.closest('.check')) return;

    const grip = e.target.closest('.grip');
    press = {
      card: card,
      id: card.dataset.id,
      x: e.clientX,
      y: e.clientY,
      lx: e.clientX,
      ly: e.clientY,
      pointerId: e.pointerId,
      timer: null
    };
    window.addEventListener('pointermove', onPressMove, { passive: true });
    window.addEventListener('pointerup', onPressEnd);
    window.addEventListener('pointercancel', onPressEnd);

    if (grip) {
      startDrag(e.clientX, e.clientY);
      return;
    }
    press.timer = setTimeout(function () {
      if (press) startDrag(press.lx, press.ly);
    }, 230);
  }

  function onPressMove(e) {
    if (drag) {
      moveDrag(e.clientX, e.clientY);
      return;
    }
    if (!press) return;
    press.lx = e.clientX;
    press.ly = e.clientY;
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 9) cancelPress();
  }

  function onPressEnd() {
    if (drag) {
      finishDrag();
      return;
    }
    cancelPress();
  }

  function cancelPress() {
    if (press && press.timer) clearTimeout(press.timer);
    press = null;
    window.removeEventListener('pointermove', onPressMove);
    window.removeEventListener('pointerup', onPressEnd);
    window.removeEventListener('pointercancel', onPressEnd);
  }

  function startDrag(x, y) {
    if (!press) return;
    clearTimeout(press.timer);
    const card = press.card;
    const rect = card.getBoundingClientRect();
    const ghost = card.cloneNode(true);
    ghost.className = 'card drag-ghost';
    ghost.style.width = rect.width + 'px';
    ghost.removeAttribute('tabindex');
    const g = ghost.querySelector('.grip');
    if (g) g.remove();
    document.body.appendChild(ghost);

    drag = {
      ghost: ghost,
      card: card,
      id: press.id,
      offX: Math.min(Math.max(x - rect.left, 0), rect.width),
      offY: Math.min(Math.max(y - rect.top, 0), rect.height),
      from: Number(card.closest('.quad').dataset.q),
      hover: null
    };
    press = null;
    card.classList.add('is-ghosted');
    document.body.classList.add('is-dragging');
    if (navigator.vibrate) {
      try { navigator.vibrate(8); } catch (err) { /* ignore */ }
    }
    moveDrag(x, y);
  }

  function moveDrag(x, y) {
    if (!drag) return;
    drag.ghost.style.transform = 'translate3d(' + (x - drag.offX) + 'px,' + (y - drag.offY) + 'px,0) rotate(1.2deg)';
    const el = document.elementFromPoint(x, y);
    const quad = el && el.closest ? el.closest('.quad') : null;
    if (quad !== drag.hover) {
      if (drag.hover) drag.hover.classList.remove('is-drop');
      drag.hover = quad;
      if (quad && Number(quad.dataset.q) !== drag.from) quad.classList.add('is-drop');
    }
  }

  function finishDrag() {
    const d = drag;
    drag = null;
    cancelPress();
    suppressClickUntil = Date.now() + 350;
    if (!d) return;
    if (d.ghost && d.ghost.parentNode) d.ghost.parentNode.removeChild(d.ghost);
    d.card.classList.remove('is-ghosted');
    document.body.classList.remove('is-dragging');
    if (d.hover) d.hover.classList.remove('is-drop');
    const targetQ = d.hover ? Number(d.hover.dataset.q) : null;
    if (targetQ && targetQ !== d.from) {
      const t = getTask(d.id);
      if (t) {
        setQuad(t, targetQ);
        save();
        render();
        toast('已移到 ' + QUADS[targetQ].num + ' ' + QUADS[targetQ].name);
      }
    }
  }

  document.addEventListener('touchmove', function (e) {
    if (drag && e.cancelable) e.preventDefault();
  }, { passive: false });

  /* fade only while there is more to scroll */
  $$('.quad-body').forEach(function (body) {
    body.addEventListener('scroll', function () {
      const atBottom = body.scrollTop + body.clientHeight >= body.scrollHeight - 4;
      body.classList.toggle('at-bottom', atBottom);
    }, { passive: true });
  });

  els.board.addEventListener('contextmenu', function (e) {
    if (e.target.closest('.card')) e.preventDefault();
  });

  els.board.addEventListener('pointerdown', onPointerDown);

  els.board.addEventListener('click', function (e) {
    if (Date.now() < suppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const addBtn = e.target.closest('[data-add]');
    if (addBtn) {
      openSheet(null, Number(addBtn.dataset.add));
      return;
    }
    const empty = e.target.closest('.empty');
    if (empty) {
      const quad = empty.closest('.quad');
      if (quad) openSheet(null, Number(quad.dataset.q));
      return;
    }
    const doneToggle = e.target.closest('.done-toggle');
    if (doneToggle) {
      const q = Number(doneToggle.dataset.q);
      if (expanded.has(q)) expanded.delete(q);
      else expanded.add(q);
      renderBoard();
      return;
    }
    const card = e.target.closest('.card');
    if (!card) return;
    const task = getTask(card.dataset.id);
    if (!task) return;
    if (e.target.closest('.check')) {
      toggleDone(task);
      return;
    }
    openSheet(task, null);
  });

  els.board.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = e.target.closest('.card');
    if (!card || e.target.closest('.check')) return;
    const task = getTask(card.dataset.id);
    if (!task) return;
    e.preventDefault();
    openSheet(task, null);
  });

  /* ---------------------------------------------------------------- data io */
  function exportData() {
    const payload = {
      app: '四象限',
      version: VERSION,
      exportedAt: new Date().toISOString(),
      tasks: state.tasks
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '四象限-备份-' + dayKey(new Date()) + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
    toast('备份已导出（' + state.tasks.length + ' 条）');
  }

  els.exportBtn.addEventListener('click', exportData);

  els.importBtn.addEventListener('click', function () { els.importFile.click(); });

  els.importFile.addEventListener('change', function (e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const data = JSON.parse(String(reader.result));
        const list = Array.isArray(data) ? data : data && Array.isArray(data.tasks) ? data.tasks : null;
        if (!list) throw new Error('bad format');
        const existing = new Set(state.tasks.map(function (t) { return t.id; }));
        let added = 0;
        let skipped = 0;
        list.forEach(function (raw) {
          const t = normalize(raw);
          if (!t) { skipped++; return; }
          if (existing.has(t.id)) { skipped++; return; }
          existing.add(t.id);
          state.tasks.push(t);
          added++;
        });
        if (added) {
          save();
          render();
          toast('已导入 ' + added + ' 条' + (skipped ? '，跳过 ' + skipped + ' 条' : ''));
        } else {
          toast('没有可导入的新任务');
        }
      } catch (err) {
        toast('导入失败：这不是有效的备份文件');
      } finally {
        e.target.value = '';
      }
    };
    reader.onerror = function () { toast('读取文件失败'); e.target.value = ''; };
    reader.readAsText(file);
  });

  els.clearBtn.addEventListener('click', function () {
    if (!state.tasks.length) {
      toast('目前没有数据');
      return;
    }
    const ok = window.confirm('确定清空全部 ' + state.tasks.length + ' 条任务吗？此操作无法撤销，建议先导出备份。');
    if (!ok) return;
    state.tasks = [];
    save();
    render();
    toast('已清空');
  });

  /* ---------------------------------------------------------------- install */
  let deferredPrompt = null;
  const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    els.installBtn.hidden = false;
    els.installNote.textContent = '一键安装，之后从桌面图标直接打开，全屏无地址栏。';
  });

  window.addEventListener('appinstalled', function () {
    deferredPrompt = null;
    els.installBtn.hidden = true;
    els.installNote.textContent = '已安装。从桌面图标打开即可。';
    toast('已安装到主屏幕');
  });

  els.installBtn.addEventListener('click', function () {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(function (choice) {
      if (choice && choice.outcome === 'accepted') toast('正在安装…');
      deferredPrompt = null;
      els.installBtn.hidden = true;
    });
  });

  if (standalone) {
    els.installBtn.hidden = true;
    els.installNote.textContent = '你正在以 App 模式使用。';
    const steps = $('#installSteps');
    if (steps) steps.hidden = true;
  }

  /* ---------------------------------------------------------------- theme ui */
  els.themeBtn.addEventListener('click', function () {
    const next = resolvedTheme() === 'dark' ? 'light' : 'dark';
    setTheme(next);
  });

  els.themeSeg.addEventListener('click', function (e) {
    const btn = e.target.closest('[data-theme-choice]');
    if (!btn) return;
    setTheme(btn.dataset.themeChoice);
  });

  /* ---------------------------------------------------------------- service worker */
  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function (err) {
        console.warn('Service worker 注册失败', err);
      });
    });
  }

  /* ---------------------------------------------------------------- boot */
  load();
  render();
  applyTheme();
  const initialView = (location.hash || '').replace('#', '');
  if (initialView === 'stats' || initialView === 'settings') switchView(initialView, true);
  if (activeTasks().length === 0) {
    // first visit: give the board a gentle nudge once
    const seen = localStorage.getItem('fourq.hint.v1');
    if (!seen) {
      setTimeout(function () {
        toast('点任一象限即可添加任务', { duration: 3600 });
        try { localStorage.setItem('fourq.hint.v1', '1'); } catch (err) { /* ignore */ }
      }, 700);
    }
  }

  // expose a tiny hook for debugging / automated checks
  window.__fourq = {
    version: VERSION,
    state: state,
    render: render,
    add: function (task) {
      const t = normalize(task);
      if (t) { state.tasks.push(t); save(); render(); }
      return t;
    },
    save: save
  };
})();
