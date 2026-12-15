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
      : mode === 'du_grades'
        ? duGradesPrompt()
        : mode === 'homework_help'
          ? homeworkHelpPrompt(subjectName, lang)
          : mode === 'tutor_chat'
            ? tutorChatPrompt(subjectName, lang)
            : mode === 'agent_chat'
              ? agentChatPrompt(lang)
              : mode === 'cram_exam'
                ? cramExamPrompt(subjectName, lang)
                : mode === 'syllabus_scan'
                  ? syllabusScanPrompt(subjectName, lang)
                  : mode === 'academic_polish'
                    ? academicPolishPrompt(lang)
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

  // 2) Иначе пробуем общий серверный Supabase Edge Function (ключ защищён на сервере + дневной лимит 25/день на аккаунт!)
  if (CONFIG.AI_EDGE_URL) {
    let userJwt = '';
    try {
      const rawSess = JSON.parse(localStorage.getItem('nf2_auth_session') || 'null');
      if (rawSess?.access_token) userJwt = String(rawSess.access_token);
    } catch {}
    const res = await fetch(CONFIG.AI_EDGE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: CONFIG.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${userJwt || CONFIG.SUPABASE_ANON_KEY}`,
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

export async function parseDuGradesScreenshotAI(imageFile) {
  const data = await callGemini({ mode: 'du_grades', imageFile });
  const grades = Array.isArray(data?.grades) ? data.grades : [];
  const attendance = Array.isArray(data?.attendance) ? data.attendance : [];
  if (!grades.length && !attendance.length) {
    throw new Error('Не удалось распознать оценки или посещаемость на скриншоте DU');
  }
  return { grades, attendance };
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

// Эпизод 4: Пошаговый разбор ДЗ из Canvas (план решения + формулы/подсказки + ловушки)
export async function explainHomeworkAI({ subjectName, title, note = '', due = '' }) {
  const text = [
    `Задание: ${title}`,
    due ? `Дедлайн: ${due}` : '',
    note ? `Подробности из Canvas: ${note}` : '',
  ].filter(Boolean).join('\n');
  const data = await callGemini({ mode: 'homework_help', text, subjectName });
  if (!data?.summary && !Array.isArray(data?.steps)) {
    throw new Error('AI не смог разобрать задание — попробуй ещё раз');
  }
  return {
    summary: String(data.summary || 'План выполнения задания'),
    timeEstimate: String(data.timeEstimate || '30–45 мин'),
    steps: Array.isArray(data.steps) ? data.steps.map(String) : [],
    hints: Array.isArray(data.hints) ? data.hints.map(String) : [],
    pitfalls: Array.isArray(data.pitfalls) ? data.pitfalls.map(String) : [],
  };
}

// Эпизод 4: Контекстный AI-тьютор по конкретному курсу
export async function askCourseTutorAI({ subjectName, courseContext = '', history = [], question }) {
  const histTxt = history.slice(-6).map((m) => `${m.role === 'user' ? 'Студент' : 'Тьютор'}: ${m.text}`).join('\n');
  const text = [
    courseContext ? `Контекст курса: ${courseContext}` : '',
    histTxt ? `История диалога:\n${histTxt}` : '',
    `Вопрос студента: ${question}`,
  ].filter(Boolean).join('\n\n');
  const data = await callGemini({ mode: 'tutor_chat', text, subjectName });
  if (!data?.answer) {
    throw new Error('AI-тьютор вернул пустой ответ — попробуй переформулировать вопрос');
  }
  return {
    answer: String(data.answer).trim(),
    followups: Array.isArray(data.followups) ? data.followups.map(String).slice(0, 3) : [],
  };
}

// Narxoz Flow 4.0: Универсальный плавающий AI-Агент (код, математика, ДЗ, письма преподу, любые вопросы)
export async function askUniversalAgentAI({ studentContext = '', history = [], question }) {
  const histTxt = history.slice(-10).map((m) => `${m.role === 'user' ? 'Студент' : 'AI'}: ${m.text}`).join('\n');
  const text = [
    studentContext ? `Актуальный контекст студента Narxoz:\n${studentContext}` : '',
    histTxt ? `История диалога:\n${histTxt}` : '',
    `Запрос студента: ${question}`,
  ].filter(Boolean).join('\n\n');
  const data = await callGemini({ mode: 'agent_chat', text, subjectName: 'Narxoz Flow AI' });
  if (!data?.answer) {
    throw new Error('AI-агент вернул пустой ответ — попробуй ещё раз');
  }
  return {
    answer: String(data.answer).trim(),
    followups: Array.isArray(data.followups) ? data.followups.map(String).slice(0, 3) : [],
  };
}

// Narxoz Flow 4.0: «Закрыть РК за вечер» — экспресс-шпаргалка + 6 тренировочных вопросов по курсу
export async function generateCramSheetAI({ subjectName, materials = [], reports = [] }) {
  const matText = materials.slice(0, 30).map((m) => `• [${m.module || 'Модуль'}] ${m.title}`).join('\n');
  const repText = reports.slice(0, 12).map((r, i) => `Отчёт #${i + 1}: ${(r.questions || []).join('; ')} ${r.advice ? `(${r.advice})` : ''}`).join('\n');
  const text = [
    matText ? `Темы и файлы курса:\n${matText}` : '',
    repText ? `Что реально спрашивали на РК:\n${repText}` : '',
  ].filter(Boolean).join('\n\n') || `Базовая программа курса "${subjectName}"`;

  const data = await callGemini({ mode: 'cram_exam', text, subjectName });
  if (!data?.headline && !Array.isArray(data?.cheatSheet)) {
    throw new Error('Не удалось собрать экспресс-шпаргалку — попробуй ещё раз');
  }
  return {
    headline: String(data.headline || `Экспресс-план на вечер: ${subjectName}`),
    cheatSheet: Array.isArray(data.cheatSheet) ? data.cheatSheet : [],
    practice: Array.isArray(data.practice) ? data.practice : [],
    traps: Array.isArray(data.traps) ? data.traps.map(String) : [],
  };
}

// Narxoz Flow 4.1 (#1): Умный сканер Силлабуса (PDF / фото / текст -> схема оценивания, темы 15 недель, даты РК/экзаменов)
export async function scanSyllabusAI({ file = null, text = '', subjectName = '' }) {
  const data = await callGemini({ mode: 'syllabus_scan', text, imageFile: file, subjectName });
  if (!data || (!Array.isArray(data.weeks) && !Array.isArray(data.deadlines) && !data.gradingScheme)) {
    throw new Error('Не удалось распознать структуру силлабуса — попробуй другой PDF, скрин или вставь текст');
  }
  return {
    courseTitle: String(data.courseTitle || subjectName || '').trim(),
    gradingScheme: ['2rk', '1rk', 'summative'].includes(data.gradingScheme) ? data.gradingScheme : '2rk',
    weights: {
      rk1: Number(data.weights?.rk1) || 30,
      rk2: Number(data.weights?.rk2) || 30,
      exam: Number(data.weights?.exam) || 40,
    },
    officeHours: String(data.officeHours || '').trim(),
    teacherEmail: String(data.teacherEmail || '').trim(),
    weeks: Array.isArray(data.weeks) ? data.weeks.slice(0, 16) : [],
    deadlines: Array.isArray(data.deadlines) ? data.deadlines.slice(0, 20) : [],
  };
}

// Narxoz Flow 4.1 (#3): Тихая проверка эссе / СРС (Academic Polish + APA 7th / ГОСТ)
export async function polishAcademicTextAI({ text, style = 'APA 7th' }) {
  const data = await callGemini({
    mode: 'academic_polish',
    text: `Стиль оформления: ${style}\n\nТекст студента:\n${String(text || '').slice(0, 18000)}`,
    subjectName: style,
  });
  if (!data?.polished && !Array.isArray(data?.issues)) {
    throw new Error('Не удалось проверить текст — попробуй ещё раз');
  }
  return {
    score: Number(data.score) || 8,
    issues: Array.isArray(data.issues) ? data.issues.map(String) : [],
    polished: String(data.polished || '').trim(),
    citations: Array.isArray(data.citations) ? data.citations.map(String) : [],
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
    { "day": 1, "start": "08:00", "end": "09:15", "subjectName": "Линейная алгебра", "room": "104", "type": "Лекция", "teacherName": "Иванов И.И." }
  ]
}
day: 1=Пн .. 6=Сб. Формат времени HH:MM.`;
}

function duGradesPrompt() {
  return `Распознай оценки (ВСК1 / ВСК2 / Экзамен) и/или посещаемость со скриншота портала Narxoz (du.narxoz.kz, раздел «Оценки (студент)» или «Посещаемость»).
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

function homeworkHelpPrompt(subjectName, lang) {
  const l = lang === 'kz' ? 'казахском' : lang === 'en' ? 'английском' : 'русском';
  return `Ты — сильный тьютор Narxoz University по курсу "${subjectName || 'Дисциплина'}".
Студент прислал задание/ДЗ из Canvas LMS. Помоги быстро понять, как его решить качественно и без воды.
Верни СТРОГО валидный JSON на ${l} языке:
{
  "summary": "В чём суть задания в 1-2 предложениях",
  "timeEstimate": "Оценка времени, например: 25–40 мин",
  "steps": ["Шаг 1: что сделать сначала", "Шаг 2...", "Шаг 3...", "Шаг 4..."],
  "hints": ["Ключевая формула / алгоритм / шаблон кода / структура эссе (2-4 пункта)"],
  "pitfalls": ["Частая ошибка, за которую снимают баллы (2-3 пункта)"]
}`;
}

function tutorChatPrompt(subjectName, lang) {
  const l = lang === 'kz' ? 'казахском' : lang === 'en' ? 'английском' : 'русском';
  return `Ты — персональный AI-тьютор Narxoz University по предмету "${subjectName || 'Дисциплина'}".
Отвечай понятно, структурированно и коротко, как крутой старший студент/ментор. Если просят задачу или проверку кода — давай чёткий разбор.
Верни СТРОГО валидный JSON на ${l} языке:
{
  "answer": "Понятный, чёткий ответ (можно использовать переносы строк и списки, без лишней воды)",
  "followups": ["Короткий следующий вопрос 1", "Короткий вопрос 2"]
}`;
}

function agentChatPrompt(lang) {
  const l = lang === 'kz' ? 'казахском' : lang === 'en' ? 'английском' : 'русском';
  return `Ты — универсальный AI-агент Narxoz Flow 4.0 для студента Narxoz University.
Ты можешь ВСЁ: разбирать задачи по математике/программированию/экономике/английскому, писать и отлаживать код, помогать с ДЗ из Canvas, писать вежливые официальные письма преподавателям или в ЦОО (на RU/KZ/EN), строить план подготовки к РК/Final и отвечать на любые повседневные и учебные вопросы.
Если в контексте есть оценки, курсы или горящие дедлайны студента — опирайся на них.
Отвечай на ${l} языке (или на языке запроса студента) и верни СТРОГО валидный JSON:
{
  "answer": "Чёткий, полезный, структурированный ответ без воды",
  "followups": ["Короткий следующий шаг 1", "Короткий следующий шаг 2"]
}`;
}

function cramExamPrompt(subjectName, lang) {
  const l = lang === 'kz' ? 'казахском' : lang === 'en' ? 'английском' : 'русском';
  return `Ты — топ-наставник Narxoz University. Собери режим «Закрыть РК за вечер» по курсу "${subjectName || 'Дисциплина'}" на ${l} языке.
Верни СТРОГО валидный JSON:
{
  "headline": "Короткий боевой план на 15 минут",
  "cheatSheet": [
    { "topic": "Ключевая тема", "key": "Главная формула/идея/алгоритм", "tip": "Как не ошибиться на РК" }
  ],
  "practice": [
    { "q": "Типовой вопрос с РК/Final", "a": "Чёткий правильный ответ и решение" }
  ],
  "traps": ["Частая ловушка 1", "Частая ловушка 2"]
}
Сделай 5 пунктов cheatSheet, 6 practice и 3 traps.`;
}

function syllabusScanPrompt(subjectName, lang) {
  const l = lang === 'kz' ? 'казахском' : lang === 'en' ? 'английском' : 'русском';
  return `Проанализируй силлабус (PDF, фото или текст) курса "${subjectName || 'Дисциплина'}" Narxoz University и верни СТРОГО валидный JSON на ${l} языке:
{
  "courseTitle": "Полное название курса",
  "gradingScheme": "2rk или 1rk или summative",
  "weights": { "rk1": 30, "rk2": 30, "exam": 40 },
  "officeHours": "Часы консультаций или пусто",
  "teacherEmail": "Почта препода или пусто",
  "weeks": [
    { "week": 1, "topic": "Тема недели", "focus": "Ключевое понятие" }
  ],
  "deadlines": [
    { "title": "РК-1 / Квиз / СРС / Final", "date": "YYYY-MM-DD или пусто", "kind": "rk1|rk2|exam|hw" }
  ]
}`;
}

function academicPolishPrompt(lang) {
  const l = lang === 'kz' ? 'казахском' : lang === 'en' ? 'английском' : 'русском';
  return `Ты — строгий академический редактор Narxoz University (знаешь APA 7th, ГОСТ и анти-клише стиль).
Проверь черновик студента и верни СТРОГО валидный JSON на ${l} языке (но поле polished на языке оригинала текста):
{
  "score": 8,
  "issues": ["Слабое место или клише 1", "Слабое место 2"],
  "polished": "Улучшенная, естественная и убедительная академическая версия текста без искусственной воды",
  "citations": ["Пример правильно оформленной ссылки по APA 7th / ГОСТ на основе упомянутых источников"]
}`;
}
