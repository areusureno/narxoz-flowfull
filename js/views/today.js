// Экран 1: «Сегодня» (Пульт 3.0) — Live Activity, Академический пульс, 3 кольца KPI, Пары/Экзамены, .ics и AI-скан
import { DAYS } from '../../data/schedule.js';
import {
  db, isAuthenticated, getSchedule, isUsingCustomSchedule, upsertPersonalLesson, deletePersonalLesson,
  replacePersonalSchedule, resetPersonalSchedule, encodeScheduleShare, decodeScheduleShare,
  getSubject, getTeacherById, getTeachersForSubject,
  getAllTasks, isTaskDone, toggleTaskDone, computeSemesterGPA, getFocusStreak,
} from '../db.js';
import { getCourses } from '../courses.js';
import { isCanvasConnected, openCanvasConnectSheet, refreshCanvasSync } from '../connectors/canvas.js';
import { isDuConnected, openDuConnectSheet } from '../connectors/du.js';
import { openHomeworkHelperSheet } from './tasks.js';
import { icon } from '../icons.js';
import { t, getLang } from '../i18n.js';
import { esc, showToast, openSheet, closeSheet, formatDue, isBurningTask, celebrateConfetti, renderRingSVG } from '../ui.js';
import { generateScheduleICS, downloadTextFile } from '../ics.js';
import { parseScheduleScreenshotAI } from '../ai.js';
import { haptic } from '../telegram.js';

let selectedDay = (() => {
  const d = new Date().getDay();
  return d === 0 ? 1 : d;
})();
let schedMode = 'classes'; // 'classes' | 'exams'

function toMin(hhmm) {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function greetingText() {
  const h = new Date().getHours();
  if (h < 12) return t('greet.morning');
  if (h < 18) return t('greet.day');
  return t('greet.evening');
}

function dayShortLabel(d) {
  const lang = getLang();
  if (lang === 'kz') return d.kz;
  if (lang === 'en') return d.en;
  return d.short;
}

function buildLiveCardHtml() {
  const now = new Date();
  const realDow = now.getDay();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const schedule = getSchedule();

  if (realDow === 0) {
    const monFirst = schedule
      .filter((l) => l.day === 1 && !l.canceled)
      .sort((a, b) => toMin(a.start) - toMin(b.start))[0];
    const sub = monFirst ? getSubject(monFirst.subjectId) : null;
    return `
      <div class="live-card">
        <div class="live-top">
          <span class="live-pill">${icon('sparkles', 13)} ${esc(t('today.sunday'))}</span>
          <span class="mono xs" style="font-weight:800;opacity:.92">Narxoz Flow 3.0</span>
        </div>
        <h2>Отдыхай и набирайся сил</h2>
        <div class="live-meta">
          ${monFirst && sub
            ? `<span>${icon('clock', 15)} Ближайшая пара: Пн ${esc(monFirst.start)} — ${esc(sub.short)} (ауд. ${esc(monFirst.room)})</span>`
            : `<span>Повтори пару флеш-карточек или проверь дедлайны Canvas.</span>`}
        </div>
      </div>
    `;
  }

  const todayLessons = schedule
    .filter((l) => l.day === realDow && !l.canceled)
    .sort((a, b) => toMin(a.start) - toMin(b.start));

  const liveNow = todayLessons.find((l) => nowMin >= toMin(l.start) && nowMin < toMin(l.end));
  const nextUp = !liveNow ? todayLessons.find((l) => toMin(l.start) > nowMin) : null;

  if (liveNow) {
    const sub = getSubject(liveNow.subjectId);
    const teacher = getTeacherById(liveNow.teacherId);
    const total = Math.max(1, toMin(liveNow.end) - toMin(liveNow.start));
    const passed = nowMin - toMin(liveNow.start);
    const left = Math.max(1, total - passed);
    const pct = Math.min(100, Math.max(4, Math.round((passed / total) * 100)));
    return `
      <a class="live-card" href="#learn/${sub.id}">
        <div class="live-top">
          <span class="live-pill"><span class="live-dot"></span> ${esc(t('live.now'))}</span>
          <span class="mono small" style="font-weight:850">осталось ${left} мин</span>
        </div>
        <h2>${esc(sub.name)}</h2>
        <div class="live-meta">
          <span>${icon('mapPin', 15)} Ауд. ${esc(liveNow.room)}</span>
          <span>${icon('clock', 15)} ${esc(liveNow.start)}–${esc(liveNow.end)}</span>
          ${teacher ? `<span>${icon('user', 15)} ${esc(teacher.name)}</span>` : ''}
        </div>
        <div class="live-progress"><span style="width:${pct}%"></span></div>
      </a>
    `;
  }

  if (nextUp) {
    const sub = getSubject(nextUp.subjectId);
    const teacher = getTeacherById(nextUp.teacherId);
    const wait = toMin(nextUp.start) - nowMin;
    const waitTxt = wait >= 60 ? `через ${Math.floor(wait / 60)} ч ${wait % 60} м` : `через ${wait} мин`;
    return `
      <a class="live-card" href="#learn/${sub.id}">
        <div class="live-top">
          <span class="live-pill">${icon('clock', 13)} ${esc(t('live.next'))}</span>
          <span class="mono small" style="font-weight:850">${waitTxt}</span>
        </div>
        <h2>${esc(sub.name)}</h2>
        <div class="live-meta">
          <span>${icon('mapPin', 15)} Ауд. ${esc(nextUp.room)}</span>
          <span>${icon('clock', 15)} ${esc(nextUp.start)}–${esc(nextUp.end)}</span>
          ${teacher ? `<span>${icon('user', 15)} ${esc(teacher.name)}</span>` : ''}
        </div>
      </a>
    `;
  }

  return `
    <div class="live-card">
      <div class="live-top">
        <span class="live-pill">${icon('check', 13)} ${esc(t('live.done'))}</span>
        <span class="mono xs" style="font-weight:800;opacity:.92">Narxoz 3.0</span>
      </div>
      <h2>${esc(t('live.doneTitle'))}</h2>
      <div class="live-meta"><span>Открой «Курсы», чтобы прогнать What-If оценки или SRS-карточки.</span></div>
    </div>
  `;
}

export function refreshTodayLiveCard() {
  const slot = document.getElementById('live-card-slot');
  if (slot) slot.innerHTML = buildLiveCardHtml();
}

export function renderToday(container, ctx = {}) {
  const now = new Date();
  const realDow = now.getDay();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const schedule = getSchedule();
  const dayLessons = schedule
    .filter((l) => l.day === selectedDay)
    .sort((a, b) => toMin(a.start) - toMin(b.start));

  const allOpenTasks = getAllTasks().filter((tk) => !isTaskDone(tk.id));
  const burningTasks = allOpenTasks.filter(isBurningTask);
  const upcomingTasks = [...allOpenTasks]
    .sort((a, b) => {
      const ba = isBurningTask(a) ? 0 : 1;
      const bb = isBurningTask(b) ? 0 : 1;
      if (ba !== bb) return ba - bb;
      return (a.due || '9999').localeCompare(b.due || '9999');
    })
    .slice(0, 5);

  const gpaInfo = computeSemesterGPA();
  const streak = getFocusStreak();
  const syncMeta = db.personal.syncMeta || {};
  const dateLabel = now.toLocaleDateString(getLang() === 'en' ? 'en-US' : 'ru-RU', {
    weekday: 'long', day: 'numeric', month: 'long',
  });

  // Собираем экзамены из синхронизации DU/Canvas + задачи с меткой экзамена (без дублей!)
  const seenExamKeys = new Set();
  const examItems = [];
  const pushExam = (ex) => {
    const key = `${ex.subjectId}|${String(ex.title || '').trim().toLowerCase()}`;
    if (seenExamKeys.has(key)) return;
    seenExamKeys.add(key);
    examItems.push(ex);
  };
  for (const ex of Array.isArray(db.personal.exams) ? db.personal.exams : []) pushExam(ex);
  for (const tk of getAllTasks()) {
    if (/емтихан|exam|final|экзамен|қорытынды/i.test(tk.title)) {
      pushExam({
        id: tk.id,
        subjectId: tk.subjectId,
        title: tk.title,
        date: tk.due || '',
        time: tk.dueTime || '',
        room: tk.note || 'Canvas / DU',
        source: tk.source === 'canvas' ? 'Canvas' : 'План',
      });
    }
  }

  const recentFeedback = Array.isArray(db.personal.recentFeedback) ? db.personal.recentFeedback.slice(0, 3) : [];

  container.innerHTML = `
    <div class="view-in stack">
      ${!isAuthenticated() ? `
        <div class="guest-strip">
          <div class="row" style="gap:8px">
            <span class="badge badge-crimson">Без аккаунта</span>
            <span class="xs muted">Войди по эске или Google для облачного синка Canvas и DU</span>
          </div>
          <button type="button" class="btn btn-sm btn-primary" id="btn-guest-login">${icon('logIn', 14)} Войти</button>
        </div>` : ''}

      <div class="between" style="flex-wrap:wrap">
        <div>
          <p class="eyebrow">${esc(dateLabel)}</p>
          <h1>${esc(greetingText())}, ${esc(db.profile.displayName || 'студент')}</h1>
        </div>
        <div class="row" style="gap:7px">
          <button type="button" class="btn btn-sm btn-secondary" id="btn-sched-tools">${icon('sliders', 15)} ${esc(t('today.addLesson'))}</button>
          <button type="button" class="btn btn-sm btn-soft" id="btn-export-ics" title="Добавить в Apple/Google Calendar">${icon('download', 15)} .ics</button>
        </div>
      </div>

      <!-- Академический пульс + статус подключений DU / Canvas -->
      <div class="pulse-bar">
        <div class="row" style="gap:8px">
          <span class="badge badge-crimson mono">Неделя ${syncMeta.weekNumber || 15}</span>
          <span class="xs muted">${esc(syncMeta.semester || 'Осень 2026-2027')} · ${esc(db.profile.major || '6В06301 · 1 курс')}</span>
        </div>
        <div class="row" style="gap:6px">
          <button type="button" class="sync-pill" id="btn-pulse-canvas" title="Живая синхронизация canvas.narxoz.kz">
            <span class="sync-dot ${isCanvasConnected() ? 'on' : ''}"></span> Canvas
          </button>
          <button type="button" class="sync-pill" id="btn-pulse-du" title="Живая синхронизация du.narxoz.kz">
            <span class="sync-dot ${isDuConnected() ? 'on' : ''}"></span> DU
          </button>
        </div>
      </div>

      ${db.banner ? `
        <div class="announce-bar" role="status">
          <span style="color:var(--crimson-strong);margin-top:2px">${icon('megaphone', 20)}</span>
          <div><strong>Объявление потока</strong>${esc(db.banner)}</div>
        </div>` : ''}

      <div class="bento-grid">
        <!-- Левая колонка: Live Activity + Расписание (Пары / Экзамены) -->
        <div class="stack">
          <div id="live-card-slot">${buildLiveCardHtml()}</div>

          <section class="stack-sm">
            <div class="between" style="flex-wrap:wrap">
              <div class="row" style="gap:8px">
                <h2>${schedMode === 'exams' ? 'Сессия и экзамены' : esc(t('today.schedule'))}</h2>
                ${isUsingCustomSchedule() && schedMode === 'classes' ? '<span class="badge badge-blue">Моё</span>' : ''}
              </div>
              <div class="seg two" style="width:auto;min-width:196px">
                <button type="button" class="${schedMode === 'classes' ? 'active' : ''}" data-smode="classes">Пары</button>
                <button type="button" class="${schedMode === 'exams' ? 'active' : ''}" data-smode="exams">Экзамены</button>
              </div>
            </div>

            ${schedMode === 'classes' ? `
              <div class="day-strip" role="tablist" aria-label="Дни недели">
                ${DAYS.map((d) => {
                  const cnt = schedule.filter((l) => l.day === d.id && !l.canceled).length;
                  return `
                    <button type="button" class="day-pill ${d.id === selectedDay ? 'active' : ''} ${d.id === realDow ? 'today' : ''}" data-day="${d.id}">
                      <span>${esc(dayShortLabel(d))}</span>
                      <span class="day-dots" aria-hidden="true">${'<i></i>'.repeat(Math.min(cnt, 4))}</span>
                    </button>
                  `;
                }).join('')}
              </div>

              <div class="stack-sm" style="margin-top:4px">
                ${dayLessons.length ? dayLessons.map((l) => {
                  const sub = getSubject(l.subjectId);
                  const teacher = getTeacherById(l.teacherId);
                  const isNow = l.day === realDow && !l.canceled && nowMin >= toMin(l.start) && nowMin < toMin(l.end);
                  return `
                    <div class="lesson-card ${l.canceled ? 'canceled' : ''}" style="--sub-color:${sub.color}">
                      <div class="lesson-time">
                        <strong>${esc(l.start)}</strong>
                        <span>${esc(l.end)}</span>
                      </div>
                      <div class="lesson-bar"></div>
                      <div class="lesson-info">
                        <div class="between">
                          <a href="#learn/${sub.id}" style="font-weight:800;font-size:1rem">${esc(sub.name)}</a>
                          ${l.canceled
                            ? '<span class="badge badge-crimson">Отмена</span>'
                            : isNow
                              ? '<span class="badge badge-green">● Идёт</span>'
                              : `<span class="badge">${esc(l.type || 'Пара')}</span>`}
                        </div>
                        <div class="lesson-sub">
                          <span>${icon('mapPin', 14)} Ауд. ${esc(l.room)}</span>
                          ${teacher ? `<a href="#teachers/${teacher.id}" style="display:inline-flex;align-items:center;gap:4px;color:var(--crimson-strong);font-weight:650">${icon('user', 14)} ${esc(teacher.name)}</a>` : ''}
                          <span class="mono dim">${esc(sub.code)}</span>
                        </div>
                      </div>
                    </div>
                  `;
                }).join('') : `
                  <div class="card" style="text-align:center;padding:28px">
                    <div style="color:var(--crimson);margin-bottom:8px">${icon('sparkles', 28)}</div>
                    <h3>${esc(t('today.noLessons'))}</h3>
                    <p class="small muted" style="margin-top:4px">${esc(t('today.noLessonsSub'))}</p>
                  </div>`}
              </div>
            ` : `
              <div class="stack-sm" style="margin-top:4px">
                ${examItems.length ? examItems.map((ex) => {
                  const sub = getSubject(ex.subjectId);
                  const d = formatDue(ex.date);
                  return `
                    <a class="lesson-card" href="#learn/${sub.id}" style="--sub-color:${sub.color}">
                      <div class="lesson-bar"></div>
                      <div class="lesson-info">
                        <div class="between">
                          <strong>${esc(ex.title)}</strong>
                          <span class="badge badge-crimson">${esc(ex.source || 'Сессия')}</span>
                        </div>
                        <div class="lesson-sub">
                          <span>${esc(sub.name)}</span>
                          ${d.text ? `<span>${icon('clock', 13)} ${esc(d.text)} ${ex.time ? esc(ex.time) : ''}</span>` : ''}
                          ${ex.room ? `<span>${icon('mapPin', 13)} ${esc(ex.room)}</span>` : ''}
                        </div>
                      </div>
                    </a>
                  `;
                }).join('') : `
                  <div class="card stack-sm" style="text-align:center;padding:26px">
                    <div style="color:var(--crimson)">${icon('grad', 28)}</div>
                    <h3>Расписание экзаменов пока не подтянуто</h3>
                    <p class="small muted">Подключи Canvas и DU в Профиле — все даты Final и РК появятся здесь автоматически.</p>
                    <div><a href="#profile" class="btn btn-sm btn-soft">Настроить синхронизацию →</a></div>
                  </div>`}
              </div>
            `}
          </section>
        </div>

        <!-- Правая колонка (Spatial Bento Side): 3 Кольца KPI + Дедлайны + Свежий фидбек -->
        <aside class="stack">
          <div class="kpi-grid">
            <a class="kpi-card card-hover" href="#focus">
              ${renderRingSVG({
                pct: (gpaInfo.gpa / 4) * 100,
                size: 56,
                stroke: 5.5,
                color: gpaInfo.scholarshipSafe ? 'var(--green)' : 'var(--amber)',
                label: gpaInfo.gpa.toFixed(2),
                sub: 'GPA',
              })}
              <span class="kpi-lbl">${gpaInfo.scholarshipSafe ? 'Стипендия ✓' : 'Ниже 70%'}</span>
            </a>

            <a class="kpi-card card-hover" href="#tasks">
              ${renderRingSVG({
                pct: burningTasks.length ? Math.min(100, burningTasks.length * 25) : 100,
                size: 56,
                stroke: 5.5,
                color: burningTasks.length ? 'var(--crimson)' : 'var(--green)',
                label: String(burningTasks.length),
                sub: 'Горит',
              })}
              <span class="kpi-lbl">${burningTasks.length ? 'Срочные ДЗ' : 'Всё спокойно'}</span>
            </a>

            <a class="kpi-card card-hover" href="#focus">
              ${renderRingSVG({
                pct: Math.min(100, Math.max(12, streak * 15)),
                size: 56,
                stroke: 5.5,
                color: 'var(--blue)',
                label: `${streak}д`,
                sub: 'Стрик',
              })}
              <span class="kpi-lbl">${db.personal.focusMin || 0} мин</span>
            </a>
          </div>

          <section class="card stack-sm">
            <div class="between">
              <div class="row" style="gap:6px">
                <h3>${burningTasks.length ? 'Горящие ДЗ Canvas' : esc(t('today.upcoming'))}</h3>
                ${burningTasks.length ? `<span class="badge badge-crimson">${icon('flame', 11)} ${burningTasks.length}</span>` : ''}
              </div>
              <div class="row" style="gap:8px">
                ${isCanvasConnected() ? `<button type="button" class="btn btn-icon btn-ghost" id="btn-today-cv-sync" style="width:30px;height:30px;min-width:30px;min-height:30px" title="Обновить дедлайны Canvas">${icon('rotate', 14)}</button>` : ''}
                <a class="xs" style="color:var(--crimson-strong);font-weight:800" href="#tasks">${esc(t('today.allTasks'))} →</a>
              </div>
            </div>
            ${upcomingTasks.length ? upcomingTasks.map((tk) => {
              const sub = getSubject(tk.subjectId);
              const d = formatDue(tk.due);
              const burn = isBurningTask(tk);
              return `
                <div class="task-item ${burn ? 'burning' : ''}" style="padding:11px 12px">
                  <input type="checkbox" data-quick-done="${tk.id}" aria-label="Отметить выполненным">
                  <div class="task-body">
                    <div class="task-title small">${esc(tk.title)}</div>
                    <div class="xs muted">
                      ${esc(sub.short)}${d.text ? ` · <span style="${d.urgent ? 'color:var(--crimson-strong);font-weight:750' : ''}">${esc(d.text)}${tk.dueTime ? ` ${tk.dueTime}` : ''}</span>` : ''}
                    </div>
                  </div>
                  <div class="row" style="gap:4px;flex-wrap:nowrap">
                    <button type="button" class="btn btn-icon btn-soft" data-quick-ai="${tk.id}" style="width:30px;height:30px;min-width:30px;min-height:30px" title="Разобрать с Gemini">${icon('sparkles', 13)}</button>
                    ${tk.htmlUrl ? `<a href="${esc(tk.htmlUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-icon btn-secondary" style="width:30px;height:30px;min-width:30px;min-height:30px" title="Открыть в Canvas">${icon('externalLink', 13)}</a>` : ''}
                  </div>
                </div>
              `;
            }).join('') : `
              <div class="card-subtle" style="text-align:center">
                <p class="small muted">Все дедлайны закрыты — красавчик!</p>
              </div>`}
          </section>

          ${recentFeedback.length ? `
            <section class="card stack-sm">
              <div class="between">
                <h3>Последние оценки Canvas</h3>
                <span class="badge badge-green">Live</span>
              </div>
              ${recentFeedback.map((fb) => {
                const sub = getSubject(fb.subjectId);
                return `
                  <a class="user-row card-hover" href="#learn/${sub.id}">
                    <div style="min-width:0">
                      <strong class="small">${esc(fb.title)}</strong>
                      <div class="xs muted">${esc(sub.short)}${fb.comment ? ` · ${esc(fb.comment.slice(0, 48))}` : ''}</div>
                    </div>
                    <span class="badge badge-green mono">${esc(fb.score)}/${esc(fb.maxScore || 100)}</span>
                  </a>
                `;
              }).join('')}
            </section>` : ''}

          ${(db.personal.duNotifications || []).length ? `
            <section class="card stack-sm">
              <div class="between">
                <h3>Уведомления DU</h3>
                <span class="badge badge-green">Без анкет</span>
              </div>
              ${db.personal.duNotifications.slice(0, 3).map((n) => `
                <div class="card-subtle" style="padding:10px 12px">
                  <strong class="small">${esc(n.title)}</strong>
                  ${n.body ? `<p class="xs muted" style="margin-top:2px">${esc(n.body.slice(0, 110))}</p>` : ''}
                </div>
              `).join('')}
            </section>` : ''}

          <section class="ai-banner">
            <div style="min-width:0">
              <div class="eyebrow" style="color:var(--violet)">${icon('sparkles', 13)} Курсы, Банк РК & AI</div>
              <h3>Готовишься к РК или Final?</h3>
              <p class="xs muted" style="margin-top:3px">Открой What-If оценки по каждому курсу, реальные вопросы с РК и 55 конспектов.</p>
            </div>
            <div class="row" style="gap:8px;width:100%">
              <a href="#teachers/bank" class="btn btn-sm btn-secondary" style="flex:1">${icon('shield', 14)} Банк РК</a>
              <a href="#learn" class="btn btn-sm btn-ai" style="flex:1">${icon('layers', 14)} Мои курсы</a>
            </div>
          </section>
        </aside>
      </div>
    </div>
  `;

  container.querySelector('#btn-guest-login')?.addEventListener('click', () => {
    haptic('light');
    ctx.onOpenAuthGate?.();
  });

  container.querySelector('#btn-pulse-canvas')?.addEventListener('click', () => {
    haptic('light');
    openCanvasConnectSheet(() => renderToday(container, ctx));
  });

  container.querySelector('#btn-pulse-du')?.addEventListener('click', () => {
    haptic('light');
    openDuConnectSheet(() => renderToday(container, ctx));
  });

  container.querySelectorAll('[data-smode]').forEach((b) =>
    b.addEventListener('click', () => {
      haptic('selection');
      schedMode = b.dataset.smode;
      renderToday(container, ctx);
    })
  );

  container.querySelectorAll('[data-day]').forEach((b) =>
    b.addEventListener('click', () => {
      haptic('selection');
      selectedDay = Number(b.dataset.day);
      renderToday(container, ctx);
    })
  );

  container.querySelectorAll('[data-quick-done]').forEach((cb) =>
    cb.addEventListener('change', () => {
      toggleTaskDone(cb.dataset.quickDone);
      haptic('success');
      if (getAllTasks().every((tk) => isTaskDone(tk.id))) celebrateConfetti();
      showToast('Задача отмечена выполненной!');
      renderToday(container, ctx);
    })
  );

  container.querySelectorAll('[data-quick-ai]').forEach((b) =>
    b.addEventListener('click', () => {
      const found = allOpenTasks.find((tk) => tk.id === b.dataset.quickAi);
      if (found) openHomeworkHelperSheet(found);
    })
  );

  container.querySelector('#btn-today-cv-sync')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const r = await refreshCanvasSync();
      showToast(r.mode === 'api' ? `Canvas обновлён: ${r.tasksCount} заданий` : `Календарь обновлён (+${r.added})`, 'success');
      renderToday(container, ctx);
    } catch (err) {
      btn.disabled = false;
      showToast(err.message === 'EDGE_NOT_DEPLOYED' ? 'Подключи сервер canvas-sync' : err.message, 'error');
    }
  });

  container.querySelector('#btn-export-ics')?.addEventListener('click', () => {
    const ics = generateScheduleICS(getSchedule(), getSubject, getTeacherById);
    downloadTextFile('narxoz-schedule.ics', ics);
    showToast('Файл .ics скачан — открой его, чтобы добавить пары в Календарь!', 'success');
  });

  container.querySelector('#btn-sched-tools')?.addEventListener('click', () => {
    openScheduleManagerSheet(() => renderToday(container, ctx));
  });
}

function openScheduleManagerSheet(onChanged) {
  const schedule = getSchedule();
  openSheet('Моё расписание', `
    <div class="stack">
      <div class="row" style="gap:7px">
        <button type="button" class="btn btn-sm btn-primary" id="sh-add-lesson" style="flex:1">${icon('plus', 15)} Добавить пару</button>
        <button type="button" class="btn btn-sm btn-ai" id="sh-ai-scan" style="flex:1">${icon('camera', 15)} AI-скан скрина</button>
      </div>

      <div class="row" style="gap:7px">
        <button type="button" class="btn btn-sm btn-secondary" id="sh-share-code" style="flex:1">${icon('share', 15)} Поделиться ссылкой</button>
        <button type="button" class="btn btn-sm btn-secondary" id="sh-import-code" style="flex:1">${icon('upload', 15)} Вставить код</button>
      </div>

      ${isUsingCustomSchedule() ? `
        <button type="button" class="btn btn-sm btn-ghost btn-full" id="sh-reset-sched">${icon('rotate', 14)} Вернуть базовое расписание IT-1</button>
      ` : ''}

      <div class="stack-sm" style="max-height:42dvh;overflow-y:auto">
        ${schedule.map((l) => {
          const sub = getSubject(l.subjectId);
          const day = DAYS.find((d) => d.id === l.day)?.short || '';
          return `
            <div class="user-row">
              <div style="min-width:0">
                <strong>${day} ${esc(l.start)}–${esc(l.end)} · ${esc(sub.short)}</strong>
                <div class="xs muted">Ауд. ${esc(l.room)} · ${esc(l.type || 'Пара')}</div>
              </div>
              <div class="row" style="gap:5px;flex-wrap:nowrap">
                <button type="button" class="btn btn-icon btn-secondary" data-ed-pl="${l.id}" aria-label="Изменить">${icon('edit', 15)}</button>
                <button type="button" class="btn btn-icon btn-danger" data-del-pl="${l.id}" aria-label="Удалить">${icon('trash', 15)}</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `, (sh) => {
    sh.querySelector('#sh-add-lesson')?.addEventListener('click', () => {
      openLessonEditSheet(null, () => { onChanged(); openScheduleManagerSheet(onChanged); });
    });

    sh.querySelectorAll('[data-ed-pl]').forEach((b) =>
      b.addEventListener('click', () => {
        const found = getSchedule().find((x) => x.id === b.dataset.edPl);
        if (found) openLessonEditSheet(found, () => { onChanged(); openScheduleManagerSheet(onChanged); });
      })
    );

    sh.querySelectorAll('[data-del-pl]').forEach((b) =>
      b.addEventListener('click', () => {
        deletePersonalLesson(b.dataset.delPl);
        showToast('Пара удалена из твоего расписания');
        onChanged();
        openScheduleManagerSheet(onChanged);
      })
    );

    sh.querySelector('#sh-reset-sched')?.addEventListener('click', () => {
      resetPersonalSchedule();
      showToast('Возвращено общее расписание группы');
      closeSheet();
      onChanged();
    });

    sh.querySelector('#sh-share-code')?.addEventListener('click', async () => {
      const code = encodeScheduleShare();
      const link = `${window.location.origin}${window.location.pathname}#import=${code}`;
      try {
        await navigator.clipboard.writeText(link);
        showToast('Ссылка на расписание скопирована — кидай одногруппникам!', 'success');
      } catch {
        prompt('Скопируй ссылку для одногруппников:', link);
      }
    });

    sh.querySelector('#sh-import-code')?.addEventListener('click', () => {
      openSheet('Импорт расписания друга', `
        <form id="imp-code-form" class="stack">
          <p class="small muted">Вставь ссылку или код, которым поделился одногруппник:</p>
          <textarea class="textarea mono small" id="imp-code-in" placeholder="https://...#import=..." required></textarea>
          <button type="submit" class="btn btn-primary btn-full">Применить расписание</button>
        </form>
      `, (sh2) => {
        sh2.querySelector('#imp-code-form')?.addEventListener('submit', (e) => {
          e.preventDefault();
          try {
            const raw = sh2.querySelector('#imp-code-in').value.trim();
            const code = raw.includes('#import=') ? raw.split('#import=')[1] : raw;
            const lessons = decodeScheduleShare(code);
            replacePersonalSchedule(lessons);
            closeSheet();
            showToast(`Импортировано ${lessons.length} пар!`, 'success');
            onChanged();
          } catch {
            showToast('Не удалось прочитать код расписания', 'error');
          }
        });
      });
    });

    sh.querySelector('#sh-ai-scan')?.addEventListener('click', () => {
      openSheet('AI-сканер скриншота du.narxoz.kz', `
        <form id="ai-sched-form" class="stack">
          <p class="small muted">Загрузи скриншот своего расписания из портала <strong>du.narxoz.kz</strong> — Gemini Vision сам распознает дни, время, аудитории и предметы.</p>
          <div class="field">
            <label for="ai-sched-file">Скриншот расписания (PNG / JPG)</label>
            <input class="input" type="file" id="ai-sched-file" accept="image/*" required>
          </div>
          <p id="ai-sched-status" class="small muted" hidden></p>
          <button type="submit" class="btn btn-ai btn-full" id="ai-sched-go">${icon('sparkles', 16)} Распознать пары</button>
        </form>
      `, (sh2) => {
        sh2.querySelector('#ai-sched-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const file = sh2.querySelector('#ai-sched-file').files?.[0];
          const st = sh2.querySelector('#ai-sched-status');
          const btn = sh2.querySelector('#ai-sched-go');
          if (!file) return;
          btn.disabled = true;
          st.hidden = false;
          st.textContent = 'Gemini анализирует скриншот…';
          try {
            const lessons = await parseScheduleScreenshotAI(file);
            replacePersonalSchedule(lessons);
            closeSheet();
            celebrateConfetti();
            showToast(`Готово! Распознано ${lessons.length} пар`, 'success');
            onChanged();
          } catch (err) {
            btn.disabled = false;
            st.style.color = 'var(--crimson-strong)';
            st.textContent = err.message === 'NO_AI_KEY'
              ? 'Добавь ключ Google AI Studio в Профиль → AI-настройки (или задеплой Edge Function).'
              : err.message;
          }
        });
      });
    });
  });
}

function openLessonEditSheet(lesson, onSaved) {
  const isEdit = Boolean(lesson);
  const courses = getCourses();
  const subId = lesson?.subjectId || courses[0].id;
  const teachers = getTeachersForSubject(subId);

  openSheet(isEdit ? 'Редактировать пару' : 'Новая пара', `
    <form id="pl-form" class="stack">
      <div class="row">
        <div class="field" style="flex:1">
          <label for="pl-day">День</label>
          <select class="select" id="pl-day">
            ${DAYS.map((d) => `<option value="${d.id}" ${(lesson?.day || selectedDay) === d.id ? 'selected' : ''}>${d.name}</option>`).join('')}
          </select>
        </div>
        <div class="field" style="flex:1">
          <label for="pl-type">Тип</label>
          <select class="select" id="pl-type">
            ${['Лекция', 'Практика', 'Лабораторная', 'Семинар'].map((tp) => `<option value="${tp}" ${lesson?.type === tp ? 'selected' : ''}>${tp}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="field">
        <label for="pl-sub">Курс</label>
        <select class="select" id="pl-sub">
          ${courses.map((s) => `<option value="${s.id}" ${s.id === subId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
        </select>
      </div>

      <div class="row">
        <div class="field" style="flex:1"><label for="pl-start">Начало</label><input class="input" type="time" id="pl-start" value="${esc(lesson?.start || '08:00')}" required></div>
        <div class="field" style="flex:1"><label for="pl-end">Конец</label><input class="input" type="time" id="pl-end" value="${esc(lesson?.end || '09:15')}" required></div>
      </div>

      <div class="row">
        <div class="field" style="flex:1"><label for="pl-room">Аудитория</label><input class="input" id="pl-room" value="${esc(lesson?.room || '')}" placeholder="Например: 511" required></div>
        <div class="field" style="flex:1">
          <label for="pl-teacher">Преподаватель</label>
          <select class="select" id="pl-teacher">
            <option value="">Не выбран</option>
            ${teachers.map((tc) => `<option value="${tc.id}" ${tc.id === lesson?.teacherId ? 'selected' : ''}>${esc(tc.name)}</option>`).join('')}
          </select>
        </div>
      </div>

      <button type="submit" class="btn btn-primary btn-full">Сохранить пару</button>
    </form>
  `, (sh) => {
    sh.querySelector('#pl-sub')?.addEventListener('change', (e) => {
      const list = getTeachersForSubject(e.target.value);
      const sel = sh.querySelector('#pl-teacher');
      if (sel) {
        sel.innerHTML = `<option value="">Не выбран</option>${list.map((tc) => `<option value="${tc.id}">${esc(tc.name)}</option>`).join('')}`;
      }
    });

    sh.querySelector('#pl-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      upsertPersonalLesson({
        id: lesson?.id,
        day: Number(sh.querySelector('#pl-day').value),
        start: sh.querySelector('#pl-start').value,
        end: sh.querySelector('#pl-end').value,
        subjectId: sh.querySelector('#pl-sub').value,
        room: sh.querySelector('#pl-room').value.trim(),
        type: sh.querySelector('#pl-type').value,
        teacherId: sh.querySelector('#pl-teacher').value,
      });
      showToast('Расписание сохранено');
      onSaved();
    });
  });
}
