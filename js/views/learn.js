// Экран 2: «Курсы» (Единый Хаб Курса Narxoz Flow 3.0)
// Внутри каждого курса ВСЁ в одном месте:
//   1) Конспекты & SRS (55 тем, KaTeX, Java, Active Recall, 3D SRS, Квиз, AI-конспект, Банк РК)
//   2) Оценки & What-If симулятор (100% формула ВСК-1 + ВСК-2 + Экзамен + Посещаемость)
//   3) Задания и дедлайны курса
//   4) Материалы курса (слот под лекции/слайды/Notion из Canvas + AI-разбор)
import {
  db, getSubject, getTopicsForSubject, getTopicById, getTeacherStats,
  getExamReportCountForSubject,
  rateFlashCard, isFlashMastered, getFlashState,
  savePersonalAITopic, deletePersonalAITopic,
  updateSubjectGrade, toggleTaskDone, isTaskDone, addTask, deleteTask, isAdmin,
} from '../db.js';
import { getCourses, getCourseMetrics, calculateCourseScore } from '../courses.js';
import { openCanvasConnectSheet } from '../connectors/canvas.js';
import { openDuConnectSheet } from '../connectors/du.js';
import { openHomeworkHelperSheet } from './tasks.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import {
  esc, showToast, openSheet, closeSheet, renderFormulaBlock, bindCopyButtons,
  celebrateConfetti, renderRingSVG, formatDue, isBurningTask,
} from '../ui.js';
import { generateStudyTopicAI, askCourseTutorAI } from '../ai.js';
import { haptic } from '../telegram.js';

const topicLevelBySub = {};
const topicQueryBySub = {};
const courseTabBySub = {}; // courseId -> 'notes' | 'grades' | 'tasks' | 'materials'
let topicTab = 'cards'; // 'cards' | 'examples' | 'flash' | 'quiz'
let flashIdx = 0;
let flashFlipped = false;
let lastTopicId = '';
let quizState = null;
let activeFlashKeyHandler = null;

function clearFlashKeyHandler() {
  if (activeFlashKeyHandler) {
    window.removeEventListener('keydown', activeFlashKeyHandler);
    activeFlashKeyHandler = null;
  }
}

export function renderLearn(container, subjectId, topicId) {
  clearFlashKeyHandler();
  if (topicId) {
    renderTopicDetail(container, subjectId, topicId);
    return;
  }
  if (subjectId) {
    renderCourseHub(container, subjectId);
    return;
  }

  const courses = getCourses();
  container.innerHTML = `
    <div class="view-in stack">
      <div class="between" style="flex-wrap:wrap">
        <div>
          <p class="eyebrow">${icon('layers', 13)} ${esc(t('learn.eyebrow'))}</p>
          <h1>${esc(t('learn.title'))}</h1>
          <p class="small muted" style="margin-top:4px">${esc(t('learn.sub'))}</p>
        </div>
        <button type="button" class="btn btn-ai" id="open-ai-global">${icon('sparkles', 16)} AI-конспект</button>
      </div>

      <div class="subjects-grid">
        ${courses.map((c) => {
          const m = getCourseMetrics(c.id);
          const pct = Math.round(m.score.total);
          const dueInfo = m.tasks.nextDeadline?.due ? formatDue(m.tasks.nextDeadline.due) : null;
          const mainTeacher = m.teachers[0]?.name || c.syncedTeacher || '';
          const ringColor = m.score.scholarshipOk ? c.color : 'var(--amber)';

          return `
            <a class="course-card" href="#learn/${c.id}" style="--sub-color:${c.color}">
              <div class="between" style="align-items:flex-start;gap:12px">
                <div class="row" style="gap:12px;flex-wrap:nowrap;min-width:0">
                  <span class="sub-icon">${icon(c.icon || 'book', 23)}</span>
                  <div style="min-width:0">
                    <div class="row" style="gap:6px">
                      <span class="mono xs dim">${esc(c.code)}</span>
                      ${m.sources.map((src) => `<span class="badge badge-blue" style="padding:2px 7px;font-size:.66rem">${esc(src)}</span>`).join('')}
                    </div>
                    <h3 style="margin-top:3px">${esc(c.name)}</h3>
                    ${mainTeacher ? `<div class="xs muted" style="margin-top:2px">${esc(mainTeacher)}</div>` : ''}
                  </div>
                </div>
                ${renderRingSVG({
                  pct,
                  size: 56,
                  stroke: 5.5,
                  color: ringColor,
                  label: `${pct}%`,
                  sub: m.score.grade.letter,
                })}
              </div>

              <div class="course-metrics-row">
                <div class="course-metric-pill">
                  <span>ВСК1 · ВСК2</span>
                  <strong>${m.score.rk1} · ${m.score.rk2}</strong>
                </div>
                <div class="course-metric-pill">
                  <span>Явка</span>
                  <strong style="color:${m.attendance.pct < 80 ? 'var(--crimson-strong)' : m.attendance.pct < 86 ? 'var(--amber)' : 'var(--green)'}">${m.attendance.pct}%</strong>
                </div>
                <div class="course-metric-pill">
                  <span>ДЗ · Темы</span>
                  <strong>${m.tasks.open.length} · ${m.study.topicsCount}</strong>
                </div>
              </div>

              <div class="between" style="flex-wrap:wrap">
                <div class="row" style="gap:6px">
                  <span class="badge ${m.study.srs.mastered === m.study.srs.total && m.study.srs.total > 0 ? 'badge-green' : ''}">
                    SRS ${m.study.srs.mastered}/${m.study.srs.total}
                  </span>
                  ${m.retakeRisk ? '<span class="badge badge-crimson">⚠ Риск</span>' : ''}
                  ${dueInfo ? `<span class="badge ${dueInfo.urgent ? 'badge-amber' : ''}">${icon('clock', 11)} ${esc(dueInfo.text)}</span>` : ''}
                </div>
                <span class="xs" style="color:var(--crimson-strong);font-weight:800">Открыть →</span>
              </div>
            </a>
          `;
        }).join('')}
      </div>
    </div>
  `;

  container.querySelector('#open-ai-global')?.addEventListener('click', () => {
    openAICopilotSheet(courses[0].id, (created) => {
      location.hash = `#learn/${created.subjectId}/${created.id}`;
    });
  });
}

// ══════════════════════════════════════════════════
// ЕДИНЫЙ ХАБ КОНКРЕТНОГО КУРСА (4 ВКЛАДКИ В ОДНОМ МЕСТЕ)
// ══════════════════════════════════════════════════
function renderCourseHub(container, subjectId) {
  const m = getCourseMetrics(subjectId);
  const sub = m.course;
  const activeTab = courseTabBySub[sub.id] || 'notes';

  container.innerHTML = `
    <div class="view-in stack">
      <div class="between" style="flex-wrap:wrap">
        <a class="btn btn-sm btn-secondary" href="#learn">${icon('arrowLeft', 15)} Все курсы</a>
        <div class="row" style="gap:7px">
          <button type="button" class="btn btn-sm btn-secondary" id="btn-course-tutor">${icon('messageSquare', 15)} AI-тьютор</button>
          <button type="button" class="btn btn-sm btn-soft" id="btn-blitz-quiz">${icon('zap', 15)} Блиц-квиз</button>
          <button type="button" class="btn btn-sm btn-ai" id="btn-ai-sub">${icon('sparkles', 15)} Конспект</button>
        </div>
      </div>

      <!-- Course Hero -->
      <section class="course-hero stack" style="--sub-color:${sub.color}">
        <div class="between" style="align-items:flex-start;flex-wrap:wrap;gap:14px">
          <div style="min-width:0;flex:1">
            <p class="eyebrow" style="color:${sub.color}">${icon(sub.icon || 'book', 14)} ${esc(sub.code)} · ${sub.credits || 5} кред.</p>
            <h1>${esc(sub.name)}</h1>
            ${m.teachers[0] ? `
              <p class="small muted" style="margin-top:5px">
                Преподаватель: <a href="#teachers/${m.teachers[0].id}" style="color:var(--crimson-strong);font-weight:750">${esc(m.teachers[0].name)}</a>
              </p>` : ''}
          </div>
          ${renderRingSVG({
            pct: m.score.total,
            size: 74,
            stroke: 6.5,
            color: m.score.scholarshipOk ? sub.color : 'var(--amber)',
            label: `${Math.round(m.score.total)}%`,
            sub: `${m.score.grade.letter} · ${m.score.grade.gpa.toFixed(2)}`,
          })}
        </div>

        <div class="row" style="gap:6px">
          <span class="badge">ВСК-1: <strong class="mono">${m.score.rk1}%</strong></span>
          <span class="badge">ВСК-2: <strong class="mono">${m.score.rk2}%</strong></span>
          <span class="badge">Экзамен: <strong class="mono">${m.score.exam}%</strong></span>
          <span class="badge ${m.attendance.pct < 80 ? 'badge-crimson' : 'badge-blue'}">
            Явка: <strong class="mono">${m.attendance.pct}%</strong>
          </span>
          <span class="badge ${m.score.scholarshipOk ? 'badge-green' : 'badge-amber'}">
            ${m.score.scholarshipOk ? 'Стипендия ✓' : 'Нужно ≥70%'}
          </span>
        </div>
      </section>

      <!-- 4 вкладки курса -->
      <div class="seg four" role="tablist">
        <button type="button" class="${activeTab === 'notes' ? 'active' : ''}" data-ctab="notes">Конспекты (${m.study.topicsCount})</button>
        <button type="button" class="${activeTab === 'grades' ? 'active' : ''}" data-ctab="grades">Оценки</button>
        <button type="button" class="${activeTab === 'tasks' ? 'active' : ''}" data-ctab="tasks">ДЗ (${m.tasks.open.length})</button>
        <button type="button" class="${activeTab === 'materials' ? 'active' : ''}" data-ctab="materials">Файлы (${m.materials.length})</button>
      </div>

      <div id="course-tab-body"></div>
    </div>
  `;

  container.querySelectorAll('[data-ctab]').forEach((b) =>
    b.addEventListener('click', () => {
      haptic('selection');
      courseTabBySub[sub.id] = b.dataset.ctab;
      renderCourseHub(container, subjectId);
    })
  );

  container.querySelector('#btn-course-tutor')?.addEventListener('click', () => {
    openCourseTutorSheet(m);
  });

  container.querySelector('#btn-ai-sub')?.addEventListener('click', () => {
    openAICopilotSheet(sub.id, (created) => {
      location.hash = `#learn/${sub.id}/${created.id}`;
    });
  });

  container.querySelector('#btn-blitz-quiz')?.addEventListener('click', () => {
    openBlitzQuizSheet(sub);
  });

  const body = container.querySelector('#course-tab-body');
  if (activeTab === 'grades') renderCourseGradesTab(body, container, m);
  else if (activeTab === 'tasks') renderCourseTasksTab(body, container, m);
  else if (activeTab === 'materials') renderCourseMaterialsTab(body, container, m);
  else renderCourseNotesTab(body, container, m);
}

// ── Вкладка курса 1: Конспекты, Поиск, Банк РК и RateMyNarxoz ──
function renderCourseNotesTab(host, rootContainer, m) {
  const sub = m.course;
  const allTopics = getTopicsForSubject(sub.id);
  const levels = [...new Set(allTopics.map((tp) => tp.level).filter(Boolean))];
  const activeLevel = topicLevelBySub[sub.id] || '';

  const renderTopicListHtml = () => {
    const q = (topicQueryBySub[sub.id] || '').trim().toLowerCase();
    const lv = topicLevelBySub[sub.id] || '';
    const filtered = allTopics.filter((tp) => {
      if (lv && tp.level !== lv) return false;
      if (!q) return true;
      return `${tp.title} ${tp.subtitle}`.toLowerCase().includes(q);
    });
    if (!filtered.length) {
      return `
        <div class="card" style="text-align:center;padding:24px">
          <p class="small muted">${allTopics.length ? 'По этому запросу тем нет — попробуй очистить поиск.' : 'Для этого курса пока нет встроенных тем — создай первый конспект кнопкой «AI-конспект»!'}</p>
        </div>`;
    }
    return filtered.map((tp) => {
      const totalF = (tp.flash || []).length;
      const known = (tp.flash || []).filter((_, i) => isFlashMastered(`${tp.id}:${i}`)).length;
      return `
        <div class="topic-row">
          <a href="#learn/${sub.id}/${tp.id}" style="flex:1;min-width:0">
            <div class="row" style="gap:6px;margin-bottom:4px">
              <span class="badge ${tp.isAI ? 'badge-violet' : 'badge-crimson'}">${esc(tp.level)}</span>
              ${totalF ? `<span class="badge ${known === totalF ? 'badge-green' : ''}">SRS ${known}/${totalF}</span>` : ''}
            </div>
            <h3>${esc(tp.title)}</h3>
            <p class="small muted">${esc(tp.subtitle)}</p>
          </a>
          <div class="row" style="gap:4px;flex-wrap:nowrap">
            ${tp.isAI ? `<button type="button" class="btn btn-icon btn-ghost" data-del-ai="${tp.id}" aria-label="Удалить AI-тему">${icon('trash', 15)}</button>` : ''}
            <a href="#learn/${sub.id}/${tp.id}" class="dim" style="padding:6px">${icon('chevronRight', 18)}</a>
          </div>
        </div>
      `;
    }).join('');
  };

  host.innerHTML = `
    <div class="stack">
      <a class="ai-banner card-hover" href="#teachers/bank/${sub.id}">
        <div style="min-width:0">
          <div class="eyebrow" style="color:var(--crimson-strong)">${icon('shield', 12)} Банк «Что спрашивали»</div>
          <h3>Вопросы с прошлых РК и Final по курсу (${getExamReportCountForSubject(sub.id)})</h3>
          <p class="xs muted" style="margin-top:2px">Реальные темы от студентов + AI-сводка, что учить в первую очередь.</p>
        </div>
        <span class="btn btn-sm btn-soft">Открыть →</span>
      </a>

      <section class="stack-sm">
        <div class="search-wrap">
          <span class="search-ic">${icon('search', 16)}</span>
          <input class="input" type="search" id="topic-search" value="${esc(topicQueryBySub[sub.id] || '')}"
            placeholder="${sub.id === 'english' ? 'Поиск: Past Perfect, Passive, Modal…' : 'Быстрый поиск по темам и формулам…'}" autocomplete="off">
        </div>

        ${levels.length > 1 ? `
          <div class="chips-scroll">
            <button type="button" class="chip ${!activeLevel ? 'active' : ''}" data-tlvl="">Все (${allTopics.length})</button>
            ${levels.map((lv) => {
              const cnt = allTopics.filter((tp) => tp.level === lv).length;
              return `<button type="button" class="chip ${activeLevel === lv ? 'active' : ''}" data-tlvl="${esc(lv)}">${esc(lv)} (${cnt})</button>`;
            }).join('')}
          </div>` : ''}

        <div class="stack-sm" id="topics-list-host">${renderTopicListHtml()}</div>
      </section>

      ${m.teachers.length ? `
        <section class="card stack-sm">
          <div class="between">
            <div>
              <p class="eyebrow">${icon('star', 12)} RateMyNarxoz</p>
              <h3>Преподаватели по курсу</h3>
            </div>
            <a class="xs" style="color:var(--crimson-strong);font-weight:800" href="#teachers/profs">Все преподы →</a>
          </div>
          <div class="two-col">
            ${m.teachers.map((tc) => {
              const st = getTeacherStats(tc.id);
              return `
                <a class="user-row card-hover" href="#teachers/${tc.id}">
                  <div style="min-width:0">
                    <strong>${esc(tc.name)}</strong>
                    <div class="xs muted">${esc(tc.role)} · ${st.count} отз.</div>
                  </div>
                  <span class="badge ${st.avg >= 4.2 ? 'badge-green' : st.count ? 'badge-amber' : ''}">
                    ${icon('star', 12)} ${st.count ? st.avg.toFixed(1) : '—'}
                  </span>
                </a>
              `;
            }).join('')}
          </div>
        </section>` : ''}
    </div>
  `;

  host.querySelector('#topic-search')?.addEventListener('input', (e) => {
    topicQueryBySub[sub.id] = e.target.value;
    const listHost = host.querySelector('#topics-list-host');
    if (listHost) {
      listHost.innerHTML = renderTopicListHtml();
      bindDeleteAI(listHost, rootContainer, sub.id);
    }
  });

  host.querySelectorAll('[data-tlvl]').forEach((b) =>
    b.addEventListener('click', () => {
      haptic('selection');
      topicLevelBySub[sub.id] = b.dataset.tlvl;
      renderCourseHub(rootContainer, sub.id);
    })
  );

  bindDeleteAI(host, rootContainer, sub.id);
}

// ── Вкладка курса 2: Интерактивный 100% What-If симулятор + Посещаемость курса ──
function renderCourseGradesTab(host, rootContainer, m) {
  const sub = m.course;
  const draft = { rk1: m.score.rk1, rk2: m.score.rk2, exam: m.score.exam };

  const formatTarget = (val) => {
    if (val === null) return '<span class="badge badge-crimson">Недопуск</span>';
    if (val === Infinity) return '<span class="badge">недостижимо</span>';
    const cls = val <= 65 ? 'badge-green' : val <= 85 ? 'badge-amber' : 'badge-crimson';
    return `<span class="badge ${cls}">нужно ${val}%</span>`;
  };

  const drawSim = () => {
    const sim = calculateCourseScore(draft);
    const outEl = host.querySelector('#whatif-live-out');
    if (!outEl) return;
    outEl.innerHTML = `
      <div class="gpa-hero">
        <div>
          <p class="xs muted" style="font-weight:800;text-transform:uppercase;letter-spacing:.05em">Прогноз итога (100% формула)</p>
          <div class="row" style="gap:10px;align-items:baseline;margin-top:4px">
            <span class="gpa-num" style="color:${sim.scholarshipOk ? 'var(--green)' : sim.total >= 50 ? 'var(--amber)' : 'var(--crimson-strong)'}">${sim.total.toFixed(1)}%</span>
            <span class="badge badge-${sim.grade.color}">${sim.grade.letter} · ${sim.grade.gpa.toFixed(2)} GPA</span>
          </div>
        </div>
        <div class="stack-sm" style="align-items:flex-end">
          <span class="badge ${sim.failedAdmission ? 'badge-crimson' : 'badge-blue'}">Допуск (РК1+РК2)/2: ${sim.admission.toFixed(1)}%</span>
          <span class="badge ${sim.scholarshipOk ? 'badge-green' : 'badge-amber'}">
            ${sim.failedAdmission ? 'Недопуск (<50%)' : sim.failedExam ? 'Провал экзамена (<50%)' : sim.scholarshipOk ? 'Стипендия сохранена ✓' : 'Ниже 70% (риск стипендии)'}
          </span>
        </div>
      </div>

      <div class="card stack-sm">
        <h3>Сколько нужно набрать на экзамене (при текущих ВСК-1 и ВСК-2)?</h3>
        <div class="user-row"><strong class="small">A (95+ · 4.00)</strong>${formatTarget(sim.targets.A)}</div>
        <div class="user-row"><strong class="small">A− (90+ · 3.67)</strong>${formatTarget(sim.targets.Aminus)}</div>
        <div class="user-row"><strong class="small">B (80+ · 3.00)</strong>${formatTarget(sim.targets.B)}</div>
        <div class="user-row"><strong class="small">C+ (70+ · стипендия)</strong>${formatTarget(sim.targets.scholarship)}</div>
        <div class="user-row"><strong class="small">Проходной (50+)</strong>${formatTarget(sim.targets.pass)}</div>
      </div>
    `;
  };

  host.innerHTML = `
    <div class="stack">
      <section class="card stack">
        <div class="between" style="flex-wrap:wrap">
          <div>
            <p class="eyebrow">${icon('award', 12)} What-If симулятор · 30 / 30 / 40</p>
            <h3>Двигай баллы — смотри итог сразу</h3>
          </div>
          <span class="badge badge-blue">DU + Canvas</span>
        </div>

        <div class="stack-sm">
          <div class="field">
            <div class="between">
              <label for="wi-rk1">ВСК-1 / РК-1 (30% · ${m.g.rk1Source === 'du' ? 'DU ✓' : 'вручную / DU'})</label>
              <strong class="mono" id="wi-rk1-v">${draft.rk1}%</strong>
            </div>
            <input type="range" class="whatif-slider" id="wi-rk1" min="0" max="100" value="${draft.rk1}">
          </div>

          <div class="field">
            <div class="between">
              <label for="wi-rk2">ВСК-2 / САБ-2 (30% · ${m.g.rk2Source === 'canvas' ? 'Canvas ✓' : m.g.rk2Source === 'du' ? 'DU ✓' : 'Canvas'})</label>
              <strong class="mono" id="wi-rk2-v">${draft.rk2}%</strong>
            </div>
            <input type="range" class="whatif-slider" id="wi-rk2" min="0" max="100" value="${draft.rk2}">
          </div>

          <div class="field">
            <div class="between">
              <label for="wi-ex">Экзамен / Final (40%${m.g.examSource ? ` · ${m.g.examSource === 'canvas' ? 'Canvas ✓' : 'DU ✓'}` : ''})</label>
              <strong class="mono" id="wi-ex-v">${draft.exam}%</strong>
            </div>
            <input type="range" class="whatif-slider" id="wi-ex" min="0" max="100" value="${draft.exam}">
          </div>
        </div>

        <div class="row" style="gap:8px">
          <button type="button" class="btn btn-primary" style="flex:1" id="wi-save">${icon('check', 15)} Сохранить в мой GPA</button>
          <button type="button" class="btn btn-secondary" id="wi-reset">${icon('rotate', 15)} Сброс</button>
        </div>
      </section>

      <div id="whatif-live-out" class="stack"></div>

      <!-- Посещаемость курса (Retake Alert 2.0) -->
      <section class="card stack-sm">
        <div class="between" style="flex-wrap:wrap">
          <div>
            <p class="eyebrow">${icon('alert', 12)} Посещаемость курса ${m.attendance.source === 'du' ? '· DU ✓' : ''}</p>
            <h3>${m.attendance.pct}% · ${m.attendance.source === 'du' ? `${m.attendance.attended} из ${m.attendance.totalSessions} занятий` : `Пропусков: ${m.attendance.absences} из ${m.attendance.maxAbsences}`}</h3>
            <p class="xs muted" style="margin-top:3px">
              ${m.attendance.safeSkipsLeft <= 0
                ? '<strong style="color:var(--crimson-strong)">Лимит 20% исчерпан — риск Retake!</strong>'
                : `Осталось безопасных пропусков: <strong>${m.attendance.safeSkipsLeft}</strong>`}
            </p>
          </div>
          <div class="row" style="gap:6px;flex-wrap:nowrap">
            <button type="button" class="btn btn-sm btn-secondary" id="c-du-sync">${icon('link', 13)} DU</button>
            <button type="button" class="btn btn-icon btn-secondary" id="c-abs-dec">−</button>
            <button type="button" class="btn btn-icon btn-soft" id="c-abs-inc">+</button>
          </div>
        </div>
        <div class="abs-bar"><i style="width:${m.attendance.pct}%;background:${m.attendance.pct < 80 ? 'var(--crimson)' : m.attendance.pct < 86 ? 'var(--amber)' : 'var(--green)'}"></i></div>
        ${m.attendance.sessions.length ? `
          <div class="att-strip" aria-label="История посещений">
            ${m.attendance.sessions.slice(-24).map((s) => `
              <span class="att-cell ${s.status === 'п' ? 'p' : s.status === 'нб' ? 'nb' : ''}" title="${esc(`${s.date || ''} ${s.time || ''} ${s.room || ''} · ${s.status}`)}">${esc(s.status)}</span>
            `).join('')}
          </div>` : ''}
        ${m.attendance.absences > 0 ? `
          <div class="row" style="margin-top:4px">
            <a href="https://du.narxoz.kz/lfk/me" target="_blank" rel="noopener noreferrer" class="xs" style="color:var(--crimson-strong);font-weight:800">
              Есть уважительная причина? Загрузить справку ЛФК в DU ↗
            </a>
          </div>` : ''}
      </section>

      ${renderCanvasBreakdownHtml(sub.id)}
    </div>
  `;

  drawSim();

  const bindSlider = (id, key, lblId) => {
    host.querySelector(id)?.addEventListener('input', (e) => {
      draft[key] = Number(e.target.value);
      const lbl = host.querySelector(lblId);
      if (lbl) lbl.textContent = `${draft[key]}%`;
      drawSim();
    });
  };
  bindSlider('#wi-rk1', 'rk1', '#wi-rk1-v');
  bindSlider('#wi-rk2', 'rk2', '#wi-rk2-v');
  bindSlider('#wi-ex', 'exam', '#wi-ex-v');

  host.querySelector('#wi-save')?.addEventListener('click', () => {
    updateSubjectGrade(sub.id, { rk1: draft.rk1, rk2: draft.rk2, exam: draft.exam });
    haptic('success');
    showToast(`Оценки по курсу «${sub.short}» сохранены!`, 'success');
    renderCourseHub(rootContainer, sub.id);
  });

  host.querySelector('#wi-reset')?.addEventListener('click', () => {
    renderCourseHub(rootContainer, sub.id);
  });

  host.querySelector('#c-du-sync')?.addEventListener('click', () => {
    openDuConnectSheet(() => renderCourseHub(rootContainer, sub.id));
  });
  host.querySelector('#c-abs-inc')?.addEventListener('click', () => {
    haptic('medium');
    updateSubjectGrade(sub.id, { absences: (m.g.absences || 0) + 1 });
    renderCourseHub(rootContainer, sub.id);
  });
  host.querySelector('#c-abs-dec')?.addEventListener('click', () => {
    haptic('light');
    updateSubjectGrade(sub.id, { absences: Math.max(0, (m.g.absences || 0) - 1) });
    renderCourseHub(rootContainer, sub.id);
  });
}

// ── Вкладка курса 3: Задания и дедлайны курса ──
function renderCourseTasksTab(host, rootContainer, m) {
  const sub = m.course;
  const renderRow = (tk) => {
    const done = isTaskDone(tk.id);
    const due = formatDue(tk.due);
    const burn = !done && isBurningTask(tk);
    const canDel = !tk.shared || isAdmin();
    return `
      <div class="task-item ${done ? 'done' : ''} ${burn ? 'burning' : ''}">
        <input type="checkbox" data-ct-check="${tk.id}" ${done ? 'checked' : ''} aria-label="Отметить выполненным">
        <div class="task-body">
          <div class="task-title">${esc(tk.title)}</div>
          ${tk.note ? `<p class="xs muted" style="margin-bottom:6px">${esc(tk.note)}</p>` : ''}
          <div class="row" style="gap:6px">
            ${burn ? `<span class="badge badge-crimson">${icon('flame', 11)} Горит</span>` : ''}
            ${tk.priority === 'high' && !burn ? '<span class="badge badge-crimson">Срочно</span>' : ''}
            ${tk.score !== undefined && tk.score !== null ? `<span class="badge badge-green mono">${esc(tk.score)}/${esc(tk.maxScore || 100)}</span>` : ''}
            ${due.text ? `<span class="badge ${due.overdue ? 'badge-crimson' : due.urgent ? 'badge-amber' : ''}">${icon('clock', 12)} ${esc(due.text)}${tk.dueTime ? ` · ${tk.dueTime}` : ''}</span>` : ''}
          </div>
        </div>
        <div class="row" style="gap:4px;flex-wrap:nowrap">
          ${!done ? `<button type="button" class="btn btn-icon btn-soft" data-ct-ai="${tk.id}" title="Разобрать ДЗ с Gemini">${icon('sparkles', 15)}</button>` : ''}
          ${tk.htmlUrl ? `<a href="${esc(tk.htmlUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-icon btn-secondary" title="Открыть в Canvas">${icon('externalLink', 15)}</a>` : ''}
          ${canDel ? `<button type="button" class="btn btn-icon btn-ghost" data-ct-del="${tk.id}" data-ct-sh="${tk.shared ? '1' : '0'}" aria-label="Удалить">${icon('trash', 15)}</button>` : ''}
        </div>
      </div>
    `;
  };

  host.innerHTML = `
    <div class="stack">
      <form id="ct-quick-add" class="card stack-sm">
        <div class="between">
          <h3>Добавить задачу по курсу</h3>
          <a href="#tasks" class="xs" style="color:var(--crimson-strong);font-weight:800">Импорт Canvas →</a>
        </div>
        <div class="row" style="gap:8px;flex-wrap:nowrap">
          <input class="input" id="ct-title" placeholder="Например: Сдать Practice 11 или ИДЗ" required>
          <input class="input" type="date" id="ct-due" style="max-width:155px">
        </div>
        <button type="submit" class="btn btn-sm btn-primary" style="width:fit-content">${icon('plus', 15)} Добавить</button>
      </form>

      <div class="stack-sm">
        ${m.tasks.open.length ? m.tasks.open.map(renderRow).join('') : `
          <div class="card" style="text-align:center;padding:24px">
            <div style="color:var(--green);margin-bottom:6px">${icon('check', 24)}</div>
            <h3>По этому курсу хвостов нет!</h3>
          </div>`}
      </div>

      ${m.tasks.done.length ? `
        <div class="stack-sm">
          <p class="xs muted" style="font-weight:800;text-transform:uppercase;letter-spacing:.05em">Выполнено (${m.tasks.done.length})</p>
          ${m.tasks.done.map(renderRow).join('')}
        </div>` : ''}
    </div>
  `;

  host.querySelector('#ct-quick-add')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = host.querySelector('#ct-title').value.trim();
    const due = host.querySelector('#ct-due').value;
    if (!title) return;
    await addTask({ subjectId: sub.id, title, due, note: '', priority: 'med', shared: false });
    showToast('Задача добавлена в курс!', 'success');
    renderCourseHub(rootContainer, sub.id);
  });

  host.querySelectorAll('[data-ct-check]').forEach((cb) =>
    cb.addEventListener('change', () => {
      const checked = toggleTaskDone(cb.dataset.ctCheck);
      haptic(checked ? 'success' : 'light');
      renderCourseHub(rootContainer, sub.id);
    })
  );

  host.querySelectorAll('[data-ct-ai]').forEach((b) =>
    b.addEventListener('click', () => {
      const found = m.tasks.all.find((x) => x.id === b.dataset.ctAi);
      if (found) openHomeworkHelperSheet(found);
    })
  );

  host.querySelectorAll('[data-ct-del]').forEach((b) =>
    b.addEventListener('click', async () => {
      await deleteTask(b.dataset.ctDel, b.dataset.ctSh === '1');
      showToast('Задача удалена');
      renderCourseHub(rootContainer, sub.id);
    })
  );
}

// Детализация оценок из Canvas (под What-If симулятором)
function renderCanvasBreakdownHtml(courseId) {
  const items = Array.isArray(db.personal.gradeBreakdown?.[courseId]) ? db.personal.gradeBreakdown[courseId] : [];
  if (!items.length) return '';
  return `
    <section class="card stack-sm">
      <div class="between">
        <div>
          <p class="eyebrow">${icon('checkSquare', 12)} Разбивка из canvas.narxoz.kz</p>
          <h3>Оценки по заданиям (${items.length})</h3>
        </div>
        <span class="badge badge-blue">Canvas</span>
      </div>
      <div class="stack-sm">
        ${items.map((it) => {
          const scoreTxt = it.score !== null && it.score !== undefined
            ? `${it.score} / ${it.maxScore || 100}`
            : (it.state === 'submitted' ? 'На проверке' : it.state === 'missing' ? 'Не сдано' : '—');
          const badgeCls = it.score !== null && it.score !== undefined
            ? 'badge-green'
            : it.state === 'missing' ? 'badge-crimson' : it.state === 'submitted' ? 'badge-blue' : '';
          return `
            <div class="user-row" style="align-items:flex-start">
              <div style="min-width:0;flex:1">
                <strong class="small">${esc(it.title)}</strong>
                <div class="xs muted">${esc(it.groupName || 'Задание')}${it.groupWeight ? ` (${it.groupWeight}%)` : ''}${it.due ? ` · ${esc(it.due)}` : ''}</div>
                ${it.comment ? `<div class="xs" style="color:var(--crimson-strong);margin-top:3px">Отзыв: ${esc(it.comment)}</div>` : ''}
              </div>
              <div class="row" style="gap:5px;flex-wrap:nowrap">
                <span class="badge ${badgeCls} mono">${esc(scoreTxt)}</span>
                ${it.htmlUrl ? `<a href="${esc(it.htmlUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-icon btn-secondary" style="width:32px;height:32px;min-width:32px;min-height:32px" title="Открыть в Canvas">${icon('externalLink', 13)}</a>` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </section>
  `;
}

// ── Вкладка курса 4: Материалы курса (Canvas модули / слайды / Notion + AI-разбор) ──
function renderCourseMaterialsTab(host, rootContainer, m) {
  const sub = m.course;
  if (!m.materials.length) {
    host.innerHTML = `
      <div class="card stack" style="text-align:center;padding:28px 20px">
        <div style="color:var(--blue)">${icon('folder', 32)}</div>
        <div>
          <h3>Материалы из Canvas и DU появятся здесь</h3>
          <p class="small muted" style="max-width:460px;margin:6px auto 0">
            Подключи <strong>canvas.narxoz.kz</strong> — сюда автоматически подтянутся лекции (<code>.pptx</code>, <code>.pdf</code>), ИДЗ (<code>.docx</code>), силлабус и Notion-страницы этого курса.
          </p>
        </div>
        <div class="row" style="justify-content:center;gap:8px">
          <button type="button" class="btn btn-sm btn-primary" id="mat-connect-cv">${icon('link', 15)} Подключить Canvas</button>
          <button type="button" class="btn btn-sm btn-ai" id="mat-ai-now">${icon('sparkles', 15)} Разобрать текст/фото сейчас</button>
        </div>
      </div>
    `;
    host.querySelector('#mat-connect-cv')?.addEventListener('click', () => {
      openCanvasConnectSheet(() => renderCourseHub(rootContainer, sub.id));
    });
    host.querySelector('#mat-ai-now')?.addEventListener('click', () => {
      openAICopilotSheet(sub.id, (created) => {
        location.hash = `#learn/${sub.id}/${created.id}`;
      });
    });
    return;
  }

  // Группируем материалы по модулям Canvas (Lectures, САБ-1, ВСК 1, Final...)
  const groups = new Map();
  for (const item of m.materials) {
    const mod = item.module || 'Материалы курса';
    if (!groups.has(mod)) groups.set(mod, []);
    groups.get(mod).push(item);
  }

  const kindBadge = (k) => {
    if (k === 'Notion') return 'badge-violet';
    if (k === 'PDF' || k === 'PPTX') return 'badge-crimson';
    if (k === 'DOCX') return 'badge-blue';
    if (k === 'Задание') return 'badge-amber';
    return '';
  };

  host.innerHTML = `
    <div class="stack">
      <div class="between">
        <span class="xs muted">Модулей: <strong>${groups.size}</strong> · Материалов: <strong>${m.materials.length}</strong></span>
        <button type="button" class="btn btn-sm btn-secondary" id="mat-resync-cv">${icon('rotate', 14)} Обновить Canvas</button>
      </div>
      ${[...groups.entries()].map(([modName, items]) => `
        <section class="card stack-sm">
          <h3>${esc(modName)}</h3>
          <div class="stack-sm">
            ${items.map((item) => `
              <div class="user-row">
                <div style="min-width:0;flex:1">
                  <div class="row" style="gap:6px;margin-bottom:3px">
                    <span class="badge ${kindBadge(item.kind)}">${esc(item.kind || 'Файл')}</span>
                  </div>
                  <strong class="small">${esc(item.title)}</strong>
                </div>
                <div class="row" style="gap:6px;flex-wrap:nowrap">
                  <button type="button" class="btn btn-icon btn-soft" data-mat-ai="${esc(item.title)}" style="width:34px;height:34px;min-width:34px;min-height:34px" title="Сделать AI-конспект по этой теме">${icon('sparkles', 14)}</button>
                  ${item.url ? `<a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-secondary">${icon('externalLink', 14)} Открыть</a>` : ''}
                </div>
              </div>
            `).join('')}
          </div>
        </section>
      `).join('')}
    </div>
  `;

  host.querySelector('#mat-resync-cv')?.addEventListener('click', () => {
    openCanvasConnectSheet(() => renderCourseHub(rootContainer, sub.id));
  });

  host.querySelectorAll('[data-mat-ai]').forEach((b) =>
    b.addEventListener('click', () => {
      const title = b.dataset.matAi || '';
      openAICopilotSheet(sub.id, (created) => {
        location.hash = `#learn/${sub.id}/${created.id}`;
      }, `Тема из Canvas: ${title}\nСделай понятную шпаргалку, формулы/примеры и SRS-карточки по этой теме.`);
    })
  );
}

function bindDeleteAI(scope, container, subjectId) {
  scope.querySelectorAll('[data-del-ai]').forEach((b) =>
    b.addEventListener('click', (e) => {
      e.preventDefault();
      deletePersonalAITopic(b.dataset.delAi);
      showToast('AI-конспект удалён');
      renderCourseHub(container, subjectId);
    })
  );
}

// ══════════════════════════════════════════════════
// ДЕТАЛЬНАЯ ТЕМА (Формулы / Примеры / SRS / Квиз) — 100% СОХРАНЕНО!
// ══════════════════════════════════════════════════
function renderTopicDetail(container, subjectId, topicId) {
  const sub = getSubject(subjectId);
  const tp = getTopicById(topicId);
  if (!tp) { renderCourseHub(container, subjectId); return; }

  if (lastTopicId !== tp.id) {
    lastTopicId = tp.id;
    flashIdx = 0;
    flashFlipped = false;
    quizState = null;
  }

  const flashList = tp.flash || [];
  if (flashIdx >= flashList.length) flashIdx = 0;

  let bodyHtml = '';
  if (topicTab === 'cards') {
    bodyHtml = `
      <div class="stack">
        ${(tp.cards || []).map((c) => `
          <article class="formula-card">
            <h3>${esc(c.title)}</h3>
            ${renderFormulaBlock(c.formula, sub.isCode)}
            ${c.note ? `<p class="small muted">${esc(c.note)}</p>` : ''}
          </article>
        `).join('')}
      </div>
    `;
  } else if (topicTab === 'examples') {
    bodyHtml = (tp.examples || []).length ? `
      <div class="stack">
        <div class="between">
          <p class="xs muted">Совет: попробуй сначала сам, открывая по одному шагу!</p>
        </div>
        ${tp.examples.map((ex, exI) => `
          <article class="card stack-sm" data-ex-card="${exI}">
            <h3>${esc(ex.title)}</h3>
            <p class="mono small" style="color:var(--crimson-strong);font-weight:700">${esc(ex.task)}</p>
            <ol class="example-steps" data-steps-list="${exI}">
              ${(ex.steps || []).map((st, stI) => `<li class="${stI > 0 ? 'hidden-step' : ''}" data-step-idx="${stI}">${esc(st)}</li>`).join('')}
            </ol>
            <div class="row" style="gap:8px">
              <button type="button" class="btn btn-sm btn-soft" data-next-step="${exI}" data-total-steps="${(ex.steps || []).length}">Показать следующий шаг</button>
              <button type="button" class="btn btn-sm btn-ghost" data-reveal-all="${exI}">Открыть всё</button>
            </div>
            <div class="answer-pill" data-ans="${exI}" hidden>${icon('check', 15)} Ответ: ${esc(ex.answer)}</div>
          </article>
        `).join('')}
      </div>
    ` : '<div class="card"><p class="muted small">Для этой темы пока добавлены формулы и карточки.</p></div>';
  } else if (topicTab === 'flash') {
    if (!flashList.length) {
      bodyHtml = '<div class="card"><p class="muted small">Флеш-карточки для этой темы скоро появятся.</p></div>';
    } else {
      const cur = flashList[flashIdx];
      const key = `${tp.id}:${flashIdx}`;
      const st = getFlashState(key);
      const knownCount = flashList.filter((_, i) => isFlashMastered(`${tp.id}:${i}`)).length;
      const pct = Math.round((knownCount / flashList.length) * 100);
      bodyHtml = `
        <div class="stack">
          <div class="between">
            <span class="small muted">Карточка <strong>${flashIdx + 1}</strong> из ${flashList.length}</span>
            <span class="badge badge-green">Освоено: ${knownCount}/${flashList.length}</span>
          </div>
          <div class="abs-bar" style="margin-top:0"><i style="width:${pct}%;background:var(--green)"></i></div>

          <div class="flash-wrap">
            <div class="flash-card ${flashFlipped ? 'flipped' : ''}" id="flash-card" role="button" tabindex="0">
              <div class="flash-face">
                <span class="badge">Вопрос · нажми или свайпни</span>
                <p>${esc(cur.q)}</p>
                ${st?.reps ? `<span class="badge badge-green">${icon('check', 12)} Повторение через ${st.interval} дн.</span>` : '<span class="xs dim">Пробел — перевернуть</span>'}
              </div>
              <div class="flash-face flash-back">
                <span class="badge badge-crimson">Ответ</span>
                <p>${esc(cur.a)}</p>
                <span class="xs muted">Оцени, насколько легко вспомнил(а)</span>
              </div>
            </div>
          </div>

          <div class="row" style="gap:8px">
            <button type="button" class="btn btn-danger" style="flex:1" id="fl-again">Снова</button>
            <button type="button" class="btn btn-secondary" style="flex:1" id="fl-hard">Трудно</button>
            <button type="button" class="btn btn-primary" style="flex:1" id="fl-good">Знаю ✓</button>
          </div>
        </div>
      `;
    }
  } else {
    bodyHtml = renderTopicQuizHtml(sub, tp);
  }

  const allSubTopics = getTopicsForSubject(sub.id);
  const curIdx = allSubTopics.findIndex((x) => x.id === tp.id);
  const prevTopic = curIdx > 0 ? allSubTopics[curIdx - 1] : null;
  const nextTopic = curIdx >= 0 && curIdx < allSubTopics.length - 1 ? allSubTopics[curIdx + 1] : null;

  container.innerHTML = `
    <div class="view-in stack">
      <div class="between">
        <a class="btn btn-sm btn-secondary" href="#learn/${sub.id}">${icon('arrowLeft', 15)} ${esc(sub.short)}</a>
        <span class="badge ${tp.isAI ? 'badge-violet' : 'badge-crimson'}">${esc(tp.level)}</span>
      </div>

      <div>
        <h1>${esc(tp.title)}</h1>
        <p class="small muted" style="margin-top:4px">${esc(tp.subtitle)}</p>
      </div>

      <div class="seg four" role="tablist">
        <button type="button" class="${topicTab === 'cards' ? 'active' : ''}" data-ttab="cards">Формулы</button>
        <button type="button" class="${topicTab === 'examples' ? 'active' : ''}" data-ttab="examples">Примеры</button>
        <button type="button" class="${topicTab === 'flash' ? 'active' : ''}" data-ttab="flash">SRS (${flashList.length})</button>
        <button type="button" class="${topicTab === 'quiz' ? 'active' : ''}" data-ttab="quiz">Квиз</button>
      </div>

      ${bodyHtml}

      ${(prevTopic || nextTopic) ? `
        <div class="between" style="margin-top:8px;padding-top:12px;border-top:1px solid var(--line)">
          ${prevTopic ? `<a class="btn btn-sm btn-secondary" href="#learn/${sub.id}/${prevTopic.id}">← Предыдущая</a>` : '<span></span>'}
          ${nextTopic ? `<a class="btn btn-sm btn-primary" href="#learn/${sub.id}/${nextTopic.id}">Следующая →</a>` : ''}
        </div>` : ''}
    </div>
  `;

  bindCopyButtons(container);

  container.querySelectorAll('[data-ttab]').forEach((b) =>
    b.addEventListener('click', () => {
      haptic('selection');
      topicTab = b.dataset.ttab;
      flashFlipped = false;
      if (topicTab === 'quiz') quizState = buildQuizFromTopic(sub, tp);
      renderTopicDetail(container, subjectId, topicId);
    })
  );

  container.querySelectorAll('[data-next-step]').forEach((btn) => {
    let shown = 1;
    const exI = btn.dataset.nextStep;
    const total = Number(btn.dataset.totalSteps || 0);
    btn.addEventListener('click', () => {
      haptic('light');
      const list = container.querySelector(`[data-steps-list="${exI}"]`);
      const ans = container.querySelector(`[data-ans="${exI}"]`);
      if (shown < total) {
        list?.querySelector(`[data-step-idx="${shown}"]`)?.classList.remove('hidden-step');
        shown++;
      }
      if (shown >= total) {
        if (ans) ans.hidden = false;
        btn.hidden = true;
      }
    });
  });
  container.querySelectorAll('[data-reveal-all]').forEach((btn) => {
    const exI = btn.dataset.revealAll;
    btn.addEventListener('click', () => {
      container.querySelectorAll(`[data-steps-list="${exI}"] .hidden-step`).forEach((li) => li.classList.remove('hidden-step'));
      const ans = container.querySelector(`[data-ans="${exI}"]`);
      if (ans) ans.hidden = false;
      btn.hidden = true;
      const nextBtn = container.querySelector(`[data-next-step="${exI}"]`);
      if (nextBtn) nextBtn.hidden = true;
    });
  });

  const flipEl = container.querySelector('#flash-card');
  if (flipEl && flashList.length) {
    let startX = 0;
    flipEl.addEventListener('click', () => {
      haptic('light');
      flashFlipped = !flashFlipped;
      flipEl.classList.toggle('flipped', flashFlipped);
    });
    flipEl.addEventListener('touchstart', (e) => { startX = e.touches[0].clientX; }, { passive: true });
    flipEl.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].clientX - startX;
      if (Math.abs(dx) > 65) {
        advanceFlash(tp, flashList, dx > 0 ? 'good' : 'again', container, subjectId, topicId);
      }
    }, { passive: true });

    container.querySelector('#fl-again')?.addEventListener('click', () => advanceFlash(tp, flashList, 'again', container, subjectId, topicId));
    container.querySelector('#fl-hard')?.addEventListener('click', () => advanceFlash(tp, flashList, 'hard', container, subjectId, topicId));
    container.querySelector('#fl-good')?.addEventListener('click', () => advanceFlash(tp, flashList, 'good', container, subjectId, topicId));

    activeFlashKeyHandler = (e) => {
      if (!document.getElementById('flash-card')) { clearFlashKeyHandler(); return; }
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        haptic('light');
        flashFlipped = !flashFlipped;
        flipEl.classList.toggle('flipped', flashFlipped);
      } else if (e.key === '1') {
        advanceFlash(tp, flashList, 'again', container, subjectId, topicId);
      } else if (e.key === '2') {
        advanceFlash(tp, flashList, 'hard', container, subjectId, topicId);
      } else if (e.key === '3') {
        advanceFlash(tp, flashList, 'good', container, subjectId, topicId);
      }
    };
    window.addEventListener('keydown', activeFlashKeyHandler);
  }

  if (topicTab === 'quiz' && quizState) {
    bindQuizEvents(container, () => renderTopicDetail(container, subjectId, topicId), () => {
      quizState = buildQuizFromTopic(sub, tp);
      renderTopicDetail(container, subjectId, topicId);
    });
  }
}

function advanceFlash(tp, flashList, rating, container, subjectId, topicId) {
  haptic(rating === 'good' ? 'success' : 'light');
  rateFlashCard(`${tp.id}:${flashIdx}`, rating);
  flashIdx = (flashIdx + 1) % flashList.length;
  flashFlipped = false;
  if (flashList.every((_, i) => isFlashMastered(`${tp.id}:${i}`))) {
    celebrateConfetti();
    showToast('Вся колода этой темы освоена!', 'success');
  }
  renderTopicDetail(container, subjectId, topicId);
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildQuizQuestions(pool, allAnswers, maxQ = 8) {
  const picked = shuffle(pool).slice(0, maxQ);
  return picked.map((item) => {
    const distractors = shuffle(allAnswers.filter((a) => a !== item.a)).slice(0, 3);
    const options = shuffle([item.a, ...distractors]);
    return { q: item.q, answer: item.a, options };
  });
}

function buildQuizFromTopic(sub, tp) {
  const allFlash = getTopicsForSubject(sub.id).flatMap((x) => x.flash || []);
  const allAns = [...new Set(allFlash.map((f) => f.a))];
  const qs = buildQuizQuestions(tp.flash || [], allAns, 10);
  return { qs, idx: 0, score: 0, chosen: null };
}

function renderTopicQuizHtml(sub, tp) {
  if (!quizState) quizState = buildQuizFromTopic(sub, tp);
  if (!quizState.qs.length) {
    return '<div class="card"><p class="muted small">В этой теме пока недостаточно карточек для квиза.</p></div>';
  }
  if (quizState.idx >= quizState.qs.length) {
    const pct = Math.round((quizState.score / quizState.qs.length) * 100);
    return `
      <div class="card stack" style="text-align:center;padding:28px 18px">
        <div class="gpa-num" style="color:${pct >= 80 ? 'var(--green)' : pct >= 50 ? 'var(--amber)' : 'var(--crimson-strong)'}">${pct}%</div>
        <h2>Результат: ${quizState.score} из ${quizState.qs.length}</h2>
        <p class="small muted">${pct >= 80 ? 'Отличная готовность к РК и экзамену!' : 'Пробегись ещё раз по карточкам SRS и повтори.'}</p>
        <button type="button" class="btn btn-primary" id="quiz-restart">${icon('rotate', 15)} Пройти ещё раз</button>
      </div>
    `;
  }
  const cur = quizState.qs[quizState.idx];
  return `
    <div class="card stack">
      <div class="between">
        <span class="badge">Вопрос ${quizState.idx + 1} / ${quizState.qs.length}</span>
        <span class="badge badge-green">Верно: ${quizState.score}</span>
      </div>
      <h3 style="font-size:1.08rem;line-height:1.4">${esc(cur.q)}</h3>
      <div class="stack-sm">
        ${cur.options.map((opt, i) => {
          let cls = '';
          if (quizState.chosen !== null) {
            if (opt === cur.answer) cls = 'correct';
            else if (i === quizState.chosen) cls = 'wrong';
          }
          return `<button type="button" class="quiz-opt ${cls}" data-qopt="${i}" ${quizState.chosen !== null ? 'disabled' : ''}><span>${esc(opt)}</span></button>`;
        }).join('')}
      </div>
      ${quizState.chosen !== null ? `<button type="button" class="btn btn-primary btn-full" id="quiz-next">${quizState.idx + 1 === quizState.qs.length ? 'Показать результат' : 'Следующий вопрос →'}</button>` : ''}
    </div>
  `;
}

function bindQuizEvents(root, onRerender, onRestart) {
  root.querySelectorAll('[data-qopt]').forEach((b) =>
    b.addEventListener('click', () => {
      const idx = Number(b.dataset.qopt);
      const cur = quizState.qs[quizState.idx];
      quizState.chosen = idx;
      if (cur.options[idx] === cur.answer) {
        quizState.score++;
        haptic('success');
      } else {
        haptic('error');
      }
      onRerender();
    })
  );
  root.querySelector('#quiz-next')?.addEventListener('click', () => {
    quizState.idx++;
    quizState.chosen = null;
    if (quizState.idx >= quizState.qs.length && quizState.score / quizState.qs.length >= 0.8) {
      celebrateConfetti();
    }
    onRerender();
  });
  root.querySelector('#quiz-restart')?.addEventListener('click', onRestart);
}

function openBlitzQuizSheet(sub) {
  const allFlash = getTopicsForSubject(sub.id).flatMap((x) => x.flash || []);
  const allAns = [...new Set(allFlash.map((f) => f.a))];
  quizState = { qs: buildQuizQuestions(allFlash, allAns, 10), idx: 0, score: 0, chosen: null };
  const draw = () => {
    openSheet(`Блиц-квиз · ${sub.short}`, renderTopicQuizHtml(sub, { flash: allFlash }), (sh) => {
      bindQuizEvents(sh, draw, () => {
        quizState = { qs: buildQuizQuestions(allFlash, allAns, 10), idx: 0, score: 0, chosen: null };
        draw();
      });
    });
  };
  draw();
}

function openAICopilotSheet(defaultSubId, onCreated, prefillText = '') {
  const courses = getCourses();
  openSheet('AI-помощник по учёбе (Gemini)', `
    <form id="ai-study-form" class="stack">
      <p class="small muted">Вставь текст лекции, конспект из Canvas или загрузи фото слайда/доски — AI соберёт выжимку, разборы задач и карточки для повторения.</p>
      <div class="field">
        <label for="ai-sub">Курс</label>
        <select class="select" id="ai-sub">
          ${courses.map((s) => `<option value="${s.id}" ${s.id === defaultSubId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label for="ai-text">Текст лекции / конспект / вопросы к РК</label>
        <textarea class="textarea" id="ai-text" style="min-height:110px" placeholder="Вставь слайды, определение или список вопросов...">${esc(prefillText)}</textarea>
      </div>
      <div class="field">
        <label for="ai-img">Или фото доски / слайда (необязательно)</label>
        <input class="input" type="file" id="ai-img" accept="image/*">
      </div>
      <p id="ai-err" class="small" style="color:var(--crimson-strong);font-weight:700" hidden></p>
      <button type="submit" class="btn btn-ai btn-full" id="ai-go">${icon('sparkles', 16)} Сгенерировать конспект и карточки</button>
    </form>
  `, (sh) => {
    sh.querySelector('#ai-study-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const subId = sh.querySelector('#ai-sub').value;
      const text = sh.querySelector('#ai-text').value.trim();
      const imageFile = sh.querySelector('#ai-img').files?.[0] || null;
      const errEl = sh.querySelector('#ai-err');
      const btn = sh.querySelector('#ai-go');

      if (!text && !imageFile) {
        errEl.textContent = 'Вставь текст лекции или выбери фото слайда.';
        errEl.hidden = false;
        return;
      }
      errEl.hidden = true;
      btn.disabled = true;
      btn.innerHTML = 'Gemini собирает конспект и карточки…';

      try {
        const sub = getSubject(subId);
        const topic = await generateStudyTopicAI({ text, imageFile, subjectId: subId, subjectName: sub.name });
        savePersonalAITopic(topic);
        closeSheet();
        celebrateConfetti();
        showToast(`Создана тема «${topic.title}»!`, 'success');
        onCreated(topic);
      } catch (err) {
        btn.disabled = false;
        btn.innerHTML = `${icon('sparkles', 16)} Сгенерировать конспект и карточки`;
        errEl.textContent = err.message === 'NO_AI_KEY'
          ? 'Укажи свой бесплатный ключ Google AI Studio в Профиль → AI-настройки (или задеплой серверную функцию ai-study).'
          : err.message;
        errEl.hidden = false;
      }
    });
  });
}

// ── Эпизод 4: Персональный AI-тьютор по конкретному курсу ──
const tutorHistoryByCourse = {};

function openCourseTutorSheet(m) {
  const sub = m.course;
  if (!tutorHistoryByCourse[sub.id]) {
    tutorHistoryByCourse[sub.id] = [
      {
        role: 'bot',
        text: `Привет! Я твой AI-тьютор по курсу «${sub.name}» (текущий ВСК-1: ${m.score.rk1}%, ВСК-2: ${m.score.rk2}%). Спрашивай про любую тему, скидывай задачу или код — разберём по шагам!`,
      },
    ];
  }
  const history = tutorHistoryByCourse[sub.id];
  const quickStarters = sub.isCode
    ? ['Объясни сортировки в Java просто', 'Дай 2 задачи как на РК/Final', 'На чём чаще всего срезают по коду?']
    : ['Что главное выучить к Final?', 'Дай 3 тренировочные задачи с разбором', 'Объясни сложную тему простыми словами'];

  const courseContext = `Курс: ${sub.name} (${sub.code}). ВСК-1: ${m.score.rk1}%, ВСК-2: ${m.score.rk2}%, Экзамен: ${m.score.exam}%. Открытых ДЗ: ${m.tasks.open.map((t) => t.title).slice(0, 5).join(', ') || 'нет'}.`;

  let followups = quickStarters;
  let busy = false;

  const draw = () => {
    openSheet(`AI-тьютор · ${sub.short}`, `
      <div class="stack">
        <div class="ai-chat-log" id="tutor-log">
          ${history.map((msg) => `<div class="ai-msg ${msg.role}">${esc(msg.text)}</div>`).join('')}
          ${busy ? '<div class="ai-msg bot muted">Gemini печатает разбор…</div>' : ''}
        </div>

        ${!busy && followups.length ? `
          <div class="chips-scroll">
            ${followups.map((q) => `<button type="button" class="chip chip-tag" data-tq="${esc(q)}">${esc(q)}</button>`).join('')}
          </div>` : ''}

        <form id="tutor-form" class="row" style="gap:8px;flex-wrap:nowrap">
          <input class="input" id="tutor-in" placeholder="Спроси по курсу или вставь задачу…" autocomplete="off" ${busy ? 'disabled' : ''} required>
          <button type="submit" class="btn btn-ai" ${busy ? 'disabled' : ''}>${icon('sparkles', 15)}</button>
        </form>
      </div>
    `, (sh) => {
      const logEl = sh.querySelector('#tutor-log');
      if (logEl) logEl.scrollTop = logEl.scrollHeight;

      const ask = async (q) => {
        const clean = String(q || '').trim();
        if (!clean || busy) return;
        history.push({ role: 'user', text: clean });
        busy = true;
        draw();
        try {
          const res = await askCourseTutorAI({
            subjectName: sub.name,
            courseContext,
            history: history.slice(0, -1),
            question: clean,
          });
          history.push({ role: 'bot', text: res.answer });
          if (res.followups.length) followups = res.followups;
        } catch (err) {
          history.push({
            role: 'bot',
            text: err.message === 'NO_AI_KEY'
              ? 'Укажи ключ Google AI Studio в Профиль → Gemini AI (или обнови функцию ai-study в Supabase).'
              : `Ошибка AI: ${err.message}`,
          });
        } finally {
          busy = false;
          draw();
        }
      };

      sh.querySelectorAll('[data-tq]').forEach((b) =>
        b.addEventListener('click', () => { haptic('light'); ask(b.dataset.tq); })
      );
      sh.querySelector('#tutor-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        ask(sh.querySelector('#tutor-in').value);
      });
    });
  };

  draw();
}
