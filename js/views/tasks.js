// Экран 4: «ДЗ и Canvas» — Задачи, приоритеты, импорт из Canvas (.ics и текст)
import { SUBJECTS } from '../../data/schedule.js';
import {
  getAllTasks, addTask, importManyTasks, deleteTask, toggleTaskDone, isTaskDone,
  getSubject, isAdmin,
} from '../db.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { esc, showToast, openSheet, closeSheet, formatDue, celebrateConfetti } from '../ui.js';
import { parseCanvasICS, parseCanvasTextPaste } from '../ics.js';
import { haptic } from '../telegram.js';

let filterSub = '';

export function renderTasks(container) {
  const all = getAllTasks()
    .filter((tk) => !filterSub || tk.subjectId === filterSub)
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));

  const open = all.filter((tk) => !isTaskDone(tk.id));
  const done = all.filter((tk) => isTaskDone(tk.id));

  container.innerHTML = `
    <div class="view-in stack">
      <div class="between" style="flex-wrap:wrap">
        <div>
          <p class="eyebrow">${icon('checkSquare', 13)} ${esc(t('tasks.eyebrow'))}</p>
          <h1>${esc(t('tasks.title'))} (${open.length})</h1>
        </div>
        <div class="row" style="gap:7px">
          <button type="button" class="btn btn-sm btn-soft" id="btn-canvas-import">${icon('upload', 15)} Canvas</button>
          <button type="button" class="btn btn-sm btn-primary" id="btn-add-task">${icon('plus', 15)} Задача</button>
        </div>
      </div>

      <div class="chips-scroll">
        <button type="button" class="chip ${!filterSub ? 'active' : ''}" data-tf="">Все (${getAllTasks().filter((x) => !isTaskDone(x.id)).length})</button>
        ${SUBJECTS.map((s) => `<button type="button" class="chip ${filterSub === s.id ? 'active' : ''}" data-tf="${s.id}">${esc(s.short)}</button>`).join('')}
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

  container.querySelector('#btn-add-task')?.addEventListener('click', () => openAddTaskSheet(() => renderTasks(container)));
  container.querySelector('#btn-canvas-import')?.addEventListener('click', () => openCanvasImportSheet(() => renderTasks(container)));
}

function renderTaskRow(tk) {
  const sub = getSubject(tk.subjectId);
  const done = isTaskDone(tk.id);
  const canDel = !tk.shared || isAdmin();
  const due = formatDue(tk.due);
  return `
    <div class="task-item ${done ? 'done' : ''}">
      <input type="checkbox" data-tcheck="${tk.id}" ${done ? 'checked' : ''} aria-label="Отметить выполненным">
      <div class="task-body">
        <div class="task-title">${esc(tk.title)}</div>
        ${tk.note ? `<p class="xs muted" style="margin-bottom:6px">${esc(tk.note)}</p>` : ''}
        <div class="row" style="gap:6px">
          <span class="badge" style="color:${sub.color}">${esc(sub.short)}</span>
          ${tk.priority === 'high' ? '<span class="badge badge-crimson">Срочно</span>' : ''}
          ${tk.shared ? '<span class="badge badge-blue">Поток</span>' : ''}
          ${due.text ? `<span class="badge ${due.overdue ? 'badge-crimson' : due.urgent ? 'badge-amber' : ''}">${icon('clock', 12)} ${esc(due.text)}</span>` : ''}
        </div>
      </div>
      ${canDel ? `<button type="button" class="btn btn-icon btn-ghost" data-tdel="${tk.id}" data-tshared="${tk.shared ? '1' : '0'}" aria-label="Удалить">${icon('trash', 15)}</button>` : ''}
    </div>
  `;
}

function openAddTaskSheet(onSaved) {
  openSheet('Новая задача / ДЗ', `
    <form id="task-form" class="stack">
      <div class="row">
        <div class="field" style="flex:1.4">
          <label for="t-sub">Предмет</label>
          <select class="select" id="t-sub">
            ${SUBJECTS.map((s) => `<option value="${s.id}" ${s.id === filterSub ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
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
