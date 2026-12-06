/* =========================================================
   ХРАНИТЕЛЬ — Часть 5: Квесты, Календарь, База и Граф
   ========================================================= */
(function () {
  'use strict';

  var K = window.Khr;
  if (!K) return;
  var $ = K.$;
  var esc = K.esc;

  var qFilter = 'all';
  var openSteps = {};
  var editStepId = null;

  var nowDate = new Date();
  var calYear = nowDate.getFullYear();
  var calMonth = nowDate.getMonth();
  var calSelectedDate = '';

  var kbTag = 'Все';

  var gFilter = 'all';
  var gAutoLinks = true;
  var gLinkMode = false;
  var gLinkFirst = null;
  var gNodes = [];
  var gEdges = [];
  var gZoom = 1;
  var gDrag = null;
  var gSelKey = null;

  var TIER_MAP = {
    easy: { label: 'Малое дело', xp: 30 },
    medium: { label: 'Обычный квест', xp: 70 },
    hard: { label: 'Сложный квест', xp: 120 }
  };

  function inActiveSpace(spaceId) {
    return K.state.activeSpaceId === 'all' || spaceId === K.state.activeSpaceId;
  }

  /* =========================================================
     1. КВЕСТЫ (ШКАЛЫ-ИСКРЫ, ИКОНКИ ГРУПП, ТАЙМЕРЫ, XP)
     ========================================================= */
  function renderQuests() {
    var scoped = K.state.quests.filter(function (q) { return inActiveSpace(q.spaceId); });
    var totalSteps = 0, doneSteps = 0, activeQ = 0, doneQ = 0;

    scoped.forEach(function (q) {
      var d = 0;
      q.steps.forEach(function (s) { totalSteps++; if (s.done) { doneSteps++; d++; } });
      if (q.steps.length && d === q.steps.length) doneQ++;
      else activeQ++;
    });

    var pct = totalSteps ? Math.round((doneSteps / totalSteps) * 100) : 0;
    if ($('stat-quests-ratio')) $('stat-quests-ratio').textContent = activeQ + ' / ' + doneQ;
    if ($('stat-done-steps')) $('stat-done-steps').textContent = doneSteps + ' / ' + totalSteps;
    if ($('stat-progress-pct')) $('stat-progress-pct').textContent = pct + '%';
    if ($('stat-progress-bar')) $('stat-progress-bar').style.width = pct + '%';
    if ($('stat-progress-spark')) {
      $('stat-progress-spark').style.left = pct + '%';
      $('stat-progress-spark').classList.toggle('is-hidden', pct <= 1 || pct >= 100);
    }

    document.querySelectorAll('.khr-qfilter').forEach(function (btn) {
      var act = btn.dataset.qfilter === qFilter;
      btn.style.background = act ? 'var(--pill-active-bg)' : 'transparent';
      btn.style.color = act ? 'var(--ink)' : 'var(--ink-muted)';
      btn.style.border = act ? '1px solid var(--border-strong)' : '1px solid transparent';
    });

    var list = scoped.filter(function (q) {
      var isDone = q.steps.length > 0 && q.steps.every(function (s) { return s.done; });
      if (qFilter === 'active') return !isDone;
      if (qFilter === 'completed') return isDone;
      return true;
    });

    var box = $('quests-list');
    if (!box) return;
    if (!list.length) {
      box.innerHTML = '<div class="khr-card p-8 text-center text-sm" style="color:var(--ink-muted);">В этом пространстве пока нет квестов. Создайте цель выше или напишите в Чат.</div>';
      return;
    }

    box.innerHTML = list.map(function (q) {
      var sp = K.getSpace(q.spaceId);
      var tier = TIER_MAP[q.tier] || TIER_MAP.medium;
      var qDone = q.steps.filter(function (s) { return s.done; }).length;
      var qTotal = q.steps.length;
      var members = sp.members && sp.members.length ? sp.members : ['Вы'];

      var stepsHtml = q.steps.map(function (s, idx) {
        var isOpen = !!openSteps[s.id];
        var isEdit = editStepId === s.id;
        var subs = s.substeps || [];
        var subDone = subs.filter(function (x) { return x.done; }).length;

        if (isEdit) {
          return '<form data-save-step="' + esc(q.id + '|' + s.id) + '" class="p-3.5 rounded-xl flex flex-col gap-2" style="background:var(--bg-input);border:1px solid var(--border-strong);">' +
            '<div class="text-xs font-semibold" style="color:var(--accent-light);">Редактирование шага №' + (idx + 1) + '</div>' +
            '<input name="text" required value="' + esc(s.text) + '" class="khr-field !py-2 !text-sm">' +
            '<div class="grid grid-cols-1 sm:grid-cols-3 gap-2">' +
              '<input name="timerMin" type="number" min="0" max="360" value="' + (s.timerMin || 0) + '" placeholder="Таймер (мин)" class="khr-field !py-1.5 !text-xs">' +
              '<select name="doneBy" class="khr-field !py-1.5 !text-xs sm:col-span-2">' +
                '<option value="">Исполнитель не указан</option>' +
                members.map(function (m) { return '<option value="' + esc(m) + '"' + (s.doneBy === m ? ' selected' : '') + '>' + esc(m) + '</option>'; }).join('') +
              '</select>' +
            '</div>' +
            '<textarea name="detail" rows="2" placeholder="Подробности (граммы, советы…)" class="khr-field !py-1.5 !text-xs">' + esc(s.detail || '') + '</textarea>' +
            '<textarea name="subs" rows="3" placeholder="Подквест (каждый подпункт с новой строки)" class="khr-field !py-1.5 !text-xs">' + esc(subs.map(function (x) { return x.text; }).join('\n')) + '</textarea>' +
            '<div class="flex items-center justify-between pt-1">' +
              '<button type="button" data-del-step="' + esc(q.id + '|' + s.id) + '" class="khr-btn khr-btn-danger !py-1 !px-2.5 text-xs">Удалить шаг</button>' +
              '<div class="flex gap-2">' +
                '<button type="button" data-cancel-step="1" class="khr-btn khr-btn-ghost !py-1 !px-3 text-xs">Отмена</button>' +
                '<button type="submit" class="khr-btn khr-btn-primary !py-1 !px-3.5 text-xs">Сохранить</button>' +
              '</div>' +
            '</div>' +
          '</form>';
        }

        var subListHtml = subs.length
          ? '<div class="flex flex-col gap-1.5">' +
              '<div class="text-[11px] font-semibold uppercase tracking-wider" style="color:var(--accent-light);">Подквест (' + subDone + '/' + subs.length + ')</div>' +
              subs.map(function (sb) {
                return '<div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg" style="background:var(--bg-input);border:1px solid var(--border-subtle);">' +
                  '<label class="flex items-center gap-2 cursor-pointer flex-1 min-w-0">' +
                    '<input type="checkbox" class="khr-check !w-4 !h-4 !min-w-[16px]" data-tog-sub="' + esc(q.id + '|' + s.id + '|' + sb.id) + '" ' + (sb.done ? 'checked' : '') + '>' +
                    '<span class="text-xs sm:text-sm truncate ' + (sb.done ? 'line-through opacity-55' : '') + '">' + esc(sb.text) + '</span>' +
                  '</label>' +
                  '<button type="button" data-del-sub="' + esc(q.id + '|' + s.id + '|' + sb.id) + '" class="text-xs px-1 opacity-60 hover:opacity-100">✕</button>' +
                '</div>';
              }).join('') +
            '</div>'
          : '';

        var timerChip = s.timerMin > 0
          ? '<button type="button" data-run-timer="' + esc(q.id + '|' + s.id) + '" class="khr-pill !py-0.5 !px-2 text-[11px] hover:opacity-90" style="border-color:var(--border-strong);color:var(--accent-light);" title="Запустить таймер">⏱ ' + s.timerMin + 'м</button>'
          : '';

        return '<div class="rounded-xl overflow-hidden transition" style="background:var(--bg-input);border:1px solid ' + (isOpen ? 'var(--border-strong)' : 'var(--border-subtle)') + ';">' +
          '<div class="flex items-start gap-2.5 p-3">' +
            '<input type="checkbox" class="khr-check mt-0.5 shrink-0" data-tog-step="' + esc(q.id + '|' + s.id) + '" ' + (s.done ? 'checked' : '') + '>' +
            '<button type="button" data-open-step="' + esc(s.id) + '" class="flex-1 min-w-0 text-left flex flex-wrap items-center gap-2">' +
              '<span class="text-sm leading-snug ' + (s.done ? 'line-through opacity-55' : '') + '">' + esc(s.text) + '</span>' +
              (subs.length ? '<span class="khr-pill !py-0 !px-1.5 text-[10px]">' + subDone + '/' + subs.length + '</span>' : '') +
              (s.doneBy ? '<span class="text-[11px]" style="color:var(--ink-muted);">· ' + esc(s.doneBy) + '</span>' : '') +
            '</button>' +
            '<div class="flex items-center gap-1 shrink-0">' +
              timerChip +
              '<button type="button" data-mv-step="' + esc(q.id + '|' + idx + '|-1') + '" ' + (idx === 0 ? 'disabled' : '') + ' class="khr-btn khr-btn-ghost !p-1 text-[10px] disabled:opacity-25" title="Выше">▲</button>' +
              '<button type="button" data-mv-step="' + esc(q.id + '|' + idx + '|1') + '" ' + (idx === qTotal - 1 ? 'disabled' : '') + ' class="khr-btn khr-btn-ghost !p-1 text-[10px] disabled:opacity-25" title="Ниже">▼</button>' +
              '<button type="button" data-ed-step="' + esc(s.id) + '" class="khr-btn khr-btn-ghost !py-1 !px-2 text-[11px]" title="Изменить шаг">✎</button>' +
              '<button type="button" data-open-step="' + esc(s.id) + '" class="khr-btn khr-btn-ghost !py-1 !px-2 text-[11px]">' + (isOpen ? '▲' : '⌄') + '</button>' +
            '</div>' +
          '</div>' +
          (isOpen
            ? '<div class="px-3.5 pb-3.5 pt-2.5 pl-10 flex flex-col gap-3" style="border-top:1px solid var(--border-subtle);background:rgba(0,0,0,0.12);">' +
                '<p class="text-xs sm:text-sm leading-relaxed m-0" style="color:var(--ink-soft);">' + esc(s.detail || 'Подробностей пока нет — нажмите ✎ или разберите шаг через ИИ.') + '</p>' +
                subListHtml +
                '<form data-add-sub="' + esc(q.id + '|' + s.id) + '" class="flex gap-2">' +
                  '<input type="text" placeholder="+ Добавить подпункт…" class="khr-field !py-1.5 !text-xs flex-1">' +
                  '<button type="submit" class="khr-btn !py-1.5 !px-3 text-xs">+ Подпункт</button>' +
                '</form>' +
                '<div class="flex flex-wrap items-center gap-2">' +
                  '<button type="button" data-ask-step="' + esc(q.id + '|' + s.id) + '" class="khr-btn !py-1.5 !px-3 text-xs">💬 Дополнить шаг через ИИ</button>' +
                '</div>' +
              '</div>'
            : '') +
        '</div>';
      }).join('');

      return '<article class="khr-card p-5 flex flex-col gap-4 khr-anim-rise">' +
        '<div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">' +
          '<div class="min-w-0">' +
            '<h3 class="text-base sm:text-lg font-bold m-0 leading-snug">' +
              '<span class="mr-2">' + esc(sp.icon) + '</span>' + esc(q.title) +
            '</h3>' +
            '<div class="flex flex-wrap items-center gap-2 mt-2">' +
              '<span class="khr-xp-pill">+' + (q.xpBonus || tier.xp) + ' XP' + (q.rewardClaimed ? ' ✓' : '') + '</span>' +
              (q.deadline ? '<span class="khr-pill !py-0.5 text-[11px]">⏱ ' + esc(q.deadline) + '</span>' : '') +
              '<span class="text-xs" style="color:var(--ink-muted);">' + esc(sp.name) + ' · ' + esc(tier.label) + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="flex items-center gap-1.5 shrink-0">' +
            '<button type="button" data-edit-quest="' + esc(q.id) + '" class="khr-btn !py-1.5 !px-2.5 text-xs" title="Редактировать квест">✎</button>' +
            '<button type="button" data-del-quest="' + esc(q.id) + '" class="khr-btn khr-btn-danger !py-1.5 !px-2.5 text-xs" title="Удалить квест">🗑</button>' +
          '</div>' +
        '</div>' +
        K.renderEnergyBarHTML(qDone, qTotal) +
        '<div class="flex flex-col gap-2">' + stepsHtml + '</div>' +
        '<form data-add-step="' + esc(q.id) + '" class="flex gap-2">' +
          '<input name="text" type="text" placeholder="Добавить шаг (укажите «15 мин» для автотаймера)…" class="khr-field !py-2 !text-xs sm:!text-sm flex-1">' +
          '<button type="submit" class="khr-btn !py-2 !px-3.5 text-xs shrink-0">+ Шаг</button>' +
        '</form>' +
      '</article>';
    }).join('');
  }

  function openQuestModal(questId) {
    var q = questId ? K.state.quests.find(function (x) { return x.id === questId; }) : null;
    $('modal-quest-title').textContent = q ? '✎ Редактировать квест' : '🎯 Новый квест';
    $('inp-q-id').value = q ? q.id : '';
    $('inp-q-title').value = q ? q.title : '';
    $('sel-q-space').value = q ? q.spaceId : (K.state.activeSpaceId !== 'all' ? K.state.activeSpaceId : 'personal');
    $('sel-q-tier').value = q ? (q.tier || 'medium') : 'medium';
    $('inp-q-deadline').value = q ? (q.deadline || '') : '';
    $('inp-q-steps').value = q ? q.steps.map(function (s) { return s.text; }).join('\n') : '';
    K.openModal('modal-quest');
  }

  function handleStepToggle(quest, step, checked) {
    step.done = checked;
    if (checked) {
      if (!step.doneBy) step.doneBy = K.state.userName || 'Вы';
      if (!step.xpGiven) {
        step.xpGiven = true;
        K.addXp(10, 'шаг выполнен');
      }
      if (step.timerMin > 0) {
        K.startTimer(step.text, step.timerMin, quest.id, step.id);
      }
    } else if (step.xpGiven) {
      step.xpGiven = false;
      K.addXp(-10);
    }

    var allDone = quest.steps.length > 0 && quest.steps.every(function (s) { return s.done; });
    if (allDone && !quest.rewardClaimed) {
      quest.rewardClaimed = true;
      K.addXp(quest.xpBonus || 70, 'квест «' + quest.title.slice(0, 26) + '» завершён!');
    } else if (!allDone && quest.rewardClaimed) {
      quest.rewardClaimed = false;
      K.addXp(-(quest.xpBonus || 70));
    }
  }

  /* =========================================================
     2. КАЛЕНДАРЬ И НАПОМИНАНИЯ (+15 XP)
     ========================================================= */
  var MONTHS_RU = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

  function renderCalendar() {
    if ($('cal-month-title')) $('cal-month-title').textContent = MONTHS_RU[calMonth] + ' ' + calYear;

    var grid = $('cal-grid');
    if (grid) {
      var first = new Date(calYear, calMonth, 1);
      var offset = (first.getDay() + 6) % 7;
      var daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
      var today = K.todayISO();
      var byDate = {};

      K.state.reminders.forEach(function (r) {
        if (!inActiveSpace(r.spaceId)) return;
        byDate[r.date] = (byDate[r.date] || 0) + 1;
      });

      var cells = [];
      for (var i = 0; i < offset; i++) cells.push('<div></div>');
      for (var d = 1; d <= daysInMonth; d++) {
        var iso = calYear + '-' + String(calMonth + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
        var cls = 'khr-cal-day' + (iso === today ? ' is-today' : '') + (iso === calSelectedDate ? ' is-selected' : '');
        cells.push(
          '<button type="button" data-cal-day="' + iso + '" class="' + cls + '">' +
            '<span>' + d + '</span>' +
            (byDate[iso] ? '<i class="khr-cal-dot"></i>' : '') +
          '</button>'
        );
      }
      grid.innerHTML = cells.join('');
    }

    if ($('cal-list-title')) {
      $('cal-list-title').textContent = calSelectedDate
        ? ('События на ' + K.fmtDateShort(calSelectedDate))
        : 'Ближайшие и все события';
    }
    if ($('btn-cal-clear-filter')) {
      $('btn-cal-clear-filter').classList.toggle('hidden', !calSelectedDate);
    }

    var list = K.state.reminders
      .filter(function (r) {
        return inActiveSpace(r.spaceId) && (!calSelectedDate || r.date === calSelectedDate);
      })
      .sort(function (a, b) {
        if (a.done !== b.done) return a.done ? 1 : -1;
        return (a.date + a.time).localeCompare(b.date + b.time);
      });

    var box = $('cal-events-list');
    if (!box) return;
    if (!list.length) {
      box.innerHTML = '<div class="khr-card p-7 text-center text-sm" style="color:var(--ink-muted);">Событий пока нет. Добавьте дату в форме слева или через Чат.</div>';
      return;
    }

    box.innerHTML = list.map(function (r) {
      var sp = K.getSpace(r.spaceId);
      var diff = K.daysDiff(r.date);
      var rel = diff < 0 ? 'Просрочено' : diff === 0 ? 'Сегодня' : diff === 1 ? 'Завтра' : ('Через ' + diff + ' дн.');
      return '<article class="khr-card p-4 flex items-start justify-between gap-3 khr-anim-rise">' +
        '<div class="flex items-start gap-3 min-w-0">' +
          '<input type="checkbox" class="khr-check mt-0.5 shrink-0" data-tog-rem="' + esc(r.id) + '" ' + (r.done ? 'checked' : '') + '>' +
          '<div class="min-w-0">' +
            '<div class="text-sm sm:text-base font-semibold ' + (r.done ? 'line-through opacity-55' : '') + '">' +
              '<span class="mr-1.5">' + esc(sp.icon) + '</span>' + esc(r.title) +
            '</div>' +
            '<div class="flex flex-wrap items-center gap-2 mt-1.5">' +
              '<span class="khr-pill !py-0.5 text-[11px]">' + esc(rel + ' · ' + K.fmtDateShort(r.date) + (r.time ? ' · ' + r.time : '')) + '</span>' +
              '<span class="text-[11px]" style="color:var(--ink-muted);">' + esc(sp.name) + '</span>' +
            '</div>' +
            (r.warnDays > 0 ? '<div class="text-[11px] mt-1.5" style="color:var(--ink-muted);">Предупредить заранее: за ' + r.warnDays + ' дн.</div>' : '') +
          '</div>' +
        '</div>' +
        '<div class="flex flex-col items-end gap-2 shrink-0">' +
          '<span class="khr-xp-pill">+15 XP' + (r.xpGiven ? ' ✓' : '') + '</span>' +
          '<button type="button" data-del-rem="' + esc(r.id) + '" class="khr-btn khr-btn-danger !py-1 !px-2 text-xs">🗑</button>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  /* =========================================================
     3. БАЗА ЗНАНИЙ (+15 XP ЗА НОВУЮ ЗАМЕТКУ)
     ========================================================= */
  function renderKnowledge() {
    var scoped = K.state.notes.filter(function (n) { return inActiveSpace(n.spaceId); });
    var tags = ['Все'];
    scoped.forEach(function (n) {
      (n.tags || []).forEach(function (t) { if (tags.indexOf(t) === -1) tags.push(t); });
    });
    if (tags.indexOf(kbTag) === -1) kbTag = 'Все';

    var tagsBar = $('kb-tags-bar');
    if (tagsBar) {
      tagsBar.innerHTML = tags.map(function (t) {
        var act = t === kbTag;
        var st = act
          ? 'background:var(--pill-active-bg);border-color:var(--border-strong);color:var(--ink);font-weight:600;'
          : 'background:var(--bg-input);border-color:var(--border);color:var(--ink-soft);';
        return '<button type="button" data-kb-tag="' + esc(t) + '" class="px-3 py-1 rounded-full text-xs border transition" style="' + st + '">' + esc(t) + '</button>';
      }).join('');
    }

    var q = ($('kb-search') ? $('kb-search').value : '').trim().toLowerCase();
    var arr = scoped.filter(function (n) {
      var okTag = kbTag === 'Все' || (n.tags || []).indexOf(kbTag) !== -1;
      var okQ = !q || (n.title + ' ' + n.summary + ' ' + (n.tags || []).join(' ')).toLowerCase().indexOf(q) !== -1;
      return okTag && okQ;
    });

    var box = $('kb-cards-list');
    if (!box) return;
    if (!arr.length) {
      box.innerHTML = '<div class="md:col-span-2 khr-card p-8 text-center text-sm" style="color:var(--ink-muted);">Заметок пока нет. Нажмите «+ Новая заметка» или отправьте конспект в Чат.</div>';
      return;
    }

    box.innerHTML = arr.map(function (n) {
      var sp = K.getSpace(n.spaceId);
      var key = 'note:' + n.id;
      var links = K.state.manualLinks.filter(function (l) { return l.from === key || l.to === key; });
      var linksHtml = links.map(function (l) {
        var other = l.from === key ? l.to : l.from;
        var info = resolveNodeInfo(other);
        return info ? '<span class="khr-pill !py-0.5 text-[11px]">🔗 ' + esc(info.shortTitle) + '</span>' : '';
      }).join('');

      return '<article class="khr-card khr-card-hover p-5 flex flex-col justify-between gap-3 khr-anim-rise">' +
        '<div>' +
          '<div class="flex items-center justify-between gap-2 text-xs mb-2" style="color:var(--ink-muted);">' +
            '<span class="khr-pill !py-0.5 text-[11px]">' + esc(sp.icon + ' ' + sp.name) + '</span>' +
            '<span>' + esc(K.fmtDateShort(n.createdAt) || 'Сегодня') + '</span>' +
          '</div>' +
          '<h3 class="text-base font-bold m-0">' + esc(sp.icon + ' ' + n.title) + '</h3>' +
          '<p class="text-xs sm:text-sm mt-2 leading-relaxed m-0" style="color:var(--ink-soft);">' + esc(n.summary) + '</p>' +
          (linksHtml ? '<div class="flex flex-wrap gap-1.5 mt-3">' + linksHtml + '</div>' : '') +
        '</div>' +
        '<div class="flex flex-wrap items-center justify-between gap-2 pt-3" style="border-top:1px solid var(--border-subtle);">' +
          '<div class="flex flex-wrap gap-1">' +
            (n.tags || []).map(function (t) { return '<span class="khr-pill !py-0.5 !px-2 text-[11px]">#' + esc(t) + '</span>'; }).join('') +
          '</div>' +
          '<div class="flex items-center gap-1.5">' +
            '<button type="button" data-note-graph="' + esc(n.id) + '" class="khr-btn !py-1 !px-2.5 text-xs">🕸️ Граф</button>' +
            '<button type="button" data-note-edit="' + esc(n.id) + '" class="khr-btn !py-1 !px-2.5 text-xs">✎</button>' +
            '<button type="button" data-note-del="' + esc(n.id) + '" class="khr-btn khr-btn-danger !py-1 !px-2 text-xs">🗑</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  function openNoteModal(noteId) {
    var n = noteId ? K.state.notes.find(function (x) { return x.id === noteId; }) : null;
    $('modal-note-title').textContent = n ? '✎ Редактировать заметку' : '📚 Новая заметка';
    $('inp-n-id').value = n ? n.id : '';
    $('inp-n-title').value = n ? n.title : '';
    $('sel-n-space').value = n ? n.spaceId : (K.state.activeSpaceId !== 'all' ? K.state.activeSpaceId : 'personal');
    $('inp-n-summary').value = n ? n.summary : '';
    $('inp-n-tags').value = n ? (n.tags || []).join(', ') : '';
    K.openModal('modal-note');
  }

  /* =========================================================
     4. ИНТЕРАКТИВНЫЙ ГРАФ СВЯЗЕЙ (ТЁМНАЯ + СВЕТЛАЯ ТЕМА)
     ========================================================= */
  function resolveNodeInfo(key) {
    if (!key) return null;
    if (key.indexOf('note:') === 0) {
      var n = K.state.notes.find(function (x) { return x.id === key.slice(5); });
      if (!n) return null;
      var spN = K.getSpace(n.spaceId);
      return { key: key, kind: 'note', obj: n, space: spN, title: spN.icon + ' ' + n.title, shortTitle: n.title.slice(0, 24) };
    }
    if (key.indexOf('quest:') === 0) {
      var q = K.state.quests.find(function (x) { return x.id === key.slice(6); });
      if (!q) return null;
      var spQ = K.getSpace(q.spaceId);
      return { key: key, kind: 'quest', obj: q, space: spQ, title: spQ.icon + ' ' + q.title, shortTitle: q.title.slice(0, 24) };
    }
    return null;
  }

  function addManualLink(a, b, label) {
    if (!a || !b || a === b) return false;
    var exists = K.state.manualLinks.some(function (l) {
      return (l.from === a && l.to === b) || (l.from === b && l.to === a);
    });
    if (exists) { K.toast('Эти узлы уже соединены'); return false; }
    K.state.manualLinks.push({ id: K.uid('lnk'), from: a, to: b, label: (label || 'связь').trim() });
    K.save();
    buildGraph();
    renderGraphInspector();
    K.toast('🔗 Узлы соединены!');
    return true;
  }

  function buildGraph() {
    var cv = $('kb-graph-canvas');
    var w = (cv && cv.clientWidth) || 680;
    var h = (cv && cv.clientHeight) || 440;
    var prev = {};
    gNodes.forEach(function (n) { prev[n.key] = { x: n.x, y: n.y }; });

    var items = [];
    if (gFilter !== 'quest') {
      K.state.notes.forEach(function (n) {
        if (!inActiveSpace(n.spaceId)) return;
        var sp = K.getSpace(n.spaceId);
        items.push({
          key: 'note:' + n.id, id: n.id, kind: 'note', spaceId: n.spaceId, icon: sp.icon,
          title: n.title, summary: n.summary, tags: n.tags || []
        });
      });
    }
    if (gFilter !== 'note') {
      K.state.quests.forEach(function (q) {
        if (!inActiveSpace(q.spaceId)) return;
        var sp = K.getSpace(q.spaceId);
        var d = q.steps.filter(function (s) { return s.done; }).length;
        items.push({
          key: 'quest:' + q.id, id: q.id, kind: 'quest', spaceId: q.spaceId, icon: sp.icon,
          title: q.title, summary: 'Квест (' + sp.name + '): выполнено ' + d + ' из ' + q.steps.length + ' шагов.',
          tags: [sp.name]
        });
      });
    }

    gNodes = items.map(function (it, i) {
      var ang = (i / Math.max(items.length, 1)) * Math.PI * 2;
      var rad = Math.min(w, h) * 0.28;
      var p = prev[it.key];
      return Object.assign({}, it, {
        x: p ? p.x : (w / 2 + Math.cos(ang) * rad),
        y: p ? p.y : (h / 2 + Math.sin(ang) * rad),
        vx: 0, vy: 0
      });
    });

    var byKey = {};
    gNodes.forEach(function (n) { byKey[n.key] = n; });
    gEdges = [];

    K.state.manualLinks.forEach(function (l) {
      if (byKey[l.from] && byKey[l.to]) {
        gEdges.push({ source: byKey[l.from], target: byKey[l.to], label: l.label || '', manual: true });
      }
    });

    if (gAutoLinks) {
      for (var i = 0; i < gNodes.length; i++) {
        for (var j = i + 1; j < gNodes.length; j++) {
          var a = gNodes[i], b = gNodes[j];
          var already = gEdges.some(function (e) {
            return (e.source.key === a.key && e.target.key === b.key) || (e.source.key === b.key && e.target.key === a.key);
          });
          if (already) continue;
          if (a.spaceId === b.spaceId) {
            gEdges.push({ source: a, target: b, label: '', manual: false });
          }
        }
      }
    }

    if (gSelKey && !byKey[gSelKey]) gSelKey = null;
  }

  function stepGraphPhysics() {
    var cv = $('kb-graph-canvas');
    var w = (cv && cv.clientWidth) || 680;
    var h = (cv && cv.clientHeight) || 440;

    for (var i = 0; i < gNodes.length; i++) {
      var a = gNodes[i];
      if (gDrag && gDrag.key === a.key) continue;
      a.vx += (w / 2 - a.x) * 0.0028;
      a.vy += (h / 2 - a.y) * 0.0028;
      for (var j = 0; j < gNodes.length; j++) {
        if (i === j) continue;
        var b = gNodes[j];
        var dx = a.x - b.x, dy = a.y - b.y;
        var dist = Math.hypot(dx, dy) || 1;
        if (dist < 155) {
          var f = (155 - dist) * 0.022;
          a.vx += (dx / dist) * f;
          a.vy += (dy / dist) * f;
        }
      }
    }

    gEdges.forEach(function (e) {
      var dx = e.target.x - e.source.x, dy = e.target.y - e.source.y;
      var dist = Math.hypot(dx, dy) || 1;
      var pull = (dist - 140) * (e.manual ? 0.007 : 0.0025);
      if (!gDrag || gDrag.key !== e.source.key) { e.source.vx += (dx / dist) * pull; e.source.vy += (dy / dist) * pull; }
      if (!gDrag || gDrag.key !== e.target.key) { e.target.vx -= (dx / dist) * pull; e.target.vy -= (dy / dist) * pull; }
    });

    gNodes.forEach(function (n) {
      if (gDrag && gDrag.key === n.key) return;
      n.vx *= 0.84; n.vy *= 0.84;
      n.x = Math.max(60, Math.min(w - 60, n.x + n.vx));
      n.y = Math.max(44, Math.min(h - 44, n.y + n.vy));
    });
  }

  function drawGraph() {
    var cv = $('kb-graph-canvas');
    if (!cv) return;
    var ctx = cv.getContext('2d');
    var w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;

    var dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }

    var isLight = document.documentElement.getAttribute('data-theme') === 'light';
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    ctx.scale(gZoom, gZoom);
    ctx.translate(-w / 2, -h / 2);

    gEdges.forEach(function (e) {
      var active = gSelKey && (e.source.key === gSelKey || e.target.key === gSelKey);
      ctx.save();
      ctx.beginPath();
      if (!e.manual) ctx.setLineDash([4, 5]);
      ctx.moveTo(e.source.x, e.source.y);
      ctx.lineTo(e.target.x, e.target.y);
      ctx.strokeStyle = e.manual
        ? (active ? '#E879F9' : (isLight ? 'rgba(124,58,237,0.75)' : 'rgba(192,132,252,0.72)'))
        : (isLight ? 'rgba(124,58,237,0.20)' : 'rgba(167,139,250,0.18)');
      ctx.lineWidth = e.manual ? (active ? 2.6 : 1.9) : 1.1;
      ctx.stroke();

      if (e.manual && e.label) {
        ctx.font = '11px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = isLight ? '#6D28D9' : '#E9D5FF';
        ctx.fillText(e.label, (e.source.x + e.target.x) / 2, (e.source.y + e.target.y) / 2 - 6);
      }
      ctx.restore();
    });

    gNodes.forEach(function (n) {
      var isSel = gSelKey === n.key;
      var isFirst = gLinkMode && gLinkFirst === n.key;
      var col = n.kind === 'quest' ? '#E879F9' : '#A855F7';

      if (isSel || isFirst) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, 20, 0, Math.PI * 2);
        ctx.fillStyle = isLight ? 'rgba(147,51,234,0.18)' : 'rgba(232,121,249,0.22)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(n.x, n.y, 13, 0, Math.PI * 2);
        ctx.strokeStyle = '#FAF5FF';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(n.x, n.y, isSel ? 9 : 7.5, 0, Math.PI * 2);
      ctx.fillStyle = isFirst ? '#FAF5FF' : col;
      ctx.shadowColor = col;
      ctx.shadowBlur = isLight ? 6 : 14;
      ctx.fill();
      ctx.shadowBlur = 0;

      var lbl = n.icon + ' ' + (n.title.length > 22 ? n.title.slice(0, 21) + '…' : n.title);
      ctx.font = (isSel ? '600 ' : '500 ') + '12px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = isSel ? (isLight ? '#1D1433' : '#F5F2FF') : (isLight ? '#4A3D6B' : '#C8BFE0');
      ctx.fillText(lbl, n.x, n.y + 24);
    });

    ctx.restore();
  }

  function renderGraphInspector() {
    document.querySelectorAll('.khr-gfilter').forEach(function (b) {
      var act = b.dataset.gfilter === gFilter;
      b.style.background = act ? 'var(--pill-active-bg)' : 'transparent';
      b.style.color = act ? 'var(--ink)' : 'var(--ink-muted)';
    });

    var info = resolveNodeInfo(gSelKey);
    var ctrl = $('graph-inspector-controls');
    if (!info) {
      if ($('graph-detail-title')) $('graph-detail-title').textContent = 'Выберите узел на графе';
      if ($('graph-detail-summary')) $('graph-detail-summary').textContent = 'Нажмите на любой узел слева, чтобы увидеть детали, отредактировать запись или соединить её с квестом.';
      if ($('graph-detail-tags')) $('graph-detail-tags').innerHTML = '';
      if (ctrl) ctrl.classList.add('hidden');
      return;
    }

    if ($('graph-detail-title')) $('graph-detail-title').textContent = info.title;
    if ($('graph-detail-summary')) {
      $('graph-detail-summary').textContent = info.kind === 'note'
        ? info.obj.summary
        : ('Квест в пространстве «' + info.space.name + '». Выполняйте шаги и получайте +' + (info.obj.xpBonus || 70) + ' XP.');
    }
    if ($('graph-detail-tags')) {
      var tgs = info.kind === 'note' ? (info.obj.tags || []) : [info.space.name];
      $('graph-detail-tags').innerHTML = tgs.map(function (t) {
        return '<span class="khr-pill !py-0.5 !px-2 text-[11px]">#' + esc(t) + '</span>';
      }).join('');
    }
    if (ctrl) ctrl.classList.remove('hidden');

    // Превью связанного квеста (или самого квеста) с контрастной шкалой-искрой
    var preview = $('graph-linked-preview');
    if (preview) {
      var qPreview = info.kind === 'quest' ? info.obj : null;
      if (!qPreview) {
        var relLink = K.state.manualLinks.find(function (l) {
          return (l.from === info.key && l.to.indexOf('quest:') === 0) ||
                 (l.to === info.key && l.from.indexOf('quest:') === 0);
        });
        if (relLink) {
          var qk = relLink.from === info.key ? relLink.to : relLink.from;
          var qi = resolveNodeInfo(qk);
          if (qi) qPreview = qi.obj;
        }
      }
      if (qPreview) {
        var qSp = K.getSpace(qPreview.spaceId);
        var qd = qPreview.steps.filter(function (s) { return s.done; }).length;
        preview.innerHTML = '<div class="p-3 rounded-xl flex flex-col gap-2" style="background:var(--bg-input);border:1px solid var(--border);">' +
          '<div class="text-[11px]" style="color:var(--ink-muted);">' + (info.kind === 'quest' ? 'Прогресс квеста:' : 'Связано с квестом:') + '</div>' +
          '<div class="text-xs font-semibold truncate">' + esc(qSp.icon + ' ' + qPreview.title) + '</div>' +
          K.renderEnergyBarHTML(qd, qPreview.steps.length, { small: true }) +
          '<div><span class="khr-xp-pill">+' + (qPreview.xpBonus || 70) + ' XP</span></div>' +
        '</div>';
      } else {
        preview.innerHTML = '';
      }
    }

    // Список доступных узлов для ручной связи
    var sel = $('sel-graph-target');
    if (sel) {
      var others = K.state.quests.map(function (q) {
        var s = K.getSpace(q.spaceId);
        return { key: 'quest:' + q.id, lbl: s.icon + ' [Квест] ' + q.title };
      }).concat(K.state.notes.map(function (n) {
        var s = K.getSpace(n.spaceId);
        return { key: 'note:' + n.id, lbl: s.icon + ' [Заметка] ' + n.title };
      })).filter(function (x) { return x.key !== info.key; });

      sel.innerHTML = others.length
        ? others.map(function (o) { return '<option value="' + esc(o.key) + '">' + esc(o.lbl) + '</option>'; }).join('')
        : '<option value="">Нет других узлов</option>';
    }

    // Список ручных связей узла
    var linksBox = $('graph-node-links');
    if (linksBox) {
      var myLinks = K.state.manualLinks.filter(function (l) { return l.from === info.key || l.to === info.key; });
      linksBox.innerHTML = myLinks.length
        ? myLinks.map(function (l) {
            var other = resolveNodeInfo(l.from === info.key ? l.to : l.from);
            if (!other) return '';
            return '<div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs" style="background:var(--bg-input);border:1px solid var(--border-subtle);">' +
              '<span class="truncate">' + esc(other.title) + (l.label ? ' <i style="color:var(--accent-light);">(' + esc(l.label) + ')</i>' : '') + '</span>' +
              '<button type="button" data-del-link="' + esc(l.id) + '" class="px-1 opacity-60 hover:opacity-100">✕</button>' +
            '</div>';
          }).join('')
        : '<div class="text-xs" style="color:var(--ink-muted);">Ручных связей пока нет.</div>';
    }
  }

  function updateLinkModeUI() {
    var btn = $('btn-graph-link-mode');
    if (btn) {
      btn.textContent = '🔗 Связывание: ' + (gLinkMode ? 'ВКЛ' : 'ВЫКЛ');
      btn.classList.toggle('khr-btn-primary', gLinkMode);
    }
    if ($('graph-link-banner')) $('graph-link-banner').classList.toggle('hidden', !gLinkMode);
    if (gLinkMode && $('graph-link-hint')) {
      var info = resolveNodeInfo(gLinkFirst);
      $('graph-link-hint').textContent = info
        ? ('Выбран: ' + info.title + '. Теперь нажмите на второй узел!')
        : 'Нажмите на первый узел, затем на второй, чтобы соединить их вручную.';
    }
  }

  function renderGraphFull() {
    buildGraph();
    renderGraphInspector();
    drawGraph();
  }

  /* =========================================================
     5. СОБЫТИЯ ВСЕХ ЭКРАНОВ И ЗАПУСК
     ========================================================= */
  function initViewsEvents() {
    // --- Быстрое и подробное создание квестов ---
    function quickAddQuest() {
      var inp = $('quick-quest-input');
      var title = inp ? inp.value.trim() : '';
      if (!title) return;
      var spId = K.state.activeSpaceId !== 'all' ? K.state.activeSpaceId : 'personal';
      K.state.quests.unshift({
        id: K.uid('q'), title: title, spaceId: spId, tier: 'medium', xpBonus: 70,
        rewardClaimed: false, deadline: 'Активно', createdAt: K.todayISO(),
        steps: [
          { id: K.uid('st'), text: 'Первый шаг к цели', done: false, xpGiven: false, detail: '', substeps: [], timerMin: 0, doneBy: '' }
        ]
      });
      inp.value = '';
      K.save();
      K.refreshAll();
      K.toast('🎯 Квест создан');
    }

    if ($('btn-quick-quest-add')) $('btn-quick-quest-add').onclick = quickAddQuest;
    if ($('quick-quest-input')) {
      $('quick-quest-input').addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); quickAddQuest(); }
      });
    }
    if ($('btn-open-new-quest')) $('btn-open-new-quest').onclick = function () { openQuestModal(null); };

    if ($('form-quest')) {
      $('form-quest').onsubmit = function (e) {
        e.preventDefault();
        var id = $('inp-q-id').value.trim();
        var title = $('inp-q-title').value.trim();
        if (!title) return;
        var spId = $('sel-q-space').value || 'personal';
        var tierKey = $('sel-q-tier').value || 'medium';
        var tier = TIER_MAP[tierKey] || TIER_MAP.medium;
        var deadline = $('inp-q-deadline').value.trim();
        var lines = $('inp-q-steps').value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);

        if (id) {
          var q = K.state.quests.find(function (x) { return x.id === id; });
          if (q) {
            q.title = title; q.spaceId = spId; q.tier = tierKey; q.xpBonus = tier.xp; q.deadline = deadline;
            if (lines.length) {
              var oldMap = {};
              q.steps.forEach(function (s) { oldMap[s.text] = s; });
              q.steps = lines.map(function (l) {
                return oldMap[l] || { id: K.uid('st'), text: l, done: false, xpGiven: false, detail: '', substeps: [], timerMin: K.parseTimerMinutes(l), doneBy: '' };
              });
            }
          }
          K.toast('Квест обновлён ✓');
        } else {
          K.state.quests.unshift({
            id: K.uid('q'), title: title, spaceId: spId, tier: tierKey, xpBonus: tier.xp,
            rewardClaimed: false, deadline: deadline || 'Активно', createdAt: K.todayISO(),
            steps: (lines.length ? lines : ['Начать выполнение']).map(function (l) {
              return { id: K.uid('st'), text: l, done: false, xpGiven: false, detail: '', substeps: [], timerMin: K.parseTimerMinutes(l), doneBy: '' };
            })
          });
          K.toast('🎯 Квест создан');
        }
        K.save(); K.closeAllModals(); K.refreshAll();
      };
    }

    document.querySelectorAll('.khr-qfilter').forEach(function (btn) {
      btn.onclick = function () { qFilter = btn.dataset.qfilter; renderQuests(); };
    });

    if ($('quests-list')) {
      $('quests-list').onchange = function (e) {
        var subCb = e.target.closest('[data-tog-sub]');
        if (subCb) {
          var p = subCb.dataset.togSub.split('|');
          var q = K.state.quests.find(function (x) { return x.id === p[0]; });
          var s = q && q.steps.find(function (x) { return x.id === p[1]; });
          var sb = s && (s.substeps || []).find(function (x) { return x.id === p[2]; });
          if (sb) {
            sb.done = subCb.checked;
            if (s.substeps.length && s.substeps.every(function (x) { return x.done; }) && !s.done) {
              handleStepToggle(q, s, true);
            }
            K.save(); K.refreshAll();
          }
          return;
        }
        var stCb = e.target.closest('[data-tog-step]');
        if (stCb) {
          var p2 = stCb.dataset.togStep.split('|');
          var q2 = K.state.quests.find(function (x) { return x.id === p2[0]; });
          var s2 = q2 && q2.steps.find(function (x) { return x.id === p2[1]; });
          if (q2 && s2) {
            handleStepToggle(q2, s2, stCb.checked);
            K.save(); K.refreshAll();
          }
        }
      };

      $('quests-list').onclick = function (e) {
        var tmr = e.target.closest('[data-run-timer]');
        if (tmr) {
          var tp = tmr.dataset.runTimer.split('|');
          var tq = K.state.quests.find(function (x) { return x.id === tp[0]; });
          var ts = tq && tq.steps.find(function (x) { return x.id === tp[1]; });
          if (ts && ts.timerMin > 0) K.startTimer(ts.text, ts.timerMin, tq.id, ts.id);
          return;
        }
        var mv = e.target.closest('[data-mv-step]');
        if (mv) {
          var mp = mv.dataset.mvStep.split('|');
          var mq = K.state.quests.find(function (x) { return x.id === mp[0]; });
          var idx = Number(mp[1]), nIdx = idx + Number(mp[2]);
          if (mq && nIdx >= 0 && nIdx < mq.steps.length) {
            var tmp = mq.steps[idx]; mq.steps[idx] = mq.steps[nIdx]; mq.steps[nIdx] = tmp;
            K.save(); renderQuests();
          }
          return;
        }
        var edS = e.target.closest('[data-ed-step]');
        if (edS) { editStepId = edS.dataset.edStep; openSteps[editStepId] = true; renderQuests(); return; }
        if (e.target.closest('[data-cancel-step]')) { editStepId = null; renderQuests(); return; }

        var delS = e.target.closest('[data-del-step]');
        if (delS) {
          var dp = delS.dataset.delStep.split('|');
          var dq = K.state.quests.find(function (x) { return x.id === dp[0]; });
          if (dq) { dq.steps = dq.steps.filter(function (s) { return s.id !== dp[1]; }); editStepId = null; K.save(); K.refreshAll(); }
          return;
        }
        var delSub = e.target.closest('[data-del-sub]');
        if (delSub) {
          var sp = delSub.dataset.delSub.split('|');
          var sq = K.state.quests.find(function (x) { return x.id === sp[0]; });
          var ss = sq && sq.steps.find(function (x) { return x.id === sp[1]; });
          if (ss) { ss.substeps = (ss.substeps || []).filter(function (x) { return x.id !== sp[2]; }); K.save(); renderQuests(); }
          return;
        }
        var opS = e.target.closest('[data-open-step]');
        if (opS) { openSteps[opS.dataset.openStep] = !openSteps[opS.dataset.openStep]; renderQuests(); return; }

        var askS = e.target.closest('[data-ask-step]');
        if (askS) {
          var ap = askS.dataset.askStep.split('|');
          if (K.askStepInChat) K.askStepInChat(ap[0], ap[1]);
          return;
        }
        var edQ = e.target.closest('[data-edit-quest]');
        if (edQ) { openQuestModal(edQ.dataset.editQuest); return; }

        var delQ = e.target.closest('[data-del-quest]');
        if (delQ) {
          if (!confirm('Удалить этот квест?')) return;
          var qid = delQ.dataset.delQuest;
          var qKey = 'quest:' + qid;
          K.state.quests = K.state.quests.filter(function (q) { return q.id !== qid; });
          K.state.manualLinks = K.state.manualLinks.filter(function (l) { return l.from !== qKey && l.to !== qKey; });
          K.save(); K.refreshAll(); K.toast('Квест удалён');
        }
      };

      $('quests-list').onsubmit = function (e) {
        var saveF = e.target.closest('[data-save-step]');
        if (saveF) {
          e.preventDefault();
          var p = saveF.dataset.saveStep.split('|');
          var q = K.state.quests.find(function (x) { return x.id === p[0]; });
          var s = q && q.steps.find(function (x) { return x.id === p[1]; });
          if (s) {
            s.text = saveF.elements.text.value.trim() || s.text;
            s.detail = saveF.elements.detail.value.trim();
            s.timerMin = Math.max(0, parseInt(saveF.elements.timerMin.value, 10) || 0);
            s.doneBy = saveF.elements.doneBy.value || '';
            var doneMap = {};
            (s.substeps || []).forEach(function (x) { doneMap[x.text] = x.done; });
            s.substeps = saveF.elements.subs.value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean)
              .map(function (l) { return { id: K.uid('ss'), text: l, done: !!doneMap[l] }; });
            editStepId = null; K.save(); renderQuests(); K.toast('Шаг сохранён ✓');
          }
          return;
        }
        var subF = e.target.closest('[data-add-sub]');
        if (subF) {
          e.preventDefault();
          var v = subF.querySelector('input').value.trim();
          if (!v) return;
          var sp = subF.dataset.addSub.split('|');
          var sq = K.state.quests.find(function (x) { return x.id === sp[0]; });
          var ss = sq && sq.steps.find(function (x) { return x.id === sp[1]; });
          if (ss) { ss.substeps = ss.substeps || []; ss.substeps.push({ id: K.uid('ss'), text: v, done: false }); K.save(); renderQuests(); }
          return;
        }
        var addF = e.target.closest('[data-add-step]');
        if (addF) {
          e.preventDefault();
          var tv = addF.elements.text.value.trim();
          if (!tv) return;
          var aq = K.state.quests.find(function (x) { return x.id === addF.dataset.addStep; });
          if (aq) {
            aq.steps.push({
              id: K.uid('st'), text: tv, done: false, xpGiven: false,
              detail: '', substeps: [], timerMin: K.parseTimerMinutes(tv), doneBy: ''
            });
            K.save(); K.refreshAll();
          }
        }
      };
    }

    // --- Календарь ---
    if ($('inp-ev-date')) $('inp-ev-date').value = K.todayISO();
    if ($('btn-cal-prev')) $('btn-cal-prev').onclick = function () { calMonth--; if (calMonth < 0) { calMonth = 11; calYear--; } renderCalendar(); };
    if ($('btn-cal-next')) $('btn-cal-next').onclick = function () { calMonth++; if (calMonth > 11) { calMonth = 0; calYear++; } renderCalendar(); };
    if ($('btn-cal-today')) $('btn-cal-today').onclick = function () { var d = new Date(); calYear = d.getFullYear(); calMonth = d.getMonth(); calSelectedDate = ''; renderCalendar(); };
    if ($('btn-cal-clear-filter')) $('btn-cal-clear-filter').onclick = function () { calSelectedDate = ''; renderCalendar(); };

    if ($('cal-grid')) {
      $('cal-grid').onclick = function (e) {
        var b = e.target.closest('[data-cal-day]');
        if (!b) return;
        calSelectedDate = calSelectedDate === b.dataset.calDay ? '' : b.dataset.calDay;
        if (calSelectedDate && $('inp-ev-date')) $('inp-ev-date').value = calSelectedDate;
        renderCalendar();
      };
    }

    if ($('form-new-event')) {
      $('form-new-event').onsubmit = function (e) {
        e.preventDefault();
        var title = $('inp-ev-title').value.trim();
        var date = $('inp-ev-date').value;
        if (!title || !date) return;
        K.state.reminders.push({
          id: K.uid('r'), title: title, date: date,
          time: $('inp-ev-time').value || '10:00',
          warnDays: parseInt($('sel-ev-warn').value, 10) || 0,
          spaceId: $('sel-ev-space').value || 'personal',
          done: false, xpGiven: false
        });
        $('inp-ev-title').value = '';
        K.save(); K.updateBadges(); renderCalendar();
        K.toast('📅 Напоминание добавлено');
      };
    }

    if ($('cal-events-list')) {
     $('cal-events-list').onchange = function (e) {
        var cb = e.target.closest('[data-tog-rem]');
        if (!cb) return;
        var r = K.state.reminders.find(function (x) { return x.id === cb.dataset.togRem; });
        if (!r) return;
        if (cb.checked && K.daysDiff(r.date) > 0 && !confirm('Дата события (' + K.fmtDateShort(r.date) + ') ещё не наступила. Отметить выполненным заранее?')) {
          cb.checked = false;
          return;
        }
        r.done = cb.checked;
        if (r.done && !r.xpGiven) { r.xpGiven = true; K.addXp(15, 'событие выполнено'); }
        else if (!r.done && r.xpGiven) { r.xpGiven = false; K.addXp(-15); }
        K.save(); K.updateBadges(); renderCalendar();
      };
      $('cal-events-list').onclick = function (e) {
        var del = e.target.closest('[data-del-rem]');
        if (!del) return;
        K.state.reminders = K.state.reminders.filter(function (x) { return x.id !== del.dataset.delRem; });
        K.save(); K.updateBadges(); renderCalendar(); K.toast('Событие удалено');
      };
    }

    if ($('btn-enable-notif')) {
      $('btn-enable-notif').onclick = function () {
        if (!('Notification' in window)) return K.toast('Браузер не поддерживает уведомления', 'danger');
        Notification.requestPermission().then(function (p) {
          K.toast(p === 'granted' ? '🔔 Уведомления включены!' : 'Уведомления отклонены браузером');
        });
      };
    }

    // --- База знаний ---
    if ($('btn-open-new-note')) $('btn-open-new-note').onclick = function () { openNoteModal(null); };
    if ($('btn-graph-new-note')) $('btn-graph-new-note').onclick = function () { openNoteModal(null); };
    if ($('kb-search')) $('kb-search').oninput = renderKnowledge;

    if ($('kb-tags-bar')) {
      $('kb-tags-bar').onclick = function (e) {
        var b = e.target.closest('[data-kb-tag]');
        if (b) { kbTag = b.dataset.kbTag; renderKnowledge(); }
      };
    }

    if ($('kb-cards-list')) {
      $('kb-cards-list').onclick = function (e) {
        var gr = e.target.closest('[data-note-graph]');
        if (gr) { gSelKey = 'note:' + gr.dataset.noteGraph; K.go('graph'); return; }
        var ed = e.target.closest('[data-note-edit]');
        if (ed) { openNoteModal(ed.dataset.noteEdit); return; }
        var dl = e.target.closest('[data-note-del]');
        if (dl) {
          var nid = dl.dataset.noteDel;
          var nKey = 'note:' + nid;
          K.state.notes = K.state.notes.filter(function (n) { return n.id !== nid; });
          K.state.manualLinks = K.state.manualLinks.filter(function (l) { return l.from !== nKey && l.to !== nKey; });
          K.save(); K.refreshAll(); K.toast('Заметка удалена');
        }
      };
    }

    if ($('form-note')) {
      $('form-note').onsubmit = function (e) {
        e.preventDefault();
        var id = $('inp-n-id').value.trim();
        var title = $('inp-n-title').value.trim();
        var summary = $('inp-n-summary').value.trim();
        if (!title || !summary) return;
        var spId = $('sel-n-space').value || 'personal';
        var tags = $('inp-n-tags').value.split(',').map(function (t) { return t.replace(/^#/, '').trim(); }).filter(Boolean);
        if (!tags.length) tags = [K.getSpace(spId).name];

        if (id) {
          var n = K.state.notes.find(function (x) { return x.id === id; });
          if (n) { n.title = title; n.spaceId = spId; n.summary = summary; n.tags = tags; }
          K.toast('Заметка обновлена ✓');
        } else {
          K.state.notes.unshift({ id: K.uid('n'), title: title, spaceId: spId, summary: summary, tags: tags, createdAt: K.todayISO() });
          K.addXp(15, 'новая заметка в Базе');
        }
        K.save(); K.closeAllModals(); K.refreshAll();
      };
    }

    // --- Граф связей ---
    var cv = $('kb-graph-canvas');
    if (cv) {
      cv.onpointerdown = function (e) {
        var r = cv.getBoundingClientRect();
        var x = (e.clientX - r.left - r.width / 2) / gZoom + r.width / 2;
        var y = (e.clientY - r.top - r.height / 2) / gZoom + r.height / 2;
        var hit = null;
        for (var i = gNodes.length - 1; i >= 0; i--) {
          if (Math.hypot(x - gNodes[i].x, y - gNodes[i].y) <= 24) { hit = gNodes[i]; break; }
        }
        if (!hit) return;
        if (gLinkMode) {
          if (!gLinkFirst) { gLinkFirst = hit.key; gSelKey = hit.key; updateLinkModeUI(); renderGraphInspector(); }
          else if (gLinkFirst === hit.key) { gLinkFirst = null; updateLinkModeUI(); }
          else { addManualLink(gLinkFirst, hit.key, 'связь'); gLinkFirst = null; gSelKey = hit.key; updateLinkModeUI(); }
          return;
        }
        gDrag = hit;
        gSelKey = hit.key;
        renderGraphInspector();
      };
      window.addEventListener('pointermove', function (e) {
        if (!gDrag || !cv) return;
        var r = cv.getBoundingClientRect();
        gDrag.x = (e.clientX - r.left - r.width / 2) / gZoom + r.width / 2;
        gDrag.y = (e.clientY - r.top - r.height / 2) / gZoom + r.height / 2;
      });
      window.addEventListener('pointerup', function () { gDrag = null; });
    }

    if ($('btn-graph-link-mode')) $('btn-graph-link-mode').onclick = function () { gLinkMode = !gLinkMode; gLinkFirst = null; updateLinkModeUI(); };
    if ($('btn-cancel-link-mode')) $('btn-cancel-link-mode').onclick = function () { gLinkMode = false; gLinkFirst = null; updateLinkModeUI(); };
    if ($('chk-graph-auto')) $('chk-graph-auto').onchange = function (e) { gAutoLinks = e.target.checked; buildGraph(); };
    document.querySelectorAll('.khr-gfilter').forEach(function (b) {
      b.onclick = function () { gFilter = b.dataset.gfilter; renderGraphFull(); };
    });
    if ($('btn-graph-zoom-in')) $('btn-graph-zoom-in').onclick = function () { gZoom = Math.min(1.8, gZoom + 0.15); };
    if ($('btn-graph-zoom-out')) $('btn-graph-zoom-out').onclick = function () { gZoom = Math.max(0.6, gZoom - 0.15); };
    if ($('btn-graph-reset')) $('btn-graph-reset').onclick = function () { gZoom = 1; renderGraphFull(); };

    if ($('btn-graph-add-link')) {
      $('btn-graph-add-link').onclick = function () {
        if (gSelKey && addManualLink(gSelKey, $('sel-graph-target').value, $('inp-graph-link-label').value)) {
          $('inp-graph-link-label').value = '';
        }
      };
    }
    if ($('graph-node-links')) {
      $('graph-node-links').onclick = function (e) {
        var b = e.target.closest('[data-del-link]');
        if (!b) return;
        K.state.manualLinks = K.state.manualLinks.filter(function (l) { return l.id !== b.dataset.delLink; });
        K.save(); renderGraphFull(); K.toast('Связь удалена');
      };
    }
    if ($('btn-graph-edit-node')) {
      $('btn-graph-edit-node').onclick = function () {
        var info = resolveNodeInfo(gSelKey);
        if (!info) return;
        if (info.kind === 'note') openNoteModal(info.obj.id);
        else openQuestModal(info.obj.id);
      };
    }
    if ($('btn-graph-open-full')) {
      $('btn-graph-open-full').onclick = function () {
        var info = resolveNodeInfo(gSelKey);
        if (!info) return;
        K.go(info.kind === 'note' ? 'knowledge' : 'quests');
      };
    }

    window.addEventListener('resize', function () {
      if (K.getActiveTab() === 'graph') drawGraph();
    });
  }

  function graphLoop() {
    if (K.getActiveTab() === 'graph') {
      stepGraphPhysics();
      drawGraph();
    }
    requestAnimationFrame(graphLoop);
  }

  K.registerRenderer('quests', renderQuests);
  K.registerRenderer('calendar', renderCalendar);
  K.registerRenderer('knowledge', renderKnowledge);
  K.registerRenderer('graph', renderGraphFull);

  document.addEventListener('DOMContentLoaded', function () {
    initViewsEvents();
    K.go('chat');
    graphLoop();
  });
})();
