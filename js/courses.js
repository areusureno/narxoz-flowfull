// Единый универсальный слой курсов Narxoz Flow 4.2 (для ВСЕХ факультетов и специальностей Narxoz):
// - Чистый пустой старт: показывает только реальные курсы студента (из Canvas, DU или добавленные вручную)
// - Автоматически очищает названия (ALL CAPS, префиксы 202610:, коды потоков) и подбирает единый цвет курса
// - Если курс совпадает с одним из 5 встроенных модулей (MATH1001/1002, CSS1001, GED1111, ENL1010) — бонусом открывает 55 готовых конспектов
import { SUBJECTS } from '../data/schedule.js';
import {
  db, getSubjectGrade, getAllTasks, isTaskDone, getTopicsForSubject,
  getSubjectStudyStats, getTeachersForSubject,
} from './db.js';
import { calculateUniversalCourseScore } from './grades-math.js';

const DYNAMIC_PALETTE = [
  '#D41333', '#2563EB', '#7C3AED', '#0D9488',
  '#EA580C', '#059669', '#DB2777', '#4F46E5',
  '#0284C7', '#CA8A04', '#9333EA', '#E11D48',
];

// Общеуниверситетский словарь кодов Narxoz (IT, Экономика, Финансы, Право, Менеджмент, Маркетинг, Общие)
const HUMAN_COURSE_MAP = {
  MATH1001: { name: 'Линейная алгебра', short: 'Линал' },
  MATH1002: { name: 'Математический анализ I', short: 'Матан I' },
  MATH1003: { name: 'Дискретная математика', short: 'Дискретка' },
  MATH1004: { name: 'Математический анализ II', short: 'Матан II' },
  CSS1001: { name: 'Алгоритмизация и программирование', short: 'АиП' },
  CSS1002: { name: 'Объектно-ориентированное программирование', short: 'ООП' },
  ICT1214: { name: 'Информационно-коммуникационные технологии', short: 'ИКТ' },
  GED1111: { name: 'Этические принципы и письмо', short: 'Этика' },
  ENL1010: { name: 'Иностранный язык', short: 'Иностранный язык' },
  ECN1001: { name: 'Микроэкономика', short: 'Микроэконом.' },
  ECN1002: { name: 'Макроэкономика', short: 'Макроэконом.' },
  FIN1001: { name: 'Финансы', short: 'Финансы' },
  FIN2001: { name: 'Корпоративные финансы', short: 'Корп. финансы' },
  ACC1001: { name: 'Бухгалтерский учёт', short: 'Бухучёт' },
  ACC2001: { name: 'Финансовый учёт I', short: 'Фин. учёт I' },
  MGT1001: { name: 'Основы менеджмента', short: 'Менеджмент' },
  MKT1001: { name: 'Основы маркетинга', short: 'Маркетинг' },
  LAW1001: { name: 'Основы права', short: 'Основы права' },
  STAT1001: { name: 'Статистика', short: 'Статистика' },
  HIST1001: { name: 'История Казахстана', short: 'История РК' },
  PHI1001: { name: 'Философия', short: 'Философия' },
  SOC1001: { name: 'Социология', short: 'Социология' },
  PSY1001: { name: 'Психология', short: 'Психология' },
  KAZ1001: { name: 'Казахский язык', short: 'Қазақ тілі' },
  RUS1001: { name: 'Русский язык', short: 'Русский язык' },
  PED1001: { name: 'Физическая культура', short: 'Физкультура' },
};

const PRESERVE_ACRONYMS = new Set([
  'IT', 'ИТ', 'ИКТ', 'ООП', 'АИП', 'HR', 'PR', 'SQL', 'AI', 'ML', 'UX', 'UI',
  'БД', 'МСФО', 'НДС', 'РК', 'СРС', 'GPA', 'B2B', 'B2C', 'SMM', 'SEO', 'ERP', 'CRM',
  'I', 'II', 'III', 'IV', 'V', '1C', '1С', 'C++', 'C#', 'JS', 'PHP', 'HTML', 'CSS',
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
  // Если название полностью в ВЕРХНЕМ РЕГИСТРЕ (часто в Canvas Narxoz) — аккуратно переводим в читаемый регистр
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

export function resolveHumanCourseTitle(codeOrName, fallbackName = '') {
  const base = baseCourseCode(codeOrName || fallbackName);
  const mapped = HUMAN_COURSE_MAP[base];
  const raw = cleanRawCourseName(fallbackName || codeOrName || '');
  if (mapped) {
    const useName = (!raw || looksLikeCodeOnly(raw)) ? mapped.name : raw;
    return { name: useName, short: mapped.short };
  }
  const clean = raw || base || 'Дисциплина';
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

// Возвращает ТОЛЬКО реальные курсы студента (пустой массив [] на свежем старте до синка Canvas / DU!)
export function getCourses({ includeHidden = false } = {}) {
  const hiddenSet = new Set(Array.isArray(db.personal.hiddenCourseIds) ? db.personal.hiddenCourseIds : []);
  const renamed = db.personal.renamedCourses || {};
  const customList = Array.isArray(db.personal.customCourses) ? db.personal.customCourses : [];
  const result = [];

  for (let i = 0; i < customList.length; i++) {
    const incoming = customList[i];
    if (!incoming || (!incoming.name && !incoming.code)) continue;
    const inCode = baseCourseCode(incoming.code || incoming.name);
    const builtin = SUBJECTS.find((s) => s.id === incoming.id || (inCode && baseCourseCode(s.code) === inCode));

    const id = incoming.id || builtin?.id || `course-${inCode.toLowerCase() || i}`;
    if (result.some((x) => x.id === id)) continue;

    const normCode = normalizeCode(incoming.code || builtin?.code || '');
    const human = resolveHumanCourseTitle(normCode, incoming.name || builtin?.name || '');
    const defaultCredits = /физкульт|физическ|ped100|эдвайзер|куратор|спорт/i.test(`${normCode} ${human.name}`)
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
      isCode: builtin?.isCode ?? /java|python|c\+\+|sql|web|algo|программ|алгоритм|code|css\d|cs\d|кибер|cyber|ict|базы данных|data struct/i.test(`${normCode} ${human.name}`),
      syncedTeacher: incoming.teacherName || '',
      teachers: [],
      isBuiltin: Boolean(builtin),
      canvasId: incoming.canvasId || null,
      duStreamId: incoming.duStreamId || null,
      term: incoming.term || db.personal.syncMeta?.semester || '2026-2027',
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
  if (!id || id === 'general') {
    return { id: 'general', code: '', name: 'Общее', short: 'Общее', color: '#D41333', credits: 5, isCode: false };
  }
  const courses = getCourses({ includeHidden: true });
  const exact = courses.find((c) => c.id === id);
  if (exact) return exact;
  // Поддержка исторических ID в Банке РК (например, от других студентов)
  const builtin = SUBJECTS.find((s) => s.id === id);
  if (builtin) return builtin;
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

  if (code) {
    const byCode = courses.find((c) => baseCourseCode(c.code) === code);
    if (byCode) return byCode.id;
  }
  if (/линал|линейн|math1001/.test(low)) return 'linalg';
  if (/матан.*1|математический анализ\s*i\b|math1002/.test(low)) return 'calc1';
  if (/алго|программ|java|css1001/.test(low)) return 'algo';
  if (/этик|письм|ged1111/.test(low)) return 'ethics';
  if (/иностр|англ|english|enl1010/.test(low)) return 'english';

  const byName = courses.find((c) => c.short && (low.includes(c.short.toLowerCase()) || low.includes(c.name.toLowerCase().slice(0, 10))));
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
