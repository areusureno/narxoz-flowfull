// AI-помощник Narxoz Flow (Gemini 2.5 Flash через Google AI Studio или Supabase Edge Function)
// Режим 1: Из текста/слайдов/фото доски -> готовый конспект, задачи и флеш-карточки
// Режим 2: Из скриншота расписания du.narxoz.kz -> массив пар для 1-клик импорта
import { CONFIG } from './config.js';
import { getLang } from './i18n.js';

const KEY_LS = 'nf2_gemini_key';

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
    const prompt = mode === 'schedule' ? schedulePrompt() : studyPrompt(subjectName, lang);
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
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(localKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0.35, responseMimeType: 'application/json' },
        }),
      }
    );
    if (!res.ok) {
      const err = await res.text().catch(() => '');
      throw new Error(`Gemini API ${res.status}: ${err.slice(0, 120)}`);
    }
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    return JSON.parse(raw);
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
    if (res.ok) {
      const payload = await res.json();
      if (payload?.ok && payload.data) return payload.data;
    }
  }

  throw new Error('NO_AI_KEY');
}

export async function generateStudyTopicAI({ text, imageFile, subjectId, subjectName }) {
  const data = await callGemini({ mode: 'study', text, imageFile, subjectName });
  if (!data?.title || !Array.isArray(data.cards)) {
    throw new Error('AI вернул неполный формат — попробуй дать чуть больше текста');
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
    { "day": 1, "start": "08:00", "end": "09:15", "subjectName": "Линейная алгебра", "room": "104", "type": "Лекция", "teacherName": "Мекебаев Н.О." }
  ]
}
day: 1=Пн .. 6=Сб. Формат времени HH:MM.`;
}
