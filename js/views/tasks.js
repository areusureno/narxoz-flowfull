// Вкладка «ДЗ» (Narxoz Flow 4.0):
// - Сортировка строго по срочности сдачи (Просрочено -> Горит <=3д -> Открытые -> Сдано)
// - Принудительная кнопка 🔄 обновить из Canvas на синхронизированных заданиях
// - 1-клик AI-разбор любого задания + добавление личных задач
import {
  getAllTasks, isTaskDone, toggleTaskDone, addTask, deleteTask, db,
} from '../db.js';
import { getCourses, getCourseById } from '../courses.js';
import { isCanvasConnected, refreshCanvasSync, openCanvasConnectSheet, formatRelativeSync } from '../connectors/canvas.js';
import { explainHomeworkAI } from '../ai.js';
import { icon } from '../icons.js';
import { t, getLang } from '../i18n.js';
import { esc, formatDue, isBurningTask, showToast, openSheet, renderHintBox } from '../ui.js';
import { updateTopGradesBadge } from '../widgets/grades-drawer.js';
import { haptic } from '../telegram.js';

let filterMode = 'open'; // 'open' | 'hot' | 'all' | 'done'
let subjectFilter = 'all';

function openAddTaskSheet(onDone) {
  const courses = getCourses();
  openSheet(t('tasks.add'), `
    <form class="stack" id="add-tk-form">
      <div class="field">
        <label>Название задания</label>
        <input class="input" name="title" required placeholder="Напр. Сдать лабу №4">
      </div>
      <div class="row" style="gap:10px">
        <div class="field" style="flex:1">
          <label>Курс</label>
          <select class="input" name="subjectId">
            ${courses.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
            <option value="general">Общее / Без курса</option>
          </select>
        </div>
        <div class="field" style="flex:1">
          <label>Дедлайн</label>
          <input class="input" type="date" name="due">
        </div>
      </div>
      <div class="field">
        <label>Заметка (опционально)</label>
        <textarea class="input" name="note" rows="2" placeholder="Что именно нужно сделать…"></textarea>
      </div>
      <button type="submit" class="btn btn-primary btn-full">Сохранить задачу</button>
    </form>
  `, (box, close) => {
    box.querySelector('#add-tk-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      await addTask({
        subjectId: String(fd.get('subjectId')),
        title: String(fd.get('title') || '').trim(),
        due: String(fd.get('due') || ''),
        note: String(fd.get('note') || '').trim(),
        priority: 'med',
      });
      close();
      showToast('Задача добавлена', 'success');
      if (onDone) onDone();
    });
  });
}

function openTaskAiBreakdown(tk) {
  const course = getCourseById(tk.subjectId);
  openSheet('✨ AI-разбор ДЗ', `
    <div class="stack" id="tk-ai-body">
      <div class="card card-flat" style="padding:12px;background:var(--surface-2)">
        <div class="xs muted">${esc(course?.name || '')}</div>
        <strong>${esc(tk.title)}</strong>
      </div>
      <div class="center muted sm" style="padding:18px 0">✨ Gemini составляет пошаговый план…</div>
    </div>
  `, async (box) => {
    const out = box.querySelector('#tk-ai-body');
    try {
      const res = await explainHomeworkAI({
        subjectName: course?.name || '',
        title: tk.title,
        note: tk.note || '',
        due: tk.due || '',
      });
      out.innerHTML = `
        <div class="card card-flat" style="padding:12px;background:var(--surface-2)">
          <div class="row-between"><strong>${esc(tk.title)}</strong><span class="badge badge-soft mono">${esc(res.timeEstimate)}</span></div>
          <p class="sm" style="margin-top:6px">${esc(res.summary)}</p>
        </div>
        ${res.steps.length ? `<div class="stack-xs"><strong class="sm">Шаги:</strong><ol class="exam-q-list">${res.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol></div>` : ''}
        ${res.hints.length ? `<div class="stack-xs"><strong class="sm">Подсказки и формулы:</strong><ul class="exam-q-list">${res.hints.map((h) => `<li>${esc(h)}</li>`).join('')}</ul></div>` : ''}
        ${res.pitfalls.length ? `<div class="stack-xs"><strong class="sm">Ловушки:</strong><ul class="exam-q-list">${res.pitfalls.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>` : ''}
      `;
    } catch (err) {
      out.innerHTML = `<div class="nf-hint">⚠️ ${esc(err.message)}</div>`;
    }
  });
}

export function renderTasks(root) {
  const courses = getCourses();
  const all = getAllTasks().sort((a, b) => {
    const aDone = isTaskDone(a.id) ? 1 : 0;
    const bDone = isTaskDone(b.id) ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return `${a.due || '9999-99-99'} ${a.dueTime || '23:59'}`.localeCompare(`${b.due || '9999-99-99'} ${b.dueTime || '23:59'}`);
  });

  const hotCount = all.filter((tk) => !isTaskDone(tk.id) && isBurningTask(tk)).length;
  const openCount = all.filter((tk) => !isTaskDone(tk.id)).length;
  const doneCount = all.filter((tk) => isTaskDone(tk.id)).length;

  const list = all.filter((tk) => {
    if (subjectFilter !== 'all' && tk.subjectId !== subjectFilter) return false;
    const done = isTaskDone(tk.id);
    if (filterMode === 'open') return !done;
    if (filterMode === 'hot') return !done && isBurningTask(tk);
    if (filterMode === 'done') return done;
    return true;
  });

  root.innerHTML = `<div class="view-in stack">
    <div class="row-between" style="flex-wrap:wrap;gap:10px">
      <div>
        <div class="eyebrow">${esc(t('tasks.eyebrow'))}</div>
        <h1>${esc(t('tasks.title'))}</h1>
        <p class="sm muted" style="margin-top:4px">${esc(t('tasks.sub'))}</p>
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button type="button" class="btn btn-sm btn-soft" id="tk-force-sync">
          ${icon('rotate', 14)} <span>${esc(t('tasks.syncNow'))}</span>
        </button>
        <button type="button" class="btn btn-sm btn-primary" id="tk-add">
          ${icon('plus', 15)} <span>${esc(t('tasks.add'))}</span>
        </button>
      </div>
    </div>

    ${isCanvasConnected() ? `
      <div class="xs muted">Последний синк Canvas: <strong>${esc(formatRelativeSync(db.personal.syncMeta?.canvasLastSync))}</strong> · Нажми 🔄 на любой задаче Canvas для принудительного обновления.</div>
    ` : renderHintBox('Подключи Canvas LMS в Профиле — все дедлайны, баллы и статусы сдачи будут обновляться автоматически.', { iconName: 'info', compact: true })}

    <!-- Фильтры срочности -->
    <div class="chips">
      <button type="button" class="chip${filterMode === 'hot' ? ' active' : ''}" data-tk-f="hot">🔥 ${esc(t('tasks.filterHot'))} (${hotCount})</button>
      <button type="button" class="chip${filterMode === 'open' ? ' active' : ''}" data-tk-f="open">${esc(t('tasks.filterOpen'))} (${openCount})</button>
      <button type="button" class="chip${filterMode === 'all' ? ' active' : ''}" data-tk-f="all">${esc(t('tasks.filterAll'))} (${all.length})</button>
      <button type="button" class="chip${filterMode === 'done' ? ' active' : ''}" data-tk-f="done">${esc(t('tasks.filterDone'))} (${doneCount})</button>
    </div>

    <!-- Фильтр по курсу -->
    <div class="chips">
      <button type="button" class="chip${subjectFilter === 'all' ? ' active' : ''}" data-tk-s="all">${getLang() === 'kz' ? 'Барлық пәндер' : getLang() === 'en' ? 'All courses' : 'Все курсы'}</button>
      ${courses.map((c) => `<button type="button" class="chip${subjectFilter === c.id ? ' active' : ''}" data-tk-s="${esc(c.id)}">${esc(c.short || c.name)}</button>`).join('')}
    </div>

    ${list.length ? `
      <div class="stack-xs">
        ${list.map((tk) => {
          const done = isTaskDone(tk.id);
          const c = getCourseById(tk.subjectId);
          const due = formatDue(tk.due);
          const isCanvas = tk.source === 'canvas' || String(tk.id || '').startsWith('cv-');
          return `<div class="task-row${done ? ' done' : ''}">
            <button type="button" class="check-box${done ? ' on' : ''}" data-tk-toggle="${esc(tk.id)}" aria-label="Выполнено">
              ${done ? icon('check', 13) : ''}
            </button>
            <div style="flex:1;min-width:0">
              <div class="row" style="gap:6px;flex-wrap:wrap">
                <strong style="font-size:.93rem">${esc(tk.title)}</strong>
                ${isCanvas ? `<span class="badge badge-soft">Canvas</span>` : ''}
                ${typeof tk.score === 'number' ? `<span class="badge badge-green mono">${tk.score}/${tk.maxScore || 100}</span>` : ''}
              </div>
              <div class="row" style="gap:6px;margin-top:4px;flex-wrap:wrap">
                <span class="xs muted">${esc(c?.short || '')}</span>
                <span class="badge ${due.cls || 'badge-soft'} mono">${esc(due.text)}${tk.dueTime ? ` · ${esc(tk.dueTime)}` : ''}</span>
              </div>
              ${tk.note ? `<p class="xs muted" style="margin-top:4px">${esc(tk.note)}</p>` : ''}
            </div>
            <div class="row" style="gap:4px;flex:none">
              ${isCanvas ? `<button type="button" class="btn btn-xs btn-ghost" data-tk-resync title="Принудительно обновить из Canvas">${icon('rotate', 13)}</button>` : ''}
              <button type="button" class="btn btn-xs btn-soft" data-tk-ai="${esc(tk.id)}" title="AI-разбор">${icon('sparkles', 13)}</button>
              ${tk.htmlUrl ? `<a class="btn btn-xs btn-ghost" href="${esc(tk.htmlUrl)}" target="_blank" rel="noopener" title="Открыть в Canvas">${icon('externalLink', 13)}</a>` : ''}
              ${!isCanvas ? `<button type="button" class="btn btn-xs btn-ghost" data-tk-del="${esc(tk.id)}" title="Удалить">${icon('trash', 13)}</button>` : ''}
            </div>
          </div>`;
        }).join('')}
      </div>
    ` : `<div class="card empty-box"><p class="sm muted">${esc(t('tasks.empty'))}</p></div>`}
  </div>`;

  const runSync = async (btn) => {
    haptic('light');
    if (!isCanvasConnected()) {
      openCanvasConnectSheet(() => { updateTopGradesBadge(); renderTasks(root); });
      return;
    }
    if (btn) btn.disabled = true;
    showToast(t('today.refreshing'));
    try {
      await refreshCanvasSync();
      updateTopGradesBadge();
      showToast('Задания Canvas синхронизированы!', 'success');
      renderTasks(root);
    } catch (err) {
      showToast(`Ошибка Canvas: ${err.message}`, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  root.querySelector('#tk-force-sync')?.addEventListener('click', (e) => runSync(e.currentTarget));
  root.querySelectorAll('[data-tk-resync]').forEach((b) => b.addEventListener('click', (e) => runSync(e.currentTarget)));
  root.querySelector('#tk-add')?.addEventListener('click', () => openAddTaskSheet(() => renderTasks(root)));

  root.querySelectorAll('[data-tk-f]').forEach((b) => b.addEventListener('click', () => { filterMode = b.dataset.tkF; renderTasks(root); }));
  root.querySelectorAll('[data-tk-s]').forEach((b) => b.addEventListener('click', () => { subjectFilter = b.dataset.tkS; renderTasks(root); }));
  root.querySelectorAll('[data-tk-toggle]').forEach((b) => b.addEventListener('click', () => { haptic('light'); toggleTaskDone(b.dataset.tkToggle); renderTasks(root); }));
  root.querySelectorAll('[data-tk-ai]').forEach((b) => b.addEventListener('click', () => {
    const tk = all.find((x) => x.id === b.dataset.tkAi);
    if (tk) openTaskAiBreakdown(tk);
  }));
  root.querySelectorAll('[data-tk-del]').forEach((b) => b.addEventListener('click', async () => {
    await deleteTask(b.dataset.tkDel, false);
    showToast('Задача удалена');
    renderTasks(root);
  }));
}
