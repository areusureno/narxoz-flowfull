// Supabase Edge Function: Telegram-бот Narxoz Flow 4.1 (@narxozflow_bot)
// Возможности:
//   - GET ?status=1 -> безопасная диагностика (без утечки токенов)
//   - GET/POST ?setup=1 -> 1-клик авто-настройка Telegram Webhook, меню команд и кнопки Mini App!
//   - Команды в личке и ГРУППОВЫХ чатах: /today, /tomorrow, /deadlines, /gpa, /du, /start NF-XXXXXX
//   - Фото доски / текст с #конспект -> AI-конспект прямо в Narxoz Flow
//   - Голосовые заметки (voice) -> Gemini расшифровывает и сохраняет задачу/дедлайн в Narxoz Flow!
//   - POST ?cron=morning  -> утренний брифинг (пары + горящие ДЗ)
//   - POST ?cron=evening  -> вечерний «Умный будильник» (пары завтра + горящие ДЗ)
//   - POST ?cron=radar    -> Grade & Deadline Radar (пуш при новой оценке или переносе дедлайна Canvas!)
//   - POST ?cron=du-ping  -> DU Up-Detector (пинг du.narxoz.kz + пуш когда DU оживает!)

const ALMATY_OFFSET_MS = 5 * 60 * 60 * 1000;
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

async function sendTg(chatId: string | number, text: string, { withAppBtn = false, isPrivate = true } = {}) {
  const { botToken, miniAppUrl } = getEnv();
  if (!botToken) return;
  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  };
  if (withAppBtn && miniAppUrl) {
    payload.reply_markup = {
      inline_keyboard: [[
        isPrivate
          ? { text: '🚀 Открыть Narxoz Flow', web_app: { url: miniAppUrl } }
          : { text: '🚀 Открыть Narxoz Flow', url: miniAppUrl },
      ]],
    };
  }
  await tgApi('sendMessage', payload);
}

function escHtml(s: unknown): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function almatyNow(offsetDays = 0) {
  return new Date(Date.now() + ALMATY_OFFSET_MS + offsetDays * 86400000);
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

function formatDayMessage(state: Record<string, unknown>, offsetDays = 0): string {
  const dt = almatyNow(offsetDays);
  const dow = dt.getUTCDay();
  const label = offsetDays === 0 ? 'сегодня' : 'завтра';
  if (dow === 0) return `☀️ <b>Воскресенье — выходной!</b> Пар ${label} нет.`;

  const sched = Array.isArray(state.customSchedule) ? (state.customSchedule as Array<Record<string, unknown>>) : [];
  const lessons = sched
    .filter((l) => Number(l.day) === dow && !l.canceled)
    .sort((a, b) => String(a.start || '').localeCompare(String(b.start || '')));

  if (!lessons.length) return `📅 <b>На ${label} пар не найдено.</b>\nСинхронизируй расписание из DU в Narxoz Flow.`;
  const lines = lessons.map((l) =>
    `• <b>${escHtml(l.start)}–${escHtml(l.end)}</b> · ${escHtml(courseTitle(state, String(l.subjectId || '')))}${l.room ? ` (ауд. ${escHtml(l.room)})` : ''}`
  );
  return `📅 <b>Пары на ${label}:</b>\n\n${lines.join('\n')}`;
}

function formatDeadlinesMessage(state: Record<string, unknown>): string {
  const tasks = Array.isArray(state.tasks) ? (state.tasks as Array<Record<string, unknown>>) : [];
  const doneSet = new Set(Array.isArray(state.doneIds) ? (state.doneIds as string[]) : []);
  const todayIso = almatyNow().toISOString().slice(0, 10);

  const open = tasks
    .filter((tk) => !doneSet.has(String(tk.id)))
    .sort((a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999')));

  if (!open.length) return '✅ <b>Все дедлайны закрыты!</b> Никаких хвостов.';

  const hot = open.filter((tk) => {
    if (tk.submissionState === 'missing') return true;
    if (!tk.due) return false;
    const diffDays = Math.round((Date.parse(`${tk.due}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / 86400000);
    return diffDays <= 3;
  });

  const list = (hot.length ? hot : open).slice(0, 8);
  const header = hot.length
    ? `🔥 <b>Горящие дедлайны Canvas (${hot.length}):</b>`
    : `📝 <b>Ближайшие задания (${open.length}):</b>`;

  const lines = list.map((tk) => {
    const sub = courseTitle(state, String(tk.subjectId || ''));
    const dueTxt = tk.due ? `${tk.due}${tk.dueTime ? ` ${tk.dueTime}` : ''}` : 'без даты';
    const link = tk.htmlUrl ? ` · <a href="${escHtml(tk.htmlUrl)}">Canvas</a>` : '';
    return `• <b>${escHtml(tk.title)}</b>\n  ${escHtml(sub)} · ⏰ ${escHtml(dueTxt)}${link}`;
  });
  return `${header}\n\n${lines.join('\n')}`;
}

function formatGpaMessage(state: Record<string, unknown>): string {
  const grades = (state.grades || {}) as Record<string, Record<string, unknown>>;
  const hidden = new Set(Array.isArray(state.hiddenCourseIds) ? (state.hiddenCourseIds as string[]) : []);
  const entries = Object.entries(grades).filter(([id]) => !hidden.has(id));
  if (!entries.length) return '📊 Оценок пока нет — подключи Canvas и DU в Narxoz Flow.';

  let weighted = 0;
  let totalCredits = 0;
  let scholarship = true;
  const rows: string[] = [];

  for (const [id, g] of entries) {
    const scheme = String(g.scheme || '2rk');
    const rk1 = Number(g.rk1) || 0;
    const rk2 = Number(g.rk2) || 0;
    const ex = Number(g.exam) || 0;
    const cr = Math.max(1, Number(g.credits) || 5);

    let tot = 0;
    let detail = '';
    if (scheme === 'summative') {
      tot = Math.max(0, Math.min(100, Number(g.summative ?? rk1 ?? 0)));
      detail = 'Суммативно';
    } else if (scheme === '1rk') {
      tot = rk1 < 50 || ex < 50 ? 0 : rk1 * 0.6 + ex * 0.4;
      detail = `РК ${Math.round(rk1)} / Экз ${Math.round(ex)}`;
    } else {
      const adm = (rk1 + rk2) / 2;
      tot = adm < 50 || ex < 50 ? 0 : rk1 * 0.3 + rk2 * 0.3 + ex * 0.4;
      detail = `ВСК1 ${Math.round(rk1)} / ВСК2 ${Math.round(rk2)}`;
    }

    const gr = calcGpaScore(tot);
    weighted += gr.gpa * cr;
    totalCredits += cr;
    if (tot < 70) scholarship = false;
    rows.push(`• <b>${escHtml(courseTitle(state, id))}</b>: ${tot.toFixed(1)}% (${gr.letter}) · ${detail}`);
  }

  const gpa = totalCredits ? weighted / totalCredits : 0;
  return `🎓 <b>Прогноз GPA: ${gpa.toFixed(2)} / 4.00</b>\n${scholarship ? '✅ Стипендия в безопасности (все ≥ 70%)' : '⚠️ Риск стипендии (есть предмет < 70%)'}\n\n${rows.join('\n')}`;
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

async function loadUserByChatId(chatId: string) {
  const rows = await sbGet(`nf2_integrations?telegram_chat_id=eq.${encodeURIComponent(chatId)}&select=*`);
  const integ = Array.isArray(rows) ? rows[0] : null;
  if (!integ?.user_id) return null;
  const stRows = await sbGet(`nf2_user_state?user_id=eq.${encodeURIComponent(integ.user_id)}&select=*`);
  const st = Array.isArray(stRows) ? stRows[0]?.state || {} : {};
  return { userId: String(integ.user_id), integ, state: st };
}

// Grade & Deadline Radar: сравнивает текущие оценки и дедлайны Canvas с прошлым снимком
async function runGradeRadarForUser(row: Record<string, unknown>) {
  const token = String(row.canvas_token || '').trim();
  const chatId = String(row.telegram_chat_id || '').trim();
  const baseUrl = String(row.canvas_base_url || 'https://canvas.narxoz.kz').replace(/\/+$/, '');
  if (!token || !chatId) return 0;

  const coursesRes = await fetch(`${baseUrl}/api/v1/courses?enrollment_state=active&per_page=20`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  if (!coursesRes.ok) return 0;
  const courses = await coursesRes.json().catch(() => []);
  const prevSnap = ((row.canvas_summary as Record<string, unknown> | null)?.radarSnap || {}) as Record<string, { score: number | null; due: string; comment: string }>;
  const nextSnap: Record<string, { score: number | null; due: string; comment: string }> = {};
  const alerts: string[] = [];

  for (const c of Array.isArray(courses) ? courses.slice(0, 8) : []) {
    if (!c?.id || c.access_restricted_by_date) continue;
    const asgRes = await fetch(`${baseUrl}/api/v1/courses/${c.id}/assignments?include[]=submission&per_page=40`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    }).catch(() => null);
    if (!asgRes || !asgRes.ok) continue;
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
      if (!prev) continue; // первый снимок не спамим
      if (score !== null && score !== prev.score) {
        alerts.push(`🟢 <b>Новая оценка!</b> ${escHtml(c.name)} — ${escHtml(a.name)}: <b>${score}/${a.points_possible || 100}</b>${comment ? `\n   💬 ${escHtml(comment)}` : ''}`);
      } else if (due && prev.due && due !== prev.due) {
        alerts.push(`⏰ <b>Изменился дедлайн!</b> ${escHtml(c.name)} — ${escHtml(a.name)} → <b>${escHtml(due.replace('T', ' '))}</b>`);
      }
    }
  }

  const prevSummary = (row.canvas_summary || {}) as Record<string, unknown>;
  await sbPatch(`nf2_integrations?user_id=eq.${encodeURIComponent(String(row.user_id))}`, {
    canvas_summary: { ...prevSummary, radarSnap: nextSnap },
    updated_at: new Date().toISOString(),
  });

  if (alerts.length) {
    await sendTg(chatId, `🔔 <b>Радар Canvas — свежие обновления:</b>\n\n${alerts.slice(0, 8).join('\n\n')}`, { withAppBtn: true, isPrivate: !chatId.startsWith('-') });
    return 1;
  }
  return 0;
}

// 1-клик авто-настройка бота: Webhook + меню команд + кнопка Mini App!
async function runBotAutoSetup() {
  const { botToken, miniAppUrl, sbUrl } = getEnv();
  if (!botToken) {
    return jsonRes({
      ok: false,
      step: 'missing_secret',
      error: 'TELEGRAM_BOT_TOKEN ещё не добавлен в Supabase Edge Function Secrets.',
    }, 400);
  }
  const webhookUrl = `${sbUrl}/functions/v1/telegram-bot`;
  const me = await tgApi('getMe');
  if (!me?.ok) {
    return jsonRes({
      ok: false,
      step: 'invalid_token',
      error: 'TELEGRAM_BOT_TOKEN в Supabase Secrets неверный (проверь, нет ли пробелов или префикса bot).',
      telegramError: me?.description || '',
    }, 400);
  }
  const wh = await tgApi('setWebhook', {
    url: webhookUrl,
    drop_pending_updates: true,
    allowed_updates: ['message'],
  });
  const cmds = await tgApi('setMyCommands', {
    commands: [
      { command: 'today', description: 'Пары на сегодня' },
      { command: 'tomorrow', description: 'Пары на завтра' },
      { command: 'deadlines', description: '🔥 Горящие ДЗ Canvas' },
      { command: 'gpa', description: '🎓 Прогноз GPA и стипендии' },
      { command: 'du', description: '🟢 Статус du.narxoz.kz сейчас' },
      { command: 'start', description: 'Привязать аккаунт Narxoz Flow' },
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
    bot: me.result?.username ? `@${me.result.username}` : '',
    webhookUrl,
    webhookSet: wh,
    commandsSet: Boolean(cmds?.ok),
    miniAppMenuSet: Boolean(menu?.ok),
    webhookInfo: {
      url: info?.result?.url || '',
      pending_update_count: info?.result?.pending_update_count ?? 0,
      last_error_message: info?.result?.last_error_message || null,
    },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const url = new URL(req.url);
  const env = getEnv();

  // Диагностика без утечки секретов
  if (url.searchParams.get('status') === '1') {
    const me = env.botToken ? await tgApi('getMe') : null;
    const wh = env.botToken ? await tgApi('getWebhookInfo') : null;
    return jsonRes({
      ok: true,
      version: '4.1',
      secrets: {
        TELEGRAM_BOT_TOKEN: Boolean(env.botToken),
        GEMINI_API_KEY: Boolean(env.geminiKey),
        MINI_APP_URL: env.miniAppUrl,
      },
      bot: me?.ok ? `@${me.result?.username}` : (me?.description || 'not_configured'),
      webhook: wh?.ok ? {
        url: wh.result?.url || '',
        pending_update_count: wh.result?.pending_update_count ?? 0,
        last_error_message: wh.result?.last_error_message || null,
      } : null,
    });
  }

  // 1-клик авто-настройка Telegram Webhook + команд + Mini App кнопки
  if (url.searchParams.get('setup') === '1') {
    return runBotAutoSetup();
  }

  if (req.method !== 'POST') return new Response('Narxoz Flow 4.1 Telegram Bot OK', { status: 200, headers: CORS });

  const cronMode = url.searchParams.get('cron');

  if (cronMode) {
    if (env.cronSecret && req.headers.get('x-cron-secret') !== env.cronSecret) {
      return new Response('Unauthorized', { status: 401 });
    }
    const linked = await sbGet('nf2_integrations?telegram_chat_id=not.is.null&telegram_chat_id=neq.&select=*');
    const rows = Array.isArray(linked) ? linked : [];

    if (cronMode === 'du-ping') {
      const st = await checkDuLiveStatus();
      let sent = 0;
      if (st.up && !st.slow) {
        for (const r of rows) {
          const prevDown = Boolean((r.du_summary as Record<string, unknown> | null)?.lastPingDown);
          if (prevDown) {
            await sendTg(r.telegram_chat_id, `🟢 <b>DU.NARXOZ.KZ ОЖИЛ!</b> (${st.ms} мс) — залетай регистрироваться!`, { withAppBtn: true, isPrivate: !String(r.telegram_chat_id).startsWith('-') });
            sent++;
          }
          await sbPatch(`nf2_integrations?user_id=eq.${encodeURIComponent(String(r.user_id))}`, {
            du_summary: { ...(r.du_summary || {}), lastPingDown: false },
          });
        }
      } else {
        for (const r of rows) {
          await sbPatch(`nf2_integrations?user_id=eq.${encodeURIComponent(String(r.user_id))}`, {
            du_summary: { ...(r.du_summary || {}), lastPingDown: true },
          });
        }
      }
      return jsonRes({ ok: true, du: st, sent });
    }

    if (cronMode === 'radar') {
      let sent = 0;
      for (const r of rows) sent += await runGradeRadarForUser(r).catch(() => 0);
      return jsonRes({ ok: true, sent });
    }

    if (cronMode === 'morning' || cronMode === 'evening') {
      let sent = 0;
      for (const r of rows) {
        const u = await loadUserByChatId(String(r.telegram_chat_id));
        if (!u) continue;
        const msg = cronMode === 'morning'
          ? `☀️ <b>Доброе утро! Брифинг Narxoz Flow</b>\n\n${formatDayMessage(u.state, 0)}\n\n${formatDeadlinesMessage(u.state)}`
          : `🌙 <b>Умный будильник на завтра</b>\n\n${formatDayMessage(u.state, 1)}\n\n${formatDeadlinesMessage(u.state)}`;
        await sendTg(r.telegram_chat_id, msg, { withAppBtn: true, isPrivate: !String(r.telegram_chat_id).startsWith('-') });
        sent++;
      }
      return jsonRes({ ok: true, sent });
    }
  }

  // ── Обычный Telegram Webhook (личка + групповые чаты) ──
  try {
    const update = await req.json();
    const msg = update?.message;
    if (!msg?.chat?.id) return new Response('ok', { status: 200 });

    const chatId = String(msg.chat.id);
    const isPrivate = msg.chat.type === 'private';
    const rawText = String(msg.text || msg.caption || '').trim();
    // Убираем суффикс @narxozflow_bot для работы команд в групповых чатах!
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
        await sendTg(
          chatId,
          '✅ <b>Аккаунт Narxoz Flow 4.1 привязан!</b>\n\nКоманды:\n/today — пары на сегодня\n/tomorrow — пары на завтра\n/deadlines — 🔥 горящие ДЗ Canvas\n/gpa — 🎓 прогноз GPA и стипендии\n/du — 🟢 статус du.narxoz.kz сейчас\n🎙 Голосовое — расшифрую и добавлю задачу\n📸 Фото доски — сделаю AI-конспект прямо в аппку!',
          { withAppBtn: true, isPrivate }
        );
        return new Response('ok', { status: 200 });
      }
      await sendTg(
        chatId,
        '👋 <b>Привет! Это бот Narxoz Flow 4.1 (@narxozflow_bot).</b>\n\nОткрой Narxoz Flow → <b>Профиль → Telegram-бот → Привязать</b> и нажми 1 кнопку (или сразу проверь статус портала командой /du).',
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
        await sendTg(chatId, '🔗 Сначала привяжи аккаунт в <b>Narxoz Flow → Профиль → Telegram-бот</b> (или проверь статус портала командой /du).', { withAppBtn: true, isPrivate });
      }
      return new Response('ok', { status: 200 });
    }

    if (cmd === '/today') {
      await sendTg(chatId, formatDayMessage(user.state, 0), { withAppBtn: true, isPrivate });
    } else if (cmd === '/tomorrow') {
      await sendTg(chatId, formatDayMessage(user.state, 1), { withAppBtn: true, isPrivate });
    } else if (cmd === '/deadlines' || cmd === '/hot') {
      await sendTg(chatId, formatDeadlinesMessage(user.state), { withAppBtn: true, isPrivate });
    } else if (cmd === '/gpa') {
      await sendTg(chatId, formatGpaMessage(user.state), { withAppBtn: true, isPrivate });
    } else if (msg.voice?.file_id) {
      await sendTg(chatId, '🎙 Расшифровываю голосовое в задачу…');
      try {
        const { b64 } = await downloadTgFileBase64(msg.voice.file_id);
        const parsed = await callGeminiJson([
          { text: `Расшифруй голосовую заметку студента Narxoz и извлеки задачу. Верни СТРОГО JSON:\n{"title":"Короткое название задачи","note":"Детали","due":"YYYY-MM-DD или пустая строка"}` },
          { inline_data: { mime_type: msg.voice.mime_type || 'audio/ogg', data: b64 } },
        ]);
        const defaultSubId = Array.isArray(user.state.customCourses) && user.state.customCourses[0]?.id
          ? String(user.state.customCourses[0].id)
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
        await sendTg(chatId, `✅ <b>Задача добавлена в Narxoz Flow!</b>\n• ${escHtml(newTask.title)}${newTask.due ? `\n⏰ Срок: ${escHtml(newTask.due)}` : ''}`, { withAppBtn: true, isPrivate });
      } catch (err) {
        await sendTg(chatId, `⚠️ Не удалось распознать голосовое: ${escHtml((err as Error).message)}`);
      }
    } else if (msg.photo?.length || /#конспект/i.test(rawText)) {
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
        const defaultSubId = Array.isArray(user.state.customCourses) && user.state.customCourses[0]?.id
          ? String(user.state.customCourses[0].id)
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
        await sendTg(chatId, `✅ <b>Конспект «${escHtml(newTopic.title)}» сохранён в Narxoz Flow!</b>`, { withAppBtn: true, isPrivate });
      } catch (err) {
        await sendTg(chatId, `⚠️ Ошибка конспекта: ${escHtml((err as Error).message)}`);
      }
    } else if (isPrivate) {
      await sendTg(chatId, 'Команды:\n/today — пары сегодня\n/tomorrow — пары завтра\n/deadlines — 🔥 горящие ДЗ\n/gpa — прогноз GPA\n/du — статус du.narxoz.kz\n🎙 Голосовое → задача · 📸 Фото → AI-конспект', { withAppBtn: true, isPrivate });
    }
  } catch {}

  return new Response('ok', { status: 200 });
});
