// Вкладка «Банк РК и Преподаватели» (Narxoz Flow 4.0):
// - «Что спрашивали на РК»: заметный призыв написать, что реально попалось на сессии / РК + анонимный формат «Имя Ф.»
// - «Преподаватели»: чистые вкладки «Имя + Предмет» (БЕЗ «Лектор / Практик»!) + 28 преподавателей из списков DU
// - Админ-импорт внутри приложения: вставляешь список имён ИЛИ целую сырую таблицу DU — создаёт все карточки за 1 клик
import { REVIEW_TAGS } from '../../data/schedule.js';
import {
  getAllTeachers, getTeacherById, getReviewsForTeacher, getTeacherStats,
  addTeacher, adminBulkAddTeachers, submitReview, deleteReview,
  hasVotedHelpful, toggleHelpfulReview, reportReview,
  getExamReports, addExamReport, hasVotedExamReport, toggleExamReportHelpful,
  flagExamReport, deleteExamReport, isAdmin, getPublicAuthorTag,
} from '../db.js';
import { getCourses, getCourseById, resolveHumanCourseTitle } from '../courses.js';
import { summarizeExamReportsAI } from '../ai.js';
import { icon } from '../icons.js';
import { t, getLang } from '../i18n.js';
import { esc, showToast, openSheet, celebrateConfetti, renderHintBox } from '../ui.js';
import { haptic } from '../telegram.js';

let activeTab = 'bank'; // 'bank' | 'profs'
let query = '';
let selectedSubject = 'all';

function openAddReportSheet(onDone) {
  const courses = getCourses();
  const profs = getAllTeachers();
  const publicTag = getPublicAuthorTag();
  const suggestedSubjects = [...new Set([
    ...courses.map((c) => c.name),
    ...profs.map((p) => p.subjectName).filter(Boolean),
    'Микроэкономика', 'Макроэкономика', 'Финансы', 'Бухгалтерский учёт',
    'Основы права', 'Менеджмент', 'Маркетинг', 'Статистика', 'История Казахстана',
  ])];

  openSheet(t('teachers.addReport'), `
    <form class="stack" id="er-form">
      ${renderHintBox(`Напиши сюда, какие вопросы и задачи реально попались на сессии или РК! Подходит любой предмет любой специальности. Публикуется анонимно как «${publicTag}».`, { iconName: 'shield', compact: true })}
      <div class="row" style="gap:10px">
        <div class="field" style="flex:1">
          <label>Предмет</label>
          <input class="input" name="subjectName" list="er-sub-list" required placeholder="Напр. Микроэкономика, Право, Матан II…">
          <datalist id="er-sub-list">
            ${suggestedSubjects.map((nm) => `<option value="${esc(nm)}"></option>`).join('')}
          </datalist>
        </div>
        <div class="field" style="flex:1">
          <label>Тип экзамена</label>
          <select class="input" name="examType">
            <option value="rk1">РК-1 / ВСК-1</option>
            <option value="rk2">РК-2 / ВСК-2</option>
            <option value="final">Final / Сессия</option>
            <option value="quiz">Квиз / Тест</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label>Преподаватель (опционально)</label>
        <input class="input" name="teacherName" list="er-prof-list" placeholder="Начни вводить фамилию…">
        <datalist id="er-prof-list">
          ${profs.map((p) => `<option value="${esc(p.name)}">${esc(p.subjectName)}</option>`).join('')}
        </datalist>
      </div>
      <div class="field">
        <label>Что реально спрашивали на РК / сессии (каждый вопрос с новой строки)</label>
        <textarea class="input" name="questions" rows="4" required placeholder="1. Основные понятия и кейс по теме&#10;2. Расчётная задача&#10;3. Вопрос с подвохом на тесте"></textarea>
      </div>
      <div class="field">
        <label>Совет другим студентам</label>
        <textarea class="input" name="advice" rows="2" placeholder="На чём режет, что точно выучить…"></textarea>
      </div>
      <button type="submit" class="btn btn-primary btn-full">Опубликовать в Банк РК</button>
    </form>
  `, (box, close) => {
    box.querySelector('#er-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const questions = String(fd.get('questions') || '').split('\n').map((x) => x.trim()).filter(Boolean);
      if (!questions.length) { showToast('Укажи хотя бы 1 вопрос', 'error'); return; }
      const rawSub = String(fd.get('subjectName') || '').trim();
      const matchedCourse = courses.find((c) => c.name.toLowerCase() === rawSub.toLowerCase());
      const subjectId = matchedCourse ? matchedCourse.id : (rawSub || 'general');
      try {
        await addExamReport({
          subjectId,
          teacherName: String(fd.get('teacherName') || '').trim(),
          examType: String(fd.get('examType') || 'rk1'),
          format: 'mixed',
          strictness: 'normal',
          difficulty: 3,
          questions,
          advice: String(fd.get('advice') || '').trim(),
          authorTag: publicTag,
        });
        celebrateConfetti();
        close();
        showToast('Отчёт добавлен в Банк РК — респект!', 'success');
        if (onDone) onDone();
      } catch (err) {
        showToast(err.message || 'Ошибка сохранения', 'error');
      }
    });
  });
}

function openAddTeacherSheet(onDone) {
  openSheet(t('teachers.addProf'), `
    <form class="stack" id="tp-add-form">
      <div class="field">
        <label>Имя и фамилия преподавателя</label>
        <input class="input" name="name" required placeholder="Например: Макулова Айымжан Тулегеновна">
      </div>
      <div class="field">
        <label>Предмет</label>
        <input class="input" name="subjectName" required placeholder="Например: Математический анализ II">
      </div>
      <button type="submit" class="btn btn-primary btn-full">Добавить преподавателя</button>
    </form>
  `, (box, close) => {
    box.querySelector('#tp-add-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      await addTeacher({
        subjectId: 'other',
        subjectName: String(fd.get('subjectName') || '').trim(),
        name: String(fd.get('name') || '').trim(),
      });
      close();
      showToast('Преподаватель добавлен!', 'success');
      if (onDone) onDone();
    });
  });
}

function openBulkImportTeachersSheet(onDone) {
  openSheet('Массовый импорт преподавателей (Админ)', `
    <form class="stack" id="tb-bulk-form">
      ${renderHintBox('Вставь либо строки формата «Имя Фамилия — Предмет», либо прямо скопированную таблицу регистрации из DU — парсер сам достанет имена и предметы!', { iconName: 'zap', compact: true })}
      <div class="field">
        <label>Список или таблица DU</label>
        <textarea class="input mono" name="raw" rows="8" required placeholder="Иванов Иван — Математический анализ II&#10;или вставь таблицу прямо из DU…"></textarea>
      </div>
      <button type="submit" class="btn btn-primary btn-full">Распознать и добавить</button>
    </form>
  `, (box, close) => {
    box.querySelector('#tb-bulk-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = String(new FormData(e.currentTarget).get('raw') || '');
      const entries = [];
      // 1) Пробуем парсер сырой таблицы DU (Код\tНазвание\tЧасы\nПреподаватель)
      const { parseDuRegistrationText } = await import('../../data/registration-seed.js');
      const parsedSections = parseDuRegistrationText(raw);
      if (parsedSections.length) {
        for (const sec of parsedSections) {
          if (sec.teacher) entries.push({ name: sec.teacher, subjectName: sec.name, subjectId: sec.courseCode.toLowerCase() });
        }
      } else {
        // 2) Простые строки «Имя — Предмет»
        for (const line of raw.split('\n')) {
          const clean = line.trim();
          if (!clean) continue;
          const parts = clean.split(/\s*[—–|-]\s*|\t/);
          if (parts.length >= 2) {
            entries.push({ name: parts[0].trim(), subjectName: parts.slice(1).join(' ').trim(), subjectId: 'other' });
          } else {
            entries.push({ name: clean, subjectName: 'Narxoz University', subjectId: 'other' });
          }
        }
      }
      const added = await adminBulkAddTeachers(entries);
      close();
      showToast(`Добавлено новых преподавателей: ${added}`, 'success');
      if (onDone) onDone();
    });
  });
}

function renderTeacherDetail(root, teacherId) {
  const teacher = getTeacherById(teacherId);
  if (!teacher) {
    location.hash = '#teachers/profs';
    return;
  }
  const stats = getTeacherStats(teacher.id);
  const reviews = getReviewsForTeacher(teacher.id);

  root.innerHTML = `<div class="view-in stack">
    <a class="btn btn-xs btn-soft" href="#teachers/profs" style="align-self:flex-start">${icon('arrowLeft', 14)} Все преподаватели</a>

    <section class="card stack-sm" style="border-left:4px solid ${teacher.color}">
      <div class="row-between" style="align-items:flex-start;gap:12px">
        <div>
          <span class="badge badge-soft">${esc(resolveHumanCourseTitle(teacher.subjectId, teacher.subjectName).name)}</span>
          <h1 style="margin-top:8px">${esc(teacher.name)}</h1>
        </div>
        <div class="center" style="min-width:64px">
          <div class="mono" style="font-size:1.75rem;font-weight:900;color:var(--amber)">${stats.count ? stats.avg.toFixed(1) : '—'}</div>
          <div class="xs muted">${stats.count} отз.</div>
        </div>
      </div>

      ${stats.topTags.length ? `<div class="chips">${stats.topTags.map(([tg, c]) => `<span class="badge badge-soft">${esc(tg)} (${c})</span>`).join('')}</div>` : ''}

      <button type="button" class="btn btn-sm btn-primary" id="td-write-rev">${icon('plus', 14)} Оставить анонимный отзыв</button>
    </section>

    <div class="stack-xs">
      ${reviews.length ? reviews.map((r) => `
        <article class="card stack-xs">
          <div class="row-between">
            <div class="row" style="gap:6px">
              <span class="badge badge-amber mono">★ ${r.rating}/5</span>
              <span class="xs muted">${r.wouldTakeAgain !== false ? 'Посоветует ✓' : 'Осторожно'}</span>
            </div>
            <div class="row" style="gap:4px">
              <button type="button" class="btn btn-xs ${hasVotedHelpful(r.id) ? 'btn-primary' : 'btn-soft'}" data-rev-help="${esc(r.id)}">${icon('thumbsUp', 12)} ${r.helpfulCount || 0}</button>
              ${(r.isMine || isAdmin()) ? `<button type="button" class="btn btn-xs btn-ghost" data-rev-del="${esc(r.id)}">${icon('trash', 12)}</button>` : `<button type="button" class="btn btn-xs btn-ghost" data-rev-rep="${esc(r.id)}">${icon('flag', 12)}</button>`}
            </div>
          </div>
          <p class="sm">${esc(r.text)}</p>
          ${r.tags?.length ? `<div class="chips">${r.tags.map((tg) => `<span class="badge badge-soft">${esc(tg)}</span>`).join('')}</div>` : ''}
        </article>
      `).join('') : `<div class="card empty-box"><p class="sm muted">${esc(t('teachers.noReviews'))}</p></div>`}
    </div>
  </div>`;

  root.querySelector('#td-write-rev')?.addEventListener('click', () => {
    let rating = 5;
    const pickedTags = new Set();
    openSheet(`Отзыв · ${teacher.name}`, `
      <form class="stack" id="rev-form">
        <div class="field">
          <label>Оценка (1–5)</label>
          <div class="row" style="gap:6px" id="rev-stars">
            ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="star-btn active" data-st="${n}">★</button>`).join('')}
          </div>
        </div>
        <div class="field">
          <label>Теги (до 3)</label>
          <div class="chips">
            ${REVIEW_TAGS.map((tg) => `<button type="button" class="chip" data-rtg="${esc(tg)}">${esc(tg)}</button>`).join('')}
          </div>
        </div>
        <div class="field">
          <label>Комментарий</label>
          <textarea class="input" name="text" rows="3" required minlength="4" placeholder="Как объясняет, как принимает РК и сессию…"></textarea>
        </div>
        <label class="row xs" style="gap:8px"><input type="checkbox" name="again" checked> Посоветовал(а) бы выбрать этого преподавателя</label>
        <button type="submit" class="btn btn-primary btn-full">Опубликовать анонимно</button>
      </form>
    `, (box, close) => {
      box.querySelectorAll('[data-st]').forEach((b) => {
        b.addEventListener('click', () => {
          rating = Number(b.dataset.st);
          box.querySelectorAll('[data-st]').forEach((x) => x.classList.toggle('active', Number(x.dataset.st) <= rating));
        });
      });
      box.querySelectorAll('[data-rtg]').forEach((b) => {
        b.addEventListener('click', () => {
          const tg = b.dataset.rtg;
          if (pickedTags.has(tg)) { pickedTags.delete(tg); b.classList.remove('active'); }
          else if (pickedTags.size < 3) { pickedTags.add(tg); b.classList.add('active'); }
        });
      });
      box.querySelector('#rev-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        try {
          await submitReview({
            teacherId: teacher.id,
            rating,
            clarity: rating,
            difficulty: 3,
            fairness: rating,
            wouldTakeAgain: Boolean(fd.get('again')),
            tags: [...pickedTags],
            text: String(fd.get('text') || '').trim(),
          });
          close();
          showToast('Отзыв опубликован анонимно!', 'success');
          renderTeacherDetail(root, teacher.id);
        } catch (err) {
          showToast(err.message || 'Ошибка', 'error');
        }
      });
    });
  });

  root.querySelectorAll('[data-rev-help]').forEach((b) => b.addEventListener('click', async () => { await toggleHelpfulReview(b.dataset.revHelp); renderTeacherDetail(root, teacher.id); }));
  root.querySelectorAll('[data-rev-del]').forEach((b) => b.addEventListener('click', async () => { await deleteReview(b.dataset.revDel); renderTeacherDetail(root, teacher.id); }));
  root.querySelectorAll('[data-rev-rep]').forEach((b) => b.addEventListener('click', async () => { await reportReview(b.dataset.revRep); showToast('Жалоба отправлена'); }));
}

export function renderTeachers(root, seg1 = null) {
  if (seg1 === 'bank') activeTab = 'bank';
  else if (seg1 === 'profs') activeTab = 'profs';
  else if (seg1 && getTeacherById(seg1)) {
    renderTeacherDetail(root, seg1);
    return;
  }

  const allProfs = getAllTeachers();
  const curLang = getLang();
  const trAllSubjectsLbl = curLang === 'kz' ? 'Барлық пәндер' : curLang === 'en' ? 'All subjects' : 'Все предметы';
  const trNewBadgeLbl = curLang === 'kz' ? 'Жаңа' : curLang === 'en' ? 'New' : 'Новый';
  const trRevUnit = curLang === 'kz' ? 'пікір' : curLang === 'en' ? 'rev.' : 'отз.';
  const uniqueSubjects = Array.from(new Set(allProfs.map((p) => p.subjectName))).sort();
  const reports = getExamReports({ query });

  const filteredProfs = allProfs.filter((p) => {
    if (selectedSubject !== 'all' && p.subjectName !== selectedSubject) return false;
    if (query) {
      const q = query.toLowerCase();
      const trSub = resolveHumanCourseTitle(p.subjectId, p.subjectName).name.toLowerCase();
      return p.name.toLowerCase().includes(q) || p.subjectName.toLowerCase().includes(q) || trSub.includes(q);
    }
    return true;
  });

  root.innerHTML = `<div class="view-in stack">
    <div class="row-between" style="flex-wrap:wrap;gap:10px">
      <div>
        <div class="eyebrow">${esc(t('teachers.eyebrow'))}</div>
        <h1>${esc(t('teachers.title'))}</h1>
        <p class="sm muted" style="margin-top:4px">${esc(t('teachers.sub'))}</p>
      </div>
    </div>

    <div class="seg">
      <button type="button" class="${activeTab === 'bank' ? 'active' : ''}" data-ttab="bank">${esc(t('teachers.tabBank'))} (${reports.length})</button>
      <button type="button" class="${activeTab === 'profs' ? 'active' : ''}" data-ttab="profs">${esc(t('teachers.tabProfs'))} (${allProfs.length})</button>
    </div>

    ${activeTab === 'bank' ? `
      <div class="stack">
        <!-- Понятный призыв написать, что пришло на сессии / РК -->
        <section class="card stack-xs" style="border-color:var(--crimson-border);background:var(--crimson-soft)">
          <div class="row-between" style="flex-wrap:wrap;gap:10px">
            <div style="flex:1;min-width:220px">
              <strong style="font-size:.98rem;color:var(--ink)">📝 ${esc(t('teachers.bankPromptTitle'))}</strong>
              <p class="xs muted" style="margin-top:4px">${esc(t('teachers.bankPromptSub'))}</p>
            </div>
            <div class="row" style="gap:7px">
              <button type="button" class="btn btn-sm btn-primary" id="eb-add">${icon('plus', 14)} ${esc(t('teachers.addReport'))}</button>
              ${reports.length ? `<button type="button" class="btn btn-sm btn-ai" id="eb-ai-sum">${icon('sparkles', 14)} AI-сводка</button>` : ''}
            </div>
          </div>
        </section>

        <input class="input" id="eb-search" value="${esc(query)}" placeholder="Поиск по вопросам, предмету или преподавателю…">

        ${reports.length ? `
          <div class="stack-sm">
            ${reports.map((r) => {
              const c = getCourseById(r.subjectId);
              return `<article class="card stack-xs">
                <div class="row-between" style="flex-wrap:wrap;gap:6px">
                  <div class="row" style="gap:6px;flex-wrap:wrap">
                    <span class="badge badge-crimson">${esc((r.examType || 'rk').toUpperCase())}</span>
                    <span class="badge badge-soft">${esc(c?.short || r.subjectId)}</span>
                    ${r.teacherName ? `<span class="xs muted">${esc(r.teacherName)}</span>` : ''}
                  </div>
                  <span class="xs muted">${esc(r.authorTag || 'Студент N.')}</span>
                </div>
                <ol class="exam-q-list">${(r.questions || []).map((q) => `<li>${esc(q)}</li>`).join('')}</ol>
                ${r.advice ? `<div class="xs muted" style="padding-top:6px;border-top:1px solid var(--line)">💡 ${esc(r.advice)}</div>` : ''}
                <div class="row" style="gap:6px;margin-top:4px">
                  <button type="button" class="btn btn-xs ${hasVotedExamReport(r.id) ? 'btn-primary' : 'btn-soft'}" data-er-up="${esc(r.id)}">${icon('thumbsUp', 12)} Полезно (${r.helpfulCount || 0})</button>
                  ${(r.isMine || isAdmin()) ? `<button type="button" class="btn btn-xs btn-ghost" data-er-del="${esc(r.id)}">${icon('trash', 12)}</button>` : `<button type="button" class="btn btn-xs btn-ghost" data-er-flag="${esc(r.id)}">${icon('flag', 12)}</button>`}
                </div>
              </article>`;
            }).join('')}
          </div>
        ` : `<div class="card empty-box"><p class="sm muted">Пока нет отчётов — нажми «${esc(t('teachers.addReport'))}» выше и стань первым!</p></div>`}
      </div>
    ` : `
      <div class="stack">
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <input class="input" id="pr-search" value="${esc(query)}" placeholder="${esc(t('teachers.searchPlaceholder'))}" style="flex:1;min-width:200px">
          <button type="button" class="btn btn-sm btn-primary" id="pr-add">${icon('plus', 14)} ${esc(t('teachers.addProf'))}</button>
          <button type="button" class="btn btn-sm btn-soft" id="pr-bulk">${icon('upload', 14)} ${esc(t('teachers.bulkImport'))}</button>
        </div>

        <div class="chips">
          <button type="button" class="chip${selectedSubject === 'all' ? ' active' : ''}" data-psub="all">${esc(trAllSubjectsLbl)} (${allProfs.length})</button>
          ${uniqueSubjects.map((sn) => {
            const trSn = resolveHumanCourseTitle('', sn).name;
            return `<button type="button" class="chip${selectedSubject === sn ? ' active' : ''}" data-psub="${esc(sn)}">${esc(trSn.length > 26 ? `${trSn.slice(0, 24)}…` : trSn)}</button>`;
          }).join('')}
        </div>

        <div class="subjects-grid">
          ${filteredProfs.map((p) => {
            const st = getTeacherStats(p.id);
            const trSub = resolveHumanCourseTitle(p.subjectId, p.subjectName).name;
            return `<a class="teacher-card" href="#teachers/${encodeURIComponent(p.id)}" style="border-left:3.5px solid ${p.color}">
              <div class="row-between" style="gap:10px;align-items:center">
                <div style="min-width:0;flex:1">
                  <strong style="font-size:.96rem;display:block">${esc(p.name)}</strong>
                  <span class="xs muted" style="display:block;margin-top:3px">${esc(trSub)}</span>
                </div>
                <div class="center" style="flex:none">
                  <span class="badge ${st.count ? 'badge-amber' : 'badge-soft'} mono">${st.count ? `★ ${st.avg.toFixed(1)}` : esc(trNewBadgeLbl)}</span>
                  <div class="xs muted" style="margin-top:2px">${st.count} ${esc(trRevUnit)}</div>
                </div>
              </div>
            </a>`;
          }).join('')}
        </div>
      </div>
    `}
  </div>`;

  root.querySelectorAll('[data-ttab]').forEach((b) => {
    b.addEventListener('click', () => {
      activeTab = b.dataset.ttab;
      history.replaceState(null, '', `#teachers/${activeTab}`);
      renderTeachers(root, activeTab);
    });
  });

  root.querySelector('#eb-add')?.addEventListener('click', () => openAddReportSheet(() => renderTeachers(root, 'bank')));
  root.querySelector('#eb-ai-sum')?.addEventListener('click', () => {
    openSheet('✨ AI-сводка по Банку РК', '<div class="center muted sm" style="padding:20px 0">✨ Gemini анализирует отчёты студентов…</div>', async (box) => {
      const body = box.querySelector('.sheet-body');
      try {
        const res = await summarizeExamReportsAI({ subjectName: 'Narxoz', reports });
        body.innerHTML = `
          <div class="card card-flat" style="padding:12px;background:var(--surface-2)"><strong>${esc(res.headline)}</strong></div>
          ${res.topTopics.length ? `<div><strong class="sm">Чаще всего попадается:</strong><ul class="exam-q-list">${res.topTopics.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
          ${res.traps.length ? `<div><strong class="sm">Ловушки:</strong><ul class="exam-q-list">${res.traps.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
        `;
      } catch (err) {
        body.innerHTML = `<div class="nf-hint">⚠️ ${esc(err.message)}</div>`;
      }
    });
  });
  root.querySelector('#eb-search')?.addEventListener('input', (e) => { query = e.target.value; renderTeachers(root, 'bank'); });
  root.querySelector('#pr-search')?.addEventListener('input', (e) => { query = e.target.value; renderTeachers(root, 'profs'); });
  root.querySelector('#pr-add')?.addEventListener('click', () => openAddTeacherSheet(() => renderTeachers(root, 'profs')));
  root.querySelector('#pr-bulk')?.addEventListener('click', () => openBulkImportTeachersSheet(() => renderTeachers(root, 'profs')));
  root.querySelectorAll('[data-psub]').forEach((b) => b.addEventListener('click', () => { selectedSubject = b.dataset.psub; renderTeachers(root, 'profs'); }));

  root.querySelectorAll('[data-er-up]').forEach((b) => b.addEventListener('click', async () => { haptic('light'); await toggleExamReportHelpful(b.dataset.erUp); renderTeachers(root, 'bank'); }));
  root.querySelectorAll('[data-er-del]').forEach((b) => b.addEventListener('click', async () => { await deleteExamReport(b.dataset.erDel); renderTeachers(root, 'bank'); }));
  root.querySelectorAll('[data-er-flag]').forEach((b) => b.addEventListener('click', async () => { await flagExamReport(b.dataset.erFlag); showToast('Жалоба отправлена'); }));
}
