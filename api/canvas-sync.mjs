// Vercel Serverless Function: /api/canvas-sync
// Позволяет деплоить Narxoz Flow 4.1 на Vercel с мгновенным живым синком canvas.narxoz.kz!
const DEFAULT_CANVAS_BASE = 'https://canvas.narxoz.kz';
const ALMATY_OFFSET_MS = 5 * 60 * 60 * 1000;

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'authorization, x-client-info, apikey, content-type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
}

function validateCanvasOrigin(rawUrl) {
  const clean = String(rawUrl || DEFAULT_CANVAS_BASE).trim().replace(/\/+$/, '');
  const u = new URL(clean);
  if (u.protocol !== 'https:') throw new Error('Разрешён только HTTPS-адрес Canvas');
  const host = u.hostname.toLowerCase();
  if (host !== 'canvas.narxoz.kz' && !host.endsWith('.instructure.com')) {
    throw new Error('Поддерживаются только canvas.narxoz.kz и *.instructure.com');
  }
  return u.origin;
}

function validateIcsUrl(rawUrl) {
  const clean = String(rawUrl || '').trim();
  const u = new URL(clean);
  if (u.protocol !== 'https:') throw new Error('Ссылка .ics должна начинаться с https://');
  const host = u.hostname.toLowerCase();
  if (host !== 'canvas.narxoz.kz' && !host.endsWith('.instructure.com')) {
    throw new Error('Ссылка календаря должна вести на canvas.narxoz.kz');
  }
  if (!u.pathname.includes('.ics')) throw new Error('Укажи корректную ссылку Канала календаря (.ics)');
  return u.toString();
}

function toAlmatyDateParts(isoStr) {
  if (!isoStr) return { date: '', time: '' };
  const ms = Date.parse(isoStr);
  if (Number.isNaN(ms)) return { date: '', time: '' };
  const d = new Date(ms + ALMATY_OFFSET_MS);
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return { date: `${y}-${mo}-${da}`, time: `${hh}:${mm}` };
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function classifyGroup(name, weight) {
  const s = String(name || '').toLowerCase();
  if (/вск[\s_-]*1|саб[\s_-]*1|аб[\s_-]*1|рк[\s_-]*1|аралық[\s_-]*бақылау[\s_-]*1|1[\s-]*(?:ші|й)?\s*аралық|midterm[\s_-]*(?:1|i\b)|mt[\s_-]*1|рубеж(?:ный|ка)?[\s_-]*1/.test(s)) return 'rk1';
  if (/вск[\s_-]*2|саб[\s_-]*2|аб[\s_-]*2|рк[\s_-]*2|аралық[\s_-]*бақылау[\s_-]*2|2[\s-]*(?:ші|й)?\s*аралық|midterm[\s_-]*(?:2|ii\b)|mt[\s_-]*2|рубеж(?:ный|ка)?[\s_-]*2/.test(s)) return 'rk2';
  if (/емтихан|экзамен|final|қорытынды|итогов|exam/.test(s) || weight === 40) return 'exam';
  return 'other';
}

function inferMaterialKind(item) {
  const type = String(item.type || '');
  const title = String(item.title || '');
  const extUrl = String(item.external_url || '');
  if (/notion\.(so|site)/i.test(extUrl)) return 'Notion';
  if (/\.pptx?($|\?)/i.test(title) || /\.pptx?($|\?)/i.test(extUrl)) return 'PPTX';
  if (/\.pdf($|\?)/i.test(title) || /\.pdf($|\?)/i.test(extUrl)) return 'PDF';
  if (/\.docx?($|\?)/i.test(title) || /\.docx?($|\?)/i.test(extUrl)) return 'DOCX';
  if (type === 'File') return 'Файл';
  if (type === 'ExternalUrl') return 'Ссылка';
  if (type === 'Page') return 'Страница';
  if (type === 'Assignment') return 'Задание';
  if (type === 'Quiz') return 'Тест';
  return 'Материал';
}

async function canvasGet(baseUrl, token, apiPath) {
  const res = await fetch(`${baseUrl}/api/v1/${apiPath}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  if (res.status === 401 || res.status === 403) throw new Error('CANVAS_AUTH_FAILED');
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Canvas API ${res.status}: ${txt.slice(0, 140)}`);
  }
  return res.json();
}

async function syncCanvasViaApi(baseUrl, token) {
  const [profile, rawCourses] = await Promise.all([
    canvasGet(baseUrl, token, 'users/self/profile'),
    canvasGet(baseUrl, token, 'courses?enrollment_state=active&include[]=total_scores&include[]=term&include[]=teachers&per_page=30'),
  ]);

  const validCourses = (Array.isArray(rawCourses) ? rawCourses : []).filter(
    (c) => c && c.id && c.name && !c.access_restricted_by_date && c.workflow_state !== 'completed'
  );
  // Для 2–4 курсов отсеиваем старые уже закончившиеся семестры (> 30 дней назад), если есть актуальные курсы
  const nowMs = Date.now();
  const currentTermCourses = validCourses.filter((c) => {
    const endAt = c.term?.end_at || c.end_at;
    if (!endAt) return true;
    const ms = Date.parse(endAt);
    return Number.isNaN(ms) || ms > nowMs - 30 * 86400000;
  });
  const activeCourses = currentTermCourses.length ? currentTermCourses : validCourses;

  const courses = [];
  const gradesByCourse = {};
  const gradeBreakdownByCourse = {};
  const tasks = [];
  const exams = [];
  const materialsByCourse = {};
  const recentFeedback = [];

  await Promise.all(
    activeCourses.map(async (c) => {
      const courseId = String(c.id);
      const courseCode = String(c.course_code || '').replace(/^20\d{4}:/, '').trim();
      const courseName = String(c.name || '').trim();
      const termName = String(c.term?.name || 'Осень 2026-2027');
      const teacherName = String((Array.isArray(c.teachers) ? c.teachers[0]?.display_name : '') || '');
      const enrollments = Array.isArray(c.enrollments) ? c.enrollments : [];
      const studentEnr = enrollments.find((e) => String(e.type || '').includes('student')) || enrollments[0] || {};
      const canvasCurrentScore = typeof studentEnr.computed_current_score === 'number'
        ? studentEnr.computed_current_score
        : (typeof studentEnr.computed_final_score === 'number' ? studentEnr.computed_final_score : null);

      courses.push({ canvasId: courseId, code: courseCode, name: courseName, term: termName, teacherName, canvasCurrentScore });

      const [groupsRes, modulesRes, filesRes] = await Promise.all([
        canvasGet(baseUrl, token, `courses/${courseId}/assignment_groups?include[]=assignments&include[]=submission&override_assignment_dates=true&per_page=50`).catch(() => []),
        canvasGet(baseUrl, token, `courses/${courseId}/modules?include[]=items&per_page=40`).catch(() => []),
        canvasGet(baseUrl, token, `courses/${courseId}/files?per_page=100`).catch(() => []),
      ]);

      const courseGradeObj = { canvasCurrentScore, rk1: null, rk2: null, exam: null, weights: {} };
      const breakdown = [];

      for (const grp of Array.isArray(groupsRes) ? groupsRes : []) {
        const grpName = String(grp.name || '');
        const grpWeight = Number(grp.group_weight) || 0;
        const bucket = classifyGroup(grpName, grpWeight);
        const asgs = Array.isArray(grp.assignments) ? grp.assignments : [];

        let earned = 0;
        let possible = 0;
        let gradedCount = 0;

        for (const a of asgs) {
          if (!a || !a.published) continue;
          const pts = Number(a.points_possible) || 0;
          const sub = a.submission || {};
          const wf = String(sub.workflow_state || 'unsubmitted');
          const hasScore = typeof sub.score === 'number' && !Number.isNaN(sub.score);
          const scoreVal = hasScore ? Number(sub.score) : null;
          const isGraded = wf === 'graded' || (hasScore && wf !== 'unsubmitted');
          const isSubmitted = wf === 'submitted' || wf === 'pending_review' || isGraded;
          const isMissing = Boolean(sub.missing);

          if (isGraded && hasScore && pts > 0 && !a.omit_from_final_grade) {
            earned += scoreVal;
            possible += pts;
            gradedCount++;
          }

          const { date: dueDate, time: dueTime } = toAlmatyDateParts(a.due_at);
          const comments = Array.isArray(sub.submission_comments) ? sub.submission_comments : [];
          const lastComment = comments.length ? String(comments[comments.length - 1]?.comment || '').trim() : '';
          const title = String(a.name || '').trim();
          const submissionState = isGraded ? 'graded' : isSubmitted ? 'submitted' : isMissing ? 'missing' : 'pending';

          breakdown.push({
            id: `cv-asg-${a.id}`,
            title,
            groupName: grpName,
            groupWeight: grpWeight,
            bucket,
            score: scoreVal,
            maxScore: pts,
            due: dueDate,
            dueTime,
            state: submissionState,
            comment: lastComment,
            htmlUrl: String(a.html_url || ''),
          });

          const descPreview = stripHtml(a.description).slice(0, 140);
          const noteParts = [
            grpName ? `${grpName}${grpWeight ? ` (${grpWeight}%)` : ''}` : '',
            pts ? `Макс: ${pts} б.` : '',
            dueTime ? `до ${dueTime}` : '',
            lastComment ? `Отзыв: ${lastComment.slice(0, 80)}` : descPreview.slice(0, 90),
          ].filter(Boolean);

          tasks.push({
            id: `cv-asg-${a.id}`,
            canvasCourseId: courseId,
            courseCode,
            courseName,
            title,
            note: noteParts.join(' · '),
            due: dueDate,
            dueTime,
            priority: bucket === 'exam' || isMissing || /midterm|рк|final|exam|емтихан|саб|вск|quiz|kuis/i.test(title) ? 'high' : 'med',
            score: scoreVal,
            maxScore: pts,
            submissionState,
            autoDone: isSubmitted,
            groupName: grpName,
            groupWeight: grpWeight,
            htmlUrl: String(a.html_url || ''),
            teacherComment: lastComment,
            source: 'canvas',
          });

          if ((bucket === 'exam' || /қорытынды|емтихан|final\s*exam|экзамен/i.test(title)) && dueDate) {
            exams.push({
              id: `cv-exam-${a.id}`,
              canvasCourseId: courseId,
              courseCode,
              courseName,
              title,
              date: dueDate,
              time: dueTime,
              room: 'Canvas LMS',
              htmlUrl: String(a.html_url || ''),
              source: 'Canvas',
            });
          }

          if (isGraded && hasScore) {
            recentFeedback.push({
              id: `cv-fb-${a.id}`,
              canvasCourseId: courseId,
              courseCode,
              courseName,
              title,
              score: scoreVal,
              maxScore: pts || 100,
              comment: lastComment,
              at: String(sub.graded_at || sub.submitted_at || a.due_at || ''),
              htmlUrl: String(a.html_url || ''),
              source: 'Canvas',
            });
          }
        }

        if (grpWeight > 0) {
          if (bucket === 'rk1') courseGradeObj.weights.rk1 = grpWeight;
          else if (bucket === 'rk2') courseGradeObj.weights.rk2 = grpWeight;
          else if (bucket === 'exam') courseGradeObj.weights.exam = grpWeight;
        }
        if (gradedCount > 0 && possible > 0) {
          const pct = Math.round((earned / possible) * 1000) / 10;
          if (bucket === 'rk1') courseGradeObj.rk1 = pct;
          else if (bucket === 'rk2') courseGradeObj.rk2 = pct;
          else if (bucket === 'exam') courseGradeObj.exam = pct;
        }
      }

      gradesByCourse[courseId] = courseGradeObj;
      gradeBreakdownByCourse[courseId] = breakdown;

      // Прямые ссылки на скачивание файлов с серверов Canvas (без хранения файлов у нас!)
      const fileMap = new Map();
      for (const f of Array.isArray(filesRes) ? filesRes : []) {
        if (!f || !f.id) continue;
        fileMap.set(String(f.id), {
          id: String(f.id),
          title: String(f.display_name || f.filename || 'Файл').trim(),
          downloadUrl: String(f.url || ''),
          size: Number(f.size) || 0,
        });
      }

      const mats = [];
      const seenFileIds = new Set();
      for (const mod of Array.isArray(modulesRes) ? modulesRes : []) {
        const modName = String(mod.name || 'Модуль').trim();
        for (const it of Array.isArray(mod.items) ? mod.items : []) {
          if (!it || it.type === 'SubHeader') continue;
          const fMeta = it.type === 'File' && it.content_id ? fileMap.get(String(it.content_id)) : null;
          if (fMeta) seenFileIds.add(fMeta.id);
          mats.push({
            id: `cv-mod-${it.id}`,
            module: modName,
            title: String(it.title || fMeta?.title || 'Материал').trim(),
            kind: inferMaterialKind(it),
            type: String(it.type || ''),
            url: String(it.external_url || it.html_url || fMeta?.downloadUrl || ''),
            downloadUrl: fMeta?.downloadUrl || '',
            size: fMeta?.size || 0,
          });
        }
      }
      for (const f of fileMap.values()) {
        if (seenFileIds.has(f.id)) continue;
        mats.push({
          id: `cv-file-${f.id}`,
          module: 'Файлы курса',
          title: f.title,
          kind: inferMaterialKind({ type: 'File', title: f.title, external_url: f.downloadUrl }),
          type: 'File',
          url: f.downloadUrl,
          downloadUrl: f.downloadUrl,
          size: f.size,
        });
      }
      materialsByCourse[courseId] = mats;
    })
  );

  recentFeedback.sort((a, b) => Date.parse(String(b.at || 0)) - Date.parse(String(a.at || 0)));

  return {
    profile: {
      id: String(profile?.id || ''),
      name: String(profile?.name || ''),
      email: String(profile?.primary_email || profile?.login_id || ''),
      icsUrl: String(profile?.calendar?.ics || ''),
    },
    courses,
    gradesByCourse,
    gradeBreakdownByCourse,
    tasks,
    exams,
    materialsByCourse,
    recentFeedback: recentFeedback.slice(0, 12),
    summary: {
      coursesCount: courses.length,
      tasksCount: tasks.length,
      examsCount: exams.length,
      materialsCount: Object.values(materialsByCourse).reduce((acc, arr) => acc + arr.length, 0),
    },
  };
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(200).json({ ok: true });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const action = String(body.action || 'sync');
    if (action === 'disconnect') return res.status(200).json({ ok: true, disconnected: true });
    if (action === 'status') return res.status(200).json({ ok: true, connected: false, mode: null });

    const baseUrl = validateCanvasOrigin(body.canvasBaseUrl || DEFAULT_CANVAS_BASE);
    const token = String(body.canvasToken || '').trim();
    const icsUrl = String(body.canvasIcsUrl || '').trim();
    const syncedAt = new Date().toISOString();

    if (token) {
      try {
        const data = await syncCanvasViaApi(baseUrl, token);
        return res.status(200).json({ ok: true, mode: 'api', syncedAt, savedToCloud: false, ...data });
      } catch (err) {
        const msg = err?.message === 'CANVAS_AUTH_FAILED'
          ? 'Токен Canvas недействителен или отозван — создай новый в Настройках Canvas.'
          : String(err?.message || err);
        return res.status(401).json({ error: msg });
      }
    }

    if (icsUrl) {
      const validIcs = validateIcsUrl(icsUrl);
      const icsRes = await fetch(validIcs, { headers: { Accept: 'text/calendar,text/plain,*/*' } });
      if (!icsRes.ok) return res.status(502).json({ error: `Не удалось скачать .ics (HTTP ${icsRes.status})` });
      const icsText = await icsRes.text();
      if (!icsText.includes('BEGIN:VCALENDAR')) return res.status(400).json({ error: 'Ответ сервера не похож на .ics' });
      return res.status(200).json({ ok: true, mode: 'ics', syncedAt, savedToCloud: false, icsText });
    }

    return res.status(400).json({ error: 'NO_CANVAS_CREDENTIALS', message: 'Укажи токен Canvas или ссылку .ics' });
  } catch (err) {
    return res.status(400).json({ error: String(err?.message || err) });
  }
}
