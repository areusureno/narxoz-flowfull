// Штаб Регистрации & Социалка Narxoz Flow 4.0 (#reg):
// 1) Конструктор расписания План А / Б / В (54 реальных потока + авто-детектор конфликтов + фильтр «левых» предметов)
// 2) Шпаргалка дня Х (1-клик копирование кода потока + мгновенное переключение на План Б/В)
// 3) Админ-парсер сырой таблицы регистрации DU (Ctrl+C -> Ctrl+V с du.narxoz.kz -> в Supabase для всех!)
// 4) Live DU Up-Detector (быстрый пинг /api/du-status + живой счётчик «обн. 1с назад»)
// 5) Swap Board (обмен потоками с метками от студента + формат «Имя Ф.»)
// 6) Чаты потоков («Вы добавлены в чат MATH1003-KAZ-4» + облачная синхронизация через Supabase)
import { DAYS } from '../../data/schedule.js';
import { SEED_REG_SECTIONS, parseDuRegistrationText } from '../../data/registration-seed.js';
import { CONFIG } from '../config.js';
import {
  db, saveRegPlan, toggleHideRegSubject, adminBulkAddTeachers,
  getPublicAuthorTag, getFreshAccessToken, isAuthenticated, isAdmin,
} from '../db.js';
import { getCourses, resolveHumanCourseTitle } from '../courses.js';
import { icon } from '../icons.js';
import { t, getLang } from '../i18n.js';
import { esc, showToast, openSheet, renderHintBox } from '../ui.js';
import { haptic } from '../telegram.js';

const LS_CUSTOM_SECS = 'nf4_reg_sections_extra';
const LS_SWAPS = 'nf4_swap_posts_cache';
const LS_CHATS = 'nf4_stream_chats_cache';

let activeTab = 'builder'; // 'builder' | 'cheat' | 'swap' | 'chats'
let activePlan = 'A'; // 'A' | 'B' | 'C'
let filterCourse = 'ALL';
let filterLang = 'ALL';
let filterLevel = 'ALL';
let activeStreamRoom = '';
let regRenderSeq = 0;

function mergeStreamMessages(localList, cloudList) {
  const map = new Map();
  for (const m of Array.isArray(localList) ? localList : []) if (m?.id) map.set(m.id, m);
  for (const m of Array.isArray(cloudList) ? cloudList : []) if (m?.id) map.set(m.id, m);
  return [...map.values()].sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || ''))).slice(-80);
}

// Живой статус DU Up-Detector
let duStatus = { status: 'checking', latencyMs: 0, checkedAt: 0, httpStatus: 0 };
let duPollTimer = null;
let duTickTimer = null;

function readJson(k, fb) { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : fb; } catch { return fb; } }
function writeJson(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }

async function sbRest(path, { method = 'GET', body, prefer } = {}) {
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

function getAllSections() {
  const extra = readJson(LS_CUSTOM_SECS, []);
  const map = new Map();
  for (const sec of SEED_REG_SECTIONS) map.set(sec.code, sec);
  for (const sec of extra) if (sec?.code) map.set(sec.code, sec);
  return [...map.values()];
}

function toMin(hhmm) {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function slotsOverlap(a, b) {
  if (!a || !b || a.day !== b.day) return false;
  return toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end);
}

function findConflicts(selectedSections) {
  const conflictCodes = new Set();
  for (let i = 0; i < selectedSections.length; i++) {
    for (let j = i + 1; j < selectedSections.length; j++) {
      for (const sa of selectedSections[i].slots || []) {
        for (const sb of selectedSections[j].slots || []) {
          if (slotsOverlap(sa, sb)) {
            conflictCodes.add(selectedSections[i].code);
            conflictCodes.add(selectedSections[j].code);
          }
        }
      }
    }
  }
  return conflictCodes;
}

function hasConflictWithPlan(candidate, planSections) {
  const others = planSections.filter((x) => x.courseCode !== candidate.courseCode);
  for (const sec of others) {
    for (const sa of candidate.slots || []) {
      for (const sb of sec.slots || []) {
        if (slotsOverlap(sa, sb)) return sec.code;
      }
    }
  }
  return null;
}

async function pingDuNow() {
  try {
    const res = await fetch(CONFIG.DU_STATUS_API, { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      duStatus = {
        status: data.status || 'down',
        latencyMs: Number(data.latencyMs) || 0,
        checkedAt: Date.now(),
        httpStatus: data.httpStatus || 0,
      };
      updateDuStatusDom();
      return;
    }
  } catch {}
  duStatus = { status: 'down', latencyMs: 0, checkedAt: Date.now(), httpStatus: 0 };
  updateDuStatusDom();
}

function updateDuStatusDom() {
  const dot = document.getElementById('du-det-dot');
  const txt = document.getElementById('du-det-txt');
  const secEl = document.getElementById('du-det-sec');
  if (!dot || !txt || !secEl) return;
  dot.className = `du-dot ${duStatus.status === 'up' ? 'up' : duStatus.status === 'slow' ? 'slow' : 'down'}`;
  const label = duStatus.status === 'up'
    ? `${t('top.duOnline')} · ${duStatus.latencyMs} мс`
    : duStatus.status === 'slow'
      ? `${t('top.duSlow')} · ${duStatus.latencyMs} мс`
      : duStatus.status === 'checking'
        ? 'Проверяем du.narxoz.kz…'
        : t('top.duDown');
  txt.textContent = label;
  const ago = duStatus.checkedAt ? Math.max(0, Math.floor((Date.now() - duStatus.checkedAt) / 1000)) : 0;
  secEl.textContent = duStatus.checkedAt ? t('top.updatedSec', { s: ago }) : '';
}

function ensureDuDetectorRunning() {
  if (!duPollTimer) {
    pingDuNow();
    duPollTimer = setInterval(() => {
      if (document.getElementById('du-det-dot')) pingDuNow();
    }, 20000);
  }
  if (!duTickTimer) {
    duTickTimer = setInterval(() => {
      if (document.getElementById('du-det-sec')) updateDuStatusDom();
    }, 1000);
  }
}

function openAdminImportDuSheet(onImported) {
  const admin = isAdmin();
  openSheet('📥 Импорт потоков из DU (любая специальность)', `
    <form class="stack" id="du-reg-imp">
      ${renderHintBox('Работает для ЛЮБОГО факультета и курса! Выдели всю таблицу на странице du.narxoz.kz/individual-curriculum/.../registration (Ctrl+A / Ctrl+C) и вставь сюда. Парсер сам достанет коды, предметы, часы, преподавателей и время — и сразу откроет их в твоём Конструкторе А/Б/В!', { iconName: 'zap', compact: true })}
      <div class="field">
        <label>Сырой текст таблицы из DU</label>
        <textarea class="input mono" name="raw" rows="8" required placeholder="Код&#9;Название&#9;Часы&#9;Преподаватель...&#10;FIN2001-RUS-1&#9;Корпоративные финансы&#9;45..."></textarea>
      </div>
      ${admin ? `
        <label class="row xs" style="gap:8px;cursor:pointer">
          <input type="checkbox" name="publish" checked>
          <span><strong>Опубликовать в общую базу</strong> (увидят все студенты Narxoz Flow)</span>
        </label>
      ` : ''}
      <button type="submit" class="btn btn-primary btn-full">${admin ? 'Распарсить и сохранить' : 'Загрузить мои потоки в Конструктор'}</button>
    </form>
  `, (box, close) => {
    box.querySelector('#du-reg-imp')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const raw = String(fd.get('raw') || '');
      const publish = admin && fd.get('publish') === 'on';
      const parsed = parseDuRegistrationText(raw);
      if (!parsed.length) {
        showToast('Не найдено ни одного потока формата CODE-LANG-N', 'error');
        return;
      }
      // 1) Сохраняем локально для конструктора студента
      const prev = readJson(LS_CUSTOM_SECS, []);
      const merged = new Map();
      for (const x of prev) merged.set(x.code, x);
      for (const x of parsed) merged.set(x.code, x);
      writeJson(LS_CUSTOM_SECS, [...merged.values()]);

      // 2) Если админ выбрал публикацию — шлём в общую базу Supabase + Банк Преподавателей
      if (publish && isAuthenticated()) {
        const rows = parsed.map((p) => ({
          code: p.code,
          course_code: p.courseCode,
          name: p.name,
          hours: p.hours,
          teacher: p.teacher,
          lang: p.lang,
          level: p.level,
          slots: p.slots,
          seats: p.seats,
          status: p.status,
          updated_at: new Date().toISOString(),
        }));
        await sbRest('nf4_reg_sections', { method: 'POST', prefer: 'resolution=merge-duplicates', body: rows }).catch(() => {});
        const profs = parsed.filter((p) => p.teacher).map((p) => ({
          name: p.teacher,
          subjectName: p.name,
          subjectId: p.courseCode.toLowerCase(),
        }));
        await adminBulkAddTeachers(profs);
      }

      close();
      showToast(`Загружено потоков: ${parsed.length}! Теперь выбирай их в Плане А/Б/В.`, 'success');
      if (onImported) onImported();
    });
  });
}

function openCreateSwapSheet(allSections, onCreated) {
  const author = getPublicAuthorTag();
  const codes = allSections.map((x) => x.code);

  openSheet('Создать заявку в Swap Board', `
    <form class="stack" id="sw-form">
      ${renderHintBox(`Заявка публикуется анонимно как «${author}». Укажи, какой поток у тебя есть и на какой хочешь обменяться, плюс свой @telegram для связи.`, { iconName: 'swap', compact: true })}
      <div class="row" style="gap:10px">
        <div class="field" style="flex:1">
          <label>Отдаю поток (мой)</label>
          <input class="input mono" name="have" list="sw-codes" required placeholder="MATH1003-KAZ-4">
        </div>
        <div class="field" style="flex:1">
          <label>Ищу поток (нужен)</label>
          <input class="input mono" name="want" list="sw-codes" required placeholder="MATH1003-KAZ-2">
        </div>
      </div>
      <datalist id="sw-codes">${codes.map((c) => `<option value="${esc(c)}"></option>`).join('')}</datalist>
      <div class="row" style="gap:10px">
        <div class="field" style="flex:1">
          <label>Метка / статус</label>
          <select class="input" name="tag">
            <option value="Срочно обменяю">🔥 Срочно обменяю</option>
            <option value="Ищу удобное время">⏰ Ищу удобное время</option>
            <option value="Освобождаю место">🟢 Освобождаю место</option>
            <option value="Ищу к конкретному преподу">🎓 К конкретному преподу</option>
          </select>
        </div>
        <div class="field" style="flex:1">
          <label>Твой @telegram</label>
          <input class="input" name="contact" required placeholder="@username">
        </div>
      </div>
      <div class="field">
        <label>Комментарий (опционально)</label>
        <input class="input" name="note" placeholder="Напр. готов поменяться в любое время в Add/Drop">
      </div>
      <button type="submit" class="btn btn-primary btn-full">Опубликовать на Swap Board</button>
    </form>
  `, (box, close) => {
    box.querySelector('#sw-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const post = {
        id: `sw-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        author_name: author,
        have_code: String(fd.get('have') || '').trim().toUpperCase(),
        want_code: String(fd.get('want') || '').trim().toUpperCase(),
        tag: String(fd.get('tag') || 'Обмен').trim(),
        contact: String(fd.get('contact') || '').trim(),
        note: String(fd.get('note') || '').trim(),
        created_at: new Date().toISOString(),
      };
      const list = readJson(LS_SWAPS, []);
      list.unshift(post);
      writeJson(LS_SWAPS, list.slice(0, 60));
      if (isAuthenticated()) {
        await sbRest('nf4_swap_posts', {
          method: 'POST',
          body: { ...post, user_id: db.session.user.id },
        }).catch(() => {});
      }
      close();
      showToast('Заявка добавлена в Swap Board!', 'success');
      if (onCreated) onCreated();
    });
  });
}

export async function renderRegistration(root, tabArg = null, roomArg = null, { skipCloud = false } = {}) {
  if (['builder', 'cheat', 'swap', 'chats'].includes(tabArg)) activeTab = tabArg;
  if (roomArg) activeStreamRoom = roomArg;

  const seq = ++regRenderSeq;
  ensureDuDetectorRunning();

  const drawDom = () => {
    if (seq !== regRenderSeq) return;
    const allSections = getAllSections();
    const hiddenSubjects = new Set(Array.isArray(db.personal.hiddenRegSubjects) ? db.personal.hiddenRegSubjects : []);
    const uniqueCourses = Array.from(new Map(allSections.map((x) => [x.courseCode, x.name])).entries());

    const planCodes = Array.isArray(db.personal.regPlans?.[activePlan]) ? db.personal.regPlans[activePlan] : [];
    const planSections = planCodes.map((c) => allSections.find((x) => x.code === c)).filter(Boolean);
    const conflicts = findConflicts(planSections);

    // Доступные чаты потоков (название предмета + код потока, БЕЗ дублирования кода!)
    const myCourses = getCourses();
    const myRoomsMap = new Map();
    for (const c of myCourses) {
      const roomCode = c.code || c.id;
      const human = resolveHumanCourseTitle(roomCode, c.name);
      const label = human.short.toLowerCase() === roomCode.toLowerCase()
        ? roomCode
        : `${human.short} · ${roomCode}`;
      myRoomsMap.set(roomCode, { code: roomCode, name: human.name, title: label, color: c.color });
    }
    for (const sec of planSections) {
      if (!myRoomsMap.has(sec.code)) {
        const human = resolveHumanCourseTitle(sec.code, sec.name);
        myRoomsMap.set(sec.code, { code: sec.code, name: human.name, title: `${human.short} · ${sec.code}`, color: '#D41333' });
      }
    }
    const myRooms = [...myRoomsMap.values()];
    if (!activeStreamRoom && myRooms.length) activeStreamRoom = myRooms[0].code;
    const activeRoomObj = myRooms.find((r) => r.code === activeStreamRoom) || { code: activeStreamRoom, name: resolveHumanCourseTitle(activeStreamRoom).name };

    const chatCache = readJson(LS_CHATS, {});
    const chatMessages = activeTab === 'chats' && activeStreamRoom && Array.isArray(chatCache[activeStreamRoom])
      ? chatCache[activeStreamRoom]
      : [];

    const visibleSections = allSections.filter((sec) => {
      if (hiddenSubjects.has(sec.courseCode)) return false;
      if (filterCourse !== 'ALL' && sec.courseCode !== filterCourse) return false;
      if (filterLang !== 'ALL' && sec.lang !== filterLang) return false;
      if (filterLevel !== 'ALL' && (sec.level || '-') !== filterLevel) return false;
      return true;
    });

    const swaps = readJson(LS_SWAPS, []);
    const customImportedCount = readJson(LS_CUSTOM_SECS, []).length;

    const curLang = getLang();
    const trDayShort = (d) => (curLang === 'kz' ? (d.kz || d.short) : curLang === 'en' ? (d.en || d.short) : d.short);
    const trStreamLang = (lg) => {
      if (lg === 'ALL') return curLang === 'kz' ? 'Барлық тілдер' : curLang === 'en' ? 'All languages' : 'Все языки';
      if (lg === 'Казахский') return curLang === 'kz' ? 'Қазақша' : curLang === 'en' ? 'Kazakh' : 'Казахский';
      if (lg === 'Русский') return curLang === 'kz' ? 'Орысша' : curLang === 'en' ? 'Russian' : 'Русский';
      if (lg === 'Английский') return curLang === 'kz' ? 'Ағылшынша' : curLang === 'en' ? 'English' : 'Английский';
      return lg;
    };
    const trAllCoursesLbl = curLang === 'kz' ? 'Барлық пәндер' : curLang === 'en' ? 'All courses' : 'Все предметы';
    const trAllLevelsLbl = curLang === 'kz' ? 'Барлық деңгей' : curLang === 'en' ? 'All levels' : 'Все уровни';
    const trInPlanLbl = curLang === 'kz' ? '✓ Жоспарда' : curLang === 'en' ? '✓ In plan' : '✓ В плане';
    const trAvailLbl = curLang === 'kz' ? 'Қолжетімді' : curLang === 'en' ? 'Available' : 'Доступен';
    const trTbaTeacher = curLang === 'kz' ? 'Оқытушы нақтылануда' : curLang === 'en' ? 'Instructor TBA' : 'Преподаватель уточняется';
    const trSlotDayShort = (rawShort) => {
      const m = DAYS.find((x) => x.short === rawShort);
      return m ? trDayShort(m) : rawShort;
    };

    root.innerHTML = `<div class="view-in stack">
    <div class="row-between" style="flex-wrap:wrap;gap:10px">
      <div>
        <div class="eyebrow">${esc(t('reg.eyebrow'))}</div>
        <h1>${esc(t('reg.title'))}</h1>
        <p class="sm muted" style="margin-top:4px">${esc(t('reg.sub'))}</p>
      </div>
      <button type="button" class="btn btn-sm btn-soft" id="reg-admin-import">${icon('upload', 14)} ${esc(t('reg.adminImport'))}</button>
    </div>

    <!-- Live DU Up-Detector (обновляется каждые 8с + живой таймер «обн. 1с назад») -->
    <div class="du-status-bar">
      <div class="row" style="gap:9px">
        <span class="du-dot ${duStatus.status === 'up' ? 'up' : duStatus.status === 'slow' ? 'slow' : 'down'}" id="du-det-dot"></span>
        <div>
          <strong class="sm" id="du-det-txt">Проверяем du.narxoz.kz…</strong>
          <span class="xs muted mono" id="du-det-sec" style="margin-left:8px"></span>
        </div>
      </div>
      <div class="row" style="gap:6px">
        <button type="button" class="btn btn-xs btn-soft" id="du-det-now">${icon('rotate', 13)} Проверить</button>
        <a class="btn btn-xs btn-primary" href="https://du.narxoz.kz/" target="_blank" rel="noopener">Открыть DU ${icon('externalLink', 12)}</a>
      </div>
    </div>

    <!-- 4 таба: Конструктор · Шпаргалка дня Х · Swap Board · Чаты потоков -->
    <div class="seg">
      <button type="button" class="${activeTab === 'builder' ? 'active' : ''}" data-rtab="builder">${esc(t('reg.tabBuilder'))}</button>
      <button type="button" class="${activeTab === 'cheat' ? 'active' : ''}" data-rtab="cheat">${esc(t('reg.tabCheat'))}</button>
      <button type="button" class="${activeTab === 'swap' ? 'active' : ''}" data-rtab="swap">${esc(t('reg.tabSwap'))} (${swaps.length})</button>
      <button type="button" class="${activeTab === 'chats' ? 'active' : ''}" data-rtab="chats">${esc(t('reg.tabChats'))}</button>
    </div>

    ${activeTab === 'builder' ? `
      <div class="stack">
        <!-- Выбор Плана А / Б / В -->
        <div class="row-between" style="flex-wrap:wrap;gap:8px">
          <div class="chips">
            ${['A', 'B', 'C'].map((pk) => {
              const cnt = (db.personal.regPlans?.[pk] || []).length;
              return `<button type="button" class="chip${activePlan === pk ? ' active' : ''}" data-plan="${pk}">${esc(t(`reg.plan${pk}`))} (${cnt})</button>`;
            }).join('')}
          </div>
          <div class="row" style="gap:6px">
            ${conflicts.size ? `<span class="badge badge-crimson">⚠️ ${esc(t('reg.conflict'))}</span>` : planSections.length ? `<span class="badge badge-green">✓ Без конфликтов</span>` : ''}
            <button type="button" class="btn btn-xs btn-primary" id="reg-go-cheat">Открыть Шпаргалку →</button>
          </div>
        </div>

        ${!customImportedCount ? `
          <div class="card card-flat row-between" style="padding:12px 14px;border-color:var(--crimson-border);background:var(--surface-2);flex-wrap:wrap;gap:10px">
            <div style="flex:1;min-width:210px">
              <strong class="sm">🎓 Другая специальность или 2–4 курс?</strong>
              <p class="xs muted" style="margin-top:2px">В базе по умолчанию — базовые потоки. Скопируй свою таблицу с <strong>du.narxoz.kz</strong> (Ctrl+A → Ctrl+C) — Конструктор за 5 сек загрузит именно твои предметы (Финансы, Право, Менеджмент, ИТ и др.)!</p>
            </div>
            <button type="button" class="btn btn-xs btn-primary" id="reg-banner-import">${icon('upload', 13)} Загрузить мои потоки</button>
          </div>
        ` : ''}

        ${renderHintBox('Собери План А (идеальный) и План Б (запасной). В день регистрации нажми «Шпаргалка дня Х» и копируй коды в 1 клик. Лишние предметы не по твоей специальности скрывай кнопкой ✕ на чипе.', { iconName: 'info', compact: true })}

        <!-- Недельная сетка выбранного плана -->
        <section class="card stack-xs">
          <div class="row-between">
            <strong class="sm">${esc(t(`reg.plan${activePlan}`))} — визуальная неделя (${planSections.length} предм.)</strong>
            ${planSections.length ? `<button type="button" class="btn btn-xs btn-ghost" id="reg-clear-plan">Очистить план</button>` : ''}
          </div>
          <div class="reg-week-grid">
            ${DAYS.map((d) => {
              const dayItems = [];
              for (const sec of planSections) {
                for (const sl of sec.slots || []) {
                  if (sl.day === d.id) dayItems.push({ sec, sl });
                }
              }
              dayItems.sort((a, b) => a.sl.start.localeCompare(b.sl.start));
              return `<div class="reg-day-col">
                <strong class="xs muted" style="text-transform:uppercase">${esc(trDayShort(d))}</strong>
                ${dayItems.length ? dayItems.map(({ sec, sl }) => `
                  <div class="reg-slot-pill${conflicts.has(sec.code) ? ' conflict' : ''}">
                    <div class="mono" style="font-weight:800">${esc(sl.start)}–${esc(sl.end)}</div>
                    <div style="font-weight:750;margin-top:2px">${esc(sec.code)}</div>
                    <div class="xs muted" style="font-size:.69rem">${esc(sec.teacher.split(' ')[0] || '')}</div>
                  </div>
                `).join('') : `<span class="xs muted" style="opacity:.5">—</span>`}
              </div>`;
            }).join('')}
          </div>
        </section>

        <!-- Умный фильтр РУП (скрытие левых предметов + язык + уровень) -->
        <section class="card stack-sm">
          <div class="row-between" style="flex-wrap:wrap;gap:6px">
            <strong class="sm">${curLang === 'kz' ? 'Ағындар сүзгісі' : curLang === 'en' ? 'Section filter' : 'Фильтр потоков'} (${visibleSections.length} / ${allSections.length})</strong>
            ${hiddenSubjects.size ? `<button type="button" class="btn btn-xs btn-soft" id="reg-unhide-all">${curLang === 'kz' ? 'Жасырындарды көрсету' : curLang === 'en' ? 'Show hidden' : 'Показать скрытые'} (${hiddenSubjects.size})</button>` : ''}
          </div>
          <div class="chips">
            <button type="button" class="chip${filterCourse === 'ALL' ? ' active' : ''}" data-fc="ALL">${esc(trAllCoursesLbl)}</button>
            ${uniqueCourses.map(([cc, cn]) => {
              if (hiddenSubjects.has(cc)) return '';
              const trCourse = resolveHumanCourseTitle(cc, cn);
              return `<span class="chip${filterCourse === cc ? ' active' : ''}" style="padding-right:6px;gap:6px">
                <button type="button" data-fc="${esc(cc)}">${esc(cc)} · ${esc(trCourse.short.slice(0, 20))}</button>
                <button type="button" data-hide-sub="${esc(cc)}" title="${curLang === 'kz' ? 'Пәнді жасыру' : curLang === 'en' ? 'Hide subject' : 'Скрыть предмет (не по моей спец.)'}" style="opacity:.65">✕</button>
              </span>`;
            }).join('')}
          </div>
          <div class="chips">
            ${['ALL', 'Казахский', 'Русский', 'Английский'].map((lg) => `
              <button type="button" class="chip${filterLang === lg ? ' active' : ''}" data-fl="${esc(lg)}">${esc(trStreamLang(lg))}</button>
            `).join('')}
            ${filterCourse === 'ENL1010' ? ['ALL', 'A1', 'A2', 'B1', 'B2', 'Narxoz Talks'].map((lv) => `
              <button type="button" class="chip${filterLevel === lv ? ' active' : ''}" data-flv="${esc(lv)}">${lv === 'ALL' ? esc(trAllLevelsLbl) : esc(lv)}</button>
            `).join('') : ''}
          </div>
        </section>

        <!-- Список потоков для добавления в План А / Б / В -->
        <div class="subjects-grid">
          ${visibleSections.map((sec) => {
            const picked = planCodes.includes(sec.code);
            const conflictWith = !picked ? hasConflictWithPlan(sec, planSections) : null;
            const trSec = resolveHumanCourseTitle(sec.courseCode, sec.name);
            return `<article class="card stack-xs" style="${picked ? 'border-color:var(--crimson);background:var(--crimson-soft)' : ''}">
              <div class="row-between" style="gap:6px">
                <span class="badge ${picked ? 'badge-crimson' : 'badge-soft'} mono">${esc(sec.code)}</span>
                <div class="row" style="gap:5px">
                  ${sec.level ? `<span class="badge badge-soft">${esc(sec.level)}</span>` : ''}
                  ${sec.seats ? `<span class="badge badge-soft mono">${esc(sec.seats)}</span>` : ''}
                </div>
              </div>
              <strong style="font-size:.93rem">${esc(trSec.name)}</strong>
              <div class="xs muted">${esc(sec.teacher || trTbaTeacher)} · ${esc(trStreamLang(sec.lang))}</div>
              <div class="row" style="flex-wrap:wrap;gap:4px">
                ${(sec.slots || []).map((sl) => `<span class="rk-pill">${esc(trSlotDayShort(sl.dayShort))} ${esc(sl.start)}</span>`).join('')}
              </div>
              <div class="row-between" style="margin-top:4px;gap:6px">
                ${conflictWith ? `<span class="xs" style="color:var(--crimson-strong)">⚠️ ${esc(t('reg.conflict'))}: ${esc(conflictWith)}</span>` : `<span class="xs muted">${esc(sec.status || trAvailLbl)}</span>`}
                <button type="button" class="btn btn-xs ${picked ? 'btn-primary' : 'btn-soft'}" data-pick-sec="${esc(sec.code)}">
                  ${picked ? esc(trInPlanLbl) : `+ ${esc(t(`reg.plan${activePlan}`))}`}
                </button>
              </div>
            </article>`;
          }).join('')}
        </div>
      </div>
    ` : ''}

    ${activeTab === 'cheat' ? `
      <div class="stack">
        <div class="row-between" style="flex-wrap:wrap;gap:8px">
          <div class="chips">
            ${['A', 'B', 'C'].map((pk) => `
              <button type="button" class="chip${activePlan === pk ? ' active' : ''}" data-plan="${pk}">${esc(t(`reg.plan${pk}`))} (${(db.personal.regPlans?.[pk] || []).length})</button>
            `).join('')}
          </div>
          <a class="btn btn-xs btn-primary" href="https://du.narxoz.kz/" target="_blank" rel="noopener">DU ${icon('externalLink', 12)}</a>
        </div>

        ${renderHintBox('День Х! Нажимай «Копировать код» рядом с нужным потоком и вставляй в поиск на DU. Если поток забит — одним кликом переключись сверху на План Б или План В!', { iconName: 'zap', compact: true })}

        ${planSections.length ? `
          <div class="stack-sm">
            ${planSections.map((sec) => {
              const trSec = resolveHumanCourseTitle(sec.courseCode, sec.name);
              return `<div class="card row-between" style="gap:10px;flex-wrap:wrap">
                <div style="flex:1;min-width:200px">
                  <div class="row" style="gap:6px;flex-wrap:wrap">
                    <strong class="mono" style="font-size:1.05rem;color:var(--crimson-strong)">${esc(sec.code)}</strong>
                    ${sec.seats ? `<span class="badge badge-soft mono">${esc(sec.seats)}</span>` : ''}
                  </div>
                  <div style="font-weight:750;margin-top:3px">${esc(trSec.name)}</div>
                  <div class="xs muted">${esc(sec.teacher)} · ${(sec.slots || []).map((sl) => `${trSlotDayShort(sl.dayShort)} ${sl.start}`).join(', ')}</div>
                </div>
                <button type="button" class="btn btn-sm btn-primary" data-copy-sec="${esc(sec.code)}">${icon('copy', 14)} ${esc(t('reg.copyCode'))}</button>
              </div>`;
            }).join('')}
          </div>
        ` : `<div class="card empty-box"><p class="sm muted">В ${esc(t(`reg.plan${activePlan}`))} пока пусто — перейди во вкладку «Конструктор» и добавь нужные потоки!</p></div>`}
      </div>
    ` : ''}

    ${activeTab === 'swap' ? `
      <div class="stack">
        <div class="row-between" style="flex-wrap:wrap;gap:8px">
          <div>
            <h3>Swap Board — биржа обмена потоками</h3>
            <p class="xs muted">Ставь метку на нужный поток и меняйся с другими студентами в Add/Drop</p>
          </div>
          <button type="button" class="btn btn-sm btn-primary" id="sw-new">${icon('plus', 14)} Поставить метку / Обмен</button>
        </div>

        ${swaps.length ? `
          <div class="subjects-grid">
            ${swaps.map((sw) => `
              <article class="card stack-xs">
                <div class="row-between">
                  <span class="badge badge-crimson">${esc(sw.tag || 'Обмен')}</span>
                  <span class="xs muted">${esc(sw.author_name || 'Студент N.')}</span>
                </div>
                <div class="row" style="gap:8px;align-items:center;margin-top:4px;flex-wrap:wrap">
                  <span class="rk-pill">${esc(sw.have_code)}</span>
                  <span class="muted">→</span>
                  <span class="rk-pill ok">${esc(sw.want_code)}</span>
                </div>
                ${sw.note ? `<p class="xs muted">${esc(sw.note)}</p>` : ''}
                ${sw.contact ? `
                  <a class="btn btn-xs btn-soft" style="align-self:flex-start;margin-top:4px" href="https://t.me/${esc(sw.contact.replace(/^@/, ''))}" target="_blank" rel="noopener">
                    Написать в Telegram (${esc(sw.contact)}) ${icon('externalLink', 12)}
                  </a>` : ''}
              </article>
            `).join('')}
          </div>
        ` : `<div class="card empty-box"><p class="sm muted">Заявок на обмен пока нет — нажми «Поставить метку / Обмен» и стань первым!</p></div>`}
      </div>
    ` : ''}

    ${activeTab === 'chats' ? `
      <div class="stack">
        ${renderHintBox(`Автоматические комнаты по кодам твоих потоков! Твоё имя видно строго как «${getPublicAuthorTag()}».`, { iconName: 'messageSquare', compact: true })}
        <div class="chips">
          ${myRooms.map((rm) => `
            <button type="button" class="chip${activeStreamRoom === rm.code ? ' active' : ''}" data-room="${esc(rm.code)}">💬 ${esc(rm.title)}</button>
          `).join('')}
        </div>

        ${activeStreamRoom ? `
          <section class="card stack-sm">
            <div class="row-between" style="flex-wrap:wrap;gap:6px">
              <div>
                <span class="badge badge-green">Вы добавлены в чат</span>
                <h3 style="margin-top:4px">💬 ${esc(activeRoomObj.name)} <span class="xs muted mono">(${esc(activeStreamRoom)})</span></h3>
              </div>
              <button type="button" class="btn btn-xs btn-soft" id="sc-refresh">${icon('rotate', 13)} Обновить</button>
            </div>

            <!-- Быстрые кнопки крауд-статуса пары в 1 клик -->
            <div class="chips">
              ${[
                '⏰ Препод опаздывает на пару',
                '🚪 Аудиторию поменяли (уточняю номер)',
                '📋 Сегодня отмечают посещаемость!',
                '📝 Препод дал устную домашку на паре',
              ].map((st) => `<button type="button" class="chip" data-sc-quick="${esc(st)}" style="min-height:28px;font-size:.74rem">${esc(st)}</button>`).join('')}
            </div>

            <div class="stream-chat-box" id="sc-msgs">
              ${chatMessages.length ? chatMessages.map((m) => `
                <div class="stream-msg${m.author_name === getPublicAuthorTag() ? ' mine' : ''}">
                  <div class="row-between xs muted" style="margin-bottom:3px">
                    <strong>${esc(m.author_name || 'Студент N.')}</strong>
                    <span>${m.created_at ? new Date(m.created_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : ''}</span>
                  </div>
                  <div>${esc(m.text)}</div>
                </div>
              `).join('') : `<div class="center xs muted" style="padding:26px 0">Сообщений в чате ${esc(activeRoomObj.name)} (${esc(activeStreamRoom)}) пока нет — нажми быструю кнопку выше или напиши первым!</div>`}
            </div>

            <form class="row" style="gap:8px" id="sc-form">
              <input class="input" name="text" required placeholder="Написать в ${esc(activeRoomObj.name)}…" style="flex:1">
              <button type="submit" class="btn btn-sm btn-primary">${icon('send', 14)}</button>
            </form>
          </section>
        ` : `<div class="card empty-box"><p class="sm muted">Подключи Canvas или выбери потоки в Конструкторе, чтобы попасть в чат своего потока.</p></div>`}
      </div>
    ` : ''}
  </div>`;

  updateDuStatusDom();

  // События
  root.querySelector('#du-det-now')?.addEventListener('click', () => { haptic('light'); pingDuNow(); });
  root.querySelector('#reg-admin-import')?.addEventListener('click', () => openAdminImportDuSheet(() => renderRegistration(root, activeTab)));
  root.querySelector('#reg-banner-import')?.addEventListener('click', () => openAdminImportDuSheet(() => renderRegistration(root, activeTab)));
  root.querySelectorAll('[data-rtab]').forEach((b) => {
    b.addEventListener('click', () => {
      activeTab = b.dataset.rtab;
      history.replaceState(null, '', `#reg/${activeTab}`);
      renderRegistration(root, activeTab);
    });
  });
  root.querySelectorAll('[data-plan]').forEach((b) => {
    b.addEventListener('click', () => { activePlan = b.dataset.plan; renderRegistration(root, activeTab); });
  });
  root.querySelector('#reg-go-cheat')?.addEventListener('click', () => { activeTab = 'cheat'; renderRegistration(root, 'cheat'); });
  root.querySelector('#reg-clear-plan')?.addEventListener('click', () => { saveRegPlan(activePlan, []); renderRegistration(root, 'builder'); });
  root.querySelector('#reg-unhide-all')?.addEventListener('click', () => {
    db.personal.hiddenRegSubjects = [];
    saveRegPlan(activePlan, planCodes);
    renderRegistration(root, 'builder');
  });
  root.querySelectorAll('[data-fc]').forEach((b) => b.addEventListener('click', () => { filterCourse = b.dataset.fc; filterLevel = 'ALL'; renderRegistration(root, 'builder'); }));
  root.querySelectorAll('[data-hide-sub]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleHideRegSubject(b.dataset.hideSub);
    if (filterCourse === b.dataset.hideSub) filterCourse = 'ALL';
    showToast('Предмет скрыт из конструктора');
    renderRegistration(root, 'builder');
  }));
  root.querySelectorAll('[data-fl]').forEach((b) => b.addEventListener('click', () => { filterLang = b.dataset.fl; renderRegistration(root, 'builder'); }));
  root.querySelectorAll('[data-flv]').forEach((b) => b.addEventListener('click', () => { filterLevel = b.dataset.flv; renderRegistration(root, 'builder'); }));

  root.querySelectorAll('[data-pick-sec]').forEach((b) => {
    b.addEventListener('click', () => {
      haptic('light');
      const code = b.dataset.pickSec;
      const target = allSections.find((x) => x.code === code);
      if (!target) return;
      let next = [...planCodes];
      const hadSameCourse = next.find((c) => c !== code && allSections.find((x) => x.code === c)?.courseCode === target.courseCode);
      if (next.includes(code)) {
        next = next.filter((c) => c !== code);
        showToast(`Убран поток ${code}`);
      } else {
        // Заменяем предыдущий поток этого же предмета в данном плане
        next = next.filter((c) => allSections.find((x) => x.code === c)?.courseCode !== target.courseCode);
        next.push(code);
        const nextSecs = next.map((c) => allSections.find((x) => x.code === c)).filter(Boolean);
        const nextConf = findConflicts(nextSecs);
        if (nextConf.has(code)) {
          showToast(`⚠️ ${code} добавлен, но есть конфликт времени!`, 'error');
        } else if (hadSameCourse) {
          showToast(`🔄 Заменён поток ${hadSameCourse} → ${code}`, 'success');
        } else {
          showToast(`✓ ${code} добавлен в ${t(`reg.plan${activePlan}`)}`, 'success');
        }
      }
      saveRegPlan(activePlan, next);
      renderRegistration(root, 'builder', null, { skipCloud: true });
    });
  });

  root.querySelectorAll('[data-copy-sec]').forEach((b) => {
    b.addEventListener('click', async () => {
      haptic('light');
      try {
        await navigator.clipboard.writeText(b.dataset.copySec);
        showToast(`${t('reg.copied')} (${b.dataset.copySec})`, 'success');
      } catch {
        showToast('Не удалось скопировать', 'error');
      }
    });
  });

  root.querySelector('#sw-new')?.addEventListener('click', () => openCreateSwapSheet(allSections, () => renderRegistration(root, 'swap')));

  root.querySelectorAll('[data-room]').forEach((b) => {
    b.addEventListener('click', () => { activeStreamRoom = b.dataset.room; renderRegistration(root, 'chats', activeStreamRoom); });
  });
  root.querySelector('#sc-refresh')?.addEventListener('click', () => renderRegistration(root, 'chats', activeStreamRoom));
  const scBox = root.querySelector('#sc-msgs');
  if (scBox) scBox.scrollTop = scBox.scrollHeight;

    const sendStreamMsg = async (text) => {
      const clean = String(text || '').trim();
      if (!clean || !activeStreamRoom) return;
      const msg = {
        id: `sm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        room_code: activeStreamRoom,
        author_name: getPublicAuthorTag(),
        text: clean,
        created_at: new Date().toISOString(),
      };
      const cache = readJson(LS_CHATS, {});
      if (!Array.isArray(cache[activeStreamRoom])) cache[activeStreamRoom] = [];
      cache[activeStreamRoom].push(msg);
      writeJson(LS_CHATS, cache);
      renderRegistration(root, 'chats', activeStreamRoom, { skipCloud: true });

      if (isAuthenticated()) {
        await sbRest('nf4_stream_messages', {
          method: 'POST',
          body: { ...msg, user_id: db.session.user.id },
        }).catch(() => {});
      } else {
        showToast('Сохранено локально · войди в аккаунт, чтобы видели однопоточники');
      }
    };

    root.querySelectorAll('[data-sc-quick]').forEach((b) => {
      b.addEventListener('click', () => {
        haptic('light');
        sendStreamMsg(b.dataset.scQuick);
      });
    });

    root.querySelector('#sc-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = e.currentTarget.elements.text;
      const text = String(input.value || '').trim();
      if (!text) return;
      input.value = '';
      await sendStreamMsg(text);
    });
  };

  // 1) Мгновенный рендер (0 мс) из кэша — вкладки никогда не зависают и не перекрывают друг друга!
  drawDom();

  // 2) Неблокирующая фоновая подгрузка из Supabase с защитой от гонок (seq === regRenderSeq)
  if (!skipCloud) {
    const reqTab = activeTab;
    const reqRoom = activeStreamRoom;
    Promise.all([
      sbRest('nf4_reg_sections?select=*&limit=200').catch(() => null),
      reqTab === 'swap' ? sbRest('nf4_swap_posts?select=*&order=created_at.desc&limit=60').catch(() => null) : Promise.resolve(null),
      reqTab === 'chats' && reqRoom ? sbRest(`nf4_stream_messages?room_code=eq.${encodeURIComponent(reqRoom)}&select=*&order=created_at.asc&limit=80`).catch(() => null) : Promise.resolve(null),
    ]).then(([cloudSecs, cloudSwaps, cloudMsgs]) => {
      if (seq !== regRenderSeq) return;
      let changed = false;
      if (Array.isArray(cloudSecs) && cloudSecs.length) {
        const normalized = cloudSecs.map((r) => ({
          code: r.code,
          courseCode: r.course_code,
          name: r.name,
          hours: r.hours,
          teacher: r.teacher,
          lang: r.lang,
          level: r.level || '',
          slots: Array.isArray(r.slots) ? r.slots : [],
          seats: r.seats || '',
          status: r.status || '',
        }));
        const prev = JSON.stringify(readJson(LS_CUSTOM_SECS, []));
        if (JSON.stringify(normalized) !== prev) {
          writeJson(LS_CUSTOM_SECS, normalized);
          changed = true;
        }
      }
      if (Array.isArray(cloudSwaps) && cloudSwaps.length) {
        const mergedSwaps = mergeStreamMessages(readJson(LS_SWAPS, []), cloudSwaps).reverse();
        if (JSON.stringify(mergedSwaps) !== JSON.stringify(readJson(LS_SWAPS, []))) {
          writeJson(LS_SWAPS, mergedSwaps);
          changed = true;
        }
      }
      if (Array.isArray(cloudMsgs) && reqRoom) {
        const cache = readJson(LS_CHATS, {});
        const mergedMsgs = mergeStreamMessages(cache[reqRoom], cloudMsgs);
        if (JSON.stringify(mergedMsgs) !== JSON.stringify(cache[reqRoom] || [])) {
          cache[reqRoom] = mergedMsgs;
          writeJson(LS_CHATS, cache);
          changed = true;
        }
      }
      if (changed && seq === regRenderSeq) drawDom();
    }).catch(() => {});
  }
}
