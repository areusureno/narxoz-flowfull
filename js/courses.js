// Единый слой курсов Narxoz Flow 4.0:
// - Поддерживает удаление, переименование, восстановление и ре-парс любых дисциплин
// - Универсальный расчёт оценок (2 рубежки 30/30/40, 1 рубежка 60/40, суммативная 100%)
// - Реальные оценки подставляются автоматически без фейковых заглушек
import { SUBJECTS } from '../data/schedule.js';
import {
  db, getSubjectGrade, getAllTasks, isTaskDone, getTopicsForSubject,
  getSubjectStudyStats, getTeachersForSubject,
} from './db.js';
import { calculateUniversalCourseScore } from './grades-math.js';

const DYNAMIC_PALETTE = ['#D41333', '#2563EB', '#7C3AED', '#0D9488', '#EA580C', '#059669', '#DB2777', '#4F46E5'];

const HUMAN_COURSE_MAP = {
  MATH1001: { name: 'Линейная алгебра', short: 'Линал' },
  MATH1002: { name: 'Математический анализ I', short: 'Матан I' },
  MATH1003: { name: 'Дискретная математика', short: 'Дискретка' },
  MATH1004: { name: 'Математический анализ II', short: 'Матан II' },
  CSS1001: { name: 'Алгоритмизация и программирование', short: 'АиП' },
  CSS1002: { name: 'Объектно-ориентированное программирование', short: 'ООП' },
  GED1111: { name: 'Этические принципы и письмо', short: 'Этика' },
  ENL1010: { name: 'Иностранный язык', short: 'Иностранный язык' },
  ICT1214: { name: 'Информационно-коммуникационные технологии', short: 'ИКТ' },
};

function looksLikeCodeOnly(str) {
  return /^[0-9:]*[A-Z]{2,5}\d{3,4}(-[A-Z]{2,5}-\d+)?$/i.test(String(str || '').trim());
}

export function resolveHumanCourseTitle(codeOrName, fallbackName = '') {
  const base = baseCourseCode(codeOrName || fallbackName);
  const mapped = HUMAN_COURSE_MAP[base];
  const raw = String(fallbackName || codeOrName || '').trim();
  if (mapped) {
    // Если исходное имя — просто код (как в Canvas Narxoz), подставляем человеческое название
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

// Возвращает активные курсы (учитывая скрытые/удалённые и переименованные студентом)
export function getCourses({ includeHidden = false } = {}) {
  const hiddenSet = new Set(Array.isArray(db.personal.hiddenCourseIds) ? db.personal.hiddenCourseIds : []);
  const renamed = db.personal.renamedCourses || {};
  const customList = Array.isArray(db.personal.customCourses) ? db.personal.customCourses : [];
  const hasSyncedCourses = customList.length > 0;

  // Если студент уже синхронизировал свои реальные курсы из Canvas/DU, строим список из них (+ привязываем встроенные ID для конспектов)
  const result = [];
  if (!hasSyncedCourses) {
    for (const s of SUBJECTS) {
      result.push({
        ...s,
        isBuiltin: true,
        canvasId: null,
        duStreamId: null,
        term: db.personal.syncMeta?.semester || '2026-2027',
      });
    }
  } else {
    for (let i = 0; i < customList.length; i++) {
      const incoming = customList[i];
      if (!incoming || !incoming.name) continue;
      const inCode = baseCourseCode(incoming.code || incoming.name);
      const builtin = SUBJECTS.find((s) => s.id === incoming.id || (inCode && baseCourseCode(s.code) === inCode));

      const id = incoming.id || builtin?.id || `course-${inCode.toLowerCase() || i}`;
      if (result.some((x) => x.id === id)) continue;

      const normCode = normalizeCode(incoming.code || builtin?.code || 'COURSE');
      const human = resolveHumanCourseTitle(normCode, incoming.name || builtin?.name || '');

      result.push({
        id,
        code: normCode,
        name: human.name,
        short: human.short,
        icon: incoming.icon || builtin?.icon || 'book',
        color: incoming.color || builtin?.color || DYNAMIC_PALETTE[result.length % DYNAMIC_PALETTE.length],
        credits: Number(incoming.credits) || builtin?.credits || 5,
        maxAbsences: Number(incoming.maxAbsences) || builtin?.maxAbsences || 6,
        isCode: builtin?.isCode ?? /java|python|algo|программ|code|css\d|cs\d|кибер|cyber|ict/i.test(`${incoming.code} ${incoming.name}`),
        syncedTeacher: incoming.teacherName || '',
        teachers: [],
        isBuiltin: Boolean(builtin),
        canvasId: incoming.canvasId || null,
        duStreamId: incoming.duStreamId || null,
        term: incoming.term || db.personal.syncMeta?.semester || '2026-2027',
      });
    }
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
  const courses = getCourses({ includeHidden: true });
  return courses.find((c) => c.id === id) || courses[0] || SUBJECTS[0];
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
  if (/линал|линейн|алгебр|math1001|матриц/.test(low)) return 'linalg';
  if (/матан.*1|математический анализ\s*i\b|calc|math1002|производн/.test(low)) return 'calc1';
  if (/алго|программ|java|css1001|practicum/.test(low)) return 'algo';
  if (/этик|письм|ged1111|эссе|ethics/.test(low)) return 'ethics';
  if (/иностр|англ|english|enl1010/.test(low)) return 'english';

  const byName = courses.find((c) => low.includes(c.short.toLowerCase()) || low.includes(c.name.toLowerCase().slice(0, 10)));
  return byName ? byName.id : (courses[0]?.id || 'linalg');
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
