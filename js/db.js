// Гибридный слой данных Narxoz Flow 2.0:
// - Мгновенно работает локально (без стены логина!) + в Telegram Mini App
// - Настоящая авторизация через Supabase Auth (JWT + RLS auth.uid())
// - Настоящая анонимность отзывов через VIEW nf2_public_reviews
// - Синхронизация личного состояния (задачи, GPA, пропуски, SRS карточки, стрики, кастомное расписание)
import { CONFIG } from './config.js';
import { SUBJECTS, CATALOG_TEACHERS, DEFAULT_SCHEDULE, DEFAULT_REVIEWS, DEFAULT_TASKS } from '../data/schedule.js';
import { getTelegramUser } from './telegram.js';
import { formatShortPublicName } from './ui.js';
import { calculateUniversalCourseScore } from './grades-math.js';

// Ленивая подгрузка 55 встроенных тем (288 КБ не тормозят старт!)
const BUILTIN_TOPIC_LOADERS = {
  linalg: () => import('../data/topics/linalg.js'),
  calc1: () => import('../data/topics/calc1.js'),
  algo: () => import('../data/topics/algo.js'),
  english: () => import('../data/topics/english.js'),
  ethics: () => import('../data/topics/ethics.js'),
};
const loadedTopicsCache = {};

export async function ensureTopicsLoaded(subjectId) {
  if (!subjectId || loadedTopicsCache[subjectId] || !BUILTIN_TOPIC_LOADERS[subjectId]) {
    return loadedTopicsCache[subjectId] || [];
  }
  try {
    const mod = await BUILTIN_TOPIC_LOADERS[subjectId]();
    loadedTopicsCache[subjectId] = Array.isArray(mod.default) ? mod.default : [];
  } catch {
    loadedTopicsCache[subjectId] = [];
  }
  return loadedTopicsCache[subjectId];
}

const LS = {
  session: 'nf2_auth_session',
  guestMode: 'nf3_guest_mode',
  profile: 'nf2_profile_local',
  personal: 'nf2_personal_state',
  sharedBanner: 'nf2_shared_banner',
  sharedSchedule: 'nf2_shared_schedule',
  sharedTasks: 'nf2_shared_tasks',
  sharedTopics: 'nf2_shared_topics',
  teachersExtra: 'nf2_teachers_extra',
  reviews: 'nf2_reviews_cache',
  helpfulLocal: 'nf2_helpful_votes',
  examReports: 'nf2_exam_reports_cache',
  examVotes: 'nf2_exam_helpful_votes',
};

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function write(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (err) {
    // Защита от переполнения 5 МБ лимита localStorage на iPhone Safari
    if (key === LS.personal && val && typeof val === 'object') {
      try {
        const trimmed = {
          ...val,
          aiChats: Array.isArray(val.aiChats) ? val.aiChats.slice(0, 12) : [],
          courseMaterials: {},
        };
        localStorage.setItem(key, JSON.stringify(trimmed));
      } catch {}
    }
  }
}

export function isCloudConfigured() {
  return Boolean(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY);
}

function baseUrl() {
  return CONFIG.SUPABASE_URL.replace(/\/$/, '');
}

// ── Состояние в памяти ──
export const db = {
  session: null, // { access_token, refresh_token, expires_at, user }
  profile: {
    displayName: 'Студент',
    major: CONFIG.DEFAULT_MAJOR,
    groupCode: CONFIG.DEFAULT_GROUP,
    role: 'student',
    email: '',
    refCode: '',
    refCount: 0,
    referredBy: null,
  },
  cloudSchemaReady: true,
  banner: '',
  sharedSchedule: [],
  sharedTasks: [],
  sharedTopics: [],
  teachersExtra: [],
  reviews: [],
  helpfulVotes: [],
  examReports: [],
  examVotes: [],
  personal: createDefaultPersonal(),
};

// Динамический академический календарь Narxoz University (Алматы UTC+5) — без хардкода семестра и недели!
export function computeAcademicCalendar(nowDate = new Date()) {
  const alm = new Date(nowDate.getTime() + 5 * 3600000);
  const y = alm.getUTCFullYear();
  const m = alm.getUTCMonth(); // 0..11
  const d = alm.getUTCDate();
  const msDay = 86400000;
  const nowUtcDay = Date.UTC(y, m, d);

  if (m >= 8) {
    // Осень: старт 1 сентября, 15 недель
    const start = Date.UTC(y, 8, 1);
    const week = Math.max(1, Math.min(15, Math.floor((nowUtcDay - start) / (7 * msDay)) + 1));
    return {
      season: 'fall',
      yearLabel: `${y}-${y + 1}`,
      semester: `Осень ${y}-${y + 1}`,
      semesterKz: `Күз ${y}-${y + 1}`,
      semesterEn: `Fall ${y}-${y + 1}`,
      weekNumber: week,
    };
  }
  if (m <= 4) {
    // Весна: старт ~19 января, 15 недель
    const start = Date.UTC(y, 0, 19);
    const week = Math.max(1, Math.min(15, Math.floor(Math.max(0, nowUtcDay - start) / (7 * msDay)) + 1));
    return {
      season: 'spring',
      yearLabel: `${y - 1}-${y}`,
      semester: `Весна ${y - 1}-${y}`,
      semesterKz: `Көктем ${y - 1}-${y}`,
      semesterEn: `Spring ${y - 1}-${y}`,
      weekNumber: week,
    };
  }
  // Лето: июнь–август
  const start = Date.UTC(y, 5, 1);
  const week = Math.max(1, Math.min(8, Math.floor((nowUtcDay - start) / (7 * msDay)) + 1));
  return {
    season: 'summer',
    yearLabel: `${y - 1}-${y}`,
    semester: `Лето ${y - 1}-${y}`,
    semesterKz: `Жаз ${y - 1}-${y}`,
    semesterEn: `Summer ${y - 1}-${y}`,
    weekNumber: week,
  };
}

function createDefaultPersonal() {
  const cal = computeAcademicCalendar();
  // Полностью чистый старт (без фейковых курсов и оценок — всё заполняется после синка Canvas / DU или ручного добавления!)
  return {
    tasks: [],
    doneIds: [],
    srs: {}, // cardKey -> { reps, interval, dueAt, ease }
    focusMin: 0,
    focusBySub: {},
    focusDays: {}, // 'YYYY-MM-DD' -> minutes
    grades: {},
    customSchedule: null, // если студент настроил своё расписание — массив пар
    aiTopics: [], // личные темы, созданные через Gemini AI
    // Narxoz Flow 4.2: управление курсами, универсальные оценки, история AI-чата, планы регистрации А/Б/В
    customCourses: [],
    hiddenCourseIds: [],
    renamedCourses: {},
    aiChats: [], // [{ id, title, createdAt, updatedAt, messages: [{ role, text, ts }] }]
    regPlans: { A: [], B: [], C: [] },
    hiddenRegSubjects: [],
    creditPriceKzt: CONFIG.DEFAULT_CREDIT_PRICE_KZT || 35000,
    courseMaterials: {}, // courseId -> [{ id, module, title, kind, url, downloadUrl, size }]
    courseSyllabi: {}, // courseId -> { courseTitle, gradingScheme, weights, officeHours, teacherEmail, weeks, deadlines, savedAt }
    gradeBreakdown: {}, // courseId -> [{ id, title, groupName, groupWeight, bucket, score, maxScore, due, state, comment, htmlUrl }]
    courseAttendance: {},
    exams: [],
    recentFeedback: [],
    duNotifications: [],
    duMeta: {},
    syncMeta: {
      canvasConnected: false,
      canvasMode: '',
      canvasLastSync: 0,
      canvasUserName: '',
      canvasSummary: null,
      duConnected: false,
      duLastSync: 0,
      duSummary: null,
      weekNumber: cal.weekNumber,
      semester: cal.semester,
    },
    updatedAt: 0,
  };
}

// ── Нативные запросы к Supabase Auth & PostgREST ──
async function authFetch(path, { method = 'POST', body, token } = {}) {
  if (!isCloudConfigured()) throw new Error('Облако не настроено');
  const headers = {
    apikey: CONFIG.SUPABASE_ANON_KEY,
    'Content-Type': 'application/json',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl()}/auth/v1/${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.error_description || data.msg || data.message || `Auth ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

async function ensureFreshToken() {
  if (!db.session?.access_token) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (db.session.expires_at && db.session.expires_at - nowSec < 60 && db.session.refresh_token) {
    try {
      const refreshed = await authFetch('token?grant_type=refresh_token', {
        body: { refresh_token: db.session.refresh_token },
      });
      saveSession(refreshed);
    } catch {
      clearSession();
      return null;
    }
  }
  return db.session?.access_token || null;
}

async function restFetch(path, { method = 'GET', body, prefer, requireAuth = false } = {}) {
  if (!isCloudConfigured()) return null;
  const token = await ensureFreshToken();
  if (requireAuth && !token) throw new Error('Нужен вход в аккаунт');
  const headers = {
    apikey: CONFIG.SUPABASE_ANON_KEY,
    Authorization: `Bearer ${token || CONFIG.SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
  };
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${baseUrl()}/rest/v1/${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    const err = new Error(`Supabase ${res.status}: ${txt.slice(0, 140)}`);
    err.status = res.status;
    throw err;
  }
  const txt = await res.text();
  return txt ? JSON.parse(txt) : null;
}

function saveSession(raw) {
  if (!raw?.access_token) return;
  const expiresAt = raw.expires_at || (Math.floor(Date.now() / 1000) + Number(raw.expires_in || 3600));
  db.session = {
    access_token: raw.access_token,
    refresh_token: raw.refresh_token || db.session?.refresh_token || '',
    expires_at: expiresAt,
    user: raw.user || db.session?.user || null,
  };
  write(LS.session, db.session);
}

function clearSession() {
  db.session = null;
  db.profile.role = 'student';
  db.profile.email = '';
  write(LS.session, null);
  write(LS.profile, db.profile);
}

// Обработка OAuth-возврата (Google) из URL hash до запуска роутера
export async function consumeOAuthCallback() {
  const hash = window.location.hash || '';
  if (!hash.includes('access_token=')) return false;
  const params = new URLSearchParams(hash.slice(1));
  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token') || '';
  const expires_in = Number(params.get('expires_in') || 3600);
  if (!access_token) return false;
  saveSession({ access_token, refresh_token, expires_in });
  exitGuestMode();
  try {
    const user = await authFetch('user', { method: 'GET', token: access_token });
    saveSession({ ...db.session, user });
  } catch {}
  history.replaceState(null, '', '#today');
  return true;
}

export async function initDB() {
  db.session = read(LS.session, null);
  const savedProfile = read(LS.profile, null);
  const tgUser = getTelegramUser();
  const cleanGroup = savedProfile?.groupCode && !/IT-1/i.test(savedProfile.groupCode)
    ? savedProfile.groupCode
    : CONFIG.DEFAULT_GROUP;
  const savedEmail = savedProfile?.email || db.session?.user?.email || '';
  const loginHandle = savedEmail.includes('@') ? savedEmail.split('@')[0] : '';
  const rawDisplay = savedProfile?.displayName || '';
  const resolvedDisplay = (rawDisplay && rawDisplay !== 'Студент')
    ? rawDisplay
    : (loginHandle || tgUser?.displayName || 'Студент');
  db.profile = {
    displayName: resolvedDisplay,
    major: savedProfile?.major || CONFIG.DEFAULT_MAJOR,
    groupCode: cleanGroup,
    role: 'student', // Роль админа ВСЕГДА подтверждается только с сервера Supabase!
    email: savedEmail,
    refCode: savedProfile?.refCode || '',
    refCount: Number(savedProfile?.refCount) || 0,
    referredBy: savedProfile?.referredBy || null,
  };

  db.banner = '';
  db.sharedSchedule = read(LS.sharedSchedule, structuredClone(DEFAULT_SCHEDULE));
  db.sharedTasks = read(LS.sharedTasks, structuredClone(DEFAULT_TASKS));
  db.sharedTopics = read(LS.sharedTopics, []);
  db.teachersExtra = read(LS.teachersExtra, []);
  db.reviews = read(LS.reviews, structuredClone(DEFAULT_REVIEWS)).filter((r) => !/^rev-[1-5]$/.test(r.id));
  db.helpfulVotes = read(LS.helpfulLocal, []);
  db.examReports = read(LS.examReports, []);
  db.examVotes = read(LS.examVotes, []);

  const savedPersonal = read(LS.personal, null);
  db.personal = mergePersonal(createDefaultPersonal(), savedPersonal);

  await consumeOAuthCallback();

  if (isCloudConfigured()) {
    await syncFromCloud().catch(() => {});
  }
}

function mergePersonal(base, incoming) {
  if (!incoming || typeof incoming !== 'object') return base;
  return {
    ...base,
    ...incoming,
    grades: { ...base.grades, ...(incoming.grades || {}) },
    srs: { ...(incoming.srs || {}) },
    focusBySub: { ...(incoming.focusBySub || {}) },
    focusDays: { ...(incoming.focusDays || {}) },
    tasks: Array.isArray(incoming.tasks) ? incoming.tasks : [],
    doneIds: Array.isArray(incoming.doneIds) ? incoming.doneIds : [],
    aiTopics: Array.isArray(incoming.aiTopics) ? incoming.aiTopics : [],
    customCourses: Array.isArray(incoming.customCourses) ? incoming.customCourses : [],
    hiddenCourseIds: Array.isArray(incoming.hiddenCourseIds) ? incoming.hiddenCourseIds : [],
    renamedCourses: { ...(incoming.renamedCourses || {}) },
    aiChats: Array.isArray(incoming.aiChats) ? incoming.aiChats : [],
    regPlans: { A: [], B: [], C: [], ...(incoming.regPlans || {}) },
    hiddenRegSubjects: Array.isArray(incoming.hiddenRegSubjects) ? incoming.hiddenRegSubjects : [],
    courseMaterials: { ...(incoming.courseMaterials || {}) },
    courseSyllabi: { ...(incoming.courseSyllabi || {}) },
    gradeBreakdown: { ...(incoming.gradeBreakdown || {}) },
    courseAttendance: { ...(incoming.courseAttendance || {}) },
    exams: Array.isArray(incoming.exams) ? incoming.exams : [],
    recentFeedback: Array.isArray(incoming.recentFeedback) ? incoming.recentFeedback : [],
    duNotifications: Array.isArray(incoming.duNotifications) ? incoming.duNotifications : [],
    duMeta: { ...(incoming.duMeta || {}) },
    syncMeta: { ...base.syncMeta, ...(incoming.syncMeta || {}) },
  };
}

export async function syncFromCloud() {
  if (!isCloudConfigured()) return;
  try {
    const [kvs, teachers, reviews, examRows] = await Promise.all([
      restFetch('nf2_shared_kv?select=*'),
      restFetch('nf2_teachers?select=*&order=created_at.desc'),
      restFetch('nf2_public_reviews?select=*&order=created_at.desc'),
      restFetch('nf2_public_exam_reports?select=*&order=helpful_count.desc,created_at.desc').catch(() => null),
    ]);
    db.cloudSchemaReady = true;

    if (Array.isArray(kvs)) {
      for (const row of kvs) {
        if (row.key === 'banner' && typeof row.value === 'string') { db.banner = row.value; write(LS.sharedBanner, db.banner); }
        if (row.key === 'schedule' && Array.isArray(row.value)) { db.sharedSchedule = row.value; write(LS.sharedSchedule, db.sharedSchedule); }
        if (row.key === 'sharedTasks' && Array.isArray(row.value)) { db.sharedTasks = row.value; write(LS.sharedTasks, db.sharedTasks); }
        if (row.key === 'sharedTopics' && Array.isArray(row.value)) { db.sharedTopics = row.value; write(LS.sharedTopics, db.sharedTopics); }
      }
    }

    if (Array.isArray(teachers)) {
      db.teachersExtra = teachers.map((t) => ({
        id: t.id, subjectId: t.subject_id, name: t.name, role: t.role, room: t.room,
      }));
      write(LS.teachersExtra, db.teachersExtra);
    }

    if (Array.isArray(reviews)) {
      const cloudMapped = reviews.map((r) => ({
        id: r.id,
        teacherId: r.teacher_id,
        rating: r.rating,
        clarity: r.clarity ?? r.rating,
        difficulty: r.difficulty ?? 3,
        fairness: r.fairness ?? r.rating,
        wouldTakeAgain: r.would_take_again ?? true,
        tags: Array.isArray(r.tags) ? r.tags : [],
        text: r.text,
        helpfulCount: r.helpful_count || 0,
        isMine: Boolean(r.is_mine),
        createdAt: new Date(r.created_at).getTime(),
      }));
      // Если в облаке уже есть отзывы — показываем их (и подмешиваем стартовые только если облако совсем пустое)
      db.reviews = cloudMapped.length ? cloudMapped : structuredClone(DEFAULT_REVIEWS);
      write(LS.reviews, db.reviews);
    }

    if (Array.isArray(examRows)) {
      db.examReports = examRows.map((r) => ({
        id: r.id,
        subjectId: r.subject_id,
        teacherId: r.teacher_id || '',
        teacherName: r.teacher_name || '',
        examType: r.exam_type || 'rk1',
        format: r.format || 'mixed',
        semester: r.semester || 'Осень 2026',
        strictness: r.strictness || 'normal',
        difficulty: r.difficulty || 3,
        questions: Array.isArray(r.questions) ? r.questions : [],
        advice: r.advice || '',
        authorTag: r.author_tag || '',
        helpfulCount: r.helpful_count || 0,
        isMine: Boolean(r.is_mine),
        createdAt: new Date(r.created_at).getTime(),
      }));
      write(LS.examReports, db.examReports);
    }

    // Если пользователь авторизован — тянем его профиль и личное состояние
    if (isAuthenticated()) {
      await syncAuthenticatedUser();
    }
  } catch (err) {
    if (err?.status === 404 || String(err?.message).includes('42P01')) {
      db.cloudSchemaReady = false;
    }
  }
}

async function syncAuthenticatedUser() {
  const uid = db.session?.user?.id;
  if (!uid) return;
  try {
    const [profiles, states] = await Promise.all([
      restFetch(`nf2_profiles?id=eq.${uid}&select=*`, { requireAuth: true }),
      restFetch(`nf2_user_state?user_id=eq.${uid}&select=*`, { requireAuth: true }),
    ]);
    const prof = Array.isArray(profiles) ? profiles[0] : null;
    const sessEmail = db.session?.user?.email || db.profile.email || '';
    const loginHandle = sessEmail.includes('@') ? sessEmail.split('@')[0] : '';
    if (prof) {
      const serverName = String(prof.display_name || '').trim();
      const effectiveName = (serverName && serverName !== 'Студент')
        ? serverName
        : (loginHandle || db.profile.displayName || 'Студент');
      db.profile = {
        displayName: effectiveName,
        major: prof.major || db.profile.major,
        groupCode: prof.group_code || db.profile.groupCode,
        role: prof.role === 'admin' ? 'admin' : 'student',
        email: sessEmail,
        refCode: prof.ref_code || db.profile.refCode || '',
        refCount: Number(prof.ref_count) || 0,
        referredBy: prof.referred_by || null,
      };
      write(LS.profile, db.profile);
    } else if (loginHandle && (!db.profile.displayName || db.profile.displayName === 'Студент')) {
      db.profile.displayName = loginHandle;
      db.profile.email = sessEmail;
      write(LS.profile, db.profile);
    }
    if (!db.profile.referredBy) {
      claimPendingReferral().catch(() => {});
    }
    const st = Array.isArray(states) ? states[0] : null;
    if (st?.state) {
      const merged = mergeCloudAndLocalPersonal(db.personal, st.state);
      const localWasAhead = (db.personal.updatedAt || 0) > (st.state.updatedAt || 0);
      const extraDone = merged.doneIds.length > (Array.isArray(st.state.doneIds) ? st.state.doneIds.length : 0);
      db.personal = merged;
      write(LS.personal, db.personal);
      if (localWasAhead || extraDone) {
        await pushPersonalToCloud().catch(() => {});
      }
    } else if (!st && db.personal.updatedAt > 0) {
      await pushPersonalToCloud();
    }
  } catch {}
}

// Умное слияние состояния (телефон + ноутбук + Telegram-бот) без потери галочек и офлайн-задач!
function mergeCloudAndLocalPersonal(local, cloud) {
  const localTs = Number(local?.updatedAt) || 0;
  const cloudTs = Number(cloud?.updatedAt) || 0;
  const primary = cloudTs >= localTs ? cloud : local;
  const secondary = cloudTs >= localTs ? local : cloud;
  const base = mergePersonal(createDefaultPersonal(), primary);

  // 1) Объединяем выполненные задачи (union), чтобы галочки из Telegram/офлайна никогда не откатывались
  const doneSet = new Set([...(Array.isArray(primary?.doneIds) ? primary.doneIds : []), ...(Array.isArray(secondary?.doneIds) ? secondary.doneIds : [])]);
  base.doneIds = [...doneSet];

  // 2) Сохраняем личные (не-Canvas) задачи с обоих устройств без дублей
  const taskMap = new Map();
  for (const tk of Array.isArray(primary?.tasks) ? primary.tasks : []) if (tk?.id) taskMap.set(tk.id, tk);
  for (const tk of Array.isArray(secondary?.tasks) ? secondary.tasks : []) {
    if (tk?.id && tk.source !== 'canvas' && !taskMap.has(tk.id)) taskMap.set(tk.id, tk);
  }
  base.tasks = [...taskMap.values()];

  // 3) Объединяем AI-конспекты и чаты по id
  const topicMap = new Map();
  for (const tp of [...(Array.isArray(secondary?.aiTopics) ? secondary.aiTopics : []), ...(Array.isArray(primary?.aiTopics) ? primary.aiTopics : [])]) {
    if (tp?.id) topicMap.set(tp.id, tp);
  }
  base.aiTopics = [...topicMap.values()];

  const chatMap = new Map();
  for (const ch of [...(Array.isArray(secondary?.aiChats) ? secondary.aiChats : []), ...(Array.isArray(primary?.aiChats) ? primary.aiChats : [])]) {
    if (!ch?.id) continue;
    const prev = chatMap.get(ch.id);
    if (!prev || (ch.updatedAt || 0) >= (prev.updatedAt || 0)) chatMap.set(ch.id, ch);
  }
  base.aiChats = [...chatMap.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 30);

  // 4) Сохраняем оба снимка (canvasSnap + duSnap) для оценок и максимальные минуты фокуса
  const grades = { ...(secondary?.grades || {}), ...(primary?.grades || {}) };
  for (const [cid, sg] of Object.entries(secondary?.grades || {})) {
    const pg = primary?.grades?.[cid];
    if (pg && sg) {
      grades[cid] = {
        ...sg,
        ...pg,
        canvasSnap: pg.canvasSnap || sg.canvasSnap,
        duSnap: pg.duSnap || sg.duSnap,
      };
    }
  }
  base.grades = grades;
  base.focusMin = Math.max(Number(primary?.focusMin) || 0, Number(secondary?.focusMin) || 0);
  const fDays = { ...(secondary?.focusDays || {}) };
  for (const [k, v] of Object.entries(primary?.focusDays || {})) fDays[k] = Math.max(Number(fDays[k]) || 0, Number(v) || 0);
  base.focusDays = fDays;
  base.updatedAt = Math.max(localTs, cloudTs);
  return base;
}

// ── Авторизация (Supabase Auth) + Режим просмотра без аккаунта ──
export function isAuthenticated() { return Boolean(db.session?.access_token && db.session?.user?.id); }
export function isAdmin() { return isAuthenticated() && db.profile?.role === 'admin'; }

export function isGuestMode() {
  try { return localStorage.getItem(LS.guestMode) === '1'; } catch { return false; }
}
export function enterGuestMode() {
  try { localStorage.setItem(LS.guestMode, '1'); } catch {}
}
export function exitGuestMode() {
  try { localStorage.removeItem(LS.guestMode); } catch {}
}
export function shouldShowAuthGate() {
  return !isAuthenticated() && !isGuestMode();
}

// Извлекаем чистый логин (например s26000000) для отображения в собственном Профиле (публично НЕ раскрывается!)
export function getLoginHandle() {
  const mail = String(db.session?.user?.email || db.profile?.email || '').trim();
  if (!mail) return '';
  return mail.includes('@') ? mail.split('@')[0] : mail;
}

// Если студент вводит эску (например s26000000) без @, автоматически добавляем @narxoz.kz
export function normalizeLoginToEmail(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean) return '';
  if (clean.includes('@')) return clean;
  if (/^[a-z0-9._-]{3,40}$/i.test(clean)) {
    return `${clean}@${CONFIG.UNIVERSITY_EMAIL_DOMAIN || 'narxoz.kz'}`;
  }
  return clean;
}

// Регистрация строго через студенческую эску Narxoz (без личной Gmail/Mail.ru почты!)
export function isValidNarxozSignupId(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean) return false;
  if (clean.includes('@')) {
    return /^[smd][0-9]{5,12}@narxoz\.kz$/i.test(clean);
  }
  return /^[smd][0-9]{5,12}$/i.test(clean);
}

export async function signUpWithEmail({ email, password, displayName }) {
  const rawInput = String(email || '').trim().toLowerCase();
  if (!isValidNarxozSignupId(rawInput)) {
    if (rawInput.includes('@') && !rawInput.endsWith('@narxoz.kz')) {
      return { error: 'Личную почту (Gmail / Mail.ru и др.) вводить не нужно — регистрируйся строго по своей эске Narxoz (например: s26000000)!' };
    }
    return { error: 'Введи свою студенческую эску Narxoz (например: s26000000 — буква s и цифры)' };
  }
  const cleanEmail = normalizeLoginToEmail(rawInput);
  if (!password || password.length < 6) return { error: 'Пароль — минимум 6 символов' };

  const loginHandle = cleanEmail.split('@')[0];
  const cleanName = String(displayName || '').trim() || loginHandle;

  try {
    const data = await authFetch('signup', {
      body: {
        email: cleanEmail,
        password,
        data: { display_name: cleanName },
      },
    });
    // Supabase может вернуть access_token как в корне, так и внутри data.session
    const sess = data?.access_token
      ? data
      : (data?.session?.access_token ? { ...data.session, user: data.user || data.session.user } : null);

    if (sess) {
      resetPersonalForAccountSwitch(sess.user?.id);
      saveSession(sess);
      exitGuestMode();
      db.profile.displayName = cleanName;
      db.profile.email = cleanEmail;
      write(LS.profile, db.profile);
      await syncFromCloud().catch(() => {});
      // Гарантируем, что в профиле сразу показывается логин/имя, а не «Студент»
      if (!db.profile.displayName || db.profile.displayName === 'Студент') {
        await updateLocalProfile({ displayName: cleanName }).catch(() => {});
      }
      return { ok: true };
    }

    // Мгновенный авто-вход сразу после регистрации (если signup не вернул токен напрямую)
    const autoIn = await signInWithEmail({ email: cleanEmail, password });
    if (autoIn.ok) {
      await updateLocalProfile({ displayName: cleanName }).catch(() => {});
      return { ok: true };
    }

    return { ok: true, confirmEmail: true, resolvedEmail: cleanEmail };
  } catch (err) {
    // Если аккаунт с таким логином уже создан — пробуем сразу войти с введённым паролем
    if (/already registered|already exists/i.test(String(err.message || ''))) {
      const autoIn = await signInWithEmail({ email: cleanEmail, password });
      if (autoIn.ok) return { ok: true };
      return { error: 'Эта эска уже зарегистрирована — перейди во вкладку «Вход» или нажми «Забыли пароль?»' };
    }
    return { error: err.message };
  }
}

export async function signInWithEmail({ email, password }) {
  const cleanEmail = normalizeLoginToEmail(email);
  if (!cleanEmail || !password) return { error: 'Заполни логин / email и пароль' };
  try {
    const data = await authFetch('token?grant_type=password', {
      body: { email: cleanEmail, password },
    });
    resetPersonalForAccountSwitch(data?.user?.id);
    saveSession(data);
    exitGuestMode();
    db.profile.email = cleanEmail;
    await syncFromCloud().catch(() => {});
    return { ok: true };
  } catch (err) {
    return { error: err.message.includes('Invalid login') ? 'Неверный логин или пароль' : err.message };
  }
}

export async function resetPasswordEmail(email) {
  const cleanEmail = normalizeLoginToEmail(email);
  if (!cleanEmail.includes('@')) return { error: 'Укажи корректную эску или email' };
  try {
    await authFetch('recover', { body: { email: cleanEmail } });
    return { ok: true, email: cleanEmail };
  } catch (err) {
    return { error: err.message || 'Не удалось отправить письмо для сброса пароля' };
  }
}

function resetPersonalForAccountSwitch(nextUid) {
  const prevUid = db.session?.user?.id || '';
  if (nextUid && prevUid && prevUid !== nextUid) {
    db.personal = createDefaultPersonal();
    write(LS.personal, db.personal);
    try { localStorage.removeItem('nf3_canvas_local_creds'); } catch {}
  }
}

export function resetLocalUserData() {
  db.personal = createDefaultPersonal();
  db.profile = {
    displayName: 'Студент',
    major: CONFIG.DEFAULT_MAJOR,
    groupCode: CONFIG.DEFAULT_GROUP,
    role: 'student',
    email: '',
    refCode: '',
    refCount: 0,
    referredBy: null,
  };
  write(LS.personal, db.personal);
  write(LS.profile, db.profile);
  for (const k of ['nf3_canvas_local_creds', 'nf4_stream_chats_cache', 'nf4_poll_cache_v1', 'nf4_reg_sections_extra']) {
    try { localStorage.removeItem(k); } catch {}
  }
}

export async function applyExternalSession(sess) {
  if (!sess?.access_token || !sess?.user?.id) return false;
  resetPersonalForAccountSwitch(sess.user.id);
  saveSession(sess);
  exitGuestMode();
  db.profile.email = sess.user.email || db.profile.email || '';
  await syncFromCloud().catch(() => {});
  return true;
}

export async function signOut() {
  const token = db.session?.access_token;
  if (token) {
    authFetch('logout', { token }).catch(() => {});
  }
  clearSession();
  // Защита приватности на общих компьютерах кампуса: полностью очищаем личные данные и токены при выходе!
  resetLocalUserData();
  exitGuestMode();
}

export async function updateLocalProfile({ displayName, major, groupCode }) {
  if (displayName) db.profile.displayName = displayName.trim();
  if (major) db.profile.major = major.trim();
  if (groupCode) db.profile.groupCode = groupCode.trim();
  write(LS.profile, db.profile);

  if (isAuthenticated() && db.cloudSchemaReady) {
    await restFetch(`nf2_profiles?id=eq.${db.session.user.id}`, {
      method: 'PATCH',
      requireAuth: true,
      body: {
        display_name: db.profile.displayName,
        major: db.profile.major,
        group_code: db.profile.groupCode,
      },
    }).catch(() => {});
  }
}

export async function getFreshAccessToken() {
  return ensureFreshToken();
}

export async function createTelegramLinkCode() {
  if (!isAuthenticated()) throw new Error('Сначала войди в облачный аккаунт Narxoz Flow');
  const code = await restFetch('rpc/nf2_create_tg_link_code', {
    method: 'POST',
    requireAuth: true,
    body: {},
  });
  if (!code || typeof code !== 'string') throw new Error('Выполни миграцию supabase-telegram-bot.sql в Supabase');
  return code;
}

// ── Живой календарь (WebCal), Рефералы, Founder Analytics и Тариф Retake (4.4) ──
const PENDING_REF_KEY = 'nf4_pending_ref_code';

export function captureReferralFromUrl(extraCode = '') {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = extraCode || params.get('ref') || '';
    const clean = String(raw).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length >= 4 && clean.length <= 16) {
      localStorage.setItem(PENDING_REF_KEY, clean);
      return clean;
    }
  } catch {}
  return '';
}

export async function claimPendingReferral() {
  if (!isAuthenticated() || !db.cloudSchemaReady) return null;
  let code = '';
  try { code = localStorage.getItem(PENDING_REF_KEY) || ''; } catch {}
  if (!code) return null;
  const res = await restFetch('rpc/nf4_claim_referral', {
    method: 'POST',
    requireAuth: true,
    body: { p_code: code },
  }).catch(() => null);
  if (res && (res.ok || res.reason === 'already_claimed' || res.reason === 'not_found')) {
    try { localStorage.removeItem(PENDING_REF_KEY); } catch {}
  }
  return res;
}

export async function getOrCreateCalendarToken(rotate = false) {
  if (!isAuthenticated()) throw new Error('Сначала войди в аккаунт Narxoz Flow');
  const tok = await restFetch('rpc/nf4_get_or_create_cal_token', {
    method: 'POST',
    requireAuth: true,
    body: { p_rotate: Boolean(rotate) },
  });
  if (!tok || typeof tok !== 'string') throw new Error('Не удалось получить ссылку календаря');
  return tok;
}

export async function fetchFounderAnalytics() {
  if (!isAdmin()) throw new Error('Доступ только для администратора');
  return restFetch('rpc/nf4_founder_analytics', {
    method: 'POST',
    requireAuth: true,
    body: {},
  });
}

export function getCreditPriceKzt() {
  const n = Number(db.personal.creditPriceKzt);
  return Number.isFinite(n) && n >= 5000 ? Math.round(n) : (CONFIG.DEFAULT_CREDIT_PRICE_KZT || 35000);
}

export function setCreditPriceKzt(val) {
  const clean = Math.max(5000, Math.min(250000, Math.round(Number(val) || 35000)));
  db.personal.creditPriceKzt = clean;
  savePersonal();
  return clean;
}

export function commitPersonalState() {
  savePersonal();
}

// ── Личное состояние (localStorage + автосинк в Supabase с дебаунсом) ──
let pushTimer = null;
function savePersonal() {
  db.personal.updatedAt = Date.now();
  write(LS.personal, db.personal);
  if (isAuthenticated() && db.cloudSchemaReady) {
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => { pushPersonalToCloud().catch(() => {}); }, 700);
  }
}

async function pushPersonalToCloud() {
  const uid = db.session?.user?.id;
  if (!uid || !db.cloudSchemaReady) return;
  await restFetch('nf2_user_state', {
    method: 'POST',
    requireAuth: true,
    prefer: 'resolution=merge-duplicates',
    body: {
      user_id: uid,
      state: db.personal,
      updated_at: new Date().toISOString(),
    },
  });
}

// ── Расписание (общие пары группы + персональный конструктор) ──
export function getSchedule() {
  return Array.isArray(db.personal.customSchedule) ? db.personal.customSchedule : db.sharedSchedule;
}
export function isUsingCustomSchedule() {
  return Array.isArray(db.personal.customSchedule);
}
export function ensureCustomSchedule() {
  if (!Array.isArray(db.personal.customSchedule)) {
    db.personal.customSchedule = structuredClone(db.sharedSchedule);
  }
  return db.personal.customSchedule;
}
export function upsertPersonalLesson(lesson) {
  const list = ensureCustomSchedule();
  const idx = list.findIndex((x) => x.id === lesson.id);
  if (idx >= 0) list[idx] = { ...list[idx], ...lesson };
  else list.push({ id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, canceled: false, ...lesson });
  savePersonal();
}
export function deletePersonalLesson(id) {
  const list = ensureCustomSchedule();
  db.personal.customSchedule = list.filter((x) => x.id !== id);
  savePersonal();
}
export function replacePersonalSchedule(lessons) {
  db.personal.customSchedule = lessons.map((l, i) => {
    const subjectId = l.subjectId || matchSubjectByName(l.subjectName);
    return {
      id: l.id || `imp-${Date.now()}-${i}`,
      day: Math.max(1, Math.min(6, Number(l.day) || 1)),
      start: l.start || '08:00',
      end: l.end || '09:15',
      subjectId,
      room: String(l.room || '').trim() || 'Главный корпус',
      teacherId: l.teacherId || matchTeacherByName(l.teacherName, subjectId),
      type: l.type || 'Пара',
      canceled: Boolean(l.canceled),
    };
  });
  savePersonal();
}

// Добавление пар к уже существующему расписанию (для 2-го скриншота с iPhone без потери 1-го!)
export function appendPersonalSchedule(lessons) {
  const existing = Array.isArray(db.personal.customSchedule) ? [...db.personal.customSchedule] : [];
  const seen = new Set(existing.map((l) => `${Number(l.day)}|${l.start}|${l.subjectId}`));
  let added = 0;
  for (let i = 0; i < lessons.length; i++) {
    const l = lessons[i];
    const subjectId = l.subjectId || matchSubjectByName(l.subjectName);
    const day = Math.max(1, Math.min(6, Number(l.day) || 1));
    const start = l.start || '08:00';
    const key = `${day}|${start}|${subjectId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    existing.push({
      id: l.id || `imp-${Date.now()}-${i}`,
      day,
      start,
      end: l.end || '09:15',
      subjectId,
      room: String(l.room || '').trim() || 'Главный корпус',
      teacherId: l.teacherId || matchTeacherByName(l.teacherName, subjectId),
      type: l.type || 'Пара',
      canceled: Boolean(l.canceled),
    });
    added++;
  }
  db.personal.customSchedule = existing;
  savePersonal();
  return { added, total: existing.length };
}

// Авто-склейка ручного курса («Матан II») с синхронизированным курсом Canvas/DU («MATH1004 Математический анализ II») без дублей!
const COURSE_ALIAS_GROUPS = [
  ['math1001', 'линал', 'линейная алгебра', 'linear algebra'],
  ['math1002', 'матан 1', 'матан i', 'математический анализ 1', 'математический анализ i', 'calculus 1', 'calculus i'],
  ['math1003', 'дискретка', 'дискретная математика', 'discrete math'],
  ['math1004', 'матан 2', 'матан ii', 'математический анализ 2', 'математический анализ ii', 'calculus 2', 'calculus ii'],
  ['css1001', 'аип', 'алгоритмизация', 'programming'],
  ['css1002', 'ооп', 'объектно-ориентированное', 'object-oriented'],
  ['ict1214', 'икт', 'информационно-коммуникацион', 'ict'],
  ['enl1010', 'иностранный язык', 'английский', 'english'],
  ['ged1111', 'этика', 'академическое письмо', 'ethics'],
];

function normTitleKey(str) {
  return String(str || '').toLowerCase().replace(/[^a-z0-9а-яёәіңғүұқөһ]+/gi, ' ').trim();
}

function sameCourseFuzzy(a, b) {
  const aCode = String(a?.code || '').toUpperCase().match(/[A-Z]{2,5}\d{3,4}/)?.[0] || '';
  const bCode = String(b?.code || '').toUpperCase().match(/[A-Z]{2,5}\d{3,4}/)?.[0] || '';
  if (aCode && bCode && aCode === bCode) return true;
  const an = normTitleKey(`${a?.code || ''} ${a?.name || ''}`);
  const bn = normTitleKey(`${b?.code || ''} ${b?.name || ''}`);
  if (!an || !bn) return false;
  if (an === bn || (an.length >= 6 && bn.includes(an)) || (bn.length >= 6 && an.includes(bn))) return true;
  for (const grp of COURSE_ALIAS_GROUPS) {
    if (grp.some((k) => an.includes(k)) && grp.some((k) => bn.includes(k))) return true;
  }
  return false;
}

export function adoptMatchingManualCourses(existingList, incomingEntry) {
  if (!Array.isArray(existingList) || !incomingEntry?.id) return existingList;
  const targetId = incomingEntry.id;
  const dupes = existingList.filter((c) =>
    c?.id && c.id !== targetId && (c.manual || String(c.id).startsWith('man-') || String(c.id).startsWith('sub-'))
    && sameCourseFuzzy(c, incomingEntry)
  );
  if (!dupes.length) return existingList;

  for (const dup of dupes) {
    const oldId = dup.id;
    if (db.personal.grades?.[oldId]) {
      db.personal.grades[targetId] = { ...db.personal.grades[oldId], ...(db.personal.grades[targetId] || {}) };
      delete db.personal.grades[oldId];
    }
    if (Array.isArray(db.personal.tasks)) {
      for (const tk of db.personal.tasks) if (tk.subjectId === oldId) tk.subjectId = targetId;
    }
    if (Array.isArray(db.personal.customSchedule)) {
      for (const l of db.personal.customSchedule) if (l.subjectId === oldId) l.subjectId = targetId;
    }
    if (Array.isArray(db.personal.aiTopics)) {
      for (const tp of db.personal.aiTopics) if (tp.subjectId === oldId) tp.subjectId = targetId;
    }
  }
  const dupeIds = new Set(dupes.map((d) => d.id));
  return existingList.filter((c) => !dupeIds.has(c.id));
}
function matchTeacherByName(name, subjectId) {
  const q = String(name || '').trim().toLowerCase();
  if (q) {
    const surname = q.split(/\s+/)[0];
    const found = getAllTeachers().find((t) => t.name.toLowerCase().includes(surname));
    if (found) return found.id;
  }
  const subTeachers = getTeachersForSubject(subjectId);
  return subTeachers[0]?.id || '';
}
export function resetPersonalSchedule() {
  db.personal.customSchedule = null;
  savePersonal();
}
export function matchSubjectByName(name) {
  const clean = String(name || '').trim();
  const s = clean.toLowerCase();
  if (!clean) return 'general';
  // 1) Сначала ищем среди реальных курсов студента
  const existing = (db.personal.customCourses || []).find((c) => {
    const cn = String(c.name || '').toLowerCase();
    const cc = String(c.code || '').toLowerCase();
    return (cc && s.includes(cc)) || (cn && (s.includes(cn) || cn.includes(s)));
  });
  if (existing) return existing.id;

  // 2) Встроенные ID (для автоматического подключения 55 конспектов, если предмет реально совпадает)
  if (/линал|линейн|math1001/.test(s)) return ensureCourseExists({ id: 'linalg', code: 'MATH1001', name: clean || 'Линейная алгебра' });
  if (/матан.*1|математический анализ\s*i\b|math1002/.test(s)) return ensureCourseExists({ id: 'calc1', code: 'MATH1002', name: clean || 'Математический анализ I' });
  if (/алго|программ|java|css1001/.test(s)) return ensureCourseExists({ id: 'algo', code: 'CSS1001', name: clean || 'Алгоритмизация и программирование' });
  if (/этик|письм|ged1111/.test(s)) return ensureCourseExists({ id: 'ethics', code: 'GED1111', name: clean || 'Этические принципы и письмо' });
  if (/иностр|англ|english|enl1010/.test(s)) return ensureCourseExists({ id: 'english', code: 'ENL1010', name: clean || 'Иностранный язык' });

  // 3) Любая другая дисциплина любого факультета (Финансы, Право, Экономика, Маркетинг и т.д.) — создаём реальный курс!
  const codeMatch = clean.toUpperCase().match(/\b([A-Z]{2,5}\d{3,4}(?:-[A-Z0-9]+)*)\b/);
  const slug = (codeMatch ? codeMatch[1] : clean).toLowerCase().replace(/[^a-z0-9а-яёәіңғүұқөһ]+/gi, '-').replace(/^-|-$/g, '').slice(0, 28) || `sub-${Date.now().toString(36)}`;
  return ensureCourseExists({ id: `sub-${slug}`, code: codeMatch ? codeMatch[1] : '', name: clean });
}

function ensureCourseExists({ id, code = '', name }) {
  if (!Array.isArray(db.personal.customCourses)) db.personal.customCourses = [];
  const found = db.personal.customCourses.find((c) => c.id === id);
  if (!found) {
    db.personal.customCourses.push({
      id,
      code,
      name: String(name || id).trim(),
      short: String(name || id).trim().slice(0, 18),
      credits: 5,
    });
  }
  return id;
}

export function addManualCourse({ name, code = '', credits = 5, gradingScheme = '2rk' }) {
  const cleanName = String(name || '').trim();
  if (!cleanName) return null;
  const cleanCode = String(code || '').trim().toUpperCase();
  const slug = (cleanCode || cleanName).toLowerCase().replace(/[^a-z0-9а-яёәіңғүұқөһ]+/gi, '-').replace(/^-|-$/g, '').slice(0, 24);
  const id = `man-${slug || 'course'}-${Date.now().toString(36).slice(-4)}`;
  if (!Array.isArray(db.personal.customCourses)) db.personal.customCourses = [];
  const cr = Math.max(0, Math.min(12, Number(credits) || 5));
  db.personal.customCourses.push({
    id,
    code: cleanCode,
    name: cleanName,
    short: cleanName.length > 18 ? `${cleanName.slice(0, 16)}…` : cleanName,
    credits: cr,
    manual: true,
  });
  db.personal.grades[id] = {
    rk1: 80, rk2: 85, exam: 85,
    credits: cr,
    gradingScheme: ['2rk', '1rk', 'summative'].includes(gradingScheme) ? gradingScheme : '2rk',
  };
  savePersonal();
  return id;
}

// Поделиться расписанием с одногруппником в 1 клик (компактный код)
export function encodeScheduleShare() {
  const compact = getSchedule().map((l) => [l.day, l.start, l.end, l.subjectId, l.room, l.type, l.teacherId || '']);
  return btoa(unescape(encodeURIComponent(JSON.stringify(compact))));
}
export function decodeScheduleShare(code) {
  const arr = JSON.parse(decodeURIComponent(escape(atob(String(code || '').trim()))));
  if (!Array.isArray(arr) || !arr.length) throw new Error('Неверный код расписания');
  return arr.map((r, i) => ({
    id: `sh-${Date.now()}-${i}`,
    day: Number(r[0]) || 1,
    start: r[1] || '08:00',
    end: r[2] || '09:15',
    subjectId: r[3] || SUBJECTS[0].id,
    room: r[4] || '',
    type: r[5] || 'Пара',
    teacherId: r[6] || '',
    canceled: false,
  }));
}

// ── Задачи и Canvas дедлайны ──
export function getAllTasks() {
  return [...db.sharedTasks, ...db.personal.tasks];
}
export function isTaskDone(id) { return db.personal.doneIds.includes(id); }
export function toggleTaskDone(id) {
  const i = db.personal.doneIds.indexOf(id);
  if (i >= 0) db.personal.doneIds.splice(i, 1);
  else db.personal.doneIds.push(id);
  savePersonal();
  return i < 0;
}
export async function addTask({ subjectId, title, note, due, priority = 'med', shared = false }) {
  const item = {
    id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    subjectId,
    title: String(title || '').trim(),
    note: String(note || '').trim(),
    due: due || '',
    priority,
    shared: Boolean(shared && isAdmin()),
  };
  if (item.shared) {
    db.sharedTasks.unshift(item);
    write(LS.sharedTasks, db.sharedTasks);
    await adminSaveKV('sharedTasks', db.sharedTasks);
  } else {
    db.personal.tasks.unshift(item);
    savePersonal();
  }
  return item;
}
export function importManyTasks(items) {
  let added = 0;
  const existingKeys = new Set(getAllTasks().map((t) => `${t.title.toLowerCase()}|${t.due}`));
  for (const it of items) {
    const key = `${String(it.title || '').toLowerCase()}|${it.due || ''}`;
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);
    db.personal.tasks.unshift({
      id: `cv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      subjectId: it.subjectId || SUBJECTS[0].id,
      title: String(it.title).trim(),
      note: String(it.note || '').trim(),
      due: it.due || '',
      priority: it.priority || 'med',
      shared: false,
    });
    added++;
  }
  if (added) savePersonal();
  return added;
}
export async function deleteTask(id, isShared) {
  if (isShared) {
    if (!isAdmin()) return;
    db.sharedTasks = db.sharedTasks.filter((t) => t.id !== id);
    write(LS.sharedTasks, db.sharedTasks);
    await adminSaveKV('sharedTasks', db.sharedTasks);
  } else {
    db.personal.tasks = db.personal.tasks.filter((t) => t.id !== id);
    savePersonal();
  }
}

// ── Умные флеш-карточки (Spaced Repetition SM-2 lite) ──
export function getFlashState(cardKey) {
  return db.personal.srs[cardKey] || null;
}
export function isFlashMastered(cardKey) {
  const st = db.personal.srs[cardKey];
  return Boolean(st && st.reps >= 1 && st.dueAt > Date.now());
}
export function rateFlashCard(cardKey, rating) {
  // rating: 'again' | 'hard' | 'good'
  const cur = db.personal.srs[cardKey] || { reps: 0, interval: 0, ease: 2.5 };
  let reps = cur.reps;
  let interval = cur.interval;
  let ease = cur.ease || 2.5;

  if (rating === 'again') {
    reps = 0;
    interval = 0;
    ease = Math.max(1.3, ease - 0.2);
  } else if (rating === 'hard') {
    reps = Math.max(1, reps);
    interval = Math.max(1, Math.round((interval || 1) * 1.2));
    ease = Math.max(1.3, ease - 0.05);
  } else {
    reps += 1;
    if (reps === 1) interval = 1;
    else if (reps === 2) interval = 4;
    else interval = Math.round(interval * ease);
    ease = Math.min(3.0, ease + 0.1);
  }

  db.personal.srs[cardKey] = {
    reps,
    interval,
    ease,
    dueAt: Date.now() + interval * 86400000,
    lastRated: Date.now(),
  };
  savePersonal();
}
export function getSubjectStudyStats(subjectId) {
  const topics = getTopicsForSubject(subjectId);
  let total = 0;
  let mastered = 0;
  let dueToday = 0;
  const now = Date.now();
  for (const tp of topics) {
    (tp.flash || []).forEach((_, i) => {
      total++;
      const st = db.personal.srs[`${tp.id}:${i}`];
      if (st && st.reps >= 1 && st.dueAt > now) mastered++;
      else if (st && st.dueAt <= now) dueToday++;
    });
  }
  return { total, mastered, dueToday };
}

// ── GPA, оценки РК1/РК2/Экзамен и Пропуски (Retake Alert) ──
export function getSubjectGrade(subjectId) {
  if (!db.personal.grades[subjectId]) {
    const sub = getSubject(subjectId);
    db.personal.grades[subjectId] = {
      rk1: 80, rk2: 85, exam: 85,
      credits: sub.credits || 5,
      absences: 0,
      maxAbsences: sub.maxAbsences || 6,
    };
  }
  return db.personal.grades[subjectId];
}
export function updateSubjectGrade(subjectId, patch) {
  const g = getSubjectGrade(subjectId);
  Object.assign(g, patch);
  savePersonal();
}
export function computeSemesterGPA() {
  let weighted = 0;
  let totalCredits = 0;
  let scholarshipSafe = true;
  let retakeRiskCount = 0;
  let realCount = 0;
  const rows = [];

  const hiddenSet = new Set(Array.isArray(db.personal.hiddenCourseIds) ? db.personal.hiddenCourseIds : []);
  const renamed = db.personal.renamedCourses || {};
  const customList = Array.isArray(db.personal.customCourses) ? db.personal.customCourses : [];
  // Полностью пустой старт: считаем GPA ТОЛЬКО по реальным курсам студента (из Canvas, DU или добавленным вручную)
  const allSubs = customList
    .filter((s) => s && !hiddenSet.has(s.id))
    .map((s) => (renamed[s.id] ? { ...s, name: renamed[s.id], short: renamed[s.id].slice(0, 18) } : s));

  for (const s of allSubs) {
    const g = getSubjectGrade(s.id);
    const breakdown = Array.isArray(db.personal.gradeBreakdown?.[s.id]) ? db.personal.gradeBreakdown[s.id] : [];
    const sc = calculateUniversalCourseScore(g, breakdown);
    const rawCredits = g.credits ?? s.credits;
    const credits = rawCredits === 0 ? 0 : Math.max(1, Number(rawCredits) || 5);
    const scoreForGpa = sc.currentPct !== null ? sc.currentPct : sc.total;
    const effGrade = sc.hasRealData ? calculateUniversalCourseScore({ ...g, summativeScore: scoreForGpa, manualSaved: true }, breakdown).grade : sc.grade;

    if (sc.hasRealData && credits > 0) {
      realCount++;
      weighted += sc.grade.gpa * credits;
      totalCredits += credits;
      if ((sc.currentPct ?? sc.total) < 70) scholarshipSafe = false;
      if (sc.failedAdmission || sc.failedExam) retakeRiskCount++;
    }
    rows.push({
      subject: s,
      g,
      score: sc,
      admission: sc.admission,
      total: sc.total,
      currentPct: sc.currentPct,
      hasRealData: sc.hasRealData,
      grade: effGrade,
      failedAdmission: sc.failedAdmission,
      failedExam: sc.failedExam,
    });
  }

  // Если курсы уже есть, но реальных оценок ещё нет — показываем предварительный расчёт по What-If
  if (!realCount && rows.length) {
    for (const r of rows) {
      const rawCr = r.g.credits ?? r.subject.credits;
      const cr = rawCr === 0 ? 0 : Math.max(1, Number(rawCr) || 5);
      if (cr <= 0) continue;
      weighted += r.score.grade.gpa * cr;
      totalCredits += cr;
      if (r.score.total < 70) scholarshipSafe = false;
      if (r.score.failedAdmission || r.score.failedExam) retakeRiskCount++;
    }
  }

  return {
    gpa: totalCredits ? weighted / totalCredits : 0,
    totalCredits,
    scholarshipSafe,
    retakeRiskCount,
    hasRealData: realCount > 0,
    rows,
  };
}

// ── Фокус и 7-дневный стрик ──
export function todayKey(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function addFocusMinutes(mins, subjectId = '') {
  db.personal.focusMin = (db.personal.focusMin || 0) + mins;
  const k = todayKey(0);
  db.personal.focusDays[k] = (db.personal.focusDays[k] || 0) + mins;
  if (subjectId) {
    db.personal.focusBySub[subjectId] = (db.personal.focusBySub[subjectId] || 0) + mins;
  }
  savePersonal();
}
export function getFocusStreak() {
  let streak = 0;
  for (let i = 0; i < 60; i++) {
    const mins = db.personal.focusDays[todayKey(-i)] || 0;
    if (mins > 0) streak++;
    else if (i > 0) break;
  }
  return streak;
}

// ── Предметы, Темы (ленивая загрузка без 288 КБ на старте + AI + общие) ──
export function getSubject(id) {
  const renamed = db.personal.renamedCourses || {};
  const found = (db.personal.customCourses || []).find((c) => c.id === id)
    || SUBJECTS.find((s) => s.id === id)
    || { id: id || 'general', code: '', name: id && id !== 'general' ? String(id) : 'Общее', short: id && id !== 'general' ? String(id).slice(0, 16) : 'Общее', color: '#D41333', credits: 5 };
  if (found && renamed[found.id]) {
    return { ...found, name: renamed[found.id], short: renamed[found.id].slice(0, 18) };
  }
  return found;
}
export function getTopicsForSubject(subjectId) {
  const built = loadedTopicsCache[subjectId] || [];
  return [...db.personal.aiTopics, ...db.sharedTopics, ...built].filter((t) => t.subjectId === subjectId);
}
export function getTopicById(id) {
  const allLoaded = Object.values(loadedTopicsCache).flat();
  return [...db.personal.aiTopics, ...db.sharedTopics, ...allLoaded].find((t) => t.id === id) || null;
}

// Управление курсами: переименование, удаление, восстановление
export function renameCourse(courseId, newName) {
  const clean = String(newName || '').trim();
  if (!courseId) return;
  if (!db.personal.renamedCourses) db.personal.renamedCourses = {};
  if (clean) db.personal.renamedCourses[courseId] = clean;
  else delete db.personal.renamedCourses[courseId];
  savePersonal();
}
export function deleteCourse(courseId) {
  if (!courseId) return;
  if (!Array.isArray(db.personal.hiddenCourseIds)) db.personal.hiddenCourseIds = [];
  if (!db.personal.hiddenCourseIds.includes(courseId)) db.personal.hiddenCourseIds.push(courseId);
  savePersonal();
}
export function restoreHiddenCourses() {
  db.personal.hiddenCourseIds = [];
  savePersonal();
}

// Анонимный авторский бейдж («Имя Ф.»)
export function getPublicAuthorTag() {
  const dn = String(db.profile.displayName || '').trim();
  const safeDisplay = /^[smd]\d{4,}$/i.test(dn) ? '' : dn;
  return formatShortPublicName(safeDisplay || db.personal.duMeta?.fullName || db.personal.syncMeta?.canvasUserName || '');
}

// История диалогов универсального AI-Агента
export function getAiChats() {
  if (!Array.isArray(db.personal.aiChats)) db.personal.aiChats = [];
  return db.personal.aiChats;
}
export function createAiChat(title = 'Новый диалог') {
  const chat = {
    id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    title: String(title).slice(0, 48),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [],
  };
  getAiChats().unshift(chat);
  if (db.personal.aiChats.length > 25) db.personal.aiChats = db.personal.aiChats.slice(0, 25);
  savePersonal();
  return chat;
}
export function saveAiChatMessages(chatId, messages, title) {
  const list = getAiChats();
  let chat = list.find((c) => c.id === chatId);
  if (!chat) {
    chat = createAiChat(title || 'Диалог');
  }
  chat.messages = Array.isArray(messages) ? messages.slice(-40) : [];
  if (title) chat.title = String(title).slice(0, 48);
  chat.updatedAt = Date.now();
  list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  savePersonal();
  return chat;
}
export function deleteAiChat(chatId) {
  db.personal.aiChats = getAiChats().filter((c) => c.id !== chatId);
  savePersonal();
}

// Планы регистрации А / Б / В
export function saveRegPlan(planKey, codes) {
  if (!db.personal.regPlans) db.personal.regPlans = { A: [], B: [], C: [] };
  db.personal.regPlans[planKey] = Array.from(new Set(Array.isArray(codes) ? codes : []));
  savePersonal();
}
export function toggleHideRegSubject(courseCode) {
  if (!Array.isArray(db.personal.hiddenRegSubjects)) db.personal.hiddenRegSubjects = [];
  const idx = db.personal.hiddenRegSubjects.indexOf(courseCode);
  if (idx >= 0) db.personal.hiddenRegSubjects.splice(idx, 1);
  else db.personal.hiddenRegSubjects.push(courseCode);
  savePersonal();
}
export function savePersonalAITopic(topic) {
  db.personal.aiTopics.unshift(topic);
  savePersonal();
  return topic;
}
export function deletePersonalAITopic(id) {
  db.personal.aiTopics = db.personal.aiTopics.filter((t) => t.id !== id);
  savePersonal();
}

// ── Преподаватели Narxoz (имя + предмет, без ролей «лектор/практик») ──
const SUBJECT_COLOR_MAP = {
  linalg: '#D41333',
  calc1: '#EA580C',
  math1004: '#EA580C',
  math1003: '#F59E0B',
  algo: '#2563EB',
  css1002: '#2563EB',
  ict1214: '#0284C7',
  ethics: '#7C3AED',
  english: '#0D9488',
};

export function getAllTeachers() {
  const seen = new Set();
  const list = [];
  const pushOne = (t) => {
    const cleanName = String(t.name || '').trim();
    if (!cleanName) return;
    const subName = String(t.subjectName || getSubject(t.subjectId)?.name || t.subjectId || 'Предмет').trim();
    const dedupeKey = `${cleanName.toLowerCase()}|${subName.toLowerCase()}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    list.push({
      id: t.id,
      subjectId: t.subjectId || 'other',
      subjectName: subName,
      subjectShort: subName.length > 22 ? `${subName.slice(0, 20)}…` : subName,
      name: cleanName,
      color: SUBJECT_COLOR_MAP[t.subjectId] || '#D41333',
    });
  };

  for (const t of db.teachersExtra || []) {
    const subMatch = SUBJECTS.find((s) => s.id === t.subjectId);
    pushOne({
      ...t,
      subjectName: t.subjectName || (t.room && t.room !== 'Главный корпус' ? t.room : subMatch?.name || t.subjectId),
    });
  }
  for (const t of CATALOG_TEACHERS) {
    pushOne(t);
  }
  return list;
}
export function getTeachersForSubject(subjectId) {
  return getAllTeachers().filter((t) => t.subjectId === subjectId);
}
export function getTeacherById(id) {
  return getAllTeachers().find((t) => t.id === id) || null;
}
export function getReviewsForTeacher(teacherId) {
  return db.reviews
    .filter((r) => r.teacherId === teacherId)
    .sort((a, b) => (b.helpfulCount || 0) - (a.helpfulCount || 0) || b.createdAt - a.createdAt);
}
export function getTeacherStats(teacherId) {
  const list = getReviewsForTeacher(teacherId);
  if (!list.length) {
    return { count: 0, avg: 0, clarity: 0, difficulty: 0, fairness: 0, takeAgainPct: 0, topTags: [] };
  }
  const sum = (fn) => list.reduce((acc, r) => acc + fn(r), 0);
  const tagMap = {};
  for (const r of list) {
    for (const tg of r.tags || []) tagMap[tg] = (tagMap[tg] || 0) + 1;
  }
  const topTags = Object.entries(tagMap).sort((a, b) => b[1] - a[1]).slice(0, 4);
  return {
    count: list.length,
    avg: sum((r) => r.rating) / list.length,
    clarity: sum((r) => r.clarity || r.rating) / list.length,
    difficulty: sum((r) => r.difficulty || 3) / list.length,
    fairness: sum((r) => r.fairness || r.rating) / list.length,
    takeAgainPct: Math.round((list.filter((r) => r.wouldTakeAgain !== false).length / list.length) * 100),
    topTags,
  };
}

export async function addTeacher({ subjectId = 'other', subjectName = '', name }) {
  const cleanName = String(name || '').trim();
  const cleanSub = String(subjectName || getSubject(subjectId)?.name || 'Дисциплина').trim();
  const item = {
    id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    subjectId,
    subjectName: cleanSub,
    name: cleanName,
    role: '',
    room: cleanSub, // Храним название предмета в room для совместимости с колонками nf2_teachers
  };
  db.teachersExtra.unshift(item);
  write(LS.teachersExtra, db.teachersExtra);
  if (isAuthenticated() && db.cloudSchemaReady) {
    await restFetch('nf2_teachers', {
      method: 'POST',
      requireAuth: true,
      body: {
        id: item.id,
        subject_id: item.subjectId,
        name: item.name,
        role: '',
        room: cleanSub,
        created_by: db.session.user.id,
      },
    }).catch(() => {});
  }
  return item;
}

export async function adminBulkAddTeachers(entries = []) {
  const existing = new Set(getAllTeachers().map((t) => `${t.name.toLowerCase()}|${t.subjectName.toLowerCase()}`));
  let added = 0;
  for (const e of entries) {
    const cleanName = String(e.name || '').trim();
    const cleanSub = String(e.subjectName || '').trim() || 'Дисциплина';
    if (!cleanName) continue;
    const key = `${cleanName.toLowerCase()}|${cleanSub.toLowerCase()}`;
    if (existing.has(key)) continue;
    existing.add(key);
    await addTeacher({ subjectId: e.subjectId || 'other', subjectName: cleanSub, name: cleanName });
    added++;
  }
  return added;
}

export async function submitReview({ teacherId, rating, clarity, difficulty, fairness, wouldTakeAgain, tags, text }) {
  const rev = {
    id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    teacherId,
    rating: Math.max(1, Math.min(5, Number(rating) || 5)),
    clarity: Math.max(1, Math.min(5, Number(clarity) || 5)),
    difficulty: Math.max(1, Math.min(5, Number(difficulty) || 3)),
    fairness: Math.max(1, Math.min(5, Number(fairness) || 5)),
    wouldTakeAgain: Boolean(wouldTakeAgain),
    tags: Array.isArray(tags) ? tags.slice(0, 3) : [],
    text: String(text || '').trim(),
    helpfulCount: 0,
    isMine: true,
    createdAt: Date.now(),
  };

  // Заменяем предыдущий свой отзыв на этого же препода (1 честный отзыв на препода)
  db.reviews = [rev, ...db.reviews.filter((r) => !(r.teacherId === teacherId && r.isMine))];
  write(LS.reviews, db.reviews);

  if (isAuthenticated() && db.cloudSchemaReady) {
    await restFetch('nf2_reviews?on_conflict=teacher_id,user_id', {
      method: 'POST',
      requireAuth: true,
      prefer: 'resolution=merge-duplicates',
      body: {
        id: rev.id,
        teacher_id: rev.teacherId,
        user_id: db.session.user.id,
        rating: rev.rating,
        clarity: rev.clarity,
        difficulty: rev.difficulty,
        fairness: rev.fairness,
        would_take_again: rev.wouldTakeAgain,
        tags: rev.tags,
        text: rev.text,
      },
    }).catch(() => {});
  }
  return rev;
}

export async function deleteReview(reviewId) {
  db.reviews = db.reviews.filter((r) => r.id !== reviewId);
  write(LS.reviews, db.reviews);
  if (isAuthenticated() && db.cloudSchemaReady) {
    await restFetch(`nf2_reviews?id=eq.${encodeURIComponent(reviewId)}`, {
      method: 'DELETE',
      requireAuth: true,
    }).catch(() => {});
  }
}

export function hasVotedHelpful(reviewId) {
  return db.helpfulVotes.includes(reviewId);
}
export async function toggleHelpfulReview(reviewId) {
  const rev = db.reviews.find((r) => r.id === reviewId);
  if (!rev) return;
  const voted = hasVotedHelpful(reviewId);
  if (voted) {
    db.helpfulVotes = db.helpfulVotes.filter((id) => id !== reviewId);
    rev.helpfulCount = Math.max(0, (rev.helpfulCount || 1) - 1);
  } else {
    db.helpfulVotes.push(reviewId);
    rev.helpfulCount = (rev.helpfulCount || 0) + 1;
  }
  write(LS.helpfulLocal, db.helpfulVotes);
  write(LS.reviews, db.reviews);

  if (isAuthenticated() && db.cloudSchemaReady) {
    const cnt = await restFetch('rpc/nf2_toggle_helpful', {
      method: 'POST',
      requireAuth: true,
      body: { p_review_id: reviewId },
    }).catch(() => null);
    if (typeof cnt === 'number') {
      rev.helpfulCount = cnt;
      write(LS.reviews, db.reviews);
    }
  }
}

export async function reportReview(reviewId) {
  if (isAuthenticated() && db.cloudSchemaReady) {
    await restFetch('rpc/nf2_report_review', {
      method: 'POST',
      requireAuth: true,
      body: { p_review_id: reviewId },
    }).catch(() => {});
  }
}

// ── Банк «Что спрашивали» (РК1 / РК2 / Final / Квизы — 100% анонимно) ──
export function getExamReports({ subjectId = '', teacherId = '', examType = '', format = '', query = '' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  return db.examReports
    .filter((r) => {
      if (subjectId && r.subjectId !== subjectId) return false;
      if (teacherId && r.teacherId !== teacherId) return false;
      if (examType && r.examType !== examType) return false;
      if (format && r.format !== format) return false;
      if (!q) return true;
      const hay = `${r.teacherName} ${(r.questions || []).join(' ')} ${r.advice} ${r.semester}`.toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => (b.helpfulCount || 0) - (a.helpfulCount || 0) || b.createdAt - a.createdAt);
}

export function getExamReportCountForSubject(subjectId) {
  return db.examReports.filter((r) => r.subjectId === subjectId).length;
}

export async function addExamReport({
  subjectId, teacherId, teacherName, examType, format, semester,
  strictness, difficulty, questions, advice, authorTag,
}) {
  const cleanQuestions = (Array.isArray(questions) ? questions : [])
    .map((q) => String(q || '').trim().replace(/^[-•*\d.)]+\s*/, ''))
    .filter((q) => q.length >= 2)
    .slice(0, 20);
  if (!cleanQuestions.length) throw new Error('Добавь хотя бы 1 вопрос или тему');

  const tc = teacherId ? getTeacherById(teacherId) : null;
  const item = {
    id: `ex-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    subjectId,
    teacherId: tc?.id || '',
    teacherName: (tc?.name || String(teacherName || '').trim()),
    examType: examType || 'rk1',
    format: format || 'mixed',
    semester: String(semester || 'Осень 2026').trim(),
    strictness: strictness || 'normal',
    difficulty: Math.max(1, Math.min(5, Number(difficulty) || 3)),
    questions: cleanQuestions,
    advice: String(advice || '').trim(),
    authorTag: String(authorTag || '').trim(),
    helpfulCount: 0,
    isMine: true,
    createdAt: Date.now(),
  };

  db.examReports.unshift(item);
  write(LS.examReports, db.examReports);

  if (isCloudConfigured()) {
    await restFetch('nf2_exam_reports', {
      method: 'POST',
      body: {
        id: item.id,
        subject_id: item.subjectId,
        teacher_id: item.teacherId,
        teacher_name: item.teacherName,
        user_id: isAuthenticated() ? db.session.user.id : null,
        exam_type: item.examType,
        format: item.format,
        semester: item.semester,
        strictness: item.strictness,
        difficulty: item.difficulty,
        questions: item.questions,
        advice: item.advice,
        author_tag: item.authorTag,
      },
    }).catch(() => {});
  }
  return item;
}

export function hasVotedExamReport(id) {
  return db.examVotes.includes(id);
}

export async function toggleExamReportHelpful(id) {
  const item = db.examReports.find((r) => r.id === id);
  if (!item) return;
  const voted = hasVotedExamReport(id);
  const delta = voted ? -1 : 1;
  if (voted) {
    db.examVotes = db.examVotes.filter((x) => x !== id);
    item.helpfulCount = Math.max(0, (item.helpfulCount || 1) - 1);
  } else {
    db.examVotes.push(id);
    item.helpfulCount = (item.helpfulCount || 0) + 1;
  }
  write(LS.examVotes, db.examVotes);
  write(LS.examReports, db.examReports);

  if (isCloudConfigured()) {
    const cnt = await restFetch('rpc/nf2_vote_exam_report', {
      method: 'POST',
      body: { p_report_id: id, p_delta: delta },
    }).catch(() => null);
    if (typeof cnt === 'number') {
      item.helpfulCount = cnt;
      write(LS.examReports, db.examReports);
    }
  }
}

export async function flagExamReport(id) {
  if (isCloudConfigured()) {
    await restFetch('rpc/nf2_flag_exam_report', {
      method: 'POST',
      body: { p_report_id: id },
    }).catch(() => {});
  }
}

export async function deleteExamReport(id) {
  db.examReports = db.examReports.filter((r) => r.id !== id);
  write(LS.examReports, db.examReports);
  if (isAuthenticated()) {
    await restFetch(`nf2_exam_reports?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      requireAuth: true,
    }).catch(() => {});
  }
}

// ── Безопасные админ-действия (проверяются RLS-политикой nf2_is_admin() на сервере!) ──
async function adminSaveKV(key, value) {
  if (!isAdmin() || !db.cloudSchemaReady) return;
  await restFetch('nf2_shared_kv', {
    method: 'POST',
    requireAuth: true,
    prefer: 'resolution=merge-duplicates',
    body: { key, value, updated_at: new Date().toISOString() },
  }).catch(() => {});
}

export async function adminSetBanner(text) {
  if (!isAdmin()) return;
  db.banner = String(text || '').trim();
  write(LS.sharedBanner, db.banner);
  await adminSaveKV('banner', db.banner);
}
export async function adminUpdateGroupLesson(lessonId, patch) {
  if (!isAdmin()) return;
  const item = db.sharedSchedule.find((l) => l.id === lessonId);
  if (!item) return;
  Object.assign(item, patch);
  write(LS.sharedSchedule, db.sharedSchedule);
  await adminSaveKV('schedule', db.sharedSchedule);
}
export async function adminAddSharedTopic({ subjectId, title, subtitle, formula, note, q, a }) {
  if (!isAdmin()) return;
  const topic = {
    id: `ct-${Date.now()}`,
    subjectId,
    title: String(title || '').trim(),
    subtitle: String(subtitle || 'Добавлено куратором').trim(),
    level: 'Новое',
    cards: [{ title: 'Главное правило / формула', formula: String(formula || '').trim(), note: String(note || '').trim() }],
    examples: [],
    flash: q && a ? [{ q: String(q).trim(), a: String(a).trim() }] : [],
  };
  db.sharedTopics.unshift(topic);
  write(LS.sharedTopics, db.sharedTopics);
  await adminSaveKV('sharedTopics', db.sharedTopics);
  return topic;
}
