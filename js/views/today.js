// Вкладка «Сегодня» (Narxoz Flow 4.0):
// - Сохраняет фирменный дизайн расписания и Bento-сетки
// - Удалён нижний фиолетовый баннер (со скрина 3) и блок срочных новостей
// - Горящие ДЗ Canvas строго по дате сдачи + принудительная кнопка 🔄 обновить
// - Компактный двойной блок: «Последние оценки Canvas» рядом с «Оценки рубежек»
// - Полная локализация RU / KZ / EN и контекстные подсказки
import { DAYS } from '../../data/schedule.js';
import {
  db, getSchedule, getAllTasks, isTaskDone, toggleTaskDone,
  computeSemesterGPA, upsertPersonalLesson, deletePersonalLesson,
} from '../db.js';
import { getCourses, getCourseById, getCourseMetrics } from '../courses.js';
import { isCanvasConnected, refreshCanvasSync, openCanvasConnectSheet, formatRelativeSync } from '../connectors/canvas.js';
import { isDuConnected, openDuConnectSheet } from '../connectors/du.js';
import { explainHomeworkAI } from '../ai.js';
import { icon } from '../icons.js';
import { t, getLang } from '../i18n.js';
import {
  esc, formatDue, isBurningTask, showToast, openSheet, closeSheet,
  renderRingSVG, renderHintBox,
} from '../ui.js';
import { openGradesDrawer, updateTopGradesBadge, openWrappedSheet } from '../widgets/grades-drawer.js';
import { openFloatingAI } from '../widgets/fab-dock.js';
import { CONFIG } from '../config.js';
import { haptic } from '../telegram.js';

let selectedDay = (() => {
  const d = new Date().getDay();
  return d === 0 ? 1 : d;
})();

function toMin(hhmm) {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function nowMin() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

function todayDow() {
  return new Date().getDay(); // 0=Вс, 1..6=Пн..Сб
}

function dayLabel(d) {
  const lang = getLang();
  return lang === 'kz' ? d.kz : lang === 'en' ? d.en : d.short;
}

function getLiveStatus() {
  const dow = todayDow();
  if (dow === 0) {
    return { kind: 'done', pill: t('today.sunday'), title: t('today.sunday'), sub: t('live.doneSub'), pct: 100 };
  }
  const lessons = getSchedule()
    .filter((l) => Number(l.day) === dow && !l.canceled)
    .sort((a, b) => toMin(a.start) - toMin(b.start));
  const cur = nowMin();

  for (const l of lessons) {
    const s = toMin(l.start);
    const e = toMin(l.end);
    const c = getCourseById(l.subjectId);
    if (cur >= s && cur < e) {
      const pct = Math.min(100, Math.max(4, Math.round(((cur - s) / Math.max(1, e - s)) * 100)));
      return {
        kind: 'live',
        pill: t('live.now'),
        title: c?.name || l.subjectId,
        sub: `${l.start}–${l.end} · ${l.room || 'Narxoz'} · ${e - cur} мин`,
        pct,
      };
    }
    if (cur < s) {
      return {
        kind: 'next',
        pill: t('live.next'),
        title: c?.name || l.subjectId,
        sub: `${l.start}–${l.end} · ${l.room || 'Narxoz'} (через ${s - cur} мин)`,
        pct: 0,
      };
    }
  }
  return {
    kind: 'done',
    pill: t('live.done'),
    title: lessons.length ? t('live.doneTitle') : t('today.noLessons'),
    sub: lessons.length ? t('live.doneSub') : t('today.noLessonsSub'),
    pct: 100,
  };
}

function buildLiveCardHtml(st) {
  return `<div class="live-card" id="today-live-card">
    <div class="row-between" style="gap:8px;flex-wrap:wrap">
      <span class="live-pill">
        ${st.kind === 'live' ? '<i class="live-dot"></i>' : icon('check', 13)}
        <span>${esc(st.pill)}</span>
      </span>
      <span class="mono xs" style="opacity:.82">Narxoz 4.0</span>
    </div>
    <h2 style="margin-top:12px;font-size:1.38rem;line-height:1.18">${esc(st.title)}</h2>
    <p class="sm" style="margin-top:5px;opacity:.88">${esc(st.sub)}</p>
    ${st.kind === 'live' ? `<div class="live-progress"><span style="width:${st.pct}%"></span></div>` : ''}
  </div>`;
}

export function refreshTodayLiveCard() {
  const el = document.getElementById('today-live-card');
  if (!el) return;
  const wrap = document.createElement('div');
  wrap.innerHTML = buildLiveCardHtml(getLiveStatus());
  if (wrap.firstElementChild) el.replaceWith(wrap.firstElementChild);
}

function openLessonEditor(existing, onSaved) {
  const courses = getCourses();
  const isEdit = Boolean(existing);
  const l = existing || {
    id: `l-${Date.now()}`,
    day: selectedDay,
    start: '09:30',
    end: '10:45',
    subjectId: courses[0]?.id || 'linalg',
    room: '',
    type: 'Лекция',
  };

  openSheet(isEdit ? 'Редактировать пару' : 'Добавить пару', `
    <form class="stack" id="le-form">
      <div class="field">
        <label>Дисциплина</label>
        <select class="input" name="subjectId">
          ${courses.map((c) => `<option value="${esc(c.id)}" ${l.subjectId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
      </div>
      <div class="row" style="gap:10px">
        <div class="field" style="flex:1">
          <label>День</label>
          <select class="input" name="day">
            ${DAYS.map((d) => `<option value="${d.id}" ${Number(l.day) === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field" style="flex:1">
          <label>Аудитория</label>
          <input class="input" name="room" value="${esc(l.room || '')}" placeholder="Напр. 304">
        </div>
      </div>
      <div class="row" style="gap:10px">
        <div class="field" style="flex:1">
          <label>Начало</label>
          <input class="input mono" type="time" name="start" value="${esc(l.start || '09:30')}" required>
        </div>
        <div class="field" style="flex:1">
          <label>Конец</label>
          <input class="input mono" type="time" name="end" value="${esc(l.end || '10:45')}" required>
        </div>
      </div>
      <div class="row" style="gap:8px;margin-top:4px">
        <button type="submit" class="btn btn-primary" style="flex:1">Сохранить</button>
        ${isEdit ? `<button type="button" class="btn btn-danger" id="le-del">${icon('trash', 15)}</button>` : ''}
      </div>
    </form>
  `, (box, close) => {
    box.querySelector('#le-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      upsertPersonalLesson({
        ...l,
        subjectId: String(fd.get('subjectId')),
        day: Number(fd.get('day')),
        start: String(fd.get('start')),
        end: String(fd.get('end')),
        room: String(fd.get('room') || '').trim(),
      });
      close();
      showToast('Пара сохранена', 'success');
      if (onSaved) onSaved();
    });
    box.querySelector('#le-del')?.addEventListener('click', () => {
      deletePersonalLesson(l.id);
      close();
      showToast('Пара удалена');
      if (onSaved) onSaved();
    });
  });
}

function openHomeworkAiSheet(task) {
  const course = getCourseById(task.subjectId);
  openSheet('✨ AI-разбор ДЗ', `
    <div class="stack" id="hw-ai-box">
      <div class="card card-flat" style="padding:12px;background:var(--surface-2)">
        <div class="xs muted">${esc(course?.name || '')}</div>
        <strong>${esc(task.title)}</strong>
        ${task.due ? `<div class="xs muted mono" style="margin-top:4px">⏰ ${esc(task.due)}${task.dueTime ? ` ${esc(task.dueTime)}` : ''}</div>` : ''}
      </div>
      <div class="center muted sm" style="padding:18px 0">✨ Gemini разбирает задание…</div>
    </div>
  `, async (box) => {
    const out = box.querySelector('#hw-ai-box');
    try {
      const res = await explainHomeworkAI({
        subjectName: course?.name || '',
        title: task.title,
        note: task.note || '',
        due: task.due || '',
      });
      out.innerHTML = `
        <div class="card card-flat" style="padding:12px;background:var(--surface-2)">
          <div class="row-between">
            <strong>${esc(task.title)}</strong>
            <span class="badge badge-soft mono">${esc(res.timeEstimate)}</span>
          </div>
          <p class="sm" style="margin-top:6px">${esc(res.summary)}</p>
        </div>
        ${res.steps.length ? `<div class="stack-xs"><strong class="sm">План действий:</strong><ol class="exam-q-list">${res.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol></div>` : ''}
        ${res.hints.length ? `<div class="stack-xs"><strong class="sm">Формулы и подсказки:</strong><ul class="exam-q-list">${res.hints.map((h) => `<li>${esc(h)}</li>`).join('')}</ul></div>` : ''}
        ${res.pitfalls.length ? `<div class="stack-xs"><strong class="sm">За что снимают баллы:</strong><ul class="exam-q-list">${res.pitfalls.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>` : ''}
      `;
    } catch (err) {
      out.innerHTML = `<div class="nf-hint">⚠️ ${esc(err.message || 'Ошибка AI')}</div>`;
    }
  });
}

export function renderToday(root) {
  const courses = getCourses();
  const metrics = courses.map((c) => getCourseMetrics(c.id));
  const gpa = computeSemesterGPA();
  const syncMeta = db.personal.syncMeta || {};
  const live = getLiveStatus();

  // Все открытые задачи, отсортированные строго по ближайшей дате сдачи
  const openTasks = getAllTasks()
    .filter((tk) => !isTaskDone(tk.id))
    .sort((a, b) => {
      const aMiss = a.submissionState === 'missing' ? 0 : 1;
      const bMiss = b.submissionState === 'missing' ? 0 : 1;
      if (aMiss !== bMiss) return aMiss - bMiss;
      return `${a.due || '9999-99-99'} ${a.dueTime || '23:59'}`.localeCompare(`${b.due || '9999-99-99'} ${b.dueTime || '23:59'}`);
    });
  const hotTasks = openTasks.filter(isBurningTask);
  const displayHot = (hotTasks.length ? hotTasks : openTasks).slice(0, 6);

  // Последние оценки из Canvas
  const recentFb = Array.isArray(db.personal.recentFeedback) ? db.personal.recentFeedback.slice(0, 5) : [];

  // Уникальные ближайшие экзамены
  const seenEx = new Set();
  const exams = (Array.isArray(db.personal.exams) ? db.personal.exams : [])
    .filter((ex) => {
      const k = `${ex.subjectId || ''}|${String(ex.title || '').toLowerCase().trim()}`;
      if (seenEx.has(k)) return false;
      seenEx.add(k);
      return true;
    })
    .sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')))
    .slice(0, 4);

  const dayLessons = getSchedule()
    .filter((l) => Number(l.day) === selectedDay && !l.canceled)
    .sort((a, b) => toMin(a.start) - toMin(b.start));

  const renderPage = () => {
    root.innerHTML = `<div class="view-in stack">
      <!-- Шапка недели -->
      <div class="row-between" style="flex-wrap:wrap;gap:8px">
        <div>
          <div class="eyebrow">${esc(t('today.week'))} ${esc(syncMeta.weekNumber || 15)} · ${esc(syncMeta.semester || '2026-2027')}</div>
          <h1 style="margin-top:2px">${esc(db.profile.major && db.profile.major !== 'Бакалавриат · Narxoz' ? db.profile.major : t('today.defaultMajor'))}</h1>
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <button type="button" class="btn btn-xs btn-soft" id="td-force-canvas" title="${esc(t('today.refresh'))}">
            ${icon('rotate', 13)} <span>Canvas</span>
          </button>
          <button type="button" class="btn btn-xs btn-soft" id="td-open-du">
            ${icon('zap', 13)} <span>DU</span>
          </button>
        </div>
      </div>

      ${buildLiveCardHtml(live)}

      <!-- Компактные KPI-кольца (Горит ДЗ · GPA · Курсы) -->
      <div class="kpi-strip">
        <button type="button" class="kpi-tile" id="kpi-hot-btn">
          ${renderRingSVG({ pct: Math.min(100, hotTasks.length * 20), size: 46, stroke: 4.5, color: hotTasks.length ? 'var(--crimson)' : 'var(--green)', label: String(hotTasks.length) })}
          <div class="kpi-txt">
            <strong>${esc(t('kpi.hot'))}</strong>
            <span class="xs muted">${openTasks.length} откр.</span>
          </div>
        </button>
        <button type="button" class="kpi-tile" id="kpi-gpa-btn">
          ${renderRingSVG({ pct: Math.round((gpa.gpa / 4) * 100), size: 46, stroke: 4.5, color: gpa.scholarshipSafe ? 'var(--green)' : 'var(--amber)', label: gpa.gpa.toFixed(2) })}
          <div class="kpi-txt">
            <strong>${esc(t('kpi.gpa'))}</strong>
            <span class="xs muted">${gpa.scholarshipSafe ? '≥70% ✓' : '<70%'}</span>
          </div>
        </button>
        <a class="kpi-tile" href="#learn">
          ${renderRingSVG({ pct: courses.length ? 100 : 0, size: 46, stroke: 4.5, color: 'var(--blue)', label: String(courses.length) })}
          <div class="kpi-txt">
            <strong>${esc(t('kpi.courses'))}</strong>
            <span class="xs muted">${isCanvasConnected() ? formatRelativeSync(syncMeta.canvasLastSync) : 'Синк'}</span>
          </div>
        </a>
      </div>

      <div class="bento-grid">
        <!-- Левая колонка: Расписание пар + Пульт студента (Спасатель стипендии, DU статус, быстрые действия) -->
        <div class="stack">
          <section class="card stack-sm">
            <div class="row-between" style="flex-wrap:wrap;gap:8px">
              <h2 class="row" style="gap:7px">${icon('calendar', 18)} ${esc(t('today.schedule'))}</h2>
              <div class="row" style="gap:6px">
                <button type="button" class="btn btn-xs btn-soft" id="td-add-lesson">${icon('plus', 13)} ${esc(t('today.addLesson'))}</button>
              </div>
            </div>

            <div class="day-bar">
              ${DAYS.map((d) => `
                <button type="button" class="day-pill${selectedDay === d.id ? ' active' : ''}" data-day="${d.id}">
                  <span>${esc(dayLabel(d))}</span>
                </button>
              `).join('')}
            </div>

            ${dayLessons.length ? `
              <div class="stack-xs">
                ${dayLessons.map((l) => {
                  const c = getCourseById(l.subjectId);
                  return `<div class="lesson-card" data-edit-lesson="${esc(l.id)}" style="cursor:pointer">
                    <div class="lesson-time mono">
                      <strong>${esc(l.start)}</strong>
                      <span class="xs muted">${esc(l.end)}</span>
                    </div>
                    <div style="flex:1;min-width:0">
                      <div class="row" style="gap:6px;flex-wrap:wrap">
                        <span class="dot" style="background:${c?.color || 'var(--crimson)'}"></span>
                        <strong style="font-size:.94rem">${esc(c?.name || l.subjectId)}</strong>
                      </div>
                      <div class="xs muted" style="margin-top:3px">
                        ${l.room ? `${icon('mapPin', 12)} ${esc(l.room)} · ` : ''}${esc(l.type || 'Пара')}
                      </div>
                    </div>
                    <span class="muted">${icon('edit', 14)}</span>
                  </div>`;
                }).join('')}
              </div>
            ` : `
              <div class="empty-box">
                <strong>${esc(t('today.noLessons'))}</strong>
                <p class="xs muted" style="margin-top:4px">${esc(t('today.noLessonsSub'))}</p>
                <div class="row" style="justify-content:center;gap:8px;margin-top:10px;flex-wrap:wrap">
                  <button type="button" class="btn btn-xs btn-primary" id="td-empty-du">${icon('zap', 13)} ${esc(t('today.syncSchedule'))}</button>
                  <button type="button" class="btn btn-xs btn-soft" id="td-empty-add">${icon('plus', 13)} ${esc(t('today.addLesson'))}</button>
                </div>
              </div>
            `}
          </section>

          <!-- Пульт студента (заполняет левую колонку: Спасатель стипендии + DU статус + 1-клик действия) -->
          <section class="card stack-sm">
            <div class="row-between" style="flex-wrap:wrap;gap:6px">
              <h3 class="row" style="gap:6px">${icon('zap', 16)} Пульт студента</h3>
              <a class="badge badge-soft mono" href="#reg" id="td-du-badge">
                <span class="du-dot up" id="td-du-dot" style="width:7px;height:7px"></span>
                <span id="td-du-txt">DU проверка…</span>
              </a>
            </div>

            ${(() => {
              const riskMetric = metrics.slice().sort((a, b) => (a.score.currentPct ?? a.score.total) - (b.score.currentPct ?? b.score.total))[0];
              if (!riskMetric) return '';
              const sc = riskMetric.score;
              const pct = Math.round(sc.currentPct ?? sc.total);
              const req70 = sc.targets?.scholarship;
              const msg = sc.scheme === 'summative'
                ? (pct >= 70 ? `Все курсы в зоне стипендии ≥ 70% ✓` : `${riskMetric.course.short}: сейчас ${pct}% — нужно ≥ 70%`)
                : sc.failedAdmission
                  ? `⚠️ ${riskMetric.course.short}: риск недопуска (${sc.admission.toFixed(0)}%)`
                  : (req70 && req70 > 50 && req70 !== Infinity)
                    ? `🛡 ${riskMetric.course.short}: для стипендии (70%) на Final нужно ≥ ${req70}`
                    : `✅ Стипендия под контролем (${riskMetric.course.short}: ${pct}%)`;
              return `<a class="rk-mini-row" href="#learn/${encodeURIComponent(riskMetric.course.id)}/grades">
                <div style="flex:1;min-width:0">
                  <div class="xs muted">Спасатель стипендии</div>
                  <strong style="font-size:.86rem">${esc(msg)}</strong>
                </div>
                <span class="muted">${icon('chevronRight', 15)}</span>
              </a>`;
            })()}

            <div class="campus-grid" style="grid-template-columns:repeat(2,minmax(0,1fr))">
              <a class="campus-tile" href="#reg/cheat">
                <strong style="font-size:.84rem">📋 Шпаргалка дня Х</strong>
                <span class="xs muted">План А / Б / В · 1 клик</span>
              </a>
              <a class="campus-tile" href="#reg/chats">
                <strong style="font-size:.84rem">💬 Чаты потоков</strong>
                <span class="xs muted">Статус пары и домашки</span>
              </a>
              <button type="button" class="campus-tile" id="td-ai-email" style="text-align:left">
                <strong style="font-size:.84rem">✉️ Письмо преподу</strong>
                <span class="xs muted">AI напишет RU / KZ / EN</span>
              </button>
              <button type="button" class="campus-tile" id="td-wrapped-btn" style="text-align:left">
                <strong style="font-size:.84rem">🎓 Semester Wrapped</strong>
                <span class="xs muted">Карточка итогов семестра</span>
              </button>
            </div>
          </section>
        </div>

        <!-- Правая колонка: Горящие ДЗ Canvas (строго по дате) + Экзамены -->
        <div class="stack">
          <section class="card stack-sm">
            <div class="row-between" style="gap:8px;flex-wrap:wrap">
              <h2 class="row" style="gap:7px">
                <span style="color:var(--crimson)">${icon('flame', 18)}</span>
                <span>${esc(t('today.hotHw'))}</span>
                ${hotTasks.length ? `<span class="badge badge-crimson mono">${hotTasks.length}</span>` : ''}
              </h2>
              <div class="row" style="gap:6px">
                <button type="button" class="btn btn-xs btn-soft" id="td-sync-hw" title="${esc(t('today.refresh'))}">${icon('rotate', 13)}</button>
                <a class="btn btn-xs btn-ghost" href="#tasks">${esc(t('today.allTasks'))}</a>
              </div>
            </div>

            ${displayHot.length ? `
              <div class="stack-xs">
                ${displayHot.map((tk) => {
                  const c = getCourseById(tk.subjectId);
                  const due = formatDue(tk.due);
                  return `<div class="task-row" style="padding:10px 11px">
                    <button type="button" class="check-box" data-done-task="${esc(tk.id)}" aria-label="Отметить">${icon('check', 13)}</button>
                    <div style="flex:1;min-width:0">
                      <div style="font-weight:750;font-size:.88rem;line-height:1.3">${esc(tk.title)}</div>
                      <div class="row" style="gap:6px;margin-top:3px;flex-wrap:wrap">
                        <span class="xs muted">${esc(c?.short || '')}</span>
                        <span class="badge ${due.cls || 'badge-soft'} mono">${esc(due.text)}${tk.dueTime ? ` · ${esc(tk.dueTime)}` : ''}</span>
                      </div>
                    </div>
                    <button type="button" class="btn btn-xs btn-soft" data-ai-hw="${esc(tk.id)}" title="AI-разбор">${icon('sparkles', 13)}</button>
                  </div>`;
                }).join('')}
              </div>
            ` : `
              <div class="stack-xs">
                <p class="sm muted">${esc(t('today.noHotHw'))}</p>
                ${!isCanvasConnected() ? renderHintBox(t('today.noHotHwHint'), { iconName: 'info', compact: true }) : ''}
              </div>
            `}
          </section>

          ${exams.length ? `
            <section class="card stack-sm">
              <h3 class="row" style="gap:7px">${icon('award', 16)} ${esc(t('today.exams'))}</h3>
              <div class="stack-xs">
                ${exams.map((ex) => {
                  const c = getCourseById(ex.subjectId);
                  const due = formatDue(ex.date);
                  return `<div class="rk-mini-row">
                    <div style="min-width:0">
                      <div style="font-weight:750;font-size:.86rem">${esc(ex.title)}</div>
                      <div class="xs muted">${esc(c?.short || '')} · ${esc(ex.date)}${ex.time ? ` ${esc(ex.time)}` : ''}</div>
                    </div>
                    <span class="badge ${due.cls || 'badge-soft'} mono">${esc(due.text)}</span>
                  </div>`;
                }).join('')}
              </div>
            </section>
          ` : ''}
        </div>
      </div>

      <!-- Компактный двойной блок: Последние оценки Canvas + Оценки рубежек (ВСК1 / ВСК2 / Final) -->
      <div class="today-grades-duo">
        <section class="card stack-sm">
          <div class="row-between">
            <h3 class="row" style="gap:6px">${icon('checkSquare', 16)} ${esc(t('today.recentGrades'))}</h3>
            <button type="button" class="btn btn-xs btn-soft" id="td-sync-grades" title="${esc(t('today.refresh'))}">${icon('rotate', 13)}</button>
          </div>
          ${recentFb.length ? `
            <div class="stack-xs">
              ${recentFb.map((fb) => {
                const c = getCourseById(fb.subjectId);
                const pct = fb.maxScore > 0 ? Math.round((fb.score / fb.maxScore) * 100) : fb.score;
                const cls = pct >= 70 ? 'ok' : pct >= 50 ? 'warn' : 'bad';
                return `<div class="rk-mini-row">
                  <div style="min-width:0;flex:1">
                    <div style="font-weight:700;font-size:.84rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(fb.title)}</div>
                    <div class="xs muted">${esc(c?.short || fb.courseCode || '')}${fb.comment ? ` · ${esc(fb.comment.slice(0, 40))}` : ''}</div>
                  </div>
                  <span class="rk-pill ${cls}">${esc(fb.score)}/${esc(fb.maxScore)}</span>
                </div>`;
              }).join('')}
            </div>
          ` : `<p class="xs muted">${esc(t('today.noRecentGrades'))}</p>`}
        </section>

        <section class="card stack-sm">
          <div class="row-between">
            <h3 class="row" style="gap:6px">${icon('award', 16)} ${esc(t('today.rkGrades'))}</h3>
            <button type="button" class="btn btn-xs btn-ghost" id="td-open-grades-drawer">${esc(t('top.grades'))} →</button>
          </div>
          ${metrics.length ? `
            <div class="stack-xs">
              ${metrics.map(({ course, score }) => {
                const pillCls = (v) => (v >= 70 ? 'ok' : v >= 50 ? 'warn' : 'bad');
                return `<a class="rk-mini-row" href="#learn/${encodeURIComponent(course.id)}/grades">
                  <div style="min-width:0;flex:1">
                    <div style="font-weight:700;font-size:.84rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(course.short || course.name)}</div>
                  </div>
                  <div class="rk-mini-pills">
                    ${score.scheme === 'summative'
                      ? `<span class="rk-pill ${pillCls(score.total)}">${Math.round(score.total)}%</span>`
                      : score.scheme === '1rk'
                        ? `<span class="rk-pill ${pillCls(score.rk1)}">РК ${Math.round(score.rk1)}</span><span class="rk-pill">Ex ${Math.round(score.exam)}</span>`
                        : `<span class="rk-pill ${pillCls(score.rk1)}">1: ${Math.round(score.rk1)}</span><span class="rk-pill ${pillCls(score.rk2)}">2: ${Math.round(score.rk2)}</span>`
                    }
                  </div>
                </a>`;
              }).join('')}
            </div>
          ` : `<p class="xs muted">${esc(t('today.noRkGrades'))}</p>`}
        </section>
      </div>
    </div>`;

    // Принудительное обновление Canvas с любой кнопки 🔄
    const doForceCanvas = async (btn) => {
      haptic('light');
      if (!isCanvasConnected()) {
        openCanvasConnectSheet(() => { updateTopGradesBadge(); renderToday(root); });
        return;
      }
      if (btn) btn.disabled = true;
      showToast(t('today.refreshing'));
      try {
        await refreshCanvasSync();
        updateTopGradesBadge();
        showToast('Canvas обновлён!', 'success');
        renderToday(root);
      } catch (err) {
        showToast(`Ошибка Canvas: ${err.message}`, 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    };

    root.querySelector('#td-force-canvas')?.addEventListener('click', (e) => doForceCanvas(e.currentTarget));
    root.querySelector('#td-sync-hw')?.addEventListener('click', (e) => doForceCanvas(e.currentTarget));
    root.querySelector('#td-sync-grades')?.addEventListener('click', (e) => doForceCanvas(e.currentTarget));
    root.querySelector('#td-open-du')?.addEventListener('click', () => openDuConnectSheet(() => { updateTopGradesBadge(); renderToday(root); }));
    root.querySelector('#td-empty-du')?.addEventListener('click', () => openDuConnectSheet(() => { updateTopGradesBadge(); renderToday(root); }));
    root.querySelector('#td-add-lesson')?.addEventListener('click', () => openLessonEditor(null, () => renderToday(root)));
    root.querySelector('#td-empty-add')?.addEventListener('click', () => openLessonEditor(null, () => renderToday(root)));
    root.querySelector('#kpi-hot-btn')?.addEventListener('click', () => { location.hash = '#tasks'; });
    root.querySelector('#kpi-gpa-btn')?.addEventListener('click', () => openGradesDrawer());
    root.querySelector('#td-open-grades-drawer')?.addEventListener('click', () => openGradesDrawer());
    root.querySelector('#td-wrapped-btn')?.addEventListener('click', () => openWrappedSheet());
    root.querySelector('#td-ai-email')?.addEventListener('click', () => {
      openFloatingAI('Напиши вежливое короткое письмо преподавателю Narxoz (на русском/казахском/английском — уточни какой) по поводу сдачи задания или пропуска пары.');
    });

    // Быстрая проверка статуса DU для бейджа на Пульте студента
    fetch(CONFIG.DU_STATUS_API, { cache: 'no-store' })
      .then((r) => r.ok ? r.json() : null)
      .then((d) => {
        const dot = root.querySelector('#td-du-dot');
        const txt = root.querySelector('#td-du-txt');
        if (!dot || !txt || !d) return;
        dot.className = `du-dot ${d.status === 'up' ? 'up' : d.status === 'slow' ? 'slow' : 'down'}`;
        txt.textContent = d.status === 'up' ? `DU · ${d.latencyMs}мс` : d.status === 'slow' ? `DU медл.` : 'DU лежит';
      }).catch(() => {});

    root.querySelectorAll('[data-day]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedDay = Number(btn.dataset.day) || 1;
        renderToday(root);
      });
    });

    root.querySelectorAll('[data-edit-lesson]').forEach((card) => {
      card.addEventListener('click', () => {
        const l = getSchedule().find((x) => x.id === card.dataset.editLesson);
        if (l) openLessonEditor(l, () => renderToday(root));
      });
    });

    root.querySelectorAll('[data-done-task]').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic('light');
        toggleTaskDone(btn.dataset.doneTask);
        renderToday(root);
      });
    });

    root.querySelectorAll('[data-ai-hw]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tk = openTasks.find((x) => x.id === btn.dataset.aiHw);
        if (tk) openHomeworkAiSheet(tk);
      });
    });
  };

  renderPage();
}
