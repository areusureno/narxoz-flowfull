// Единый универсальный слой курсов Narxoz Flow 4.6 (для ВСЕХ факультетов, курсов и языков RU / KZ / EN):
// - Чистый пустой старт: показывает только реальные курсы студента (из Canvas, DU или добавленные вручную)
// - Строгое сопоставление кодов: CSS1002 (ООП), MATH1004 (Матан II), Финансовый анализ и др. НИКОГДА не склеиваются с чужими предметами!
// - Полная локализация названий предметов при переключении языка RU / KZ / EN (40+ курсов Нархоза + умный словарь)
import { SUBJECTS } from '../data/schedule.js';
import {
  db, getSubjectGrade, getAllTasks, isTaskDone, getTopicsForSubject,
  getSubjectStudyStats, getTeachersForSubject, computeAcademicCalendar,
} from './db.js';
import { getLang } from './i18n.js';
import { calculateUniversalCourseScore } from './grades-math.js';

const DYNAMIC_PALETTE = [
  '#D41333', '#2563EB', '#7C3AED', '#0D9488',
  '#EA580C', '#059669', '#DB2777', '#4F46E5',
  '#0284C7', '#CA8A04', '#9333EA', '#E11D48',
];

// Общеуниверситетский трёхъязычный словарь курсов Narxoz (RU / KZ / EN)
const HUMAN_COURSE_MAP = {
  MATH1001: { ru: 'Линейная алгебра', kz: 'Сызықтық алгебра', en: 'Linear Algebra', sRu: 'Линал', sKz: 'Сыз. алгебра', sEn: 'Lin. Algebra' },
  MATH1002: { ru: 'Математический анализ I', kz: 'Математикалық талдау I', en: 'Calculus I', sRu: 'Матан I', sKz: 'Мат. талдау I', sEn: 'Calculus I' },
  MATH1003: { ru: 'Дискретная математика', kz: 'Дискретті математика', en: 'Discrete Mathematics', sRu: 'Дискретка', sKz: 'Дискретті мат.', sEn: 'Discrete Math' },
  MATH1004: { ru: 'Математический анализ II', kz: 'Математикалық талдау II', en: 'Calculus II', sRu: 'Матан II', sKz: 'Мат. талдау II', sEn: 'Calculus II' },
  MATH2001: { ru: 'Теория вероятностей и статистика', kz: 'Ықтималдықтар теориясы және статистика', en: 'Probability & Statistics', sRu: 'Тервер', sKz: 'Ықтималдық', sEn: 'Probability' },
  CSS1001: { ru: 'Алгоритмизация и программирование', kz: 'Алгоритмдеу және бағдарламалау', en: 'Algorithms & Programming', sRu: 'АиП', sKz: 'АжБ', sEn: 'Algo & Prog' },
  CSS1002: { ru: 'Объектно-ориентированное программирование', kz: 'Объектіге-бағытталған бағдарламалау', en: 'Object-Oriented Programming', sRu: 'ООП', sKz: 'ОББ', sEn: 'OOP' },
  CSS2001: { ru: 'Структуры данных и алгоритмы', kz: 'Деректер құрылымдары және алгоритмдер', en: 'Data Structures & Algorithms', sRu: 'DSA', sKz: 'ДҚА', sEn: 'DSA' },
  CSS2002: { ru: 'Базы данных', kz: 'Деректер қоры', en: 'Database Systems', sRu: 'Базы данных', sKz: 'Деректер қоры', sEn: 'Databases' },
  CSS2003: { ru: 'Веб-программирование', kz: 'Веб-бағдарламалау', en: 'Web Programming', sRu: 'Веб-прог.', sKz: 'Веб-бағд.', sEn: 'Web Dev' },
  ICT1214: { ru: 'Информационно-коммуникационные технологии', kz: 'Ақпараттық-коммуникациялық технологиялар', en: 'Information & Communication Tech', sRu: 'ИКТ', sKz: 'АКТ', sEn: 'ICT' },
  ICT1001: { ru: 'Информационно-коммуникационные технологии', kz: 'Ақпараттық-коммуникациялық технологиялар', en: 'Information & Communication Tech', sRu: 'ИКТ', sKz: 'АКТ', sEn: 'ICT' },
  GED1111: { ru: 'Этические принципы и письмо', kz: 'Этикалық қағидаттар және академиялық жазу', en: 'Ethics & Academic Writing', sRu: 'Этика', sKz: 'Этика', sEn: 'Ethics' },
  ENL1010: { ru: 'Иностранный язык', kz: 'Шет тілі', en: 'Foreign Language', sRu: 'Английский', sKz: 'Шет тілі', sEn: 'English' },
  ENL2001: { ru: 'Деловой английский язык', kz: 'Іскерлік ағылшын тілі', en: 'Business English', sRu: 'Деловой англ.', sKz: 'Іскерлік ағыл.', sEn: 'Bus. English' },
  ECN1001: { ru: 'Микроэкономика', kz: 'Микроэкономика', en: 'Microeconomics', sRu: 'Микроэконом.', sKz: 'Микроэконом.', sEn: 'Microecon.' },
  ECN1002: { ru: 'Макроэкономика', kz: 'Макроэкономика', en: 'Macroeconomics', sRu: 'Макроэконом.', sKz: 'Макроэконом.', sEn: 'Macroecon.' },
  ECN2001: { ru: 'Эконометрика', kz: 'Эконометрика', en: 'Econometrics', sRu: 'Эконометрика', sKz: 'Эконометрика', sEn: 'Econometrics' },
  FIN1001: { ru: 'Финансы', kz: 'Қаржы', en: 'Finance', sRu: 'Финансы', sKz: 'Қаржы', sEn: 'Finance' },
  FIN2001: { ru: 'Корпоративные финансы', kz: 'Корпоративтік қаржы', en: 'Corporate Finance', sRu: 'Корп. финансы', sKz: 'Корп. қаржы', sEn: 'Corp. Finance' },
  FIN2002: { ru: 'Финансовый анализ', kz: 'Қаржылық талдау', en: 'Financial Analysis', sRu: 'Финанализ', sKz: 'Қарж. талдау', sEn: 'Fin. Analysis' },
  ACC1001: { ru: 'Бухгалтерский учёт', kz: 'Бухгалтерлік есеп', en: 'Accounting', sRu: 'Бухучёт', sKz: 'Бух. есеп', sEn: 'Accounting' },
  ACC2001: { ru: 'Финансовый учёт I', kz: 'Қаржылық есеп I', en: 'Financial Accounting I', sRu: 'Фин. учёт I', sKz: 'Қарж. есеп I', sEn: 'Fin. Acc. I' },
  MGT1001: { ru: 'Основы менеджмента', kz: 'Менеджмент негіздері', en: 'Principles of Management', sRu: 'Менеджмент', sKz: 'Менеджмент', sEn: 'Management' },
  MKT1001: { ru: 'Основы маркетинга', kz: 'Маркетинг негіздері', en: 'Principles of Marketing', sRu: 'Маркетинг', sKz: 'Маркетинг', sEn: 'Marketing' },
  LAW1001: { ru: 'Основы права', kz: 'Құқық негіздері', en: 'Fundamentals of Law', sRu: 'Основы права', sKz: 'Құқық негіздері', sEn: 'Law Basics' },
  LAW2001: { ru: 'Гражданское право', kz: 'Азаматтық құқық', en: 'Civil Law', sRu: 'Гражд. право', sKz: 'Азам. құқық', sEn: 'Civil Law' },
  STAT1001: { ru: 'Статистика', kz: 'Статистика', en: 'Statistics', sRu: 'Статистика', sKz: 'Статистика', sEn: 'Statistics' },
  HIST1001: { ru: 'История Казахстана', kz: 'Қазақстан тарихы', en: 'History of Kazakhstan', sRu: 'История РК', sKz: 'Қазақстан тарихы', sEn: 'History of KZ' },
  PHI1001: { ru: 'Философия', kz: 'Философия', en: 'Philosophy', sRu: 'Философия', sKz: 'Философия', sEn: 'Philosophy' },
  SOC1001: { ru: 'Социология', kz: 'Әлеуметтану', en: 'Sociology', sRu: 'Социология', sKz: 'Әлеуметтану', sEn: 'Sociology' },
  PSY1001: { ru: 'Психология', kz: 'Психология', en: 'Psychology', sRu: 'Психология', sKz: 'Психология', sEn: 'Psychology' },
  POL1001: { ru: 'Политология', kz: 'Саясаттану', en: 'Political Science', sRu: 'Политология', sKz: 'Саясаттану', sEn: 'Pol. Science' },
  CUL1001: { ru: 'Культурология', kz: 'Мәдениеттану', en: 'Cultural Studies', sRu: 'Культурология', sKz: 'Мәдениеттану', sEn: 'Culturology' },
  KAZ1001: { ru: 'Казахский язык', kz: 'Қазақ тілі', en: 'Kazakh Language', sRu: 'Казахский яз.', sKz: 'Қазақ тілі', sEn: 'Kazakh Lang' },
  RUS1001: { ru: 'Русский язык', kz: 'Орыс тілі', en: 'Russian Language', sRu: 'Русский яз.', sKz: 'Орыс тілі', sEn: 'Russian Lang' },
  PED1001: { ru: 'Физическая культура', kz: 'Дене шынықтыру', en: 'Physical Education', sRu: 'Физкультура', sKz: 'Дене шынықт.', sEn: 'PE / Sports' },
  ENT1001: { ru: 'Основы предпринимательства', kz: 'Кәсіпкерлік негіздері', en: 'Entrepreneurship', sRu: 'Предприним.', sKz: 'Кәсіпкерлік', sEn: 'Entrepreneurship' },
};

// Фолбэк-словарь для перевода названий курсов без стандартного кода (по ключевым фразам)
const TITLE_TRANSLATION_RULES = [
  { re: /линейн.*алгебр|сызықтық.*алгебр|linear\s+algebra/i, code: 'MATH1001' },
  { re: /математическ.*анализ\s*(ii|2)\b|математикалық\s*талдау\s*(ii|2)\b|calculus\s*(ii|2)\b/i, code: 'MATH1004' },
  { re: /математическ.*анализ\s*(i|1)\b|математикалық\s*талдау\s*(i|1)\b|calculus\s*(i|1)\b/i, code: 'MATH1002' },
  { re: /дискретн.*матем|дискретті.*матем|discrete\s+math/i, code: 'MATH1003' },
  { re: /объектн.*ориентир|объектіге.*бағыт|object[\s-]+oriented/i, code: 'CSS1002' },
  { re: /алгоритмизац|алгоритмдеу\s+және\s+бағдарлам|algorithms?\s*(and|&)\s*programming/i, code: 'CSS1001' },
  { re: /структур.*данн|деректер\s+құрылым|data\s+structures/i, code: 'CSS2001' },
  { re: /баз[аы]\s+данн|деректер\s+қоры|database/i, code: 'CSS2002' },
  { re: /веб[\s-]+программ|веб[\s-]+бағдарлам|web\s+programming|web\s+dev/i, code: 'CSS2003' },
  { re: /информационн.*коммуникац|ақпараттық.*коммуникац|\bикт\b|\bакт\b|\bict\b/i, code: 'ICT1214' },
  { re: /этическ.*принцип|этикалық\s+қағидат|ethics\s*(and|&)\s*(academic\s+)?writing/i, code: 'GED1111' },
  { re: /делов.*англ|іскерлік\s+ағыл|business\s+english/i, code: 'ENL2001' },
  { re: /иностранн.*язык|шет\s+тілі|foreign\s+language/i, code: 'ENL1010' },
  { re: /микроэконом|microecon/i, code: 'ECN1001' },
  { re: /макроэконом|macroecon/i, code: 'ECN1002' },
  { re: /эконометрик|econometric/i, code: 'ECN2001' },
  { re: /корпоративн.*финанс|корпоративтік\s+қаржы|corporate\s+finance/i, code: 'FIN2001' },
  { re: /финансов.*анализ|қаржылық\s+талдау|financial\s+analysis/i, code: 'FIN2002' },
  { re: /^финансы$|^қаржы$|^finance$/i, code: 'FIN1001' },
  { re: /финансов.*уч[её]т|қаржылық\s+есеп|financial\s+accounting/i, code: 'ACC2001' },
  { re: /бухгалтерск|бухгалтерлік\s+есеп|^accounting$/i, code: 'ACC1001' },
  { re: /менеджмент|management/i, code: 'MGT1001' },
  { re: /маркетинг|marketing/i, code: 'MKT1001' },
  { re: /гражданск.*прав|азаматтық\s+құқық|civil\s+law/i, code: 'LAW2001' },
  { re: /основ.*права|құқық\s+негіздер|fundamentals?\s+of\s+law/i, code: 'LAW1001' },
  { re: /истори.*казахстан|қазақстан\s+тарих|history\s+of\s+kazakhstan/i, code: 'HIST1001' },
  { re: /философ|philosophy/i, code: 'PHI1001' },
  { re: /социолог|әлеуметтану|sociology/i, code: 'SOC1001' },
  { re: /психолог|psychology/i, code: 'PSY1001' },
  { re: /политолог|саясаттану|political\s+science/i, code: 'POL1001' },
  { re: /культуролог|мәдениеттану|cultural\s+studies/i, code: 'CUL1001' },
  { re: /казахск.*язык|қазақ\s+тілі|kazakh\s+language/i, code: 'KAZ1001' },
  { re: /русск.*язык|орыс\s+тілі|russian\s+language/i, code: 'RUS1001' },
  { re: /физическ.*культур|дене\s+шынықт|physical\s+education/i, code: 'PED1001' },
  { re: /предпринимательств|кәсіпкерлік|entrepreneurship/i, code: 'ENT1001' },
  { re: /теория\s+вероятн|ықтималдық|probability/i, code: 'MATH2001' },
  { re: /^статистика$|^statistics$/i, code: 'STAT1001' },
];

const PRESERVE_ACRONYMS = new Set([
  'IT', 'ИТ', 'ИКТ', 'АКТ', 'ООП', 'ОББ', 'АИП', 'HR', 'PR', 'SQL', 'AI', 'ML', 'UX', 'UI',
  'БД', 'МСФО', 'НДС', 'РК', 'АБ', 'СРС', 'GPA', 'B2B', 'B2C', 'SMM', 'SEO', 'ERP', 'CRM',
  'I', 'II', 'III', 'IV', 'V', '1C', '1С', 'C++', 'C#', 'JS', 'PHP', 'HTML', 'CSS', 'OOP', 'ICT', 'DSA',
]);

function hashColor(seed) {
  const str = String(seed || 'narxoz');
  let h = 0;
  for (let i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  return DYNAMIC_PALETTE[Math.abs(h) % DYNAMIC_PALETTE.length];
}

function looksLikeCodeOnly(str) {
  return /^[0-9:]*[A-Z]{2,5}\d{3,4}(-[A-Z0-9]{1,6})*$/i.test(String(str || '').trim());
}

export function cleanRawCourseName(raw) {
  let s = String(raw || '')
    .replace(/^20\d{4}\s*[:\-]\s*/i, '')
    .replace(/\[[^\]]*20\d{2}[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';
  const letters = s.replace(/[^a-zA-Zа-яА-ЯёЁәіңғүұқөһӘІҢҒҮҰҚӨҺ]/g, '');
  if (letters.length >= 6 && letters === letters.toUpperCase()) {
    const words = s.split(' ');
    s = words.map((w, idx) => {
      const bare = w.replace(/[^a-zA-Zа-яА-ЯёЁ0-9+#]/g, '');
      if (PRESERVE_ACRONYMS.has(bare.toUpperCase())) return w.toUpperCase();
      const lower = w.toLowerCase();
      return idx === 0 ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
    }).join(' ');
  }
  return s;
}

function pickMappedTitle(entry, lang) {
  if (!entry) return null;
  if (lang === 'kz') return { name: entry.kz || entry.ru, short: entry.sKz || entry.kz };
  if (lang === 'en') return { name: entry.en || entry.ru, short: entry.sEn || entry.en };
  return { name: entry.ru, short: entry.sRu || entry.ru };
}

export function resolveHumanCourseTitle(codeOrName, fallbackName = '', langOverride = null) {
  const lang = langOverride || getLang() || 'ru';
  const base = baseCourseCode(codeOrName || fallbackName);
  const raw = cleanRawCourseName(fallbackName || codeOrName || '');

  // 1) Точное совпадение по коду курса (MATH1001, FIN1001, CSS1002 и т.д.) -> живой перевод RU/KZ/EN!
  if (HUMAN_COURSE_MAP[base]) {
    return pickMappedTitle(HUMAN_COURSE_MAP[base], lang);
  }

  // 2) Умное совпадение по названию предмета -> живой перевод RU/KZ/EN!
  const probe = `${raw} ${String(codeOrName || '')}`.trim();
  for (const rule of TITLE_TRANSLATION_RULES) {
    if (rule.re.test(probe) && HUMAN_COURSE_MAP[rule.code]) {
      return pickMappedTitle(HUMAN_COURSE_MAP[rule.code], lang);
    }
  }

  const defLabel = lang === 'kz' ? 'Пән' : lang === 'en' ? 'Course' : 'Дисциплина';
  const clean = raw || base || defLabel;
  return { name: clean, short: clean.length > 20 ? `${clean.slice(0, 18)}…` : clean };
}

function normalizeCode(str) {
  return String(str || '').toUpperCase().replace(/^20\d{4}:/, '').trim();
}

export function baseCourseCode(str) {
  const norm = normalizeCode(str);
  const m = norm.match(/([A-Z]{2,5}\d{3,4})/);
  return m ? m[1] : norm;
}

// Строгое определение принадлежности к 5 встроенным модулям (БЕЗ коллизий для ООП, Матана II, Финансового анализа и других факультетов!)
export function resolveBuiltinCourseId(codeOrName = '') {
  const raw = String(codeOrName || '').trim();
  if (!raw) return null;
  const code = baseCourseCode(raw);
  const hasExplicitCode = /^[A-Z]{2,5}\d{3,4}$/.test(code);

  if (code === 'MATH1001') return 'linalg';
  if (code === 'MATH1002') return 'calc1';
  if (code === 'CSS1001') return 'algo';
  if (code === 'GED1111') return 'ethics';
  if (code === 'ENL1010') return 'english';

  // Если у курса ЕСТЬ свой другой код (напр. CSS1002, MATH1004, FIN2002, ENL2001) — НИКОГДА не склеиваем его с чужим встроенным ID!
  if (hasExplicitCode) return null;

  const low = raw.toLowerCase();
  if (/линал|линейн.*алгебр|сызықтық.*алгебр|linear\s+algebra/.test(low)) return 'linalg';
  if (/матан\s*(1|i)\b|математический анализ\s*(1|i)\b(?!i)|математикалық талдау\s*(1|i)\b(?!i)|calculus\s*(1|i)\b(?!i)/.test(low)) return 'calc1';
  if (/алгоритмизац|алгоритмдеу\s+және\s+бағдарлам/.test(low)) return 'algo';
  if (/этические принципы|этикалық қағидат|ethics\s*(and|&)\s*(academic\s+)?writing/.test(low)) return 'ethics';
  if (/^иностранный язык$|^шет тілі$|^foreign language$/.test(low)) return 'english';
  return null;
}

// Возвращает ТОЛЬКО реальные курсы студента (пустой массив [] на свежем старте до синка Canvas / DU!)
export function getCourses({ includeHidden = false } = {}) {
  const hiddenSet = new Set(Array.isArray(db.personal.hiddenCourseIds) ? db.personal.hiddenCourseIds : []);
  const renamed = db.personal.renamedCourses || {};
  const customList = Array.isArray(db.personal.customCourses) ? db.personal.customCourses : [];
  const cal = computeAcademicCalendar();
  const result = [];

  for (let i = 0; i < customList.length; i++) {
    const incoming = customList[i];
    if (!incoming || (!incoming.name && !incoming.code)) continue;
    const inCode = baseCourseCode(incoming.code || incoming.name);
    const builtinId = resolveBuiltinCourseId(`${incoming.code || ''} ${incoming.name || ''}`);
    const builtin = SUBJECTS.find((s) => s.id === incoming.id || (builtinId && s.id === builtinId));

    const id = incoming.id || builtin?.id || `course-${inCode.toLowerCase() || i}`;
    if (result.some((x) => x.id === id)) continue;

    const normCode = normalizeCode(incoming.code || builtin?.code || '');
    const human = resolveHumanCourseTitle(normCode, incoming.name || builtin?.name || '');
    const defaultCredits = /физкульт|физическ|дене\s+шынықт|physical\s+ed|ped100|эдвайзер|куратор|спорт/i.test(`${normCode} ${human.name}`)
      ? 0
      : (builtin?.credits || 5);

    result.push({
      id,
      code: normCode,
      name: human.name,
      short: human.short,
      icon: incoming.icon || builtin?.icon || 'book',
      color: incoming.color || builtin?.color || hashColor(normCode || human.name),
      credits: incoming.credits !== undefined ? Number(incoming.credits) : defaultCredits,
      maxAbsences: Number(incoming.maxAbsences) || builtin?.maxAbsences || 6,
      isCode: builtin?.isCode ?? /java|python|c\+\+|sql|web|algo|программ|бағдарлам|алгоритм|code|css\d|cs\d|кибер|cyber|ict|базы данных|деректер қоры|data struct/i.test(`${normCode} ${human.name}`),
      syncedTeacher: incoming.teacherName || '',
      teachers: [],
      isBuiltin: Boolean(builtin),
      canvasId: incoming.canvasId || null,
      duStreamId: incoming.duStreamId || null,
      term: incoming.term || db.personal.syncMeta?.semester || cal.semester,
    });
  }

  return result
    .filter((c) => includeHidden || !hiddenSet.has(c.id))
    .map((c) => {
      const customName = renamed[c.id];
      if (!customName) return c;
      return {
        ...c,
        name: customName,
        short: customName.length > 18 ? `${customName.slice(0, 16)}…` : customName,
      };
    });
}

export function getCourseById(id) {
  const lang = getLang();
  if (!id || id === 'general') {
    const gen = lang === 'kz' ? 'Жалпы' : lang === 'en' ? 'General' : 'Общее';
    return { id: 'general', code: '', name: gen, short: gen, color: '#D41333', credits: 5, isCode: false };
  }
  const courses = getCourses({ includeHidden: true });
  const exact = courses.find((c) => c.id === id);
  if (exact) return exact;

  // Исторические встроенные ID (например, в общем Банке РК) тоже переводим под текущий язык!
  const builtin = SUBJECTS.find((s) => s.id === id);
  if (builtin) {
    const human = resolveHumanCourseTitle(builtin.code, builtin.name);
    return { ...builtin, name: human.name, short: human.short };
  }
  const human = resolveHumanCourseTitle(id, id);
  return {
    id,
    code: looksLikeCodeOnly(id) ? normalizeCode(id) : '',
    name: human.name,
    short: human.short,
    color: hashColor(id),
    credits: 5,
    isCode: false,
  };
}

export function matchCourseByCodeOrName(text) {
  const raw = String(text || '');
  const code = baseCourseCode(raw);
  const low = raw.toLowerCase();
  const courses = getCourses({ includeHidden: true });

  // 1) Точное совпадение по базовому коду среди реальных курсов студента (FIN1001, CSS1002, MATH1004 и т.д.)
  if (code && /^[A-Z]{2,5}\d{3,4}$/.test(code)) {
    const byCode = courses.find((c) => baseCourseCode(c.code) === code);
    if (byCode) return byCode.id;
  }

  // 2) Строгое совпадение с 5 встроенными модулями (без ложных срабатываний на другие курсы!)
  const builtinId = resolveBuiltinCourseId(raw);
  if (builtinId) return builtinId;

  // 3) Совпадение по имени среди реальных курсов студента (учитывая все 3 языка!)
  const byName = courses.find((c) => {
    const cLow = c.name.toLowerCase();
    const sLow = (c.short || '').toLowerCase();
    return (cLow.length >= 5 && low.includes(cLow))
      || (sLow.length >= 4 && low.includes(sLow))
      || (low.length >= 6 && cLow.includes(low.slice(0, 12)));
  });
  return byName ? byName.id : null;
}

export function calculateCourseScore(gradeObj, breakdown = []) {
  return calculateUniversalCourseScore(gradeObj, breakdown);
}

export function getCourseMetrics(courseId) {
  const course = getCourseById(courseId);
  const g = getSubjectGrade(course.id);
  const breakdown = Array.isArray(db.personal.gradeBreakdown?.[course.id])
    ? db.personal.gradeBreakdown[course.id]
    : [];
  const score = calculateUniversalCourseScore(g, breakdown);

  const courseTasks = getAllTasks()
    .filter((tk) => tk.subjectId === course.id)
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const openTasks = courseTasks.filter((tk) => !isTaskDone(tk.id));
  const doneTasks = courseTasks.filter((tk) => isTaskDone(tk.id));
  const nextDeadline = openTasks.find((tk) => tk.due) || openTasks[0] || null;

  const topics = getTopicsForSubject(course.id);
  const srs = getSubjectStudyStats(course.id);
  const materials = Array.isArray(db.personal.courseMaterials?.[course.id])
    ? db.personal.courseMaterials[course.id]
    : [];
  const teachers = getTeachersForSubject(course.id);

  const sources = [];
  if (g.rk1Source === 'du' || course.duStreamId) sources.push('DU');
  if (g.rk2Source === 'canvas' || course.canvasId || materials.length || breakdown.length) sources.push('Canvas');

  return {
    course,
    g,
    breakdown,
    score,
    retakeRisk: score.hasRealData && (score.failedAdmission || score.failedExam),
    tasks: { all: courseTasks, open: openTasks, done: doneTasks, nextDeadline },
    study: { topicsCount: topics.length, srs },
    materials,
    teachers,
    sources,
  };
}
