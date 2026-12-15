// Supabase Edge Function: безопасный прокси к Gemini API (Google AI Studio)
// Ключ GEMINI_API_KEY хранится ТОЛЬКО на сервере в Supabase Secrets:
//   Edge Functions -> Secrets -> GEMINI_API_KEY
//
// Поддерживает 3 режима:
//   1) mode: 'study'        — текст/конспект/изображение лекции -> структурированная тема (формулы, ловушки, карточки)
//   2) mode: 'schedule'     — скриншот расписания du.narxoz.kz -> JSON массива пар
//   3) mode: 'exam_summary' — сводка по отчётам студентов «Что спрашивали» -> чек-лист подготовки к РК/Final

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const PREFERRED_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'];

async function resolveActorAndCheckQuota(req: Request): Promise<{ allowed: boolean; isGuest: boolean; used: number; limit: number }> {
  const sbUrl = (Deno.env.get('SUPABASE_URL') || 'https://pcaroixxpeefkzkxzlci.supabase.co').replace(/\/+$/, '');
  const sbKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();
  const anonKey = (Deno.env.get('SUPABASE_ANON_KEY') || '').trim();
  if (!sbKey) return { allowed: true, isGuest: false, used: 0, limit: 25 };

  const auth = String(req.headers.get('authorization') || '').trim();
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  let actorKey = '';
  let isGuest = true;

  // Проверяем реальный JWT пользователя (исключаем публичный anon key)
  if (token && token.length > 40 && token !== anonKey) {
    try {
      const uRes = await fetch(`${sbUrl}/auth/v1/user`, {
        headers: { apikey: sbKey, Authorization: `Bearer ${token}` },
      });
      if (uRes.ok) {
        const u = await uRes.json();
        if (u?.id) {
          actorKey = `usr:${u.id}`;
          isGuest = false;
        }
      }
    } catch {}
  }

  if (!actorKey) {
    const rawIp = String(
      req.headers.get('cf-connecting-ip')
      || req.headers.get('x-forwarded-for')?.split(',')[0]
      || req.headers.get('x-real-ip')
      || 'anon'
    ).trim();
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`nf4:${rawIp}`));
    const ipHash = Array.from(new Uint8Array(digest)).slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
    actorKey = `guest:${ipHash}`;
  }

  const limit = isGuest ? 5 : 25;
  try {
    const qRes = await fetch(`${sbUrl}/rest/v1/rpc/nf4_check_ai_quota`, {
      method: 'POST',
      headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_actor: actorKey, p_limit: limit }),
    });
    if (qRes.ok) {
      const q = await qRes.json();
      return {
        allowed: Boolean(q?.allowed),
        isGuest,
        used: Number(q?.used) || 0,
        limit: Number(q?.limit) || limit,
      };
    }
  } catch {}
  return { allowed: true, isGuest, used: 0, limit };
}

async function discoverFlashModel(apiKey: string): Promise<string | null> {
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
    if (!res.ok) return null;
    const data = await res.json();
    const models = (data.models || []).filter((m: Record<string, unknown>) =>
      Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent')
    );
    const pick = models.find((m: Record<string, string>) => /flash/i.test(m.name) && !/image|audio|tts|2\.0|1\.5/i.test(m.name))
      || models.find((m: Record<string, string>) => /gemini/i.test(m.name));
    return pick ? String(pick.name).replace(/^models\//, '') : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) {
      return json({ error: 'GEMINI_API_KEY не задан в Supabase Secrets' }, 500);
    }

    // Защита общей квоты Gemini: 25 запросов/день на аккаунт, 5/день для гостя (личный ключ в Профиле — безлимит!)
    const quota = await resolveActorAndCheckQuota(req);
    if (!quota.allowed) {
      return json({
        error: quota.isGuest
          ? `Дневной лимит гостевого AI (${quota.limit}/день) исчерпан — войди в аккаунт (25/день) или добавь свой бесплатный ключ Google AI Studio в Профиле!`
          : `Дневной лимит общего AI (${quota.limit}/день) исчерпан — вставь свой бесплатный ключ Google AI Studio в Профиль → Ключи ускорения для безлимита!`,
        code: 'QUOTA_EXCEEDED',
        quota,
      }, 429);
    }

    const { mode = 'study', text = '', imageBase64 = '', imageMime = 'image/jpeg', subjectName = '', lang = 'ru' } = await req.json();

    const parts: Array<Record<string, unknown>> = [];
    const prompt = mode === 'schedule'
      ? buildSchedulePrompt()
      : mode === 'du_grades'
        ? buildDuGradesPrompt()
        : mode === 'homework_help'
          ? buildHomeworkHelpPrompt(subjectName, lang)
          : mode === 'tutor_chat'
            ? buildTutorChatPrompt(subjectName, lang)
            : mode === 'agent_chat'
              ? buildAgentChatPrompt(lang)
              : mode === 'cram_exam'
                ? buildCramExamPrompt(subjectName, lang)
                : mode === 'syllabus_scan'
                  ? buildSyllabusScanPrompt(subjectName, lang)
                  : mode === 'academic_polish'
                    ? buildAcademicPolishPrompt(lang)
                    : mode === 'exam_summary'
                      ? buildExamSummaryPrompt(subjectName, lang)
                      : buildStudyPrompt(subjectName, lang);

    parts.push({ text: prompt });
    if (text && String(text).trim()) {
      parts.push({ text: `\n\n--- МАТЕРИАЛ СТУДЕНТА ---\n${String(text).slice(0, 24000)}` });
    }
    if (imageBase64) {
      parts.push({
        inline_data: {
          mime_type: imageMime || 'image/jpeg',
          data: String(imageBase64).replace(/^data:[^;]+;base64,/, ''),
        },
      });
    }

    const tried = new Set<string>();
    const candidates = [...PREFERRED_MODELS];
    let lastStatus = 502;
    let lastDetail = '';

    for (let i = 0; i < candidates.length; i++) {
      const model = candidates[i];
      if (!model || tried.has(model)) continue;
      tried.add(model);

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts }],
            generationConfig: {
              temperature: 0.35,
              responseMimeType: 'application/json',
            },
          }),
        }
      );

      if (res.ok) {
        const data = await res.json();
        const raw = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}')
          .trim()
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        return json({ ok: true, model, data: JSON.parse(raw || '{}') });
      }

      lastStatus = res.status;
      lastDetail = (await res.text().catch(() => '')).slice(0, 300);

      if (res.status === 404 || res.status === 400 || res.status === 503 || res.status === 429) {
        if (res.status === 503) await new Promise((r) => setTimeout(r, 700));
        if (i === candidates.length - 1) {
          const discovered = await discoverFlashModel(apiKey);
          if (discovered && !tried.has(discovered)) candidates.push(discovered);
        }
        continue;
      }
      break;
    }

    return json({ error: `Gemini error ${lastStatus}`, detail: lastDetail }, 502);
  } catch (err) {
    return json({ error: String((err as Error)?.message || err) }, 400);
  }
});

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function buildStudyPrompt(subjectName: string, lang: string) {
  const langLabel = lang === 'kz' ? 'казахском' : lang === 'en' ? 'английском' : 'русском';
  return `Ты — лучший университетский тьютор для студентов Narxoz University.
Проанализируй материал по предмету "${subjectName || 'Учебная дисциплина'}" и верни СТРОГО валидный JSON на ${langLabel} языке без markdown-обёртки:
{
  "title": "Короткое понятное название темы",
  "subtitle": "1 предложение: о чём тема и что спрашивают на РК/Final",
  "level": "AI-конспект",
  "cards": [
    { "title": "Название правила/идеи", "formula": "Ключевая формула, определение или код", "note": "Простое объяснение + частая ловушка на экзамене" }
  ],
  "examples": [
    { "title": "Типовая задача с РК", "task": "Условие", "steps": ["Шаг 1", "Шаг 2"], "answer": "Ответ" }
  ],
  "flash": [
    { "q": "Короткий точный вопрос", "a": "Чёткий ответ" }
  ]
}
Сделай 4–6 карточек rules (cards), 2 разобранных примера (examples) и 6–8 флеш-карточек (flash) для запоминания.`;
}

function buildSchedulePrompt() {
  return `Извлеки расписание пар со скриншота портала Narxoz (du.narxoz.kz или любого университетского расписания).
Верни СТРОГО валидный JSON:
{
  "lessons": [
    {
      "day": 1,
      "start": "08:00",
      "end": "09:15",
      "subjectName": "Линейная алгебра",
      "room": "104",
      "type": "Лекция",
      "teacherName": "Иванов И.И."
    }
  ]
}
Где day: 1=Пн, 2=Вт, 3=Ср, 4=Чт, 5=Пт, 6=Сб. Время в формате HH:MM.`;
}

function buildDuGradesPrompt() {
  return `Распознай оценки (ВСК1 / ВСК2 / Экзамен) и/или посещаемость со скриншота портала Narxoz (du.narxoz.kz, «Оценки (студент)» или «Посещаемость»).
Верни СТРОГО валидный JSON:
{
  "grades": [
    { "code": "CSS1001-KAZ-3", "courseName": "Алгоритмизация и программирование", "rk1": 85, "rk2": null, "exam": null }
  ],
  "attendance": [
    { "code": "CSS1001-KAZ-3", "courseName": "Алгоритмизация и программирование", "attended": 37, "total": 45, "pct": 88.9 }
  ]
}
Если какого-то балла нет (стоит "-"), ставь null. Числа — без знака %.`;
}

function buildExamSummaryPrompt(subjectName: string, lang: string) {
  const langLabel = lang === 'kz' ? 'казахском' : lang === 'en' ? 'английском' : 'русском';
  return `Ты — опытный старший студент Narxoz University.
Ниже даны анонимные отчёты студентов о том, что реально спрашивали на РК и экзаменах по предмету "${subjectName || 'Дисциплина'}".
Проанализируй все отчёты и верни СТРОГО валидный JSON на ${langLabel} языке:
{
  "headline": "Короткий вывод в 1 предложение: к чему готовиться в первую очередь",
  "topTopics": ["Тема 1 — почему часто попадается", "Тема 2", "... (до 7 самых частых тем)"],
  "traps": ["На чём чаще всего срезают / главные ловушки (3–5 пунктов)"],
  "prepPlan": ["Шаг 1 (за день до экзамена)", "Шаг 2", "Шаг 3"]
}
Опирайся на переданные отчёты студентов, структурируй коротко, чётко и без воды.`;
}

function buildHomeworkHelpPrompt(subjectName: string, lang: string) {
  const langLabel = lang === 'kz' ? 'казахском' : lang === 'en' ? 'английском' : 'русском';
  return `Ты — сильный тьютор Narxoz University по курсу "${subjectName || 'Дисциплина'}".
Помоги студенту разобрать ДЗ из Canvas LMS пошагово и без воды. Верни СТРОГО валидный JSON на ${langLabel} языке:
{
  "summary": "Суть задания в 1-2 предложениях",
  "timeEstimate": "Оценка времени (например 25–40 мин)",
  "steps": ["Шаг 1", "Шаг 2", "Шаг 3"],
  "hints": ["Ключевая формула / алгоритм / шаблон (2-4 пункта)"],
  "pitfalls": ["За что обычно снимают баллы (2-3 пункта)"]
}`;
}

function buildTutorChatPrompt(subjectName: string, lang: string) {
  const langLabel = lang === 'kz' ? 'казахском' : lang === 'en' ? 'английском' : 'русском';
  return `Ты — персональный AI-тьютор Narxoz University по курсу "${subjectName || 'Дисциплина'}".
Отвечай чётко, понятно и по делу. Верни СТРОГО валидный JSON на ${langLabel} языке:
{
  "answer": "Понятный разбор ответа",
  "followups": ["Короткий следующий вопрос 1", "Короткий вопрос 2"]
}`;
}

function buildAgentChatPrompt(lang: string) {
  const langLabel = lang === 'kz' ? 'казахском' : lang === 'en' ? 'английском' : 'русском';
  return `Ты — универсальный AI-агент Narxoz Flow 4.0 для студента Narxoz University.
Ты умеешь ВСЁ: разбирать задачи, писать и отлаживать код, помогать с ДЗ из Canvas, писать вежливые письма преподавателям или в ЦОО (RU/KZ/EN), строить план подготовки к РК и отвечать на любые учебные и студенческие вопросы.
Отвечай на ${langLabel} языке (или на языке запроса студента) и верни СТРОГО валидный JSON:
{
  "answer": "Понятный, структурированный и полезный ответ",
  "followups": ["Короткий следующий шаг 1", "Короткий следующий шаг 2"]
}`;
}

function buildCramExamPrompt(subjectName: string, lang: string) {
  const langLabel = lang === 'kz' ? 'казахском' : lang === 'en' ? 'английском' : 'русском';
  return `Ты — сильный наставник Narxoz University. Сделай экспресс-шпаргалку «Закрыть РК за вечер» по курсу "${subjectName || 'Дисциплина'}" на ${langLabel} языке.
Верни СТРОГО валидный JSON:
{
  "headline": "Боевой план на 15 минут",
  "cheatSheet": [{ "topic": "Тема", "key": "Формула или правило", "tip": "Лайфхак" }],
  "practice": [{ "q": "Типовой вопрос с РК", "a": "Правильный ответ и разбор" }],
  "traps": ["Ловушка 1", "Ловушка 2"]
}
Сделай 5 cheatSheet, 6 practice и 3 traps.`;
}

function buildSyllabusScanPrompt(subjectName: string, lang: string) {
  const langLabel = lang === 'kz' ? 'казахском' : lang === 'en' ? 'английском' : 'русском';
  return `Проанализируй силлабус (PDF, фото или текст) курса "${subjectName || 'Дисциплина'}" Narxoz University и верни СТРОГО валидный JSON на ${langLabel} языке:
{
  "courseTitle": "Полное название курса",
  "gradingScheme": "2rk или 1rk или summative",
  "weights": { "rk1": 30, "rk2": 30, "exam": 40 },
  "officeHours": "Часы консультаций или пусто",
  "teacherEmail": "Почта препода или пусто",
  "weeks": [{ "week": 1, "topic": "Тема недели", "focus": "Ключевое понятие" }],
  "deadlines": [{ "title": "РК-1 / Квиз / Final", "date": "YYYY-MM-DD или пусто", "kind": "rk1|rk2|exam|hw" }]
}`;
}

function buildAcademicPolishPrompt(lang: string) {
  const langLabel = lang === 'kz' ? 'казахском' : lang === 'en' ? 'английском' : 'русском';
  return `Ты — строгий академический редактор Narxoz University (APA 7th, ГОСТ, чистый академический стиль).
Проверь черновик студента и верни СТРОГО валидный JSON на ${langLabel} языке (поле polished — на языке исходного текста):
{
  "score": 8,
  "issues": ["Слабое место или шаблон 1", "Слабое место 2"],
  "polished": "Улучшенная академическая версия текста",
  "citations": ["Пример оформления ссылки APA 7th / ГОСТ"]
}`;
}
