// Гибридный слой данных: мгновенно работает локально,
// а при заполнении SUPABASE_URL и SUPABASE_ANON_KEY в config.js синхронизирует группу через облако.
import { CONFIG } from './config.js';
import { SUBJECTS, DEFAULT_SCHEDULE, DEFAULT_REVIEWS, DEFAULT_TASKS } from '../data/schedule.js';
import { DEFAULT_TOPICS } from '../data/topics.js';

const LS = {
  users: 'nf_users_v1',
  session: 'nf_session_v1',
  schedule: 'nf_schedule_v1',
  banner: 'nf_banner_v1',
  sharedTasks: 'nf_shared_tasks_v1',
  reviews: 'nf_reviews_v1',
  customTopics: 'nf_custom_topics_v1',
  teachersExtra: 'nf_teachers_extra_v1',
  personal: 'nf_personal_v1',
};

const mem = Object.create(null);
function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return mem[key] ?? fallback; }
}
function write(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch { mem[key] = val; }
}

export function isCloudEnabled() {
  return Boolean(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY);
}

// Простое хэширование пароля (работает и на http:// в локальной сети, и на https://)
export async function hashPassword(str) {
  const salted = `narxoz-flow::${str}`;
  try {
    if (crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salted));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {}
  let h = 2166136261;
  for (let i = 0; i < salted.length; i++) {
    h ^= salted.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 'f_' + Math.abs(h).toString(16);
}

// Чистый REST-запрос к Supabase без сторонних SDK
async function sbFetch(path, { method = 'GET', body, prefer } = {}) {
  if (!isCloudEnabled()) return null;
  const headers = {
    apikey: CONFIG.SUPABASE_ANON_KEY,
    Authorization: `Bearer ${CONFIG.SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
  };
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${CONFIG.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}`);
  const txt = await res.text();
  return txt ? JSON.parse(txt) : null;
}

// Кэш состояния в памяти (сразу заполняется из localStorage)
export const db = {
  users: [],
  currentUser: null,
  schedule: [],
  banner: '',
  sharedTasks: [],
  reviews: [],
  customTopics: [],
  teachersExtra: [],
  personal: {}, // по логину: { tasks: [], doneIds: [], knownCards: [], focusMin: 0 }
};

export async function initDB() {
  db.users = read(LS.users, []);
  // Предустановленный аккаунт админа, чтобы можно было войти сразу
  if (!db.users.some((u) => u.login === CONFIG.ADMIN_LOGIN)) {
    const adminHash = await hashPassword(CONFIG.ADMIN_DEFAULT_PASS);
    db.users.unshift({
      login: CONFIG.ADMIN_LOGIN,
      displayName: 'Ерасыл',
      passHash: adminHash,
      role: 'admin',
      loginCount: 1,
      lastLoginAt: Date.now(),
      createdAt: Date.now(),
    });
    write(LS.users, db.users);
  }

  db.schedule = read(LS.schedule, structuredClone(DEFAULT_SCHEDULE));
  db.banner = read(LS.banner, '');
  db.sharedTasks = read(LS.sharedTasks, structuredClone(DEFAULT_TASKS));
  db.reviews = read(LS.reviews, structuredClone(DEFAULT_REVIEWS));
  db.customTopics = read(LS.customTopics, []);
  db.teachersExtra = read(LS.teachersExtra, []);
  db.personal = read(LS.personal, {});

  const savedLogin = read(LS.session, null);
  if (savedLogin) {
    db.currentUser = db.users.find((u) => u.login === savedLogin) || null;
  }

  if (isCloudEnabled()) {
    await syncFromCloud().catch(() => {});
  }
}

export async function syncFromCloud() {
  if (!isCloudEnabled()) return;
  const [users, kvs, reviews] = await Promise.all([
    sbFetch('nf_users?select=*&order=last_login_at.desc'),
    sbFetch('nf_kv?select=*'),
    sbFetch('nf_reviews?select=*&order=created_at.desc'),
  ]);
  if (Array.isArray(users) && users.length) {
    db.users = users.map((u) => ({
      login: u.login,
      displayName: u.display_name,
      passHash: u.pass_hash,
      role: u.role,
      loginCount: u.login_count,
      lastLoginAt: new Date(u.last_login_at).getTime(),
      createdAt: new Date(u.created_at).getTime(),
    }));
    write(LS.users, db.users);
    if (db.currentUser) {
      db.currentUser = db.users.find((u) => u.login === db.currentUser.login) || db.currentUser;
    }
  }
  if (Array.isArray(kvs)) {
    for (const row of kvs) {
      if (row.key === 'schedule' && Array.isArray(row.value)) { db.schedule = row.value; write(LS.schedule, db.schedule); }
      if (row.key === 'banner' && typeof row.value === 'string') { db.banner = row.value; write(LS.banner, db.banner); }
      if (row.key === 'sharedTasks' && Array.isArray(row.value)) { db.sharedTasks = row.value; write(LS.sharedTasks, db.sharedTasks); }
      if (row.key === 'customTopics' && Array.isArray(row.value)) { db.customTopics = row.value; write(LS.customTopics, db.customTopics); }
      if (row.key === 'teachersExtra' && Array.isArray(row.value)) { db.teachersExtra = row.value; write(LS.teachersExtra, db.teachersExtra); }
    }
  }
  if (Array.isArray(reviews) && reviews.length) {
    db.reviews = reviews.map((r) => ({
      id: r.id,
      teacherId: r.teacher_id,
      rating: r.rating,
      text: r.text,
      authorLogin: r.author_login,
      createdAt: new Date(r.created_at).getTime(),
    }));
    write(LS.reviews, db.reviews);
  }
}

async function saveKV(key, value) {
  if (!isCloudEnabled()) return;
  try {
    await sbFetch('nf_kv', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates',
      body: { key, value, updated_at: new Date().toISOString() },
    });
  } catch {}
}

// ── Авторизация и журнал логинов ──
export function getUser() { return db.currentUser; }
export function isAdmin() { return db.currentUser?.role === 'admin'; }

export async function loginOrRegister({ mode, login, displayName, password }) {
  const cleanLogin = String(login || '').trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '');
  if (cleanLogin.length < 2) return { error: 'Логин — минимум 2 латинские буквы или цифры (например s26077790)' };
  if (!password || password.length < 3) return { error: 'Пароль — минимум 3 символа' };

  if (isCloudEnabled()) await syncFromCloud().catch(() => {});
  const hash = await hashPassword(password);
  const existing = db.users.find((u) => u.login === cleanLogin);

  if (mode === 'login') {
    if (!existing) return { error: 'Такого логина ещё нет — переключись на «Регистрация»' };
    if (existing.passHash !== hash) return { error: 'Неверный пароль' };
    existing.loginCount = (existing.loginCount || 0) + 1;
    existing.lastLoginAt = Date.now();
    write(LS.users, db.users);
    if (isCloudEnabled()) {
      await sbFetch('nf_users', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates',
        body: {
          login: existing.login,
          display_name: existing.displayName,
          pass_hash: existing.passHash,
          role: existing.role,
          login_count: existing.loginCount,
          last_login_at: new Date().toISOString(),
          created_at: new Date(existing.createdAt || Date.now()).toISOString(),
        },
      }).catch(() => {});
    }
    db.currentUser = existing;
    write(LS.session, existing.login);
    return { user: existing };
  }

  // Регистрация
  if (existing) return { error: 'Этот логин уже занят — нажми «Войти»' };
  const name = String(displayName || '').trim() || cleanLogin;
  const role = cleanLogin === CONFIG.ADMIN_LOGIN ? 'admin' : 'student';
  const user = {
    login: cleanLogin,
    displayName: name,
    passHash: hash,
    role,
    loginCount: 1,
    lastLoginAt: Date.now(),
    createdAt: Date.now(),
  };
  db.users.unshift(user);
  write(LS.users, db.users);
  if (isCloudEnabled()) {
    await sbFetch('nf_users', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates',
      body: {
        login: user.login,
        display_name: user.displayName,
        pass_hash: user.passHash,
        role: user.role,
        login_count: 1,
        last_login_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
      },
    }).catch(() => {});
  }
  db.currentUser = user;
  write(LS.session, user.login);
  return { user };
}

export function logout() {
  db.currentUser = null;
  write(LS.session, null);
}

// ── Личные данные текущего пользователя ──
export function getPersonal() {
  const key = db.currentUser?.login || '_guest';
  if (!db.personal[key]) {
    db.personal[key] = { tasks: [], doneIds: [], knownCards: [], focusMin: 0 };
  }
  return db.personal[key];
}
function savePersonal() { write(LS.personal, db.personal); }

export function toggleTaskDone(taskId) {
  const p = getPersonal();
  const idx = p.doneIds.indexOf(taskId);
  if (idx >= 0) p.doneIds.splice(idx, 1); else p.doneIds.push(taskId);
  savePersonal();
}
export function isTaskDone(taskId) {
  return getPersonal().doneIds.includes(taskId);
}

export async function addTask({ subjectId, title, note, due, shared }) {
  const item = {
    id: 't-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
    subjectId,
    title: title.trim(),
    note: (note || '').trim(),
    due: due || '',
    shared: Boolean(shared && isAdmin()),
    author: db.currentUser?.login || 'anon',
  };
  if (item.shared) {
    db.sharedTasks.unshift(item);
    write(LS.sharedTasks, db.sharedTasks);
    await saveKV('sharedTasks', db.sharedTasks);
  } else {
    getPersonal().tasks.unshift(item);
    savePersonal();
  }
  return item;
}

export async function deleteTask(id, isShared) {
  if (isShared) {
    if (!isAdmin()) return;
    db.sharedTasks = db.sharedTasks.filter((t) => t.id !== id);
    write(LS.sharedTasks, db.sharedTasks);
    await saveKV('sharedTasks', db.sharedTasks);
  } else {
    const p = getPersonal();
    p.tasks = p.tasks.filter((t) => t.id !== id);
    savePersonal();
  }
}

export function getAllTasks() {
  return [...db.sharedTasks, ...getPersonal().tasks];
}

// ── Флеш-карточки и статистика фокуса ──
export function markFlashCard(cardKey, known) {
  const p = getPersonal();
  const set = new Set(p.knownCards);
  if (known) set.add(cardKey); else set.delete(cardKey);
  p.knownCards = [...set];
  savePersonal();
}
export function isFlashKnown(cardKey) {
  return getPersonal().knownCards.includes(cardKey);
}
export function addFocusMinutes(mins) {
  const p = getPersonal();
  p.focusMin = (p.focusMin || 0) + mins;
  savePersonal();
}

// ── Предметы, преподаватели и темы ──
export function getSubject(id) {
  return SUBJECTS.find((s) => s.id === id) || SUBJECTS[0];
}
export function getTeachersForSubject(subjectId) {
  const base = getSubject(subjectId).teachers || [];
  const extra = db.teachersExtra.filter((t) => t.subjectId === subjectId);
  return [...base, ...extra];
}
export function getTeacherById(teacherId) {
  for (const s of SUBJECTS) {
    const found = getTeachersForSubject(s.id).find((t) => t.id === teacherId);
    if (found) return { ...found, subjectId: s.id, subjectName: s.name };
  }
  return null;
}

export async function addTeacher({ subjectId, name, role, room }) {
  if (!isAdmin()) return;
  db.teachersExtra.push({
    id: 't-' + Date.now(),
    subjectId,
    name: name.trim(),
    role: role.trim() || 'Преподаватель',
    room: room.trim() || 'Главный корпус',
  });
  write(LS.teachersExtra, db.teachersExtra);
  await saveKV('teachersExtra', db.teachersExtra);
}

export function getTopicsForSubject(subjectId) {
  return [...DEFAULT_TOPICS, ...db.customTopics].filter((t) => t.subjectId === subjectId);
}
export function getTopicById(id) {
  return [...DEFAULT_TOPICS, ...db.customTopics].find((t) => t.id === id) || null;
}

export async function addCustomTopic({ subjectId, title, subtitle, formula, note, q, a }) {
  if (!isAdmin()) return;
  const topic = {
    id: 'ct-' + Date.now(),
    subjectId,
    title: title.trim(),
    subtitle: (subtitle || 'Добавлено админом').trim(),
    level: 'Новое',
    cards: [{ title: 'Главное правило / формула', formula: formula.trim(), note: (note || '').trim() }],
    examples: [],
    flash: q && a ? [{ q: q.trim(), a: a.trim() }] : [],
  };
  db.customTopics.unshift(topic);
  write(LS.customTopics, db.customTopics);
  await saveKV('customTopics', db.customTopics);
  return topic;
}

// ── Отзывы о преподавателях (анонимны для студентов, автор виден админу) ──
export function getReviewsForTeacher(teacherId) {
  return db.reviews.filter((r) => r.teacherId === teacherId).sort((a, b) => b.createdAt - a.createdAt);
}

export async function addReview({ teacherId, rating, text }) {
  const rev = {
    id: 'rev-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
    teacherId,
    rating: Math.max(1, Math.min(5, Number(rating) || 5)),
    text: text.trim(),
    authorLogin: db.currentUser?.login || 'unknown',
    createdAt: Date.now(),
  };
  db.reviews.unshift(rev);
  write(LS.reviews, db.reviews);
  if (isCloudEnabled()) {
    await sbFetch('nf_reviews', {
      method: 'POST',
      body: {
        id: rev.id,
        teacher_id: rev.teacherId,
        rating: rev.rating,
        text: rev.text,
        author_login: rev.authorLogin,
        created_at: new Date(rev.createdAt).toISOString(),
      },
    }).catch(() => {});
  }
  return rev;
}

export async function deleteReview(id) {
  if (!isAdmin()) return;
  db.reviews = db.reviews.filter((r) => r.id !== id);
  write(LS.reviews, db.reviews);
  if (isCloudEnabled()) {
    await sbFetch(`nf_reviews?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
  }
}

// ── Админка: редактирование расписания и баннера ──
export async function updateLesson(lessonId, patch) {
  if (!isAdmin()) return;
  const item = db.schedule.find((l) => l.id === lessonId);
  if (!item) return;
  Object.assign(item, patch);
  write(LS.schedule, db.schedule);
  await saveKV('schedule', db.schedule);
}

export async function setBanner(text) {
  if (!isAdmin()) return;
  db.banner = String(text || '').trim();
  write(LS.banner, db.banner);
  await saveKV('banner', db.banner);
}
