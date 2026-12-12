// Универсальный движок расчёта оценок Narxoz Flow 4.0:
// Поддерживает 3 реальные схемы вуза:
//   1) '2rk'       — 2 рубежки + Экзамен (по умолчанию 30 / 30 / 40, или точные веса из Canvas)
//   2) '1rk'       — 1 рубежка + Экзамен (по умолчанию 60 / 40, или точные веса из Canvas)
//   3) 'summative' — Суммативная 100% (накопительно по всем оценённым заданиям Canvas / ручной %)
import { calcNarxozGrade } from './ui.js';

export function detectGradingScheme(g = {}, breakdown = []) {
  const explicit = g.gradingScheme;
  if (explicit === '2rk' || explicit === '1rk' || explicit === 'summative') return explicit;

  if (Array.isArray(breakdown) && breakdown.length) {
    const buckets = new Set(breakdown.map((b) => b.bucket).filter(Boolean));
    const hasRk1 = buckets.has('rk1');
    const hasRk2 = buckets.has('rk2');
    const hasExam = buckets.has('exam');
    if (hasRk1 && hasRk2) return '2rk';
    if ((hasRk1 || hasRk2) && !hasExam) {
      // Если в Canvas видна только ВСК-2 (30%) и есть Экзамен (40%), но ВСК-1 живёт в DU — это классика 2rk!
      const weights = new Set(breakdown.map((b) => Number(b.groupWeight) || 0));
      if (weights.has(30)) return '2rk';
      return 'summative';
    }
    if ((hasRk1 || hasRk2) && hasExam) {
      const rkWeight = breakdown.find((b) => b.bucket === 'rk1' || b.bucket === 'rk2')?.groupWeight || 0;
      if (rkWeight >= 50) return '1rk';
      return '2rk';
    }
    if (!hasRk1 && !hasRk2 && !hasExam) return 'summative';
  }
  return '2rk';
}

export function computeBreakdownPct(breakdown = []) {
  if (!Array.isArray(breakdown) || !breakdown.length) return null;
  let earned = 0;
  let possible = 0;
  let graded = 0;
  for (const item of breakdown) {
    const sc = item?.score;
    const max = Number(item?.maxScore) || 0;
    if (typeof sc === 'number' && !Number.isNaN(sc) && max > 0) {
      earned += sc;
      possible += max;
      graded++;
    }
  }
  if (!graded || possible <= 0) return null;
  return Math.round((earned / possible) * 1000) / 10;
}

export function calculateUniversalCourseScore(g = {}, breakdown = []) {
  const scheme = detectGradingScheme(g, breakdown);
  const clamp = (v) => Math.max(0, Math.min(100, Number(v) || 0));

  const hasSyncedRk1 = g.rk1Source === 'du' || g.rk1Source === 'canvas' || g.manualSaved;
  const hasSyncedRk2 = g.rk2Source === 'canvas' || g.rk2Source === 'du' || g.manualSaved;
  const hasSyncedExam = g.examSource === 'canvas' || g.examSource === 'du' || g.manualSaved;
  const breakdownPct = computeBreakdownPct(breakdown);
  const canvasCurrent = typeof g.canvasCurrentScore === 'number' && !Number.isNaN(g.canvasCurrentScore)
    ? Math.round(g.canvasCurrentScore * 10) / 10
    : null;

  const hasRealData = Boolean(
    hasSyncedRk1 || hasSyncedRk2 || hasSyncedExam || breakdownPct !== null || canvasCurrent !== null
  );

  // Веса по умолчанию (или реальные из Canvas)
  const w1 = Number(g.weights?.rk1) || (scheme === '1rk' ? 60 : 30);
  const w2 = Number(g.weights?.rk2) || (scheme === '1rk' ? 0 : 30);
  const wEx = Number(g.weights?.exam) || (scheme === 'summative' ? 0 : 40);

  const r1 = clamp(g.rk1);
  const r2 = clamp(g.rk2);
  const ex = clamp(g.exam);

  if (scheme === 'summative') {
    const sumVal = g.manualSaved
      ? clamp(g.summativeScore ?? g.rk1)
      : (breakdownPct !== null ? breakdownPct : (canvasCurrent !== null ? canvasCurrent : clamp(g.summativeScore ?? g.rk1)));
    const grade = calcNarxozGrade(sumVal);
    return {
      scheme,
      weights: { rk1: 100, rk2: 0, exam: 0 },
      hasRealData,
      rk1: sumVal,
      rk2: null,
      exam: null,
      summativeScore: sumVal,
      admission: sumVal,
      currentPct: hasRealData ? sumVal : null,
      rawTotal: sumVal,
      total: sumVal,
      failedAdmission: sumVal < 50,
      failedExam: false,
      grade,
      scholarshipOk: sumVal >= 70,
      targets: {
        A: sumVal >= 95 ? 0 : 95,
        Aminus: sumVal >= 90 ? 0 : 90,
        B: sumVal >= 80 ? 0 : 80,
        scholarship: sumVal >= 70 ? 0 : 70,
        pass: sumVal >= 50 ? 0 : 50,
      },
    };
  }

  if (scheme === '1rk') {
    const rkVal = g.rk1Source ? r1 : (g.rk2Source ? r2 : r1);
    const admission = rkVal;
    const rawTotal = (rkVal * w1 + ex * wEx) / 100;
    const failedAdmission = admission < 50;
    const failedExam = ex < 50;
    const effectiveTotal = (failedAdmission || failedExam) ? 0 : rawTotal;
    const grade = calcNarxozGrade(effectiveTotal);
    const basePre = (rkVal * w1) / 100;
    const neededFor = (target) => {
      if (failedAdmission || wEx <= 0) return null;
      const req = Math.ceil(((target - basePre) / wEx) * 100);
      return req > 100 ? Infinity : Math.max(50, req);
    };
    const currentPct = hasSyncedExam
      ? Math.round(effectiveTotal * 10) / 10
      : (canvasCurrent !== null ? canvasCurrent : (breakdownPct !== null ? breakdownPct : (hasRealData ? Math.round(rkVal * 10) / 10 : null)));
    return {
      scheme,
      weights: { rk1: w1, rk2: 0, exam: wEx },
      hasRealData,
      rk1: rkVal,
      rk2: null,
      exam: ex,
      admission,
      currentPct,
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

  // Классика 2rk (30/30/40)
  const admission = (r1 + r2) / 2;
  const rawTotal = (r1 * w1 + r2 * w2 + ex * wEx) / 100;
  const failedAdmission = admission < 50;
  const failedExam = ex < 50;
  const effectiveTotal = (failedAdmission || failedExam) ? 0 : rawTotal;
  const grade = calcNarxozGrade(effectiveTotal);
  const basePre = (r1 * w1 + r2 * w2) / 100;
  const neededFor = (target) => {
    if (failedAdmission || wEx <= 0) return null;
    const req = Math.ceil(((target - basePre) / wEx) * 100);
    return req > 100 ? Infinity : Math.max(50, req);
  };

  // Живой % «как в Canvas» — считаем из реальных имеющихся данных
  let currentPct = null;
  if (hasSyncedRk1 && hasSyncedRk2 && hasSyncedExam) {
    currentPct = Math.round(effectiveTotal * 10) / 10;
  } else if (hasSyncedRk1 && hasSyncedRk2) {
    currentPct = Math.round(((r1 * w1 + r2 * w2) / (w1 + w2)) * 10) / 10;
  } else if (canvasCurrent !== null) {
    currentPct = canvasCurrent;
  } else if (breakdownPct !== null) {
    currentPct = breakdownPct;
  } else if (hasSyncedRk1) {
    currentPct = Math.round(r1 * 10) / 10;
  } else if (hasSyncedRk2) {
    currentPct = Math.round(r2 * 10) / 10;
  } else if (g.manualSaved) {
    currentPct = Math.round(effectiveTotal * 10) / 10;
  }

  return {
    scheme: '2rk',
    weights: { rk1: w1, rk2: w2, exam: wEx },
    hasRealData,
    rk1: r1,
    rk2: r2,
    exam: ex,
    admission,
    currentPct,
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

// ── Narxoz Flow 4.4 (#6): Калькулятор Retake в тенге (₸) ──
export function formatKzt(n) {
  return `${Math.round(Number(n) || 0).toLocaleString('ru-RU')} ₸`;
}

export function computeCourseRetakeRisk(course, score, creditPriceKzt = 35000) {
  const credits = Math.max(0, Number(course?.credits ?? 5));
  const price = Math.max(5000, Number(creditPriceKzt) || 35000);
  const fullCostKzt = credits * price;

  if (credits === 0) {
    return { credits: 0, fullCostKzt: 0, riskKzt: 0, level: 'passfail', requiredFinal: null, label: 'Зачёт (0 кр. · 0 ₸)' };
  }

  if (score.scheme === 'summative') {
    if (score.total < 50) {
      return {
        credits,
        fullCostKzt,
        riskKzt: fullCostKzt,
        level: 'high',
        requiredFinal: null,
        label: `Ниже 50% — риск Retake ~${formatKzt(fullCostKzt)}`,
      };
    }
    return { credits, fullCostKzt, riskKzt: 0, level: 'safe', requiredFinal: null, label: `Безопасно · 0 ₸ риска` };
  }

  const reqPass = score.targets?.pass;
  if (score.failedAdmission || reqPass === Infinity) {
    return {
      credits,
      fullCostKzt,
      riskKzt: fullCostKzt,
      level: 'high',
      requiredFinal: null,
      label: `Допуск < 50% — риск Retake ~${formatKzt(fullCostKzt)} (${credits} кр.)`,
    };
  }

  const need = Math.max(50, Math.min(100, Number(reqPass) || 50));
  if (score.failedExam || need > 50) {
    return {
      credits,
      fullCostKzt,
      riskKzt: fullCostKzt,
      level: 'warn',
      requiredFinal: need,
      label: `Сдай Final ≥ ${need}%, чтобы не платить ~${formatKzt(fullCostKzt)} за Retake`,
    };
  }

  return {
    credits,
    fullCostKzt,
    riskKzt: 0,
    level: 'safe',
    requiredFinal: 50,
    label: `Безопасно · 0 ₸ риска (порог Final ≥ 50%)`,
  };
}

export function computeSemesterRetakeSummary(metricsList = [], creditPriceKzt = 35000) {
  let totalRiskKzt = 0;
  let riskyCount = 0;
  let highRiskCount = 0;
  const rows = [];

  for (const m of metricsList) {
    const r = computeCourseRetakeRisk(m.course, m.score, creditPriceKzt);
    rows.push({ course: m.course, score: m.score, retake: r });
    if (r.riskKzt > 0) {
      totalRiskKzt += r.riskKzt;
      riskyCount++;
      if (r.level === 'high') highRiskCount++;
    }
  }
  return { totalRiskKzt, riskyCount, highRiskCount, rows, creditPriceKzt };
}

// ── Narxoz Flow 4.4 (#5): Детектор расхождений Canvas ↔ AIS DU ──
export function detectCanvasDuMismatches(metricsList = []) {
  const issues = [];
  for (const m of metricsList) {
    const g = m?.g || {};
    const course = m?.course || {};
    const cv = g.canvasSnap || {};
    const du = g.duSnap || {};
    let foundExact = false;

    const compare = (field, cvVal, duVal) => {
      if (typeof cvVal === 'number' && typeof duVal === 'number' && !Number.isNaN(cvVal) && !Number.isNaN(duVal)) {
        const diff = Math.round((cvVal - duVal) * 10) / 10;
        if (Math.abs(diff) > 2) {
          foundExact = true;
          issues.push({
            courseId: course.id,
            courseName: course.name || course.id,
            courseCode: course.code || '',
            teacherName: course.syncedTeacher || '',
            field,
            canvas: cvVal,
            du: duVal,
            diff,
          });
        }
      }
    };

    compare('ВСК-1', cv.rk1, du.rk1);
    compare('ВСК-2', cv.rk2, du.rk2);
    compare('Final', cv.exam, du.exam);

    // Запасная сверка для уже синхронизированных курсов без отдельных снимков
    if (!foundExact && typeof g.canvasCurrentScore === 'number' && !Number.isNaN(g.canvasCurrentScore)) {
      if (g.rk1Source === 'du' && typeof g.rk1 === 'number' && g.rk1 > 0 && g.rk2Source !== 'canvas') {
        const diff = Math.round((g.canvasCurrentScore - g.rk1) * 10) / 10;
        if (Math.abs(diff) >= 5) {
          issues.push({
            courseId: course.id,
            courseName: course.name || course.id,
            courseCode: course.code || '',
            teacherName: course.syncedTeacher || '',
            field: 'Текущий % / ВСК',
            canvas: Math.round(g.canvasCurrentScore * 10) / 10,
            du: Math.round(g.rk1 * 10) / 10,
            diff,
          });
        }
      }
    }
  }
  return issues;
}

export function buildAppealEmailText(issue, studentName = 'Студент') {
  const teacherLine = issue.teacherName ? `Уважаемый(ая) ${issue.teacherName}!` : 'Здравствуйте!';
  const diffAbs = Math.abs(issue.diff);
  const subject = `Уточнение балла (${issue.field}) — ${issue.courseName}`;
  const body = [
    teacherLine,
    '',
    `Обращаюсь к Вам по дисциплине «${issue.courseName}»${issue.courseCode ? ` (${issue.courseCode})` : ''}.`,
    `При сверке оценок заметил(а) расхождение по «${issue.field}»:`,
    `• В Canvas LMS: ${issue.canvas}%`,
    `• В AIS DU: ${issue.du}%`,
    `• Разница: ${issue.diff > 0 ? `+${diffAbs}% в пользу Canvas` : `${diffAbs}%`}`,
    '',
    'Подскажите, пожалуйста, все ли выполненные задания учтены при переносе в AIS DU? При необходимости готов(а) приложить скриншоты ведомости из Canvas.',
    '',
    `С уважением,`,
    studentName || 'Студент Narxoz University',
  ].join('\n');
  return { subject, body };
}
