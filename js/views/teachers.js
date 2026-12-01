// Экран 3: «Преподы» (RateMyNarxoz) — 100% честные анонимные отзывы, метрики, теги и рейтинг
import { SUBJECTS, REVIEW_TAGS } from '../../data/schedule.js';
import {
  getAllTeachers, getTeacherById, getTeacherStats, getReviewsForTeacher,
  submitReview, deleteReview, toggleHelpfulReview, hasVotedHelpful, reportReview,
  addTeacher, isAdmin, isAuthenticated,
} from '../db.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { esc, showToast, openSheet, closeSheet } from '../ui.js';
import { haptic } from '../telegram.js';

let filterSub = '';
let searchQuery = '';
let sortBy = 'rating'; // 'rating' | 'reviews' | 'easy' | 'hard'

function scoreClass(avg, count) {
  if (!count) return 'score-none';
  if (avg >= 4.2) return 'score-high';
  if (avg >= 3.2) return 'score-mid';
  return 'score-low';
}

export function renderTeachers(container, teacherId) {
  if (teacherId) {
    renderTeacherDetail(container, teacherId);
    return;
  }

  const all = getAllTeachers().map((tc) => ({ ...tc, stats: getTeacherStats(tc.id) }));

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
      return '<div class="card"><p class="small muted">Преподаватель не найден — ты можешь добавить его кнопкой «+ Препод».</p></div>';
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
            ${st.count ? `<span class="badge ${st.takeAgainPct >= 75 ? 'badge-green' : 'badge-amber'}">Взял бы снова: ${st.takeAgainPct}%</span>` : '<span class="badge">Будь первым</span>'}
            ${st.count ? `<span class="badge">Сложность ${st.difficulty.toFixed(1)}/5</span>` : ''}
          </div>

          ${st.topTags.length ? `
            <div class="row" style="gap:5px">
              ${st.topTags.slice(0, 3).map(([tg, cnt]) => `<span class="badge badge-crimson">${esc(tg)} · ${cnt}</span>`).join('')}
            </div>` : ''}
        </a>
      `;
    }).join('');
  };

  container.innerHTML = `
    <div class="view-in stack">
      <div class="between" style="flex-wrap:wrap">
        <div>
          <p class="eyebrow">${icon('shield', 13)} ${esc(t('teachers.eyebrow'))}</p>
          <h1>${esc(t('teachers.title'))}</h1>
          <p class="small muted" style="margin-top:4px">${esc(t('teachers.sub'))}</p>
        </div>
        <button type="button" class="btn btn-sm btn-primary" id="btn-add-teacher">${icon('plus', 15)} Препод</button>
      </div>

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

  container.querySelector('#tc-search')?.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    const grid = container.querySelector('#teachers-grid');
    if (grid) grid.innerHTML = renderCardsHtml();
  });
  container.querySelector('#tc-sort')?.addEventListener('change', (e) => {
    sortBy = e.target.value;
    const grid = container.querySelector('#teachers-grid');
    if (grid) grid.innerHTML = renderCardsHtml();
  });
  container.querySelectorAll('[data-tsub]').forEach((b) =>
    b.addEventListener('click', () => {
      haptic('selection');
      filterSub = b.dataset.tsub;
      renderTeachers(container);
    })
  );
  container.querySelector('#btn-add-teacher')?.addEventListener('click', () => {
    openAddTeacherSheet(() => renderTeachers(container));
  });
}

function renderTeacherDetail(container, teacherId) {
  const tc = getTeacherById(teacherId);
  if (!tc) { renderTeachers(container); return; }
  const st = getTeacherStats(tc.id);
  const reviews = getReviewsForTeacher(tc.id);

  container.innerHTML = `
    <div class="view-in stack">
      <div class="between">
        <a class="btn btn-sm btn-secondary" href="#teachers">${icon('arrowLeft', 15)} Все преподы</a>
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
          <button type="button" class="btn btn-primary" id="open-write-review">${icon('plus', 16)} Написать отзыв</button>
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

      <div class="card-subtle row" style="gap:10px">
        <span style="color:var(--green)">${icon('lock', 18)}</span>
        <p class="xs muted"><strong>Честная анонимность:</strong> отзывы хранятся без привязки к логину в публичном доступе — автора не видят ни одногруппники, ни администратор.</p>
      </div>

      <section class="stack-sm">
        <div class="between">
          <h2>Отзывы студентов (${reviews.length})</h2>
        </div>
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

              ${(rv.tags || []).length ? `
                <div class="row" style="gap:5px">
                  ${rv.tags.map((tg) => `<span class="badge">${esc(tg)}</span>`).join('')}
                </div>` : ''}

              <p style="line-height:1.5">${esc(rv.text)}</p>

              <div class="between" style="padding-top:4px">
                <div class="row" style="gap:6px">
                  <button type="button" class="btn btn-sm ${voted ? 'btn-soft' : 'btn-secondary'}" data-helpful="${rv.id}">
                    ${icon('thumbsUp', 14)} Полезно${rv.helpfulCount ? ` · ${rv.helpfulCount}` : ''}
                  </button>
                  <button type="button" class="btn btn-sm btn-ghost dim" data-report-rev="${rv.id}" title="Пожаловаться на оскорбление/спам">
                    ${icon('flag', 13)}
                  </button>
                </div>
                <div class="row" style="gap:6px">
                  ${rv.isMine ? '<span class="badge badge-blue">Ваш отзыв</span>' : '<span class="badge">Анонимно</span>'}
                  ${(rv.isMine || isAdmin()) ? `<button type="button" class="btn btn-sm btn-danger" data-del-rev="${rv.id}">${icon('trash', 14)}</button>` : ''}
                </div>
              </div>
            </article>
          `;
        }).join('') : `
          <div class="card" style="text-align:center;padding:28px">
            <h3>Пока нет отзывов</h3>
            <p class="small muted" style="margin-top:4px">Напиши первый честный и полезный отзыв для одногруппников — это 100% анонимно.</p>
          </div>`}
      </section>
    </div>
  `;

  container.querySelector('#open-write-review')?.addEventListener('click', () => {
    openWriteReviewSheet(tc, () => renderTeacherDetail(container, teacherId));
  });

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
        <div class="field">
          <label for="rv-clarity">Понятность: <strong id="lbl-clarity">5</strong>/5</label>
          <input type="range" id="rv-clarity" min="1" max="5" value="5" style="accent-color:var(--green)">
        </div>
        <div class="field">
          <label for="rv-fair">Лояльность: <strong id="lbl-fair">5</strong>/5</label>
          <input type="range" id="rv-fair" min="1" max="5" value="5" style="accent-color:var(--blue)">
        </div>
      </div>
      <div class="field">
        <label for="rv-diff">Сложность экзамена/РК: <strong id="lbl-diff">3</strong>/5 (1 — легко, 5 — хардкор)</label>
        <input type="range" id="rv-diff" min="1" max="5" value="3" style="accent-color:var(--amber)">
      </div>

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
        <label for="rv-text">Советы одногруппникам (экзамен, квизы, фишки)</label>
        <textarea class="textarea" id="rv-text" placeholder="Без оскорблений, честно и по делу: на что обращает внимание на РК и финале?" minlength="5" required></textarea>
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
        if (pickedTags.has(tg)) {
          pickedTags.delete(tg);
          b.classList.remove('active');
        } else if (pickedTags.size < 3) {
          pickedTags.add(tg);
          b.classList.add('active');
        } else {
          showToast('Можно выбрать максимум 3 тега');
        }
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
