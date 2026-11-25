// Все экраны Narxoz Flow: Вход, Сегодня, Учёба (Темы + Флеш-карточки + Отзывы о преподах), ДЗ, Профиль + Админка
import { SUBJECTS, DAYS } from '../data/schedule.js';
import { CONFIG } from './config.js';
import {
  db, getUser, isAdmin, isCloudEnabled, loginOrRegister, logout, syncFromCloud,
  getPersonal, getAllTasks, addTask, deleteTask, toggleTaskDone, isTaskDone,
  getSubject, getTeachersForSubject, getTeacherById, addTeacher,
  getTopicsForSubject, getTopicById, addCustomTopic,
  getReviewsForTeacher, addReview, deleteReview,
  markFlashCard, isFlashKnown, updateLesson, setBanner,
} from './db.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let toastTimer = null;
export function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
}

export function openSheet(title, html, onBind) {
  const bg = document.getElementById('sheet-bg');
  const sh = document.getElementById('sheet');
  if (!bg || !sh) return;
  sh.innerHTML = `
    <div class="sheet-handle" aria-hidden="true"></div>
    <div class="between" style="margin-bottom:14px">
      <h2>${esc(title)}</h2>
      <button type="button" class="btn btn-icon btn-ghost" data-close-sheet aria-label="Закрыть">✕</button>
    </div>
    ${html}
  `;
  bg.hidden = false;
  document.body.classList.add('no-scroll');
  requestAnimationFrame(() => bg.classList.add('open'));
  sh.querySelector('[data-close-sheet]')?.addEventListener('click', closeSheet);
  if (onBind) onBind(sh);
}
export function closeSheet() {
  const bg = document.getElementById('sheet-bg');
  if (!bg || bg.hidden) return;
  bg.classList.remove('open');
  document.body.classList.remove('no-scroll');
  setTimeout(() => { bg.hidden = true; }, 200);
}
document.getElementById('sheet-bg')?.addEventListener('click', (e) => {
  if (e.target.id === 'sheet-bg') closeSheet();
});

// ══════════════════════════════════════════════════
// 0. ВХОД / РЕГИСТРАЦИЯ
// ══════════════════════════════════════════════════
let authMode = 'login';
export function renderAuth(container, onSuccess) {
  document.body.classList.add('auth-mode');
  container.innerHTML = `
    <section class="auth-screen">
      <div class="auth-card view-in">
        <div class="auth-logo">NF</div>
        <p class="eyebrow">${esc(CONFIG.GROUP_NAME)}</p>
        <h1 style="margin-bottom:6px">${authMode === 'login' ? 'С возвращением' : 'Создать аккаунт'}</h1>
        <p class="muted small" style="margin-bottom:18px">
          ${authMode === 'login' ? 'Войди один раз — приложение запомнит тебя навсегда.' : 'Придумай логин (например свой ID s26077790 или ник) и пароль.'}
        </p>

        <div class="seg two" style="margin-bottom:16px">
          <button type="button" class="${authMode === 'login' ? 'active' : ''}" data-amode="login">Вход</button>
          <button type="button" class="${authMode === 'register' ? 'active' : ''}" data-amode="register">Регистрация</button>
        </div>

        <form id="auth-form" class="stack">
          <div class="field">
            <label for="a-login">Логин</label>
            <input class="input" id="a-login" placeholder="Например: erasyl или s26077790" autocomplete="username" required>
          </div>
          ${authMode === 'register' ? `
            <div class="field">
              <label for="a-name">Твоё имя</label>
              <input class="input" id="a-name" placeholder="Как тебя зовут?" required>
            </div>` : ''}
          <div class="field">
            <label for="a-pass">Пароль</label>
            <input class="input" id="a-pass" type="password" placeholder="••••••" autocomplete="current-password" required>
          </div>
          <p id="auth-err" class="small" style="color:var(--crimson-strong);font-weight:700" hidden></p>
          <button type="submit" class="btn btn-primary btn-full">${authMode === 'login' ? 'Войти' : 'Зарегистрироваться'}</button>
        </form>

        <p class="small muted" style="margin-top:16px;text-align:center">
          Админ по умолчанию: <span class="mono">erasyl</span> / <span class="mono">narxoz</span>
        </p>
      </div>
    </section>
  `;

  container.querySelectorAll('[data-amode]').forEach((b) =>
    b.addEventListener('click', () => { authMode = b.dataset.amode; renderAuth(container, onSuccess); })
  );

  container.querySelector('#auth-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await loginOrRegister({
      mode: authMode,
      login: container.querySelector('#a-login').value,
      displayName: container.querySelector('#a-name')?.value,
      password: container.querySelector('#a-pass').value,
    });
    const errEl = container.querySelector('#auth-err');
    if (res.error) {
      errEl.textContent = res.error;
      errEl.hidden = false;
      return;
    }
    document.body.classList.remove('auth-mode');
    showToast(`Привет, ${res.user.displayName}!`);
    onSuccess();
  });
}

// ══════════════════════════════════════════════════
// 1. СЕГОДНЯ (РАСПИСАНИЕ + LIVE КАРТОЧКА ПАРЫ)
// ══════════════════════════════════════════════════
let selectedDay = getTodayDayId();

function getTodayDayId() {
  const d = new Date().getDay(); // 0=вс, 1=пн..6=сб
  return d === 0 ? 1 : d;
}
function toMin(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}
function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Доброе утро';
  if (h < 18) return 'Добрый день';
  return 'Добрый вечер';
}

export function renderToday(container) {
  const user = getUser();
  const todayId = getTodayDayId();
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();

  const todayLessons = db.schedule
    .filter((l) => l.day === todayId && !l.canceled)
    .sort((a, b) => toMin(a.start) - toMin(b.start));

  // Определяем, какая пара идёт прямо сейчас или следующая сегодня
  const liveNow = todayLessons.find((l) => nowMin >= toMin(l.start) && nowMin < toMin(l.end));
  const nextUp = !liveNow ? todayLessons.find((l) => toMin(l.start) > nowMin) : null;

  const liveCardHtml = renderLiveCard(liveNow, nextUp, nowMin);
  const dayLessons = db.schedule
    .filter((l) => l.day === selectedDay)
    .sort((a, b) => toMin(a.start) - toMin(b.start));

  const upcomingTasks = getAllTasks()
    .filter((t) => !isTaskDone(t.id))
    .slice(0, 3);

  container.innerHTML = `
    <div class="view-in stack">
      <div class="between">
        <div>
          <p class="eyebrow">${DAYS.find((d) => d.id === todayId)?.name || 'Сегодня'} · ${now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</p>
          <h1>${greeting()}, ${esc(user?.displayName || 'студент')}</h1>
        </div>
        ${isAdmin() ? `<a class="btn btn-soft" href="#profile">⚙ Админка</a>` : ''}
      </div>

      ${db.banner ? `
        <div class="announce-bar" role="status">
          <span style="font-size:1.3rem">📢</span>
          <div><strong>Объявление для группы</strong>${esc(db.banner)}</div>
        </div>` : ''}

      ${liveCardHtml}

      <div>
        <div class="between" style="margin-bottom:10px">
          <h2>Расписание</h2>
          <span class="small muted">${DAYS.find((d) => d.id === selectedDay)?.name}</span>
        </div>
        <div class="day-strip" role="tablist" aria-label="Дни недели">
          ${DAYS.map((d) => {
            const cnt = db.schedule.filter((l) => l.day === d.id && !l.canceled).length;
            return `
              <button type="button" class="day-pill ${d.id === selectedDay ? 'active' : ''} ${d.id === todayId ? 'today' : ''}" data-day="${d.id}">
                <span>${d.short}</span>
                <span class="day-dots" aria-hidden="true">${'<i></i>'.repeat(Math.min(cnt, 4))}</span>
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <div class="stack" style="gap:10px">
        ${dayLessons.length ? dayLessons.map((l) => {
          const sub = getSubject(l.subjectId);
          const teacher = getTeacherById(l.teacherId);
          const isNow = l.day === todayId && !l.canceled && nowMin >= toMin(l.start) && nowMin < toMin(l.end);
          return `
            <a class="lesson-card ${l.canceled ? 'canceled' : ''}" href="#learn/${sub.id}" style="--sub-color:${sub.color}">
              <div class="lesson-time">
                <strong>${l.start}</strong>
                <span>${l.end}</span>
              </div>
              <div class="lesson-bar"></div>
              <div class="lesson-info">
                <div class="between">
                  <h3>${esc(sub.name)}</h3>
                  ${l.canceled ? '<span class="badge badge-crimson">Отмена</span>' : isNow ? '<span class="badge badge-green">● Идёт</span>' : `<span class="badge">${esc(l.type)}</span>`}
                </div>
                <div class="lesson-sub">
                  <span>📍 Ауд. ${esc(l.room)}</span>
                  ${teacher ? `<span>👤 ${esc(teacher.name)}</span>` : ''}
                  <span class="mono" style="opacity:.7">${sub.code}</span>
                </div>
              </div>
            </a>
          `;
        }).join('') : `
          <div class="card" style="text-align:center;padding:28px">
            <div style="font-size:2.4rem;margin-bottom:6px">✨</div>
            <h3>Пар нет — можно выдохнуть</h3>
            <p class="small muted" style="margin-top:4px">Или спокойно закрыть пару тем в разделе «Учёба».</p>
          </div>`}
      </div>

      <section class="stack" style="gap:10px;margin-top:6px">
        <div class="between">
          <h2>Ближайшие ДЗ</h2>
          <a class="small" style="color:var(--crimson-strong);font-weight:750" href="#tasks">Все задачи →</a>
        </div>
        ${upcomingTasks.length ? upcomingTasks.map((t) => {
          const sub = getSubject(t.subjectId);
          return `
            <a class="task-item" href="#tasks">
              <span style="font-size:1.3rem">${sub.emoji}</span>
              <div class="task-body">
                <div class="task-title">${esc(t.title)}</div>
                <div class="small muted">${esc(sub.short)}${t.due ? ` · до ${formatDue(t.due)}` : ''}${t.shared ? ' · Общее' : ''}</div>
              </div>
            </a>
          `;
        }).join('') : `<p class="small muted">Все задания отмечены как выполненные!</p>`}
      </section>
    </div>
  `;

  container.querySelectorAll('[data-day]').forEach((b) =>
    b.addEventListener('click', () => { selectedDay = Number(b.dataset.day); renderToday(container); })
  );
}

function renderLiveCard(liveNow, nextUp, nowMin) {
  if (liveNow) {
    const sub = getSubject(liveNow.subjectId);
    const teacher = getTeacherById(liveNow.teacherId);
    const total = toMin(liveNow.end) - toMin(liveNow.start);
    const passed = nowMin - toMin(liveNow.start);
    const left = Math.max(1, total - passed);
    const pct = Math.min(100, Math.max(4, Math.round((passed / total) * 100)));
    return `
      <a class="live-card" href="#learn/${sub.id}">
        <div class="live-top">
          <span class="live-pill"><span class="live-dot"></span> Сейчас идёт</span>
          <span class="mono" style="font-weight:800">осталось ${left} мин</span>
        </div>
        <h2>${esc(sub.name)}</h2>
        <div class="live-meta">
          <span>📍 Ауд. ${esc(liveNow.room)}</span>
          <span>🕒 ${liveNow.start}–${liveNow.end}</span>
          ${teacher ? `<span>👤 ${esc(teacher.name)}</span>` : ''}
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
          <span class="live-pill">Следующая пара</span>
          <span class="mono" style="font-weight:800">${waitTxt}</span>
        </div>
        <h2>${esc(sub.name)}</h2>
        <div class="live-meta">
          <span>📍 Ауд. ${esc(nextUp.room)}</span>
          <span>🕒 ${nextUp.start}–${nextUp.end}</span>
          ${teacher ? `<span>👤 ${esc(teacher.name)}</span>` : ''}
        </div>
      </a>
    `;
  }
  return `
    <div class="live-card">
      <div class="live-top">
        <span class="live-pill">На сегодня всё</span>
        <span class="mono" style="font-weight:800">Narxoz</span>
      </div>
      <h2>Пары на сегодня закончились</h2>
      <div class="live-meta"><span>Посмотри завтрашний день ниже или повтори формулы в «Учёбе».</span></div>
    </div>
  `;
}

// ══════════════════════════════════════════════════
// 2. УЧЁБА (5 ПРЕДМЕТОВ → ТЕМЫ + ФЛЕШ-КАРТОЧКИ + ПРЕПОДЫ И ОТЗЫВЫ)
// ══════════════════════════════════════════════════
let selectedTeacherBySub = {};
let topicLevelBySub = {};
let topicQueryBySub = {};
let topicTab = 'cards'; // 'cards' | 'examples' | 'flash'
let flashIdx = 0;
let flashFlipped = false;

export function renderLearn(container, subjectId, topicId) {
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
      <div>
        <p class="eyebrow">5 дисциплин семестра</p>
        <h1>Учёба и конспекты</h1>
        <p class="small muted" style="margin-top:4px">Выбери предмет: внутри темы с формулами, флеш-карточки и отзывы о преподавателях.</p>
      </div>

      <div class="subjects-grid">
        ${SUBJECTS.map((s) => {
          const topics = getTopicsForSubject(s.id);
          const teachers = getTeachersForSubject(s.id);
          const revCount = teachers.reduce((acc, tc) => acc + getReviewsForTeacher(tc.id).length, 0);
          return `
            <a class="subject-tile" href="#learn/${s.id}">
              <span class="sub-icon">${s.emoji}</span>
              <div style="flex:1;min-width:0">
                <div class="mono small muted">${s.code}</div>
                <h3 style="margin:2px 0 4px">${esc(s.name)}</h3>
                <div class="row" style="gap:6px">
                  <span class="badge badge-crimson">${topics.length} тем</span>
                  <span class="badge">${teachers.length} преп. · ${revCount} отз.</span>
                </div>
              </div>
              <span class="muted">→</span>
            </a>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function renderSubjectDetail(container, subjectId) {
  const sub = getSubject(subjectId);
  const allTopics = getTopicsForSubject(sub.id);
  const levels = [...new Set(allTopics.map((tp) => tp.level).filter(Boolean))];
  const activeLevel = topicLevelBySub[sub.id] || '';
  const query = (topicQueryBySub[sub.id] || '').trim().toLowerCase();

  const teachers = getTeachersForSubject(sub.id);
  const activeTeacherId = selectedTeacherBySub[sub.id] || teachers[0]?.id || '';
  const activeTeacher = teachers.find((t) => t.id === activeTeacherId) || teachers[0];
  const reviews = activeTeacher ? getReviewsForTeacher(activeTeacher.id) : [];
  const avg = reviews.length ? (reviews.reduce((a, r) => a + r.rating, 0) / reviews.length).toFixed(1) : '—';

  const renderTopicListHtml = () => {
    const q = (topicQueryBySub[sub.id] || '').trim().toLowerCase();
    const lv = topicLevelBySub[sub.id] || '';
    const filtered = allTopics.filter((tp) => {
      if (lv && tp.level !== lv) return false;
      if (!q) return true;
      return (tp.title + ' ' + tp.subtitle).toLowerCase().includes(q);
    });
    if (!filtered.length) {
      return '<div class="card"><p class="small muted">По этому запросу тем нет — попробуй очистить поиск.</p></div>';
    }
    return filtered.map((tp) => {
      const known = (tp.flash || []).filter((_, i) => isFlashKnown(`${tp.id}:${i}`)).length;
      const totalF = (tp.flash || []).length;
      return `
        <a class="topic-row" href="#learn/${sub.id}/${tp.id}">
          <div style="min-width:0">
            <div class="row" style="gap:6px;margin-bottom:3px">
              <span class="badge badge-crimson">${esc(tp.level)}</span>
              ${totalF ? `<span class="badge ${known === totalF ? 'badge-green' : ''}">Карточки ${known}/${totalF}</span>` : ''}
            </div>
            <h3>${esc(tp.title)}</h3>
            <p class="small muted">${esc(tp.subtitle)}</p>
          </div>
          <span class="muted" style="font-size:1.2rem">→</span>
        </a>
      `;
    }).join('');
  };

  container.innerHTML = `
    <div class="view-in stack">
      <div class="between">
        <a class="btn btn-secondary" href="#learn">← Все предметы</a>
        <span class="mono small muted">${sub.code}</span>
      </div>

      <div>
        <p class="eyebrow">${sub.emoji} Предмет</p>
        <h1>${esc(sub.name)}</h1>
      </div>

      <!-- Список тем (обучалка + фильтр Midterm 1 / Времена + быстрый поиск) -->
      <section class="stack" style="gap:10px">
        <div class="between">
          <h2>${sub.id === 'english' ? 'Правила B1 (кликай на любое)' : 'Темы и формулы'}</h2>
          <span class="small muted">${allTopics.length} тем</span>
        </div>

        <input class="input" type="search" id="topic-search" value="${esc(topicQueryBySub[sub.id] || '')}"
          placeholder="${sub.id === 'english' ? 'Поиск правила: Past Perfect, Passive, Modal…' : 'Быстрый поиск по темам…'}" autocomplete="off">

        ${levels.length > 1 ? `
          <div class="row" style="gap:6px;overflow-x:auto;flex-wrap:nowrap;padding-bottom:2px">
            <button type="button" class="btn ${!activeLevel ? 'btn-primary' : 'btn-secondary'}" style="flex:none" data-tlvl="">Все (${allTopics.length})</button>
            ${levels.map((lv) => {
              const cnt = allTopics.filter((tp) => tp.level === lv).length;
              return `<button type="button" class="btn ${activeLevel === lv ? 'btn-primary' : 'btn-secondary'}" style="flex:none" data-tlvl="${esc(lv)}">${esc(lv)} (${cnt})</button>`;
            }).join('')}
          </div>` : ''}

        <div class="stack" style="gap:10px" id="topics-list-host">${renderTopicListHtml()}</div>
      </section>

      <!-- Выпадающий список преподавателей + Отзывы -->
      <section class="card stack">
        <div class="between">
          <div>
            <p class="eyebrow">Преподаватели и отзывы</p>
            <h2>Кто ведёт предмет</h2>
          </div>
          <span class="badge badge-amber">★ ${avg}</span>
        </div>

        <div class="field">
          <label for="teacher-select">Выбери преподавателя</label>
          <select class="select" id="teacher-select">
            ${teachers.map((tc) => `
              <option value="${tc.id}" ${tc.id === activeTeacher?.id ? 'selected' : ''}>
                ${esc(tc.name)} — ${esc(tc.role)}
              </option>
            `).join('')}
          </select>
        </div>

        ${activeTeacher ? `
          <div class="between" style="padding:10px 12px;border-radius:var(--r-sm);background:var(--surface-2)">
            <div>
              <strong>${esc(activeTeacher.name)}</strong>
              <div class="small muted">${esc(activeTeacher.role)} · ${esc(activeTeacher.room)}</div>
            </div>
            <button type="button" class="btn btn-primary" id="open-review-btn">+ Отзыв</button>
          </div>

          <div class="stack" style="gap:10px">
            ${reviews.length ? reviews.map((rv) => `
              <div class="review-item">
                <div class="between">
                  <span style="color:var(--amber);font-weight:800">${'★'.repeat(rv.rating)}${'☆'.repeat(5 - rv.rating)}</span>
                  <div class="row" style="gap:6px">
                    <span class="small muted">${new Date(rv.createdAt).toLocaleDateString('ru-RU')}</span>
                    ${isAdmin() ? `<span class="badge badge-crimson">👤 ${esc(rv.authorLogin)}</span><button type="button" class="small" style="color:var(--crimson-strong);font-weight:800;min-height:48px;padding:0 6px" data-del-rev="${rv.id}">Удалить</button>` : '<span class="badge">Анонимно</span>'}
                  </div>
                </div>
                <p>${esc(rv.text)}</p>
              </div>
            `).join('') : '<p class="small muted">Пока нет отзывов — будь первым, это анонимно для одногруппников!</p>'}
          </div>
        ` : ''}
      </section>
    </div>
  `;

  container.querySelector('#topic-search')?.addEventListener('input', (e) => {
    topicQueryBySub[sub.id] = e.target.value;
    const host = container.querySelector('#topics-list-host');
    if (host) host.innerHTML = renderTopicListHtml();
  });

  container.querySelectorAll('[data-tlvl]').forEach((b) =>
    b.addEventListener('click', () => {
      topicLevelBySub[sub.id] = b.dataset.tlvl;
      renderSubjectDetail(container, subjectId);
    })
  );

  container.querySelector('#teacher-select')?.addEventListener('change', (e) => {
    selectedTeacherBySub[sub.id] = e.target.value;
    renderSubjectDetail(container, subjectId);
  });

  container.querySelectorAll('[data-del-rev]').forEach((b) =>
    b.addEventListener('click', async () => {
      await deleteReview(b.dataset.delRev);
      showToast('Отзыв удалён');
      renderSubjectDetail(container, subjectId);
    })
  );

  container.querySelector('#open-review-btn')?.addEventListener('click', () => {
    if (!activeTeacher) return;
    let pickRating = 5;
    openSheet(`Отзыв: ${activeTeacher.name}`, `
      <form id="rev-form" class="stack">
        <p class="small muted">Для остальных студентов отзыв публикуется <strong>анонимно</strong>.</p>
        <div class="field">
          <label>Оценка</label>
          <div class="stars-row" id="rev-stars">
            ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="star-pick ${n <= 5 ? 'on' : ''}" data-rstar="${n}">★</button>`).join('')}
          </div>
        </div>
        <div class="field">
          <label for="rev-text">Как объясняет, на что обращает внимание на экзамене?</label>
          <textarea class="textarea" id="rev-text" placeholder="Честно и по делу..." required></textarea>
        </div>
        <button type="submit" class="btn btn-primary btn-full">Опубликовать отзыв</button>
      </form>
    `, (sh) => {
      sh.querySelectorAll('[data-rstar]').forEach((b) =>
        b.addEventListener('click', () => {
          pickRating = Number(b.dataset.rstar);
          sh.querySelectorAll('[data-rstar]').forEach((x) => x.classList.toggle('on', Number(x.dataset.rstar) <= pickRating));
        })
      );
      sh.querySelector('#rev-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const txt = sh.querySelector('#rev-text').value.trim();
        if (!txt) return;
        await addReview({ teacherId: activeTeacher.id, rating: pickRating, text: txt });
        closeSheet();
        showToast('Отзыв добавлен!');
        renderSubjectDetail(container, subjectId);
      });
    });
  });
}

function renderTopicDetail(container, subjectId, topicId) {
  const sub = getSubject(subjectId);
  const tp = getTopicById(topicId);
  if (!tp) { renderSubjectDetail(container, subjectId); return; }

  const flashList = tp.flash || [];
  if (flashIdx >= flashList.length) flashIdx = 0;

  let bodyHtml = '';
  if (topicTab === 'cards') {
    bodyHtml = `
      <div class="stack">
        ${(tp.cards || []).map((c) => `
          <article class="formula-card">
            <h3>${esc(c.title)}</h3>
            <div class="formula-box">${esc(c.formula)}</div>
            ${c.note ? `<p class="small muted">${esc(c.note)}</p>` : ''}
          </article>
        `).join('')}
      </div>
    `;
  } else if (topicTab === 'examples') {
    bodyHtml = (tp.examples || []).length ? `
      <div class="stack">
        ${tp.examples.map((ex) => `
          <article class="card">
            <h3 style="margin-bottom:6px">${esc(ex.title)}</h3>
            <p class="mono small" style="color:var(--crimson-strong);font-weight:700">${esc(ex.task)}</p>
            <ol class="example-steps">${ex.steps.map((st) => `<li>${esc(st)}</li>`).join('')}</ol>
            <div class="answer-pill">Ответ: ${esc(ex.answer)}</div>
          </article>
        `).join('')}
      </div>
    ` : '<div class="card"><p class="muted">Для этой темы пока добавлены только формулы.</p></div>';
  } else {
    if (!flashList.length) {
      bodyHtml = '<div class="card"><p class="muted">Флеш-карточки для этой темы скоро появятся.</p></div>';
    } else {
      const cur = flashList[flashIdx];
      const knownCount = flashList.filter((_, i) => isFlashKnown(`${tp.id}:${i}`)).length;
      const isKnown = isFlashKnown(`${tp.id}:${flashIdx}`);
      bodyHtml = `
        <div class="stack">
          <div class="between">
            <span class="small muted">Карточка ${flashIdx + 1} из ${flashList.length}</span>
            <span class="badge badge-green">Знаю: ${knownCount}/${flashList.length}</span>
          </div>

          <div class="flash-wrap">
            <div class="flash-card ${flashFlipped ? 'flipped' : ''}" id="flash-card" role="button" tabindex="0" aria-label="Нажми, чтобы перевернуть карточку">
              <div class="flash-face">
                <span class="badge">Вопрос · нажми чтобы перевернуть</span>
                <p>${esc(cur.q)}</p>
                ${isKnown ? '<span class="badge badge-green">✓ Уже знаешь</span>' : ''}
              </div>
              <div class="flash-face flash-back">
                <span class="badge badge-crimson">Ответ</span>
                <p>${esc(cur.a)}</p>
              </div>
            </div>
          </div>

          <div class="row">
            <button type="button" class="btn btn-secondary" style="flex:1" id="fl-repeat">↺ Повторить</button>
            <button type="button" class="btn btn-primary" style="flex:1" id="fl-know">✓ Знаю</button>
          </div>
        </div>
      `;
    }
  }

  const allSubTopics = getTopicsForSubject(sub.id);
  const curIdx = allSubTopics.findIndex((x) => x.id === tp.id);
  const prevTopic = curIdx > 0 ? allSubTopics[curIdx - 1] : null;
  const nextTopic = curIdx >= 0 && curIdx < allSubTopics.length - 1 ? allSubTopics[curIdx + 1] : null;

  container.innerHTML = `
    <div class="view-in stack">
      <div class="between">
        <a class="btn btn-secondary" href="#learn/${sub.id}">← ${esc(sub.short)}</a>
        <span class="badge badge-crimson">${esc(tp.level)}</span>
      </div>
      <div>
        <h1>${esc(tp.title)}</h1>
        <p class="small muted" style="margin-top:4px">${esc(tp.subtitle)}</p>
      </div>

      <div class="seg" role="tablist">
        <button type="button" class="${topicTab === 'cards' ? 'active' : ''}" data-ttab="cards">Формулы</button>
        <button type="button" class="${topicTab === 'examples' ? 'active' : ''}" data-ttab="examples">Примеры</button>
        <button type="button" class="${topicTab === 'flash' ? 'active' : ''}" data-ttab="flash">Карточки (${flashList.length})</button>
      </div>

      ${bodyHtml}

      ${(prevTopic || nextTopic) ? `
        <div class="between" style="margin-top:8px;padding-top:12px;border-top:1px solid var(--line)">
          ${prevTopic ? `<a class="btn btn-secondary" href="#learn/${sub.id}/${prevTopic.id}">← Предыдущая</a>` : '<span></span>'}
          ${nextTopic ? `<a class="btn btn-primary" href="#learn/${sub.id}/${nextTopic.id}">Следующая →</a>` : ''}
        </div>` : ''}
    </div>
  `;

  container.querySelectorAll('[data-ttab]').forEach((b) =>
    b.addEventListener('click', () => {
      topicTab = b.dataset.ttab;
      flashFlipped = false;
      renderTopicDetail(container, subjectId, topicId);
    })
  );

  const flipEl = container.querySelector('#flash-card');
  flipEl?.addEventListener('click', () => {
    flashFlipped = !flashFlipped;
    flipEl.classList.toggle('flipped', flashFlipped);
  });

  container.querySelector('#fl-repeat')?.addEventListener('click', () => {
    markFlashCard(`${tp.id}:${flashIdx}`, false);
    flashIdx = (flashIdx + 1) % flashList.length;
    flashFlipped = false;
    renderTopicDetail(container, subjectId, topicId);
  });
  container.querySelector('#fl-know')?.addEventListener('click', () => {
    markFlashCard(`${tp.id}:${flashIdx}`, true);
    flashIdx = (flashIdx + 1) % flashList.length;
    flashFlipped = false;
    renderTopicDetail(container, subjectId, topicId);
  });
}

// ══════════════════════════════════════════════════
// 3. ДЗ И ЗАМЕТКИ
// ══════════════════════════════════════════════════
let taskFilterSub = '';
export function renderTasks(container) {
  const all = getAllTasks().filter((t) => !taskFilterSub || t.subjectId === taskFilterSub);
  const open = all.filter((t) => !isTaskDone(t.id));
  const done = all.filter((t) => isTaskDone(t.id));

  container.innerHTML = `
    <div class="view-in stack">
      <div class="between">
        <div>
          <p class="eyebrow">Домашка и заметки</p>
          <h1>Задачи (${open.length})</h1>
        </div>
        <button type="button" class="btn btn-primary" id="add-task-btn">+ Заметка</button>
      </div>

      <div class="row" style="gap:6px;overflow-x:auto;flex-wrap:nowrap;padding-bottom:4px">
        <button type="button" class="btn ${!taskFilterSub ? 'btn-soft' : 'btn-secondary'}" style="flex:none" data-tf="">Все</button>
        ${SUBJECTS.map((s) => `
          <button type="button" class="btn ${taskFilterSub === s.id ? 'btn-soft' : 'btn-secondary'}" style="flex:none" data-tf="${s.id}">${s.emoji} ${esc(s.short)}</button>
        `).join('')}
      </div>

      <div class="stack" style="gap:10px">
        ${open.length ? open.map(renderTaskRow).join('') : `
          <div class="card" style="text-align:center;padding:28px">
            <div style="font-size:2.2rem;margin-bottom:6px">🎉</div>
            <h3>Никаких хвостов</h3>
            <p class="small muted">Нажми «+ Заметка», чтобы записать ДЗ или идею к паре.</p>
          </div>`}
      </div>

      ${done.length ? `
        <div class="stack" style="gap:10px;margin-top:8px">
          <p class="small muted" style="font-weight:750">Выполнено (${done.length})</p>
          ${done.map(renderTaskRow).join('')}
        </div>` : ''}
    </div>
  `;

  container.querySelectorAll('[data-tf]').forEach((b) =>
    b.addEventListener('click', () => { taskFilterSub = b.dataset.tf; renderTasks(container); })
  );
  container.querySelectorAll('[data-tcheck]').forEach((cb) =>
    cb.addEventListener('change', () => { toggleTaskDone(cb.dataset.tcheck); renderTasks(container); })
  );
  container.querySelectorAll('[data-tdel]').forEach((b) =>
    b.addEventListener('click', async () => {
      await deleteTask(b.dataset.tdel, b.dataset.tshared === '1');
      showToast('Удалено');
      renderTasks(container);
    })
  );

  container.querySelector('#add-task-btn')?.addEventListener('click', () => {
    openSheet('Новая заметка / ДЗ', `
      <form id="task-form" class="stack">
        <div class="field">
          <label for="t-sub">Предмет</label>
          <select class="select" id="t-sub">
            ${SUBJECTS.map((s) => `<option value="${s.id}" ${s.id === taskFilterSub ? 'selected' : ''}>${s.emoji} ${esc(s.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="t-title">Что нужно сделать?</label>
          <input class="input" id="t-title" placeholder="Например: Сдать Kuis 12 или эссе по этике" required>
        </div>
        <div class="field">
          <label for="t-note">Заметка / подробности (необязательно)</label>
          <textarea class="textarea" id="t-note" placeholder="Страницы, ссылки, требования препода..."></textarea>
        </div>
        <div class="field">
          <label for="t-due">Дедлайн (необязательно)</label>
          <input class="input" id="t-due" type="date">
        </div>
        ${isAdmin() ? `
          <label class="row" style="min-height:48px;cursor:pointer">
            <input type="checkbox" id="t-shared" style="width:22px;height:22px;accent-color:var(--crimson)" checked>
            <strong>Общее ДЗ для всей группы (от админа)</strong>
          </label>` : ''}
        <button type="submit" class="btn btn-primary btn-full">Сохранить</button>
      </form>
    `, (sh) => {
      sh.querySelector('#task-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        await addTask({
          subjectId: sh.querySelector('#t-sub').value,
          title: sh.querySelector('#t-title').value,
          note: sh.querySelector('#t-note').value,
          due: sh.querySelector('#t-due').value,
          shared: sh.querySelector('#t-shared')?.checked,
        });
        closeSheet();
        showToast('Сохранено!');
        renderTasks(container);
      });
    });
  });
}

function renderTaskRow(t) {
  const sub = getSubject(t.subjectId);
  const done = isTaskDone(t.id);
  const canDel = !t.shared || isAdmin();
  return `
    <div class="task-item ${done ? 'done' : ''}">
      <input type="checkbox" data-tcheck="${t.id}" ${done ? 'checked' : ''} aria-label="Отметить выполненным">
      <div class="task-body">
        <div class="task-title">${esc(t.title)}</div>
        ${t.note ? `<p class="small muted" style="margin-bottom:6px">${esc(t.note)}</p>` : ''}
        <div class="row" style="gap:6px">
          <span class="badge">${sub.emoji} ${esc(sub.short)}</span>
          ${t.shared ? '<span class="badge badge-crimson">Общее</span>' : '<span class="badge">Личное</span>'}
          ${t.due ? `<span class="badge badge-amber">📅 ${formatDue(t.due)}</span>` : ''}
        </div>
      </div>
      ${canDel ? `<button type="button" class="btn btn-icon btn-ghost" data-tdel="${t.id}" data-tshared="${t.shared ? '1' : '0'}" aria-label="Удалить">✕</button>` : ''}
    </div>
  `;
}

function formatDue(iso) {
  try {
    const d = new Date(iso + 'T00:00:00');
    const diff = Math.ceil((d - new Date().setHours(0, 0, 0, 0)) / 86400000);
    const label = d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
    if (diff === 0) return `${label} (сегодня!)`;
    if (diff === 1) return `${label} (завтра)`;
    if (diff > 1 && diff <= 7) return `${label} (через ${diff} дн.)`;
    return label;
  } catch { return iso; }
}

// ══════════════════════════════════════════════════
// 4. ПРОФИЛЬ И АДМИН-ПАНЕЛЬ (ЛОГИНЫ, РАСПИСАНИЕ, ТЕМЫ, МОДЕРАЦИЯ)
// ══════════════════════════════════════════════════
let adminTab = 'users'; // 'users' | 'schedule' | 'content' | 'reviews'

export function renderProfile(container, onLogout, onToggleTheme) {
  const user = getUser();
  const cloud = isCloudEnabled();
  const curTheme = document.documentElement.dataset.theme;

  container.innerHTML = `
    <div class="view-in stack">
      <h1>Профиль</h1>

      <section class="card between">
        <div>
          <div class="row" style="gap:8px;margin-bottom:4px">
            <h2>${esc(user?.displayName || '')}</h2>
            ${isAdmin() ? '<span class="badge badge-crimson">Администратор</span>' : '<span class="badge">Студент</span>'}
          </div>
          <p class="small muted mono">@${esc(user?.login || '')} · входов: ${user?.loginCount || 1}</p>
        </div>
        <button type="button" class="btn btn-danger" id="logout-btn">Выйти</button>
      </section>

      <section class="card stack" style="gap:12px">
        <div class="between">
          <div>
            <strong>Оформление</strong>
            <div class="small muted">${curTheme === 'dark' ? 'Тёмная тема' : 'Фирменная Narxoz (красно-белая)'}</div>
          </div>
          <button type="button" class="btn btn-secondary" id="prof-theme">${curTheme === 'dark' ? '☀️ Светлая' : '🌙 Тёмная'}</button>
        </div>
        <div class="between" style="padding-top:12px;border-top:1px solid var(--line)">
          <div>
            <strong>Синхронизация группы</strong>
            <div class="small muted">${cloud ? 'Облако Supabase подключено (живые логины и отзывы)' : 'Локальный режим — для общей базы вставь 2 ключа в js/config.js'}</div>
          </div>
          <span class="badge ${cloud ? 'badge-green' : 'badge-amber'}">${cloud ? '● Онлайн' : 'Локально'}</span>
        </div>
      </section>

      ${isAdmin() ? renderAdminPanel() : ''}
    </div>
  `;

  container.querySelector('#logout-btn')?.addEventListener('click', () => { logout(); onLogout(); });
  container.querySelector('#prof-theme')?.addEventListener('click', () => { onToggleTheme(); renderProfile(container, onLogout, onToggleTheme); });

  if (isAdmin()) bindAdminEvents(container, onLogout, onToggleTheme);
}

function renderAdminPanel() {
  let body = '';
  if (adminTab === 'users') {
    const sorted = [...db.users].sort((a, b) => (b.lastLoginAt || 0) - (a.lastLoginAt || 0));
    body = `
      <div class="between">
        <p class="small muted">Все, кто заходил в приложение (${sorted.length})</p>
        ${isCloudEnabled() ? '<button type="button" class="btn btn-ghost" id="adm-refresh">↻ Обновить</button>' : ''}
      </div>
      <div class="stack" style="gap:8px">
        ${sorted.map((u) => `
          <div class="user-row">
            <div>
              <strong>${esc(u.displayName)}</strong>
              <span class="mono small muted"> @${esc(u.login)}</span>
              ${u.role === 'admin' ? '<span class="badge badge-crimson" style="margin-left:6px">admin</span>' : ''}
              <div class="small muted">Последний вход: ${new Date(u.lastLoginAt).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</div>
            </div>
            <span class="badge">${u.loginCount || 1}×</span>
          </div>
        `).join('')}
      </div>
    `;
  } else if (adminTab === 'schedule') {
    body = `
      <form id="adm-banner-form" class="stack" style="gap:8px;padding-bottom:14px;border-bottom:1px solid var(--line)">
        <div class="field">
          <label for="adm-banner">Срочный баннер на главную (пусто — скрыть)</label>
          <input class="input" id="adm-banner" value="${esc(db.banner)}" placeholder="Например: Завтра линейная алгебра в 305 ауд.">
        </div>
        <button type="submit" class="btn btn-soft">Сохранить баннер</button>
      </form>
      <p class="small muted" style="margin-top:4px">Быстрое изменение аудитории или отмена пары:</p>
      <div class="stack" style="gap:8px">
        ${db.schedule.map((l) => {
          const sub = getSubject(l.subjectId);
          const dayName = DAYS.find((d) => d.id === l.day)?.short || '';
          return `
            <div class="user-row" style="flex-wrap:wrap">
              <div style="flex:1;min-width:160px">
                <strong>${dayName} ${l.start} · ${esc(sub.short)}</strong>
                <div class="small muted">Ауд. ${esc(l.room)}${l.canceled ? ' · ОТМЕНЕНА' : ''}</div>
              </div>
              <div class="row" style="gap:6px">
                <button type="button" class="btn btn-secondary" data-edit-room="${l.id}">Ауд.</button>
                <button type="button" class="btn ${l.canceled ? 'btn-soft' : 'btn-ghost'}" data-toggle-cancel="${l.id}">${l.canceled ? 'Вернуть' : 'Отмена'}</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  } else if (adminTab === 'content') {
    body = `
      <form id="adm-topic-form" class="stack" style="gap:10px;padding-bottom:16px;border-bottom:1px solid var(--line)">
        <h3>Добавить новую тему в обучалку</h3>
        <select class="select" id="at-sub">
          ${SUBJECTS.map((s) => `<option value="${s.id}">${s.emoji} ${esc(s.name)}</option>`).join('')}
        </select>
        <input class="input" id="at-title" placeholder="Название темы (например: Собственные векторы)" required>
        <input class="input" id="at-subtitle" placeholder="Короткое описание">
        <textarea class="textarea" id="at-formula" placeholder="Главная формула или правило..." required></textarea>
        <input class="input" id="at-note" placeholder="Пояснение простыми словами">
        <input class="input" id="at-q" placeholder="Флеш-карточка: вопрос (необязательно)">
        <input class="input" id="at-a" placeholder="Флеш-карточка: ответ">
        <button type="submit" class="btn btn-primary">Добавить тему</button>
      </form>

      <form id="adm-teacher-form" class="stack" style="gap:10px;margin-top:6px">
        <h3>Добавить преподавателя в список</h3>
        <select class="select" id="atc-sub">
          ${SUBJECTS.map((s) => `<option value="${s.id}">${s.emoji} ${esc(s.name)}</option>`).join('')}
        </select>
        <input class="input" id="atc-name" placeholder="ФИО преподавателя" required>
        <input class="input" id="atc-role" placeholder="Роль (Лектор / Практик)">
        <input class="input" id="atc-room" placeholder="Кабинет / корпус">
        <button type="submit" class="btn btn-soft">Добавить преподавателя</button>
      </form>
    `;
  } else {
    body = `
      <p class="small muted">Все отзывы студентов — здесь видны реальные логины авторов:</p>
      <div class="stack" style="gap:8px">
        ${db.reviews.length ? db.reviews.map((rv) => {
          const tc = getTeacherById(rv.teacherId);
          return `
            <div class="review-item">
              <div class="between">
                <strong>${esc(tc?.name || rv.teacherId)} · ${'★'.repeat(rv.rating)}</strong>
                <span class="badge badge-crimson">👤 @${esc(rv.authorLogin)}</span>
              </div>
              <p class="small">${esc(rv.text)}</p>
              <div><button type="button" class="btn btn-danger" data-adm-delrev="${rv.id}">Удалить отзыв</button></div>
            </div>
          `;
        }).join('') : '<p class="small muted">Отзывов пока нет.</p>'}
      </div>
    `;
  }

  return `
    <section class="card stack">
      <div>
        <p class="eyebrow">Только для тебя</p>
        <h2>Админ-панель</h2>
      </div>
      <div class="row" style="gap:6px">
        ${[['users', '👤 Логины'], ['schedule', '📅 Пары'], ['content', '📚 Темы'], ['reviews', '💬 Отзывы']].map(([k, l]) => `
          <button type="button" class="btn ${adminTab === k ? 'btn-primary' : 'btn-ghost'}" style="flex:1;min-width:110px" data-admtab="${k}">${l}</button>
        `).join('')}
      </div>
      ${body}
    </section>
  `;
}

function bindAdminEvents(container, onLogout, onToggleTheme) {
  container.querySelectorAll('[data-admtab]').forEach((b) =>
    b.addEventListener('click', () => { adminTab = b.dataset.admtab; renderProfile(container, onLogout, onToggleTheme); })
  );
  container.querySelector('#adm-refresh')?.addEventListener('click', async () => {
    await syncFromCloud().catch(() => {});
    showToast('Данные обновлены');
    renderProfile(container, onLogout, onToggleTheme);
  });
  container.querySelector('#adm-banner-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await setBanner(container.querySelector('#adm-banner').value);
    showToast('Баннер обновлён');
  });
  container.querySelectorAll('[data-toggle-cancel]').forEach((b) =>
    b.addEventListener('click', async () => {
      const l = db.schedule.find((x) => x.id === b.dataset.toggleCancel);
      if (!l) return;
      await updateLesson(l.id, { canceled: !l.canceled });
      showToast(l.canceled ? 'Пара отменена' : 'Пара возвращена');
      renderProfile(container, onLogout, onToggleTheme);
    })
  );
  container.querySelectorAll('[data-edit-room]').forEach((b) =>
    b.addEventListener('click', () => {
      const l = db.schedule.find((x) => x.id === b.dataset.editRoom);
      if (!l) return;
      openSheet('Изменить аудиторию / время', `
        <form id="ed-lesson-form" class="stack">
          <div class="field"><label for="el-room">Аудитория</label><input class="input" id="el-room" value="${esc(l.room)}" required></div>
          <div class="row">
            <div class="field" style="flex:1"><label for="el-start">Начало</label><input class="input" id="el-start" value="${esc(l.start)}" required></div>
            <div class="field" style="flex:1"><label for="el-end">Конец</label><input class="input" id="el-end" value="${esc(l.end)}" required></div>
          </div>
          <button type="submit" class="btn btn-primary btn-full">Сохранить</button>
        </form>
      `, (sh) => {
        sh.querySelector('#ed-lesson-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          await updateLesson(l.id, {
            room: sh.querySelector('#el-room').value.trim(),
            start: sh.querySelector('#el-start').value.trim(),
            end: sh.querySelector('#el-end').value.trim(),
          });
          closeSheet();
          showToast('Расписание обновлено');
          renderProfile(container, onLogout, onToggleTheme);
        });
      });
    })
  );
  container.querySelector('#adm-topic-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await addCustomTopic({
      subjectId: container.querySelector('#at-sub').value,
      title: container.querySelector('#at-title').value,
      subtitle: container.querySelector('#at-subtitle').value,
      formula: container.querySelector('#at-formula').value,
      note: container.querySelector('#at-note').value,
      q: container.querySelector('#at-q').value,
      a: container.querySelector('#at-a').value,
    });
    showToast('Новая тема добавлена в «Учёбу»!');
    renderProfile(container, onLogout, onToggleTheme);
  });
  container.querySelector('#adm-teacher-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await addTeacher({
      subjectId: container.querySelector('#atc-sub').value,
      name: container.querySelector('#atc-name').value,
      role: container.querySelector('#atc-role').value,
      room: container.querySelector('#atc-room').value,
    });
    showToast('Преподаватель добавлен!');
    renderProfile(container, onLogout, onToggleTheme);
  });
  container.querySelectorAll('[data-adm-delrev]').forEach((b) =>
    b.addEventListener('click', async () => {
      await deleteReview(b.dataset.admDelrev);
      showToast('Отзыв удалён');
      renderProfile(container, onLogout, onToggleTheme);
    })
  );
}
