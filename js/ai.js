// AI-помощник Narxoz Flow (Gemini Flash Latest через Google AI Studio или Supabase Edge Function)
// Режим 1: Из текста/слайдов/фото доски -> готовый конспект, задачи и флеш-карточки
// Режим 2: Из скриншота расписания du.narxoz.kz -> массив пар для 1-клик импорта
import { CONFIG } from './config.js';
import { getLang } from './i18n.js';

const KEY_LS = 'nf2_gemini_key';
const PREFERRED_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'];

export function getLocalGeminiKey() {
  try { return localStorage.getItem(KEY_LS) || ''; } catch { return ''; }
}
export function setLocalGeminiKey(key) {
  try {
    const clean = String(key || '').trim();
    if (clean) localStorage.setItem(KEY_LS, clean);
    else localStorage.removeItem(KEY_LS);
  } catch {}
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.readAsDataURL(file);
  });
}

function safeParseJson(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned || '{}');
}

async function discoverFlashModel(apiKey) {
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
    if (!res.ok) return null;
    const data = await res.json();
    const models = (data.models || []).filter((m) =>
      Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent')
    );
    const pick = models.find((m) => /flash/i.test(m.name) && !/image|audio|tts|2\.0|1\.5/i.test(m.name))
      || models.find((m) => /gemini/i.test(m.name));
    return pick ? pick.name.replace(/^models\//, '') : null;
  } catch {
    return null;
  }
}

async function generateWithFallback(apiKey, parts) {
  const tried = new Set();
  const candidates = [...PREFERRED_MODELS];
  let lastErr = '';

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
          generationConfig: { temperature: 0.35, responseMimeType: 'application/json' },
        }),
      }
    );

    if (res.ok) {
      const data = await res.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      return safeParseJson(raw);
    }

    const errText = await res.text().catch(() => '');
    lastErr = res.status === 503
      ? 'Серверы Gemini временно перегружены — попробуй ещё раз через пару секунд.'
      : res.status === 429
        ? 'Превышен лимит запросов Free Tier — подожди минуту и попробуй снова.'
        : `Gemini API ${res.status}: ${errText.slice(0, 180)}`;

    // Если модель устарела (404/400), перегружена (503) или лимит (429) — пробуем следующую модель
    if (res.status === 404 || res.status === 400 || res.status === 503 || res.status === 429) {
      if (res.status === 503) await new Promise((r) => setTimeout(r, 700));
      if (i === candidates.length - 1) {
        const discovered = await discoverFlashModel(apiKey);
        if (discovered && !tried.has(discovered)) candidates.push(discovered);
      }
      continue;
    }
    throw new Error(lastErr);
  }
  throw new Error(lastErr || 'Не удалось связаться с Gemini API');
}

async function callGemini({ mode, text, imageFile, subjectName }) {
  let imageBase64 = '';
  let imageMime = 'image/jpeg';
  if (imageFile) {
    imageBase64 = await fileToBase64(imageFile);
    imageMime = imageFile.type || 'image/jpeg';
  }

  const localKey = getLocalGeminiKey();
  const lang = getLang();

  // 1) Если пользователь ввёл свой ключ Google AI Studio — вызываем Gemini напрямую
  if (localKey) {
    const prompt = mode === 'schedule'
      ? schedulePrompt()
      : mode === 'exam_summary'
        ? examSummaryPrompt(subjectName, lang)
        : studyPrompt(subjectName, lang);
    const parts = [{ text: prompt }];
    if (text?.trim()) parts.push({ text: `\n\n--- МАТЕРИАЛ ---\n${text.trim().slice(0, 24000)}` });
    if (imageBase64) {
      parts.push({
        inline_data: {
          mime_type: imageMime,
          data: imageBase64.replace(/^data:[^;]+;base64,/, ''),
        },
      });
    }
    return generateWithFallback(localKey, parts);
  }

  // 2) Иначе пробуем общий серверный Supabase Edge Function (ключ защищён на сервере!)
  if (CONFIG.AI_EDGE_URL) {
    const res = await fetch(CONFIG.AI_EDGE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: CONFIG.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${CONFIG.SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify({ mode, text, imageBase64, imageMime, subjectName, lang }),
    });
    const payload = await res.json().catch(() => ({}));
    if (res.ok && payload?.ok && payload.data) return payload.data;
    if (res.status !== 404 && payload?.error) {
      throw new Error(payload.error);
    }
  }

  throw new Error('NO_AI_KEY');
}

export async function generateStudyTopicAI({ text, imageFile, subjectId, subjectName }) {
  const data = await callGemini({ mode: 'study', text, imageFile, subjectName });
  if (!data?.title || !Array.isArray(data.cards)) {
    throw new Error('AI вернул неполный формат — попробуй дать чуть больше текста (хотя бы 1–2 предложения по теме)');
  }
  return {
    id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    subjectId,
    title: String(data.title).trim(),
    subtitle: String(data.subtitle || 'Сгенерировано Gemini AI').trim(),
    level: 'AI-конспект',
    isAI: true,
    cards: data.cards.slice(0, 8).map((c) => ({
      title: String(c.title || 'Правило'),
      formula: String(c.formula || ''),
      note: String(c.note || ''),
    })),
    examples: Array.isArray(data.examples) ? data.examples.slice(0, 4).map((ex) => ({
      title: String(ex.title || 'Пример'),
      task: String(ex.task || ''),
      steps: Array.isArray(ex.steps) ? ex.steps.map(String) : [],
      answer: String(ex.answer || ''),
    })) : [],
    flash: Array.isArray(data.flash) ? data.flash.slice(0, 12).map((f) => ({
      q: String(f.q || ''),
      a: String(f.a || ''),
    })).filter((f) => f.q && f.a) : [],
  };
}

export async function parseScheduleScreenshotAI(imageFile) {
  const data = await callGemini({ mode: 'schedule', imageFile });
  const lessons = Array.isArray(data?.lessons) ? data.lessons : [];
  if (!lessons.length) throw new Error('Не удалось распознать пары на скриншоте');
  return lessons;
}

export async function summarizeExamReportsAI({ subjectName, reports }) {
  if (!Array.isArray(reports) || !reports.length) {
    throw new Error('Пока нет отчётов для анализа');
  }
  const text = reports.slice(0, 25).map((r, i) => [
    `Отчёт #${i + 1} (${r.examType?.toUpperCase()}, формат: ${r.format}, сложность: ${r.difficulty}/5, препод: ${r.teacherName || 'не указан'}):`,
    `Вопросы/темы: ${(r.questions || []).join('; ')}`,
    r.advice ? `Совет: ${r.advice}` : '',
  ].filter(Boolean).join('\n')).join('\n\n');

  const data = await callGemini({ mode: 'exam_summary', text, subjectName });
  if (!data?.headline && !Array.isArray(data?.topTopics)) {
    throw new Error('AI не смог собрать сводку — попробуй ещё раз');
  }
  return {
    headline: String(data.headline || 'Главная сводка по отчётам студентов'),
    topTopics: Array.isArray(data.topTopics) ? data.topTopics.map(String) : [],
    traps: Array.isArray(data.traps) ? data.traps.map(String) : [],
    prepPlan: Array.isArray(data.prepPlan) ? data.prepPlan.map(String) : [],
  };
}

function studyPrompt(subjectName, lang) {
  const l = lang === 'kz' ? 'казахском' : lang === 'en' ? 'английском' : 'русском';
  return `Ты — лучший университетский тьютор Narxoz University.
Сделай выжимку по предмету "${subjectName || 'Дисциплина'}" на ${l} языке и верни СТРОГО JSON:
{
  "title": "Понятное короткое название темы",
  "subtitle": "1 предложение: суть темы и что спрашивают на РК",
  "cards": [{ "title": "Правило", "formula": "Формула или код", "note": "Простое объяснение и частая ловушка" }],
  "examples": [{ "title": "Типовой пример", "task": "Условие", "steps": ["Шаг 1", "Шаг 2"], "answer": "Ответ" }],
  "flash": [{ "q": "Вопрос", "a": "Короткий точный ответ" }]
}
Сделай 4-6 cards, 2 examples, 6-8 flash.`;
}

function schedulePrompt() {
  return `Распознай расписание пар со скриншота портала Narxoz (du.narxoz.kz).
Верни СТРОГО JSON:
{
  "lessons": [
    { "day": 1, "start": "08:00", "end": "09:15", "subjectName": "Линейная алгебра", "room": "104", "type": "Лекция", "teacherName": "Мекебаева Жанат Аблузқызы" }
  ]
}
day: 1=Пн .. 6=Сб. Формат времени HH:MM.`;
}

function examSummaryPrompt(subjectName, lang) {
  const l = lang === 'kz' ? 'казахском' : lang === 'en' ? 'английском' : 'русском';
  return `Ты — опытный старший студент Narxoz University.
Ниже даны анонимные отчёты студентов о том, что реально спрашивали на РК и экзаменах по предмету "${subjectName || 'Дисциплина'}".
Верни СТРОГО JSON на ${l} языке:
{
  "headline": "Короткий главный вывод в 1 предложение",
  "topTopics": ["Тема 1 — почему часто попадается", "... (до 7 самых частых тем)"],
  "traps": ["На чём чаще всего срезают / главные ловушки (3-5 пунктов)"],
  "prepPlan": ["Шаг 1", "Шаг 2", "Шаг 3"]
}`;
}
