// Единый слой курсов Narxoz Flow 3.0:
// - Заточен под Кибербезопасность / IT 1 курс из коробки (5 базовых курсов + 55 тем)
// - Легко масштабируется на любые динамические курсы из Canvas / DU по коду потока
// - Собирает единые 100% метрики курса: ВСК-1 (DU 30%) + ВСК-2 (Canvas 30%) + Экзамен (40%) + Посещаемость + ДЗ + SRS
import { SUBJECTS } from '../data/schedule.js';
import {
  db, getSubjectGrade, getAllTasks, isTaskDone, getTopicsForSubject,
  getSubjectStudyStats, getTeachersForSubject,
} from './db.js';
import { calcNarxozGrade } from './ui.js';

const DYNAMIC_PALETTE = ['#D41333', '#2563EB', '#7C3AED', '#0D9488', '#EA580C', '#059669', '#DB2777', '#4F46E5'];

function normalizeCode(str) {
  return String(str || '').toUpperCase().replace(/^20\d{4}:/, '').trim();
}

function baseCourseCode(str) {
  const norm = normalizeCode(str);
  const m = norm.match(/([A-Z]{2,5}\d{3,4})/);
  return m ? m[1] : norm;
}

// Возвращает полный список курсов: 5 базовых + любые динамические курсы из Canvas/DU
export function getCourses() {
  const result = SUBJECTS.map((s) => ({
    ...s,
    isBuiltin: true,
    canvasId: null,
    duStreamId: null,
    term: db.personal.syncMeta?.semester || 'Осень 2026-2027',
  }));

  const customList = Array.isArray(db.personal.customCourses) ? db.personal.customCourses : [];
  for (let i = 0; i < customList.length; i++) {
    const incoming = customList[i];
    if (!incoming || !incoming.name) continue;

    const inCode = baseCourseCode(incoming.code || incoming.name);
    const existing = result.find((c) =>
      c.id === incoming.id
      || (inCode && baseCourseCode(c.code) === inCode)
      || c.name.toLowerCase() === String(incoming.name).toLowerCase()
    );

    if (existing) {
      if (incoming.canvasId) existing.canvasId = incoming.canvasId;
      if (incoming.duStreamId) existing.duStreamId = incoming.duStreamId;
      if (incoming.code && !existing.code) existing.code = normalizeCode(incoming.code);
      if (incoming.term) existing.term = incoming.term;
      if (incoming.credits) existing.credits = incoming.credits;
      if (incoming.teacherName && !existing.syncedTeacher) existing.syncedTeacher = incoming.teacherName;
    } else {
      result.push({
        id: incoming.id || `course-${inCode.toLowerCase() || i}`,
        code: normalizeCode(incoming.code || 'COURSE'),
        name: String(incoming.name).trim(),
        short: String(incoming.short || incoming.name).trim().slice(0, 16),
        icon: incoming.icon || 'book',
        color: incoming.color || DYNAMIC_PALETTE[result.length % DYNAMIC_PALETTE.length],
        credits: Number(incoming.credits) || 5,
        maxAbsences: Number(incoming.maxAbsences) || 6,
        isCode: /java|python|algo|программ|code|css\d|cs\d|кибер|cyber/i.test(`${incoming.code} ${incoming.name}`),
        teachers: incoming.teacherName
          ? [{ id: `t-sync-${incoming.id || i}`, name: incoming.teacherName, role: 'Преподаватель', room: incoming.room || 'Главный корпус' }]
          : [],
        isBuiltin: false,
        canvasId: incoming.canvasId || null,
        duStreamId: incoming.duStreamId || null,
        term: incoming.term || db.personal.syncMeta?.semester || 'Осень 2026-2027',
      });
    }
  }

  return result;
}

export function getCourseById(id) {
  const courses = getCourses();
  return courses.find((c) => c.id === id) || courses[0];
}

export function matchCourseByCodeOrName(text) {
  const raw = String(text || '');
  const code = baseCourseCode(raw);
  const low = raw.toLowerCase();
  const courses = getCourses();

  if (code) {
    const byCode = courses.find((c) => baseCourseCode(c.code) === code);
    if (byCode) return byCode.id;
  }
  if (/линал|линейн|алгебр|math1001|матриц/.test(low)) return 'linalg';
  if (/матан|анализ|calc|math1002|производн/.test(low)) return 'calc1';
  if (/алго|программ|java|css1001|practicum/.test(low)) return 'algo';
  if (/этик|письм|ged1111|эссе|ethics/.test(low)) return 'ethics';
  if (/иностр|англ|english|enl1010/.test(low)) return 'english';

  const byName = courses.find((c) => low.includes(c.short.toLowerCase()) || low.includes(c.name.toLowerCase().slice(0, 10)));
  return byName ? byName.id : courses[0].id;
}

// Расчёт What-If / итоговой оценки по формуле Narxoz (0.3*ВСК1 + 0.3*ВСК2 + 0.4*Экзамен)
export function calculateCourseScore({ rk1, rk2, exam }) {
  const r1 = Math.max(0, Math.min(100, Number(rk1) || 0));
  const r2 = Math.max(0, Math.min(100, Number(rk2) || 0));
  const ex = Math.max(0, Math.min(100, Number(exam) || 0));
  const admission = (r1 + r2) / 2;
  const rawTotal = r1 * 0.3 + r2 * 0.3 + ex * 0.4;
  const failedAdmission = admission < 50;
  const failedExam = ex < 50;
  const effectiveTotal = (failedAdmission || failedExam) ? 0 : rawTotal;
  const grade = calcNarxozGrade(effectiveTotal);

  const basePreExam = r1 * 0.3 + r2 * 0.3;
  const neededFor = (target) => {
    if (failedAdmission) return null;
    const req = Math.ceil((target - basePreExam) / 0.4);
    return req > 100 ? Infinity : Math.max(50, req);
  };

  return {
    rk1: r1,
    rk2: r2,
    exam: ex,
    admission,
    rawTotal,
    total: effectiveTotal,
    failedAdmission,
    failedExam,
    grade,
    scholarshipOk: !failedAdmission && !failedExam && effectiveTotal >= 70,
    targets: {
      A: neededFor(95),
      Aminus: neededFor(90),
      B: neededFor(80),
      scholarship: neededFor(70),
      pass: neededFor(50),
    },
  };
}

// Полная 3.0-сводка по одному курсу (Оценки + Посещаемость + ДЗ + Материалы + SRS)
export function getCourseMetrics(courseId) {
  const course = getCourseById(courseId);
  const g = getSubjectGrade(course.id);
  const score = calculateCourseScore(g);

  // Посещаемость: либо реальная из DU (attended/total), либо локальный счётчик пропусков
  const syncedAtt = db.personal.courseAttendance?.[course.id] || null;
  let attendancePct = 100;
  let attended = 0;
  let totalSessions = 0;
  let absences = Math.max(0, Number(g.absences) || 0);
  const maxAbsences = Math.max(1, Number(g.maxAbsences) || course.maxAbsences || 6);
  let safeSkipsLeft = Math.max(0, maxAbsences - absences);
  let attendanceSource = 'manual';

  if (syncedAtt && Number(syncedAtt.total) > 0) {
    attendanceSource = 'du';
    attended = Number(syncedAtt.attended) || 0;
    totalSessions = Number(syncedAtt.total) || 0;
    attendancePct = typeof syncedAtt.pct === 'number'
      ? syncedAtt.pct
      : Math.round((attended / totalSessions) * 1000) / 10;
    absences = Math.max(0, totalSessions - attended);
    const maxAllowed = Math.floor(totalSessions * 0.2);
    safeSkipsLeft = Math.max(0, maxAllowed - absences);
  } else {
    // Примерная оценка % посещаемости из лимита 20% (maxAbsences ≈ 20% от семестра)
    const estTotal = maxAbsences * 5;
    attendancePct = Math.max(0, Math.round(((estTotal - absences) / estTotal) * 100));
  }

  const retakeRisk = score.failedAdmission || score.failedExam || attendancePct < 80 || safeSkipsLeft <= 0;

  // Задачи курса
  const courseTasks = getAllTasks()
    .filter((tk) => tk.subjectId === course.id)
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const openTasks = courseTasks.filter((tk) => !isTaskDone(tk.id));
  const doneTasks = courseTasks.filter((tk) => isTaskDone(tk.id));
  const nextDeadline = openTasks.find((tk) => tk.due) || openTasks[0] || null;

  // Конспекты и SRS
  const topics = getTopicsForSubject(course.id);
  const srs = getSubjectStudyStats(course.id);

  // Синхронизированные материалы Canvas/DU (Эпизод 2+)
  const materials = Array.isArray(db.personal.courseMaterials?.[course.id])
    ? db.personal.courseMaterials[course.id]
    : [];

  // Преподаватели
  const teachers = getTeachersForSubject(course.id);

  // Источники данных курса
  const sources = [];
  if (g.rk1Source === 'du' || attendanceSource === 'du') sources.push('DU');
  if (g.rk2Source === 'canvas' || course.canvasId || materials.length) sources.push('Canvas');

  return {
    course,
    g,
    score,
    attendance: {
      pct: attendancePct,
      attended,
      totalSessions,
      absences,
      maxAbsences,
      safeSkipsLeft,
      source: attendanceSource,
      sessions: Array.isArray(syncedAtt?.sessions) ? syncedAtt.sessions : [],
    },
    retakeRisk,
    tasks: { all: courseTasks, open: openTasks, done: doneTasks, nextDeadline },
    study: { topicsCount: topics.length, srs },
    materials,
    teachers,
    sources,
  };
}

// Сводная посещаемость по всем курсам для кольца на дашборде
export function getOverallAttendanceSummary() {
  const courses = getCourses();
  if (!courses.length) return { avgPct: 100, riskCount: 0, source: 'manual' };
  let sum = 0;
  let riskCount = 0;
  let hasDU = false;
  for (const c of courses) {
    const m = getCourseMetrics(c.id);
    sum += m.attendance.pct;
    if (m.attendance.pct < 82 || m.attendance.safeSkipsLeft <= 0) riskCount++;
    if (m.attendance.source === 'du') hasDU = true;
  }
  return {
    avgPct: Math.round(sum / courses.length),
    riskCount,
    source: hasDU ? 'du' : 'manual',
  };
}
