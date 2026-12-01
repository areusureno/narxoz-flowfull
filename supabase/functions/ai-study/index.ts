// Supabase Edge Function: безопасный прокси к Gemini API (Google AI Studio)
// Ключ GEMINI_API_KEY хранится ТОЛЬКО на сервере в Supabase Secrets:
//   supabase secrets set GEMINI_API_KEY=your_key_here
//   supabase functions deploy ai-study
//
// Поддерживает 2 режима:
//   1) mode: 'study'    — текст/конспект/изображение лекции -> структурированная тема (формулы, ловушки, карточки)
//   2) mode: 'schedule' — скриншот расписания du.narxoz.kz -> JSON массива пар

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MODEL = 'gemini-2.5-flash';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) {
      return json({ error: 'GEMINI_API_KEY не задан в Supabase Secrets' }, 500);
    }

    const { mode = 'study', text = '', imageBase64 = '', imageMime = 'image/jpeg', subjectName = '', lang = 'ru' } = await req.json();

    const parts: Array<Record<string, unknown>> = [];
    const prompt = mode === 'schedule'
      ? buildSchedulePrompt()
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

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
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

    if (!res.ok) {
      const errText = await res.text();
      return json({ error: `Gemini error ${res.status}`, detail: errText.slice(0, 300) }, 502);
    }

    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = JSON.parse(raw);
    return json({ ok: true, data: parsed });
  } catch (err) {
    return json({ error: String(err?.message || err) }, 400);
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
      "teacherName": "Мекебаев Н.О."
    }
  ]
}
Где day: 1=Пн, 2=Вт, 3=Ср, 4=Чт, 5=Пт, 6=Сб. Время в формате HH:MM.`;
}
