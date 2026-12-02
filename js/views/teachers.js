// Экран 3: «Преподы и Банк РК» — RateMyNarxoz + Банк «Что спрашивали» (100% анонимно + AI-сводка)
import { SUBJECTS, REVIEW_TAGS } from '../../data/schedule.js';
import {
  db, getAllTeachers, getTeacherById, getTeachersForSubject, getTeacherStats, getReviewsForTeacher, getSubject,
  submitReview, deleteReview, toggleHelpfulReview, hasVotedHelpful, reportReview,
  addTeacher, isAdmin, isAuthenticated,
  getExamReports, addExamReport, hasVotedExamReport, toggleExamReportHelpful, flagExamReport, deleteExamReport,
} from '../db.js';
import { summarizeExamReportsAI } from '../ai.js';
import { icon } from '../icons.js';
import { esc, showToast, openSheet, closeSheet, celebrateConfetti } from '../ui.js';
import { haptic } from '../telegram.js';

const EXAM_TYPES = [
  { id: 'rk1', label: 'РК1' },
  { id: 'rk2', label: 'РК2' },
  { id: 'final', label: 'Final' },
  { id: 'quiz', label: 'Квиз' },
  { id: 'lab', label: 'Лаба' },
];

const EXAM_FORMATS = [
  { id: 'test', label: 'Тест' },
  { id: 'written', label: 'Письменный' },
  { id: 'oral', label: 'Устный' },
  { id: 'code', label: 'Код / практика' },
  { id: 'mixed', label: 'Смешанный' },
];

const STRICTNESS_META = {
  loyal: { label: 'Лояльный', cls: 'badge-green' },
  normal: { label: 'Нормальный', cls: 'badge-blue' },
  strict: { label: 'Строгий', cls: 'badge-crimson' },
};

let hubTab = 'bank'; // 'bank' | 'profs'
let filterSub = '';
let searchQuery = '';
let sortBy = 'rating';
let bankSub = '';
let bankType = '';
let bankFormat = '';
let bankQuery = '';

function scoreClass(avg, count) {
  if (!count) return 'score-none';
  if (avg >= 4.2) return 'score-high';
  if (avg >= 3.2) return 'score-mid';
  return 'score-low';
}

export function renderTeachers(container, seg1, seg2) {
  if (seg1 === 'bank') {
    hubTab = 'bank';
    if (seg2 && SUBJECTS.some((s) => s.id === seg2)) bankSub = seg2;
  } else if (seg1 === 'profs') {
    hubTab = 'profs';
  } else if (seg1) {
    renderTeacherDetail(container, seg1);
    return;
  }

  const totalReports = db.examReports.length;
  const totalProfs = getAllTeachers().length;

  container.innerHTML = `
    <div class="view-in stack">
      <div class="between" style="flex-wrap:wrap">
        <div>
          <p class="eyebrow">${icon('shield', 13)} 100% анонимно · Narxoz</p>
          <h1>${hubTab === 'bank' ? 'Банк «Что спрашивали»' : 'Преподаватели и отзывы'}</h1>
          <p class="small muted" style="margin-top:4px">
            ${hubTab === 'bank'
              ? 'Реальные темы, формат сдачи и советы после РК1, РК2, квизов и Final от студентов.'
              : 'Честные оценки: понятность объяснений, сложность экзаменов и советы одногруппников.'}
          </p>
        </div>
        <div class="row" style="gap:7px">
          ${hubTab === 'bank'
            ? `<button type="button" class="btn btn-sm btn-ai" id="btn-bank-ai">${icon('sparkles', 15)} AI-сводка</button>
               <button type="button" class="btn btn-sm btn-primary" id="btn-add-report">${icon('plus', 15)} Добавить</button>`
            : `<button type="button" class="btn btn-sm btn-primary" id="btn-add-teacher">${icon('plus', 15)} Препод</button>`}
        </div>
      </div>

      <div class="seg two" role="tablist">
        <button type="button" class="${hubTab === 'bank' ? 'active' : ''}" data-htab="bank">Что спрашивали (${totalReports})</button>
        <button type="button" class="${hubTab === 'profs' ? 'active' : ''}" data-htab="profs">Преподаватели (${totalProfs})</button>
      </div>

      <div id="teachers-hub-body"></div>
    </div>
  `;

  container.querySelectorAll('[data-htab]').forEach((b) =>
    b.addEventListener('click', () => {
      haptic('selection');
      hubTab = b.dataset.htab;
      renderTeachers(container);
    })
  );

  const body = container.querySelector('#teachers-hub-body');
  if (hubTab === 'bank') renderExamBankSection(body, container);
  else renderProfsDirectory(body, container);
}

// ══════════════════════════════════════════════════
// ВКЛАДКА 1: БАНК «ЧТО СПРАШИВАЛИ»
// ══════════════════════════════════════════════════
function renderExamBankSection(host, rootContainer) {
  const renderListHtml = () => {
    const list = getExamReports({
      subjectId: bankSub,
      examType: bankType,
      format: bankFormat,
      query: bankQuery,
    });
    if (!list.length) {
      return `
        <div class="card stack-sm" style="text-align:center;padding:30px 18px">
          <div style="color:var(--crimson)">${icon('sparkles', 28)}</div>
          <h3>Пока записей по этому фильтру нет</h3>
          <p class="small muted">Сдал(а) РК1, РК2, квиз или лабу? Поделись темами за 45 секунд — поможешь всему потоку перед Final!</p>
          <div style="margin-top:6px">
            <button type="button" class="btn btn-primary" id="empty-add-report">${icon('plus', 16)} Оставить первую запись</button>
          </div>
        </div>
      `;
    }
    return list.map(renderExamReportCard).join('');
  };

  host.innerHTML = `
    <div class="stack">
      <div class="row" style="gap:8px;flex-wrap:nowrap">
        <div class="search-wrap" style="flex:1">
          <span class="search-ic">${icon('search', 16)}</span>
          <input class="input" type="search" id="bk-search" value="${esc(bankQuery)}" placeholder="Поиск по темам, вопросам, преподу…" autocomplete="off">
        </div>
        <select class="select" id="bk-format" style="width:auto;min-width:128px" aria-label="Формат сдачи">
          <option value="">Все форматы</option>
          ${EXAM_FORMATS.map((f) => `<option value="${f.id}" ${bankFormat === f.id ? 'selected' : ''}>${f.label}</option>`).join('')}
        </select>
      </div>

      <div class="chips-scroll">
        <button type="button" class="chip ${!bankSub ? 'active' : ''}" data-bsub="">Все предметы</button>
        ${SUBJECTS.map((s) => `<button type="button" class="chip ${bankSub === s.id ? 'active' : ''}" data-bsub="${s.id}">${esc(s.short)}</button>`).join('')}
      </div>

      <div class="chips-scroll">
        <button type="button" class="chip chip-tag ${!bankType ? 'active' : ''}" data-btype="">Все этапы</button>
        ${EXAM_TYPES.map((tp) => `<button type="button" class="chip chip-tag ${bankType === tp.id ? 'active' : ''}" data-btype="${tp.id}">${tp.label}</button>`).join('')}
      </div>

      <div class="stack-sm" id="bank-list-host">${renderListHtml()}</div>
    </div>
  `;

  const bindListEvents = () => {
    const listHost = host.querySelector('#bank-list-host');
    if (!listHost) return;
    listHost.querySelector('#empty-add-report')?.addEventListener('click', () => {
      openAddReportSheet({ defaultSubId: bankSub }, () => renderTeachers(rootContainer));
    });
    listHost.querySelectorAll('[data-ex-vote]').forEach((b) =>
      b.addEventListener('click', async () => {
        haptic('light');
        await toggleExamReportHelpful(b.dataset.exVote);
        listHost.innerHTML = renderListHtml();
        bindListEvents();
      })
    );
    listHost.querySelectorAll('[data-ex-flag]').forEach((b) =>
      b.addEventListener('click', async () => {
        await flagExamReport(b.dataset.exFlag);
        showToast('Жалоба отправлена на проверку');
      })
    );
    listHost.querySelectorAll('[data-ex-del]').forEach((b) =>
      b.addEventListener('click', async () => {
        await deleteExamReport(b.dataset.exDel);
        showToast('Запись удалена');
        renderTeachers(rootContainer);
      })
    );
  };
  bindListEvents();

  host.querySelector('#bk-search')?.addEventListener('input', (e) => {
    bankQuery = e.target.value;
    const listHost = host.querySelector('#bank-list-host');
    if (listHost) { listHost.innerHTML = renderListHtml(); bindListEvents(); }
  });
  host.querySelector('#bk-format')?.addEventListener('change', (e) => {
    bankFormat = e.target.value;
    const listHost = host.querySelector('#bank-list-host');
    if (listHost) { listHost.innerHTML = renderListHtml(); bindListEvents(); }
  });
  host.querySelectorAll('[data-bsub]').forEach((b) =>
    b.addEventListener('click', () => {
      haptic('selection');
      bankSub = b.dataset.bsub;
      renderExamBankSection(host, rootContainer);
    })
  );
  host.querySelectorAll('[data-btype]').forEach((b) =>
    b.addEventListener('click', () => {
      haptic('selection');
      bankType = b.dataset.btype;
      renderExamBankSection(host, rootContainer);
    })
  );

  rootContainer.querySelector('#btn-add-report')?.addEventListener('click', () => {
    openAddReportSheet({ defaultSubId: bankSub }, () => renderTeachers(rootContainer));
  });

  rootContainer.querySelector('#btn-bank-ai')?.addEventListener('click', () => {
    const filtered = getExamReports({ subjectId: bankSub, examType: bankType, format: bankFormat, query: bankQuery });
    if (!filtered.length) {
      showToast('Сначала добавь хотя бы 1–2 записи по этому предмету!', 'warning');
      return;
    }
    const label = bankSub ? getSubject(bankSub).name : 'Все предметы';
    openExamAISummarySheet(label, filtered);
  });
}

function renderExamReportCard(r) {
  const sub = getSubject(r.subjectId);
  const typeLbl = EXAM_TYPES.find((x) => x.id === r.examType)?.label || r.examType;
  const fmtLbl = EXAM_FORMATS.find((x) => x.id === r.format)?.label || r.format;
  const strict = STRICTNESS_META[r.strictness] || STRICTNESS_META.normal;
  const voted = hasVotedExamReport(r.id);

  return `
    <article class="card stack-sm" style="padding:16px">
      <div class="between" style="flex-wrap:wrap">
        <div class="row" style="gap:6px">
          <span class="badge" style="color:${sub.color};font-weight:800">${esc(sub.short)}</span>
          <span class="badge badge-crimson">${esc(typeLbl)}</span>
          <span class="badge">${esc(fmtLbl)}</span>
          <span class="badge ${strict.cls}">${strict.label}</span>
          <span class="badge badge-amber">Сложность ${r.difficulty}/5</span>
        </div>
        <span class="xs dim">${esc(r.semester)} · ${new Date(r.createdAt).toLocaleDateString('ru-RU')}</span>
      </div>

      ${r.teacherName ? `
        <div class="xs muted">
          Преподаватель: ${r.teacherId
            ? `<a href="#teachers/${r.teacherId}" style="color:var(--crimson-strong);font-weight:750">${esc(r.teacherName)}</a>`
            : `<strong>${esc(r.teacherName)}</strong>`}
        </div>` : ''}

      <div>
        <p class="xs muted" style="font-weight:800;text-transform:uppercase;letter-spacing:.05em;margin-bottom:6px">Что попалось / какие темы спрашивали:</p>
        <ul class="exam-q-list">
          ${(r.questions || []).map((q) => `<li>${esc(q)}</li>`).join('')}
        </ul>
      </div>

      ${r.advice ? `
        <div class="card-subtle" style="padding:11px 13px">
          <div class="xs" style="color:var(--crimson-strong);font-weight:800;margin-bottom:3px">Что учить обязательно:</div>
          <p class="small">${esc(r.advice)}</p>
        </div>` : ''}

      <div class="between" style="padding-top:4px">
        <div class="row" style="gap:6px">
          <button type="button" class="btn btn-sm ${voted ? 'btn-soft' : 'btn-secondary'}" data-ex-vote="${r.id}">
            ${icon('thumbsUp', 14)} Помогло${r.helpfulCount ? ` · ${r.helpfulCount}` : ''}
          </button>
          <button type="button" class="btn btn-sm btn-ghost dim" data-ex-flag="${r.id}" title="Пожаловаться на спам / оскорбление">
            ${icon('flag', 13)}
          </button>
        </div>
        <div class="row" style="gap:6px">
          <span class="badge">${esc(r.authorTag || 'Анонимно')}</span>
          ${(r.isMine || isAdmin()) ? `<button type="button" class="btn btn-sm btn-danger" data-ex-del="${r.id}" aria-label="Удалить">${icon('trash', 14)}</button>` : ''}
        </div>
      </div>
    </article>
  `;
}

function openAddReportSheet({ defaultSubId = '', defaultTeacherId = '' } = {}, onSaved) {
  const initSub = defaultSubId || SUBJECTS[0].id;
  const initTeachers = getTeachersForSubject(initSub);
  let strictness = 'normal';

  openSheet('Записать: что спрашивали', `
    <form id="ex-report-form" class="stack">
      <div class="card-subtle row" style="gap:8px">
        <span style="color:var(--green)">${icon('lock', 16)}</span>
        <span class="xs muted"><strong>100% анонимно.</strong> Пиши темы, типы задач и формат проверки — без фото билетов с ответами и без оскорблений.</span>
      </div>

      <div class="row">
        <div class="field" style="flex:1.2">
          <label for="er-sub">Предмет</label>
          <select class="select" id="er-sub">
            ${SUBJECTS.map((s) => `<option value="${s.id}" ${s.id === initSub ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field" style="flex:1">
          <label for="er-type">Что сдавали?</label>
          <select class="select" id="er-type">
            ${EXAM_TYPES.map((tp) => `<option value="${tp.id}">${tp.label}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="row">
        <div class="field" style="flex:1.2">
          <label for="er-tc">Преподаватель</label>
          <select class="select" id="er-tc">
            ${initTeachers.map((tc) => `<option value="${tc.id}" ${tc.id === defaultTeacherId ? 'selected' : ''}>${esc(tc.name)}</option>`).join('')}
            <option value="">Другой / не указывать</option>
          </select>
        </div>
        <div class="field" style="flex:1">
          <label for="er-fmt">Формат</label>
          <select class="select" id="er-fmt">
            ${EXAM_FORMATS.map((f) => `<option value="${f.id}">${f.label}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="field">
        <label for="er-qs">Какие вопросы / темы попались? (каждый пункт с новой строки)</label>
        <textarea class="textarea" id="er-qs" style="min-height:110px" placeholder="Пример:\nОбратная матрица 3×3 через алгебраические дополнения\nМетод Крамера для системы уравнений\nУгол между двумя векторами" required></textarea>
      </div>

      <div class="field">
        <label for="er-advice">Совет: что учить обязательно и на чём срезают?</label>
        <textarea class="textarea" id="er-advice" style="min-height:74px" placeholder="Например: обязательно расписывать шаги решения, только ответ не засчитывают…"></textarea>
      </div>

      <div class="field">
        <label>Как принимал преподаватель?</label>
        <div class="seg" role="group">
          <button type="button" data-estrict="loyal">Лояльный</button>
          <button type="button" class="active" data-estrict="normal">Нормальный</button>
          <button type="button" data-estrict="strict">Строгий</button>
        </div>
      </div>

      <div class="row">
        <div class="field" style="flex:1">
          <label for="er-diff">Сложность: <strong id="er-diff-lbl">3</strong>/5</label>
          <input type="range" id="er-diff" min="1" max="5" value="3" style="accent-color:var(--amber)">
        </div>
        <div class="field" style="flex:1">
          <label for="er-sem">Семестр</label>
          <input class="input" id="er-sem" value="Осень 2026" maxlength="30">
        </div>
      </div>

      <div class="field">
        <label for="er-tag">Курс / специальность (по желанию, без имени)</label>
        <input class="input" id="er-tag" placeholder="Например: 1 курс · IT" value="${esc(db.profile.major || '')}" maxlength="40">
      </div>

      <button type="submit" class="btn btn-primary btn-full">Опубликовать анонимно</button>
    </form>
  `, (sh) => {
    sh.querySelector('#er-sub')?.addEventListener('change', (e) => {
      const list = getTeachersForSubject(e.target.value);
      const sel = sh.querySelector('#er-tc');
      if (sel) {
        sel.innerHTML = `${list.map((tc) => `<option value="${tc.id}">${esc(tc.name)}</option>`).join('')}<option value="">Другой / не указывать</option>`;
      }
    });
    sh.querySelectorAll('[data-estrict]').forEach((b) =>
      b.addEventListener('click', () => {
        strictness = b.dataset.estrict;
        sh.querySelectorAll('[data-estrict]').forEach((x) => x.classList.toggle('active', x === b));
      })
    );
    sh.querySelector('#er-diff')?.addEventListener('input', (e) => {
      const lbl = sh.querySelector('#er-diff-lbl');
      if (lbl) lbl.textContent = e.target.value;
    });
    sh.querySelector('#ex-report-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const lines = sh.querySelector('#er-qs').value.split('\n').map((x) => x.trim()).filter(Boolean);
      if (!lines.length) {
        showToast('Добавь хотя бы 1 тему или вопрос', 'warning');
        return;
      }
      try {
        await addExamReport({
          subjectId: sh.querySelector('#er-sub').value,
          teacherId: sh.querySelector('#er-tc').value,
          examType: sh.querySelector('#er-type').value,
          format: sh.querySelector('#er-fmt').value,
          semester: sh.querySelector('#er-sem').value,
          strictness,
          difficulty: Number(sh.querySelector('#er-diff').value),
          questions: lines,
          advice: sh.querySelector('#er-advice').value,
          authorTag: sh.querySelector('#er-tag').value,
        });
        closeSheet();
        celebrateConfetti();
        showToast('Спасибо! Запись добавлена в Банк РК 🎉', 'success');
        onSaved();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function openExamAISummarySheet(subjectName, reports) {
  openSheet(`AI-сводка · ${subjectName}`, `
    <div id="ai-sum-body" class="stack">
      <div class="card-subtle" style="text-align:center;padding:24px">
        <div style="color:var(--violet);margin-bottom:8px">${icon('sparkles', 26)}</div>
        <p class="small muted">Gemini анализирует ${reports.length} отчётов студентов и собирает главные темы к сдаче…</p>
      </div>
    </div>
  `, async (sh) => {
    const host = sh.querySelector('#ai-sum-body');
    try {
      const res = await summarizeExamReportsAI({ subjectName, reports });
      host.innerHTML = `
        <div class="ai-banner">
          <div>
            <div class="eyebrow" style="color:var(--violet)">${icon('sparkles', 13)} На основе ${reports.length} отчётов</div>
            <h3>${esc(res.headline)}</h3>
          </div>
        </div>
        ${res.topTopics.length ? `
          <div class="card stack-sm">
            <h3>Топ тем, которые спрашивают чаще всего</h3>
            <ul class="exam-q-list">${res.topTopics.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
          </div>` : ''}
        ${res.traps.length ? `
          <div class="card stack-sm">
            <h3 style="color:var(--crimson-strong)">Главные ловушки (на чём срезают)</h3>
            <ul class="exam-q-list">${res.traps.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
          </div>` : ''}
        ${res.prepPlan.length ? `
          <div class="card-subtle stack-sm">
            <h3>План подготовки</h3>
            <ol class="example-steps" style="margin:4px 0 0">${res.prepPlan.map((x) => `<li class="small">${esc(x)}</li>`).join('')}</ol>
          </div>` : ''}
      `;
    } catch (err) {
      host.innerHTML = `
        <div class="card-subtle">
          <p class="small" style="color:var(--crimson-strong);font-weight:700">${esc(err.message === 'NO_AI_KEY' ? 'Укажи ключ Gemini или обнови функцию ai-study в Supabase.' : err.message)}</p>
        </div>
      `;
    }
  });
}

// ══════════════════════════════════════════════════
// ВКЛАДКА 2: КАТАЛОГ ПРЕПОДАВАТЕЛЕЙ (RateMyNarxoz)
// ══════════════════════════════════════════════════
function renderProfsDirectory(host, rootContainer) {
  const all = getAllTeachers().map((tc) => ({
    ...tc,
    stats: getTeacherStats(tc.id),
    examCount: getExamReports({ teacherId: tc.id }).length,
  }));

  const getFiltered = () => {
    const q = searchQuery.trim().toLowerCase();
    const list = all.filter((tc) => {
      if (filterSub && tc.subjectId !== filterSub) return false;
      if (!q) return true;
      return `${tc.name} ${tc.subjectName} ${tc.role} ${tc.room}`.toLowerCase().includes(q);
    });
    if (sortBy === 'reviews') list.sort((a, b) => b.stats.count - a.stats.count || b.stats.avg - a.stats.avg);
    else if (sortBy === 'easy') list.sort((a, b) => (a.stats.difficulty || 9) - (b.stats.difficulty || 9));
    else if (sortBy === 'hard') list.sort((a, b) => b.stats.difficulty - a.stats.difficulty);
    else list.sort((a, b) => b.stats.avg - a.stats.avg || b.stats.count - a.stats.count);
    return list;
  };

  const renderCardsHtml = () => {
    const list = getFiltered();
    if (!list.length) {
      return '<div class="card"><p class="small muted">Преподаватель не найден — добавь его кнопкой «+ Препод».</p></div>';
    }
    return list.map((tc) => {
      const st = tc.stats;
      return `
        <a class="teacher-card" href="#teachers/${tc.id}">
          <div class="between" style="align-items:flex-start">
            <div class="row" style="gap:12px;flex-wrap:nowrap;min-width:0">
              <div class="score-box ${scoreClass(st.avg, st.count)}">
                <span>${st.count ? st.avg.toFixed(1) : '—'}</span>
                <span class="xs" style="font-weight:700;opacity:.8">/ 5</span>
              </div>
              <div style="min-width:0">
                <h3 style="margin-bottom:2px">${esc(tc.name)}</h3>
                <div class="xs muted">${esc(tc.subjectShort)} · ${esc(tc.role)}</div>
                <div class="xs dim" style="margin-top:2px">${icon('mapPin', 12)} ${esc(tc.room)}</div>
              </div>
            </div>
            <span class="dim">${icon('chevronRight', 18)}</span>
          </div>

          <div class="row" style="gap:6px">
            <span class="badge">${st.count} отз.</span>
            <span class="badge badge-violet">${tc.examCount} отчётов РК</span>
            ${st.count ? `<span class="badge ${st.takeAgainPct >= 75 ? 'badge-green' : 'badge-amber'}">Снова: ${st.takeAgainPct}%</span>` : ''}
          </div>

          ${st.topTags.length ? `
            <div class="row" style="gap:5px">
              ${st.topTags.slice(0, 3).map(([tg, cnt]) => `<span class="badge badge-crimson">${esc(tg)} · ${cnt}</span>`).join('')}
            </div>` : ''}
        </a>
      `;
    }).join('');
  };

  host.innerHTML = `
    <div class="stack">
      <div class="row" style="gap:8px;flex-wrap:nowrap">
        <div class="search-wrap" style="flex:1">
          <span class="search-ic">${icon('search', 16)}</span>
          <input class="input" type="search" id="tc-search" value="${esc(searchQuery)}" placeholder="ФИО препода или предмет…" autocomplete="off">
        </div>
        <select class="select" id="tc-sort" style="width:auto;min-width:130px" aria-label="Сортировка">
          <option value="rating" ${sortBy === 'rating' ? 'selected' : ''}>Топ рейтинг</option>
          <option value="reviews" ${sortBy === 'reviews' ? 'selected' : ''}>По отзывам</option>
          <option value="easy" ${sortBy === 'easy' ? 'selected' : ''}>Легче сдать</option>
          <option value="hard" ${sortBy === 'hard' ? 'selected' : ''}>Строже</option>
        </select>
      </div>

      <div class="chips-scroll">
        <button type="button" class="chip ${!filterSub ? 'active' : ''}" data-tsub="">Все предметы</button>
        ${SUBJECTS.map((s) => `<button type="button" class="chip ${filterSub === s.id ? 'active' : ''}" data-tsub="${s.id}">${esc(s.short)}</button>`).join('')}
      </div>

      <div class="two-col" id="teachers-grid">${renderCardsHtml()}</div>
    </div>
  `;

  host.querySelector('#tc-search')?.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    const grid = host.querySelector('#teachers-grid');
    if (grid) grid.innerHTML = renderCardsHtml();
  });
  host.querySelector('#tc-sort')?.addEventListener('change', (e) => {
    sortBy = e.target.value;
    const grid = host.querySelector('#teachers-grid');
    if (grid) grid.innerHTML = renderCardsHtml();
  });
  host.querySelectorAll('[data-tsub]').forEach((b) =>
    b.addEventListener('click', () => {
      haptic('selection');
      filterSub = b.dataset.tsub;
      renderProfsDirectory(host, rootContainer);
    })
  );
  rootContainer.querySelector('#btn-add-teacher')?.addEventListener('click', () => {
    openAddTeacherSheet(() => renderTeachers(rootContainer));
  });
}

// ══════════════════════════════════════════════════
// КАРТОЧКА КОНКРЕТНОГО ПРЕПОДАВАТЕЛЯ (Отзывы + Что спрашивал)
// ══════════════════════════════════════════════════
function renderTeacherDetail(container, teacherId) {
  const tc = getTeacherById(teacherId);
  if (!tc) { renderTeachers(container); return; }
  const st = getTeacherStats(tc.id);
  const reviews = getReviewsForTeacher(tc.id);
  const examReports = getExamReports({ teacherId: tc.id });

  container.innerHTML = `
    <div class="view-in stack">
      <div class="between">
        <a class="btn btn-sm btn-secondary" href="#teachers/profs">${icon('arrowLeft', 15)} Все преподы</a>
        <a class="btn btn-sm btn-ghost" href="#learn/${tc.subjectId}">${icon('book', 14)} Конспекты курса</a>
      </div>

      <section class="card stack">
        <div class="between" style="align-items:flex-start;flex-wrap:wrap">
          <div class="row" style="gap:14px;flex-wrap:nowrap">
            <div class="score-box ${scoreClass(st.avg, st.count)}" style="width:68px;height:68px;font-size:1.55rem">
              <span>${st.count ? st.avg.toFixed(1) : '—'}</span>
              <span class="xs" style="font-weight:700;opacity:.8">/ 5</span>
            </div>
            <div>
              <p class="eyebrow" style="color:${tc.color}">${esc(tc.subjectName)}</p>
              <h1>${esc(tc.name)}</h1>
              <p class="small muted">${esc(tc.role)} · ${esc(tc.room)}</p>
            </div>
          </div>
          <div class="row" style="gap:7px">
            <button type="button" class="btn btn-sm btn-soft" id="open-tc-report">${icon('plus', 15)} Что спрашивал(а)</button>
            <button type="button" class="btn btn-sm btn-primary" id="open-write-review">${icon('star', 15)} Отзыв</button>
          </div>
        </div>

        ${st.count ? `
          <div class="two-col" style="padding-top:12px;border-top:1px solid var(--line)">
            <div class="stack-sm">
              ${metricBar('Понятность', st.clarity, 'var(--green)')}
              ${metricBar('Лояльность', st.fairness, 'var(--blue)')}
              ${metricBar('Сложность РК', st.difficulty, 'var(--amber)')}
            </div>
            <div class="stack-sm">
              <div class="user-row">
                <span class="small muted">Взяли бы снова</span>
                <strong style="color:${st.takeAgainPct >= 70 ? 'var(--green)' : 'var(--amber)'}">${st.takeAgainPct}%</strong>
              </div>
              <div class="row" style="gap:6px">
                ${st.topTags.map(([tg, cnt]) => `<span class="badge badge-crimson">${esc(tg)} (${cnt})</span>`).join('')}
              </div>
            </div>
          </div>` : ''}
      </section>

      <!-- Что спрашивал на РК и экзаменах -->
      <section class="stack-sm">
        <div class="between">
          <h2>Что спрашивали на РК и экзаменах (${examReports.length})</h2>
          ${examReports.length ? `<button type="button" class="btn btn-sm btn-ai" id="btn-tc-ai-sum">${icon('sparkles', 14)} AI-сводка</button>` : ''}
        </div>
        ${examReports.length
          ? examReports.map(renderExamReportCard).join('')
          : `<div class="card-subtle"><p class="small muted">Пока нет записей о вопросах у этого преподавателя — добавь первый отчёт кнопкой «+ Что спрашивал(а)».</p></div>`}
      </section>

      <!-- Отзывы студентов -->
      <section class="stack-sm">
        <h2>Отзывы студентов (${reviews.length})</h2>
        ${reviews.length ? reviews.map((rv) => {
          const voted = hasVotedHelpful(rv.id);
          return `
            <article class="review-item">
              <div class="between" style="flex-wrap:wrap">
                <div class="row" style="gap:8px">
                  <span class="badge ${rv.rating >= 4 ? 'badge-green' : rv.rating >= 3 ? 'badge-amber' : 'badge-crimson'}">★ ${rv.rating}.0</span>
                  <span class="xs muted">Понятность ${rv.clarity || rv.rating} · Сложность ${rv.difficulty || 3} · ${rv.wouldTakeAgain !== false ? 'Взял(а) бы снова' : 'Не советую'}</span>
                </div>
                <span class="xs dim">${new Date(rv.createdAt).toLocaleDateString('ru-RU')}</span>
              </div>
              ${(rv.tags || []).length ? `<div class="row" style="gap:5px">${rv.tags.map((tg) => `<span class="badge">${esc(tg)}</span>`).join('')}</div>` : ''}
              <p style="line-height:1.5">${esc(rv.text)}</p>
              <div class="between" style="padding-top:4px">
                <div class="row" style="gap:6px">
                  <button type="button" class="btn btn-sm ${voted ? 'btn-soft' : 'btn-secondary'}" data-helpful="${rv.id}">
                    ${icon('thumbsUp', 14)} Полезно${rv.helpfulCount ? ` · ${rv.helpfulCount}` : ''}
                  </button>
                  <button type="button" class="btn btn-sm btn-ghost dim" data-report-rev="${rv.id}" title="Пожаловаться">${icon('flag', 13)}</button>
                </div>
                <div class="row" style="gap:6px">
                  ${rv.isMine ? '<span class="badge badge-blue">Ваш отзыв</span>' : '<span class="badge">Анонимно</span>'}
                  ${(rv.isMine || isAdmin()) ? `<button type="button" class="btn btn-sm btn-danger" data-del-rev="${rv.id}">${icon('trash', 14)}</button>` : ''}
                </div>
              </div>
            </article>
          `;
        }).join('') : `
          <div class="card" style="text-align:center;padding:24px">
            <h3>Пока нет отзывов</h3>
            <p class="small muted" style="margin-top:4px">Напиши первый честный отзыв для одногруппников — это 100% анонимно.</p>
          </div>`}
      </section>
    </div>
  `;

  container.querySelector('#open-tc-report')?.addEventListener('click', () => {
    openAddReportSheet({ defaultSubId: tc.subjectId, defaultTeacherId: tc.id }, () => renderTeacherDetail(container, teacherId));
  });
  container.querySelector('#btn-tc-ai-sum')?.addEventListener('click', () => {
    openExamAISummarySheet(tc.name, examReports);
  });
  container.querySelector('#open-write-review')?.addEventListener('click', () => {
    openWriteReviewSheet(tc, () => renderTeacherDetail(container, teacherId));
  });

  container.querySelectorAll('[data-ex-vote]').forEach((b) =>
    b.addEventListener('click', async () => {
      haptic('light');
      await toggleExamReportHelpful(b.dataset.exVote);
      renderTeacherDetail(container, teacherId);
    })
  );
  container.querySelectorAll('[data-ex-flag]').forEach((b) =>
    b.addEventListener('click', async () => {
      await flagExamReport(b.dataset.exFlag);
      showToast('Жалоба отправлена');
    })
  );
  container.querySelectorAll('[data-ex-del]').forEach((b) =>
    b.addEventListener('click', async () => {
      await deleteExamReport(b.dataset.exDel);
      showToast('Запись удалена');
      renderTeacherDetail(container, teacherId);
    })
  );

  container.querySelectorAll('[data-helpful]').forEach((b) =>
    b.addEventListener('click', async () => {
      haptic('light');
      await toggleHelpfulReview(b.dataset.helpful);
      renderTeacherDetail(container, teacherId);
    })
  );
  container.querySelectorAll('[data-report-rev]').forEach((b) =>
    b.addEventListener('click', async () => {
      await reportReview(b.dataset.reportRev);
      showToast('Жалоба отправлена на модерацию');
    })
  );
  container.querySelectorAll('[data-del-rev]').forEach((b) =>
    b.addEventListener('click', async () => {
      await deleteReview(b.dataset.delRev);
      showToast('Отзыв удалён');
      renderTeacherDetail(container, teacherId);
    })
  );
}

function metricBar(label, val, color) {
  const pct = Math.min(100, Math.max(0, (val / 5) * 100));
  return `
    <div class="metric-row">
      <span class="muted">${label}</span>
      <div class="metric-bar"><i style="width:${pct}%;background:${color}"></i></div>
      <strong class="mono">${val.toFixed(1)}</strong>
    </div>
  `;
}

function openWriteReviewSheet(tc, onSaved) {
  let rating = 5;
  let wouldTake = true;
  const pickedTags = new Set();

  openSheet(`Отзыв · ${tc.name}`, `
    <form id="rev2-form" class="stack">
      <div class="card-subtle row" style="gap:8px">
        <span style="color:var(--green)">${icon('lock', 16)}</span>
        <span class="xs muted">Публикуется <strong>полностью анонимно</strong>.${!isAuthenticated() ? ' Войди в Профиле, чтобы отзыв сохранился в облаке для всех.' : ''}</span>
      </div>
      <div class="field">
        <label>Общая оценка</label>
        <div class="stars-row" id="rv-stars">
          ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="star-pick on" data-star="${n}">★</button>`).join('')}
        </div>
      </div>
      <div class="two-col" style="gap:10px">
        <div class="field"><label for="rv-clarity">Понятность: <strong id="lbl-clarity">5</strong>/5</label><input type="range" id="rv-clarity" min="1" max="5" value="5" style="accent-color:var(--green)"></div>
        <div class="field"><label for="rv-fair">Лояльность: <strong id="lbl-fair">5</strong>/5</label><input type="range" id="rv-fair" min="1" max="5" value="5" style="accent-color:var(--blue)"></div>
      </div>
      <div class="field"><label for="rv-diff">Сложность экзамена/РК: <strong id="lbl-diff">3</strong>/5</label><input type="range" id="rv-diff" min="1" max="5" value="3" style="accent-color:var(--amber)"></div>
      <div class="field">
        <label>Взял(а) бы этого препода снова?</label>
        <div class="seg two">
          <button type="button" class="active" data-again="1">Да, советую</button>
          <button type="button" data-again="0">Нет</button>
        </div>
      </div>
      <div class="field">
        <label>Теги (до 3 штук)</label>
        <div class="row" style="gap:6px">
          ${REVIEW_TAGS.map((tg) => `<button type="button" class="chip chip-tag" data-rtag="${esc(tg)}">${esc(tg)}</button>`).join('')}
        </div>
      </div>
      <div class="field">
        <label for="rv-text">Советы одногруппникам</label>
        <textarea class="textarea" id="rv-text" placeholder="Честно и по делу: на что обращает внимание на РК и финале?" minlength="5" required></textarea>
      </div>
      <button type="submit" class="btn btn-primary btn-full">Опубликовать анонимно</button>
    </form>
  `, (sh) => {
    sh.querySelectorAll('[data-star]').forEach((b) =>
      b.addEventListener('click', () => {
        rating = Number(b.dataset.star);
        sh.querySelectorAll('[data-star]').forEach((x) => x.classList.toggle('on', Number(x.dataset.star) <= rating));
      })
    );
    const bindRange = (id, lbl) => {
      sh.querySelector(id)?.addEventListener('input', (e) => {
        const el = sh.querySelector(lbl);
        if (el) el.textContent = e.target.value;
      });
    };
    bindRange('#rv-clarity', '#lbl-clarity');
    bindRange('#rv-fair', '#lbl-fair');
    bindRange('#rv-diff', '#lbl-diff');
    sh.querySelectorAll('[data-again]').forEach((b) =>
      b.addEventListener('click', () => {
        wouldTake = b.dataset.again === '1';
        sh.querySelectorAll('[data-again]').forEach((x) => x.classList.toggle('active', x === b));
      })
    );
    sh.querySelectorAll('[data-rtag]').forEach((b) =>
      b.addEventListener('click', () => {
        const tg = b.dataset.rtag;
        if (pickedTags.has(tg)) { pickedTags.delete(tg); b.classList.remove('active'); }
        else if (pickedTags.size < 3) { pickedTags.add(tg); b.classList.add('active'); }
        else showToast('Максимум 3 тега');
      })
    );
    sh.querySelector('#rev2-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = sh.querySelector('#rv-text').value.trim();
      if (text.length < 5) return;
      await submitReview({
        teacherId: tc.id,
        rating,
        clarity: Number(sh.querySelector('#rv-clarity').value),
        fairness: Number(sh.querySelector('#rv-fair').value),
        difficulty: Number(sh.querySelector('#rv-diff').value),
        wouldTakeAgain: wouldTake,
        tags: [...pickedTags],
        text,
      });
      closeSheet();
      showToast('Анонимный отзыв опубликован!', 'success');
      onSaved();
    });
  });
}

function openAddTeacherSheet(onAdded) {
  openSheet('Добавить преподавателя', `
    <form id="add-tc-form" class="stack">
      <div class="field">
        <label for="nt-sub">Предмет</label>
        <select class="select" id="nt-sub">
          ${SUBJECTS.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}
        </select>
      </div>
      <div class="field"><label for="nt-name">ФИО преподавателя</label><input class="input" id="nt-name" placeholder="Например: Омаров К.А." required></div>
      <div class="row">
        <div class="field" style="flex:1"><label for="nt-role">Роль</label><input class="input" id="nt-role" placeholder="Лектор / Практик"></div>
        <div class="field" style="flex:1"><label for="nt-room">Корпус / ауд.</label><input class="input" id="nt-room" placeholder="Главный, 305"></div>
      </div>
      <button type="submit" class="btn btn-primary btn-full">Добавить в каталог</button>
    </form>
  `, (sh) => {
    sh.querySelector('#add-tc-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      await addTeacher({
        subjectId: sh.querySelector('#nt-sub').value,
        name: sh.querySelector('#nt-name').value,
        role: sh.querySelector('#nt-role').value,
        room: sh.querySelector('#nt-room').value,
      });
      closeSheet();
      showToast('Преподаватель добавлен!', 'success');
      onAdded();
    });
  });
}
