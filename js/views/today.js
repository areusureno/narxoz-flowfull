// Вкладка «Сегодня» (Narxoz Flow 4.1):
// - Сохраняет фирменный дизайн расписания и Bento-сетки
// - Тепловая карта нагрузки на 7 дней (Burnout Meter: пары DU + дедлайны Canvas)
// - «Пульс Нархоза» (анонимный 1-клик опрос дня с живыми процентами в Supabase) прямо под Расписанием
// - 1-клик экспорт пар + горящих ДЗ на экран блокировки iPhone / Mac (.ics)
// - Горящие ДЗ Canvas строго по дате сдачи + принудительная кнопка 🔄 + двойной блок оценок
import { DAYS } from '../../data/schedule.js';
import { CONFIG } from '../config.js';
import {
  db, getSchedule, getAllTasks, isTaskDone, toggleTaskDone,
  computeSemesterGPA, upsertPersonalLesson, deletePersonalLesson,
  getFreshAccessToken, isAuthenticated, isAdmin, matchSubjectByName, addManualCourse,
  getOrCreateCalendarToken, computeAcademicCalendar,
} from '../db.js';
import { getCourses, getCourseById, getCourseMetrics } from '../courses.js';
import { isCanvasConnected, refreshCanvasSync, openCanvasConnectSheet, formatRelativeSync } from '../connectors/canvas.js';
import { openDuConnectSheet } from '../connectors/du.js';
import { generateLockScreenICS, downloadTextFile } from '../ics.js';
import { explainHomeworkAI } from '../ai.js';
import { icon } from '../icons.js';
import { t, getLang } from '../i18n.js';
import {
  esc, formatDue, isBurningTask, showToast, openSheet,
  renderRingSVG, renderHintBox,
} from '../ui.js';
import { openGradesDrawer, updateTopGradesBadge } from '../widgets/grades-drawer.js';
import { isTelegram, openExternalLink, haptic } from '../telegram.js';

const LS_VOTER = 'nf4_poll_voter_id';
const LS_POLL_CACHE = 'nf4_poll_cache_v1';

let selectedDay = (() => {
  const d = new Date().getDay();
  return d === 0 ? 1 : d;
})();

function getVoterKey() {
  if (db.session?.user?.id) return `u:${db.session.user.id}`;
  try {
    let id = localStorage.getItem(LS_VOTER);
    if (!id) {
      id = `d:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(LS_VOTER, id);
    }
    return id;
  } catch {
    return 'd:anon';
  }
}

async function sbPollRest(path, { method = 'GET', body, prefer } = {}) {
  const tok = await getFreshAccessToken();
  const headers = {
    apikey: CONFIG.SUPABASE_ANON_KEY,
    Authorization: `Bearer ${tok || CONFIG.SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
  };
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) return null;
  if (res.status === 204) return true;
  return res.json().catch(() => null);
}

let todayRenderSeq = 0;

function readCachedPoll() {
  try {
    const raw = localStorage.getItem(LS_POLL_CACHE);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.id && parsed.id !== 'poll-default-1') return parsed;
    }
  } catch {}
  return {
    id: 'poll-default-1',
    question: t('poll.defaultQ'),
    options: [t('poll.opt1'), t('poll.opt2'), t('poll.opt3'), t('poll.opt4')],
    counts: [0, 0, 0, 0],
    myVote: -1,
  };
}

function writeCachedPoll(p) {
  try { localStorage.setItem(LS_POLL_CACHE, JSON.stringify(p)); } catch {}
}

async function fetchActivePoll() {
  const fallback = readCachedPoll();
  const polls = await sbPollRest('nf4_polls?active=eq.true&order=created_at.desc&limit=1').catch(() => null);
  const poll = Array.isArray(polls) && polls[0] ? polls[0] : null;
  if (!poll) return fallback;
  const opts = Array.isArray(poll.options) ? poll.options.map(String) : fallback.options;
  const votes = await sbPollRest(`nf4_poll_votes?poll_id=eq.${encodeURIComponent(poll.id)}&select=voter_key,option_idx`).catch(() => null);
  const counts = opts.map(() => 0);
  let myVote = fallback.id === poll.id ? fallback.myVote : -1;
  const me = getVoterKey();
  if (Array.isArray(votes)) {
    for (const v of votes) {
      const idx = Number(v.option_idx);
      if (idx >= 0 && idx < counts.length) counts[idx]++;
      if (v.voter_key === me) myVote = idx;
    }
  }
  const merged = { id: poll.id, question: poll.question, options: opts, counts, myVote };
  writeCachedPoll(merged);
  return merged;
}

function openCreatePollSheet(onCreated) {
  openSheet('🔥 Новый опрос дня (Пульс Нархоза)', `
    <form class="stack" id="np-form">
      <div class="field">
        <label>Вопрос студентам Нархоза</label>
        <input class="input" name="question" required placeholder="Например: У кого тоже не грузится DU сегодня?">
      </div>
      <div class="field">
        <label>Варианты ответа (каждый с новой строки, 2–5 шт.)</label>
        <textarea class="input" name="options" rows="4" required placeholder="Да, вообще лежит 💀&#10;Еле-еле грузит 🐢&#10;У меня всё летает 🚀"></textarea>
      </div>
      <button type="submit" class="btn btn-primary btn-full">Опубликовать на главный экран</button>
    </form>
  `, (box, close) => {
    box.querySelector('#np-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const question = String(fd.get('question') || '').trim();
      const options = String(fd.get('options') || '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 5);
      if (options.length < 2) { showToast('Нужно минимум 2 варианта ответа', 'error'); return; }
      const newPoll = {
        id: `poll-${Date.now()}`,
        question,
        options,
        active: true,
        created_by: db.session?.user?.id || null,
      };
      if (isAuthenticated()) {
        await sbPollRest('nf4_polls', { method: 'POST', body: newPoll }).catch(() => {});
      }
      writeCachedPoll({ id: newPoll.id, question, options, counts: options.map(() => 0), myVote: -1 });
      close();
      showToast('Опрос дня обновлён!', 'success');
      if (onCreated) onCreated();
    });
  });
}

export function openLockScreenExportSheet() {
  const sched = getSchedule().filter((l) => !l.canceled);
  const openTasks = getAllTasks().filter((tk) => !isTaskDone(tk.id) && tk.due);
  const exams = Array.isArray(db.personal.exams) ? db.personal.exams.filter((e) => e.date) : [];
  const authed = isAuthenticated();

  openSheet('🍏 Живой календарь iPhone / Mac / Google', `
    <div class="stack">
      <div class="card card-flat stack-xs" style="padding:14px;background:var(--surface-2)">
        <strong>Что синхронизируется в твой календарь:</strong>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:4px">
          <span class="badge badge-soft mono">📅 Пар в неделю: ${sched.length}</span>
          <span class="badge badge-crimson mono">🔥 Открытых ДЗ: ${openTasks.length}</span>
          <span class="badge badge-amber mono">🎓 Экзаменов: ${exams.length}</span>
        </div>
        <p class="xs muted" style="margin-top:6px">Алерты: за 15 мин до пары, за 3 ч до ДЗ и за 1 день до экзамена.</p>
      </div>

      <!-- Живая авто-подписка WebCal (обновляется сама!) -->
      <div class="card card-flat stack-sm" style="padding:14px;border-color:var(--crimson-border)" id="wc-live-box">
        <div class="row-between" style="flex-wrap:wrap;gap:6px">
          <strong class="sm">⚡ Живая авто-подписка (рекомендуем)</strong>
          <span class="badge badge-green">Авто-обновление</span>
        </div>
        <p class="xs muted">Подписываешься 1 раз — все новые дедлайны Canvas и изменения пар обновляются сами на экране блокировки iPhone и Apple Watch!</p>
        ${authed
          ? `<div class="xs muted center" style="padding:8px 0" id="wc-status">Загружаем персональную WebCal-ссылку…</div>`
          : `<div class="nf-hint">Войди в облачный аккаунт Narxoz Flow, чтобы получить живую авто-обновляемую ссылку (или скачай разовый <code>.ics</code> файл ниже).</div>`}
      </div>

      <div class="row" style="gap:8px">
        <button type="button" class="btn btn-soft btn-full" id="ics-dl-now">
          ${icon('download', 15)} Скачать разовый .ics файл
        </button>
      </div>

      <div class="card card-flat stack-xs" style="padding:13px;background:var(--surface-2)">
        <strong class="sm">Как вывести на экран блокировки iPhone (15 сек):</strong>
        <ol class="exam-q-list xs">
          <li>Нажми <strong>«Подписаться в Apple Calendar»</strong> (iPhone/Mac) — подтверди подписку в 1 тап.</li>
          <li>Для <strong>Google Calendar</strong> скопируй HTTPS-ссылку → Другие календари (+) → Добавить по URL.</li>
          <li>Зажми экран блокировки iPhone → <strong>Настроить → Добавить виджет «Календарь»</strong> — ближайшая пара и дедлайн всегда перед глазами!</li>
        </ol>
      </div>
    </div>
  `, async (box, close) => {
    box.querySelector('#ics-dl-now')?.addEventListener('click', () => {
      haptic('success');
      const ics = generateLockScreenICS({ schedule: sched, tasks: openTasks, exams, getCourseById });
      downloadTextFile('narxoz-flow-calendar.ics', ics);
      showToast('Файл календаря скачан — открой его, чтобы добавить в Apple Calendar!', 'success');
      close();
    });

    if (!authed) return;
    const hostBox = box.querySelector('#wc-live-box');
    const renderFeedControls = async (rotate = false) => {
      try {
        const tok = await getOrCreateCalendarToken(rotate);
        const isProdHost = window.location.hostname.endsWith('.vercel.app');
        const httpsUrl = isProdHost
          ? `${window.location.origin}/api/cal?token=${encodeURIComponent(tok)}`
          : `https://narxoz-flow.vercel.app/api/cal?token=${encodeURIComponent(tok)}`;
        const webcalUrl = httpsUrl.replace(/^https?:\/\//i, 'webcal://');
        const inTg = isTelegram();

        const statusEl = hostBox.querySelector('#wc-status');
        if (statusEl) {
          statusEl.outerHTML = `
            <div class="stack-xs" id="wc-status">
              ${inTg
                ? `<button type="button" class="btn btn-primary btn-full" id="wc-open-ext">🍏 Открыть подписку в Safari (iPhone / Mac)</button>`
                : `<a class="btn btn-primary btn-full" href="${esc(webcalUrl)}">🍏 Подписаться в Apple Calendar (iPhone / Mac)</a>`}
              <div class="row" style="gap:6px">
                <button type="button" class="btn btn-xs btn-soft" id="wc-copy" style="flex:1">${icon('copy', 13)} Копировать URL (Google Calendar)</button>
                <button type="button" class="btn btn-xs btn-ghost" id="wc-rotate" title="Перевыпустить секретную ссылку">${icon('rotate', 13)}</button>
              </div>
              <input class="input mono xs" readonly value="${esc(httpsUrl)}" style="height:34px;font-size:.72rem;opacity:.85" onclick="this.select()">
              ${inTg ? `<p class="xs muted">Внутри Telegram на iPhone схема <code>webcal://</code> блокируется iOS — кнопка выше откроет ссылку в системном Safari или скопируй URL в Настройки → Календарь.</p>` : ''}
            </div>
          `;
          hostBox.querySelector('#wc-open-ext')?.addEventListener('click', async () => {
            try { await navigator.clipboard.writeText(httpsUrl); } catch {}
            openExternalLink(httpsUrl);
            showToast('Открываем в Safari (ссылка также скопирована)!', 'success');
          });
          hostBox.querySelector('#wc-copy')?.addEventListener('click', async () => {
            try {
              await navigator.clipboard.writeText(httpsUrl);
              haptic('success');
              showToast('Живая ссылка скопирована — вставь в Google или Apple Calendar!', 'success');
            } catch {
              showToast('Скопируй ссылку из поля ниже', 'info');
            }
          });
          hostBox.querySelector('#wc-rotate')?.addEventListener('click', async () => {
            if (!confirm('Перевыпустить секретную ссылку календаря? Старая ссылка перестанет обновляться.')) return;
            await renderFeedControls(true);
            showToast('Ссылка обновлена', 'success');
          });
        }
      } catch (err) {
        const statusEl = hostBox.querySelector('#wc-status');
        if (statusEl) statusEl.innerHTML = `<span class="xs muted">⚠️ ${esc(err.message || 'Не удалось создать живую ссылку')}</span>`;
      }
    };
    renderFeedControls(false);
  });
}

function toMin(hhmm) {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}
function nowMin() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
function todayDow() { return new Date().getDay(); }
function dayLabel(d) {
  const lang = getLang();
  return lang === 'kz' ? d.kz : lang === 'en' ? d.en : d.short;
}

function computeBurnoutWeek(schedule, openTasks, exams) {
  const lang = getLang();
  const dayNames = lang === 'kz'
    ? ['Жс', 'Дс', 'Сс', 'Ср', 'Бс', 'Жм', 'Сб']
    : lang === 'en'
      ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      : ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const out = [];

  for (let i = 0; i < 7; i++) {
    const dt = new Date(today.getTime() + i * 86400000);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    const dow = dt.getDay();
    const classes = dow === 0 ? 0 : schedule.filter((l) => Number(l.day) === dow && !l.canceled).length;
    const dueHw = openTasks.filter((tk) => tk.due === iso).length;
    const dueEx = exams.filter((ex) => ex.date === iso).length;
    const load = classes + dueHw * 2.5 + dueEx * 4;
    const level = load >= 5 ? 'high' : load >= 2 ? 'mid' : 'low';
    out.push({
      iso,
      dow,
      label: i === 0 ? t('burnout.today') : dayNames[dow],
      dayNum: dt.getDate(),
      classes,
      dueHw,
      dueEx,
      load,
      level,
    });
  }
  const peak = out.slice().sort((a, b) => b.load - a.load)[0];
  return { days: out, peak };
}

function getLiveStatus() {
  const dow = todayDow();
  if (dow === 0) return { kind: 'done', pill: t('today.sunday'), title: t('today.sunday'), sub: t('live.doneSub'), pct: 100 };
  const lessons = getSchedule().filter((l) => Number(l.day) === dow && !l.canceled).sort((a, b) => toMin(a.start) - toMin(b.start));
  const cur = nowMin();

  for (const l of lessons) {
    const s = toMin(l.start);
    const e = toMin(l.end);
    const c = getCourseById(l.subjectId);
    if (cur >= s && cur < e) {
      const pct = Math.min(100, Math.max(4, Math.round(((cur - s) / Math.max(1, e - s)) * 100)));
      return { kind: 'live', pill: t('live.now'), title: c?.name || l.subjectId, sub: `${l.start}–${l.end} · ${l.room || 'Narxoz'} · ${e - cur} мин`, pct };
    }
    if (cur < s) {
      return { kind: 'next', pill: t('live.next'), title: c?.name || l.subjectId, sub: `${l.start}–${l.end} · ${l.room || 'Narxoz'} (через ${s - cur} мин)`, pct: 0 };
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
      <span class="mono xs" style="opacity:.82">Narxoz 4.6</span>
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
  const l = existing || { id: `l-${Date.now()}`, day: selectedDay, start: '09:30', end: '10:45', subjectId: courses[0]?.id || '', room: '', type: 'Лекция' };

  openSheet(isEdit ? 'Редактировать пару' : 'Добавить пару', `
    <form class="stack" id="le-form">
      <div class="field">
        <label>Дисциплина</label>
        ${courses.length ? `
          <select class="input" name="subjectId">
            ${courses.map((c) => `<option value="${esc(c.id)}" ${l.subjectId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            <option value="__new__">➕ Другой предмет (ввести вручную)</option>
          </select>
          <input class="input" name="customSubject" id="le-custom-sub" placeholder="Название предмета…" style="margin-top:6px;display:none">
        ` : `
          <input class="input" name="customSubject" required placeholder="Напр. Микроэкономика, Право, Матан II…">
        `}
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
        <div class="field" style="flex:1"><label>Начало</label><input class="input mono" type="time" name="start" value="${esc(l.start || '09:30')}" required></div>
        <div class="field" style="flex:1"><label>Конец</label><input class="input mono" type="time" name="end" value="${esc(l.end || '10:45')}" required></div>
      </div>
      <div class="row" style="gap:8px;margin-top:4px">
        <button type="submit" class="btn btn-primary" style="flex:1">Сохранить</button>
        ${isEdit ? `<button type="button" class="btn btn-danger" id="le-del">${icon('trash', 15)}</button>` : ''}
      </div>
    </form>
  `, (box, close) => {
    const sel = box.querySelector('select[name="subjectId"]');
    const customIn = box.querySelector('#le-custom-sub');
    sel?.addEventListener('change', () => {
      if (!customIn) return;
      const show = sel.value === '__new__';
      customIn.style.display = show ? 'block' : 'none';
      customIn.required = show;
    });
    box.querySelector('#le-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      let subjectId = String(fd.get('subjectId') || '');
      const customSub = String(fd.get('customSubject') || '').trim();
      if (!subjectId || subjectId === '__new__') {
        subjectId = customSub ? matchSubjectByName(customSub) : 'general';
      }
      upsertPersonalLesson({ ...l, subjectId, day: Number(fd.get('day')), start: String(fd.get('start')), end: String(fd.get('end')), room: String(fd.get('room') || '').trim() });
      close();
      showToast('Пара сохранена', 'success');
      if (onSaved) onSaved();
    });
    box.querySelector('#le-del')?.addEventListener('click', () => { deletePersonalLesson(l.id); close(); showToast('Пара удалена'); if (onSaved) onSaved(); });
  });
}

function openHomeworkAiSheet(task) {
  const course = getCourseById(task.subjectId);
  openSheet('✨ AI-разбор ДЗ', `
    <div class="stack" id="hw-ai-box">
      <div class="card card-flat" style="padding:12px;background:var(--surface-2)">
        <div class="xs muted">${esc(course?.name || '')}</div>
        <strong>${esc(task.title)}</strong>
      </div>
      <div class="center muted sm" style="padding:18px 0">✨ Gemini разбирает задание…</div>
    </div>
  `, async (box) => {
    const out = box.querySelector('#hw-ai-box');
    try {
      const res = await explainHomeworkAI({ subjectName: course?.name || '', title: task.title, note: task.note || '', due: task.due || '' });
      out.innerHTML = `
        <div class="card card-flat" style="padding:12px;background:var(--surface-2)">
          <div class="row-between"><strong>${esc(task.title)}</strong><span class="badge badge-soft mono">${esc(res.timeEstimate)}</span></div>
          <p class="sm" style="margin-top:6px">${esc(res.summary)}</p>
        </div>
        ${res.steps.length ? `<div class="stack-xs"><strong class="sm">План действий:</strong><ol class="exam-q-list">${res.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol></div>` : ''}
        ${res.hints.length ? `<div class="stack-xs"><strong class="sm">Подсказки:</strong><ul class="exam-q-list">${res.hints.map((h) => `<li>${esc(h)}</li>`).join('')}</ul></div>` : ''}
        ${res.pitfalls.length ? `<div class="stack-xs"><strong class="sm">Ловушки:</strong><ul class="exam-q-list">${res.pitfalls.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>` : ''}
      `;
    } catch (err) {
      out.innerHTML = `<div class="nf-hint">⚠️ ${esc(err.message || 'Ошибка AI')}</div>`;
    }
  });
}

let duBadgeState = { dot: 'up', txt: 'DU…' };

function renderPollCardHtml(poll) {
  const total = (poll.counts || []).reduce((a, b) => a + b, 0);
  const hasVoted = poll.myVote >= 0;
  return `
    <div class="row-between" style="flex-wrap:wrap;gap:6px">
      <h3 class="row" style="gap:6px">${icon('flame', 16)} ${esc(t('poll.title'))}</h3>
      <div class="row" style="gap:6px">
        <span class="xs muted mono">${esc(t('poll.votes', { n: total }))}</span>
        ${isAdmin() ? `<button type="button" class="btn btn-xs btn-ghost" id="td-new-poll" title="Новый опрос дня">${icon('plus', 13)}</button>` : ''}
      </div>
    </div>
    <strong style="font-size:.94rem;line-height:1.35">${esc(poll.question)}</strong>
    <div class="stack-xs">
      ${poll.options.map((opt, idx) => {
        const cnt = poll.counts[idx] || 0;
        const pct = total > 0 ? Math.round((cnt / total) * 100) : 0;
        const picked = poll.myVote === idx;
        return `<button type="button" class="poll-opt${picked ? ' picked' : ''}" data-poll-opt="${idx}">
          ${hasVoted ? `<i class="poll-bar" style="width:${pct}%"></i>` : ''}
          <span style="font-size:.86rem;font-weight:${picked ? '800' : '650'}">${picked ? '✓ ' : ''}${esc(opt)}</span>
          ${hasVoted ? `<span class="mono xs" style="font-weight:800;color:${picked ? 'var(--crimson-strong)' : 'var(--ink-2)'}">${pct}%</span>` : ''}
        </button>`;
      }).join('')}
    </div>
    <div class="row-between" style="padding-top:8px;border-top:1px solid var(--line);flex-wrap:wrap;gap:6px">
      <button type="button" class="btn btn-xs btn-soft" id="td-lockscreen-btn">${esc(t('poll.lockBtn'))}</button>
      <a class="badge badge-soft mono" href="#reg" id="td-du-badge" style="white-space:nowrap">
        <span class="du-dot ${esc(duBadgeState.dot)}" id="td-du-dot" style="width:7px;height:7px"></span>
        <span id="td-du-txt">${esc(duBadgeState.txt)}</span>
      </a>
    </div>
  `;
}

export function renderToday(root) {
  const courses = getCourses();
  const metrics = courses.map((c) => getCourseMetrics(c.id));
  const gpa = computeSemesterGPA();
  const syncMeta = db.personal.syncMeta || {};
  const live = getLiveStatus();
  const schedule = getSchedule();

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
  const recentFb = Array.isArray(db.personal.recentFeedback) ? db.personal.recentFeedback.slice(0, 5) : [];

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

  const dayLessons = schedule.filter((l) => Number(l.day) === selectedDay && !l.canceled).sort((a, b) => toMin(a.start) - toMin(b.start));
  const burnout = computeBurnoutWeek(schedule, openTasks, exams);
  let activePoll = readCachedPoll();

  const renderPage = () => {
    const peakDetail = burnout.peak
      ? [
          burnout.peak.dueHw ? `${burnout.peak.dueHw} ${t('burnout.hw')}` : '',
          burnout.peak.dueEx ? t('burnout.exam') : '',
          burnout.peak.classes ? `${burnout.peak.classes} ${t('burnout.cls')}` : '',
        ].filter(Boolean).join(' + ')
      : '';
    const peakTxt = burnout.peak && burnout.peak.load >= 5
      ? t('burnout.peakHigh', { day: burnout.peak.label, detail: peakDetail })
      : burnout.peak && burnout.peak.load >= 2
        ? t('burnout.peakMid', { day: burnout.peak.label })
        : t('burnout.peakCalm');

    const cal = computeAcademicCalendar();
    const curLang = getLang();
    const dynamicSemester = curLang === 'kz' ? cal.semesterKz : curLang === 'en' ? cal.semesterEn : cal.semester;
    const semesterLabel = (syncMeta.semester && !/^Осень 2026-2027$/i.test(syncMeta.semester)) ? syncMeta.semester : dynamicSemester;
    const weekLabel = cal.weekNumber;

    root.innerHTML = `<div class="view-in stack">
      <!-- Шапка недели -->
      <div class="row-between" style="flex-wrap:wrap;gap:8px">
        <div>
          <div class="eyebrow">${esc(t('today.week'))} ${esc(weekLabel)} · ${esc(semesterLabel)}</div>
          <h1 style="margin-top:2px">${esc(db.profile.major && db.profile.major !== 'Бакалавриат · Narxoz' ? db.profile.major : t('today.defaultMajor'))}</h1>
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <button type="button" class="btn btn-xs btn-soft" id="td-ics-top" title="Экспорт в Apple Calendar / iPhone Lock Screen">🍏 .ics</button>
          <button type="button" class="btn btn-xs btn-soft" id="td-force-canvas">${icon('rotate', 13)} <span>Canvas</span></button>
          <button type="button" class="btn btn-xs btn-soft" id="td-open-du">${icon('zap', 13)} <span>DU</span></button>
        </div>
      </div>

      ${buildLiveCardHtml(live)}

      ${!courses.length && !schedule.length && !openTasks.length ? `
        <section class="card stack-sm" style="border-color:var(--crimson-border);background:linear-gradient(135deg,var(--crimson-soft),var(--surface))">
          <div class="row-between" style="flex-wrap:wrap;gap:8px">
            <div>
              <span class="badge badge-crimson">${esc(t('onb.badge'))}</span>
              <h2 style="margin-top:6px;font-size:1.15rem">${esc(t('onb.title'))}</h2>
              <p class="xs muted" style="margin-top:4px">${esc(t('onb.sub'))}</p>
            </div>
          </div>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-sm btn-primary" id="td-onb-canvas">${icon('link', 14)} ${esc(t('onb.btnCanvas'))}</button>
            <button type="button" class="btn btn-sm btn-soft" id="td-onb-du">${icon('zap', 14)} ${esc(t('onb.btnDu'))}</button>
            <a class="btn btn-sm btn-ghost" href="#learn">${icon('plus', 14)} ${esc(t('onb.btnManual'))}</a>
          </div>
        </section>
      ` : ''}

      <!-- 3 KPI-кольца -->
      <div class="kpi-strip">
        <button type="button" class="kpi-tile" id="kpi-hot-btn">
          ${renderRingSVG({ pct: Math.min(100, hotTasks.length * 20), size: 46, stroke: 4.5, color: hotTasks.length ? 'var(--crimson)' : 'var(--green)', label: String(hotTasks.length) })}
          <div class="kpi-txt"><strong>${esc(t('kpi.hot'))}</strong><span class="xs muted">${esc(t('kpi.openSub', { n: openTasks.length }))}</span></div>
        </button>
        <button type="button" class="kpi-tile" id="kpi-gpa-btn">
          ${renderRingSVG({ pct: courses.length ? Math.round((gpa.gpa / 4) * 100) : 0, size: 46, stroke: 4.5, color: !courses.length ? 'var(--ink-3)' : gpa.scholarshipSafe ? 'var(--green)' : 'var(--amber)', label: courses.length ? gpa.gpa.toFixed(2) : '—' })}
          <div class="kpi-txt"><strong>${esc(t('kpi.gpa'))}</strong><span class="xs muted">${!courses.length ? esc(t('kpi.syncSub')) : gpa.scholarshipSafe ? '≥70% ✓' : '<70%'}</span></div>
        </button>
        <a class="kpi-tile" href="#learn">
          ${renderRingSVG({ pct: courses.length ? 100 : 0, size: 46, stroke: 4.5, color: courses.length ? 'var(--blue)' : 'var(--ink-3)', label: String(courses.length) })}
          <div class="kpi-txt"><strong>${esc(t('kpi.courses'))}</strong><span class="xs muted">${isCanvasConnected() ? formatRelativeSync(syncMeta.canvasLastSync) : t('kpi.syncSub')}</span></div>
        </a>
      </div>

      <!-- Тепловая карта нагрузки на 7 дней (Burnout Meter #5) -->
      <section class="card stack-xs" style="padding:14px 16px">
        <div class="row-between" style="flex-wrap:wrap;gap:6px">
          <strong class="sm">${esc(t('burnout.title'))}</strong>
          <span class="xs muted">${esc(peakTxt)}</span>
        </div>
        <div class="burnout-strip">
          ${burnout.days.map((d) => `
            <button type="button" class="burn-day lvl-${d.level}" data-burn-dow="${d.dow}" data-burn-hw="${d.dueHw}">
              <span class="xs muted" style="font-weight:750">${esc(d.label)}</span>
              <span class="burn-dot"></span>
              <span class="mono" style="font-size:.69rem;font-weight:800">${d.dueEx ? esc(t('burnout.exam')) : d.dueHw ? `${d.dueHw} ${esc(t('burnout.hw'))}` : d.classes ? `${d.classes} ${esc(t('burnout.cls'))}` : '—'}</span>
            </button>
          `).join('')}
        </div>
      </section>

      <div class="bento-grid">
        <!-- Левая колонка: Расписание + Пульс Нархоза (Опрос дня #8 + Экран блокировки #15) -->
        <div class="stack">
          <section class="card stack-sm">
            <div class="row-between" style="flex-wrap:wrap;gap:8px">
              <h2 class="row" style="gap:7px">${icon('calendar', 18)} ${esc(t('today.schedule'))}</h2>
              <button type="button" class="btn btn-xs btn-soft" id="td-add-lesson">${icon('plus', 13)} ${esc(t('today.addLesson'))}</button>
            </div>

            <div class="day-bar">
              ${DAYS.map((d) => `<button type="button" class="day-pill${selectedDay === d.id ? ' active' : ''}" data-day="${d.id}"><span>${esc(dayLabel(d))}</span></button>`).join('')}
            </div>

            ${dayLessons.length ? `
              <div class="stack-xs">
                ${dayLessons.map((l) => {
                  const c = getCourseById(l.subjectId);
                  return `<div class="lesson-card" data-edit-lesson="${esc(l.id)}" style="cursor:pointer">
                    <div class="lesson-time mono"><strong>${esc(l.start)}</strong><span class="xs muted">${esc(l.end)}</span></div>
                    <div style="flex:1;min-width:0">
                      <div class="row" style="gap:6px;flex-wrap:wrap"><span class="dot" style="background:${c?.color || 'var(--crimson)'}"></span><strong style="font-size:.94rem">${esc(c?.name || l.subjectId)}</strong></div>
                      <div class="xs muted" style="margin-top:3px">${l.room ? `${icon('mapPin', 12)} ${esc(l.room)} · ` : ''}${esc(l.type || 'Пара')}</div>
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

          <!-- Пульс Нархоза (анонимный опрос дня — заменил Пульт студента!) -->
          <section class="card stack-sm" id="td-poll-card">
            ${renderPollCardHtml(activePoll)}
          </section>
        </div>

        <!-- Правая колонка: Горящие ДЗ Canvas + Ближайшие экзамены -->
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
                        <span class="xs muted">${esc(c?.short || c?.name || '')}</span>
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
                      <div class="xs muted">${esc(c?.short || c?.name || '')} · ${esc(ex.date)}${ex.time ? ` ${esc(ex.time)}` : ''}</div>
                    </div>
                    <span class="badge ${due.cls || 'badge-soft'} mono">${esc(due.text)}</span>
                  </div>`;
                }).join('')}
              </div>
            </section>
          ` : ''}
        </div>
      </div>

      <!-- Компактный двойной блок: Последние оценки Canvas + Оценки рубежек -->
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
                    <div class="xs muted">${esc(c?.short || c?.name || '')}${fb.comment ? ` · ${esc(fb.comment.slice(0, 40))}` : ''}</div>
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

    const bindPollEvents = () => {
      const card = root.querySelector('#td-poll-card');
      if (!card) return;
      card.querySelector('#td-lockscreen-btn')?.addEventListener('click', () => openLockScreenExportSheet());
      card.querySelector('#td-new-poll')?.addEventListener('click', () => openCreatePollSheet(() => {
        activePoll = readCachedPoll();
        card.innerHTML = renderPollCardHtml(activePoll);
        bindPollEvents();
      }));
      card.querySelectorAll('[data-poll-opt]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          haptic('light');
          const idx = Number(btn.dataset.pollOpt);
          const prev = activePoll.myVote;
          if (prev >= 0 && activePoll.counts[prev] > 0) activePoll.counts[prev]--;
          activePoll.counts[idx] = (activePoll.counts[idx] || 0) + 1;
          activePoll.myVote = idx;
          writeCachedPoll(activePoll);
          card.innerHTML = renderPollCardHtml(activePoll);
          bindPollEvents();

          await sbPollRest('nf4_poll_votes', {
            method: 'POST',
            prefer: 'resolution=merge-duplicates',
            body: { poll_id: activePoll.id, voter_key: getVoterKey(), option_idx: idx },
          }).catch(() => {});
        });
      });
    };
    bindPollEvents();

    // Подгружаем свежие голоса опроса из Supabase в фоне (с защитой от гонки при быстрой смене языка!)
    const mySeq = ++todayRenderSeq;
    fetchActivePoll().then((fresh) => {
      if (mySeq !== todayRenderSeq) return;
      activePoll = fresh;
      const card = root.querySelector('#td-poll-card');
      if (card) {
        card.innerHTML = renderPollCardHtml(activePoll);
        bindPollEvents();
      }
    }).catch(() => {});

    // Быстрый статус DU для бейджа
    fetch(CONFIG.DU_STATUS_API, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        duBadgeState = {
          dot: d.status === 'up' ? 'up' : d.status === 'slow' ? 'slow' : 'down',
          txt: d.status === 'up' ? `DU · ${d.latencyMs}мс` : d.status === 'slow' ? 'DU медл.' : 'DU лежит',
        };
        const dot = root.querySelector('#td-du-dot');
        const txt = root.querySelector('#td-du-txt');
        if (dot) dot.className = `du-dot ${duBadgeState.dot}`;
        if (txt) txt.textContent = duBadgeState.txt;
      }).catch(() => {});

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

    root.querySelector('#td-ics-top')?.addEventListener('click', () => openLockScreenExportSheet());
    root.querySelector('#td-onb-canvas')?.addEventListener('click', () => openCanvasConnectSheet(() => { updateTopGradesBadge(); renderToday(root); }));
    root.querySelector('#td-onb-du')?.addEventListener('click', () => openDuConnectSheet(() => { updateTopGradesBadge(); renderToday(root); }));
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

    root.querySelectorAll('[data-burn-dow]').forEach((b) => {
      b.addEventListener('click', () => {
        if (Number(b.dataset.burnHw) > 0) {
          location.hash = '#tasks';
        } else {
          const dow = Number(b.dataset.burnDow);
          if (dow >= 1 && dow <= 6) {
            selectedDay = dow;
            renderToday(root);
          }
        }
      });
    });

    root.querySelectorAll('[data-day]').forEach((btn) => {
      btn.addEventListener('click', () => { selectedDay = Number(btn.dataset.day) || 1; renderToday(root); });
    });
    root.querySelectorAll('[data-edit-lesson]').forEach((card) => {
      card.addEventListener('click', () => {
        const l = schedule.find((x) => x.id === card.dataset.editLesson);
        if (l) openLessonEditor(l, () => renderToday(root));
      });
    });
    root.querySelectorAll('[data-done-task]').forEach((btn) => {
      btn.addEventListener('click', () => { haptic('light'); toggleTaskDone(btn.dataset.doneTask); renderToday(root); });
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
