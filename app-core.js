/* =========================================================
   ХРАНИТЕЛЬ — Ядро (app-core.js)
   Хранилище + автолечение данных, Уровни/XP, Темы,
   Пространства, Таймеры, Файлы, Навигация
   ========================================================= */
(function () {
  'use strict';

  var STORAGE_KEY = 'hranitel_v3_state';
  var TIMERS_KEY = 'hranitel_v3_timers';

  var $ = function (id) { return document.getElementById(id); };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function todayISO(offsetDays) {
    var d = new Date();
    if (offsetDays) d.setDate(d.getDate() + offsetDays);
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function daysDiff(isoDate) {
    if (!isoDate) return 999;
    var a = new Date(todayISO() + 'T00:00:00');
    var b = new Date(isoDate + 'T00:00:00');
    return Math.round((b - a) / 86400000);
  }

  function fmtDateShort(isoDate) {
    if (!isoDate) return '';
    var p = String(isoDate).split('-');
    return p.length === 3 ? (p[2] + '.' + p[1]) : String(isoDate);
  }

  function parseTimerMinutes(text) {
    if (!text) return 0;
    var m = String(text).match(/(\d{1,3})\s*(?:мин|минут|минуты|m\b)/i);
    if (m) return Math.min(360, Math.max(1, parseInt(m[1], 10)));
    var h = String(text).match(/(\d{1,2})\s*(?:час|часа|часов|ч\b)/i);
    if (h) return Math.min(360, Math.max(1, parseInt(h[1], 10) * 60));
    return 0;
  }

  function fmtSec(sec) {
    sec = Math.max(0, Math.floor(sec));
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    if (h > 0) return h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  /* ================= ДЕФОЛТНЫЕ ДАННЫЕ И АВТОЛЕЧЕНИЕ ================= */
  function createDefaultState() {
    return {
      userName: 'Хранитель',
      theme: 'dark',
      aiMode: 'groq',
      xp: 65,
      activeSpaceId: 'all',
      spaces: [
        { id: 'personal', name: 'Личное', icon: '👤', members: ['Вы'] },
        { id: 'family', name: 'Семья', icon: '🏠', members: ['Вы', 'Мама', 'Папа'] },
        { id: 'work', name: 'Работа', icon: '💼', members: ['Вы', 'Павел', 'Ольга'] },
        { id: 'study', name: 'Учёба', icon: '🎓', members: ['Вы'] }
      ],
      quests: [
        {
          id: 'q_proto',
          title: 'Запустить прототип «Хранитель» на пилоте',
          spaceId: 'work',
          tier: 'hard',
          xpBonus: 120,
          rewardClaimed: false,
          deadline: 'До пятницы',
          createdAt: todayISO(),
          steps: [
            { id: 's_p1', text: 'Собрать заметки и цели для показа', done: true, xpGiven: true, detail: 'Подготовить 2–3 живых сценария: рецепт с таймерами, семейный список и рабочий проект.', substeps: [
              { id: 'ss_p1', text: 'Проверить работу Groq ИИ и Демо-режима', done: true },
              { id: 'ss_p2', text: 'Проверить тёмную и светлую темы', done: true }
            ], timerMin: 0, doneBy: 'Вы' },
            { id: 's_p2', text: 'Настроить фиолетовый дизайн и шкалы XP', done: true, xpGiven: true, detail: 'Включить высококонтрастные шкалы прогресса с засечками и иконки пространств.', substeps: [], timerMin: 0, doneBy: 'Вы' },
            { id: 's_p3', text: 'Протестировать сайт на телефоне (15 мин)', done: false, xpGiven: false, detail: 'Открыть ссылку со смартфона и проверить нижнюю панель, чат и квесты.', substeps: [], timerMin: 15, doneBy: '' },
            { id: 's_p4', text: 'Отправить ссылку фокус-группе и собрать отзывы', done: false, xpGiven: false, detail: 'Попросить 5–10 человек создать свой квест и отметить, что понравилось.', substeps: [], timerMin: 0, doneBy: '' }
          ]
        },
        {
          id: 'q_shop',
          title: 'Закупка продуктов на неделю',
          spaceId: 'family',
          tier: 'easy',
          xpBonus: 30,
          rewardClaimed: false,
          deadline: 'До 20:00',
          createdAt: todayISO(),
          steps: [
            { id: 's_s1', text: 'Купить базовые продукты (молоко, яйца, хлеб)', done: true, xpGiven: true, detail: 'Отмечайте купленное, чтобы вся семья сразу видела статус.', substeps: [
              { id: 'ss_s1', text: 'Молоко 2.5% — 2 л', done: true },
              { id: 'ss_s2', text: 'Яйца С1 — 1 десяток', done: true },
              { id: 'ss_s3', text: 'Хлеб цельнозерновой — 1 шт', done: false }
            ], timerMin: 0, doneBy: 'Мама' },
            { id: 's_s2', text: 'Взять свежие овощи и зелень для салата', done: false, xpGiven: false, detail: 'Огурцы 500 г, помидоры 500 г, укроп и салат.', substeps: [], timerMin: 0, doneBy: '' },
            { id: 's_s3', text: 'Купить куриные бёдра (1 кг) и рис (500 г)', done: false, xpGiven: false, detail: 'Понадобятся для ужина на 4 порции.', substeps: [], timerMin: 0, doneBy: '' }
          ]
        },
        {
          id: 'q_cook',
          title: 'Куриные бёдра в маринаде с рисом (4 порции)',
          spaceId: 'personal',
          tier: 'medium',
          xpBonus: 70,
          rewardClaimed: false,
          deadline: 'Сегодня',
          createdAt: todayISO(),
          steps: [
            { id: 's_c1', text: 'Подготовить ингредиенты на 4 порции', done: true, xpGiven: true, detail: 'Соберите всё заранее на столе, чтобы не отвлекаться в процессе.', substeps: [
              { id: 'ss_c1', text: 'Куриные бёдра — 800 г', done: true },
              { id: 'ss_c2', text: 'Рис длиннозёрный — 300 г', done: true },
              { id: 'ss_c3', text: 'Соевый соус 3 ст. л., чеснок 3 зубчика, паприка', done: true }
            ], timerMin: 0, doneBy: 'Вы' },
            { id: 's_c2', text: 'Замариновать бёдра (30 мин)', done: false, xpGiven: false, detail: 'Смешайте соевый соус, чеснок, паприку и ложку масла. Запустите таймер на 30 минут.', substeps: [], timerMin: 30, doneBy: '' },
            { id: 's_c3', text: 'Варить рис под крышкой (15 мин)', done: false, xpGiven: false, detail: 'Промойте рис до прозрачной воды, залейте водой 1:1.5 и варите на слабом огне.', substeps: [], timerMin: 15, doneBy: '' },
            { id: 's_c4', text: 'Запечь курицу при 190°C (35 мин)', done: false, xpGiven: false, detail: 'За 5 минут до конца таймера проверьте румяную корочку.', substeps: [], timerMin: 35, doneBy: '' }
          ]
        }
      ],
      reminders: [
        { id: 'r_1', title: 'Защита прототипа «Хранитель»', date: todayISO(2), time: '14:00', warnDays: 3, spaceId: 'work', done: false, xpGiven: false },
        { id: 'r_2', title: 'Поздравить маму с Днём рождения', date: todayISO(5), time: '10:00', warnDays: 3, spaceId: 'family', done: false, xpGiven: false }
      ],
      notes: [
        {
          id: 'n_arch',
          title: 'Архитектура ИИ-памяти «Хранитель»',
          spaceId: 'work',
          summary: 'Двухконтурная система персональной памяти: семантический граф знаний, пошаговые квесты с таймерами, календарь и общие пространства с геймификацией XP.',
          tags: ['ИИ', 'Архитектура', 'Прототип'],
          createdAt: todayISO()
        }
      ],
      manualLinks: [
        { id: 'l_1', from: 'note:n_arch', to: 'quest:q_proto', label: 'основа проекта' }
      ],
      chat: [],
      history: []
    };
  }

  function sanitizeState(st) {
    var def = createDefaultState();
    if (!st || typeof st !== 'object') return def;

    if (!Array.isArray(st.spaces) || !st.spaces.length) st.spaces = def.spaces;
    st.spaces = st.spaces.filter(function (s) { return s && s.id && s.name; }).map(function (s) {
      return { id: String(s.id), name: String(s.name), icon: String(s.icon || '✨'), members: Array.isArray(s.members) && s.members.length ? s.members : ['Вы'] };
    });
    if (!st.spaces.length) st.spaces = def.spaces;

    if (!st.activeSpaceId || (st.activeSpaceId !== 'all' && !st.spaces.some(function (s) { return s.id === st.activeSpaceId; }))) {
      st.activeSpaceId = 'all';
    }

    st.quests = (Array.isArray(st.quests) ? st.quests : []).filter(function (q) { return q && typeof q === 'object'; }).map(function (q) {
      q.id = q.id || uid('q');
      q.title = String(q.title || 'Квест');
      q.spaceId = q.spaceId || 'personal';
      q.steps = (Array.isArray(q.steps) ? q.steps : []).filter(function (s) { return s && typeof s === 'object'; }).map(function (s) {
        s.id = s.id || uid('st');
        s.text = String(s.text || '');
        s.done = !!s.done;
        s.substeps = Array.isArray(s.substeps) ? s.substeps : [];
        s.timerMin = Number(s.timerMin || 0) || 0;
        return s;
      });
      return q;
    });

    st.reminders = (Array.isArray(st.reminders) ? st.reminders : []).filter(function (r) { return r && typeof r === 'object'; }).map(function (r) {
      r.id = r.id || uid('r');
      r.title = String(r.title || 'Событие');
      r.date = String(r.date || todayISO());
      r.time = String(r.time || '10:00');
      r.spaceId = r.spaceId || 'personal';
      return r;
    });

    st.notes = (Array.isArray(st.notes) ? st.notes : []).filter(function (n) { return n && typeof n === 'object'; }).map(function (n) {
      n.id = n.id || uid('n');
      n.title = String(n.title || 'Заметка');
      n.summary = String(n.summary || '');
      n.spaceId = n.spaceId || 'personal';
      n.tags = Array.isArray(n.tags) ? n.tags : [];
      return n;
    });

    st.manualLinks = (Array.isArray(st.manualLinks) ? st.manualLinks : []).filter(function (l) {
      return l && typeof l === 'object' && l.from && l.to;
    });

    st.chat = (Array.isArray(st.chat) ? st.chat : []).filter(function (m) {
      return m && typeof m === 'object' && typeof m.role === 'string';
    }).map(function (m) {
      m.id = m.id || uid('m');
      m.spaceId = m.spaceId || 'personal';
      if (m.role === 'bot') m.displayText = String(m.displayText || m.text || '');
      else m.text = String(m.text || m.displayText || '');
      if (m.files && !Array.isArray(m.files)) m.files = [];
      if (m.questions && !Array.isArray(m.questions)) m.questions = [];
      return m;
    });

    st.history = (Array.isArray(st.history) ? st.history : []).filter(function (h) {
      return h && typeof h === 'object';
    }).map(function (h) {
      h.id = h.id || uid('h');
      h.spaceId = h.spaceId || 'personal';
      h.query = String(h.query || '');
      h.reply = String(h.reply || '');
      return h;
    });

    return st;
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      var parsed = JSON.parse(raw);
      return sanitizeState(Object.assign(createDefaultState(), parsed));
    } catch (e) {
      return createDefaultState();
    }
  }

  function loadTimers() {
    try {
      var raw = localStorage.getItem(TIMERS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  var state = loadState();
  var timers = loadTimers();
  var activeTab = 'home';
  var renderers = {};

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function saveTimers() {
    try { localStorage.setItem(TIMERS_KEY, JSON.stringify(timers)); } catch (e) {}
  }

  /* ================= СИСТЕМА УРОВНЕЙ И XP ================= */
  function getRankTitle(lvl) {
    if (lvl >= 15) return 'Архитектор';
    if (lvl >= 10) return 'Хранитель знаний';
    if (lvl >= 6) return 'Страж';
    if (lvl >= 3) return 'Следопыт';
    return 'Новичок';
  }

  function getLevelInfo(totalXp) {
    var xp = Math.max(0, Math.floor(Number(totalXp) || 0));
    var lvl = 1;
    while (xp >= lvl * 100) {
      xp -= lvl * 100;
      lvl++;
    }
    var need = lvl * 100;
    var pct = Math.min(100, Math.round((xp / need) * 100));
    return { level: lvl, current: xp, need: need, pct: pct, rank: getRankTitle(lvl) };
  }

  function addXp(delta, reason) {
    if (!delta) return;
    var before = getLevelInfo(state.xp).level;
    state.xp = Math.max(0, (Number(state.xp) || 0) + delta);
    save();
    var after = getLevelInfo(state.xp);
    renderProfileAndXp();

    if (after.level > before) {
      toast('✨ Новый уровень ' + after.level + '! Звание: ' + after.rank, 'accent');
      playChime(true);
    } else if (delta > 0) {
      toast('+' + delta + ' XP' + (reason ? ' · ' + reason : ''), 'accent');
    }
  }

  function renderProfileAndXp() {
    var info = getLevelInfo(state.xp);
    var name = state.userName || 'Хранитель';
    var letter = name.trim().charAt(0).toUpperCase() || 'Х';

    if ($('sb-avatar')) $('sb-avatar').textContent = letter;
    if ($('sb-user-name')) $('sb-user-name').textContent = name;
    if ($('sb-user-rank')) $('sb-user-rank').textContent = info.rank;
    if ($('sb-lvl-num')) $('sb-lvl-num').textContent = info.level;
    if ($('sb-shield-num')) $('sb-shield-num').textContent = info.level;
    if ($('sb-xp-text')) $('sb-xp-text').textContent = info.current + ' / ' + info.need + ' XP';
    if ($('sb-xp-fill')) $('sb-xp-fill').style.width = info.pct + '%';
    if ($('sb-xp-spark')) {
      $('sb-xp-spark').style.left = info.pct + '%';
      $('sb-xp-spark').classList.toggle('is-hidden', info.pct <= 1 || info.pct >= 100);
    }

    if ($('m-lvl-num')) $('m-lvl-num').textContent = info.level;
    if ($('m-rank-name')) $('m-rank-name').textContent = info.rank;
    if ($('m-xp-text')) $('m-xp-text').textContent = info.current + ' / ' + info.need + ' XP';
    if ($('m-xp-fill')) $('m-xp-fill').style.width = info.pct + '%';
    if ($('m-xp-spark')) {
      $('m-xp-spark').style.left = info.pct + '%';
      $('m-xp-spark').classList.toggle('is-hidden', info.pct <= 1 || info.pct >= 100);
    }
  }

  /* ================= ВЫСОКОКОНТРАСТНАЯ ШКАЛА ================= */
  function renderEnergyBarHTML(done, total, opts) {
    opts = opts || {};
    var t = Math.max(0, Number(total) || 0);
    var d = Math.min(t, Math.max(0, Number(done) || 0));
    var pct = t > 0 ? Math.round((d / t) * 100) : 0;
    var notchesCount = t > 1 && t <= 12 ? t : 0;
    var notchesHtml = '';
    if (notchesCount) {
      for (var i = 0; i < notchesCount; i++) notchesHtml += '<span class="khr-energy-notch"></span>';
      notchesHtml = '<div class="khr-energy-notches">' + notchesHtml + '</div>';
    }
    var sparkCls = (pct <= 1 || pct >= 100) ? ' is-hidden' : '';
    var sizeCls = opts.small ? ' khr-energy-bar--sm' : '';
    var label = opts.hideLabel ? '' : '<span class="khr-energy-label">' + d + ' / ' + t + '</span>';

    return '<div class="khr-energy-wrap">' +
      '<div class="khr-energy-bar' + sizeCls + '" title="Выполнено ' + d + ' из ' + t + ' (' + pct + '%)">' +
        '<div class="khr-energy-fill-clip"><div class="khr-energy-fill" style="width:' + pct + '%"></div></div>' +
        notchesHtml +
        '<div class="khr-energy-spark' + sparkCls + '" style="left:' + pct + '%"></div>' +
      '</div>' +
      label +
    '</div>';
  }

  /* ================= ТОСТЫ И ЗВУК ================= */
  function toast(message, kind) {
    var host = $('khr-toast-host');
    if (!host) return;
    var el = document.createElement('div');
    el.className = 'khr-card px-4 py-2.5 text-xs sm:text-sm font-medium pointer-events-auto khr-anim-rise';
    el.style.borderColor = kind === 'danger' ? 'rgba(248,113,113,0.55)' : 'var(--border-strong)';
    el.style.boxShadow = '0 10px 30px rgba(0,0,0,0.45)';
    el.textContent = message;
    host.appendChild(el);
    setTimeout(function () {
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      el.style.transition = 'all 250ms ease';
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
    }, 3400);
  }

  function playChime(isLevelUp) {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      var ctx = new Ctx();
      var notes = isLevelUp ? [523.25, 659.25, 783.99] : [660, 880];
      notes.forEach(function (freq, idx) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + idx * 0.11 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + idx * 0.11 + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + idx * 0.11);
        osc.stop(ctx.currentTime + idx * 0.11 + 0.3);
      });
    } catch (e) {}
  }

  /* ================= ТЕМА ================= */
  function applyTheme(theme) {
    state.theme = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', state.theme);
    save();
    document.querySelectorAll('.theme-icon').forEach(function (el) {
      el.textContent = state.theme === 'dark' ? '☀️' : '🌙';
    });
    document.querySelectorAll('.theme-label').forEach(function (el) {
      el.textContent = state.theme === 'dark' ? 'Светлая' : 'Тёмная';
    });
    if (activeTab === 'graph' && renderers.graph) {
      try { renderers.graph(); } catch (e) {}
    }
  }

  function toggleTheme() {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  }

  /* ================= ПРОСТРАНСТВА ================= */
  function getSpace(spaceId) {
    if (!spaceId || spaceId === 'all') return { id: 'all', name: 'Все пространства', icon: '🌐', members: ['Вы'] };
    var found = state.spaces.find(function (s) { return s.id === spaceId; });
    return found || state.spaces[0] || { id: 'personal', name: 'Личное', icon: '👤', members: ['Вы'] };
  }

  function safeRun(name, fn) {
    if (typeof fn !== 'function') return;
    try { fn(); } catch (err) {
      console.error('Khr error in ' + name + ':', err);
      toast('Ошибка (' + name + '): ' + (err && err.message ? err.message : 'сбой'), 'danger');
    }
  }

  function setActiveSpace(spaceId) {
    state.activeSpaceId = spaceId || 'all';
    save();
    renderSpacesUI();
    updateBadges();
    safeRun(activeTab, renderers[activeTab]);
    if (activeTab !== 'home') safeRun('home', renderers.home);
    if (activeTab !== 'chat') safeRun('chat', renderers.chat);
  }

  function renderSpacesUI() {
    var active = getSpace(state.activeSpaceId);
    if ($('active-space-indicator')) {
      $('active-space-indicator').textContent = active.icon + ' ' + active.name;
    }

    var sb = $('sidebar-spaces');
    if (sb) {
      var items = [{ id: 'all', name: 'Все', icon: '🌐' }].concat(state.spaces);
      sb.innerHTML = items.map(function (sp) {
        var count = sp.id === 'all'
          ? state.quests.length
          : state.quests.filter(function (q) { return q.spaceId === sp.id; }).length;
        var cls = 'khr-space-btn' + (state.activeSpaceId === sp.id ? ' is-active' : '');
        return '<button type="button" data-pick-space="' + esc(sp.id) + '" class="' + cls + '">' +
          '<span class="flex items-center gap-2 truncate"><span>' + esc(sp.icon) + '</span><span class="truncate">' + esc(sp.name) + '</span></span>' +
          '<span class="text-[11px]" style="color:var(--ink-muted);">' + count + '</span>' +
        '</button>';
      }).join('');
    }

    var pills = $('quests-space-pills');
    if (pills) {
      var pItems = [{ id: 'all', name: 'Все', icon: '🌐' }].concat(state.spaces);
      pills.innerHTML = pItems.map(function (sp) {
        var isAct = state.activeSpaceId === sp.id;
        var style = isAct
          ? 'background:var(--pill-active-bg);border-color:var(--border-strong);color:var(--ink);box-shadow:0 0 14px var(--accent-glow);'
          : 'background:var(--bg-surface);border-color:var(--border);color:var(--ink-soft);';
        return '<button type="button" data-pick-space="' + esc(sp.id) + '" class="px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 border transition" style="' + style + '">' +
          esc(sp.icon) + ' ' + esc(sp.name) +
        '</button>';
      }).join('');
    }

    var optsHtml = state.spaces.map(function (sp) {
      return '<option value="' + esc(sp.id) + '">' + esc(sp.icon) + ' ' + esc(sp.name) + '</option>';
    }).join('');
    ['chat-target-space', 'sel-ev-space', 'sel-q-space', 'sel-n-space'].forEach(function (id) {
      var sel = $(id);
      if (!sel) return;
      var prev = sel.value;
      sel.innerHTML = optsHtml;
      if (state.activeSpaceId !== 'all' && state.spaces.some(function (s) { return s.id === state.activeSpaceId; })) {
        sel.value = state.activeSpaceId;
      } else if (prev && state.spaces.some(function (s) { return s.id === prev; })) {
        sel.value = prev;
      }
    });

    renderSpacesModalList();
  }

  function renderSpacesModalList() {
    var box = $('spaces-modal-list');
    if (!box) return;
    box.innerHTML = state.spaces.map(function (sp) {
      var qCount = state.quests.filter(function (q) { return q.spaceId === sp.id; }).length;
      var isAct = state.activeSpaceId === sp.id;
      var membersHtml = (sp.members || ['Вы']).map(function (m) {
        return '<span class="khr-pill !py-0.5 !px-2 text-[11px]">' + esc(m) + '</span>';
      }).join('');
      var canDel = sp.id !== 'personal';
      return '<div class="p-3.5 rounded-2xl flex flex-col gap-2.5" style="background:var(--bg-input);border:1px solid ' + (isAct ? 'var(--border-strong)' : 'var(--border)') + ';">' +
        '<div class="flex flex-wrap items-center justify-between gap-2">' +
          '<div class="flex items-center gap-2 font-semibold text-sm">' +
            '<span class="text-base">' + esc(sp.icon) + '</span>' +
            '<span>' + esc(sp.name) + '</span>' +
            '<span class="text-xs font-normal" style="color:var(--ink-muted);">(' + qCount + ' квест.)</span>' +
          '</div>' +
          '<div class="flex flex-wrap items-center gap-1.5">' +
            '<button type="button" data-sp-open="' + esc(sp.id) + '" class="khr-btn !py-1 !px-2.5 text-xs">' + (isAct ? 'Активно ✓' : 'Открыть') + '</button>' +
            '<button type="button" data-sp-edit="' + esc(sp.id) + '" class="khr-btn !py-1 !px-2.5 text-xs">✎ Изменить</button>' +
            '<button type="button" data-sp-share="' + esc(sp.id) + '" class="khr-btn !py-1 !px-2.5 text-xs">🔗 Ссылка</button>' +
            (canDel ? '<button type="button" data-sp-del="' + esc(sp.id) + '" class="khr-btn khr-btn-danger !py-1 !px-2 text-xs" title="Удалить">🗑</button>' : '') +
          '</div>' +
        '</div>' +
        '<div class="flex flex-wrap items-center gap-1.5 text-xs"><span style="color:var(--ink-muted);">Участники:</span>' + membersHtml + '</div>' +
      '</div>';
    }).join('');
  }

  /* ================= ЖИВЫЕ ТАЙМЕРЫ ================= */
  function ensureTimerBarHost() {
    var existing = $('khr-timers-bar');
    if (existing) return existing;
    var main = document.querySelector('.khr-main');
    if (!main) return null;
    var bar = document.createElement('div');
    bar.id = 'khr-timers-bar';
    bar.className = 'hidden w-full max-w-5xl mx-auto mb-5 flex flex-wrap gap-2.5';
    var topbar = main.querySelector('.khr-desktop-topbar');
    if (topbar && topbar.nextSibling) main.insertBefore(bar, topbar.nextSibling);
    else main.prepend(bar);
    return bar;
  }

  function startTimer(label, minutes, questId, stepId) {
    var totalSec = Math.max(60, Math.round(minutes * 60));
    var existing = timers.find(function (t) { return t.stepId && t.stepId === stepId; });
    if (existing) {
      existing.paused = false;
      existing.endAt = Date.now() + existing.remSec * 1000;
      saveTimers();
      renderTimersBar();
      toast('⏱ Таймер продолжен: ' + label);
      return;
    }
    timers.push({
      id: uid('tmr'),
      label: label,
      questId: questId || '',
      stepId: stepId || '',
      totalSec: totalSec,
      remSec: totalSec,
      endAt: Date.now() + totalSec * 1000,
      paused: false,
      warned: false,
      finished: false
    });
    saveTimers();
    renderTimersBar();
    toast('⏱ Таймер запущен на ' + minutes + ' мин: ' + label);
  }

  function tickTimers() {
    var changed = false;
    var now = Date.now();
    timers.forEach(function (t) {
      if (t.paused || t.finished) return;
      var rem = Math.max(0, Math.ceil((t.endAt - now) / 1000));
      if (rem !== t.remSec) { t.remSec = rem; changed = true; }
      if (!t.warned && t.totalSec >= 600 && rem <= 300 && rem > 0) {
        t.warned = true; changed = true;
        toast('⚠️ Осталось 5 мин: ' + t.label);
        playChime(false);
        sendSysNotification('Хранитель — Скоро готово', 'Осталось 5 минут: ' + t.label);
      }
      if (rem <= 0 && !t.finished) {
        t.finished = true; t.paused = true; changed = true;
        toast('🔔 Таймер завершён: ' + t.label);
        playChime(true);
        sendSysNotification('Хранитель — Время вышло!', t.label);
      }
    });
    if (changed) { saveTimers(); renderTimersBar(); }
  }

  function renderTimersBar() {
    var bar = ensureTimerBarHost();
    if (!bar) return;
    bar.classList.toggle('hidden', timers.length === 0);
    if (!timers.length) { bar.innerHTML = ''; return; }
    bar.innerHTML = timers.map(function (t) {
      var statusIcon = t.finished ? '🔔' : t.paused ? '⏸' : '⏱';
      var borderStyle = t.finished ? 'border-color:var(--accent-bright);box-shadow:0 0 18px var(--accent-glow);' : '';
      return '<div class="khr-card px-3.5 py-2 flex items-center gap-3 text-xs" style="' + borderStyle + '">' +
        '<span>' + statusIcon + ' <b>' + esc(t.label) + '</b></span>' +
        '<span class="font-mono font-bold text-sm" style="color:var(--accent-light);">' + (t.finished ? 'ГОТОВО!' : fmtSec(t.remSec)) + '</span>' +
        '<div class="flex items-center gap-1">' +
          (!t.finished ? '<button type="button" data-tmr-toggle="' + t.id + '" class="khr-btn !py-1 !px-2 text-[11px]">' + (t.paused ? '▶' : '⏸') + '</button>' : '') +
          '<button type="button" data-tmr-reset="' + t.id + '" class="khr-btn !py-1 !px-2 text-[11px]" title="Сбросить">↺</button>' +
          '<button type="button" data-tmr-del="' + t.id + '" class="khr-btn khr-btn-danger !py-1 !px-2 text-[11px]" title="Закрыть">✕</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function sendSysNotification(title, body) {
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title, { body: body });
      }
    } catch (e) {}
  }

  /* ================= ЧТЕНИЕ ФАЙЛОВ ================= */
  async function readSingleFile(file) {
    var ext = (file.name.split('.').pop() || '').toLowerCase();
    try {
      if (ext === 'docx' && window.mammoth) {
        var buf = await file.arrayBuffer();
        var res = await window.mammoth.extractRawText({ arrayBuffer: buf });
        return { name: file.name, text: (res.value || '').slice(0, 12000) };
      }
      if (ext === 'pdf' && window.pdfjsLib) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        var pBuf = await file.arrayBuffer();
        var pdf = await window.pdfjsLib.getDocument({ data: pBuf }).promise;
        var out = [];
        var maxPages = Math.min(pdf.numPages, 12);
        for (var i = 1; i <= maxPages; i++) {
          var page = await pdf.getPage(i);
          var tc = await page.getTextContent();
          out.push(tc.items.map(function (it) { return it.str; }).join(' '));
        }
        return { name: file.name, text: out.join('\n').slice(0, 12000) };
      }
      var txt = await file.text();
      return { name: file.name, text: txt.slice(0, 12000) };
    } catch (e) {
      return { name: file.name, text: '[Не удалось извлечь текст из ' + file.name + ']' };
    }
  }

  /* ================= НАВИГАЦИЯ, БЕЙДЖИ И МОДАЛКИ ================= */
  var SUBTITLES = {
    home: 'ГЛАВНАЯ / ОБЗОР',
    chat: 'ГЛАВНЫЙ ИНТЕРФЕЙС / ЧАТ',
    quests: 'ГЛАВНЫЙ ИНТЕРФЕЙС / КВЕСТЫ',
    calendar: 'ГЛАВНЫЙ ИНТЕРФЕЙС / КАЛЕНДАРЬ И НАПОМИНАНИЯ',
    knowledge: 'ГЛАВНЫЙ ИНТЕРФЕЙС / БАЗА ЗНАНИЙ',
    graph: 'БАЗА ЗНАНИЙ И ГРАФ СВЯЗЕЙ',
    history: 'ЖУРНАЛ / ИСТОРИЯ ЗАПРОСОВ'
  };

  function updateBadges() {
    var inSp = function (spId) {
      return !state.activeSpaceId || state.activeSpaceId === 'all' || (spId || 'personal') === state.activeSpaceId;
    };
    var quests = Array.isArray(state.quests) ? state.quests : [];
    var reminders = Array.isArray(state.reminders) ? state.reminders : [];
    var notes = Array.isArray(state.notes) ? state.notes : [];
    var chat = Array.isArray(state.chat) ? state.chat : [];
    var history = Array.isArray(state.history) ? state.history : [];

    var activeQuests = quests.filter(function (q) {
      var st = Array.isArray(q.steps) ? q.steps : [];
      return inSp(q.spaceId) && !(st.length && st.every(function (s) { return s.done; }));
    }).length;
    var activeRem = reminders.filter(function (r) { return inSp(r.spaceId) && !r.done; }).length;
    var scopedNotes = notes.filter(function (n) { return inSp(n.spaceId); }).length;
    var scopedQuestsAll = quests.filter(function (q) { return inSp(q.spaceId); }).length;
    var scopedChatCount = chat.filter(function (m) { return inSp(m.spaceId); }).length;
    var scopedHistCount = history.filter(function (h) { return inSp(h.spaceId); }).length;

    if ($('badge-chat')) $('badge-chat').textContent = scopedChatCount;
    if ($('badge-quests')) $('badge-quests').textContent = activeQuests;
    if ($('badge-calendar')) $('badge-calendar').textContent = activeRem;
    if ($('badge-knowledge')) $('badge-knowledge').textContent = scopedNotes;
    if ($('badge-graph')) $('badge-graph').textContent = scopedNotes + scopedQuestsAll;
    if ($('badge-history')) $('badge-history').textContent = scopedHistCount;

    if ($('ai-status-label')) {
      $('ai-status-label').textContent = state.aiMode === 'groq' ? 'Groq ИИ' : 'Демо-режим';
    }
  }

  function go(tab) {
    if (!SUBTITLES[tab]) tab = 'home';
    activeTab = tab;
    Object.keys(SUBTITLES).forEach(function (k) {
      var sec = $('view-' + k);
      if (sec) sec.classList.toggle('hidden', k !== tab);
    });
    document.querySelectorAll('[data-nav]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.nav === tab);
    });
    if ($('page-subtitle')) $('page-subtitle').textContent = SUBTITLES[tab];
    safeRun('updateBadges', updateBadges);
    safeRun(tab, renderers[tab]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openModal(id) {
    var m = $(id);
    if (m) m.classList.add('is-open');
  }

  function closeAllModals() {
    document.querySelectorAll('.khr-modal-backdrop.is-open').forEach(function (m) {
      m.classList.remove('is-open');
    });
  }

  function openProfileModal() {
    var info = getLevelInfo(state.xp);
    var name = state.userName || 'Хранитель';
    if ($('prof-avatar')) $('prof-avatar').textContent = name.trim().charAt(0).toUpperCase() || 'Х';
    if ($('prof-lvl-title')) $('prof-lvl-title').textContent = 'Уровень ' + info.level + ' · ' + info.rank;
    if ($('prof-xp-sub')) $('prof-xp-sub').textContent = info.current + ' / ' + info.need + ' XP (всего ' + state.xp + ' XP)';
    if ($('prof-xp-bar')) $('prof-xp-bar').innerHTML = renderEnergyBarHTML(info.current, info.need, { small: true, hideLabel: true });
    if ($('inp-prof-name')) $('inp-prof-name').value = name;

    var doneQuests = state.quests.filter(function (q) { return q.steps.length && q.steps.every(function (s) { return s.done; }); }).length;
    var doneSteps = state.quests.reduce(function (acc, q) { return acc + q.steps.filter(function (s) { return s.done; }).length; }, 0);
    if ($('prof-stats')) {
      $('prof-stats').innerHTML =
        '<div><div class="text-base font-bold">' + doneQuests + '</div><div class="text-[11px]" style="color:var(--ink-muted);">Квестов</div></div>' +
        '<div><div class="text-base font-bold">' + doneSteps + '</div><div class="text-[11px]" style="color:var(--ink-muted);">Шагов</div></div>' +
        '<div><div class="text-base font-bold">' + state.notes.length + '</div><div class="text-[11px]" style="color:var(--ink-muted);">Заметок</div></div>';
    }

    var ranks = [
      { min: 1, name: 'Новичок (1–2)' },
      { min: 3, name: 'Следопыт (3–5)' },
      { min: 6, name: 'Страж (6–9)' },
      { min: 10, name: 'Хранитель (10–14)' },
      { min: 15, name: 'Архитектор (15+)' }
    ];
    if ($('prof-ranks-list')) {
      $('prof-ranks-list').innerHTML = ranks.map(function (r) {
        var unlocked = info.level >= r.min;
        var st = unlocked ? 'border-color:var(--border-strong);color:var(--accent-light);' : 'opacity:0.45;';
        return '<span class="khr-pill !py-0.5 text-[11px]" style="' + st + '">' + (unlocked ? '✓ ' : '') + r.name + '</span>';
      }).join('');
    }
    openModal('modal-profile');
  }

  /* ================= ИНИЦИАЛИЗАЦИЯ СОБЫТИЙ ЯДРА ================= */
  function initCoreEvents() {
    document.addEventListener('click', function (e) {
      var navBtn = e.target.closest('[data-nav]');
      if (navBtn) {
        if (navBtn.hasAttribute('data-close-modal')) closeAllModals();
        go(navBtn.dataset.nav);
        return;
      }
      if (e.target.closest('[data-theme-toggle]')) { toggleTheme(); return; }
      if (e.target.closest('[data-close-modal]')) { closeAllModals(); return; }
      if (e.target.classList && e.target.classList.contains('khr-modal-backdrop')) { closeAllModals(); return; }

      if (e.target.closest('[data-open-profile]')) { closeAllModals(); openProfileModal(); return; }
      if (e.target.closest('[data-open-ai]')) {
        closeAllModals();
        if ($('sel-ai-mode')) $('sel-ai-mode').value = state.aiMode || 'groq';
        if ($('ai-test-result')) $('ai-test-result').textContent = 'Нажмите, чтобы проверить сервер Groq';
        openModal('modal-ai');
        return;
      }
      if (e.target.closest('[data-open-settings]')) { closeAllModals(); openModal('modal-settings'); return; }

      var pickSp = e.target.closest('[data-pick-space]');
      if (pickSp) { setActiveSpace(pickSp.dataset.pickSpace); return; }

      var tToggle = e.target.closest('[data-tmr-toggle]');
      if (tToggle) {
        var t = timers.find(function (x) { return x.id === tToggle.dataset.tmrToggle; });
        if (t) {
          if (t.paused) { t.paused = false; t.endAt = Date.now() + t.remSec * 1000; }
          else { t.remSec = Math.max(0, Math.ceil((t.endAt - Date.now()) / 1000)); t.paused = true; }
          saveTimers(); renderTimersBar();
        }
        return;
      }
      var tReset = e.target.closest('[data-tmr-reset]');
      if (tReset) {
        var tr = timers.find(function (x) { return x.id === tReset.dataset.tmrReset; });
        if (tr) { tr.remSec = tr.totalSec; tr.paused = true; tr.finished = false; tr.warned = false; saveTimers(); renderTimersBar(); }
        return;
      }
      var tDel = e.target.closest('[data-tmr-del]');
      if (tDel) {
        timers = timers.filter(function (x) { return x.id !== tDel.dataset.tmrDel; });
        saveTimers(); renderTimersBar();
        return;
      }

      var spOpen = e.target.closest('[data-sp-open]');
      if (spOpen) { setActiveSpace(spOpen.dataset.spOpen); closeAllModals(); return; }

      var spEdit = e.target.closest('[data-sp-edit]');
      if (spEdit) {
        var sp = state.spaces.find(function (x) { return x.id === spEdit.dataset.spEdit; });
        if (sp) {
          $('inp-space-edit-id').value = sp.id;
          $('sel-space-icon').value = sp.icon;
          $('inp-space-name').value = sp.name;
          $('inp-space-members').value = (sp.members || ['Вы']).join(', ');
          $('space-form-title').textContent = '✎ Редактировать пространство';
          $('btn-space-cancel-edit').classList.remove('hidden');
        }
        return;
      }

      var spShare = e.target.closest('[data-sp-share]');
      if (spShare) {
        var s = getSpace(spShare.dataset.spShare);
        var url = location.origin + location.pathname + '#space=' + encodeURIComponent(s.id);
        if (navigator.clipboard) navigator.clipboard.writeText(url).catch(function () {});
        toast('🔗 Ссылка на «' + s.name + '» скопирована');
        return;
      }

      var spDel = e.target.closest('[data-sp-del]');
      if (spDel) {
        var delId = spDel.dataset.spDel;
        if (!confirm('Удалить пространство? Его квесты перенесутся в «Личное».')) return;
        state.quests.forEach(function (q) { if (q.spaceId === delId) q.spaceId = 'personal'; });
        state.notes.forEach(function (n) { if (n.spaceId === delId) n.spaceId = 'personal'; });
        state.spaces = state.spaces.filter(function (x) { return x.id !== delId; });
        if (state.activeSpaceId === delId) state.activeSpaceId = 'all';
        save(); renderSpacesUI();
        safeRun(activeTab, renderers[activeTab]);
        toast('Пространство удалено');
      }
    });

    if ($('btn-open-spaces')) $('btn-open-spaces').onclick = function () { openModal('modal-spaces'); };
    if ($('btn-mobile-more')) $('btn-mobile-more').onclick = function () { openModal('modal-more'); };
    if ($('btn-mobile-lvl')) $('btn-mobile-lvl').onclick = openProfileModal;
    if ($('btn-more-spaces')) $('btn-more-spaces').onclick = function () { closeAllModals(); openModal('modal-spaces'); };
    if ($('btn-space-cancel-edit')) $('btn-space-cancel-edit').onclick = resetSpaceForm;

    if ($('form-new-space')) {
      $('form-new-space').onsubmit = function (e) {
        e.preventDefault();
        var editId = $('inp-space-edit-id').value.trim();
        var icon = $('sel-space-icon').value || '✨';
        var name = $('inp-space-name').value.trim();
        if (!name) return;
        var members = $('inp-space-members').value.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
        if (!members.length) members = ['Вы'];

        if (editId) {
          var sp = state.spaces.find(function (x) { return x.id === editId; });
          if (sp) { sp.icon = icon; sp.name = name; sp.members = members; }
          toast('Пространство «' + name + '» обновлено');
        } else {
          state.spaces.push({ id: uid('sp'), name: name, icon: icon, members: members });
          toast('Создано пространство ' + icon + ' ' + name);
        }
        save(); resetSpaceForm(); renderSpacesUI();
        safeRun(activeTab, renderers[activeTab]);
      };
    }

    if ($('form-profile')) {
      $('form-profile').onsubmit = function (e) {
        e.preventDefault();
        state.userName = $('inp-prof-name').value.trim() || 'Хранитель';
        save(); renderProfileAndXp(); closeAllModals();
        toast('Профиль обновлён ✓');
      };
    }

    if ($('form-ai')) {
      $('form-ai').onsubmit = function (e) {
        e.preventDefault();
        state.aiMode = $('sel-ai-mode').value === 'demo' ? 'demo' : 'groq';
        save(); updateBadges(); closeAllModals();
        toast(state.aiMode === 'groq' ? '🤖 Включён Groq ИИ' : '✨ Включён автономный Демо-режим');
      };
    }

    if ($('btn-test-ai')) {
      $('btn-test-ai').onclick = async function () {
        var out = $('ai-test-result');
        if (out) out.textContent = 'Проверяю /api/chat…';
        try {
          var res = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ max_tokens: 16, messages: [{ role: 'user', content: 'Ответь одним словом: ОК' }] })
          });
          if (out) out.textContent = res.ok ? '✅ Groq ИИ отвечает стабильно' : ('⚠️ Сервер вернул HTTP ' + res.status);
        } catch (err) {
          if (out) out.textContent = '❌ Нет связи с /api/chat (переключитесь на Демо)';
        }
      };
    }

    if ($('btn-set-notif')) {
      $('btn-set-notif').onclick = function () {
        if (!('Notification' in window)) return toast('Браузер не поддерживает уведомления', 'danger');
        Notification.requestPermission().then(function (p) {
          toast(p === 'granted' ? '🔔 Уведомления включены!' : 'Уведомления отклонены');
        });
      };
    }

    if ($('btn-export-backup')) {
      $('btn-export-backup').onclick = function () {
        var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'hranitel-backup-' + todayISO() + '.json';
        a.click();
        URL.revokeObjectURL(a.href);
        toast('💾 Резервная копия сохранена');
      };
    }

    if ($('btn-reset-demo')) {
      $('btn-reset-demo').onclick = function () {
        if (!confirm('Сбросить все квесты, заметки, календарь и XP к стартовым данным?')) return;
        Object.assign(state, createDefaultState());
        timers = [];
        save(); saveTimers();
        applyTheme(state.theme);
        renderProfileAndXp();
        renderSpacesUI();
        renderTimersBar();
        updateBadges();
        go('home');
        closeAllModals();
        toast('Стартовые данные восстановлены');
      };
    }

    if (location.hash && location.hash.indexOf('#space=') === 0) {
      var target = decodeURIComponent(location.hash.slice(7));
      if (state.spaces.some(function (s) { return s.id === target; })) {
        state.activeSpaceId = target;
      }
    }
  }

  function resetSpaceForm() {
    if ($('inp-space-edit-id')) $('inp-space-edit-id').value = '';
    if ($('inp-space-name')) $('inp-space-name').value = '';
    if ($('inp-space-members')) $('inp-space-members').value = '';
    if ($('space-form-title')) $('space-form-title').textContent = '+ Создать новое пространство';
    if ($('btn-space-cancel-edit')) $('btn-space-cancel-edit').classList.add('hidden');
  }

  /* ================= ПУБЛИЧНЫЙ API ЯДРА ================= */
  window.Khr = {
    $: $,
    esc: esc,
    uid: uid,
    todayISO: todayISO,
    daysDiff: daysDiff,
    fmtDateShort: fmtDateShort,
    parseTimerMinutes: parseTimerMinutes,
    get state() { return state; },
    save: save,
    addXp: addXp,
    getLevelInfo: getLevelInfo,
    renderProfileAndXp: renderProfileAndXp,
    renderEnergyBarHTML: renderEnergyBarHTML,
    toast: toast,
    getSpace: getSpace,
    setActiveSpace: setActiveSpace,
    renderSpacesUI: renderSpacesUI,
    startTimer: startTimer,
    readSingleFile: readSingleFile,
    updateBadges: updateBadges,
    go: go,
    getActiveTab: function () { return activeTab; },
    openModal: openModal,
    closeAllModals: closeAllModals,
    registerRenderer: function (name, fn) { renderers[name] = fn; },
    refreshAll: function () {
      renderProfileAndXp();
      renderSpacesUI();
      updateBadges();
      safeRun(activeTab, renderers[activeTab]);
      if (activeTab !== 'home') safeRun('home', renderers.home);
    }
  };

  document.addEventListener('DOMContentLoaded', function () {
    initCoreEvents();
    applyTheme(state.theme);
    renderProfileAndXp();
    renderSpacesUI();
    renderTimersBar();
    updateBadges();
    setInterval(tickTimers, 1000);
    setTimeout(tickTimers, 120);
  });
})();
