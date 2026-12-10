// Экран 4: «ДЗ и Canvas 3.0» — Живой синк Canvas API / .ics, статусы сдачи, баллы и ручной импорт
import {
  db, getAllTasks, addTask, importManyTasks, deleteTask, toggleTaskDone, isTaskDone,
  getSubject, isAdmin,
} from '../db.js';
import { getCourses } from '../courses.js';
import {
  isCanvasConnected, formatRelativeSync, openCanvasConnectSheet, refreshCanvasSync,
} from '../connectors/canvas.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { esc, showToast, openSheet, closeSheet, formatDue, isBurningTask, celebrateConfetti } from '../ui.js';
import { parseCanvasICS, parseCanvasTextPaste } from '../ics.js';
import { explainHomeworkAI } from '../ai.js';
import { haptic } from '../telegram.js';

let filterSub = ''; // '' | '__burning__' | courseId

export function openHomeworkHelperSheet(tk) {
  const sub = getSubject(tk.subjectId);
  openSheet(`AI-разбор ДЗ · ${sub.short}`, `
    <div id="hw-ai-body" class="stack">
      <div class="card-subtle stack-sm">
        <strong class="small">${esc(tk.title)}</strong>
        ${tk.note ? `<p class="xs muted">${esc(tk.note)}</p>` : ''}
      </div>
      <div class="card-subtle" style="text-align:center;padding:24px">
        <div style="color:var(--violet);margin-bottom:8px">${icon('sparkles', 26)}</div>
        <p class="small muted">Gemini разбирает задание и составляет пошаговый план решения…</p>
      </div>
    </div>
  `, async (sh) => {
    const host = sh.querySelector('#hw-ai-body');
    try {
      const res = await explainHomeworkAI({
        subjectName: sub.name,
        title: tk.title,
        note: tk.note || '',
        due: tk.due ? `${tk.due}${tk.dueTime ? ` ${tk.dueTime}` : ''}` : '',
      });
      host.innerHTML = `
        <div class="ai-banner">
          <div style="min-width:0">
            <div class="eyebrow" style="color:var(--violet)">${icon('sparkles', 13)} План · ~${esc(res.timeEstimate)}</div>
            <h3>${esc(tk.title)}</h3>
            <p class="small muted" style="margin-top:4px">${esc(res.summary)}</p>
          </div>
        </div>
        ${res.steps.length ? `
          <div class="card stack-sm">
            <h3>Как выполнить по шагам</h3>
            <ol class="example-steps" style="margin:2px 0 0">${res.steps.map((s) => `<li class="small">${esc(s)}</li>`).join('')}</ol>
          </div>` : ''}
        ${res.hints.length ? `
          <div class="card stack-sm">
            <h3>Ключевые формулы / подсказки</h3>
            <ul class="exam-q-list">${res.hints.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
          </div>` : ''}
        ${res.pitfalls.length ? `
          <div class="card-subtle stack-sm">
            <h3 style="color:var(--crimson-strong)">На чём чаще всего срезают</h3>
            <ul class="exam-q-list">${res.pitfalls.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
          </div>` : ''}
        ${tk.htmlUrl ? `<a href="${esc(tk.htmlUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-full">${icon('externalLink', 15)} Открыть задание в Canvas</a>` : ''}
      `;
    } catch (err) {
      host.innerHTML = `
        <div class="card-subtle stack-sm">
          <p class="small" style="color:var(--crimson-strong);font-weight:750">
            ${esc(err.message === 'NO_AI_KEY' ? 'Укажи ключ Google AI Studio в Профиле → Gemini AI (или обнови функцию ai-study в Supabase).' : err.message)}
          </p>
          <a href="#profile" class="btn btn-sm btn-secondary" style="width:fit-content" id="hw-ai-go-prof">Открыть Профиль →</a>
        </div>
      `;
      host.querySelector('#hw-ai-go-prof')?.addEventListener('click', () => closeSheet());
    }
  });
}

export function renderTasks(container) {
  const allRaw = getAllTasks();
  const openAll = allRaw.filter((tk) => !isTaskDone(tk.id));
  const burningCount = openAll.filter(isBurningTask).length;
  const courses = getCourses();

  const sortTasks = (list) => [...list].sort((a, b) => {
    const ba = isBurningTask(a) ? 0 : 1;
    const bb = isBurningTask(b) ? 0 : 1;
    if (ba !== bb) return ba - bb;
    return (a.due || '9999').localeCompare(b.due || '9999');
  });

  const filtered = allRaw.filter((tk) => {
    if (filterSub === '__burning__') return !isTaskDone(tk.id) && isBurningTask(tk);
    return !filterSub || tk.subjectId === filterSub;
  });

  const open = sortTasks(filtered.filter((tk) => !isTaskDone(tk.id)));
  const done = filterSub === '__burning__'
    ? []
    : filtered.filter((tk) => isTaskDone(tk.id)).sort((a, b) => (b.due || '').localeCompare(a.due || ''));

  const connected = isCanvasConnected();
  const lastSync = db.personal.syncMeta?.canvasLastSync || 0;

  container.innerHTML = `
    <div class="view-in stack">
      <div class="between" style="flex-wrap:wrap">
        <div>
          <p class="eyebrow">${icon('checkSquare', 13)} ${esc(t('tasks.eyebrow'))}</p>
          <h1>${esc(t('tasks.title'))} (${open.length})</h1>
        </div>
        <div class="row" style="gap:7px">
          ${connected ? `<button type="button" class="btn btn-sm btn-secondary" id="btn-canvas-refresh" title="Обновить задания из Canvas">${icon('rotate', 15)} Синк</button>` : ''}
          <button type="button" class="btn btn-sm btn-soft" id="btn-canvas-live">${icon('link', 15)} ${connected ? 'Canvas ✓' : 'Canvas API'}</button>
          <button type="button" class="btn btn-sm btn-secondary" id="btn-canvas-import" title="Ручной импорт .ics или текста">${icon('upload', 15)}</button>
          <button type="button" class="btn btn-sm btn-primary" id="btn-add-task">${icon('plus', 15)} Задача</button>
        </div>
      </div>

      ${connected ? `
        <div class="pulse-bar">
          <div class="row" style="gap:7px">
            <span class="sync-dot on"></span>
            <span class="xs muted"><strong>canvas.narxoz.kz</strong> · обновлено: ${esc(formatRelativeSync(lastSync))}</span>
          </div>
          <span class="xs dim">Сданные задания закрываются сами</span>
        </div>` : ''}

      <div class="chips-scroll">
        <button type="button" class="chip ${!filterSub ? 'active' : ''}" data-tf="">Все (${openAll.length})</button>
        <button type="button" class="chip chip-tag ${filterSub === '__burning__' ? 'active' : ''}" data-tf="__burning__">${icon('flame', 13)} Горит (${burningCount})</button>
        ${courses.map((s) => `<button type="button" class="chip ${filterSub === s.id ? 'active' : ''}" data-tf="${s.id}">${esc(s.short)}</button>`).join('')}
      </div>

      <div class="stack-sm">
        ${open.length ? open.map(renderTaskRow).join('') : `
          <div class="card" style="text-align:center;padding:30px">
            <div style="color:var(--green);margin-bottom:8px">${icon('check', 28)}</div>
            <h3>Никаких хвостов</h3>
            <p class="small muted" style="margin-top:4px">Добавь задачу вручную или загрузи дедлайны прямо из Canvas (.ics).</p>
          </div>`}
      </div>

      ${done.length ? `
        <div class="stack-sm" style="margin-top:8px">
          <p class="xs muted" style="font-weight:800;text-transform:uppercase;letter-spacing:.05em">Выполнено (${done.length})</p>
          ${done.map(renderTaskRow).join('')}
        </div>` : ''}
    </div>
  `;

  container.querySelectorAll('[data-tf]').forEach((b) =>
    b.addEventListener('click', () => {
      haptic('selection');
      filterSub = b.dataset.tf;
      renderTasks(container);
    })
  );
  container.querySelectorAll('[data-tcheck]').forEach((cb) =>
    cb.addEventListener('change', () => {
      const checked = toggleTaskDone(cb.dataset.tcheck);
      haptic(checked ? 'success' : 'light');
      if (checked && getAllTasks().every((tk) => isTaskDone(tk.id))) celebrateConfetti();
      renderTasks(container);
    })
  );
  container.querySelectorAll('[data-tdel]').forEach((b) =>
    b.addEventListener('click', async () => {
      await deleteTask(b.dataset.tdel, b.dataset.tshared === '1');
      showToast('Задача удалена');
      renderTasks(container);
    })
  );

  container.querySelectorAll('[data-tai]').forEach((b) =>
    b.addEventListener('click', () => {
      const found = allRaw.find((x) => x.id === b.dataset.tai);
      if (found) openHomeworkHelperSheet(found);
    })
  );

  container.querySelector('#btn-add-task')?.addEventListener('click', () => openAddTaskSheet(() => renderTasks(container)));
  container.querySelector('#btn-canvas-import')?.addEventListener('click', () => openCanvasImportSheet(() => renderTasks(container)));
  container.querySelector('#btn-canvas-live')?.addEventListener('click', () => openCanvasConnectSheet(() => renderTasks(container)));
  container.querySelector('#btn-canvas-refresh')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const r = await refreshCanvasSync();
      showToast(r.mode === 'api' ? `Canvas обновлён: ${r.tasksCount} заданий!` : `Календарь обновлён (+${r.added})!`, 'success');
      renderTasks(container);
    } catch (err) {
      btn.disabled = false;
      showToast(err.message === 'EDGE_NOT_DEPLOYED' ? 'Задеплой canvas-sync в Supabase → Edge Functions' : err.message, 'error');
    }
  });
}

function renderTaskRow(tk) {
  const sub = getSubject(tk.subjectId);
  const done = isTaskDone(tk.id);
  const canDel = !tk.shared || isAdmin();
  const due = formatDue(tk.due);
  const dueLabel = due.text ? `${due.text}${tk.dueTime ? ` · ${tk.dueTime}` : ''}` : '';

  let statusBadge = '';
  if (tk.submissionState === 'graded' && tk.score !== null && tk.score !== undefined) {
    statusBadge = `<span class="badge badge-green mono">${esc(tk.score)}/${esc(tk.maxScore || 100)}</span>`;
  } else if (tk.submissionState === 'submitted') {
    statusBadge = '<span class="badge badge-blue">Сдано ✓</span>';
  } else if (tk.submissionState === 'missing') {
    statusBadge = '<span class="badge badge-crimson">Не сдано</span>';
  }

  const burning = !done && isBurningTask(tk);

  return `
    <div class="task-item ${done ? 'done' : ''} ${burning ? 'burning' : ''}">
      <input type="checkbox" data-tcheck="${tk.id}" ${done ? 'checked' : ''} aria-label="Отметить выполненным">
      <div class="task-body">
        <div class="task-title">${esc(tk.title)}</div>
        ${tk.note ? `<p class="xs muted" style="margin-bottom:6px">${esc(tk.note)}</p>` : ''}
        ${tk.teacherComment ? `<div class="card-subtle xs" style="padding:7px 10px;margin-bottom:6px"><strong>Комментарий препода:</strong> ${esc(tk.teacherComment)}</div>` : ''}
        <div class="row" style="gap:6px">
          <span class="badge" style="color:${sub.color}">${esc(sub.short)}</span>
          ${burning ? `<span class="badge badge-crimson">${icon('flame', 11)} Горит</span>` : ''}
          ${statusBadge}
          ${tk.groupWeight ? `<span class="badge badge-violet">${esc(tk.groupName || 'Вес')} · ${tk.groupWeight}%</span>` : ''}
          ${tk.priority === 'high' && !statusBadge && !burning ? '<span class="badge badge-crimson">Срочно</span>' : ''}
          ${tk.shared ? '<span class="badge badge-blue">Поток</span>' : ''}
          ${dueLabel ? `<span class="badge ${due.overdue ? 'badge-crimson' : due.urgent ? 'badge-amber' : ''}">${icon('clock', 12)} ${esc(dueLabel)}</span>` : ''}
        </div>
      </div>
      <div class="row" style="gap:4px;flex-wrap:nowrap">
        ${!done ? `<button type="button" class="btn btn-icon btn-soft" data-tai="${tk.id}" title="Разобрать ДЗ с Gemini AI">${icon('sparkles', 15)}</button>` : ''}
        ${tk.htmlUrl ? `<a href="${esc(tk.htmlUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-icon btn-secondary" title="Открыть в Canvas">${icon('externalLink', 15)}</a>` : ''}
        ${canDel ? `<button type="button" class="btn btn-icon btn-ghost" data-tdel="${tk.id}" data-tshared="${tk.shared ? '1' : '0'}" aria-label="Удалить">${icon('trash', 15)}</button>` : ''}
      </div>
    </div>
  `;
}

function openAddTaskSheet(onSaved) {
  openSheet('Новая задача / ДЗ', `
    <form id="task-form" class="stack">
      <div class="row">
        <div class="field" style="flex:1.4">
          <label for="t-sub">Курс</label>
          <select class="select" id="t-sub">
            ${getCourses().map((s) => `<option value="${s.id}" ${s.id === filterSub ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field" style="flex:1">
          <label for="t-prio">Приоритет</label>
          <select class="select" id="t-prio">
            <option value="med">Обычный</option>
            <option value="high">Срочно / РК</option>
          </select>
        </div>
      </div>
      <div class="field"><label for="t-title">Что нужно сделать?</label><input class="input" id="t-title" placeholder="Например: Сдать Kuis 12 или лабу по Java" required></div>
      <div class="field"><label for="t-note">Подробности (необязательно)</label><textarea class="textarea" id="t-note" placeholder="Ссылки, страницы методички, требования…"></textarea></div>
      <div class="field"><label for="t-due">Дедлайн</label><input class="input" id="t-due" type="date"></div>
      ${isAdmin() ? `
        <label class="row" style="cursor:pointer">
          <input type="checkbox" id="t-shared" style="width:20px;height:20px;accent-color:var(--crimson)" checked>
          <strong class="small">Опубликовать для всего потока (админ)</strong>
        </label>` : ''}
      <button type="submit" class="btn btn-primary btn-full">Сохранить задачу</button>
    </form>
  `, (sh) => {
    sh.querySelector('#task-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      await addTask({
        subjectId: sh.querySelector('#t-sub').value,
        priority: sh.querySelector('#t-prio').value,
        title: sh.querySelector('#t-title').value,
        note: sh.querySelector('#t-note').value,
        due: sh.querySelector('#t-due').value,
        shared: sh.querySelector('#t-shared')?.checked,
      });
      closeSheet();
      showToast('Задача добавлена!', 'success');
      onSaved();
    });
  });
}

function openCanvasImportSheet(onImported) {
  let mode = 'ics';
  const draw = () => {
    openSheet('Импорт дедлайнов из Canvas LMS', `
      <div class="stack">
        <div class="seg two">
          <button type="button" class="${mode === 'ics' ? 'active' : ''}" data-cmode="ics">Файл .ics из Canvas</button>
          <button type="button" class="${mode === 'paste' ? 'active' : ''}" data-cmode="paste">Копипаст списка To-Do</button>
        </div>

        ${mode === 'ics' ? `
          <div class="card-subtle stack-sm">
            <strong class="small">Где взять файл .ics в Canvas Narxoz:</strong>
            <p class="xs muted">1. Открой <strong>Canvas → Календарь</strong> → внизу справа нажми <strong>«Канал календаря» (Calendar Feed)</strong>.<br>2. Нажми «Скачать .ics» и выбери файл ниже — все дедлайны и квизы сами распределятся по предметам!</p>
          </div>
          <div class="field">
            <label for="cv-ics-file">Файл календаря (.ics)</label>
            <input class="input" type="file" id="cv-ics-file" accept=".ics,text/calendar">
          </div>
          <button type="button" class="btn btn-primary btn-full" id="cv-ics-go">${icon('upload', 15)} Импортировать из .ics</button>
        ` : `
          <p class="xs muted">Просто выдели и скопируй колонку <strong>To Do / Предстоящие</strong> на главной Canvas — мы сами вытащим названия, предметы и даты.</p>
          <textarea class="textarea" id="cv-paste-in" style="min-height:130px" placeholder="Пример:\nKuis 12 MATH1001 - 05.12\nLab 5 Arrays Java - 06 Dec\nEssay Kant GED1111 - 2026-12-09"></textarea>
          <button type="button" class="btn btn-primary btn-full" id="cv-paste-go">${icon('sparkles', 15)} Разобрать и добавить</button>
        `}
      </div>
    `, (sh) => {
      sh.querySelectorAll('[data-cmode]').forEach((b) =>
        b.addEventListener('click', () => { mode = b.dataset.cmode; draw(); })
      );

      sh.querySelector('#cv-ics-go')?.addEventListener('click', async () => {
        const file = sh.querySelector('#cv-ics-file').files?.[0];
        if (!file) { showToast('Выбери .ics файл из Canvas', 'warning'); return; }
        const txt = await file.text();
        const parsed = parseCanvasICS(txt);
        const added = importManyTasks(parsed);
        closeSheet();
        if (added) {
          celebrateConfetti();
          showToast(`Импортировано ${added} дедлайнов из Canvas!`, 'success');
        } else {
          showToast('Новых актуальных дедлайнов в файле не найдено');
        }
        onImported();
      });

      sh.querySelector('#cv-paste-go')?.addEventListener('click', () => {
        const raw = sh.querySelector('#cv-paste-in').value.trim();
        if (!raw) return;
        const parsed = parseCanvasTextPaste(raw);
        const added = importManyTasks(parsed);
        closeSheet();
        if (added) {
          showToast(`Добавлено ${added} задач из текста Canvas!`, 'success');
        } else {
          showToast('Не удалось распознать новые задачи');
        }
        onImported();
      });
    });
  };
  draw();
}
