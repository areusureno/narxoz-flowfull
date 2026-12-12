// Вкладка «Курсы» (Narxoz Flow 4.0):
// - Сохраняет любимый дизайн карточек с кольцами прогресса
// - Управление курсами: ✏️ переименовать, 🗑 удалить, 🔄 перепарсить из Canvas, вернуть скрытые
// - Внутри курса: Конспекты (ленивая загрузка + AI из файлов + Закрыть РК за вечер, БЕЗ Блиц-квиза!),
//   Оценки (автоподкрутка под реальные баллы + 3 универсальные схемы + Спасатель стипендии),
//   ДЗ (с 🔄), Файлы (прямые ссылки на скачивание), Чат потока!
import {
  db, ensureTopicsLoaded, getTopicsForSubject, getTopicById,
  savePersonalAITopic, deletePersonalAITopic,
  updateSubjectGrade, toggleTaskDone, isTaskDone, rateFlashCard, getFlashState,
  renameCourse, deleteCourse, restoreHiddenCourses, getExamReports,
  importManyTasks, commitPersonalState, addManualCourse,
  getCreditPriceKzt, setCreditPriceKzt,
} from '../db.js';
import { getCourses, getCourseById, getCourseMetrics, calculateCourseScore } from '../courses.js';
import { computeCourseRetakeRisk, detectCanvasDuMismatches, formatKzt } from '../grades-math.js';
import { isCanvasConnected, refreshCanvasSync, openCanvasConnectSheet } from '../connectors/canvas.js';
import { openDuConnectSheet } from '../connectors/du.js';
import { generateStudyTopicAI, generateCramSheetAI, scanSyllabusAI } from '../ai.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import {
  esc, showToast, openSheet, renderRingSVG, renderFormulaBlock,
  bindCopyButtons, formatDue, renderHintBox, celebrateConfetti,
} from '../ui.js';
import { updateTopGradesBadge, openAppealEmailSheet } from '../widgets/grades-drawer.js';
import { openFloatingAI } from '../widgets/fab-dock.js';
import { haptic } from '../telegram.js';

function formatBytes(bytes) {
  const b = Number(bytes) || 0;
  if (!b) return '';
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1048576).toFixed(1)} MB`;
}

function openRenameCourseSheet(course, onDone) {
  openSheet(t('learn.rename'), `
    <form class="stack" id="rn-form">
      <div class="field">
        <label>Новое название дисциплины</label>
        <input class="input" name="name" value="${esc(course.name)}" required>
      </div>
      <div class="row" style="gap:8px">
        <button type="submit" class="btn btn-primary" style="flex:1">Сохранить</button>
        <button type="button" class="btn btn-soft" id="rn-reset">Сбросить</button>
      </div>
    </form>
  `, (box, close) => {
    box.querySelector('#rn-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = String(new FormData(e.currentTarget).get('name') || '').trim();
      renameCourse(course.id, val);
      close();
      showToast('Название обновлено', 'success');
      if (onDone) onDone();
    });
    box.querySelector('#rn-reset')?.addEventListener('click', () => {
      renameCourse(course.id, '');
      close();
      showToast('Сброшено к исходному названию');
      if (onDone) onDone();
    });
  });
}

function openSyllabusScannerSheet(course, onApplied) {
  openSheet(`📄 Сканер Силлабуса · ${course.short}`, `
    <div class="stack" id="syl-box">
      ${renderHintBox('Загрузи PDF силлабуса (или скрин/текст) — Gemini за 5 секунд вытащит точную формулу оценивания, все 15 недель тем, даты РК и почту преподавателя.', { iconName: 'fileText', compact: true })}
      <form class="stack" id="syl-form">
        <div class="field">
          <label>PDF или фото силлабуса</label>
          <input class="input" type="file" name="file" accept=".pdf,application/pdf,image/*">
        </div>
        <div class="field">
          <label>Или вставь текст из силлабуса (опционально)</label>
          <textarea class="input" name="text" rows="3" placeholder="Вставь таблицу оценивания или темы по неделям…"></textarea>
        </div>
        <button type="submit" class="btn btn-ai btn-full" id="syl-go">${icon('sparkles', 15)} Распознать силлабус</button>
      </form>
    </div>
  `, (box, close) => {
    const out = box.querySelector('#syl-box');
    box.querySelector('#syl-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const f = fd.get('file');
      const file = f && f.size > 0 ? f : null;
      const text = String(fd.get('text') || '').trim();
      if (!file && !text) { showToast('Выбери PDF/фото или вставь текст', 'error'); return; }
      const btn = box.querySelector('#syl-go');
      btn.disabled = true;
      btn.textContent = '✨ Gemini читает силлабус…';
      try {
        const res = await scanSyllabusAI({ file, text, subjectName: course.name });
        const schemeName = res.gradingScheme === '1rk' ? '1 рубежка (60/40)' : res.gradingScheme === 'summative' ? 'Суммативная (100%)' : `2 рубежки (${res.weights.rk1}/${res.weights.rk2}/${res.weights.exam})`;
        out.innerHTML = `
          <div class="card card-flat stack-xs" style="padding:12px;background:var(--surface-2)">
            <strong>${esc(res.courseTitle || course.name)}</strong>
            <div class="row" style="gap:6px;flex-wrap:wrap">
              <span class="badge badge-green">${esc(schemeName)}</span>
              <span class="badge badge-soft">Недель: ${res.weeks.length}</span>
              <span class="badge badge-soft">Дат/РК: ${res.deadlines.length}</span>
            </div>
            ${res.teacherEmail || res.officeHours ? `<div class="xs muted">${esc([res.teacherEmail, res.officeHours].filter(Boolean).join(' · '))}</div>` : ''}
          </div>
          ${res.weeks.length ? `
            <details class="card card-flat" style="padding:10px 12px;background:var(--surface-2)" open>
              <summary class="sm" style="font-weight:800;cursor:pointer">Темы курса (${res.weeks.length} нед.)</summary>
              <ol class="exam-q-list xs" style="margin-top:8px">
                ${res.weeks.map((w) => `<li><strong>Нед. ${esc(w.week || '')}:</strong> ${esc(w.topic)}${w.focus ? ` — <span class="muted">${esc(w.focus)}</span>` : ''}</li>`).join('')}
              </ol>
            </details>` : ''}
          ${res.deadlines.length ? `
            <div class="stack-xs">
              <strong class="sm">Найденные РК и дедлайны:</strong>
              ${res.deadlines.map((d) => `<div class="rk-mini-row"><span class="xs"><strong>${esc(d.title)}</strong></span><span class="badge badge-soft mono">${esc(d.date || 'дата не указана')}</span></div>`).join('')}
            </div>` : ''}
          <button type="button" class="btn btn-primary btn-full" id="syl-apply">${icon('check', 15)} Применить схему, темы и даты к курсу</button>
        `;
        out.querySelector('#syl-apply')?.addEventListener('click', () => {
          updateSubjectGrade(course.id, { gradingScheme: res.gradingScheme, weights: res.weights });
          if (!db.personal.courseSyllabi) db.personal.courseSyllabi = {};
          db.personal.courseSyllabi[course.id] = {
            weeks: res.weeks,
            officeHours: res.officeHours,
            teacherEmail: res.teacherEmail,
            scannedAt: Date.now(),
          };
          const toImport = res.deadlines.filter((d) => d.title).map((d) => ({
            subjectId: course.id,
            title: d.title,
            due: /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || '')) ? d.date : '',
            note: 'Из силлабуса курса',
            priority: d.kind === 'exam' || d.kind === 'rk1' || d.kind === 'rk2' ? 'high' : 'med',
          }));
          if (toImport.length) importManyTasks(toImport);
          commitPersonalState();
          updateTopGradesBadge();
          celebrateConfetti();
          close();
          showToast('Силлабус применён к курсу!', 'success');
          if (onApplied) onApplied();
        });
      } catch (err) {
        showToast(err.message || 'Ошибка анализа силлабуса', 'error');
        btn.disabled = false;
        btn.textContent = 'Распознать силлабус';
      }
    });
  });
}

function openCramSheet(course, materials) {
  const reports = getExamReports({ subjectId: course.id });
  openSheet(`🔥 ${t('learn.cramBtn')}`, `
    <div class="stack" id="cram-box">
      <div class="card card-flat" style="padding:12px;background:var(--surface-2)">
        <strong>${esc(course.name)}</strong>
        <div class="xs muted" style="margin-top:3px">Анализируем ${materials.length} файлов курса и ${reports.length} отчётов из Банка РК…</div>
      </div>
      <div class="center muted sm" style="padding:20px 0">✨ Gemini собирает экспресс-шпаргалку на вечер…</div>
    </div>
  `, async (box) => {
    const out = box.querySelector('#cram-box');
    try {
      const res = await generateCramSheetAI({ subjectName: course.name, materials, reports });
      out.innerHTML = `
        <div class="card card-flat" style="padding:13px;background:var(--crimson-soft);border:1px solid var(--crimson-border)">
          <strong style="color:var(--crimson-strong)">🔥 ${esc(res.headline)}</strong>
        </div>
        ${res.cheatSheet.length ? `
          <div class="stack-xs">
            <strong class="sm">Выжимка на 15 минут:</strong>
            ${res.cheatSheet.map((c) => `
              <div class="card card-flat" style="padding:11px;background:var(--surface-2)">
                <div style="font-weight:800;font-size:.88rem">${esc(c.topic)}</div>
                <div class="mono xs" style="margin-top:4px;color:var(--crimson-strong)">${esc(c.key)}</div>
                ${c.tip ? `<div class="xs muted" style="margin-top:4px">💡 ${esc(c.tip)}</div>` : ''}
              </div>
            `).join('')}
          </div>` : ''}
        ${res.practice.length ? `
          <div class="stack-xs">
            <strong class="sm">Пробные вопросы РК (нажми, чтобы увидеть ответ):</strong>
            ${res.practice.map((p, i) => `
              <details class="card card-flat" style="padding:10px 12px;background:var(--surface-2)">
                <summary style="font-weight:750;font-size:.86rem;cursor:pointer">${i + 1}. ${esc(p.q)}</summary>
                <p class="xs" style="margin-top:8px;padding-top:8px;border-top:1px solid var(--line)">${esc(p.a)}</p>
              </details>
            `).join('')}
          </div>` : ''}
        ${res.traps.length ? `
          <div class="stack-xs">
            <strong class="sm">Главные ловушки:</strong>
            <ul class="exam-q-list">${res.traps.map((tr) => `<li>${esc(tr)}</li>`).join('')}</ul>
          </div>` : ''}
      `;
    } catch (err) {
      out.innerHTML = `<div class="nf-hint">⚠️ ${esc(err.message || 'Ошибка Gemini')}</div>`;
    }
  });
}

function openCreateNoteSheet(course, prefillText = '', onSaved) {
  openSheet('✨ Новый AI-конспект', `
    <form class="stack" id="ai-note-form">
      ${renderHintBox('Вставь название лекции, тезисы из файла или фото доски — Gemini соберёт структурированный конспект и SRS-карточки.', { iconName: 'sparkles', compact: true })}
      <div class="field">
        <label>Тема или текст материала</label>
        <textarea class="input" name="text" rows="4" placeholder="Например: Теорема Лагранжа, разложение определителя…">${esc(prefillText)}</textarea>
      </div>
      <div class="field">
        <label>Или фото доски / слайда (опционально)</label>
        <input class="input" type="file" name="image" accept="image/*">
      </div>
      <button type="submit" class="btn btn-ai btn-full" id="ai-note-go">${icon('sparkles', 15)} Сгенерировать конспект</button>
    </form>
  `, (box, close) => {
    box.querySelector('#ai-note-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = box.querySelector('#ai-note-go');
      const fd = new FormData(e.currentTarget);
      const text = String(fd.get('text') || '').trim();
      const img = fd.get('image');
      const imageFile = img && img.size > 0 ? img : null;
      if (!text && !imageFile) {
        showToast('Добавь текст или фото слайда', 'error');
        return;
      }
      btn.disabled = true;
      btn.textContent = '✨ Gemini собирает конспект…';
      try {
        const topic = await generateStudyTopicAI({ text, imageFile, subjectId: course.id, subjectName: course.name });
        savePersonalAITopic(topic);
        celebrateConfetti();
        close();
        showToast(`Конспект «${topic.title}» готов!`, 'success');
        if (onSaved) onSaved(topic.id);
      } catch (err) {
        showToast(err.message || 'Ошибка AI', 'error');
        btn.disabled = false;
        btn.textContent = 'Сгенерировать конспект';
      }
    });
  });
}

function renderTopicReader(root, course, topic) {
  let cardIdx = 0;
  let flipped = false;
  const flash = Array.isArray(topic.flash) ? topic.flash : [];

  const paint = () => {
    const f = flash[cardIdx] || null;
    root.innerHTML = `<div class="view-in stack">
      <div class="row-between" style="flex-wrap:wrap;gap:8px">
        <a class="btn btn-xs btn-soft" href="#learn/${encodeURIComponent(course.id)}/notes">${icon('arrowLeft', 14)} ${esc(course.short)}</a>
        <div class="row" style="gap:6px">
          ${topic.isAI ? `<button type="button" class="btn btn-xs btn-danger" id="tp-del">${icon('trash', 13)} Удалить</button>` : ''}
          <button type="button" class="btn btn-xs btn-ai" id="tp-ask-ai">${icon('sparkles', 13)} Спросить AI</button>
        </div>
      </div>

      <section class="card stack-xs">
        <span class="badge badge-soft" style="align-self:flex-start">${esc(topic.level || 'Конспект')}</span>
        <h1>${esc(topic.title)}</h1>
        ${topic.subtitle ? `<p class="sm muted">${esc(topic.subtitle)}</p>` : ''}
      </section>

      <div class="stack-sm">
        ${(topic.cards || []).map((c) => `
          <section class="card stack-xs">
            <h3>${esc(c.title)}</h3>
            ${c.formula ? renderFormulaBlock(c.formula, course.isCode) : ''}
            ${c.note ? `<p class="sm muted">${esc(c.note)}</p>` : ''}
          </section>
        `).join('')}
      </div>

      ${(topic.examples || []).length ? `
        <section class="card stack-sm">
          <h2>Примеры и разбор</h2>
          ${topic.examples.map((ex) => `
            <div class="card card-flat stack-xs" style="padding:12px;background:var(--surface-2)">
              <strong>${esc(ex.title || 'Задача')}</strong>
              ${ex.task ? `<p class="sm">${esc(ex.task)}</p>` : ''}
              ${Array.isArray(ex.steps) && ex.steps.length ? `<ol class="exam-q-list">${ex.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}
              ${ex.answer ? `<div class="sm" style="color:var(--green);font-weight:800">Ответ: ${esc(ex.answer)}</div>` : ''}
            </div>
          `).join('')}
        </section>` : ''}

      ${flash.length ? `
        <section class="card stack-sm">
          <div class="row-between">
            <h3>SRS-карточки (${cardIdx + 1}/${flash.length})</h3>
            <span class="xs muted">Нажми на карточку, чтобы перевернуть</span>
          </div>
          <button type="button" class="card card-flat" id="srs-card" style="padding:20px;min-height:120px;background:var(--surface-2);text-align:center;width:100%">
            <div class="xs muted" style="margin-bottom:6px">${flipped ? 'ОТВЕТ' : 'ВОПРОС'}</div>
            <div style="font-size:1.02rem;font-weight:750">${esc(flipped ? f.a : f.q)}</div>
          </button>
          <div class="row" style="gap:6px;justify-content:center;flex-wrap:wrap">
            <button type="button" class="btn btn-xs btn-soft" data-srs-rate="1">Сложно</button>
            <button type="button" class="btn btn-xs btn-soft" data-srs-rate="3">Норм</button>
            <button type="button" class="btn btn-xs btn-primary" data-srs-rate="5">Знаю ✓</button>
          </div>
        </section>` : ''}
    </div>`;

    bindCopyButtons(root);
    root.querySelector('#tp-del')?.addEventListener('click', () => {
      deletePersonalAITopic(topic.id);
      showToast('AI-конспект удалён');
      location.hash = `#learn/${encodeURIComponent(course.id)}/notes`;
    });
    root.querySelector('#tp-ask-ai')?.addEventListener('click', () => {
      openFloatingAI(`Объясни проще тему «${topic.title}» по курсу ${course.name}`);
    });
    root.querySelector('#srs-card')?.addEventListener('click', () => {
      flipped = !flipped;
      paint();
    });
    root.querySelectorAll('[data-srs-rate]').forEach((b) => {
      b.addEventListener('click', () => {
        haptic('light');
        rateFlashCard(`${topic.id}:${cardIdx}`, Number(b.dataset.srsRate));
        flipped = false;
        cardIdx = (cardIdx + 1) % flash.length;
        paint();
      });
    });
  };
  paint();
}

function renderCourseDetail(root, courseId, tabArg) {
  const course = getCourseById(courseId);
  const validTabs = ['notes', 'grades', 'hw', 'files'];
  let activeTab = validTabs.includes(tabArg) ? tabArg : 'notes';

  const metrics = getCourseMetrics(course.id);
  const { g, score, breakdown, tasks, materials } = metrics;
  const topics = getTopicsForSubject(course.id);

  // Живое локальное состояние ползунков What-If (стартует СТРОГО от реальных оценок ученика!)
  let simScheme = score.scheme;
  let simRk1 = Math.round(score.rk1);
  let simRk2 = Math.round(score.rk2 ?? 80);
  let simExam = Math.round(score.exam ?? 80);
  let simSum = Math.round(score.total);

  const paint = () => {
    const simObj = calculateCourseScore({
      ...g,
      gradingScheme: simScheme,
      rk1: simRk1,
      rk2: simRk2,
      exam: simExam,
      summativeScore: simSum,
      manualSaved: true,
    }, breakdown);

    const groupedMats = {};
    for (const m of materials) {
      const k = m.module || 'Материалы';
      if (!groupedMats[k]) groupedMats[k] = [];
      groupedMats[k].push(m);
    }

    const creditPrice = getCreditPriceKzt();
    const courseCredits = Number(g.credits ?? course.credits ?? 5);
    const retakeInfo = computeCourseRetakeRisk({ ...course, credits: courseCredits }, simObj, creditPrice);
    const courseAuditIssues = detectCanvasDuMismatches([metrics]);

    root.innerHTML = `<div class="view-in stack">
      <div class="row-between" style="flex-wrap:wrap;gap:8px">
        <a class="btn btn-xs btn-soft" href="#learn">${icon('arrowLeft', 14)} ${esc(t('learn.title'))}</a>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <button type="button" class="btn btn-xs btn-soft" id="cd-reparse" title="${esc(t('learn.reparse'))}">${icon('rotate', 13)} <span>${esc(t('learn.reparse'))}</span></button>
          <button type="button" class="btn btn-xs btn-soft" id="cd-rename" title="${esc(t('learn.rename'))}">${icon('edit', 13)}</button>
          <button type="button" class="btn btn-xs btn-ghost" id="cd-delete" title="${esc(t('learn.delete'))}">${icon('trash', 13)}</button>
        </div>
      </div>

      <!-- Герой курса -->
      <section class="course-hero card" style="border-left:4px solid ${course.color}">
        <div class="row-between" style="align-items:flex-start;gap:12px;flex-wrap:wrap">
          <div style="flex:1;min-width:210px">
            <div class="row" style="gap:6px;flex-wrap:wrap">
              <span class="badge badge-soft mono">${esc(course.code || 'NARXOZ')}</span>
              <span class="badge badge-soft">${course.credits || 5} кр.</span>
              ${metrics.sources.map((s) => `<span class="badge badge-green">${esc(s)}</span>`).join('')}
            </div>
            <h1 style="margin-top:8px">${esc(course.name)}</h1>
            ${course.syncedTeacher ? `<p class="xs muted" style="margin-top:4px">${esc(course.syncedTeacher)}</p>` : ''}
            <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap">
              <button type="button" class="btn btn-xs btn-ai" id="cd-cram">${icon('zap', 13)} ${esc(t('learn.cramBtn'))}</button>
              <button type="button" class="btn btn-xs btn-soft" id="cd-syllabus">${icon('fileText', 13)} Силлабус (PDF)</button>
              <a class="btn btn-xs btn-soft" href="#reg/chats/${encodeURIComponent(course.code || course.id)}">${icon('messageSquare', 13)} ${esc(t('learn.tabChat'))}: ${esc(course.code || course.short)}</a>
            </div>
          </div>
          ${renderRingSVG({
            pct: score.currentPct ?? score.total,
            size: 70,
            stroke: 6,
            color: (score.currentPct ?? score.total) >= 70 ? 'var(--green)' : (score.currentPct ?? score.total) >= 50 ? 'var(--amber)' : 'var(--crimson)',
            label: score.currentPct !== null ? `${Math.round(score.currentPct)}%` : `${Math.round(score.total)}*`,
            sub: score.grade.letter,
          })}
        </div>
      </section>

      <!-- 4 чистых таба курса (БЕЗ Блиц-квиза!) -->
      <div class="seg">
        <button type="button" class="${activeTab === 'notes' ? 'active' : ''}" data-ctab="notes">${esc(t('learn.tabNotes'))} (${topics.length})</button>
        <button type="button" class="${activeTab === 'grades' ? 'active' : ''}" data-ctab="grades">${esc(t('learn.tabGrades'))}</button>
        <button type="button" class="${activeTab === 'hw' ? 'active' : ''}" data-ctab="hw">${esc(t('learn.tabHw'))} (${tasks.open.length})</button>
        <button type="button" class="${activeTab === 'files' ? 'active' : ''}" data-ctab="files">${esc(t('learn.tabFiles'))} (${materials.length})</button>
      </div>

      ${activeTab === 'notes' ? `
        <div class="stack">
          <div class="row-between" style="flex-wrap:wrap;gap:8px">
            <h3>Конспекты курса</h3>
            <button type="button" class="btn btn-xs btn-ai" id="cn-new-ai">${icon('sparkles', 13)} + AI-конспект</button>
          </div>
          ${renderHintBox(t('learn.notesFromFilesHint'), { iconName: 'sparkles', compact: true })}

          ${db.personal.courseSyllabi?.[course.id]?.weeks?.length ? `
            <details class="card stack-xs" style="padding:13px 15px">
              <summary class="row-between" style="cursor:pointer;list-style:none">
                <strong class="sm">📄 Дорожная карта из силлабуса (${db.personal.courseSyllabi[course.id].weeks.length} нед.)</strong>
                <span class="xs muted">${esc(db.personal.courseSyllabi[course.id].teacherEmail || 'Развернуть')}</span>
              </summary>
              <ol class="exam-q-list xs" style="margin-top:8px">
                ${db.personal.courseSyllabi[course.id].weeks.map((w) => `<li><strong>Нед. ${esc(w.week || '')}:</strong> ${esc(w.topic)}${w.focus ? ` — <span class="muted">${esc(w.focus)}</span>` : ''}</li>`).join('')}
              </ol>
            </details>` : ''}

          ${topics.length ? `
            <div class="stack-xs">
              ${topics.map((tp) => `
                <a class="card card-hover row-between" href="#learn/${encodeURIComponent(course.id)}/${encodeURIComponent(tp.id)}" style="padding:13px 14px">
                  <div style="min-width:0;flex:1">
                    <div class="row" style="gap:6px;flex-wrap:wrap">
                      <strong style="font-size:.94rem">${esc(tp.title)}</strong>
                      ${tp.isAI ? `<span class="badge badge-soft" style="color:var(--violet)">AI</span>` : ''}
                    </div>
                    ${tp.subtitle ? `<p class="xs muted" style="margin-top:3px">${esc(tp.subtitle)}</p>` : ''}
                  </div>
                  <span class="muted">${icon('chevronRight', 16)}</span>
                </a>
              `).join('')}
            </div>
          ` : `<div class="card empty-box"><p class="sm muted">Пока нет готовых конспектов — нажми ✨ ниже рядом с любым файлом курса или создай конспект вручную.</p></div>`}

          ${materials.length ? `
            <section class="card stack-xs">
              <strong class="sm">Сделать AI-конспект из файлов курса (${materials.length}):</strong>
              ${materials.slice(0, 12).map((m) => `
                <div class="rk-mini-row">
                  <div style="min-width:0;flex:1">
                    <div style="font-weight:700;font-size:.84rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(m.title)}</div>
                    <div class="xs muted">${esc(m.module || '')} · ${esc(m.kind || 'Файл')}</div>
                  </div>
                  <button type="button" class="btn btn-xs btn-ai" data-note-from-file="${esc(m.title)}">${icon('sparkles', 12)} ${esc(t('learn.makeNote'))}</button>
                </div>
              `).join('')}
            </section>` : ''}
        </div>
      ` : ''}

      ${activeTab === 'grades' ? `
        <div class="stack">
          <section class="card stack-sm">
            <div class="row-between" style="flex-wrap:wrap;gap:8px">
              <h3>${esc(t('learn.whatIfTitle'))}</h3>
              <span class="badge ${simObj.scholarshipOk ? 'badge-green' : simObj.failedAdmission || simObj.failedExam ? 'badge-crimson' : 'badge-amber'} mono">
                ${simObj.total.toFixed(1)}% · ${simObj.grade.letter} (${simObj.grade.gpa.toFixed(2)})
              </span>
            </div>
            ${renderHintBox(t('learn.whatIfHint'), { iconName: 'info', compact: true })}

            <!-- Переключатель универсальной схемы оценивания + выбор кредитов -->
            <div class="row-between" style="flex-wrap:wrap;gap:8px">
              <div class="chips">
                <button type="button" class="chip${simScheme === '2rk' ? ' active' : ''}" data-scheme="2rk">${esc(t('grades.scheme2rk'))}</button>
                <button type="button" class="chip${simScheme === '1rk' ? ' active' : ''}" data-scheme="1rk">${esc(t('grades.scheme1rk'))}</button>
                <button type="button" class="chip${simScheme === 'summative' ? ' active' : ''}" data-scheme="summative">${esc(t('grades.schemeSum'))}</button>
              </div>
              <label class="row xs muted" style="gap:6px">
                <span>Кредиты:</span>
                <select class="input mono" id="gr-credits" style="height:32px;width:auto;padding:0 10px;font-size:.78rem">
                  ${[0, 2, 3, 4, 5, 6, 8, 10].map((cr) => `<option value="${cr}" ${(Number(g.credits ?? course.credits ?? 5) === cr) ? 'selected' : ''}>${cr === 0 ? '0 (Зачёт)' : `${cr} кр.`}</option>`).join('')}
                </select>
              </label>
            </div>

            ${simScheme === 'summative' ? `
              <div class="field">
                <div class="row-between"><label>Суммативный итог (100%)</label><strong class="mono" id="val-sum">${simSum}%</strong></div>
                <input type="range" min="0" max="100" value="${simSum}" id="sl-sum" style="width:100%">
              </div>
            ` : simScheme === '1rk' ? `
              <div class="field">
                <div class="row-between"><label>Рубежный контроль (${simObj.weights.rk1}%)</label><strong class="mono" id="val-rk1">${simRk1}</strong></div>
                <input type="range" min="0" max="100" value="${simRk1}" id="sl-rk1" style="width:100%">
              </div>
              <div class="field">
                <div class="row-between"><label>Экзамен / Final (${simObj.weights.exam}%)</label><strong class="mono" id="val-ex">${simExam}</strong></div>
                <input type="range" min="0" max="100" value="${simExam}" id="sl-ex" style="width:100%">
              </div>
            ` : `
              <div class="field">
                <div class="row-between"><label>ВСК-1 / РК-1 (${simObj.weights.rk1}%)</label><strong class="mono" id="val-rk1">${simRk1}</strong></div>
                <input type="range" min="0" max="100" value="${simRk1}" id="sl-rk1" style="width:100%">
              </div>
              <div class="field">
                <div class="row-between"><label>ВСК-2 / РК-2 (${simObj.weights.rk2}%)</label><strong class="mono" id="val-rk2">${simRk2}</strong></div>
                <input type="range" min="0" max="100" value="${simRk2}" id="sl-rk2" style="width:100%">
              </div>
              <div class="field">
                <div class="row-between"><label>Экзамен / Final (${simObj.weights.exam}%)</label><strong class="mono" id="val-ex">${simExam}</strong></div>
                <input type="range" min="0" max="100" value="${simExam}" id="sl-ex" style="width:100%">
              </div>
            `}

            <!-- Детектор расхождений Canvas ↔ AIS DU для этого курса -->
            ${courseAuditIssues.length ? `
              <div class="card card-flat stack-xs" style="padding:12px;border-color:var(--crimson-border);background:var(--crimson-soft)">
                <div class="row-between" style="flex-wrap:wrap;gap:6px">
                  <strong class="sm" style="color:var(--crimson-strong)">🔍 Найдено расхождение Canvas ↔ AIS DU</strong>
                  <button type="button" class="btn btn-xs btn-primary" id="gr-appeal-btn">✉️ Письмо преподу</button>
                </div>
                ${courseAuditIssues.map((iss) => `
                  <div class="xs mono">
                    <strong>${esc(iss.field)}:</strong> Canvas <strong>${iss.canvas}%</strong> vs DU <strong>${iss.du}%</strong>
                    (<span style="color:var(--crimson-strong)">${iss.diff > 0 ? `+${iss.diff}` : iss.diff}%</span>)
                  </div>
                `).join('')}
              </div>
            ` : ''}

            <!-- Спасатель стипендии и Калькулятор Retake в ₸ -->
            <div class="card card-flat stack-xs" style="padding:12px;background:var(--surface-2)">
              <div class="row-between" style="flex-wrap:wrap;gap:6px">
                <strong class="sm">🛡 Спасатель стипендии и Retake (₸)</strong>
                <span class="badge ${retakeInfo.riskKzt > 0 ? 'badge-crimson' : 'badge-green'} mono">
                  ${retakeInfo.riskKzt > 0 ? `Риск ~${formatKzt(retakeInfo.riskKzt)}` : '0 ₸ риска ✓'}
                </span>
              </div>
              ${simScheme === 'summative' ? `
                <div class="xs">Текущий балл: <strong class="mono">${simSum}%</strong> · ${simSum >= 70 ? 'Стипендия в безопасности ✓' : `Нужно ещё +${70 - simSum}% до стипендии (70%).`}</div>
              ` : simObj.failedAdmission ? `
                <div class="xs" style="color:var(--crimson-strong)">⚠️ Средний балл допуска (${simObj.admission.toFixed(1)}) ниже 50 — риск недопуска/Retake (<strong>~${formatKzt(retakeInfo.fullCostKzt)}</strong>).</div>
              ` : `
                <div class="row" style="gap:8px;flex-wrap:wrap">
                  <span class="badge ${simObj.targets.pass <= 100 ? 'badge-soft' : 'badge-crimson'} mono">Порог 50%: Final ≥ ${simObj.targets.pass === Infinity ? '—' : simObj.targets.pass}</span>
                  <span class="badge ${simObj.targets.scholarship <= 100 ? 'badge-green' : 'badge-crimson'} mono">Стипендия 70%: Final ≥ ${simObj.targets.scholarship === Infinity ? 'недост.' : simObj.targets.scholarship}</span>
                  <span class="badge badge-soft mono">A− (90%): Final ≥ ${simObj.targets.Aminus === Infinity ? 'недост.' : simObj.targets.Aminus}</span>
                </div>
                <div class="xs" style="color:${retakeInfo.riskKzt > 0 ? 'var(--amber)' : 'var(--ink-2)'}">${esc(retakeInfo.label)}</div>
              `}
              <div class="row-between" style="padding-top:6px;border-top:1px solid var(--line);flex-wrap:wrap;gap:6px">
                <span class="xs muted">Цена 1 кр. (${courseCredits} кр. = ~${formatKzt(retakeInfo.fullCostKzt)}):</span>
                <div class="row" style="gap:4px">
                  ${[28000, 35000, 42000, 50000].map((p) => `
                    <button type="button" class="chip${creditPrice === p ? ' active' : ''}" data-gr-price="${p}" style="min-height:25px;padding:0 8px;font-size:.71rem">${Math.round(p / 1000)}k ₸</button>
                  `).join('')}
                </div>
              </div>
              <div class="xs muted">FX (Final 25–49%) — платная пересдача экзамена; F (&lt; 50% допуск или Final &lt; 25%) — полный летний Retake.</div>
            </div>

            <div class="row" style="gap:8px">
              <button type="button" class="btn btn-sm btn-primary" id="gr-save" style="flex:1">${esc(t('learn.saveGrades'))}</button>
            </div>
          </section>

          ${breakdown.length ? `
            <section class="card stack-xs">
              <h3>Задания и оценки из Canvas (${breakdown.length})</h3>
              ${breakdown.map((b) => `
                <div class="rk-mini-row">
                  <div style="min-width:0;flex:1">
                    <div style="font-weight:700;font-size:.85rem">${esc(b.title)}</div>
                    <div class="xs muted">${esc(b.groupName || '')}${b.groupWeight ? ` (${b.groupWeight}%)` : ''}${b.comment ? ` · ${esc(b.comment.slice(0, 60))}` : ''}</div>
                  </div>
                  <span class="rk-pill ${typeof b.score === 'number' ? 'ok' : ''}">${typeof b.score === 'number' ? `${b.score}/${b.maxScore || 100}` : '—'}</span>
                </div>
              `).join('')}
            </section>` : ''}
        </div>
      ` : ''}

      ${activeTab === 'hw' ? `
        <div class="stack-sm">
          <div class="row-between">
            <h3>Задания по курсу (${tasks.all.length})</h3>
            <button type="button" class="btn btn-xs btn-soft" id="cd-sync-hw">${icon('rotate', 13)} ${esc(t('today.refresh'))}</button>
          </div>
          ${tasks.all.length ? tasks.all.map((tk) => {
            const done = isTaskDone(tk.id);
            const due = formatDue(tk.due);
            return `<div class="task-row${done ? ' done' : ''}">
              <button type="button" class="check-box${done ? ' on' : ''}" data-cd-toggle="${esc(tk.id)}">${done ? icon('check', 13) : ''}</button>
              <div style="flex:1;min-width:0">
                <strong style="font-size:.9rem">${esc(tk.title)}</strong>
                <div class="row" style="gap:6px;margin-top:3px">
                  <span class="badge ${due.cls || 'badge-soft'} mono">${esc(due.text)}${tk.dueTime ? ` · ${esc(tk.dueTime)}` : ''}</span>
                  ${typeof tk.score === 'number' ? `<span class="badge badge-green mono">${tk.score}/${tk.maxScore || 100}</span>` : ''}
                </div>
              </div>
              <button type="button" class="btn btn-xs btn-soft" data-cd-ai="${esc(tk.id)}" title="AI-разбор">${icon('sparkles', 13)}</button>
              ${tk.htmlUrl ? `<a class="btn btn-xs btn-ghost" href="${esc(tk.htmlUrl)}" target="_blank" rel="noopener">${icon('externalLink', 13)}</a>` : ''}
            </div>`;
          }).join('') : `<div class="card empty-box"><p class="sm muted">Заданий по курсу пока нет.</p></div>`}
        </div>
      ` : ''}

      ${activeTab === 'files' ? `
        <div class="stack">
          ${renderHintBox('Файлы не хранятся на нашем сервере — кнопки «Скачать» ведут по прямым ссылкам с Canvas / DU.', { iconName: 'download', compact: true })}
          ${Object.keys(groupedMats).length ? Object.entries(groupedMats).map(([modName, items]) => `
            <section class="card stack-xs">
              <h3>${esc(modName)} <span class="xs muted">(${items.length})</span></h3>
              ${items.map((m) => `
                <div class="rk-mini-row">
                  <div style="min-width:0;flex:1">
                    <div style="font-weight:700;font-size:.86rem">${esc(m.title)}</div>
                    <div class="xs muted">${esc(m.kind || 'Файл')}${m.size ? ` · ${formatBytes(m.size)}` : ''}</div>
                  </div>
                  <div class="row" style="gap:5px;flex:none">
                    <button type="button" class="btn btn-xs btn-soft" data-note-from-file="${esc(m.title)}" title="Сделать AI-конспект">${icon('sparkles', 13)}</button>
                    ${m.downloadUrl ? `<a class="btn btn-xs btn-primary" href="${esc(m.downloadUrl)}" target="_blank" rel="noopener" download>${icon('download', 13)} ${esc(t('learn.download'))}</a>` : ''}
                    ${m.url && m.url !== m.downloadUrl ? `<a class="btn btn-xs btn-soft" href="${esc(m.url)}" target="_blank" rel="noopener">${icon('externalLink', 13)}</a>` : ''}
                  </div>
                </div>
              `).join('')}
            </section>
          `).join('') : `<div class="card empty-box"><p class="sm muted">${esc(t('learn.noFiles'))}</p></div>`}
        </div>
      ` : ''}
    </div>`;

    root.querySelectorAll('[data-ctab]').forEach((b) => {
      b.addEventListener('click', () => {
        activeTab = b.dataset.ctab;
        history.replaceState(null, '', `#learn/${encodeURIComponent(course.id)}/${activeTab}`);
        paint();
      });
    });

    const doResync = async (btn) => {
      if (!isCanvasConnected()) {
        openCanvasConnectSheet(() => { updateTopGradesBadge(); renderCourseDetail(root, course.id, activeTab); });
        return;
      }
      if (btn) btn.disabled = true;
      showToast(t('today.refreshing'));
      try {
        await refreshCanvasSync();
        updateTopGradesBadge();
        showToast('Курс обновлён из Canvas!', 'success');
        renderCourseDetail(root, course.id, activeTab);
      } catch (err) {
        showToast(`Ошибка: ${err.message}`, 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    };

    root.querySelector('#cd-reparse')?.addEventListener('click', (e) => doResync(e.currentTarget));
    root.querySelector('#cd-sync-hw')?.addEventListener('click', (e) => doResync(e.currentTarget));
    root.querySelector('#cd-rename')?.addEventListener('click', () => openRenameCourseSheet(course, () => renderCourseDetail(root, course.id, activeTab)));
    root.querySelector('#cd-delete')?.addEventListener('click', () => {
      if (!confirm(`Удалить курс «${course.name}» из списка? (Всегда можно вернуть кнопкой «Вернуть скрытые»)`)) return;
      deleteCourse(course.id);
      updateTopGradesBadge();
      showToast('Курс скрыт');
      location.hash = '#learn';
    });
    root.querySelector('#cd-cram')?.addEventListener('click', () => openCramSheet(course, materials));
    root.querySelector('#cd-syllabus')?.addEventListener('click', () => openSyllabusScannerSheet(course, () => renderCourseDetail(root, course.id, activeTab)));
    root.querySelector('#cn-new-ai')?.addEventListener('click', () => openCreateNoteSheet(course, '', (tid) => {
      location.hash = `#learn/${encodeURIComponent(course.id)}/${encodeURIComponent(tid)}`;
    }));
    root.querySelectorAll('[data-note-from-file]').forEach((b) => {
      b.addEventListener('click', () => openCreateNoteSheet(course, `Файл курса ${course.name}: ${b.dataset.noteFromFile}`, (tid) => {
        location.hash = `#learn/${encodeURIComponent(course.id)}/${encodeURIComponent(tid)}`;
      }));
    });

    // Ползунки What-If, схема оценивания и кредиты курса
    root.querySelectorAll('[data-scheme]').forEach((b) => {
      b.addEventListener('click', () => {
        simScheme = b.dataset.scheme;
        updateSubjectGrade(course.id, { gradingScheme: simScheme });
        updateTopGradesBadge();
        paint();
      });
    });
    root.querySelector('#gr-credits')?.addEventListener('change', (e) => {
      const cr = Number(e.currentTarget.value);
      updateSubjectGrade(course.id, { credits: cr });
      const cc = (db.personal.customCourses || []).find((x) => x.id === course.id);
      if (cc) { cc.credits = cr; commitPersonalState(); }
      updateTopGradesBadge();
      showToast(cr === 0 ? 'Курс переведён в зачёт (0 кр.)' : `Кредиты обновлены: ${cr} кр.`, 'success');
      paint();
    });
    root.querySelector('#sl-rk1')?.addEventListener('input', (e) => { simRk1 = Number(e.target.value); paint(); });
    root.querySelector('#sl-rk2')?.addEventListener('input', (e) => { simRk2 = Number(e.target.value); paint(); });
    root.querySelector('#sl-ex')?.addEventListener('input', (e) => { simExam = Number(e.target.value); paint(); });
    root.querySelector('#sl-sum')?.addEventListener('input', (e) => { simSum = Number(e.target.value); paint(); });
    root.querySelector('#gr-save')?.addEventListener('click', () => {
      updateSubjectGrade(course.id, {
        gradingScheme: simScheme,
        rk1: simRk1,
        rk2: simRk2,
        exam: simExam,
        summativeScore: simSum,
        manualSaved: true,
      });
      updateTopGradesBadge();
      showToast('Оценки и схема сохранены!', 'success');
    });
    root.querySelectorAll('[data-gr-price]').forEach((b) => {
      b.addEventListener('click', () => {
        haptic('light');
        setCreditPriceKzt(Number(b.dataset.grPrice));
        paint();
      });
    });
    root.querySelector('#gr-appeal-btn')?.addEventListener('click', () => {
      if (courseAuditIssues[0]) openAppealEmailSheet(courseAuditIssues[0]);
    });

    root.querySelectorAll('[data-cd-toggle]').forEach((b) => {
      b.addEventListener('click', () => {
        haptic('light');
        toggleTaskDone(b.dataset.cdToggle);
        renderCourseDetail(root, course.id, 'hw');
      });
    });
    root.querySelectorAll('[data-cd-ai]').forEach((b) => {
      b.addEventListener('click', () => {
        const tk = tasks.all.find((x) => x.id === b.dataset.cdAi);
        if (!tk) return;
        openFloatingAI(`Помоги пошагово решить задание «${tk.title}» по курсу ${course.name}. ${tk.note || ''}`);
      });
    });
  };
  paint();
}

function openAddManualCourseSheet(onAdded) {
  openSheet('➕ Добавить курс вручную', `
    <form class="stack" id="mc-form">
      ${renderHintBox('Добавь любую дисциплину (Экономика, Финансы, Право, Маркетинг, ИТ и т.д.), если преподаватель не ведёт курс в Canvas.', { iconName: 'book', compact: true })}
      <div class="field">
        <label>Название дисциплины</label>
        <input class="input" name="name" required placeholder="Напр. Корпоративные финансы">
      </div>
      <div class="row" style="gap:10px">
        <div class="field" style="flex:1">
          <label>Код курса (опционально)</label>
          <input class="input mono" name="code" placeholder="Напр. FIN2001">
        </div>
        <div class="field" style="flex:1">
          <label>Кредиты</label>
          <select class="input" name="credits">
            ${[5, 6, 3, 4, 2, 8, 10, 0].map((cr) => `<option value="${cr}">${cr === 0 ? '0 (Зачёт)' : `${cr} кредитов`}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="field">
        <label>Схема оценивания</label>
        <select class="input" name="scheme">
          <option value="2rk">2 рубежки + Final (30 / 30 / 40)</option>
          <option value="1rk">1 рубежка + Final (60 / 40)</option>
          <option value="summative">Суммативная (100%)</option>
        </select>
      </div>
      <button type="submit" class="btn btn-primary btn-full">Добавить курс</button>
    </form>
  `, (box, close) => {
    box.querySelector('#mc-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const id = addManualCourse({
        name: String(fd.get('name') || ''),
        code: String(fd.get('code') || ''),
        credits: Number(fd.get('credits')),
        gradingScheme: String(fd.get('scheme') || '2rk'),
      });
      if (!id) return;
      updateTopGradesBadge();
      close();
      showToast('Курс добавлен!', 'success');
      if (onAdded) onAdded(id);
    });
  });
}

export async function renderLearn(root, courseId = null, subArg = null) {
  if (courseId) {
    await ensureTopicsLoaded(courseId);
    const course = getCourseById(courseId);
    if (subArg && !['notes', 'grades', 'hw', 'files'].includes(subArg)) {
      const tp = getTopicById(subArg);
      if (tp) {
        renderTopicReader(root, course, tp);
        return;
      }
    }
    renderCourseDetail(root, courseId, subArg || 'notes');
    return;
  }

  const courses = getCourses();
  const hiddenCount = Array.isArray(db.personal.hiddenCourseIds) ? db.personal.hiddenCourseIds.length : 0;

  root.innerHTML = `<div class="view-in stack">
    <div class="row-between" style="flex-wrap:wrap;gap:10px">
      <div>
        <div class="eyebrow">${esc(t('learn.eyebrow'))}</div>
        <h1>${esc(t('learn.title'))}</h1>
        <p class="sm muted" style="margin-top:4px">${esc(t('learn.sub'))}</p>
      </div>
      <div class="row" style="gap:7px;flex-wrap:wrap">
        ${hiddenCount ? `<button type="button" class="btn btn-xs btn-soft" id="lr-restore">${icon('rotate', 13)} ${esc(t('learn.restoreCourses'))} (${hiddenCount})</button>` : ''}
        <button type="button" class="btn btn-sm btn-soft" id="lr-add-manual">${icon('plus', 14)} Добавить курс</button>
        <button type="button" class="btn btn-sm btn-primary" id="lr-sync">${icon('rotate', 14)} ${esc(t('learn.syncAll'))}</button>
      </div>
    </div>

    ${courses.length ? `
      ${renderHintBox('Нажми ✏️ или 🗑 на любой карточке, если парсер ошибся в названии или ты сменил дисциплину. Кнопка «Обновить Canvas» перепарсит всё заново.', { iconName: 'info', compact: true })}

      <div class="subjects-grid">
        ${courses.map((c) => {
          const m = getCourseMetrics(c.id);
          const pct = m.score.currentPct ?? m.score.total;
          return `<article class="course-card" style="--sub-color:${c.color}">
            <div class="row-between" style="align-items:flex-start;gap:10px">
              <a href="#learn/${encodeURIComponent(c.id)}" style="flex:1;min-width:0">
                <div class="row" style="gap:6px;flex-wrap:wrap">
                  <span class="badge badge-soft mono">${esc(c.code || 'COURSE')}</span>
                  <span class="badge badge-soft">${c.credits === 0 ? 'Зачёт' : `${c.credits || 5} кр.`}</span>
                </div>
                <h3 style="margin-top:8px;font-size:1.03rem">${esc(c.name)}</h3>
                <div class="xs muted" style="margin-top:5px">
                  ДЗ: <strong>${m.tasks.open.length}</strong> · Файлов: <strong>${m.materials.length}</strong>
                </div>
              </a>
              ${renderRingSVG({
                pct,
                size: 54,
                stroke: 5,
                color: pct >= 70 ? 'var(--green)' : pct >= 50 ? 'var(--amber)' : 'var(--crimson)',
                label: m.score.currentPct !== null ? `${Math.round(m.score.currentPct)}%` : `${Math.round(pct)}*`,
              })}
            </div>
            <div class="row-between" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--line);gap:6px">
              <a class="btn btn-xs btn-soft" href="#learn/${encodeURIComponent(c.id)}/grades">${icon('award', 13)} Оценки</a>
              <a class="btn btn-xs btn-soft" href="#learn/${encodeURIComponent(c.id)}/files">${icon('folder', 13)} Файлы</a>
              <div class="row" style="gap:4px">
                <button type="button" class="btn btn-xs btn-ghost" data-lr-rename="${esc(c.id)}" title="${esc(t('learn.rename'))}">${icon('edit', 13)}</button>
                <button type="button" class="btn btn-xs btn-ghost" data-lr-del="${esc(c.id)}" title="${esc(t('learn.delete'))}">${icon('trash', 13)}</button>
              </div>
            </div>
          </article>`;
        }).join('')}
      </div>
    ` : `
      <section class="card empty-box stack-sm" style="padding:28px 18px">
        <div style="font-size:2rem">📚</div>
        <h3>Твои курсы появятся здесь</h3>
        <p class="sm muted" style="max-width:460px;margin:0 auto">
          На старте список пуст — никаких чужих предметов. Подключи Canvas LMS или AIS DU, чтобы загрузить свои реальные дисциплины, оценки и файлы, либо добавь курс вручную.
        </p>
        <div class="row" style="justify-content:center;gap:8px;flex-wrap:wrap;margin-top:6px">
          <button type="button" class="btn btn-sm btn-primary" id="lr-empty-canvas">${icon('link', 14)} Подключить Canvas LMS</button>
          <button type="button" class="btn btn-sm btn-soft" id="lr-empty-du">${icon('zap', 14)} Синхронизировать DU</button>
          <button type="button" class="btn btn-sm btn-soft" id="lr-empty-manual">${icon('plus', 14)} Добавить вручную</button>
        </div>
      </section>
    `}
  </div>`;

  root.querySelector('#lr-add-manual')?.addEventListener('click', () => openAddManualCourseSheet(() => renderLearn(root)));
  root.querySelector('#lr-empty-manual')?.addEventListener('click', () => openAddManualCourseSheet(() => renderLearn(root)));
  root.querySelector('#lr-empty-canvas')?.addEventListener('click', () => openCanvasConnectSheet(() => { updateTopGradesBadge(); renderLearn(root); }));
  root.querySelector('#lr-empty-du')?.addEventListener('click', () => openDuConnectSheet(() => { updateTopGradesBadge(); renderLearn(root); }));

  root.querySelector('#lr-restore')?.addEventListener('click', () => {
    restoreHiddenCourses();
    updateTopGradesBadge();
    showToast('Скрытые дисциплины возвращены!', 'success');
    renderLearn(root);
  });
  root.querySelector('#lr-sync')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!isCanvasConnected()) {
      openCanvasConnectSheet(() => { updateTopGradesBadge(); renderLearn(root); });
      return;
    }
    btn.disabled = true;
    showToast(t('today.refreshing'));
    try {
      await refreshCanvasSync();
      updateTopGradesBadge();
      showToast('Курсы обновлены из Canvas!', 'success');
      renderLearn(root);
    } catch (err) {
      showToast(`Ошибка: ${err.message}`, 'error');
    } finally {
      btn.disabled = false;
    }
  });
  root.querySelectorAll('[data-lr-rename]').forEach((b) => {
    b.addEventListener('click', () => {
      const c = getCourseById(b.dataset.lrRename);
      openRenameCourseSheet(c, () => renderLearn(root));
    });
  });
  root.querySelectorAll('[data-lr-del]').forEach((b) => {
    b.addEventListener('click', () => {
      const c = getCourseById(b.dataset.lrDel);
      if (!confirm(`Удалить «${c.name}» из списка курсов?`)) return;
      deleteCourse(c.id);
      updateTopGradesBadge();
      showToast('Курс удалён (можно вернуть)');
      renderLearn(root);
    });
  });
}
