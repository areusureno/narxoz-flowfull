// Supabase Edge Function: Telegram-бот Narxoz Flow 4.4 (@narxozflow_bot)
// Возможности:
//   - GET ?status=1 -> безопасная диагностика (без утечки секретов)
//   - GET/POST ?setup=1 -> 1-клик авто-настройка Webhook (message + callback_query), меню команд и кнопки Mini App
//   - POST ?webapp-auth=1 -> криптографическая проверка Telegram Mini App initData (HMAC-SHA256) -> авто-вход за 0.5 сек!
//   - Интерактивный главный пульт (inline-кнопки без спама в чате): Пары (Сегодня/Завтра/Неделя),
//     Дедлайны (с галочкой «✅ Закрыть» прямо из Telegram), Оценки & GPA, Риск Retake в ₸,
//     Сверка Canvas ↔ AIS DU, Живой календарь WebCal, Настройка уведомлений.
//   - Умный AI-чат (/ask или любой обычный вопрос в личке) с контекстом твоих курсов, оценок и ДЗ!
//   - 🎙 Голосовое -> задача · 📸 Фото доски / #конспект -> AI-конспект прямо в Narxoz Flow
//   - Cron: morning (07:30), evening (21:30), radar (каждые 30 мин) с учётом личных тумблеров tg_prefs.
//   - Авто-пинг DU (du-ping) ПОЛНОСТЬЮ ОТКЛЮЧЁН — никакого спама!

const ALMATY_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_NAMES = ['', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
const DAY_SHORT = ['', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const SUBJECT_NAMES: Record<string, string> = {
  linalg: 'Линейная алгебра',
  calc1: 'Математический анализ I',
  algo: 'АиП',
  ethics: 'Этика и письмо',
  english: 'Иностранный язык',
};
const CODE_HUMAN_NAMES: Record<string, string> = {
  MATH1001: 'Линейная алгебра',
  MATH1002: 'Математический анализ I',
  MATH1003: 'Дискретная математика',
  MATH1004: 'Математический анализ II',
  CSS1001: 'АиП',
  CSS1002: 'ООП',
  ENL1010: 'Иностранный язык',
  ICT1214: 'ИКТ',
  GED1111: 'Этика и письмо',
  ECN1001: 'Микроэкономика',
  ECN1002: 'Макроэкономика',
  FIN1001: 'Финансы',
  FIN2001: 'Корпоративные финансы',
  ACC1001: 'Бухгалтерский учёт',
  MGT1001: 'Менеджмент',
  MKT1001: 'Маркетинг',
  LAW1001: 'Основы права',
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function jsonRes(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload, null, 2), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function getEnv() {
  const sbUrl = (Deno.env.get('SUPABASE_URL') || 'https://pcaroixxpeefkzkxzlci.supabase.co').replace(/\/+$/, '');
  return {
    botToken: (Deno.env.get('TELEGRAM_BOT_TOKEN') || '').trim(),
    miniAppUrl: (Deno.env.get('MINI_APP_URL') || 'https://narxoz-flow.vercel.app').replace(/\/+$/, ''),
    geminiKey: (Deno.env.get('GEMINI_API_KEY') || '').trim(),
    cronSecret: (Deno.env.get('CRON_SECRET') || '').trim(),
    sbUrl,
    sbKey: (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim(),
  };
}

function sbHeaders(sbKey: string) {
  return { apikey: sbKey, Authorization: `Bearer ${sbKey}`, 'Content-Type': 'application/json' };
}

async function sbGet(path: string) {
  const { sbUrl, sbKey } = getEnv();
  if (!sbUrl || !sbKey) return [];
  const res = await fetch(`${sbUrl}/rest/v1/${path}`, { headers: sbHeaders(sbKey) });
  if (!res.ok) return [];
  return res.json().catch(() => []);
}

async function sbUpsert(table: string, body: Record<string, unknown>) {
  const { sbUrl, sbKey } = getEnv();
  if (!sbUrl || !sbKey) return;
  await fetch(`${sbUrl}/rest/v1/${table}`, {
    method: 'POST',
    headers: { ...sbHeaders(sbKey), Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify(body),
  });
}

async function sbPatch(path: string, body: Record<string, unknown>) {
  const { sbUrl, sbKey } = getEnv();
  if (!sbUrl || !sbKey) return;
  await fetch(`${sbUrl}/rest/v1/${path}`, {
    method: 'PATCH',
    headers: sbHeaders(sbKey),
    body: JSON.stringify(body),
  });
}

async function tgApi(method: string, body?: Record<string, unknown>) {
  const { botToken } = getEnv();
  if (!botToken) return { ok: false, description: 'TELEGRAM_BOT_TOKEN is missing' };
  const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }));
}

type InlineBtn = { text: string; callback_data?: string; web_app?: { url: string }; url?: string };

function appBtn(label = '🚀 Открыть Narxoz Flow', isPrivate = true, hash = ''): InlineBtn {
  const { miniAppUrl } = getEnv();
  const fullUrl = hash ? `${miniAppUrl}${hash}` : miniAppUrl;
  return isPrivate
    ? { text: label, web_app: { url: fullUrl } }
    : { text: label, url: fullUrl };
}

async function sendTg(
  chatId: string | number,
  text: string,
  { withAppBtn = false, isPrivate = true, keyboard }: { withAppBtn?: boolean; isPrivate?: boolean; keyboard?: InlineBtn[][] } = {}
) {
  const { botToken, miniAppUrl } = getEnv();
  if (!botToken) return;
  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  };
  if (keyboard && keyboard.length) {
    payload.reply_markup = { inline_keyboard: keyboard };
  } else if (withAppBtn && miniAppUrl) {
    payload.reply_markup = { inline_keyboard: [[appBtn('🚀 Открыть Narxoz Flow', isPrivate)]] };
  }
  await tgApi('sendMessage', payload);
}

async function editTg(chatId: string | number, messageId: number, text: string, keyboard?: InlineBtn[][]) {
  const payload: Record<string, unknown> = {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  };
  if (keyboard && keyboard.length) payload.reply_markup = { inline_keyboard: keyboard };
  const res = await tgApi('editMessageText', payload);
  if (!res?.ok && !String(res?.description || '').includes('message is not modified')) {
    await sendTg(chatId, text, { keyboard });
  }
}

function escHtml(s: unknown): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function fmtKzt(n: number): string {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function shortTaskKey(id: unknown): string {
  const s = String(id ?? '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 5000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function runInBatches<T, R>(items: T[], concurrency: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += concurrency) {
    const chunk = items.slice(i, i + concurrency);
    const settled = await Promise.allSettled(chunk.map((item) => worker(item)));
    for (const s of settled) {
      if (s.status === 'fulfilled') results.push(s.value);
    }
  }
  return results;
}

async function checkTgAiQuota(userId: string): Promise<{ allowed: boolean; limit: number }> {
  const { sbUrl, sbKey } = getEnv();
  if (!sbUrl || !sbKey) return { allowed: true, limit: 25 };
  try {
    const res = await fetch(`${sbUrl}/rest/v1/rpc/nf4_check_ai_quota`, {
      method: 'POST',
      headers: sbHeaders(sbKey),
      body: JSON.stringify({ p_actor: `usr:${userId}`, p_limit: 25 }),
    });
    if (res.ok) {
      const q = await res.json();
      return { allowed: Boolean(q?.allowed), limit: Number(q?.limit) || 25 };
    }
  } catch {}
  return { allowed: true, limit: 25 };
}

function almatyNow(offsetDays = 0) {
  return new Date(Date.now() + ALMATY_OFFSET_MS + offsetDays * 86400000);
}

function toMin(hhmm: unknown): number {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function calcGpaScore(total: number) {
  const s = Math.round(total);
  if (s >= 95) return { letter: 'A', gpa: 4.0 };
  if (s >= 90) return { letter: 'A−', gpa: 3.67 };
  if (s >= 85) return { letter: 'B+', gpa: 3.33 };
  if (s >= 80) return { letter: 'B', gpa: 3.0 };
  if (s >= 75) return { letter: 'B−', gpa: 2.67 };
  if (s >= 70) return { letter: 'C+', gpa: 2.33 };
  if (s >= 65) return { letter: 'C', gpa: 2.0 };
  if (s >= 60) return { letter: 'C−', gpa: 1.67 };
  if (s >= 55) return { letter: 'D+', gpa: 1.33 };
  if (s >= 50) return { letter: 'D', gpa: 1.0 };
  return { letter: 'F', gpa: 0.0 };
}

function courseTitle(state: Record<string, unknown>, id: string): string {
  const renamed = (state.renamedCourses || {}) as Record<string, string>;
  if (renamed[id]) return String(renamed[id]);
  const custom = Array.isArray(state.customCourses) ? (state.customCourses as Array<Record<string, unknown>>) : [];
  const found = custom.find((c) => c.id === id);
  const raw = String(found?.short || found?.name || SUBJECT_NAMES[id] || id);
  const codeMatch = raw.toUpperCase().match(/\b([A-Z]{2,5}\d{3,4})\b/);
  if (codeMatch && CODE_HUMAN_NAMES[codeMatch[1]] && /^[A-Z]{2,5}\d{3,4}(?:-[A-Z0-9]+)*$/i.test(raw.trim())) {
    return CODE_HUMAN_NAMES[codeMatch[1]];
  }
  return raw;
}

function getPrefs(integ: Record<string, unknown> | null | undefined) {
  const raw = (integ?.tg_prefs || {}) as Record<string, unknown>;
  return {
    morning: raw.morning !== false,
    evening: raw.evening !== false,
    grades: raw.grades !== false,
  };
}

function getOpenTasks(state: Record<string, unknown>) {
  const tasks = Array.isArray(state.tasks) ? (state.tasks as Array<Record<string, unknown>>) : [];
  const doneSet = new Set(Array.isArray(state.doneIds) ? (state.doneIds as string[]) : []);
  const todayMs = Date.parse(`${almatyNow().toISOString().slice(0, 10)}T00:00:00Z`);

  return tasks
    .filter((tk) => !doneSet.has(String(tk.id)))
    .filter((tk) => {
      if (!tk.due) return true;
      const diffDays = Math.round((Date.parse(`${tk.due}T00:00:00Z`) - todayMs) / 86400000);
      return diffDays >= -45;
    })
    .sort((a, b) => {
      const aMiss = a.submissionState === 'missing' ? 0 : 1;
      const bMiss = b.submissionState === 'missing' ? 0 : 1;
      if (aMiss !== bMiss) return aMiss - bMiss;
      return String(a.due || '9999').localeCompare(String(b.due || '9999'));
    });
}

function computeCourseScores(state: Record<string, unknown>) {
  const grades = (state.grades || {}) as Record<string, Record<string, unknown>>;
  const hidden = new Set(Array.isArray(state.hiddenCourseIds) ? (state.hiddenCourseIds as string[]) : []);
  const entries = Object.entries(grades).filter(([id]) => !hidden.has(id));
  const out = [];

  for (const [id, g] of entries) {
    const scheme = String(g.gradingScheme || g.scheme || '2rk');
    const rk1 = Number(g.rk1) || 0;
    const rk2 = Number(g.rk2) || 0;
    const ex = Number(g.exam) || 0;
    const cr = Math.max(0, Number(g.credits ?? 5));
    const w = (g.weights || {}) as Record<string, number>;
    const w1 = Number(w.rk1) || (scheme === '1rk' ? 60 : 30);
    const w2 = Number(w.rk2) || (scheme === '1rk' ? 0 : 30);
    const wEx = Number(w.exam) || (scheme === 'summative' ? 0 : 40);

    let tot = 0;
    let failedAdmission = false;
    let neededPass: number | null = 50;
    let neededSchol: number | null = 70;
    let detail = '';

    if (scheme === 'summative') {
      tot = Math.max(0, Math.min(100, Number(g.summativeScore ?? g.canvasCurrentScore ?? rk1)));
      failedAdmission = tot < 50;
      neededPass = tot >= 50 ? 0 : 50;
      neededSchol = tot >= 70 ? 0 : 70;
      detail = 'Суммативно';
    } else if (scheme === '1rk') {
      failedAdmission = rk1 < 50;
      tot = failedAdmission || ex < 50 ? 0 : (rk1 * w1 + ex * wEx) / 100;
      const base = (rk1 * w1) / 100;
      neededPass = failedAdmission ? Infinity : Math.max(50, Math.ceil(((50 - base) / Math.max(1, wEx)) * 100));
      neededSchol = failedAdmission ? Infinity : Math.max(50, Math.ceil(((70 - base) / Math.max(1, wEx)) * 100));
      detail = `РК ${Math.round(rk1)} / Экз ${Math.round(ex)}`;
    } else {
      const adm = (rk1 + rk2) / 2;
      failedAdmission = adm < 50;
      tot = failedAdmission || ex < 50 ? 0 : (rk1 * w1 + rk2 * w2 + ex * wEx) / 100;
      const base = (rk1 * w1 + rk2 * w2) / 100;
      neededPass = failedAdmission ? Infinity : Math.max(50, Math.ceil(((50 - base) / Math.max(1, wEx)) * 100));
      neededSchol = failedAdmission ? Infinity : Math.max(50, Math.ceil(((70 - base) / Math.max(1, wEx)) * 100));
      detail = `ВСК1 ${Math.round(rk1)} / ВСК2 ${Math.round(rk2)}`;
    }

    const gr = calcGpaScore(tot);
    out.push({ id, name: courseTitle(state, id), g, scheme, rk1, rk2, ex, cr, tot, gr, failedAdmission, neededPass, neededSchol, detail });
  }
  return out;
}

function detectAuditMismatches(state: Record<string, unknown>) {
  const courses = computeCourseScores(state);
  const issues: Array<{ name: string; field: string; canvas: number; du: number; diff: number }> = [];

  for (const c of courses) {
    const g = c.g;
    const cv = (g.canvasSnap || {}) as Record<string, unknown>;
    const du = (g.duSnap || {}) as Record<string, unknown>;

    const checkPair = (field: string, cvVal: unknown, duVal: unknown) => {
      if (typeof cvVal === 'number' && typeof duVal === 'number' && !Number.isNaN(cvVal) && !Number.isNaN(duVal)) {
        const diff = Math.round((cvVal - duVal) * 10) / 10;
        if (Math.abs(diff) > 2) issues.push({ name: c.name, field, canvas: cvVal, du: duVal, diff });
      }
    };

    checkPair('ВСК-1', cv.rk1, du.rk1);
    checkPair('ВСК-2', cv.rk2, du.rk2);
    checkPair('Final', cv.exam, du.exam);

    // Если нет раздельных снимков, но есть и canvasCurrentScore, и ВСК-1 из DU
    if (!issues.some((x) => x.name === c.name)) {
      if (typeof g.canvasCurrentScore === 'number' && g.rk1Source === 'du' && typeof g.rk1 === 'number' && g.rk1 > 0 && g.rk2Source !== 'canvas') {
        const diff = Math.round((g.canvasCurrentScore - g.rk1) * 10) / 10;
        if (Math.abs(diff) >= 5) {
          issues.push({ name: c.name, field: 'Итог / ВСК', canvas: g.canvasCurrentScore, du: g.rk1, diff });
        }
      }
    }
  }
  return issues;
}

// ── Форматтеры экранов Telegram-бота ──
function mainMenuKeyboard(isPrivate = true): InlineBtn[][] {
  return [
    [appBtn('🚀 Открыть Narxoz Flow', isPrivate)],
    [{ text: '📅 Пары сегодня', callback_data: 'nf:today' }, { text: '⏭ Завтра', callback_data: 'nf:tomorrow' }],
    [{ text: '🔥 Дедлайны', callback_data: 'nf:hw' }, { text: '🎓 Оценки & GPA', callback_data: 'nf:gpa' }],
    [{ text: '💸 Риск Retake', callback_data: 'nf:retake' }, { text: '🔍 Сверка Canvas↔DU', callback_data: 'nf:audit' }],
    [{ text: '🍏 Живой календарь', callback_data: 'nf:cal' }, { text: '⚙️ Уведомления', callback_data: 'nf:settings' }],
  ];
}

function formatHubMessage(state: Record<string, unknown>, isPrivate = true): { text: string; keyboard: InlineBtn[][] } {
  const now = almatyNow();
  const dow = now.getUTCDay();
  const curMin = now.getUTCHours() * 60 + now.getUTCMinutes();
  const sched = Array.isArray(state.customSchedule) ? (state.customSchedule as Array<Record<string, unknown>>) : [];
  const todayLessons = dow === 0 ? [] : sched.filter((l) => Number(l.day) === dow && !l.canceled).sort((a, b) => toMin(a.start) - toMin(b.start));

  let liveLine = '☀️ Сегодня выходной / пар нет';
  for (const l of todayLessons) {
    const s = toMin(l.start);
    const e = toMin(l.end);
    if (curMin >= s && curMin < e) {
      liveLine = `🟢 <b>Сейчас:</b> ${escHtml(courseTitle(state, String(l.subjectId || '')))} (${escHtml(l.start)}–${escHtml(l.end)}${l.room ? `, ауд. ${escHtml(l.room)}` : ''})`;
      break;
    }
    if (curMin < s) {
      liveLine = `⏳ <b>Следующая через ${s - curMin} мин:</b> ${escHtml(courseTitle(state, String(l.subjectId || '')))} (${escHtml(l.start)}${l.room ? `, ауд. ${escHtml(l.room)}` : ''})`;
      break;
    }
    liveLine = `✅ Все пары на сегодня (${todayLessons.length}) завершены`;
  }

  const open = getOpenTasks(state);
  const scores = computeCourseScores(state);
  let wSum = 0; let crSum = 0;
  for (const c of scores) { if (c.cr > 0) { wSum += c.gr.gpa * c.cr; crSum += c.cr; } }
  const gpaTxt = crSum ? `${(wSum / crSum).toFixed(2)} / 4.00` : '—';
  const audits = detectAuditMismatches(state);

  const lines = [
    '⚡ <b>Пульт Narxoz Flow 4.4</b>',
    '',
    liveLine,
    `🎓 Прогноз GPA: <b>${gpaTxt}</b> · 🔥 Открытых ДЗ: <b>${open.length}</b>`,
    audits.length ? `⚠️ Найдены расхождения Canvas ↔ DU: <b>${audits.length}</b> (жми «Сверка»)` : '',
    '',
    '💬 <i>Просто напиши любой вопрос сюда — AI-агент ответит с учётом твоих предметов!</i>',
    '🎙 <i>Голосовое → задача · 📸 Фото доски → AI-конспект</i>',
  ].filter((x) => x !== null && x !== undefined);

  return { text: lines.filter((l, i, arr) => !(l === '' && arr[i - 1] === '')).join('\n'), keyboard: mainMenuKeyboard(isPrivate) };
}

function formatDayMessage(state: Record<string, unknown>, offsetDays = 0): { text: string; keyboard: InlineBtn[][] } {
  const dt = almatyNow(offsetDays);
  const dow = dt.getUTCDay();
  const curMin = almatyNow().getUTCHours() * 60 + almatyNow().getUTCMinutes();
  const label = offsetDays === 0 ? 'сегодня' : 'завтра';

  const navRow: InlineBtn[] = [
    { text: offsetDays === 0 ? '• Сегодня •' : 'Сегодня', callback_data: 'nf:today' },
    { text: offsetDays === 1 ? '• Завтра •' : 'Завтра', callback_data: 'nf:tomorrow' },
    { text: 'Вся неделя', callback_data: 'nf:week' },
  ];
  const kb: InlineBtn[][] = [navRow, [{ text: '🏠 Меню', callback_data: 'nf:menu' }, appBtn('🚀 В аппку', true)]];

  if (dow === 0) {
    return { text: `☀️ <b>Воскресенье — выходной!</b> Пар ${label} нет.`, keyboard: kb };
  }

  const sched = Array.isArray(state.customSchedule) ? (state.customSchedule as Array<Record<string, unknown>>) : [];
  const lessons = sched
    .filter((l) => Number(l.day) === dow && !l.canceled)
    .sort((a, b) => toMin(a.start) - toMin(b.start));

  if (!lessons.length) {
    return { text: `📅 <b>На ${label} (${DAY_NAMES[dow]}) пар нет.</b>\nСинхронизируй расписание из DU в Narxoz Flow.`, keyboard: kb };
  }

  const lines = lessons.map((l) => {
    const s = toMin(l.start);
    const e = toMin(l.end);
    let badge = '•';
    if (offsetDays === 0 && curMin >= s && curMin < e) badge = '🟢';
    else if (offsetDays === 0 && curMin < s && (s - curMin) <= 90) badge = '⏳';
    return `${badge} <b>${escHtml(l.start)}–${escHtml(l.end)}</b> · ${escHtml(courseTitle(state, String(l.subjectId || '')))}${l.room ? ` <i>(ауд. ${escHtml(l.room)})</i>` : ''}`;
  });
  return { text: `📅 <b>Пары на ${label} (${DAY_NAMES[dow]}):</b>\n\n${lines.join('\n')}`, keyboard: kb };
}

function formatWeekMessage(state: Record<string, unknown>): { text: string; keyboard: InlineBtn[][] } {
  const sched = Array.isArray(state.customSchedule) ? (state.customSchedule as Array<Record<string, unknown>>) : [];
  const blocks: string[] = [];
  for (let d = 1; d <= 6; d++) {
    const list = sched.filter((l) => Number(l.day) === d && !l.canceled).sort((a, b) => toMin(a.start) - toMin(b.start));
    if (!list.length) continue;
    const rows = list.map((l) => `  ${escHtml(l.start)} · ${escHtml(courseTitle(state, String(l.subjectId || '')))}${l.room ? ` (${escHtml(l.room)})` : ''}`);
    blocks.push(`<b>${DAY_SHORT[d]}:</b>\n${rows.join('\n')}`);
  }
  const text = blocks.length
    ? `🗓 <b>Расписание на всю неделю:</b>\n\n${blocks.join('\n\n')}`
    : '🗓 <b>Расписание пока пустое.</b>\nСинхронизируй пары из AIS DU в Narxoz Flow.';
  const keyboard: InlineBtn[][] = [
    [{ text: 'Сегодня', callback_data: 'nf:today' }, { text: 'Завтра', callback_data: 'nf:tomorrow' }, { text: '• Неделя •', callback_data: 'nf:week' }],
    [{ text: '🍏 Живой календарь', callback_data: 'nf:cal' }, { text: '🏠 Меню', callback_data: 'nf:menu' }],
  ];
  return { text, keyboard };
}

function formatDeadlinesMessage(state: Record<string, unknown>, isPrivate = true): { text: string; keyboard: InlineBtn[][] } {
  const open = getOpenTasks(state);
  const todayIso = almatyNow().toISOString().slice(0, 10);

  if (!open.length) {
    return {
      text: '✅ <b>Все дедлайны закрыты!</b> Никаких хвостов.',
      keyboard: [[{ text: '🏠 Меню', callback_data: 'nf:menu' }, appBtn('🚀 В аппку', isPrivate, '#tasks')]],
    };
  }

  const hot = open.filter((tk) => {
    if (tk.submissionState === 'missing') return true;
    if (!tk.due) return false;
    const diffDays = Math.round((Date.parse(`${tk.due}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / 86400000);
    return diffDays <= 4;
  });

  const list = (hot.length ? hot : open).slice(0, 6);
  const header = hot.length
    ? `🔥 <b>Горящие дедлайны Canvas (${hot.length}):</b>`
    : `📝 <b>Ближайшие задания (${open.length}):</b>`;

  const lines = list.map((tk, idx) => {
    const sub = courseTitle(state, String(tk.subjectId || ''));
    const dueTxt = tk.due ? `${tk.due}${tk.dueTime ? ` ${tk.dueTime}` : ''}` : 'без даты';
    const link = tk.htmlUrl ? ` · <a href="${escHtml(tk.htmlUrl)}">Canvas</a>` : '';
    return `${idx + 1}. <b>${escHtml(tk.title)}</b>\n   ${escHtml(sub)} · ⏰ ${escHtml(dueTxt)}${link}`;
  });

  const doneBtns: InlineBtn[] = list.slice(0, 4).map((tk, i) => ({
    text: `✅ #${i + 1}`,
    callback_data: `nf:done:${shortTaskKey(tk.id)}`,
  }));

  const keyboard: InlineBtn[][] = [
    ...(isPrivate && doneBtns.length ? [doneBtns] : []),
    [{ text: '🔄 Обновить', callback_data: 'nf:hw' }, { text: '🏠 Меню', callback_data: 'nf:menu' }],
    [appBtn('📝 Все ДЗ в Narxoz Flow', isPrivate, '#tasks')],
  ];

  return { text: `${header}\n\n${lines.join('\n')}\n\n<i>Нажми ✅ ниже, чтобы отметить задание выполненным.</i>`, keyboard };
}

function formatGpaMessage(state: Record<string, unknown>, isPrivate = true): { text: string; keyboard: InlineBtn[][] } {
  const courses = computeCourseScores(state);
  if (!courses.length) {
    return {
      text: '📊 <b>Оценок пока нет</b> — подключи Canvas и DU в Narxoz Flow.',
      keyboard: [[{ text: '🏠 Меню', callback_data: 'nf:menu' }, appBtn('🚀 Подключить', isPrivate)]],
    };
  }

  let weighted = 0;
  let totalCredits = 0;
  let scholarship = true;
  const rows: string[] = [];

  for (const c of courses) {
    if (c.cr > 0) {
      weighted += c.gr.gpa * c.cr;
      totalCredits += c.cr;
    }
    if (c.tot < 70 && c.cr > 0) scholarship = false;
    rows.push(`• <b>${escHtml(c.name)}</b>: ${c.tot.toFixed(1)}% (${c.gr.letter}) · ${c.detail}`);
  }

  const gpa = totalCredits ? weighted / totalCredits : 0;
  const text = `🎓 <b>Прогноз GPA: ${gpa.toFixed(2)} / 4.00</b> (${totalCredits} кр.)\n${scholarship ? '✅ Стипендия в безопасности (все ≥ 70%)' : '⚠️ Риск стипендии (есть предмет < 70%)'}\n\n${rows.join('\n')}`;
  const keyboard: InlineBtn[][] = [
    [{ text: '💸 Риск Retake (₸)', callback_data: 'nf:retake' }, { text: '🔍 Сверка Canvas↔DU', callback_data: 'nf:audit' }],
    [{ text: '🏠 Меню', callback_data: 'nf:menu' }, appBtn('📊 Шторка оценок', isPrivate)],
  ];
  return { text, keyboard };
}

function formatRetakeMessage(state: Record<string, unknown>, isPrivate = true): { text: string; keyboard: InlineBtn[][] } {
  const price = Math.max(10000, Number(state.creditPriceKzt) || 35000);
  const courses = computeCourseScores(state);
  if (!courses.length) {
    return {
      text: '💸 <b>Нет курсов для расчёта Retake.</b>\nСначала синхронизируй Canvas или DU в Narxoz Flow.',
      keyboard: [[{ text: '🏠 Меню', callback_data: 'nf:menu' }]],
    };
  }

  let totalRiskKzt = 0;
  let riskyCount = 0;
  const rows: string[] = [];

  for (const c of courses) {
    if (c.cr <= 0) {
      rows.push(`• <b>${escHtml(c.name)}</b>: Зачёт (0 ₸)`);
      continue;
    }
    const cost = c.cr * price;
    if (c.failedAdmission || (c.neededPass !== null && c.neededPass > 100)) {
      totalRiskKzt += cost;
      riskyCount++;
      rows.push(`🔴 <b>${escHtml(c.name)}</b> (${c.cr} кр.): <b>~${fmtKzt(cost)} ₸</b> — допуск &lt; 50%`);
    } else if (c.scheme !== 'summative' && (c.ex < 50 || (c.neededPass !== null && c.neededPass > 50))) {
      totalRiskKzt += cost;
      riskyCount++;
      const req = Math.min(100, Math.max(50, Number(c.neededPass) || 50));
      rows.push(`🟡 <b>${escHtml(c.name)}</b> (${c.cr} кр.): нужно <b>Final ≥ ${req}%</b>, иначе Retake ~${fmtKzt(cost)} ₸`);
    } else {
      rows.push(`🟢 <b>${escHtml(c.name)}</b>: безопасно · 0 ₸ (порог Final ≥ 50%)`);
    }
  }

  const head = riskyCount
    ? `💸 <b>Калькулятор Retake: под риском ~${fmtKzt(totalRiskKzt)} ₸</b> (${riskyCount} курс.)`
    : '🛡 <b>Калькулятор Retake: всё безопасно · 0 ₸ риска!</b>';

  const text = `${head}\nТариф: <b>${fmtKzt(price)} ₸ / кредит</b>\n\n${rows.join('\n')}\n\n<i>Смени тариф за 1 кредит кнопками ниже под свою специальность:</i>`;
  const keyboard: InlineBtn[][] = [
    [
      { text: price === 28000 ? '• 28k ₸ •' : '28k ₸', callback_data: 'nf:price:28000' },
      { text: price === 35000 ? '• 35k ₸ •' : '35k ₸', callback_data: 'nf:price:35000' },
      { text: price === 42000 ? '• 42k ₸ •' : '42k ₸', callback_data: 'nf:price:42000' },
      { text: price === 50000 ? '• 50k ₸ •' : '50k ₸', callback_data: 'nf:price:50000' },
    ],
    [{ text: '🎓 Оценки & GPA', callback_data: 'nf:gpa' }, { text: '🏠 Меню', callback_data: 'nf:menu' }],
  ];
  return { text, keyboard };
}

function formatAuditMessage(state: Record<string, unknown>, isPrivate = true): { text: string; keyboard: InlineBtn[][] } {
  const issues = detectAuditMismatches(state);
  if (!issues.length) {
    return {
      text: '🔍 <b>Сверка Canvas ↔ AIS DU</b>\n\n✅ <b>Расхождений &gt; 2% не найдено!</b>\nЕсли ты давно не обновлял DU — закинь свежий скрин ВСК в Narxoz Flow, и мы сразу перепроверим каждый балл.',
      keyboard: [[{ text: '🎓 Оценки & GPA', callback_data: 'nf:gpa' }, { text: '🏠 Меню', callback_data: 'nf:menu' }], [appBtn('🚀 Открыть Narxoz Flow', isPrivate)]],
    };
  }

  const lines = issues.map((it) => {
    const sign = it.diff > 0 ? `+${it.diff}` : `${it.diff}`;
    const note = it.diff > 0 ? 'в DU меньше, чем в Canvas!' : 'в DU выше, чем в Canvas';
    return `⚠️ <b>${escHtml(it.name)}</b> (${escHtml(it.field)})\n   Canvas: <b>${it.canvas}%</b> · AIS DU: <b>${it.du}%</b> (разница ${sign}% — ${note})`;
  });

  return {
    text: `🔍 <b>Найдено расхождений Canvas ↔ DU: ${issues.length}</b>\n\n${lines.join('\n\n')}\n\n💡 Открой Narxoz Flow → <b>Оценки</b>, чтобы в 1 клик сгенерировать письмо преподавателю с расчётом!`,
    keyboard: [[appBtn('✉️ Сгенерировать письмо преподу', isPrivate)], [{ text: '🏠 Меню', callback_data: 'nf:menu' }]],
  };
}

function formatSettingsMessage(integ: Record<string, unknown>): { text: string; keyboard: InlineBtn[][] } {
  const p = getPrefs(integ);
  const text = [
    '⚙️ <b>Настройка уведомлений @narxozflow_bot</b>',
    '',
    `${p.morning ? '✅' : '⚪️'} <b>Утренний брифинг (07:30)</b> — пары на день и горящие ДЗ`,
    `${p.evening ? '✅' : '⚪️'} <b>Вечерний будильник (21:30)</b> — пары на завтра`,
    `${p.grades ? '✅' : '⚪️'} <b>Радар оценок Canvas</b> — пуш при новой оценке или переносе дедлайна`,
    '',
    '<i>Нажми на пункт ниже, чтобы включить или выключить его:</i>',
  ].join('\n');

  const keyboard: InlineBtn[][] = [
    [{ text: `${p.morning ? '✅' : '⚪️'} Утро 07:30`, callback_data: 'nf:tog:morning' }],
    [{ text: `${p.evening ? '✅' : '⚪️'} Вечер 21:30`, callback_data: 'nf:tog:evening' }],
    [{ text: `${p.grades ? '✅' : '⚪️'} Радар оценок Canvas`, callback_data: 'nf:tog:grades' }],
    [{ text: '🏠 Меню', callback_data: 'nf:menu' }],
  ];
  return { text, keyboard };
}

async function ensureCalTokenForUser(userId: string, integ: Record<string, unknown>): Promise<string> {
  const existing = String(integ?.cal_token || '').trim();
  if (existing.length >= 16) return existing;
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  const tok = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  await sbPatch(`nf2_integrations?user_id=eq.${encodeURIComponent(userId)}`, {
    cal_token: tok,
    updated_at: new Date().toISOString(),
  });
  return tok;
}

async function formatCalMessage(userId: string, integ: Record<string, unknown>, isPrivate = true): Promise<{ text: string; keyboard: InlineBtn[][] }> {
  const { miniAppUrl } = getEnv();
  const tok = await ensureCalTokenForUser(userId, integ);
  const httpsUrl = `${miniAppUrl}/api/cal?token=${encodeURIComponent(tok)}`;
  const text = [
    '🍏 <b>Живая подписка на календарь iPhone / Apple Watch / Google</b>',
    '',
    'Все пары DU, горящие ДЗ Canvas и экзамены <b>обновляются сами</b> на экране блокировки — не нужно перескачивать файл!',
    '',
    '<b>Твоя персональная ссылка (нажми чтобы скопировать):</b>',
    `<code>${escHtml(httpsUrl)}</code>`,
    '',
    '• <b>iPhone / Mac:</b> Настройки → Календарь → Учётные записи → Добавить → Подписной календарь → вставь ссылку (или жми кнопку ниже в Safari).',
    '• <b>Google Calendar:</b> Другие календари (+) → Добавить по URL.',
  ].join('\n');

  const keyboard: InlineBtn[][] = [
    [appBtn('🍏 Подключить в 1 клик в Narxoz Flow', isPrivate, '#profile')],
    [{ text: '🏠 Меню', callback_data: 'nf:menu' }],
  ];
  return { text, keyboard };
}

async function checkDuLiveStatus() {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const r = await fetch('https://du.narxoz.kz/', { method: 'HEAD', redirect: 'manual', signal: controller.signal });
    clearTimeout(timer);
    const ms = Date.now() - started;
    const up = r.status >= 200 && r.status < 500;
    return { up, slow: up && ms > 2200, ms, status: r.status };
  } catch {
    clearTimeout(timer);
    return { up: false, slow: false, ms: Date.now() - started, status: 0 };
  }
}

async function downloadTgFileBase64(fileId: string): Promise<{ b64: string; path: string }> {
  const { botToken } = getEnv();
  const metaRes = await fetch(`https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(fileId)}`);
  const meta = await metaRes.json();
  const filePath = String(meta?.result?.file_path || '');
  if (!filePath) return { b64: '', path: '' };
  const binRes = await fetch(`https://api.telegram.org/file/bot${botToken}/${filePath}`);
  const bytes = new Uint8Array(await binRes.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return { b64: btoa(bin), path: filePath };
}

async function callGeminiJson(parts: Array<Record<string, unknown>>) {
  const { geminiKey } = getEnv();
  if (!geminiKey) throw new Error('GEMINI_API_KEY не задан в Secrets');
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${encodeURIComponent(geminiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: 0.3, responseMimeType: 'application/json' },
      }),
    }
  );
  if (!res.ok) throw new Error(`Gemini ${res.status}`);
  const data = await res.json();
  const raw = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}')
    .replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  return JSON.parse(raw || '{}');
}

async function callGeminiChat(question: string, state: Record<string, unknown>): Promise<string> {
  const { geminiKey } = getEnv();
  if (!geminiKey) throw new Error('GEMINI_API_KEY не задан в Secrets');

  const courses = computeCourseScores(state).map((c) => `${c.name}: ${c.tot.toFixed(0)}% (${c.detail})`).slice(0, 8);
  const open = getOpenTasks(state).slice(0, 6).map((tk) => `${tk.title} (${courseTitle(state, String(tk.subjectId || ''))}, срок: ${tk.due || 'нет'})`);

  const sysContext = [
    'Ты — дружелюбный, чёткий и умный AI-наставник студента Narxoz University внутри Telegram-бота Narxoz Flow.',
    'Отвечай кратко, по делу, структурированно (до 1200 символов). Без громоздкого Markdown — используй обычные абзацы и маркированные списки •.',
    courses.length ? `Текущие курсы и оценки студента: ${courses.join('; ')}.` : '',
    open.length ? `Ближайшие открытые ДЗ: ${open.join('; ')}.` : '',
    'Отвечай на том же языке, на котором спросил студент (RU / KZ / EN).',
  ].filter(Boolean).join('\n');

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${encodeURIComponent(geminiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: sysContext }] },
        contents: [{ role: 'user', parts: [{ text: question.slice(0, 3000) }] }],
        generationConfig: { temperature: 0.5, maxOutputTokens: 700 },
      }),
    }
  );
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = await res.json();
  const txt = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
  return txt || 'Не удалось сформировать ответ — попробуй переформулировать вопрос.';
}

async function loadUserByChatId(chatId: string) {
  const rows = await sbGet(`nf2_integrations?telegram_chat_id=eq.${encodeURIComponent(chatId)}&select=*`);
  const integ = Array.isArray(rows) ? rows[0] : null;
  if (!integ?.user_id) return null;
  const stRows = await sbGet(`nf2_user_state?user_id=eq.${encodeURIComponent(integ.user_id)}&select=*`);
  const st = Array.isArray(stRows) ? stRows[0]?.state || {} : {};
  return { userId: String(integ.user_id), integ: integ as Record<string, unknown>, state: st as Record<string, unknown> };
}

// ── Криптографическая проверка Telegram Mini App initData + авто-вход в Supabase ──
async function hmacSha256(keyBytes: Uint8Array, msg: string): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(msg));
  return new Uint8Array(sig);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function handleWebAppAuth(req: Request) {
  const { botToken, sbUrl, sbKey } = getEnv();
  if (!botToken || !sbUrl || !sbKey) return jsonRes({ ok: false, error: 'Server auth not configured' }, 500);

  let initData = '';
  try {
    const body = await req.json();
    initData = String(body?.initData || '').trim();
  } catch {
    return jsonRes({ ok: false, error: 'Invalid JSON' }, 400);
  }
  if (!initData) return jsonRes({ ok: false, error: 'initData required' }, 400);

  const params = new URLSearchParams(initData);
  const hash = (params.get('hash') || '').toLowerCase();
  const authDate = Number(params.get('auth_date') || 0);
  if (!hash || !authDate || Math.abs(Date.now() / 1000 - authDate) > 86400) {
    return jsonRes({ ok: false, error: 'Expired or invalid initData' }, 401);
  }

  const pairs: string[] = [];
  for (const [k, v] of params.entries()) {
    if (k !== 'hash') pairs.push(`${k}=${v}`);
  }
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const secretKey = await hmacSha256(new TextEncoder().encode('WebAppData'), botToken);
  const expected = toHex(await hmacSha256(secretKey, dataCheckString));
  if (expected !== hash) {
    return jsonRes({ ok: false, error: 'Invalid Telegram signature' }, 401);
  }

  let tgUser: Record<string, unknown> = {};
  try {
    tgUser = JSON.parse(params.get('user') || '{}');
  } catch {}
  const tgId = String(tgUser?.id || '').trim();
  if (!tgId) return jsonRes({ ok: false, error: 'Missing Telegram user' }, 400);

  const rows = await sbGet(`nf2_integrations?telegram_chat_id=eq.${encodeURIComponent(tgId)}&select=user_id`);
  const integ = Array.isArray(rows) ? rows[0] : null;
  if (!integ?.user_id) {
    return jsonRes({
      ok: true,
      linked: false,
      tgUser: {
        id: tgId,
        name: [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ').trim() || String(tgUser.username || 'Студент'),
      },
    });
  }

  // Получаем email пользователя через Admin Auth API и выпускаем мгновенную сессию
  const userRes = await fetch(`${sbUrl}/auth/v1/admin/users/${encodeURIComponent(String(integ.user_id))}`, {
    headers: sbHeaders(sbKey),
  });
  if (!userRes.ok) return jsonRes({ ok: false, error: 'User lookup failed' }, 500);
  const authUser = await userRes.json();
  const email = String(authUser?.email || '').trim();
  if (!email) return jsonRes({ ok: false, error: 'User email missing' }, 500);

  const linkRes = await fetch(`${sbUrl}/auth/v1/admin/generate_link`, {
    method: 'POST',
    headers: sbHeaders(sbKey),
    body: JSON.stringify({ type: 'magiclink', email }),
  });
  if (!linkRes.ok) return jsonRes({ ok: false, error: 'Session link generation failed' }, 500);
  const linkData = await linkRes.json();
  const tokenHash = String(linkData?.hashed_token || linkData?.properties?.hashed_token || '').trim();
  if (!tokenHash) return jsonRes({ ok: false, error: 'Missing token hash' }, 500);

  const verifyRes = await fetch(`${sbUrl}/auth/v1/verify`, {
    method: 'POST',
    headers: { apikey: sbKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'magiclink', token_hash: tokenHash }),
  });
  if (!verifyRes.ok) return jsonRes({ ok: false, error: 'Session verify failed' }, 500);
  const session = await verifyRes.json();
  if (!session?.access_token) return jsonRes({ ok: false, error: 'Empty session' }, 500);

  return jsonRes({ ok: true, linked: true, session });
}

// Grade & Deadline Radar: сравнивает текущие оценки и дедлайны Canvas с прошлым снимком
async function runGradeRadarForUser(row: Record<string, unknown>) {
  if (!getPrefs(row).grades) return 0;
  const token = String(row.canvas_token || '').trim();
  const chatId = String(row.telegram_chat_id || '').trim();
  const baseUrl = String(row.canvas_base_url || 'https://canvas.narxoz.kz').replace(/\/+$/, '');
  if (!token || !chatId) return 0;

  const coursesRes = await fetchWithTimeout(`${baseUrl}/api/v1/courses?enrollment_state=active&per_page=20`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  }, 5000).catch(() => null);
  if (!coursesRes || !coursesRes.ok) return 0;
  const courses = await coursesRes.json().catch(() => []);
  const prevSnap = ((row.canvas_summary as Record<string, unknown> | null)?.radarSnap || {}) as Record<string, { score: number | null; due: string; comment: string }>;
  const nextSnap: Record<string, { score: number | null; due: string; comment: string }> = {};
  const alerts: string[] = [];

  const activeCourses = (Array.isArray(courses) ? courses : []).filter((c) => c?.id && !c.access_restricted_by_date).slice(0, 8);
  await runInBatches(activeCourses, 4, async (c) => {
    const asgRes = await fetchWithTimeout(`${baseUrl}/api/v1/courses/${c.id}/assignments?include[]=submission&per_page=40`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    }, 5000).catch(() => null);
    if (!asgRes || !asgRes.ok) return;
    const asgs = await asgRes.json().catch(() => []);
    for (const a of Array.isArray(asgs) ? asgs : []) {
      if (!a?.published) continue;
      const key = String(a.id);
      const sub = a.submission || {};
      const score = typeof sub.score === 'number' ? sub.score : null;
      const due = String(a.due_at || '').slice(0, 16);
      const comments = Array.isArray(sub.submission_comments) ? sub.submission_comments : [];
      const comment = comments.length ? String(comments[comments.length - 1]?.comment || '').slice(0, 80) : '';
      nextSnap[key] = { score, due, comment };

      const prev = prevSnap[key];
      if (!prev) continue;
      if (score !== null && score !== prev.score) {
        alerts.push(`🟢 <b>Новая оценка!</b> ${escHtml(c.name)} — ${escHtml(a.name)}: <b>${score}/${a.points_possible || 100}</b>${comment ? `\n   💬 ${escHtml(comment)}` : ''}`);
      } else if (due && prev.due && due !== prev.due) {
        alerts.push(`⏰ <b>Изменился дедлайн!</b> ${escHtml(c.name)} — ${escHtml(a.name)} → <b>${escHtml(due.replace('T', ' '))}</b>`);
      }
    }
  });

  const prevSummary = (row.canvas_summary || {}) as Record<string, unknown>;
  await sbPatch(`nf2_integrations?user_id=eq.${encodeURIComponent(String(row.user_id))}`, {
    canvas_summary: { ...prevSummary, radarSnap: nextSnap },
    updated_at: new Date().toISOString(),
  });

  if (alerts.length) {
    const isPrivate = !chatId.startsWith('-');
    await sendTg(chatId, `🔔 <b>Радар Canvas — свежие обновления:</b>\n\n${alerts.slice(0, 8).join('\n\n')}`, {
      keyboard: [
        [appBtn('📊 Посмотреть в Narxoz Flow', isPrivate)],
        [{ text: '🎓 Мои оценки', callback_data: 'nf:gpa' }, { text: '🔥 Дедлайны', callback_data: 'nf:hw' }],
      ],
    });
    return 1;
  }
  return 0;
}

// 1-клик авто-настройка бота: Webhook (message + callback_query) + расширенное меню команд + Mini App!
async function runBotAutoSetup() {
  const { botToken, miniAppUrl, sbUrl } = getEnv();
  if (!botToken) {
    return jsonRes({ ok: false, step: 'missing_secret', error: 'TELEGRAM_BOT_TOKEN missing' }, 400);
  }
  const webhookUrl = `${sbUrl}/functions/v1/telegram-bot`;
  const me = await tgApi('getMe');
  if (!me?.ok) return jsonRes({ ok: false, step: 'invalid_token', error: me?.description || 'Invalid token' }, 400);

  const wh = await tgApi('setWebhook', {
    url: webhookUrl,
    drop_pending_updates: true,
    allowed_updates: ['message', 'callback_query'],
  });
  const cmds = await tgApi('setMyCommands', {
    commands: [
      { command: 'menu', description: '🏠 Главный пульт Narxoz Flow' },
      { command: 'today', description: '📅 Пары на сегодня (+ сейчас)' },
      { command: 'tomorrow', description: '⏭ Пары на завтра' },
      { command: 'deadlines', description: '🔥 Горящие ДЗ Canvas' },
      { command: 'gpa', description: '🎓 Прогноз GPA и стипендии' },
      { command: 'retake', description: '💸 Риск Retake в тенге (₸)' },
      { command: 'audit', description: '🔍 Сверка оценок Canvas ↔ DU' },
      { command: 'cal', description: '🍏 Живой календарь iPhone / Google' },
      { command: 'ask', description: '🤖 Спросить AI-агента' },
      { command: 'settings', description: '⚙️ Уведомления бота' },
    ],
  });
  const menu = await tgApi('setChatMenuButton', {
    menu_button: {
      type: 'web_app',
      text: 'Narxoz Flow',
      web_app: { url: miniAppUrl },
    },
  });
  const info = await tgApi('getWebhookInfo');
  return jsonRes({
    ok: Boolean(wh?.ok),
    version: '4.5',
    bot: me.result?.username ? `@${me.result.username}` : '',
    webhookUrl,
    commandsSet: Boolean(cmds?.ok),
    miniAppMenuSet: Boolean(menu?.ok),
    webhookInfo: {
      url: info?.result?.url || '',
      allowed_updates: info?.result?.allowed_updates || [],
      pending_update_count: info?.result?.pending_update_count ?? 0,
      last_error_message: info?.result?.last_error_message || null,
    },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const url = new URL(req.url);
  const env = getEnv();

  if (url.searchParams.get('status') === '1') {
    const me = env.botToken ? await tgApi('getMe') : null;
    const wh = env.botToken ? await tgApi('getWebhookInfo') : null;
    return jsonRes({
      ok: true,
      version: '4.5',
      duAutoPingDisabled: true,
      secrets: { TELEGRAM_BOT_TOKEN: Boolean(env.botToken), GEMINI_API_KEY: Boolean(env.geminiKey), MINI_APP_URL: env.miniAppUrl },
      bot: me?.ok ? `@${me.result?.username}` : (me?.description || 'not_configured'),
      webhook: wh?.ok ? { url: wh.result?.url || '', allowed_updates: wh.result?.allowed_updates || [], pending_update_count: wh.result?.pending_update_count ?? 0 } : null,
    });
  }

  if (url.searchParams.get('setup') === '1') return runBotAutoSetup();
  if (url.searchParams.get('webapp-auth') === '1' && req.method === 'POST') return handleWebAppAuth(req);
  if (req.method !== 'POST') return new Response('Narxoz Flow 4.4 Telegram Bot OK', { status: 200, headers: CORS });

  // ── Cron-задачи (БЕЗ du-ping спама!) ──
  const cronMode = url.searchParams.get('cron');
  if (cronMode) {
    if (env.cronSecret && req.headers.get('x-cron-secret') !== env.cronSecret) {
      return new Response('Unauthorized', { status: 401 });
    }
    if (cronMode === 'du-ping') {
      return jsonRes({ ok: true, disabled: true, reason: 'DU auto-ping spam permanently removed' });
    }

    const linked = await sbGet('nf2_integrations?telegram_chat_id=not.is.null&telegram_chat_id=neq.&select=*');
    const rows = Array.isArray(linked) ? linked : [];

    if (cronMode === 'radar') {
      const counts = await runInBatches(rows, 6, (r) => runGradeRadarForUser(r).catch(() => 0));
      const sent = counts.reduce((a, b) => a + b, 0);
      return jsonRes({ ok: true, checked: rows.length, sent });
    }

    if (cronMode === 'morning' || cronMode === 'evening') {
      const counts = await runInBatches(rows, 8, async (r) => {
        const prefs = getPrefs(r);
        if (cronMode === 'morning' && !prefs.morning) return 0;
        if (cronMode === 'evening' && !prefs.evening) return 0;
        const u = await loadUserByChatId(String(r.telegram_chat_id));
        if (!u) return 0;
        const isPrivate = !String(r.telegram_chat_id).startsWith('-');
        const dayPart = formatDayMessage(u.state, cronMode === 'morning' ? 0 : 1).text;
        const hwPart = formatDeadlinesMessage(u.state, isPrivate).text.split('\n\n<i>')[0];
        const msg = cronMode === 'morning'
          ? `☀️ <b>Доброе утро! Брифинг Narxoz Flow</b>\n\n${dayPart}\n\n${hwPart}`
          : `🌙 <b>Вечерний чек на завтра</b>\n\n${dayPart}\n\n${hwPart}`;
        await sendTg(r.telegram_chat_id, msg, {
          keyboard: [
            [appBtn('🚀 Открыть Narxoz Flow', isPrivate)],
            [{ text: '🔥 Дедлайны', callback_data: 'nf:hw' }, { text: '🎓 Оценки', callback_data: 'nf:gpa' }, { text: '⚙️', callback_data: 'nf:settings' }],
          ],
        });
        return 1;
      });
      const sent = counts.reduce((a, b) => a + b, 0);
      return jsonRes({ ok: true, sent });
    }
  }

  // ── Webhook: обработка callback_query (интерактивные кнопки) и сообщений ──
  try {
    const update = await req.json();

    // 1. Интерактивные inline-кнопки (callback_query)
    if (update?.callback_query) {
      const cq = update.callback_query;
      const cqId = String(cq.id);
      const data = String(cq.data || '');
      const chatId = String(cq.message?.chat?.id || '');
      const messageId = Number(cq.message?.message_id || 0);
      const isPrivate = cq.message?.chat?.type === 'private';

      if (!chatId || !messageId) {
        await tgApi('answerCallbackQuery', { callback_query_id: cqId });
        return new Response('ok', { status: 200 });
      }

      const user = await loadUserByChatId(chatId);
      if (!user) {
        await tgApi('answerCallbackQuery', { callback_query_id: cqId, text: 'Сначала привяжи аккаунт в Narxoz Flow → Профиль', show_alert: true });
        return new Response('ok', { status: 200 });
      }

      let toast = '';
      if (data === 'nf:menu') {
        const res = formatHubMessage(user.state, isPrivate);
        await editTg(chatId, messageId, res.text, res.keyboard);
      } else if (data === 'nf:today') {
        const res = formatDayMessage(user.state, 0);
        await editTg(chatId, messageId, res.text, res.keyboard);
      } else if (data === 'nf:tomorrow') {
        const res = formatDayMessage(user.state, 1);
        await editTg(chatId, messageId, res.text, res.keyboard);
      } else if (data === 'nf:week') {
        const res = formatWeekMessage(user.state);
        await editTg(chatId, messageId, res.text, res.keyboard);
      } else if (data === 'nf:hw') {
        const res = formatDeadlinesMessage(user.state, isPrivate);
        await editTg(chatId, messageId, res.text, res.keyboard);
      } else if (data.startsWith('nf:done:')) {
        const keyArg = data.split(':')[2] || '';
        const open = getOpenTasks(user.state);
        const target = open.find((tk) => shortTaskKey(tk.id) === keyArg);
        if (target?.id) {
          const doneIds = Array.isArray(user.state.doneIds) ? [...(user.state.doneIds as string[])] : [];
          if (!doneIds.includes(String(target.id))) doneIds.push(String(target.id));
          user.state = { ...user.state, doneIds, updatedAt: Date.now() };
          await sbUpsert('nf2_user_state', { user_id: user.userId, state: user.state, updated_at: new Date().toISOString() });
          toast = `✅ Закрыто: ${String(target.title || '').slice(0, 40)}`;
        } else {
          toast = 'Уже отмечено ✓';
        }
        const res = formatDeadlinesMessage(user.state, isPrivate);
        await editTg(chatId, messageId, res.text, res.keyboard);
      } else if (data === 'nf:gpa') {
        const res = formatGpaMessage(user.state, isPrivate);
        await editTg(chatId, messageId, res.text, res.keyboard);
      } else if (data === 'nf:retake') {
        const res = formatRetakeMessage(user.state, isPrivate);
        await editTg(chatId, messageId, res.text, res.keyboard);
      } else if (data.startsWith('nf:price:')) {
        const nextPrice = Math.max(10000, Math.min(200000, Number(data.split(':')[2]) || 35000));
        user.state = { ...user.state, creditPriceKzt: nextPrice, updatedAt: Date.now() };
        await sbUpsert('nf2_user_state', { user_id: user.userId, state: user.state, updated_at: new Date().toISOString() });
        toast = `Тариф обновлён: ${fmtKzt(nextPrice)} ₸ / кр.`;
        const res = formatRetakeMessage(user.state, isPrivate);
        await editTg(chatId, messageId, res.text, res.keyboard);
      } else if (data === 'nf:audit') {
        const res = formatAuditMessage(user.state, isPrivate);
        await editTg(chatId, messageId, res.text, res.keyboard);
      } else if (data === 'nf:cal') {
        const res = await formatCalMessage(user.userId, user.integ, isPrivate);
        await editTg(chatId, messageId, res.text, res.keyboard);
      } else if (data === 'nf:settings') {
        const res = formatSettingsMessage(user.integ);
        await editTg(chatId, messageId, res.text, res.keyboard);
      } else if (data.startsWith('nf:tog:')) {
        const key = data.split(':')[2] as 'morning' | 'evening' | 'grades';
        const cur = getPrefs(user.integ);
        if (key in cur) {
          cur[key] = !cur[key];
          user.integ.tg_prefs = cur;
          await sbPatch(`nf2_integrations?user_id=eq.${encodeURIComponent(user.userId)}`, {
            tg_prefs: cur,
            updated_at: new Date().toISOString(),
          });
          toast = cur[key] ? 'Уведомление включено ✓' : 'Уведомление выключено';
        }
        const res = formatSettingsMessage(user.integ);
        await editTg(chatId, messageId, res.text, res.keyboard);
      }

      await tgApi('answerCallbackQuery', { callback_query_id: cqId, ...(toast ? { text: toast } : {}) });
      return new Response('ok', { status: 200 });
    }

    // 2. Обычные сообщения / команды / голосовые / фото
    const msg = update?.message;
    if (!msg?.chat?.id) return new Response('ok', { status: 200 });

    const chatId = String(msg.chat.id);
    const isPrivate = msg.chat.type === 'private';
    const rawText = String(msg.text || msg.caption || '').trim();
    const cmd = rawText.split(/\s+/)[0].replace(/@[a-zA-Z0-9_]+$/, '').toLowerCase();

    if (cmd === '/start') {
      const arg = rawText.split(/\s+/)[1]?.trim().toUpperCase() || '';
      if (arg.startsWith('NF-')) {
        const rows = await sbGet(`nf2_integrations?telegram_link_code=eq.${encodeURIComponent(arg)}&select=user_id,telegram_link_expires`);
        const match = Array.isArray(rows) ? rows[0] : null;
        if (!match || (match.telegram_link_expires && Date.parse(match.telegram_link_expires) < Date.now())) {
          await sendTg(chatId, '❌ Код привязки не найден или истёк (10 мин). Сгенерируй новый в Narxoz Flow → Профиль → Telegram-бот.');
          return new Response('ok', { status: 200 });
        }
        await sbPatch(`nf2_integrations?user_id=eq.${encodeURIComponent(match.user_id)}`, {
          telegram_chat_id: chatId,
          telegram_link_code: '',
          telegram_link_expires: null,
          updated_at: new Date().toISOString(),
        });
        const linkedUser = await loadUserByChatId(chatId);
        const hub = linkedUser ? formatHubMessage(linkedUser.state, isPrivate) : { text: '', keyboard: mainMenuKeyboard(isPrivate) };
        await sendTg(
          chatId,
          `✅ <b>Аккаунт Narxoz Flow 4.4 привязан!</b>\nТеперь внутри кнопки <b>«Открыть Narxoz Flow»</b> работает мгновенный авто-вход без пароля.\n\n${hub.text}`,
          { keyboard: hub.keyboard }
        );
        return new Response('ok', { status: 200 });
      }
      const existing = await loadUserByChatId(chatId);
      if (existing) {
        const hub = formatHubMessage(existing.state, isPrivate);
        await sendTg(chatId, hub.text, { keyboard: hub.keyboard });
        return new Response('ok', { status: 200 });
      }
      await sendTg(
        chatId,
        '👋 <b>Привет! Это бот Narxoz Flow 4.4 (@narxozflow_bot).</b>\n\nОткрой Narxoz Flow → <b>Профиль → Telegram-бот → Привязать</b>, чтобы включить интерактивный пульт, AI-чат, радар оценок Canvas и авто-вход в Mini App!',
        { withAppBtn: true, isPrivate }
      );
      return new Response('ok', { status: 200 });
    }

    if (cmd === '/du') {
      const st = await checkDuLiveStatus();
      const txt = st.up
        ? (st.slow ? `🟡 <b>du.narxoz.kz отвечает медленно</b> (${st.ms} мс, HTTP ${st.status})` : `🟢 <b>du.narxoz.kz ОНЛАЙН!</b> (${st.ms} мс)`)
        : `🔴 <b>du.narxoz.kz сейчас не отвечает</b> (${st.ms} мс)`;
      await sendTg(chatId, txt, { withAppBtn: true, isPrivate });
      return new Response('ok', { status: 200 });
    }

    const user = await loadUserByChatId(chatId);
    if (!user) {
      if (isPrivate) {
        await sendTg(chatId, '🔗 Сначала привяжи аккаунт в <b>Narxoz Flow → Профиль → Telegram-бот</b> — это займёт 5 секунд!', { withAppBtn: true, isPrivate });
      }
      return new Response('ok', { status: 200 });
    }

    if (cmd === '/menu' || cmd === '/help') {
      const res = formatHubMessage(user.state, isPrivate);
      await sendTg(chatId, res.text, { keyboard: res.keyboard });
    } else if (cmd === '/today') {
      const res = formatDayMessage(user.state, 0);
      await sendTg(chatId, res.text, { keyboard: res.keyboard });
    } else if (cmd === '/tomorrow') {
      const res = formatDayMessage(user.state, 1);
      await sendTg(chatId, res.text, { keyboard: res.keyboard });
    } else if (cmd === '/week') {
      const res = formatWeekMessage(user.state);
      await sendTg(chatId, res.text, { keyboard: res.keyboard });
    } else if (cmd === '/deadlines' || cmd === '/hot' || cmd === '/hw') {
      const res = formatDeadlinesMessage(user.state, isPrivate);
      await sendTg(chatId, res.text, { keyboard: res.keyboard });
    } else if (cmd === '/gpa' || cmd === '/grades') {
      const res = formatGpaMessage(user.state, isPrivate);
      await sendTg(chatId, res.text, { keyboard: res.keyboard });
    } else if (cmd === '/retake') {
      const res = formatRetakeMessage(user.state, isPrivate);
      await sendTg(chatId, res.text, { keyboard: res.keyboard });
    } else if (cmd === '/audit') {
      const res = formatAuditMessage(user.state, isPrivate);
      await sendTg(chatId, res.text, { keyboard: res.keyboard });
    } else if (cmd === '/cal' || cmd === '/calendar') {
      const res = await formatCalMessage(user.userId, user.integ, isPrivate);
      await sendTg(chatId, res.text, { keyboard: res.keyboard });
    } else if (cmd === '/settings') {
      const res = formatSettingsMessage(user.integ);
      await sendTg(chatId, res.text, { keyboard: res.keyboard });
    } else if (msg.voice?.file_id) {
      await tgApi('sendChatAction', { chat_id: chatId, action: 'typing' });
      await sendTg(chatId, '🎙 Расшифровываю голосовое в задачу…');
      try {
        const { b64 } = await downloadTgFileBase64(msg.voice.file_id);
        const parsed = await callGeminiJson([
          { text: `Расшифруй голосовую заметку студента Narxoz и извлеки задачу. Верни СТРОГО JSON:\n{"title":"Короткое название задачи","note":"Детали","due":"YYYY-MM-DD или пустая строка"}` },
          { inline_data: { mime_type: msg.voice.mime_type || 'audio/ogg', data: b64 } },
        ]);
        const defaultSubId = Array.isArray(user.state.customCourses) && (user.state.customCourses as Array<Record<string, unknown>>)[0]?.id
          ? String((user.state.customCourses as Array<Record<string, unknown>>)[0].id)
          : 'general';
        const newTask = {
          id: `tg-v-${Date.now()}`,
          subjectId: defaultSubId,
          title: String(parsed.title || 'Голосовая заметка из Telegram'),
          note: String(parsed.note || ''),
          due: String(parsed.due || ''),
          priority: 'med',
          source: 'telegram',
        };
        const tasks = Array.isArray(user.state.tasks) ? [newTask, ...user.state.tasks] : [newTask];
        await sbUpsert('nf2_user_state', {
          user_id: user.userId,
          state: { ...user.state, tasks, updatedAt: Date.now() },
          updated_at: new Date().toISOString(),
        });
        await sendTg(chatId, `✅ <b>Задача добавлена в Narxoz Flow!</b>\n• ${escHtml(newTask.title)}${newTask.due ? `\n⏰ Срок: ${escHtml(newTask.due)}` : ''}`, {
          keyboard: [[{ text: '🔥 Все дедлайны', callback_data: 'nf:hw' }, { text: '🏠 Меню', callback_data: 'nf:menu' }]],
        });
      } catch (err) {
        await sendTg(chatId, `⚠️ Не удалось распознать голосовое: ${escHtml((err as Error).message)}`);
      }
    } else if (msg.photo?.length || /#конспект/i.test(rawText)) {
      await tgApi('sendChatAction', { chat_id: chatId, action: 'typing' });
      await sendTg(chatId, '✨ Gemini собирает конспект и карточки…');
      try {
        const biggest = msg.photo?.length ? msg.photo[msg.photo.length - 1] : null;
        const { b64 } = biggest ? await downloadTgFileBase64(biggest.file_id) : { b64: '' };
        const parts: Array<Record<string, unknown>> = [
          { text: `Сделай структурированный конспект для студента Narxoz. Верни СТРОГО JSON:\n{"title":"Название","subtitle":"Суть","cards":[{"title":"Правило","formula":"Формула/код","note":"Пояснение"}],"examples":[],"flash":[{"q":"Вопрос","a":"Ответ"}]}` },
        ];
        const cleanText = rawText.replace(/#конспект/gi, '').trim();
        if (cleanText) parts.push({ text: cleanText.slice(0, 12000) });
        if (b64) parts.push({ inline_data: { mime_type: 'image/jpeg', data: b64 } });
        const topicData = await callGeminiJson(parts);
        const defaultSubId = Array.isArray(user.state.customCourses) && (user.state.customCourses as Array<Record<string, unknown>>)[0]?.id
          ? String((user.state.customCourses as Array<Record<string, unknown>>)[0].id)
          : 'general';
        const newTopic = {
          id: `tg-ai-${Date.now()}`,
          subjectId: defaultSubId,
          title: String(topicData.title || 'AI-конспект из Telegram'),
          subtitle: String(topicData.subtitle || 'Из Telegram-бота'),
          level: 'AI-конспект',
          isAI: true,
          cards: Array.isArray(topicData.cards) ? topicData.cards.slice(0, 6) : [],
          examples: Array.isArray(topicData.examples) ? topicData.examples.slice(0, 2) : [],
          flash: Array.isArray(topicData.flash) ? topicData.flash.slice(0, 8) : [],
        };
        const aiTopics = Array.isArray(user.state.aiTopics) ? [newTopic, ...user.state.aiTopics] : [newTopic];
        await sbUpsert('nf2_user_state', {
          user_id: user.userId,
          state: { ...user.state, aiTopics, updatedAt: Date.now() },
          updated_at: new Date().toISOString(),
        });
        await sendTg(chatId, `✅ <b>Конспект «${escHtml(newTopic.title)}» сохранён в Narxoz Flow!</b>`, {
          keyboard: [[appBtn('📚 Открыть конспекты', isPrivate, '#learn'), { text: '🏠 Меню', callback_data: 'nf:menu' }]],
        });
      } catch (err) {
        await sendTg(chatId, `⚠️ Ошибка конспекта: ${escHtml((err as Error).message)}`);
      }
    } else if (cmd === '/ask' || (isPrivate && rawText && !rawText.startsWith('/'))) {
      const q = cmd === '/ask' ? rawText.replace(/^\/ask(?:@\w+)?\s*/i, '').trim() : rawText;
      if (!q) {
        await sendTg(chatId, '🤖 Напиши вопрос после <code>/ask</code> или просто отправь сообщение — я отвечу с учётом твоих курсов и дедлайнов!', {
          keyboard: [[{ text: '🏠 Меню', callback_data: 'nf:menu' }]],
        });
        return new Response('ok', { status: 200 });
      }
      const quota = await checkTgAiQuota(user.userId);
      if (!quota.allowed) {
        await sendTg(chatId, `⏳ Дневной лимит общего AI (${quota.limit}/день) исчерпан — вставь бесплатный ключ Google AI Studio в <b>Narxoz Flow → Профиль</b> для безлимита!`, {
          keyboard: [[appBtn('🔑 Открыть Профиль', isPrivate, '#profile'), { text: '🏠 Меню', callback_data: 'nf:menu' }]],
        });
        return new Response('ok', { status: 200 });
      }
      await tgApi('sendChatAction', { chat_id: chatId, action: 'typing' });
      try {
        const answer = await callGeminiChat(q, user.state);
        await sendTg(chatId, `✨ <b>Narxoz AI:</b>\n\n${escHtml(answer)}`, {
          keyboard: [[{ text: '🏠 Меню', callback_data: 'nf:menu' }, appBtn('🤖 Продолжить в аппке', isPrivate)]],
        });
      } catch (err) {
        await sendTg(chatId, `⚠️ AI временно недоступен: ${escHtml((err as Error).message)}`, {
          keyboard: [[{ text: '🏠 Меню', callback_data: 'nf:menu' }]],
        });
      }
    } else if (isPrivate) {
      const hub = formatHubMessage(user.state, isPrivate);
      await sendTg(chatId, hub.text, { keyboard: hub.keyboard });
    }
  } catch {}

  return new Response('ok', { status: 200 });
});
