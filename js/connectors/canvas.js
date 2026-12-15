// Коннектор Canvas LMS (canvas.narxoz.kz) -> Narxoz Flow 4.1
// Работает через Vercel `/api/canvas-sync` и Supabase Edge Function `canvas-sync`:
//   - Полный API-режим (Personal Access Token): курсы, ВСК-2 (30%), Экзамен (40%), ДЗ со статусами, отзывы, файлы
//   - Лёгкий режим (.ics URL): автообновляемый Канал календаря без токена
//   - Аккуратное слияние: НЕ затирает ВСК-1 из DU, личные задачи и 55 встроенных конспектов!
import { CONFIG } from '../config.js';
import {
  db, isAuthenticated, getFreshAccessToken, commitPersonalState,
  getSubjectGrade, importManyTasks, adoptMatchingManualCourses, computeAcademicCalendar,
} from '../db.js';
import { matchCourseByCodeOrName, resolveBuiltinCourseId, baseCourseCode } from '../courses.js';
import { parseCanvasICS } from '../ics.js';
import { icon } from '../icons.js';
import { esc, showToast, openSheet, closeSheet, celebrateConfetti } from '../ui.js';
import { haptic } from '../telegram.js';

const LOCAL_CREDS_KEY = 'nf3_canvas_local_creds';

function readLocalCreds() {
  try {
    const raw = localStorage.getItem(LOCAL_CREDS_KEY);
    return raw ? JSON.parse(raw) : { token: '', icsUrl: '' };
  } catch { return { token: '', icsUrl: '' }; }
}

function writeLocalCreds(obj) {
  try {
    if (!obj || (!obj.token && !obj.icsUrl)) localStorage.removeItem(LOCAL_CREDS_KEY);
    else localStorage.setItem(LOCAL_CREDS_KEY, JSON.stringify(obj));
  } catch {}
}

export function isCanvasConnected() {
  const local = readLocalCreds();
  return Boolean(db.personal.syncMeta?.canvasConnected || local.token || local.icsUrl);
}

export function formatRelativeSync(ts) {
  if (!ts) return 'Ещё не синхронизировано';
  const diffMin = Math.max(0, Math.round((Date.now() - Number(ts)) / 60000));
  if (diffMin < 1) return 'Только что';
  if (diffMin < 60) return `${diffMin} мин назад`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `${h} ч назад`;
  return new Date(Number(ts)).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

function hasSameOriginProxy() {
  const h = window.location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.vercel.app') || (!h.endsWith('.github.io') && window.location.protocol.startsWith('http'));
}

async function callCanvasEdge(payload) {
  const jwt = await getFreshAccessToken();
  const tryEndpoint = async (url, includeSupabaseHeaders) => {
    const headers = { 'Content-Type': 'application/json' };
    if (includeSupabaseHeaders) {
      headers.apikey = CONFIG.SUPABASE_ANON_KEY;
      headers.Authorization = `Bearer ${jwt || CONFIG.SUPABASE_ANON_KEY}`;
    }
    const ctrl = new AbortController();
    const tmr = setTimeout(() => ctrl.abort(), 22000);
    try {
      return await fetch(url, { method: 'POST', headers, body: JSON.stringify(payload), signal: ctrl.signal });
    } finally {
      clearTimeout(tmr);
    }
  };

  let res = null;
  const hasExplicitCreds = Boolean(payload?.canvasToken || payload?.canvasIcsUrl);
  // Локальный/Vercel прокси используем, когда переданы явные креды (или гость),
  // а если пользователь залогинен на новом устройстве с облачным токеном — идём сразу в Supabase Edge Function!
  if (hasSameOriginProxy() && (hasExplicitCreds || !isAuthenticated())) {
    try {
      const localRes = await tryEndpoint('/api/canvas-sync', false);
      if (localRes && localRes.status !== 404 && localRes.status !== 405) res = localRes;
    } catch {}
  }

  if (!res && CONFIG.CANVAS_EDGE_URL) {
    try {
      res = await tryEndpoint(CONFIG.CANVAS_EDGE_URL, true);
    } catch {
      res = null;
    }
  }

  if (!res || res.status === 404) {
    throw new Error('EDGE_NOT_DEPLOYED');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const rawMsg = String(data.message || data.error || `Canvas Sync HTTP ${res.status}`);
    if (res.status === 401 || /invalid access token|unauthorized|unauthenticated/i.test(rawMsg)) {
      throw new Error('Токен Canvas неверный или истёк — создай новый за 15 сек в Canvas → Аккаунт → Настройки');
    }
    throw new Error(rawMsg);
  }
  return data;
}

// ── Мягкое слияние ответа Canvas API с локальным/облачным состоянием ──
function clearCanvasSyncedData() {
  const prevCustom = Array.isArray(db.personal.customCourses) ? db.personal.customCourses : [];
  db.personal.customCourses = prevCustom.filter((c) => c && !c.canvasId && !String(c.id || '').startsWith('cv-course-'));
  db.personal.tasks = (db.personal.tasks || []).filter((t) => t.source !== 'canvas' && !String(t.id || '').startsWith('cv-asg-'));
  db.personal.exams = (db.personal.exams || []).filter((e) => e.source !== 'Canvas');
  db.personal.courseMaterials = {};
  db.personal.gradeBreakdown = {};
  db.personal.recentFeedback = [];
  const nextGrades = {};
  for (const [cid, g] of Object.entries(db.personal.grades || {})) {
    if (g && (g.rk1Source === 'du' || g.duSnap || g.manualSaved)) {
      const cleaned = { ...g };
      delete cleaned.canvasSnap;
      delete cleaned.canvasCurrentScore;
      if (cleaned.rk2Source === 'canvas') { cleaned.rk2 = 0; delete cleaned.rk2Source; }
      if (cleaned.examSource === 'canvas') { cleaned.exam = 0; delete cleaned.examSource; }
      nextGrades[cid] = cleaned;
    }
  }
  db.personal.grades = nextGrades;
}

function mergeCanvasApiResponse(data) {
  const courseIdMap = new Map(); // canvasCourseId -> internal Narxoz Flow courseId

  // Защита при переключении на Canvas ДРУГОГО студента: очищаем курсы/оценки предыдущего студента, чтобы они не перемешались!
  const incomingUid = String(data.profile?.id || data.profile?.email || data.profile?.name || '').trim().toLowerCase();
  const prevUid = String(db.personal.syncMeta?.canvasUserId || '').trim().toLowerCase();
  const switchedStudent = Boolean(incomingUid && prevUid && incomingUid !== prevUid);
  if (switchedStudent) {
    clearCanvasSyncedData();
  }

  // 1. Курсы (строгое сопоставление по коду — без коллизий для ООП, Матана II, Финансов, Права и любых специальностей!)
  const cal = computeAcademicCalendar();
  let existingCustom = Array.isArray(db.personal.customCourses) ? [...db.personal.customCourses] : [];
  for (const c of Array.isArray(data.courses) ? data.courses : []) {
    const normCode = String(c.code || '').replace(/^20\d{4}:/, '').trim();
    const baseCode = baseCourseCode(`${normCode} ${c.name || ''}`);
    const builtinId = resolveBuiltinCourseId(`${normCode} ${c.name || ''}`);
    const existingByCode = baseCode && /^[A-Z]{2,5}\d{3,4}$/.test(baseCode)
      ? existingCustom.find((x) => baseCourseCode(x.code || x.name) === baseCode)
      : null;

    const internalId = builtinId || existingByCode?.id || `cv-course-${c.canvasId}`;
    courseIdMap.set(String(c.canvasId), internalId);

    const entry = {
      id: internalId,
      canvasId: String(c.canvasId),
      code: normCode || c.code || '',
      name: c.name,
      short: c.name.length > 18 ? `${c.name.slice(0, 16)}…` : c.name,
      term: c.term || cal.semester,
      teacherName: c.teacherName || '',
    };
    existingCustom = adoptMatchingManualCourses(existingCustom, entry);
    const idx = existingCustom.findIndex((x) => x.id === internalId || String(x.canvasId) === String(c.canvasId));
    if (idx >= 0) existingCustom[idx] = { ...existingCustom[idx], ...entry };
    else existingCustom.push(entry);
  }
  db.personal.customCourses = existingCustom;

  // 2. Оценки: обновляем ВСК-2 (rk2), Экзамен, canvasCurrentScore и веса групп, НЕ затирая ВСК-1 из DU
  const gradesByCourse = data.gradesByCourse || {};
  for (const [canvasCid, gObj] of Object.entries(gradesByCourse)) {
    const internalId = courseIdMap.get(String(canvasCid));
    if (!internalId || !gObj) continue;
    const g = getSubjectGrade(internalId);
    if (typeof gObj.canvasCurrentScore === 'number' && !Number.isNaN(gObj.canvasCurrentScore)) {
      g.canvasCurrentScore = Math.round(gObj.canvasCurrentScore * 10) / 10;
    }
    if (gObj.weights && typeof gObj.weights === 'object' && Object.keys(gObj.weights).length) {
      g.weights = { ...(g.weights || {}), ...gObj.weights };
    }
    if (typeof gObj.rk1 === 'number') {
      g.rk1 = Math.round(gObj.rk1 * 10) / 10;
      g.rk1Source = 'canvas';
    }
    if (typeof gObj.rk2 === 'number') {
      g.rk2 = Math.round(gObj.rk2 * 10) / 10;
      g.rk2Source = 'canvas';
    } else if (typeof gObj.canvasCurrentScore === 'number' && !g.rk2Source) {
      g.rk2 = Math.round(gObj.canvasCurrentScore * 10) / 10;
      g.rk2Source = 'canvas';
    }
    if (typeof gObj.exam === 'number') {
      g.exam = Math.round(gObj.exam * 10) / 10;
      g.examSource = 'canvas';
    }
    // Сохраняем «сырой» снимок Canvas для детектора расхождений Canvas ↔ AIS DU
    g.canvasSnap = {
      ...(g.canvasSnap || {}),
      ...(typeof gObj.rk1 === 'number' ? { rk1: Math.round(gObj.rk1 * 10) / 10 } : {}),
      ...(typeof gObj.rk2 === 'number' ? { rk2: Math.round(gObj.rk2 * 10) / 10 } : {}),
      ...(typeof gObj.exam === 'number' ? { exam: Math.round(gObj.exam * 10) / 10 } : {}),
      ...(typeof gObj.canvasCurrentScore === 'number' && !Number.isNaN(gObj.canvasCurrentScore)
        ? { current: Math.round(gObj.canvasCurrentScore * 10) / 10 }
        : {}),
      updatedAt: Date.now(),
    };
  }

  // 3. Детальная разбивка заданий по оценкам внутри каждого курса
  if (data.gradeBreakdownByCourse && typeof data.gradeBreakdownByCourse === 'object') {
    if (!db.personal.gradeBreakdown) db.personal.gradeBreakdown = {};
    for (const [canvasCid, items] of Object.entries(data.gradeBreakdownByCourse)) {
      const internalId = courseIdMap.get(String(canvasCid));
      if (internalId && Array.isArray(items)) {
        db.personal.gradeBreakdown[internalId] = items;
      }
    }
  }

  // 4. Задания и дедлайны Canvas (заменяем старые Canvas-задачи, сохраняя все личные!)
  const manualTasks = (db.personal.tasks || []).filter((t) => t.source !== 'canvas' && !String(t.id || '').startsWith('cv-asg-'));
  const syncedTasks = [];
  const doneSet = new Set(db.personal.doneIds || []);

  for (const tk of Array.isArray(data.tasks) ? data.tasks : []) {
    const internalId = courseIdMap.get(String(tk.canvasCourseId)) || matchCourseByCodeOrName(`${tk.courseCode} ${tk.courseName}`) || 'general';
    syncedTasks.push({
      id: tk.id,
      subjectId: internalId,
      title: tk.title,
      note: tk.note || '',
      due: tk.due || '',
      dueTime: tk.dueTime || '',
      priority: tk.priority || 'med',
      shared: false,
      source: 'canvas',
      score: tk.score,
      maxScore: tk.maxScore,
      submissionState: tk.submissionState || 'pending',
      groupName: tk.groupName || '',
      groupWeight: tk.groupWeight || 0,
      htmlUrl: tk.htmlUrl || '',
      teacherComment: tk.teacherComment || '',
    });
    if (tk.autoDone) doneSet.add(tk.id);
  }
  db.personal.tasks = [...syncedTasks, ...manualTasks];
  db.personal.doneIds = [...doneSet];

  // 5. Экзамены (сохраняем DU-экзамены, обновляем Canvas-экзамены)
  const nonCanvasExams = (db.personal.exams || []).filter((e) => e.source !== 'Canvas');
  const canvasExams = (Array.isArray(data.exams) ? data.exams : []).map((ex) => ({
    ...ex,
    subjectId: courseIdMap.get(String(ex.canvasCourseId)) || matchCourseByCodeOrName(`${ex.courseCode} ${ex.courseName}`) || 'general',
  }));
  db.personal.exams = [...canvasExams, ...nonCanvasExams];

  // 6. Материалы и модули курсов (.pptx, .docx, .pdf, Notion)
  if (data.materialsByCourse && typeof data.materialsByCourse === 'object') {
    if (!db.personal.courseMaterials) db.personal.courseMaterials = {};
    for (const [canvasCid, mats] of Object.entries(data.materialsByCourse)) {
      const internalId = courseIdMap.get(String(canvasCid));
      if (internalId && Array.isArray(mats)) {
        db.personal.courseMaterials[internalId] = mats;
      }
    }
  }

  // 7. Последние оценки и комментарии преподавателей
  if (Array.isArray(data.recentFeedback)) {
    db.personal.recentFeedback = data.recentFeedback.map((fb) => ({
      ...fb,
      subjectId: courseIdMap.get(String(fb.canvasCourseId)) || matchCourseByCodeOrName(`${fb.courseCode} ${fb.courseName}`) || 'general',
    }));
  }

  // 8. Метаданные синхронизации
  db.personal.syncMeta = {
    ...(db.personal.syncMeta || {}),
    canvasConnected: true,
    canvasMode: 'api',
    canvasLastSync: Date.now(),
    canvasUserId: incomingUid || db.personal.syncMeta?.canvasUserId || '',
    canvasUserName: data.profile?.name || db.personal.syncMeta?.canvasUserName || '',
    canvasSummary: data.summary || null,
    semester: data.courses?.[0]?.term || db.personal.syncMeta?.semester || cal.semester,
  };

  commitPersonalState();
  return {
    mode: 'api',
    switchedStudent,
    coursesCount: data.summary?.coursesCount || (data.courses || []).length,
    tasksCount: syncedTasks.length,
    materialsCount: data.summary?.materialsCount || 0,
    examsCount: canvasExams.length,
  };
}

export async function connectAndSyncCanvas({ token = '', icsUrl = '' } = {}) {
  // Очищаем случайные пробелы, переносы строк и кавычки при вставке токена с телефона
  const cleanToken = String(token || '').replace(/[\s"'<>]+/g, '').trim();
  const cleanIcs = String(icsUrl || '').trim();
  if (cleanToken && cleanToken.length < 20) {
    throw new Error('Похоже, токен скопирован не полностью — проверь, что скопировал всю строку из Canvas');
  }
  const res = await callCanvasEdge({
    action: 'sync',
    canvasBaseUrl: CONFIG.CANVAS_DEFAULT_URL,
    canvasToken: cleanToken || undefined,
    canvasIcsUrl: cleanIcs || undefined,
    save: isAuthenticated(),
  });

  // Если гость ИЛИ синхронизация шла через локальный/Vercel прокси — сохраняем локально для 1-клик обновления
  if ((!isAuthenticated() || !res.savedToCloud) && (cleanToken || cleanIcs)) {
    writeLocalCreds({ token: cleanToken, icsUrl: cleanIcs });
  } else if (isAuthenticated() && res.savedToCloud) {
    writeLocalCreds(null); // токен безопасно лежит в Supabase RLS, в localStorage не дублируем
  }

  // Также сохраняем токен в nf2_integrations (RLS own-row) при синхроне через Vercel,
  // чтобы Telegram-радар оценок и дедлайнов работал автоматически в фоне!
  if (isAuthenticated() && !res.savedToCloud && (cleanToken || cleanIcs) && db.session?.user?.id) {
    const jwt = await getFreshAccessToken();
    if (jwt && CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY) {
      const body = {
        user_id: db.session.user.id,
        canvas_base_url: CONFIG.CANVAS_DEFAULT_URL,
        canvas_last_sync: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      if (cleanToken) body.canvas_token = cleanToken;
      if (cleanIcs) body.canvas_ics_url = cleanIcs;
      fetch(`${CONFIG.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/nf2_integrations?on_conflict=user_id`, {
        method: 'POST',
        headers: {
          apikey: CONFIG.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${jwt}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify(body),
      }).catch(() => {});
    }
  }

  if (res.mode === 'api') {
    return mergeCanvasApiResponse(res);
  }

  // Режим Calendar Feed (.ics URL)
  const parsed = parseCanvasICS(res.icsText || '');
  const added = importManyTasks(parsed);
  db.personal.syncMeta = {
    ...(db.personal.syncMeta || {}),
    canvasConnected: true,
    canvasMode: 'ics',
    canvasLastSync: Date.now(),
    canvasSummary: { mode: 'ics', eventsCount: parsed.length },
  };
  commitPersonalState();
  return { mode: 'ics', added, totalEvents: parsed.length };
}

export async function refreshCanvasSync() {
  const local = readLocalCreds();
  if (!local.token && !local.icsUrl && !isAuthenticated()) {
    throw new Error('Подключи токен Canvas в Профиле');
  }
  return connectAndSyncCanvas({
    token: local.token || '',
    icsUrl: local.icsUrl || '',
  });
}

export async function disconnectCanvas() {
  writeLocalCreds(null);
  if (isAuthenticated()) {
    await callCanvasEdge({ action: 'disconnect' }).catch(() => {});
    const jwt = await getFreshAccessToken();
    if (jwt && db.session?.user?.id && CONFIG.SUPABASE_URL) {
      fetch(`${CONFIG.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/nf2_integrations?user_id=eq.${encodeURIComponent(db.session.user.id)}`, {
        method: 'PATCH',
        headers: {
          apikey: CONFIG.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${jwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ canvas_token: '', canvas_ics_url: '', updated_at: new Date().toISOString() }),
      }).catch(() => {});
    }
  }
  clearCanvasSyncedData();
  db.personal.syncMeta = {
    ...(db.personal.syncMeta || {}),
    canvasConnected: false,
    canvasMode: '',
    canvasLastSync: 0,
    canvasUserId: '',
    canvasUserName: '',
    canvasSummary: null,
  };
  commitPersonalState();
}

// ── Интерактивная шторка подключения и живого синка Canvas LMS ──
export function openCanvasConnectSheet(onSynced) {
  let mode = db.personal.syncMeta?.canvasMode === 'ics' ? 'ics' : 'api';

  const draw = () => {
    const connected = isCanvasConnected();
    const meta = db.personal.syncMeta || {};
    const sum = meta.canvasSummary || {};

    openSheet('Синхронизация canvas.narxoz.kz', `
      <div class="stack">
        ${connected ? `
          <div class="card-subtle stack-sm" style="border-color:var(--green)">
            <div class="between">
              <span class="badge badge-green">${icon('check', 12)} Canvas подключён (${meta.canvasMode === 'ics' ? '.ics' : 'API'})</span>
              <span class="xs muted">${esc(formatRelativeSync(meta.canvasLastSync))}</span>
            </div>
            ${meta.canvasUserName ? `<strong class="small">${esc(meta.canvasUserName)}</strong>` : ''}
            ${sum.coursesCount ? `<p class="xs muted">${sum.coursesCount} курсов · ${sum.tasksCount || 0} заданий · ${sum.materialsCount || 0} файлов</p>` : ''}
            <div class="row" style="gap:8px;margin-top:4px">
              <button type="button" class="btn btn-sm btn-primary" style="flex:1" id="cv-live-refresh">${icon('rotate', 14)} Обновить сейчас</button>
              <button type="button" class="btn btn-sm btn-danger" id="cv-live-disconnect">${icon('trash', 14)} Отключить</button>
            </div>
          </div>` : ''}

        <div class="seg two">
          <button type="button" class="${mode === 'api' ? 'active' : ''}" data-cvtab="api">Полный API (Токен)</button>
          <button type="button" class="${mode === 'ics' ? 'active' : ''}" data-cvtab="ics">Календарь (.ics URL)</button>
        </div>

        ${mode === 'api' ? `
          <div class="card-subtle stack-sm">
            <div class="between">
              <strong class="small">4 тапа на iPhone / Mac (20 сек):</strong>
              <a href="${CONFIG.CANVAS_DEFAULT_URL}/profile/settings" target="_blank" rel="noopener noreferrer" class="xs" style="color:var(--crimson-strong);font-weight:800">
                Открыть Настройки Canvas ↗
              </a>
            </div>
            <p class="xs muted" style="line-height:1.55">
              1. Нажми <strong>«Открыть Настройки Canvas ↗»</strong> (войди если попросит).<br>
              2. Пролистай вниз до <strong>«Утверждённые интеграции»</strong>.<br>
              3. Нажми синюю кнопку <strong>«+ Новый маркер доступа»</strong> → Цель: <code>Narxoz Flow</code> → <strong>Создать</strong>.<br>
              4. Скопируй длинный код и вставь в поле ниже!
            </p>
            <button type="button" class="btn btn-xs btn-soft" data-cvtab="ics" style="align-self:flex-start">
              Нет кнопки маркера? Подключить через .ics календарь →
            </button>
          </div>

          <form id="cv-api-form" class="stack-sm">
            <div class="field">
              <label for="cv-token-in">Access Token из canvas.narxoz.kz</label>
              <input class="input mono small" type="password" id="cv-token-in" placeholder="Вставь токен Canvas..." required>
            </div>
            <p id="cv-sync-err" class="xs auth-err" hidden></p>
            <button type="submit" class="btn btn-primary btn-full" id="cv-sync-go">
              ${icon('link', 15)} Подключить и синхронизировать
            </button>
          </form>
        ` : `
          <div class="card-subtle stack-sm">
            <div class="between">
              <strong class="small">Автообновляемая ссылка календаря:</strong>
              <a href="${CONFIG.CANVAS_DEFAULT_URL}/calendar" target="_blank" rel="noopener noreferrer" class="xs" style="color:var(--crimson-strong);font-weight:800">
                Календарь Canvas ↗
              </a>
            </div>
            <p class="xs muted" style="line-height:1.5">
              Открой <strong>Canvas → Календарь → Канал календаря</strong> и скопируй ссылку <code>https://canvas.narxoz.kz/feeds/calendars/user_...ics</code>.
            </p>
          </div>

          <form id="cv-ics-url-form" class="stack-sm">
            <div class="field">
              <label for="cv-ics-url-in">Ссылка Канала календаря (.ics)</label>
              <input class="input mono small" type="url" id="cv-ics-url-in" placeholder="https://canvas.narxoz.kz/feeds/calendars/user_....ics" required>
            </div>
            <p id="cv-sync-err" class="xs auth-err" hidden></p>
            <button type="submit" class="btn btn-primary btn-full" id="cv-sync-go">
              ${icon('rotate', 15)} Подключить календарь Canvas
            </button>
          </form>
        `}

        <div class="auth-trust" style="margin-top:0">
          <span style="color:var(--green);flex:none">${icon('lock', 15)}</span>
          <span class="xs muted">
            ${isAuthenticated()
              ? 'Токен хранится в твоей приватной строке Supabase под защитой RLS — доступ есть только у тебя.'
              : 'Ты в гостевом режиме — токен сохранится только локально в этом браузере. Войди в аккаунт для облачного хранения.'}
          </span>
        </div>
      </div>
    `, (sh) => {
      sh.querySelectorAll('[data-cvtab]').forEach((b) =>
        b.addEventListener('click', () => { mode = b.dataset.cvtab; draw(); })
      );

      const handleError = (err) => {
        const errEl = sh.querySelector('#cv-sync-err');
        const msg = err.message === 'EDGE_NOT_DEPLOYED'
          ? 'Edge Function canvas-sync ещё не задеплоена в Supabase. Залей файл supabase/functions/canvas-sync/index.ts в Supabase → Edge Functions (и выполни supabase-canvas-sync.sql).'
          : err.message;
        if (errEl) {
          errEl.textContent = msg;
          errEl.hidden = false;
        } else {
          showToast(msg, 'error');
        }
      };

      sh.querySelector('#cv-live-refresh')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = 'Синхронизируем Canvas…';
        try {
          const r = await refreshCanvasSync();
          closeSheet();
          celebrateConfetti();
          showToast(
            r.mode === 'api'
              ? `Canvas обновлён: ${r.coursesCount} курсов, ${r.tasksCount} ДЗ, ${r.materialsCount} файлов!`
              : `Календарь Canvas обновлён (+${r.added} новых дедлайнов)!`,
            'success'
          );
          onSynced?.();
        } catch (err) {
          btn.disabled = false;
          btn.innerHTML = `${icon('rotate', 14)} Обновить сейчас`;
          handleError(err);
        }
      });

      sh.querySelector('#cv-live-disconnect')?.addEventListener('click', async () => {
        await disconnectCanvas();
        showToast('Интеграция с Canvas отключена');
        draw();
        onSynced?.();
      });

      sh.querySelector('#cv-api-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const token = sh.querySelector('#cv-token-in').value.trim();
        const btn = sh.querySelector('#cv-sync-go');
        const errEl = sh.querySelector('#cv-sync-err');
        if (!token) return;
        errEl.hidden = true;
        btn.disabled = true;
        btn.textContent = 'Тянем курсы, оценки и файлы с canvas.narxoz.kz…';
        try {
          const r = await connectAndSyncCanvas({ token });
          closeSheet();
          celebrateConfetti();
          showToast(`Готово! ${r.coursesCount} курсов · ${r.tasksCount} ДЗ · ${r.materialsCount} файлов из Canvas`, 'success');
          onSynced?.();
        } catch (err) {
          btn.disabled = false;
          btn.innerHTML = `${icon('link', 15)} Подключить и синхронизировать`;
          handleError(err);
        }
      });

      sh.querySelector('#cv-ics-url-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const icsUrl = sh.querySelector('#cv-ics-url-in').value.trim();
        const btn = sh.querySelector('#cv-sync-go');
        const errEl = sh.querySelector('#cv-sync-err');
        if (!icsUrl) return;
        errEl.hidden = true;
        btn.disabled = true;
        btn.textContent = 'Загружаем календарь Canvas…';
        try {
          const r = await connectAndSyncCanvas({ icsUrl });
          closeSheet();
          celebrateConfetti();
          showToast(`Календарь подключён! Найдено ${r.totalEvents} событий (+${r.added} новых)`, 'success');
          onSynced?.();
        } catch (err) {
          btn.disabled = false;
          btn.innerHTML = `${icon('rotate', 15)} Подключить календарь Canvas`;
          handleError(err);
        }
      });
    });
  };

  draw();
}
