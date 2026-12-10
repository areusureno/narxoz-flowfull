// Supabase Edge Function: Telegram-бот Narxoz Flow 3.0 (Эпизод 6)
// Без внешних зависимостей — деплоится в Supabase -> Edge Functions -> `telegram-bot` (Verify JWT: OFF).
//
// Нужные Secrets (Supabase -> Edge Functions -> Secrets):
//   TELEGRAM_BOT_TOKEN        — токен от @BotFather
//   MINI_APP_URL              — URL задеплоенного Narxoz Flow (например https://narxoz-flow.vercel.app)
//   GEMINI_API_KEY            — (опционально) ключ Google AI Studio для AI-конспектов из фото/текста в боте
//   CRON_SECRET               — (опционально) секрет для утренней рассылки POST ?cron=morning
//   (SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY уже встроены в Supabase автоматически!)
//
// Установка Webhook (1 команда в браузере или curl):
//   https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook?url=https://pcaroixxpeefkzkxzlci.supabase.co/functions/v1/telegram-bot

const ALMATY_OFFSET_MS = 5 * 60 * 60 * 1000;

const SUBJECT_NAMES: Record<string, string> = {
  linalg: 'Линейная алгебра',
  calc1: 'Математический анализ 1',
  algo: 'АиП (Java)',
  ethics: 'Этика и письмо',
  english: 'Иностранный язык',
};

function getEnv() {
  return {
    botToken: Deno.env.get('TELEGRAM_BOT_TOKEN') || '',
    miniAppUrl: (Deno.env.get('MINI_APP_URL') || '').replace(/\/+$/, ''),
    geminiKey: Deno.env.get('GEMINI_API_KEY') || '',
    cronSecret: Deno.env.get('CRON_SECRET') || '',
    sbUrl: (Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, ''),
    sbKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '',
  };
}

function sbHeaders(sbKey: string) {
  return {
    apikey: sbKey,
    Authorization: `Bearer ${sbKey}`,
    'Content-Type': 'application/json',
  };
}

async function sbGet(path: string) {
  const { sbUrl, sbKey } = getEnv();
  const res = await fetch(`${sbUrl}/rest/v1/${path}`, { headers: sbHeaders(sbKey) });
  if (!res.ok) return [];
  return res.json().catch(() => []);
}

async function sbUpsert(table: string, body: Record<string, unknown>) {
  const { sbUrl, sbKey } = getEnv();
  await fetch(`${sbUrl}/rest/v1/${table}`, {
    method: 'POST',
    headers: { ...sbHeaders(sbKey), Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify(body),
  });
}

async function sbPatch(path: string, body: Record<string, unknown>) {
  const { sbUrl, sbKey } = getEnv();
  await fetch(`${sbUrl}/rest/v1/${path}`, {
    method: 'PATCH',
    headers: sbHeaders(sbKey),
    body: JSON.stringify(body),
  });
}

async function sendTg(chatId: string | number, text: string, withAppBtn = false) {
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
      inline_keyboard: [[{ text: 'Открыть Narxoz Flow 3.0', web_app: { url: miniAppUrl } }]],
    };
  }
  await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

function escHtml(s: unknown): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function almatyNow() {
  return new Date(Date.now() + ALMATY_OFFSET_MS);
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
  const custom = Array.isArray(state.customCourses) ? (state.customCourses as Array<Record<string, unknown>>) : [];
  const found = custom.find((c) => c.id === id);
  return String(found?.short || found?.name || SUBJECT_NAMES[id] || id);
}

function formatTodayMessage(state: Record<string, unknown>): string {
  const now = almatyNow();
  const dow = now.getUTCDay(); // 0=Вс, 1..6=Пн..Сб
  if (dow === 0) return '☀️ <b>Воскресенье — выходной!</b>\nПар нет, проверь /deadlines или отдохни.';

  const sched = Array.isArray(state.customSchedule) ? (state.customSchedule as Array<Record<string, unknown>>) : [];
  const lessons = sched
    .filter((l) => Number(l.day) === dow && !l.canceled)
    .sort((a, b) => String(a.start || '').localeCompare(String(b.start || '')));

  if (!lessons.length) {
    return '📅 <b>На сегодня пар не найдено.</b>\nЕсли расписание ещё не синхронизировано, открой Narxoz Flow → DU Sync.';
  }

  const lines = lessons.map((l) =>
    `• <b>${escHtml(l.start)}–${escHtml(l.end)}</b> · ${escHtml(courseTitle(state, String(l.subjectId || '')))}\n  Ауд. ${escHtml(l.room || '—')} (${escHtml(l.type || 'Пара')})`
  );
  return `📅 <b>Пары на сегодня:</b>\n\n${lines.join('\n')}`;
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
  const grades = (state.grades || {}) as Record<string, Record<string, number>>;
  const entries = Object.entries(grades);
  if (!entries.length) return '📊 Оценок пока нет — подключи Canvas и DU в Narxoz Flow.';

  let weighted = 0;
  let totalCredits = 0;
  let scholarship = true;
  const rows: string[] = [];

  for (const [id, g] of entries) {
    const rk1 = Number(g.rk1) || 0;
    const rk2 = Number(g.rk2) || 0;
    const ex = Number(g.exam) || 0;
    const cr = Math.max(1, Number(g.credits) || 5);
    const adm = (rk1 + rk2) / 2;
    const tot = adm < 50 || ex < 50 ? 0 : rk1 * 0.3 + rk2 * 0.3 + ex * 0.4;
    const gr = calcGpaScore(tot);
    weighted += gr.gpa * cr;
    totalCredits += cr;
    if (tot < 70) scholarship = false;
    rows.push(`• <b>${escHtml(courseTitle(state, id))}</b>: ${tot.toFixed(1)}% (${gr.letter}) · ВСК1 ${rk1} / ВСК2 ${rk2}`);
  }

  const gpa = totalCredits ? weighted / totalCredits : 0;
  return `🎓 <b>Прогноз GPA: ${gpa.toFixed(2)} / 4.00</b>\n${scholarship ? '✅ Стипендия в безопасности (все ≥ 70%)' : '⚠️ Риск стипендии (есть предмет < 70%)'}\n\n${rows.join('\n')}`;
}

async function generateQuickNoteFromTg(text: string, imageBase64 = '') {
  const { geminiKey } = getEnv();
  if (!geminiKey) throw new Error('GEMINI_API_KEY не задан в Secrets');
  const parts: Array<Record<string, unknown>> = [
    {
      text: `Ты — тьютор Narxoz University. Сделай короткий структурированный конспект и верни СТРОГО JSON:
{"title":"Название темы","subtitle":"Суть в 1 предложении","cards":[{"title":"Правило","formula":"Формула или код","note":"Пояснение"}],"examples":[],"flash":[{"q":"Вопрос","a":"Ответ"}]}`,
    },
  ];
  if (text) parts.push({ text: `\nМатериал:\n${text.slice(0, 12000)}` });
  if (imageBase64) parts.push({ inline_data: { mime_type: 'image/jpeg', data: imageBase64 } });

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${encodeURIComponent(geminiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: 0.35, responseMimeType: 'application/json' },
      }),
    }
  );
  if (!res.ok) throw new Error(`Gemini ${res.status}`);
  const data = await res.json();
  const raw = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}')
    .replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  return JSON.parse(raw || '{}');
}

async function downloadTgPhotoBase64(fileId: string): Promise<string> {
  const { botToken } = getEnv();
  const metaRes = await fetch(`https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(fileId)}`);
  const meta = await metaRes.json();
  const filePath = meta?.result?.file_path;
  if (!filePath) return '';
  const binRes = await fetch(`https://api.telegram.org/file/bot${botToken}/${filePath}`);
  const bytes = new Uint8Array(await binRes.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

async function loadUserByChatId(chatId: string) {
  const rows = await sbGet(`nf2_integrations?telegram_chat_id=eq.${encodeURIComponent(chatId)}&select=*`);
  const integ = Array.isArray(rows) ? rows[0] : null;
  if (!integ?.user_id) return null;
  const stRows = await sbGet(`nf2_user_state?user_id=eq.${encodeURIComponent(integ.user_id)}&select=*`);
  const st = Array.isArray(stRows) ? stRows[0]?.state || {} : {};
  return { userId: String(integ.user_id), integ, state: st };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Narxoz Flow Telegram Bot OK', { status: 200 });

  const url = new URL(req.url);
  const { cronSecret } = getEnv();

  // ── Утренний брифинг по Cron (POST ?cron=morning) ──
  if (url.searchParams.get('cron') === 'morning') {
    if (cronSecret && req.headers.get('x-cron-secret') !== cronSecret) {
      return new Response('Unauthorized', { status: 401 });
    }
    const linked = await sbGet('nf2_integrations?telegram_chat_id=neq.&select=user_id,telegram_chat_id');
    let sent = 0;
    for (const row of Array.isArray(linked) ? linked : []) {
      const u = await loadUserByChatId(String(row.telegram_chat_id));
      if (!u) continue;
      const msg = `☀️ <b>Доброе утро! Брифинг Narxoz Flow</b>\n\n${formatTodayMessage(u.state)}\n\n${formatDeadlinesMessage(u.state)}`;
      await sendTg(row.telegram_chat_id, msg, true);
      sent++;
    }
    return new Response(JSON.stringify({ ok: true, sent }), { headers: { 'Content-Type': 'application/json' } });
  }

  // ── Обычный Telegram Webhook ──
  try {
    const update = await req.json();
    const msg = update?.message;
    if (!msg?.chat?.id) return new Response('ok', { status: 200 });

    const chatId = String(msg.chat.id);
    const text = String(msg.text || msg.caption || '').trim();

    // 1) Привязка аккаунта: /start NF-XXXXXX
    if (text.startsWith('/start')) {
      const arg = text.split(/\s+/)[1]?.trim().toUpperCase() || '';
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
          '✅ <b>Аккаунт Narxoz Flow привязан!</b>\n\nДоступные команды:\n/today — пары на сегодня\n/deadlines — 🔥 горящие дедлайны Canvas\n/gpa — 100% прогноз GPA и стипендия\n📸 Пришли фото доски или текст с <code>#конспект</code> — сохраню AI-конспект прямо в аппку!',
          true
        );
        return new Response('ok', { status: 200 });
      }
      await sendTg(
        chatId,
        '👋 <b>Привет! Это бот Narxoz Flow 3.0.</b>\n\nЧтобы подключить расписание, горящие ДЗ Canvas и GPA:\n1. Открой Narxoz Flow → <b>Профиль → Telegram-бот → Привязать</b>\n2. Пришли мне команду <code>/start NF-XXXXXX</code>',
        true
      );
      return new Response('ok', { status: 200 });
    }

    const user = await loadUserByChatId(chatId);
    if (!user) {
      await sendTg(chatId, '🔗 Сначала привяжи аккаунт: открой <b>Narxoz Flow → Профиль → Telegram-бот</b> и пришли мне код <code>/start NF-XXXXXX</code>.', true);
      return new Response('ok', { status: 200 });
    }

    if (text === '/today') {
      await sendTg(chatId, formatTodayMessage(user.state), true);
    } else if (text === '/deadlines' || text === '/hot') {
      await sendTg(chatId, formatDeadlinesMessage(user.state), true);
    } else if (text === '/gpa') {
      await sendTg(chatId, formatGpaMessage(user.state), true);
    } else if (msg.photo?.length || /#конспект/i.test(text)) {
      await sendTg(chatId, '✨ Gemini собирает конспект и карточки…');
      try {
        const biggestPhoto = msg.photo?.length ? msg.photo[msg.photo.length - 1] : null;
        const b64 = biggestPhoto ? await downloadTgPhotoBase64(biggestPhoto.file_id) : '';
        const topicData = await generateQuickNoteFromTg(text.replace(/#конспект/gi, '').trim(), b64);
        const newTopic = {
          id: `tg-ai-${Date.now()}`,
          subjectId: 'algo',
          title: String(topicData.title || 'AI-конспект из Telegram'),
          subtitle: String(topicData.subtitle || 'Создано через Telegram-бота'),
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
        await sendTg(
          chatId,
          `✅ <b>Конспект «${escHtml(newTopic.title)}» сохранён в Narxoz Flow!</b>\nКарточек: ${newTopic.cards.length} · SRS: ${newTopic.flash.length}`,
          true
        );
      } catch (err) {
        await sendTg(chatId, `⚠️ Не удалось создать конспект: ${escHtml((err as Error).message)}`);
      }
    } else {
      await sendTg(
        chatId,
        'Доступные команды:\n/today — пары сегодня\n/deadlines — 🔥 горящие ДЗ Canvas\n/gpa — прогноз GPA\n📸 Фото доски или текст с <code>#конспект</code> — AI-конспект в аппку!',
        true
      );
    }
  } catch {}

  return new Response('ok', { status: 200 });
});
