/* =========================================================
   ХРАНИТЕЛЬ — Часть 4: Чат, ИИ (Groq + Демо) и История
   ========================================================= */
(function () {
  'use strict';

  var K = window.Khr;
  if (!K) return;
  var $= K.$;
  var esc = K.esc;

  var attachedFiles = [];
  var isBusy = false;
  var stepContext = null; // { questId, stepId, questTitle, stepText }

  function nowLabel() {
    var d = new Date();
    var p = function (n) { return n < 10 ? '0' + n : '' + n; };
    return d.toLocaleDateString('ru-RU') + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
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
    var s = String(hintText || '').toLowerCase();
    var spaces = K.state.spaces;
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
    return fallbackId || (K.state.activeSpaceId !== 'all' ? K.state.activeSpaceId : 'personal');
  }

  function tierByStepsCount(count) {
    if (count >= 5) return { tier: 'hard', xpBonus: 120 };
    if (count >= 3) return { tier: 'medium', xpBonus: 70 };
    return { tier: 'easy', xpBonus: 30 };
  }

  /* ================= ТОП АКТИВНЫХ КВЕСТОВ ПОД ЧАТОМ ================= */
  function renderTopQuests() {
    var box = $('chat-top-quests');
    if (!box) return;

    var active = K.state.quests.filter(function (q) {
      return !(q.steps.length && q.steps.every(function (s) { return s.done; }));
    });

    if (K.state.activeSpaceId !== 'all') {
      active.sort(function (a, b) {
        return (b.spaceId === K.state.activeSpaceId ? 1 : 0) - (a.spaceId === K.state.activeSpaceId ? 1 : 0);
      });
    }

    var top = active.slice(0, 3);
    if (!top.length) {
      box.innerHTML = '<div class="md:col-span-3 khr-card p-5 text-center text-xs sm:text-sm" style="color:var(--ink-muted);">Все текущие квесты завершены! Напишите новую цель в чат выше.</div>';
      return;
    }

    box.innerHTML = top.map(function (q) {
      var sp = K.getSpace(q.spaceId);
      var done = q.steps.filter(function (s) { return s.done; }).length;
      var total = q.steps.length;
      return '<button type="button" data-open-quest="' + esc(q.id) + '" class="khr-card khr-card-hover p-4 text-left flex flex-col justify-between gap-3">' +
        '<div class="text-sm sm:text-[15px] font-semibold leading-snug line-clamp-2">' +
          '<span class="mr-1.5">' + esc(sp.icon) + '</span>' + esc(q.title) +
        '</div>' +
        K.renderEnergyBarHTML(done, total, { small: true }) +
        '<div class="flex items-center justify-between gap-2 pt-0.5">' +
          '<span class="khr-xp-pill">+' + (q.xpBonus || 50) + ' XP</span>' +
          '<span class="text-[11px] truncate" style="color:var(--ink-muted);">' + esc(sp.name) + (q.deadline ? ' · ' + esc(q.deadline) : '') + '</span>' +
        '</div>' +
      '</button>';
    }).join('');
  }

  /* ================= ЧИПСЫ ПРИКРЕПЛЁННЫХ ФАЙЛОВ ================= */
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

 /* ================= СИСТЕМНЫЙ ПРОМПТ И GROQ API ================= */
  function buildSystemPrompt() {
    var targetSp = K.getSpace($('chat-target-space') ?$('chat-target-space').value : K.state.activeSpaceId);
    var mem = [];
    if (K.state.quests.length) {
      mem.push('ТЕКУЩИЕ КВЕСТЫ:\n' + K.state.quests.slice(0, 3).map(function (q, i) {
        return (i === 0 ? '[АКТИВНЫЙ] ' : '- ') + q.title + ': ' + q.steps.map(function (s, n) { return (n + 1) + '. ' + s.text; }).join(' | ');
      }).join('\n'));
    }
    if (stepContext) {
      mem.push('РАЗБОР ШАГА: «' + stepContext.stepText + '» из квеста «' + stepContext.questTitle + '». Верни action:"update_step" и заполни details + substeps + timerMin (НЕ создавай новый квест).');
    }

    return [
      'Ты — «Хранитель», персональная ИИ-память и умный помощник. Сегодня: ' + K.todayISO() + '. Активное пространство: ' + targetSp.name + '.',
      'ОБЯЗАТЕЛЬНЫЙ ФОРМАТ ОТВЕТА:',
      '1) СНАЧАЛА напиши 2–3 коротких живых предложения на русском (обычным текстом, БЕЗ JSON и БЕЗ тегов). Никогда не начинай ответ с <hranitel_data>.',
      '2) ВЫБОР ACTION: если просят рецепт, план, инструкцию или цель по шагам — ВСЕГДА ставь "action":"quest" (никогда не ставь "chat", если заполняешь steps!). Для дат и ДР — "action":"reminder". Для файлов/конспектов — "action":"note". Для уточнения текущего квеста — "update_quest" или "update_step".',
      '3) КОМПАКТНОСТЬ JSON (чтобы не обрезался): делай 3–6 лаконичных шагов; в "substeps" максимум 6 коротких пунктов; поле "reminder" добавляй только при action:"reminder".',
      '4) ТАЙМЕРЫ: если шаг длится по времени (варить 20 мин, мариновать 30 мин), пиши число минут в "timerMin".',
      '5) В самом конце строго внутри <hranitel_data>...</hranitel_data> (без ```json) верни валидный компактный JSON:',
      '{"action":"quest|update_quest|update_step|reminder|note|chat","title":"Коротко до 48 симв.","category":"Личное|Семья|Работа|Учёба","deadline":"Сегодня","summary":"Суть в 1 предложении","tags":["тег1","тег2"],"steps":[{"text":"Шаг с глагола","details":"Короткая инструкция","timerMin":0,"substeps":["Пункт 1","Пункт 2"]}],"questions":["Быстрый ответ 1","Быстрый ответ 2"]}',
      mem.length ? ('\nКОНТЕКСТ:\n' + mem.join('\n\n')) : ''
    ].join('\n');
  }

  async function requestGroq(promptText) {
    var recent = K.state.chat
      .filter(function (m) { return m.role === 'user' || m.role === 'bot'; })
      .slice(-6)
      .map(function (m) {
        return { role: m.role === 'bot' ? 'assistant' : 'user', content: m.role === 'bot' ? m.displayText : m.text };
      });

    var payload = {
      max_tokens: 1800,
      messages: [{ role: 'system', content: buildSystemPrompt() }].concat(recent).concat([{ role: 'user', content: promptText }])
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

    // Восстановление оборванного JSON (если модель не дописала до конца)
    var pickStr = function (key) {
      var r = new RegExp('"' + key + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"');
      var hit = txt.match(r);
      return hit ? hit[1].replace(/\\"/g, '"').replace(/\\n/g, ' ').trim() : '';
    };
    var stepsIdx = txt.search(/"steps"\s*:\s*\[/);
    var recoveredSteps = stepsIdx !== -1 ? extractCompleteObjects(txt.slice(stepsIdx)) : [];
    var recoveredTitle = pickStr('title');
    var recoveredSummary = pickStr('summary');

    if (!recoveredTitle && !recoveredSummary && !recoveredSteps.length) return null;
    return {
      action: pickStr('action') || (recoveredSteps.length ? 'quest' : 'chat'),
      title: recoveredTitle,
      category: pickStr('category'),
      deadline: pickStr('deadline'),
      summary: recoveredSummary,
      tags: [],
      reminder: null,
      steps: recoveredSteps,
      questions: []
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

    var p = dataChunk ? tryParseOrRecoverJson(dataChunk) : null;
    if (p && typeof p === 'object') {
      var steps = normSteps(p.steps || []);
      var allowed = ['quest', 'update_quest', 'update_step', 'reminder', 'note', 'chat'];
      var act = allowed.indexOf(String(p.action || '').toLowerCase()) !== -1
        ? String(p.action).toLowerCase()
        : (steps.length ? 'quest' : 'chat');

      // Если есть шаги, а ИИ ошибочно поставил "chat" — автоматически делаем квестом
      if (steps.length && act === 'chat') {
        act = stepContext ? 'update_step' : 'quest';
      }

      var title = String(p.title || userText || 'Запись').trim().slice(0, 56);
      var summary = String(p.summary || display || '').trim().slice(0, 220);
      var safeDisplay = display || summary || (steps.length
        ? ('Готово! Собрал квест «' + title + '» (' + steps.length + ' шагов) и добавил его в раздел Квесты.')
        : 'Готово! Информация обработана.');

      var hasValidReminder = p.reminder && p.reminder.date && /^\d{4}-\d{2}-\d{2}$/.test(String(p.reminder.date));

      return {
        displayText: safeDisplay,
        meta: {
          action: act,
          title: title,
          category: String(p.category || '').trim(),
          deadline: String(p.deadline || '').trim(),
          summary: summary || safeDisplay.slice(0, 200),
          tags: Array.isArray(p.tags) && p.tags.length
            ? p.tags.map(function (t) { return String(t).replace(/^#/, '').trim(); }).filter(Boolean).slice(0, 5)
            : ['Хранитель'],
          reminder: hasValidReminder ? p.reminder : null,
          steps: steps.slice(0, 10),
          questions: Array.isArray(p.questions) ? p.questions.map(String).filter(Boolean).slice(0, 3) : []
        }
      };
    }

    var fallbackText = display.replace(/<hranitel_data>[\s\S]*$/gi, '').trim() ||
      'Ответ ИИ оборвался на полуслове. Попробуйте отправить запрос чуть короче или нажмите «Начать новый диалог».';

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
      var days = 3;
      var dm = userText.match(/через\s+(\d{1,2})\s*д/i);
      if (dm) days = Math.max(0, parseInt(dm[1], 10));
      var dt = K.todayISO(days);
      return {
        displayText: 'Поставил напоминание в Календарь на ' + K.fmtDateShort(dt) + '. Заранее напомню за 3 дня, а за выполнение получишь +15 XP!',
        meta: {
          action: 'reminder',
          title: userText.replace(/^напоминание:\s*/i, '').slice(0, 52),
          category: inferSpaceId(userText),
          deadline: K.fmtDateShort(dt),
          summary: 'Событие в календаре',
          tags: ['Календарь'],
          reminder: { title: userText.replace(/^напоминание:\s*/i, '').slice(0, 52), date: dt, time: '14:00', warnDays: 3 },
          steps: [],
          questions: ['Создай ещё квест для подготовки']
        }
      };
    }

    if (/курин|бедр|рис|маринад|рецепт|готов|блюд|ужин|таймер/i.test(userText)) {
      return {
        displayText: 'Собрал кулинарный квест с граммовками в подпунктах и встроенными таймерами! Нажми ⏱ рядом с шагом, чтобы запустить отсчёт.',
        meta: {
          action: 'quest',
          title: 'Куриные бёдра в маринаде с рисом (4 порции)',
          category: 'Личное',
          deadline: 'Сегодня',
          summary: 'Пошаговый рецепт на 4 порции с таймерами.',
          tags: ['Рецепт', 'Таймер'],
          reminder: null,
          steps: normSteps([
            { text: 'Подготовить ингредиенты на 4 порции', details: 'Отмечайте продукты по мере подготовки:', timerMin: 0, substeps: ['Куриные бёдра — 800 г', 'Рис басмати — 300 г', 'Соевый соус 3 ст. л., чеснок 3 зуб., паприка 1 ч. л.'] },
            { text: 'Замариновать бёдра (30 мин)', details: 'Смешайте маринад, обмажьте курицу и запустите таймер.', timerMin: 30, substeps: [] },
            { text: 'Варить рис под крышкой (15 мин)', details: 'Залейте промытый рис водой 1:1.5 и варите на тихом огне.', timerMin: 15, substeps: [] },
            { text: 'Запечь курицу при 190°C (35 мин)', details: 'До румяной корочки; за 5 мин до конца прозвучит предупреждение.', timerMin: 35, substeps: [] }
          ]),
          questions: ['Пересчитай на 2 порции', 'Перенеси в пространство Семья']
        }
      };
    }

    if (curFiles && curFiles.length && !/цель|квест|план|разб/i.test(userText)) {
      return {
        displayText: 'Изучил прикреплённые файлы и сохранил структурированную выжимку в Базу знаний (+15 XP).',
        meta: {
          action: 'note',
          title: (curFiles[0].name || 'Заметка из файла').slice(0, 52),
          category: inferSpaceId(userText),
          deadline: '',
          summary: 'Конспект по файлу: ' + curFiles.map(function (f) { return f.name; }).join(', '),
          tags: ['Файл', 'Конспект'],
          reminder: null,
          steps: [],
          questions: ['Сделай из этого файла квест по шагам']
        }
      };
    }

    var cleanTitle = userText.replace(/^(работа|учёба|личное|цель):\s*/i, '').trim().slice(0, 50) || 'Новая цель';
    return {
      displayText: 'Разложил цель «' + cleanTitle + '» на конкретные шаги с таймером. Ниже можно сразу перенести квест в нужное пространство!',
      meta: {
        action: 'quest',
        title: cleanTitle,
        category: inferSpaceId(userText),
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

  /* ================= ОТРИСОВКА ЛЕНТЫ ЧАТА ================= */
  function renderChat() {
    var thread = $('chat-thread');
    var hasMsgs = K.state.chat.length > 0;
    if ($('chat-hero-sub-wrap')) $('chat-hero-sub-wrap').classList.toggle('hidden', hasMsgs);
    if ($('chat-prompts')) $('chat-prompts').classList.toggle('hidden', hasMsgs);
    if ($('chat-footer-actions')) $('chat-footer-actions').hidden = !hasMsgs;
    if (!thread) return;

    thread.hidden = !hasMsgs;
    if (!hasMsgs) {
      thread.innerHTML = '';
      renderTopQuests();
      return;
    }

    thread.innerHTML = K.state.chat.map(function (m, idx) {
      var isLast = idx === K.state.chat.length - 1;
      if (m.role === 'user') {
        var fHtml = (m.files && m.files.length)
          ? '<div class="flex flex-wrap gap-1.5 mb-1.5">' + m.files.map(function (fn) { return '<span class="khr-pill !py-0.5 !text-[11px]">📎 ' + esc(fn) + '</span>'; }).join('') + '</div>'
          : '';
        return '<div class="self-end max-w-[88%] px-4 py-3 rounded-2xl rounded-br-sm text-sm whitespace-pre-wrap break-words khr-anim-rise" style="background:var(--pill-active-bg);border:1px solid var(--border-strong);">' +
          fHtml + esc(m.text) +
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
        var qObj = K.state.quests.find(function (x) { return x.id === m.questId; });
        var curSpId = qObj ? qObj.spaceId : 'personal';
        var curSp = K.getSpace(curSpId);
        var spBtns = K.state.spaces.map(function (sp) {
          var isSel = sp.id === curSpId;
          var stStyle = isSel
            ? 'background:var(--pill-active-bg);border-color:var(--border-strong);color:var(--ink);font-weight:600;'
            : 'background:var(--bg-input);border-color:var(--border);color:var(--ink-soft);';
          return '<button type="button" data-move-q-space="' + esc(m.questId) + '|' + esc(sp.id) + '" class="px-2.5 py-1 rounded-lg text-[11px] border transition" style="' + stStyle + '">' + esc(sp.icon) + ' ' + esc(sp.name) + '</button>';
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
          return '<button type="button" data-quick-reply="' + esc(q) + '" class="khr-btn !py-1.5 !px-3 text-xs">💬 ' + esc(q) + '</button>';
        }).join('');
        replyBlock = '<div class="pt-3 mt-1 flex flex-col gap-2" style="border-top:1px solid var(--border-subtle);">' +
          (chips ? '<div class="flex flex-wrap gap-1.5">' + chips + '</div>' : '') +
          '<form data-inline-reply="1" class="flex gap-2">' +
            '<input type="text" placeholder="Ответить на вопросы ИИ вручную…" class="khr-field !py-1.5 !text-xs flex-1">' +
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
    renderTopQuests();
  }

  /* ================= ОТПРАВКА СООБЩЕНИЯ ================= */
  async function sendMessage(forcedText) {
    if (isBusy) return;
    var input = $('chat-input');
    var rawText = (typeof forcedText === 'string' ? forcedText : (input ? input.value : '')).trim();
    if (!rawText && !attachedFiles.length) return;

    var curFiles = attachedFiles.slice();
    var dispText = rawText || ('Прикреплённые файлы (' + curFiles.length + ' шт.)');
    var targetSpaceId = ($('chat-target-space') && $('chat-target-space').value) ||
      (K.state.activeSpaceId !== 'all' ? K.state.activeSpaceId : 'personal');

    K.state.chat.push({
      id: K.uid('m'),
      role: 'user',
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
    var typingEl = document.createElement('div');
    typingEl.className = 'khr-card px-4 py-3 self-start inline-flex gap-1.5 khr-typing';
    typingEl.innerHTML = '<i></i><i></i><i></i>';
    if (thread) {
      thread.hidden = false;
      thread.appendChild(typingEl);
      thread.scrollTop = thread.scrollHeight;
    }

    var fullPrompt = dispText + (curFiles.length
      ? '\n\nПРИКРЕПЛЁННЫЕ ФАЙЛЫ:\n' + curFiles.map(function (f) { return '=== ' + f.name + ' ===\n' + f.text; }).join('\n\n')
      : '');
    var snapStep = stepContext;

    try {
      var parsed;
      if (K.state.aiMode === 'groq') {
        var rawReply = await requestGroq(fullPrompt);
        parsed = parseAiReply(rawReply, dispText, curFiles);
      } else {
        await new Promise(function (r) { setTimeout(r, 300); });
        parsed = buildDemoReply(dispText, curFiles);
      }

      if (typingEl.parentNode) typingEl.remove();

      var meta = parsed.meta;
      var act = meta.action || 'chat';
      var createdQuestId = '';
      var qTitle = meta.title;
      var chosenSpaceId = inferSpaceId(meta.category || dispText, targetSpaceId);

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
          warnDays: Number(meta.reminder.warnDays != null ? meta.reminder.warnDays : 3),
          spaceId: chosenSpaceId,
          done: false,
          xpGiven: false
        });
        K.toast('📅 Напоминание добавлено на ' + K.fmtDateShort(meta.reminder.date));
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
        K.state.quests[0].title = meta.title || K.state.quests[0].title;
        K.state.quests[0].steps = meta.steps;
        qTitle = K.state.quests[0].title;
        K.toast('🔄 Текущий квест обновлён');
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
        action: act,
        displayText: parsed.displayText,
        questTitle: qTitle,
        questId: createdQuestId,
        questions: meta.questions || []
      });
      K.state.history.unshift({
        id: K.uid('h'),
        time: nowLabel(),
        query: dispText,
        reply: parsed.displayText,
        action: act
      });
    } catch (err) {
      if (typingEl.parentNode) typingEl.remove();
      stepContext = null;
      K.state.chat.push({
        id: K.uid('m'),
        role: 'error',
        text: 'Ошибка Groq (' + (err && err.message ? err.message : 'нет ответа') + '). Можно переключиться на автономный Демо-режим:'
      });
    } finally {
      isBusy = false;
      if ($('chat-composer')) $('chat-composer').classList.remove('is-busy');
      K.save();
      K.refreshAll();
    }
  }

  /* ================= ИСТОРИЯ ЗАПРОСОВ ================= */
  function renderHistory() {
    var box = $('history-list');
    if (!box) return;
    var q = ($('history-search') ? $('history-search').value : '').trim().toLowerCase();
    var list = K.state.history.filter(function (h) {
      return !q || (h.query + ' ' + h.reply).toLowerCase().indexOf(q) !== -1;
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
      return '<article class="khr-card p-4 flex flex-col gap-2 khr-anim-rise">' +
        '<div class="flex flex-wrap items-center justify-between gap-2 text-xs">' +
          '<div class="flex items-center gap-2">' +
            '<span class="khr-pill !py-0.5">' + (labels[h.action] || '💬 Чат') + '</span>' +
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

  /* ================= СОБЫТИЯ ЧАТА И ИСТОРИИ ================= */
  function initChatEvents() {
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

    if ($('btn-send')) $('btn-send').onclick = function () { sendMessage(); };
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

    if ($('chat-prompts')) {
      $('chat-prompts').onclick = function (e) {
        var b = e.target.closest('[data-prompt]');
        if (b) sendMessage(b.dataset.prompt);
      };
    }

    if ($('btn-clear-chat')) {
      $('btn-clear-chat').onclick = function () {
        K.state.chat = [];
        K.save();
        K.updateBadges();
        renderChat();
        K.toast('Чат очищен (запросы сохранены в Истории)');
      };
    }

    if ($('chat-thread')) {
      $('chat-thread').onclick = function (e) {
        var mv = e.target.closest('[data-move-q-space]');
        if (mv) {
          var parts = mv.dataset.moveQSpace.split('|');
          var q = K.state.quests.find(function (x) { return x.id === parts[0]; });
          if (q) {
            q.spaceId = parts[1];
            K.save();
            K.renderSpacesUI();
            renderChat();
            var sp = K.getSpace(parts[1]);
            K.toast('Перенесено в ' + sp.icon + ' ' + sp.name);
          }
          return;
        }
        var oq = e.target.closest('[data-open-quest]');
        if (oq) {
          var q2 = K.state.quests.find(function (x) { return x.id === oq.dataset.openQuest; });
          if (q2 && K.state.activeSpaceId !== 'all' && K.state.activeSpaceId !== q2.spaceId) {
            K.setActiveSpace(q2.spaceId);
          }
          K.go('quests');
          return;
        }
        var qr = e.target.closest('[data-quick-reply]');
        if (qr && !isBusy) { sendMessage(qr.dataset.quickReply); return; }

        if (e.target.closest('[data-switch-demo]')) {
          K.state.aiMode = 'demo';
          K.save();
          K.updateBadges();
          K.toast('✨ Автономный Демо-режим включён');
        }
      };

      $('chat-thread').onsubmit = function (e) {
        var f = e.target.closest('[data-inline-reply]');
        if (!f) return;
        e.preventDefault();
        var inp = f.querySelector('input');
        var v = inp ? inp.value.trim() : '';
        if (v && !isBusy) sendMessage(v);
      };
    }

    if ($('chat-top-quests')) {
      $('chat-top-quests').onclick = function (e) {
        var btn = e.target.closest('[data-open-quest]');
        if (!btn) return;
        var q = K.state.quests.find(function (x) { return x.id === btn.dataset.openQuest; });
        if (q && K.state.activeSpaceId !== 'all' && K.state.activeSpaceId !== q.spaceId) {
          K.setActiveSpace(q.spaceId);
        }
        K.go('quests');
      };
    }

    if ($('history-search')) $('history-search').oninput = renderHistory;

    if ($('history-list')) {
      $('history-list').onclick = function (e) {
        var rep = e.target.closest('[data-hist-repeat]');
        if (rep) {
          var item = K.state.history.find(function (h) { return h.id === rep.dataset.histRepeat; });
          if (item) { K.go('chat'); sendMessage(item.query); }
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
        K.toast('Текущий чат очищен');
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
    stepContext = { questId: q.id, stepId: s.id, questTitle: q.title, stepText: s.text };
    K.go('chat');
    sendMessage('Распиши подробно шаг «' + s.text + '» из квеста «' + q.title + '» с подпунктами и таймером (если нужен).');
  };

  K.registerRenderer('chat', renderChat);
  K.registerRenderer('topQuests', renderTopQuests);
  K.registerRenderer('history', renderHistory);

  document.addEventListener('DOMContentLoaded', function () {
    initChatEvents();
    renderChat();
  });
})();
