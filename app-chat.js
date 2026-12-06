/* =========================================================
   ХРАНИТЕЛЬ — Главная, Раздельные Чаты по пространствам,
   ИИ (Groq + Демо), Календарь из чата и История (app-chat.js)
   ========================================================= */
(function () {
  'use strict';

  var K = window.Khr;
  if (!K) return;
  var $= K.$;
  var esc = K.esc;

  var attachedFiles = [];
  var isBusy = false;
  var stepContext = null;

  function nowLabel() {
    var d = new Date();
    var p = function (n) { return n < 10 ? '0' + n : '' + n; };
    return d.toLocaleDateString('ru-RU') + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function inActiveSpace(spaceId) {
    return !K.state.activeSpaceId || K.state.activeSpaceId === 'all' || (spaceId || 'personal') === K.state.activeSpaceId;
  }

  function getWriteSpaceId() {
    if (K.state.activeSpaceId && K.state.activeSpaceId !== 'all') return K.state.activeSpaceId;
    if ($('chat-target-space') && $('chat-target-space').value) return $('chat-target-space').value;
    return 'personal';
  }

  function getScopedMessages() {
    if (!Array.isArray(K.state.chat)) K.state.chat = [];
    var clean = K.state.chat.filter(function (m) {
      return m && typeof m === 'object' && typeof m.role === 'string';
    });
    if (clean.length !== K.state.chat.length) {
      K.state.chat = clean;
      K.save();
    }
    if (!K.state.activeSpaceId || K.state.activeSpaceId === 'all') return clean;
    return clean.filter(function (m) {
      return (m.spaceId || 'personal') === K.state.activeSpaceId;
    });
  }

  function normSubsteps(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.map(function (item) {
      var txt = typeof item === 'string' ? item : (item && (item.text || item.title) || '');
      txt = String(txt).replace(/\*\*/g, '').trim();
      return txt ? { id: K.uid('ss'), text: txt, done: !!(item && item.done) } : null;
    }).filter(Boolean);
  }

  function normSteps(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.map(function (item) {
      if (typeof item === 'string') {
        var t = item.replace(/\*\*/g, '').trim();
        if (!t) return null;
        return {
          id: K.uid('st'), text: t, done: false, xpGiven: false,
          detail: '', substeps: [], timerMin: K.parseTimerMinutes(t), doneBy: ''
        };
      }
      if (item && typeof item === 'object') {
        var tx = String(item.text || item.title || '').replace(/\*\*/g, '').trim();
        if (!tx) return null;
        var tMin = Number(item.timerMin || item.minutes || 0) || K.parseTimerMinutes(tx);
        return {
          id: K.uid('st'),
          text: tx,
          done: !!item.done,
          xpGiven: false,
          detail: String(item.details || item.detail || '').replace(/\*\*/g, '').trim(),
          substeps: normSubsteps(item.substeps || item.items),
          timerMin: tMin,
          doneBy: ''
        };
      }
      return null;
    }).filter(Boolean);
  }

  function inferSpaceId(hintText, fallbackId) {
    if (K.state.activeSpaceId && K.state.activeSpaceId !== 'all') return K.state.activeSpaceId;
    if (fallbackId) return fallbackId;
    var s = String(hintText || '').toLowerCase();
    var spaces = K.state.spaces || [];
    var findBy = function (id, rx) {
      return spaces.find(function (sp) { return sp.id === id || rx.test(sp.name.toLowerCase()); });
    };
    if (/уч[её]б|экзамен|сесси|лекц|конспект|вуз|диплом/.test(s)) {
      var stSp = findBy('study', /уч[её]б/);
      if (stSp) return stSp.id;
    }
    if (/работ|проект|стартап|клиент|пилот|презентац|mvp|код/.test(s)) {
      var wkSp = findBy('work', /работ|проект/);
      if (wkSp) return wkSp.id;
    }
    if (/семь|мам|пап|продукт|покупк|магазин|дом/.test(s)) {
      var fmSp = findBy('family', /семь|дом/);
      if (fmSp) return fmSp.id;
    }
    return 'personal';
  }

  function tierByStepsCount(count) {
    if (count >= 5) return { tier: 'hard', xpBonus: 120 };
    if (count >= 3) return { tier: 'medium', xpBonus: 70 };
    return { tier: 'easy', xpBonus: 30 };
  }

  /* =========================================================
     1. ГЛАВНАЯ СТРАНИЦА
     ========================================================= */
  function renderHome() {
    var activeQuests = (K.state.quests || []).filter(function (q) {
      var notDone = !(q.steps.length && q.steps.every(function (s) { return s.done; }));
      return notDone && inActiveSpace(q.spaceId);
    });

    var topBox = $('home-top-quests');
    if (topBox) {
      var top = activeQuests.slice(0, 3);
      if (!top.length) {
        topBox.innerHTML = '<div class="md:col-span-3 khr-card p-6 text-center text-xs sm:text-sm" style="color:var(--ink-muted);">В этом пространстве нет активных квестов — напишите цель в строку ниже!</div>';
      } else {
        topBox.innerHTML = top.map(function (q) {
          var sp = K.getSpace(q.spaceId);
          var done = q.steps.filter(function (s) { return s.done; }).length;
          var total = q.steps.length;
          var nextStep = q.steps.find(function (s) { return !s.done; });
          return '<button type="button" data-open-quest="' + esc(q.id) + '" class="khr-card khr-card-hover p-4 text-left flex flex-col justify-between gap-3">' +
            '<div>' +
              '<div class="text-sm sm:text-[15px] font-bold leading-snug line-clamp-2">' +
                '<span class="mr-1.5">' + esc(sp.icon) + '</span>' + esc(q.title) +
              '</div>' +
              (nextStep ? '<div class="text-xs mt-1.5 truncate" style="color:var(--ink-muted);">→ ' + esc(nextStep.text) + '</div>' : '') +
            '</div>' +
            K.renderEnergyBarHTML(done, total, { small: true }) +
            '<div class="flex items-center justify-between gap-2 pt-0.5">' +
              '<span class="khr-xp-pill">+' + (q.xpBonus || 70) + ' XP</span>' +
              '<span class="text-[11px] truncate" style="color:var(--ink-muted);">' + esc(sp.name) + (q.deadline ? ' · ' + esc(q.deadline) : '') + '</span>' +
            '</div>' +
          '</button>';
        }).join('');
      }
    }

    var evBox = $('home-upcoming-events');
    if (evBox) {
      var upcoming = (K.state.reminders || [])
        .filter(function (r) { return !r.done && inActiveSpace(r.spaceId); })
        .sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); })
        .slice(0, 3);

      if (!upcoming.length) {
        evBox.innerHTML = '<div class="text-xs py-4 text-center" style="color:var(--ink-muted);">Ближайших напоминаний нет. Добавьте дату в Календаре или напишите в чат.</div>';
      } else {
        evBox.innerHTML = upcoming.map(function (r) {
          var sp = K.getSpace(r.spaceId);
          var diff = K.daysDiff(r.date);
          var rel = diff < 0 ? 'Просрочено' : diff === 0 ? 'Сегодня' : diff === 1 ? 'Завтра' : ('Через ' + diff + ' дн.');
          return '<div class="flex items-center justify-between gap-2.5 p-2.5 rounded-xl" style="background:var(--bg-input);border:1px solid var(--border-subtle);">' +
            '<div class="flex items-center gap-2.5 min-w-0 flex-1">' +
              '<input type="checkbox" class="khr-check !w-4 !h-4 !min-w-[16px] shrink-0" data-home-rem="' + esc(r.id) + '" title="Отметить выполненным">' +
              '<button type="button" data-nav="calendar" class="min-w-0 flex-1 text-left hover:opacity-85 transition">' +
                '<div class="text-xs sm:text-sm font-medium truncate">' + esc(sp.icon + ' ' + r.title) + '</div>' +
                '<div class="text-[11px]" style="color:var(--ink-muted);">' + esc(rel + ' · ' + K.fmtDateShort(r.date) + (r.time ? ' · ' + r.time : '')) + '</div>' +
              '</button>' +
            '</div>' +
            '<span class="khr-xp-pill shrink-0">+15 XP</span>' +
          '</div>';
        }).join('');
      }
    }

    var pulseBox = $('home-pulse-stats');
    if (pulseBox) {
      var scopedQuests = (K.state.quests || []).filter(function (q) { return inActiveSpace(q.spaceId); });
      var totalS = 0, doneS = 0;
      scopedQuests.forEach(function (q) { q.steps.forEach(function (s) { totalS++; if (s.done) doneS++; }); });
      var pct = totalS ? Math.round((doneS / totalS) * 100) : 0;
      var notesCnt = (K.state.notes || []).filter(function (n) { return inActiveSpace(n.spaceId); }).length;

      pulseBox.innerHTML =
        '<div class="p-2.5 rounded-xl" style="background:var(--bg-input);border:1px solid var(--border-subtle);">' +
          '<div class="text-lg font-bold">' + activeQuests.length + '</div>' +
          '<div class="text-[11px]" style="color:var(--ink-muted);">Квестов</div>' +
        '</div>' +
        '<div class="p-2.5 rounded-xl" style="background:var(--bg-input);border:1px solid var(--border-subtle);">' +
          '<div class="text-lg font-bold" style="color:var(--accent-light);">' + pct + '%</div>' +
          '<div class="text-[11px]" style="color:var(--ink-muted);">Шагов</div>' +
        '</div>' +
        '<div class="p-2.5 rounded-xl" style="background:var(--bg-input);border:1px solid var(--border-subtle);">' +
          '<div class="text-lg font-bold">' + notesCnt + '</div>' +
          '<div class="text-[11px]" style="color:var(--ink-muted);">Заметок</div>' +
        '</div>';
    }

    if ($('home-chat-space-hint')) {
      var activeSp = K.getSpace(K.state.activeSpaceId);
      $('home-chat-space-hint').textContent = 'Откроется в Чате · ' + activeSp.icon + ' ' + activeSp.name;
    }
  }

  /* =========================================================
     2. КОМПАКТНАЯ ПОЛОСКА КВЕСТОВ СВЕРХУ В ЧАТЕ И ФАЙЛЫ
     ========================================================= */
  function renderChatMiniQuests() {
    var wrap = $('chat-mini-quests-wrap');
    if (!wrap) return;
    var active = (K.state.quests || []).filter(function (q) {
      return !(q.steps.length && q.steps.every(function (s) { return s.done; })) && inActiveSpace(q.spaceId);
    }).slice(0, 5);

    if (!active.length) {
      wrap.classList.add('hidden');
      wrap.innerHTML = '';
      return;
    }
    wrap.classList.remove('hidden');
    wrap.innerHTML = '<span class="text-[11px] font-semibold uppercase tracking-wider shrink-0 mr-1" style="color:var(--ink-muted);">Квесты:</span>' +
      active.map(function (q) {
        var sp = K.getSpace(q.spaceId);
        var d = q.steps.filter(function (s) { return s.done; }).length;
        var t = q.steps.length;
        return '<button type="button" data-open-quest="' + esc(q.id) + '" class="px-3 py-1 rounded-full text-xs whitespace-nowrap shrink-0 flex items-center gap-1.5 transition hover:opacity-90" style="background:var(--bg-surface);border:1px solid var(--border);color:var(--ink-soft);">' +
          '<span>' + esc(sp.icon) + '</span>' +
          '<span class="max-w-[160px] truncate font-medium" style="color:var(--ink);">' + esc(q.title) + '</span>' +
          '<span class="text-[10px] font-semibold" style="color:var(--accent-light);">' + d + '/' + t + '</span>' +
        '</button>';
      }).join('');
  }

  function renderFileChips() {
    var ul = $('chat-chips');
    if (!ul) return;
    ul.hidden = attachedFiles.length === 0;
    ul.innerHTML = attachedFiles.map(function (f) {
      return '<li class="khr-pill">' +
        '<span>📎</span><span class="max-w-[160px] truncate">' + esc(f.name) + '</span>' +
        '<button type="button" data-rm-file="' + esc(f.id) + '" class="ml-1 opacity-70 hover:opacity-100">✕</button>' +
      '</li>';
    }).join('');
  }

  async function handleFiles(fileList) {
    if (!fileList || !fileList.length) return;
    var arr = Array.prototype.slice.call(fileList);
    for (var i = 0; i < arr.length; i++) {
      var read = await K.readSingleFile(arr[i]);
      attachedFiles.push({ id: K.uid('f'), name: read.name, text: read.text });
    }
    renderFileChips();
    K.toast('📎 Прикреплено файлов: ' + arr.length);
  }

  /* =========================================================
     3. СИСТЕМНЫЙ ПРОМПТ, GROQ API, КАЛЕНДАРЬ И ПАРСЕР
     ========================================================= */
  function buildSystemPrompt(writeSpaceId) {
    var targetSp = K.getSpace(writeSpaceId);
    var mem = [];
    var spaceQuests = (K.state.quests || []).filter(function (q) { return q.spaceId === writeSpaceId; });
    var refQuests = spaceQuests.length ? spaceQuests : (K.state.quests || []);

    if (refQuests.length) {
      mem.push('ТЕКУЩИЕ КВЕСТЫ:\n' + refQuests.slice(0, 3).map(function (q, i) {
        return (i === 0 ? '[АКТИВНЫЙ] ' : '- ') + q.title + ': ' + q.steps.map(function (s, n) { return (n + 1) + '. ' + s.text; }).join(' | ');
      }).join('\n'));
    }
    if (stepContext) {
      mem.push('РАЗБОР ШАГА: «' + stepContext.stepText + '» из квеста «' + stepContext.questTitle + '». Верни action:"update_step" и заполни details + substeps + timerMin (НЕ создавай новый квест).');
    }

    return [
      'Ты — «Хранитель», персональная ИИ-память и умный помощник. Сегодня: ' + K.todayISO() + '. Активное пространство: ' + targetSp.name + '.',
      'ОБЯЗАТЕЛЬНЫЙ ФОРМАТ ОТВЕТА:',
      '1) СНАЧАЛА напиши 1–3 коротких живых предложения на русском (обычным текстом, БЕЗ JSON и БЕЗ тегов). Никогда не начинай ответ с <hranitel_data>.',
      '2) ВЫБОР ACTION:',
      '   - Просят добавить в календарь, напомнить, поставить дату или время (например «в календарь на 21:00», «напомни завтра») → ВСЕГДА ставь "action":"reminder" и заполняй объект "reminder":{"title":"Короткая суть из контекста","date":"YYYY-MM-DD","time":"HH:MM","warnDays":1}. Если указано только время без дня — ставь сегодняшнюю дату ' + K.todayISO() + ' и warnDays:0.',
      '   - Просят рецепт, план или цель по шагам → ставь "action":"quest" (3–6 лаконичных шагов, до 6 substeps, timerMin для времени).',
      '   - Прикрепили файл/конспект → "action":"note". Уточнение текущего квеста → "update_quest" или "update_step".',
      '3) В самом конце строго внутри <hranitel_data>...</hranitel_data> (без ```json) верни компактный JSON:',
      '{"action":"quest|update_quest|update_step|reminder|note|chat","title":"Коротко до 48 симв.","category":"Личное|Семья|Работа|Учёба","deadline":"Сегодня","summary":"Суть в 1 предложении","tags":["тег1"],"reminder":{"title":"Название события","date":"' + K.todayISO() + '","time":"21:00","warnDays":0},"steps":[{"text":"Шаг","details":"Инструкция","timerMin":0,"substeps":["Пункт 1"]}],"questions":["Быстрый ответ 1"]}',
      'Поле "reminder" заполняй только при action:"reminder" (иначе передавай null). Поле "steps" оставляй [] при action:"reminder" или "chat".',
      mem.length ? ('\nКОНТЕКСТ:\n' + mem.join('\n\n')) : ''
    ].join('\n');
  }

  async function requestGroq(promptText, writeSpaceId) {
    var recent = (K.state.chat || [])
      .filter(function (m) {
        return m && (m.role === 'user' || m.role === 'bot') && (m.spaceId || 'personal') === writeSpaceId;
      })
      .slice(-6)
      .map(function (m) {
        return { role: m.role === 'bot' ? 'assistant' : 'user', content: m.role === 'bot' ? m.displayText : m.text };
      });

    var payload = {
      max_tokens: 1800,
      messages: [{ role: 'system', content: buildSystemPrompt(writeSpaceId) }].concat(recent).concat([{ role: 'user', content: promptText }])
    };

    var res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload)
    });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    var raw = data && data.choices && data.choices[0] && data.choices[0].message
      ? String(data.choices[0].message.content || '').trim()
      : '';
    if (!raw) throw new Error('Пустой ответ от Groq');
    return raw;
  }

  function normalizeReminderDate(rawDate, fallbackText) {
    var dStr = String(rawDate || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(dStr)) return dStr;

    var ruFull = dStr.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if (ruFull) {
      return ruFull[3] + '-' + ruFull[2].padStart(2, '0') + '-' + ruFull[1].padStart(2, '0');
    }

    var text = (dStr + ' ' + String(fallbackText || '')).toLowerCase();
    if (/послезавтра/.test(text)) return K.todayISO(2);
    if (/завтра/.test(text)) return K.todayISO(1);
    var inDays = text.match(/через\s+(\d{1,2})\s*д/);
    if (inDays) return K.todayISO(parseInt(inDays[1], 10));

    var isoInText = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    if (isoInText) return isoInText[1];

    var ruDate = text.match(/(?:^|[^0-9вн]\s)(\d{1,2})\.(\d{1,2})\.(\d{4})\b/);
    if (ruDate) {
      return ruDate[3] + '-' + ruDate[2].padStart(2, '0') + '-' + ruDate[1].padStart(2, '0');
    }

    return K.todayISO(0);
  }

  function extractReminderTime(rawTime, fallbackText) {
    var check = function (src) {
      var m = String(src || '').match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
      if (m) return m[1].padStart(2, '0') + ':' + m[2];
      var hOnly = String(src || '').match(/(?:в|на)\s+([01]?\d|2[0-3])\s*(?:час|ч\b|$)/i);
      if (hOnly) return hOnly[1].padStart(2, '0') + ':00';
      return '';
    };
    return check(rawTime) || check(fallbackText) || '10:00';
  }

  function extractCompleteObjects(arrText) {
    var out = [], depth = 0, inStr = false, escNext = false, start = -1;
    for (var i = 0; i < arrText.length; i++) {
      var ch = arrText[i];
      if (escNext) { escNext = false; continue; }
      if (inStr) {
        if (ch === '\\') escNext = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === '{') {
        if (depth === 0) start = i;
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0 && start !== -1) {
          try { out.push(JSON.parse(arrText.slice(start, i + 1))); } catch (e) {}
          start = -1;
        }
      }
    }
    return out;
  }

  function tryParseOrRecoverJson(chunk) {
    var txt = String(chunk || '').replace(/```json|```/gi, '').trim();
    var firstBrace = txt.indexOf('{');
    if (firstBrace === -1) return null;
    txt = txt.slice(firstBrace);

    var lastBrace = txt.lastIndexOf('}');
    if (lastBrace !== -1) {
      try { return JSON.parse(txt.slice(0, lastBrace + 1)); } catch (e) {}
    }

    var pickStr = function (key) {
      var r = new RegExp('"' + key + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"');
      var hit = txt.match(r);
      return hit ? hit[1].replace(/\\"/g, '"').replace(/\\n/g, ' ').trim() : '';
    };
    var stepsIdx = txt.search(/"steps"\s*:\s*\[/);
    var recoveredSteps = stepsIdx !== -1 ? extractCompleteObjects(txt.slice(stepsIdx)) : [];
    var recoveredTitle = pickStr('title');
    var recoveredSummary = pickStr('summary');
    var recoveredDate = pickStr('date');
    var recoveredTime = pickStr('time');

    if (!recoveredTitle && !recoveredSummary && !recoveredSteps.length && !recoveredDate) return null;
    return {
      action: pickStr('action') || (recoveredDate ? 'reminder' : (recoveredSteps.length ? 'quest' : 'chat')),
      title: recoveredTitle,
      category: pickStr('category'),
      deadline: pickStr('deadline'),
      summary: recoveredSummary,
      tags: [],
      reminder: (recoveredDate || recoveredTime) ? { title: recoveredTitle, date: recoveredDate, time: recoveredTime, warnDays: 1 } : null,
      steps: recoveredSteps,
      questions: []
    };
  }

  function buildSafeReminder(rawRem, title, userText, displayText) {
    var combined = String(userText || '') + ' ' + String(displayText || '');
    var rDate = normalizeReminderDate(rawRem && rawRem.date, combined);
    var rTime = extractReminderTime(rawRem && rawRem.time, combined);
    var rawTitle = String((rawRem && rawRem.title) || title || '').trim();
    if (!rawTitle || /^(в\s+календар|добавь|напомни)/i.test(rawTitle)) {
      rawTitle = String(displayText || userText || 'Напоминание')
        .replace(/^(не забудь(те)?|напоминаю|добавил(а)? в календарь|поставил(а)? напоминание)[,:]?\s*/i, '')
        .replace(/^(сегодня|завтра|послезавтра)\s*/i, '')
        .replace(/^(в|на)\s*\d{1,2}[:.]\d{2}\s*/i, '')
        .split(/[—–.!?\n]/)[0]
        .trim();
    }
    var defaultWarn = rDate === K.todayISO(0) ? 0 : 3;
    var warn = (rawRem && rawRem.warnDays != null && !isNaN(Number(rawRem.warnDays)))
      ? Number(rawRem.warnDays)
      : defaultWarn;
    return {
      title: (rawTitle || 'Событие в календаре').slice(0, 56),
      date: rDate,
      time: rTime,
      warnDays: warn
    };
  }

  function parseAiReply(raw, userText, curFiles) {
    var clean = String(raw || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    var dataChunk = '';
    var display = '';

    var tagIdx = clean.search(/<hranitel_data>/i);
    if (tagIdx !== -1) {
      display = clean.slice(0, tagIdx).trim();
      dataChunk = clean.slice(tagIdx)
        .replace(/^<hranitel_data>/i, '')
        .replace(/<\/hranitel_data>[\s\S]*$/i, '')
        .trim();
    } else if (/^\s*\{[\s\S]*"action"\s*:/.test(clean)) {
      display = '';
      dataChunk = clean;
    } else {
      var jsonStart = clean.search(/\{\s*"action"\s*:/);
      if (jsonStart !== -1) {
        display = clean.slice(0, jsonStart).trim();
        dataChunk = clean.slice(jsonStart).trim();
      } else {
        display = clean;
      }
    }

    var userAskedCalendar = /(календар|напомн)/i.test(String(userText || ''));
    var p = dataChunk ? tryParseOrRecoverJson(dataChunk) : null;

    if (p && typeof p === 'object') {
      var steps = normSteps(p.steps || []);
      var allowed = ['quest', 'update_quest', 'update_step', 'reminder', 'note', 'chat'];
      var act = allowed.indexOf(String(p.action || '').toLowerCase()) !== -1
        ? String(p.action).toLowerCase()
        : (steps.length ? 'quest' : 'chat');

      if (userAskedCalendar && act === 'chat' && !steps.length) {
        act = 'reminder';
      } else if (steps.length && act === 'chat') {
        act = stepContext ? 'update_step' : 'quest';
      }

      var title = String(p.title || userText || 'Запись').trim().slice(0, 56);
      var summary = String(p.summary || display || '').trim().slice(0, 220);
      var safeDisplay = display || summary || (steps.length
        ? ('Готово! Собрал квест «' + title + '» (' + steps.length + ' шагов) и добавил его в раздел Квесты.')
        : 'Готово! Информация обработана.');

      var remObj = (act === 'reminder' || (p.reminder && p.reminder.date))
        ? buildSafeReminder(p.reminder, title, userText, safeDisplay)
        : null;
      if (remObj && act === 'chat') act = 'reminder';

      return {
        displayText: safeDisplay,
        meta: {
          action: act,
          title: remObj ? remObj.title : title,
          category: String(p.category || '').trim(),
          deadline: String(p.deadline || '').trim(),
          summary: summary || safeDisplay.slice(0, 200),
          tags: Array.isArray(p.tags) && p.tags.length
            ? p.tags.map(function (t) { return String(t).replace(/^#/, '').trim(); }).filter(Boolean).slice(0, 5)
            : ['Хранитель'],
          reminder: remObj,
          steps: steps.slice(0, 10),
          questions: Array.isArray(p.questions) ? p.questions.map(String).filter(Boolean).slice(0, 3) : []
        }
      };
    }

    var fallbackText = display.replace(/<hranitel_data>[\s\S]*$/gi, '').trim() ||
      'Ответ ИИ оборвался на полуслове. Попробуйте отправить запрос чуть короче.';

    if (userAskedCalendar) {
      var fbRem = buildSafeReminder(null, '', userText, fallbackText);
      return {
        displayText: fallbackText,
        meta: {
          action: 'reminder',
          title: fbRem.title,
          category: '',
          deadline: K.fmtDateShort(fbRem.date),
          summary: fallbackText.slice(0, 200),
          tags: ['Календарь'],
          reminder: fbRem,
          steps: [],
          questions: []
        }
      };
    }

    return {
      displayText: fallbackText,
      meta: {
        action: (curFiles && curFiles.length) ? 'note' : 'chat',
        title: (userText || 'Заметка').slice(0, 52),
        category: '',
        deadline: '',
        summary: fallbackText.slice(0, 200),
        tags: ['Заметка'],
        reminder: null,
        steps: [],
        questions: ['Сделай из этого квест по шагам', 'Ответь короче']
      }
    };
  }

  /* ================= АВТОНОМНЫЙ ДЕМО-РЕЖИМ ================= */
  function buildDemoReply(userText, curFiles) {
    if (stepContext) {
      return {
        displayText: 'Разложил шаг «' + stepContext.stepText + '» на подпункты с таймером прямо внутри квеста.',
        meta: {
          action: 'update_step',
          title: stepContext.questTitle,
          category: '',
          deadline: '',
          summary: 'Обновлён шаг квеста',
          tags: ['Квесты'],
          reminder: null,
          steps: normSteps([{
            text: stepContext.stepText,
            details: 'Пошаговый чек-лист для быстрого выполнения:',
            timerMin: 15,
            substeps: ['Подготовить всё необходимое (5 мин)', 'Сделать основную часть без отвлечений (10 мин)', 'Проверить результат и отметить галочку']
          }]),
          questions: ['Увеличь таймер до 25 минут']
        }
      };
    }

    if (/напомн|др\b|дн[её]м рожд|календар|встреч|дедлайн/i.test(userText)) {
      var cleanEv = userText.replace(/^(в\s+календарь\s+добавь|добавь\s+в\s+календарь|напомни(те)?)\s*/i, '').trim();
      var rem = buildSafeReminder(null, cleanEv, userText, '');
      return {
        displayText: 'Поставил напоминание в Календарь на ' + K.fmtDateShort(rem.date) + ' в ' + rem.time + '. За выполнение получишь +15 XP!',
        meta: {
          action: 'reminder',
          title: rem.title,
          category: '',
          deadline: K.fmtDateShort(rem.date),
          summary: 'Событие в календаре',
          tags: ['Календарь'],
          reminder: rem,
          steps: [],
          questions: ['Создай ещё квест для подготовки']
        }
      };
    }

    if (/рецепт|готов|блюд|ужин|завтрак|омлет|амлет|салат|оливье|курин|суп|таймер/i.test(userText)) {
      var dish = userText.replace(/^(сделай пошаговый рецепт с таймерами:|рецепт:?)\s*/i, '').trim() || 'Домашнее блюдо';
      return {
        displayText: 'Собрал пошаговый рецепт «' + dish + '» с подпунктами и таймерами. Нажми ⏱ рядом с шагом, чтобы запустить отсчёт!',
        meta: {
          action: 'quest',
          title: dish.slice(0, 50),
          category: 'Личное',
          deadline: 'Сегодня',
          summary: 'Пошаговый рецепт с таймерами.',
          tags: ['Рецепт', 'Таймер'],
          reminder: null,
          steps: normSteps([
            { text: 'Подготовить основные ингредиенты', details: 'Выложите всё заранее на стол:', timerMin: 0, substeps: ['Основные продукты по рецепту', 'Специи, соль и масло', 'Посуда и сковорода / кастрюля'] },
            { text: 'Приготовить на среднем огне (10 мин)', details: 'Готовьте до готовности и следите за таймером.', timerMin: 10, substeps: [] },
            { text: 'Подать к столу (5 мин)', details: 'Украсьте и проверьте на соль перед подачей.', timerMin: 5, substeps: [] }
          ]),
          questions: ['Пересчитай на 2 порции', 'Перенеси в пространство Семья']
        }
      };
    }

    if (curFiles && curFiles.length && !/цель|квест|план|разб/i.test(userText)) {
      return {
        displayText: 'Изучил прикреплённые файлы и сохранил выжимку в Базу знаний (+15 XP).',
        meta: {
          action: 'note',
          title: (curFiles[0].name || 'Заметка из файла').slice(0, 52),
          category: '',
          deadline: '',
          summary: 'Конспект по файлу: ' + curFiles.map(function (f) { return f.name; }).join(', '),
          tags: ['Файл', 'Конспект'],
          reminder: null,
          steps: [],
          questions: ['Сделай из этого файла квест по шагам']
        }
      };
    }

    var cleanTitle = userText.replace(/^(составь пошаговый план:|работа:|учёба:|личное:|цель:)\s*/i, '').trim().slice(0, 50) || 'Новая цель';
    return {
      displayText: 'Разложил цель «' + cleanTitle + '» на конкретные шаги с таймером. Ниже можно сразу открыть квест или перенести его в другое пространство.',
      meta: {
        action: 'quest',
        title: cleanTitle,
        category: '',
        deadline: 'На этой неделе',
        summary: 'Пошаговый план достижения цели.',
        tags: ['Цель', 'План'],
        reminder: null,
        steps: normSteps([
          { text: 'Собрать вводные и материалы (10 мин)', details: 'Зафиксируйте критерий результата и нужные ссылки.', timerMin: 10, substeps: ['Сформулировать итог в 1 предложении', 'Подготовить файлы и заметки'] },
          { text: 'Выполнить ключевой блок работы (25 мин)', details: 'Сфокусированный спринт по таймеру.', timerMin: 25, substeps: [] },
          { text: 'Проверить результат и закрыть квест', details: 'Отметьте шаги и заберите бонус XP.', timerMin: 0, substeps: [] }
        ]),
        questions: ['Сделай шаги подробнее', 'Поставь дедлайн в календарь']
      }
    };
  }

  /* =========================================================
     4. ОТРИСОВКА ЛЕНТЫ ЧАТА
     ========================================================= */
  function renderChat() {
    renderChatMiniQuests();

    var thread = $('chat-thread');
    var scoped = getScopedMessages();
    var hasMsgs = scoped.length > 0;
    var activeSp = K.getSpace(K.state.activeSpaceId);

    if ($('chat-prompts')) $('chat-prompts').classList.toggle('hidden', hasMsgs);
    if ($('chat-footer-actions')) $('chat-footer-actions').hidden = !hasMsgs;
    if ($('chat-scope-note')) {
      $('chat-scope-note').textContent = (!K.state.activeSpaceId || K.state.activeSpaceId === 'all')
        ? 'Показаны запросы всех пространств · Сохраняется в Истории'
        : ('Отдельный чат пространства ' + activeSp.icon + ' ' + activeSp.name + ' · Сохраняется в Истории');
    }

    if (!thread) return;
    thread.hidden = !hasMsgs;
    thread.style.display = hasMsgs ? 'flex' : 'none';
    if (!hasMsgs) {
      thread.innerHTML = '';
      return;
    }

    thread.innerHTML = scoped.map(function (m, idx) {
      if (!m || typeof m !== 'object') return '';
      if (m.files && !Array.isArray(m.files)) m.files = [];
      if (m.questions && !Array.isArray(m.questions)) m.questions = [];

      var isLast = idx === scoped.length - 1;
      var msgSp = K.getSpace(m.spaceId || 'personal');
      var showSpaceTag = !K.state.activeSpaceId || K.state.activeSpaceId === 'all';

      if (m.role === 'user') {
        var fHtml = (m.files && m.files.length)
          ? '<div class="flex flex-wrap gap-1.5 mb-1.5">' + m.files.map(function (fn) { return '<span class="khr-pill !py-0.5 !text-[11px]">📎 ' + esc(fn) + '</span>'; }).join('') + '</div>'
          : '';
        var spTag = showSpaceTag
          ? '<div class="text-[10px] mb-1 opacity-75">' + esc(msgSp.icon + ' ' + msgSp.name) + '</div>'
          : '';
        return '<div class="self-end max-w-[88%] px-4 py-3 rounded-2xl rounded-br-sm text-sm whitespace-pre-wrap break-words khr-anim-rise" style="background:var(--pill-active-bg);border:1px solid var(--border-strong);">' +
          spTag + fHtml + esc(m.text) +
        '</div>';
      }

      if (m.role === 'error') {
        return '<div class="khr-card p-3.5 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2.5" style="border-color:rgba(248,113,113,0.45);background:var(--danger-bg);">' +
          '<span style="color:var(--danger);">' + esc(m.text) + '</span>' +
          '<button type="button" data-switch-demo="1" class="khr-btn khr-btn-primary !py-1.5 !px-3 text-xs">Включить Демо-режим</button>' +
        '</div>';
      }

      var bodyHtml = esc(m.displayText).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      var actionBlock = '';

      if (m.action === 'quest' && m.questId) {
        var qObj = (K.state.quests || []).find(function (x) { return x.id === m.questId; });
        var curSpId = qObj ? qObj.spaceId : (m.spaceId || 'personal');
        var curSp = K.getSpace(curSpId);
        var spBtns = (K.state.spaces || []).map(function (sp) {
          var isSel = sp.id === curSpId;
          var stStyle = isSel
            ? 'background:var(--pill-active-bg);border-color:var(--border-strong);color:var(--ink);font-weight:600;'
            : 'background:var(--bg-input);border-color:var(--border);color:var(--ink-soft);';
          return '<button type="button" data-move-q-space="' + esc(m.questId) + '|' + esc(sp.id) + '" class="px-2.5 py-1 rounded-lg text-[11px] border transition hover:opacity-90" style="' + stStyle + '">' + esc(sp.icon) + ' ' + esc(sp.name) + '</button>';
        }).join('');

        actionBlock = '<div class="pt-3 mt-1 flex flex-col gap-2.5" style="border-top:1px solid var(--border-subtle);">' +
          '<div><button type="button" data-open-quest="' + esc(m.questId) + '" class="khr-btn khr-btn-primary !py-1.5 text-xs">' + esc(curSp.icon) + ' Открыть квест «' + esc(m.questTitle) + '» →</button></div>' +
          '<div class="flex flex-wrap items-center gap-1.5 text-[11px]">' +
            '<span style="color:var(--ink-muted);">Пространство:</span>' + spBtns +
          '</div>' +
        '</div>';
      } else if (m.action === 'update_quest' || m.action === 'update_step') {
        actionBlock = '<div class="pt-2.5 mt-1" style="border-top:1px solid var(--border-subtle);"><button type="button" data-nav="quests" class="khr-btn !py-1.5 text-xs">🔄 Квест обновлён: «' + esc(m.questTitle) + '» → Открыть</button></div>';
      } else if (m.action === 'reminder') {
        actionBlock = '<div class="pt-2.5 mt-1" style="border-top:1px solid var(--border-subtle);"><button type="button" data-nav="calendar" class="khr-btn !py-1.5 text-xs">📅 Добавлено в Календарь → Открыть</button></div>';
      } else if (m.action === 'note') {
        actionBlock = '<div class="pt-2.5 mt-1" style="border-top:1px solid var(--border-subtle);"><button type="button" data-nav="knowledge" class="khr-btn !py-1.5 text-xs">📚 Сохранено в Базу знаний (+15 XP) → Открыть</button></div>';
      }

      var replyBlock = '';
      if (isLast) {
        var chips = (m.questions || []).map(function (q) {
          return '<button type="button" data-quick-reply="' + esc(q) + '" class="khr-btn !py-1.5 !px-3 text-xs text-left">💬 ' + esc(q) + '</button>';
        }).join('');
        replyBlock = '<div class="pt-3 mt-1 flex flex-col gap-2" style="border-top:1px solid var(--border-subtle);">' +
          (chips ? '<div class="flex flex-wrap gap-1.5">' + chips + '</div>' : '') +
          '<form data-inline-reply="1" autocomplete="off" class="flex gap-2">' +
            '<input type="text" autocomplete="off" placeholder="Ответить на вопросы ИИ вручную…" class="khr-field !py-1.5 !text-xs flex-1">' +
            '<button type="submit" class="khr-btn !py-1.5 !px-3 text-xs shrink-0">Ответить</button>' +
          '</form>' +
        '</div>';
      }

      return '<div class="khr-card p-4 self-start w-full max-w-[96%] text-sm leading-relaxed flex flex-col gap-2 khr-anim-rise">' +
        '<div class="whitespace-pre-wrap break-words">' + bodyHtml + '</div>' +
        actionBlock + replyBlock +
      '</div>';
    }).join('');

    thread.scrollTop = thread.scrollHeight;
  }

  /* =========================================================
     5. ОТПРАВКА СООБЩЕНИЯ
     ========================================================= */
  async function sendMessage(forcedText) {
    if (isBusy) return;
    var typingEl = null;
    var writeSpaceId = getWriteSpaceId();

    try {
      var input = $('chat-input');
      var rawText = (typeof forcedText === 'string' ? forcedText : (input ? input.value : '')).trim();
      if (!rawText && !attachedFiles.length) return;

      if (!Array.isArray(K.state.chat)) K.state.chat = [];
      if (!Array.isArray(K.state.history)) K.state.history = [];

      var curFiles = attachedFiles.slice();
      var dispText = rawText || ('Прикреплённые файлы (' + curFiles.length + ' шт.)');

      K.state.chat.push({
        id: K.uid('m'),
        role: 'user',
        spaceId: writeSpaceId,
        text: dispText,
        files: curFiles.map(function (f) { return f.name; })
      });

      if (typeof forcedText !== 'string' && input) {
        input.value = '';
        input.style.height = 'auto';
      }
      attachedFiles = [];
      renderFileChips();
      K.save();
      K.updateBadges();
      renderChat();

      isBusy = true;
      if ($('chat-composer')) $('chat-composer').classList.add('is-busy');

      var thread = $('chat-thread');
      typingEl = document.createElement('div');
      typingEl.className = 'khr-card px-4 py-3 self-start inline-flex gap-1.5 khr-typing';
      typingEl.innerHTML = '<i></i><i></i><i></i>';
      if (thread) {
        thread.hidden = false;
        thread.style.display = 'flex';
        thread.appendChild(typingEl);
        thread.scrollTop = thread.scrollHeight;
      }

      var fullPrompt = dispText + (curFiles.length
        ? '\n\nПРИКРЕПЛЁННЫЕ ФАЙЛЫ:\n' + curFiles.map(function (f) { return '=== ' + f.name + ' ===\n' + f.text; }).join('\n\n')
        : '');
      var snapStep = stepContext;

      var parsed;
      if (K.state.aiMode === 'groq') {
        var rawReply = await requestGroq(fullPrompt, writeSpaceId);
        parsed = parseAiReply(rawReply, dispText, curFiles);
      } else {
        await new Promise(function (r) { setTimeout(r, 260); });
        parsed = buildDemoReply(dispText, curFiles);
      }

      if (typingEl && typingEl.parentNode) typingEl.remove();

      var meta = parsed.meta;
      var act = meta.action || 'chat';
      var createdQuestId = '';
      var qTitle = meta.title;
      var chosenSpaceId = inferSpaceId(meta.category || dispText, writeSpaceId);

      if (snapStep && (act === 'update_step' || meta.steps.length)) {
        var tq = K.state.quests.find(function (q) { return q.id === snapStep.questId; });
        var ts = tq && tq.steps.find(function (s) { return s.id === snapStep.stepId; });
        if (ts && meta.steps[0]) {
          if (meta.steps[0].detail) ts.detail = meta.steps[0].detail;
          if (meta.steps[0].timerMin) ts.timerMin = meta.steps[0].timerMin;
          if (meta.steps[0].substeps.length) ts.substeps = meta.steps[0].substeps;
          else if (meta.steps.length > 1) {
            ts.substeps = meta.steps.map(function (x) { return { id: K.uid('ss'), text: x.text, done: false }; });
          }
          act = 'update_step';
          qTitle = tq.title;
          K.toast('🧩 Шаг дополнен внутри квеста');
        }
      } else if (act === 'reminder' && meta.reminder && meta.reminder.date) {
        K.state.reminders.push({
          id: K.uid('r'),
          title: meta.reminder.title || meta.title,
          date: meta.reminder.date,
          time: meta.reminder.time || '10:00',
          warnDays: Number(meta.reminder.warnDays != null ? meta.reminder.warnDays : 1),
          spaceId: chosenSpaceId,
          done: false,
          xpGiven: false
        });
        K.toast('📅 Напоминание добавлено на ' + K.fmtDateShort(meta.reminder.date) + ' · ' + (meta.reminder.time || '10:00'));
      } else if (act === 'quest' && meta.steps.length) {
        createdQuestId = K.uid('q');
        var newNoteId = K.uid('n');
        var tierInfo = tierByStepsCount(meta.steps.length);
        K.state.quests.unshift({
          id: createdQuestId,
          title: meta.title,
          spaceId: chosenSpaceId,
          tier: tierInfo.tier,
          xpBonus: tierInfo.xpBonus,
          rewardClaimed: false,
          deadline: meta.deadline || 'Активно',
          createdAt: K.todayISO(),
          steps: meta.steps
        });
        K.state.notes.unshift({
          id: newNoteId,
          title: meta.title,
          spaceId: chosenSpaceId,
          summary: meta.summary,
          tags: meta.tags,
          createdAt: K.todayISO()
        });
        K.state.manualLinks.push({
          id: K.uid('l'),
          from: 'note:' + newNoteId,
          to: 'quest:' + createdQuestId,
          label: 'квест'
        });
        var sp = K.getSpace(chosenSpaceId);
        K.toast(sp.icon + ' Квест создан (' + meta.steps.length + ' шагов)');
      } else if (act === 'update_quest' && meta.steps.length && K.state.quests.length) {
        var updTarget = K.state.quests.find(function (q) { return q.spaceId === chosenSpaceId; }) || K.state.quests[0];
        updTarget.title = meta.title || updTarget.title;
        updTarget.steps = meta.steps;
        qTitle = updTarget.title;
        K.toast('🔄 Квест обновлён');
      } else if (act === 'note' || curFiles.length) {
        act = 'note';
        K.state.notes.unshift({
          id: K.uid('n'),
          title: meta.title,
          spaceId: chosenSpaceId,
          summary: meta.summary + (curFiles.length ? ' (Файлы: ' + curFiles.map(function (f) { return f.name; }).join(', ') + ')' : ''),
          tags: meta.tags,
          createdAt: K.todayISO()
        });
        K.addXp(15, 'новая заметка в Базе');
      } else {
        act = 'chat';
      }

      stepContext = null;
      K.state.chat.push({
        id: K.uid('m'),
        role: 'bot',
        spaceId: writeSpaceId,
        action: act,
        displayText: parsed.displayText,
        questTitle: qTitle,
        questId: createdQuestId,
        questions: meta.questions || []
      });
      K.state.history.unshift({
        id: K.uid('h'),
        time: nowLabel(),
        spaceId: writeSpaceId,
        query: dispText,
        reply: parsed.displayText,
        action: act
      });
    } catch (err) {
      if (typingEl && typingEl.parentNode) typingEl.remove();
      stepContext = null;
      if (!Array.isArray(K.state.chat)) K.state.chat = [];
      K.state.chat.push({
        id: K.uid('m'),
        role: 'error',
        spaceId: writeSpaceId,
        text: 'Ошибка Groq (' + (err && err.message ? err.message : 'нет ответа') + '). Можно переключиться на автономный Демо-режим:'
      });
    } finally {
      isBusy = false;
      if ($('chat-composer')) $('chat-composer').classList.remove('is-busy');
      K.save();
      K.refreshAll();
    }
  }

  /* =========================================================
     6. ИСТОРИЯ ЗАПРОСОВ
     ========================================================= */
  function renderHistory() {
    var box = $('history-list');
    if (!box) return;
    var q = ($('history-search') ? $('history-search').value : '').trim().toLowerCase();
    var list = (K.state.history || []).filter(function (h) {
      var okSp = inActiveSpace(h.spaceId);
      var okQ = !q || (h.query + ' ' + h.reply).toLowerCase().indexOf(q) !== -1;
      return okSp && okQ;
    });

    if (!list.length) {
      box.innerHTML = '<div class="khr-card p-8 text-center text-sm" style="color:var(--ink-muted);">История запросов пока пуста.</div>';
      return;
    }

    var labels = {
      quest: '🎯 Квест',
      update_quest: '🔄 Обновлён',
      update_step: '🧩 Шаг',
      reminder: '📅 Календарь',
      note: '📚 Заметка',
      chat: '💬 Чат'
    };

    box.innerHTML = list.map(function (h) {
      var sp = K.getSpace(h.spaceId || 'personal');
      return '<article class="khr-card p-4 flex flex-col gap-2 khr-anim-rise">' +
        '<div class="flex flex-wrap items-center justify-between gap-2 text-xs">' +
          '<div class="flex items-center gap-2">' +
            '<span class="khr-pill !py-0.5">' + (labels[h.action] || '💬 Чат') + '</span>' +
            '<span class="khr-pill !py-0.5">' + esc(sp.icon + ' ' + sp.name) + '</span>' +
            '<span style="color:var(--ink-muted);">' + esc(h.time) + '</span>' +
          '</div>' +
          '<div class="flex items-center gap-1.5">' +
            '<button type="button" data-hist-repeat="' + esc(h.id) + '" class="khr-btn !py-1 !px-2.5 text-xs">↻ Повторить</button>' +
            '<button type="button" data-hist-del="' + esc(h.id) + '" class="khr-btn khr-btn-danger !py-1 !px-2 text-xs">🗑</button>' +
          '</div>' +
        '</div>' +
        '<div class="text-sm font-semibold">Вы: ' + esc(h.query) + '</div>' +
        '<div class="text-xs sm:text-sm leading-relaxed" style="color:var(--ink-soft);">' + esc(h.reply) + '</div>' +
      '</article>';
    }).join('');
  }

  function openQuestById(questId) {
    var q = (K.state.quests || []).find(function (x) { return x.id === questId; });
    if (!q) { K.toast('Этот квест уже удалён', 'danger'); return; }
    if (K.state.activeSpaceId !== 'all' && K.state.activeSpaceId !== q.spaceId) {
      K.setActiveSpace(q.spaceId);
    }
    K.go('quests');
  }

  function submitHomeQuickChat() {
    var inp = $('home-quick-chat-input');
    var v = inp ? inp.value.trim() : '';
    if (!v) {
      if (inp) inp.focus();
      K.toast('Введите текст запроса');
      return;
    }
    inp.value = '';
    K.go('chat');
    setTimeout(function () { sendMessage(v); }, 25);
  }

  /* =========================================================
     7. ОБРАБОТЧИКИ СОБЫТИЙ
     ========================================================= */
  function initChatEvents() {
    ['home-quick-chat-input', 'chat-input', 'quick-quest-input', 'kb-search', 'history-search'].forEach(function (id) {
      var el = $(id);
      if (el) el.setAttribute('autocomplete', 'off');
    });

    document.addEventListener('submit', function (e) {
      if (e.target && e.target.id === 'home-quick-chat-form') {
        e.preventDefault();
        submitHomeQuickChat();
        return;
      }
      if (e.target && e.target.hasAttribute('data-inline-reply')) {
        e.preventDefault();
        var inp = e.target.querySelector('input');
        var v = inp ? inp.value.trim() : '';
        if (v && !isBusy) sendMessage(v);
      }
    });

    document.addEventListener('click', function (e) {
      if (e.target.closest('#btn-send')) {
        e.preventDefault();
        sendMessage();
        return;
      }

      var toChat = e.target.closest('[data-nav="chat"]');
      if (toChat) {
        var hInp = $('home-quick-chat-input');
        var cInp = $('chat-input');
        if (hInp && cInp && hInp.value.trim() && !cInp.value.trim()) {
          cInp.value = hInp.value.trim();
          hInp.value = '';
          setTimeout(function () { cInp.focus(); }, 60);
        }
        return;
      }

      var oq = e.target.closest('[data-open-quest]');
      if (oq) {
        openQuestById(oq.dataset.openQuest);
        return;
      }

      var mv = e.target.closest('[data-move-q-space]');
      if (mv) {
        var parts = mv.dataset.moveQSpace.split('|');
        var qId = parts[0], targetSpId = parts[1];
        var q = K.state.quests.find(function (x) { return x.id === qId; });
        if (!q) { K.toast('Этот квест уже удалён', 'danger'); return; }
        q.spaceId = targetSpId;
        var link = K.state.manualLinks.find(function (l) {
          return (l.to === 'quest:' + qId && l.from.indexOf('note:') === 0) ||
                 (l.from === 'quest:' + qId && l.to.indexOf('note:') === 0);
        });
        if (link) {
          var nKey = link.from.indexOf('note:') === 0 ? link.from : link.to;
          var note = K.state.notes.find(function (n) { return 'note:' + n.id === nKey; });
          if (note) note.spaceId = targetSpId;
        }
        K.save();
        K.refreshAll();
        var sp = K.getSpace(targetSpId);
        K.toast('Перенесено в ' + sp.icon + ' ' + sp.name);
        return;
      }

      var hp = e.target.closest('[data-home-prompt]');
      if (hp && $('home-quick-chat-input')) {
        $('home-quick-chat-input').value = hp.dataset.homePrompt;
        $('home-quick-chat-input').focus();
        return;
      }

      var cp = e.target.closest('[data-prompt]');
      if (cp && $('chat-input')) {
        $('chat-input').value = cp.dataset.prompt;
        $('chat-input').focus();
        return;
      }

      var qr = e.target.closest('[data-quick-reply]');
      if (qr && !isBusy) {
        sendMessage(qr.dataset.quickReply);
        return;
      }

      if (e.target.closest('[data-switch-demo]')) {
        K.state.aiMode = 'demo';
        K.save();
        K.updateBadges();
        K.toast('✨ Автономный Демо-режим включён');
      }
    });

    document.addEventListener('change', function (e) {
      var cb = e.target.closest('[data-home-rem]');
      if (!cb) return;
      var r = K.state.reminders.find(function (x) { return x.id === cb.dataset.homeRem; });
      if (!r) return;
      if (cb.checked && K.daysDiff(r.date) > 0 && !confirm('Дата события (' + K.fmtDateShort(r.date) + ') ещё не наступила. Отметить выполненным заранее?')) {
        cb.checked = false;
        return;
      }
      r.done = cb.checked;
      if (r.done && !r.xpGiven) { r.xpGiven = true; K.addXp(15, 'событие выполнено'); }
      K.save();
      K.refreshAll();
    });

    var input = $('chat-input');
    var composer = $('chat-composer');
    var fileInput = $('chat-file-input');

    if (input) {
      input.addEventListener('input', function () {
        input.style.height = 'auto';
        input.style.height = Math.min(input.scrollHeight, 160) + 'px';
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          sendMessage();
        }
      });
    }

    if ($('chat-target-space')) {
      $('chat-target-space').onchange = function () {
        if (K.state.activeSpaceId !== 'all') K.setActiveSpace(this.value);
      };
    }

    if ($('btn-attach') && fileInput) $('btn-attach').onclick = function () { fileInput.click(); };
    if (fileInput) {
      fileInput.onchange = function () {
        handleFiles(fileInput.files);
        fileInput.value = '';
      };
    }

    if (composer) {
      ['dragenter', 'dragover'].forEach(function (ev) {
        composer.addEventListener(ev, function (e) { e.preventDefault(); composer.classList.add('is-drop'); });
      });
      composer.addEventListener('dragleave', function () { composer.classList.remove('is-drop'); });
      composer.addEventListener('drop', function (e) {
        e.preventDefault();
        composer.classList.remove('is-drop');
        if (e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files);
      });
    }

    if ($('chat-chips')) {
      $('chat-chips').onclick = function (e) {
        var b = e.target.closest('[data-rm-file]');
        if (!b) return;
        attachedFiles = attachedFiles.filter(function (f) { return f.id !== b.dataset.rmFile; });
        renderFileChips();
      };
    }

    if ($('btn-clear-chat')) {
      $('btn-clear-chat').onclick = function () {
        if (!K.state.activeSpaceId || K.state.activeSpaceId === 'all') K.state.chat = [];
        else K.state.chat = K.state.chat.filter(function (m) { return (m.spaceId || 'personal') !== K.state.activeSpaceId; });
        K.save(); K.updateBadges(); renderChat();
        K.toast('Чат очищен (запросы сохранены в Истории)');
      };
    }

    if ($('history-search')) $('history-search').oninput = renderHistory;

    if ($('history-list')) {
      $('history-list').onclick = function (e) {
        var rep = e.target.closest('[data-hist-repeat]');
        if (rep) {
          var item = K.state.history.find(function (h) { return h.id === rep.dataset.histRepeat; });
          if (item) {
            if (item.spaceId && K.state.activeSpaceId !== 'all') K.setActiveSpace(item.spaceId);
            K.go('chat');
            sendMessage(item.query);
          }
          return;
        }
        var del = e.target.closest('[data-hist-del]');
        if (del) {
          K.state.history = K.state.history.filter(function (h) { return h.id !== del.dataset.histDel; });
          K.save(); K.updateBadges(); renderHistory();
        }
      };
    }

    if ($('btn-hist-clear-chat')) {
      $('btn-hist-clear-chat').onclick = function () {
        K.state.chat = [];
        K.save(); K.updateBadges(); renderChat();
        K.toast('Все чаты очищены');
      };
    }

    if ($('btn-hist-clear-all')) {
      $('btn-hist-clear-all').onclick = function () {
        if (!confirm('Очистить всю историю запросов?')) return;
        K.state.history = [];
        K.save(); K.updateBadges(); renderHistory();
        K.toast('История очищена');
      };
    }
  }

  /* ================= РЕГИСТРАЦИЯ В ЯДРЕ ================= */
  K.askStepInChat = function (questId, stepId) {
    var q = K.state.quests.find(function (x) { return x.id === questId; });
    var s = q && q.steps.find(function (x) { return x.id === stepId; });
    if (!q || !s) return;
    if (K.state.activeSpaceId !== 'all' && q.spaceId) K.setActiveSpace(q.spaceId);
    stepContext = { questId: q.id, stepId: s.id, questTitle: q.title, stepText: s.text };
    K.go('chat');
    sendMessage('Распиши подробно шаг «' + s.text + '» из квеста «' + q.title + '» с подпунктами и таймером (если нужен).');
  };

  K.registerRenderer('home', renderHome);
  K.registerRenderer('chat', renderChat);
  K.registerRenderer('history', renderHistory);

  document.addEventListener('DOMContentLoaded', function () {
    initChatEvents();
    renderHome();
    renderChat();
    setTimeout(function () { K.go('home'); }, 0);
  });
})();
