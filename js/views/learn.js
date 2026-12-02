// Экран 2: «Учёба» — Конспекты (KaTeX + Java), пошаговый Active Recall, SRS-карточки, Квиз и AI-помощник
import { SUBJECTS } from '../../data/schedule.js';
import {
  getSubject, getTopicsForSubject, getTopicById, getTeachersForSubject, getTeacherStats,
  getExamReportCountForSubject,
  rateFlashCard, isFlashMastered, getFlashState, getSubjectStudyStats,
  savePersonalAITopic, deletePersonalAITopic,
} from '../db.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { esc, showToast, openSheet, closeSheet, renderFormulaBlock, bindCopyButtons, celebrateConfetti } from '../ui.js';
import { generateStudyTopicAI } from '../ai.js';
import { haptic } from '../telegram.js';

const topicLevelBySub = {};
const topicQueryBySub = {};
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
    renderSubjectDetail(container, subjectId);
    return;
  }

  container.innerHTML = `
    <div class="view-in stack">
      <div class="between" style="flex-wrap:wrap">
        <div>
          <p class="eyebrow">${icon('book', 13)} ${esc(t('learn.eyebrow'))}</p>
          <h1>${esc(t('learn.title'))}</h1>
          <p class="small muted" style="margin-top:4px">${esc(t('learn.sub'))}</p>
        </div>
        <button type="button" class="btn btn-ai" id="open-ai-global">${icon('sparkles', 16)} AI-конспект</button>
      </div>

      <div class="subjects-grid">
        ${SUBJECTS.map((s) => {
          const topics = getTopicsForSubject(s.id);
          const stats = getSubjectStudyStats(s.id);
          const pct = stats.total ? Math.round((stats.mastered / stats.total) * 100) : 0;
          return `
            <a class="subject-tile" href="#learn/${s.id}" style="--sub-color:${s.color}">
              <span class="sub-icon">${icon(s.icon, 24)}</span>
              <div style="flex:1;min-width:0">
                <div class="mono xs dim">${esc(s.code)}</div>
                <h3 style="margin:2px 0 6px">${esc(s.name)}</h3>
                <div class="row" style="gap:6px">
                  <span class="badge badge-crimson">${topics.length} тем</span>
                  <span class="badge ${pct >= 80 ? 'badge-green' : ''}">SRS ${stats.mastered}/${stats.total}</span>
                  ${stats.dueToday ? `<span class="badge badge-amber">Повторить: ${stats.dueToday}</span>` : ''}
                </div>
                <div class="abs-bar" style="margin-top:8px"><i style="width:${pct}%;background:${s.color}"></i></div>
              </div>
              <span class="dim">${icon('chevronRight', 18)}</span>
            </a>
          `;
        }).join('')}
      </div>
    </div>
  `;

  container.querySelector('#open-ai-global')?.addEventListener('click', () => {
    openAICopilotSheet(SUBJECTS[0].id, (created) => {
      location.hash = `#learn/${created.subjectId}/${created.id}`;
    });
  });
}

function renderSubjectDetail(container, subjectId) {
  const sub = getSubject(subjectId);
  const allTopics = getTopicsForSubject(sub.id);
  const levels = [...new Set(allTopics.map((tp) => tp.level).filter(Boolean))];
  const activeLevel = topicLevelBySub[sub.id] || '';
  const teachers = getTeachersForSubject(sub.id);

  const renderTopicListHtml = () => {
    const q = (topicQueryBySub[sub.id] || '').trim().toLowerCase();
    const lv = topicLevelBySub[sub.id] || '';
    const filtered = allTopics.filter((tp) => {
      if (lv && tp.level !== lv) return false;
      if (!q) return true;
      return `${tp.title} ${tp.subtitle}`.toLowerCase().includes(q);
    });
    if (!filtered.length) {
      return '<div class="card"><p class="small muted">По этому запросу тем нет — попробуй очистить поиск.</p></div>';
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

  container.innerHTML = `
    <div class="view-in stack">
      <div class="between" style="flex-wrap:wrap">
        <a class="btn btn-sm btn-secondary" href="#learn">${icon('arrowLeft', 15)} Все предметы</a>
        <div class="row" style="gap:7px">
          <button type="button" class="btn btn-sm btn-soft" id="btn-blitz-quiz">${icon('zap', 15)} Блиц-квиз</button>
          <button type="button" class="btn btn-sm btn-ai" id="btn-ai-sub">${icon('sparkles', 15)} AI-конспект</button>
        </div>
      </div>

      <div>
        <p class="eyebrow" style="color:${sub.color}">${icon(sub.icon, 14)} ${esc(sub.code)}</p>
        <h1>${esc(sub.name)}</h1>
      </div>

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

      <!-- Компактная связка с RateMyNarxoz -->
      <section class="card stack-sm">
        <div class="between">
          <div>
            <p class="eyebrow">${icon('star', 12)} RateMyNarxoz</p>
            <h3>Преподаватели по курсу</h3>
          </div>
          <a class="xs" style="color:var(--crimson-strong);font-weight:800" href="#teachers">Все преподы →</a>
        </div>
        <div class="two-col">
          ${teachers.map((tc) => {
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
      </section>
    </div>
  `;

  container.querySelector('#topic-search')?.addEventListener('input', (e) => {
    topicQueryBySub[sub.id] = e.target.value;
    const host = container.querySelector('#topics-list-host');
    if (host) {
      host.innerHTML = renderTopicListHtml();
      bindDeleteAI(host, container, subjectId);
    }
  });

  container.querySelectorAll('[data-tlvl]').forEach((b) =>
    b.addEventListener('click', () => {
      haptic('selection');
      topicLevelBySub[sub.id] = b.dataset.tlvl;
      renderSubjectDetail(container, subjectId);
    })
  );

  bindDeleteAI(container, container, subjectId);

  container.querySelector('#btn-ai-sub')?.addEventListener('click', () => {
    openAICopilotSheet(sub.id, (created) => {
      location.hash = `#learn/${sub.id}/${created.id}`;
    });
  });

  container.querySelector('#btn-blitz-quiz')?.addEventListener('click', () => {
    openBlitzQuizSheet(sub);
  });
}

function bindDeleteAI(scope, container, subjectId) {
  scope.querySelectorAll('[data-del-ai]').forEach((b) =>
    b.addEventListener('click', (e) => {
      e.preventDefault();
      deletePersonalAITopic(b.dataset.delAi);
      showToast('AI-конспект удалён');
      renderSubjectDetail(container, subjectId);
    })
  );
}

function renderTopicDetail(container, subjectId, topicId) {
  const sub = getSubject(subjectId);
  const tp = getTopicById(topicId);
  if (!tp) { renderSubjectDetail(container, subjectId); return; }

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

  // Пошаговое раскрытие примеров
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

  // Флеш-карточки (клик + свайп влево/вправо)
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

  // Квиз-события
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

// ── Генератор квиза из карточек (100% офлайн) ──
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

// Блиц-квиз по всему предмету в шторке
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

// ── AI Study Copilot Sheet (Gemini 2.5 Flash) ──
function openAICopilotSheet(defaultSubId, onCreated) {
  openSheet('AI-помощник по учёбе (Gemini)', `
    <form id="ai-study-form" class="stack">
      <p class="small muted">Вставь текст лекции, конспект из Canvas или загрузи фото слайда/доски — AI соберёт выжимку, разборы задач и карточки для повторения.</p>
      <div class="field">
        <label for="ai-sub">Предмет</label>
        <select class="select" id="ai-sub">
          ${SUBJECTS.map((s) => `<option value="${s.id}" ${s.id === defaultSubId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label for="ai-text">Текст лекции / конспект / вопросы к РК</label>
        <textarea class="textarea" id="ai-text" style="min-height:110px" placeholder="Вставь слайды, определение или список вопросов..."></textarea>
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
