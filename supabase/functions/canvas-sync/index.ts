// Supabase Edge Function: Живая синхронизация Narxoz Flow 3.0 с canvas.narxoz.kz
// Без внешних зависимостей — можно деплоить через CLI (`supabase functions deploy canvas-sync`)
// или вставить целиком в Supabase Dashboard -> Edge Functions -> New Function (`canvas-sync`).
//
// Поддерживает:
//   1) action: 'sync'       — полный REST API синк (курсы, ВСК-2/Экзамен, ДЗ со статусами, отзывы, модули/файлы)
//                             ИЛИ автообновление Calendar Feed (.ics URL)
//   2) action: 'status'     — проверка статуса сохранённой интеграции (без выдачи сырого токена!)
//   3) action: 'disconnect' — удаление сохранённого токена / URL

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const DEFAULT_CANVAS_BASE = 'https://canvas.narxoz.kz';
const ALMATY_OFFSET_MS = 5 * 60 * 60 * 1000; // Asia/Almaty = UTC+5 круглый год

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function validateCanvasOrigin(rawUrl: string): string {
  const clean = String(rawUrl || DEFAULT_CANVAS_BASE).trim().replace(/\/+$/, '');
  const u = new URL(clean);
  if (u.protocol !== 'https:') throw new Error('Разрешён только HTTPS-адрес Canvas');
  const host = u.hostname.toLowerCase();
  const allowed = host === 'canvas.narxoz.kz' || host.endsWith('.instructure.com');
  if (!allowed) throw new Error('Поддерживаются только canvas.narxoz.kz и *.instructure.com');
  return u.origin;
}

function validateIcsUrl(rawUrl: string): string {
  const clean = String(rawUrl || '').trim();
  const u = new URL(clean);
  if (u.protocol !== 'https:') throw new Error('Ссылка .ics должна начинаться с https://');
  const host = u.hostname.toLowerCase();
  const allowed = host === 'canvas.narxoz.kz' || host.endsWith('.instructure.com');
  if (!allowed) throw new Error('Ссылка календаря должна вести на canvas.narxoz.kz');
  if (!u.pathname.includes('.ics')) throw new Error('Укажи корректную ссылку Канала календаря (.ics)');
  return u.toString();
}

function toAlmatyDateParts(isoStr?: string | null): { date: string; time: string } {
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

function stripHtml(html?: string | null): string {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function classifyGroup(name: string, weight: number): 'rk1' | 'rk2' | 'exam' | 'other' {
  const s = String(name || '').toLowerCase();
  if (/вск[\s_-]*1|саб[\s_-]*1|аб[\s_-]*1|рк[\s_-]*1|аралық[\s_-]*бақылау[\s_-]*1|1[\s-]*(?:ші|й)?\s*аралық|midterm[\s_-]*(?:1|i\b)|mt[\s_-]*1|рубеж(?:ный|ка)?[\s_-]*1/.test(s)) return 'rk1';
  if (/вск[\s_-]*2|саб[\s_-]*2|аб[\s_-]*2|рк[\s_-]*2|аралық[\s_-]*бақылау[\s_-]*2|2[\s-]*(?:ші|й)?\s*аралық|midterm[\s_-]*(?:2|ii\b)|mt[\s_-]*2|рубеж(?:ный|ка)?[\s_-]*2/.test(s)) return 'rk2';
  if (/емтихан|экзамен|final|қорытынды|итогов|exam/.test(s) || weight === 40) return 'exam';
  return 'other';
}

function inferMaterialKind(item: Record<string, unknown>): string {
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

async function canvasGet(baseUrl: string, token: string, path: string) {
  const res = await fetch(`${baseUrl}/api/v1/${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });
  if (res.status === 401 || res.status === 403) {
    throw new Error('CANVAS_AUTH_FAILED');
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Canvas API ${res.status}: ${txt.slice(0, 140)}`);
  }
  return res.json();
}

// ── Помощники Supabase REST (используют собственный JWT пользователя под RLS!) ──
function getSupabaseEnv() {
  return {
    url: (Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, ''),
    anonKey: Deno.env.get('SUPABASE_ANON_KEY') || '',
  };
}

async function resolveAuthUser(req: Request): Promise<{ userId: string; userJwt: string } | null> {
  const { url, anonKey } = getSupabaseEnv();
  if (!url || !anonKey) return null;
  const authHeader = req.headers.get('Authorization') || '';
  const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!jwt || jwt === anonKey) return null;

  try {
    const res = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${jwt}` },
    });
    if (!res.ok) return null;
    const user = await res.json();
    if (!user?.id) return null;
    return { userId: String(user.id), userJwt: jwt };
  } catch {
    return null;
  }
}

async function loadSavedIntegration(auth: { userId: string; userJwt: string }) {
  const { url, anonKey } = getSupabaseEnv();
  if (!url || !anonKey) return null;
  const res = await fetch(`${url}/rest/v1/nf2_integrations?user_id=eq.${encodeURIComponent(auth.userId)}&select=*`, {
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${auth.userJwt}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) return null;
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) ? rows[0] || null : null;
}

async function saveIntegration(auth: { userId: string; userJwt: string }, patch: Record<string, unknown>) {
  const { url, anonKey } = getSupabaseEnv();
  if (!url || !anonKey) return false;
  const res = await fetch(`${url}/rest/v1/nf2_integrations`, {
    method: 'POST',
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${auth.userJwt}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates',
    },
    body: JSON.stringify({
      user_id: auth.userId,
      ...patch,
      updated_at: new Date().toISOString(),
    }),
  });
  return res.ok;
}

// ── Основная логика полного API-синка с canvas.narxoz.kz ──
async function syncCanvasViaApi(baseUrl: string, token: string) {
  const [profile, rawCourses] = await Promise.all([
    canvasGet(baseUrl, token, 'users/self/profile'),
    canvasGet(
      baseUrl,
      token,
      'courses?enrollment_state=active&include[]=total_scores&include[]=term&include[]=teachers&per_page=30'
    ),
  ]);

  const validCourses = (Array.isArray(rawCourses) ? rawCourses : []).filter(
    (c: Record<string, unknown>) => c && c.id && c.name && !c.access_restricted_by_date && c.workflow_state !== 'completed'
  );
  const nowMs = Date.now();
  const currentTermCourses = validCourses.filter((c: Record<string, unknown>) => {
    const term = c.term as Record<string, unknown> | undefined;
    const endAt = String(term?.end_at || c.end_at || '');
    if (!endAt) return true;
    const ms = Date.parse(endAt);
    return Number.isNaN(ms) || ms > nowMs - 30 * 86400000;
  });
  const activeCourses = currentTermCourses.length ? currentTermCourses : validCourses;

  const courses: Array<Record<string, unknown>> = [];
  const gradesByCourse: Record<string, Record<string, unknown>> = {};
  const gradeBreakdownByCourse: Record<string, Array<Record<string, unknown>>> = {};
  const tasks: Array<Record<string, unknown>> = [];
  const exams: Array<Record<string, unknown>> = [];
  const materialsByCourse: Record<string, Array<Record<string, unknown>>> = {};
  const recentFeedback: Array<Record<string, unknown>> = [];

  await Promise.all(
    activeCourses.map(async (c: Record<string, unknown>) => {
      const courseId = String(c.id);
      const courseCode = String(c.course_code || '').replace(/^20\d{4}:/, '').trim();
      const courseName = String(c.name || '').trim();
      const termName = String((c.term as Record<string, unknown> | undefined)?.name || 'Осень 2026-2027');
      const teachersList = Array.isArray(c.teachers) ? (c.teachers as Array<Record<string, unknown>>) : [];
      const teacherName = String(teachersList[0]?.display_name || '');

      const enrollments = Array.isArray(c.enrollments) ? (c.enrollments as Array<Record<string, unknown>>) : [];
      const studentEnr = enrollments.find((e) => String(e.type || '').includes('student')) || enrollments[0] || {};
      const canvasCurrentScore = typeof studentEnr.computed_current_score === 'number'
        ? studentEnr.computed_current_score
        : (typeof studentEnr.computed_final_score === 'number' ? studentEnr.computed_final_score : null);

      courses.push({
        canvasId: courseId,
        code: courseCode,
        name: courseName,
        term: termName,
        teacherName,
        canvasCurrentScore,
      });

      const [groupsRes, modulesRes, filesRes] = await Promise.all([
        canvasGet(
          baseUrl,
          token,
          `courses/${courseId}/assignment_groups?include[]=assignments&include[]=submission&override_assignment_dates=true&per_page=50`
        ).catch(() => []),
        canvasGet(
          baseUrl,
          token,
          `courses/${courseId}/modules?include[]=items&per_page=40`
        ).catch(() => []),
        canvasGet(
          baseUrl,
          token,
          `courses/${courseId}/files?per_page=100`
        ).catch(() => []),
      ]);

      const courseGradeObj: Record<string, unknown> = {
        canvasCurrentScore,
        rk1: null,
        rk2: null,
        exam: null,
        weights: {} as Record<string, number>,
      };
      const breakdown: Array<Record<string, unknown>> = [];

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
          const sub = (a.submission || {}) as Record<string, unknown>;
          const wf = String(sub.workflow_state || 'unsubmitted');
          const hasScore = typeof sub.score === 'number' && !Number.isNaN(sub.score);
          const scoreVal = hasScore ? Number(sub.score) : null;
          const isGraded = wf === 'graded' || (hasScore && wf !== 'unsubmitted');
          const isSubmitted = wf === 'submitted' || wf === 'pending_review' || isGraded;
          const isMissing = Boolean(sub.missing);

          if (isGraded && hasScore && pts > 0 && !a.omit_from_final_grade) {
            earned += scoreVal as number;
            possible += pts;
            gradedCount++;
          }

          const { date: dueDate, time: dueTime } = toAlmatyDateParts(a.due_at);
          const comments = Array.isArray(sub.submission_comments) ? sub.submission_comments : [];
          const lastComment = comments.length
            ? String((comments[comments.length - 1] as Record<string, unknown>)?.comment || '').trim()
            : '';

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

          // Добавляем в общий список задач, если есть дедлайн ИЛИ задание не сдано / оценено недавно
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

          // Если это экзамен с датой — добавляем в расписание экзаменов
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

          // Последние оценки / отзывы преподавателей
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
          const wObj = courseGradeObj.weights as Record<string, number>;
          if (bucket === 'rk1') wObj.rk1 = grpWeight;
          else if (bucket === 'rk2') wObj.rk2 = grpWeight;
          else if (bucket === 'exam') wObj.exam = grpWeight;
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

      // Прямые ссылки на скачивание файлов с Canvas CDN (без хранения файлов у нас!)
      const fileMap = new Map<string, { id: string; title: string; downloadUrl: string; size: number }>();
      for (const f of Array.isArray(filesRes) ? filesRes : []) {
        if (!f || !f.id) continue;
        fileMap.set(String(f.id), {
          id: String(f.id),
          title: String(f.display_name || f.filename || 'Файл').trim(),
          downloadUrl: String(f.url || ''),
          size: Number(f.size) || 0,
        });
      }

      const mats: Array<Record<string, unknown>> = [];
      const seenFileIds = new Set<string>();
      for (const mod of Array.isArray(modulesRes) ? modulesRes : []) {
        const modName = String(mod.name || 'Модуль').trim();
        const items = Array.isArray(mod.items) ? mod.items : [];
        for (const it of items) {
          if (!it || it.type === 'SubHeader') continue;
          const fMeta = it.type === 'File' && it.content_id ? fileMap.get(String(it.content_id)) : null;
          if (fMeta) seenFileIds.add(fMeta.id);
          const url = String(it.external_url || it.html_url || fMeta?.downloadUrl || '');
          mats.push({
            id: `cv-mod-${it.id}`,
            module: modName,
            title: String(it.title || fMeta?.title || 'Материал').trim(),
            kind: inferMaterialKind(it),
            type: String(it.type || ''),
            url,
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || 'sync');
    const auth = await resolveAuthUser(req);

    // 1) Проверка статуса сохранённой интеграции
    if (action === 'status') {
      if (!auth) return json({ ok: true, connected: false, mode: null });
      const saved = await loadSavedIntegration(auth);
      if (!saved) return json({ ok: true, connected: false, mode: null });
      const hasToken = Boolean(saved.canvas_token && String(saved.canvas_token).trim().length > 10);
      const hasIcs = Boolean(saved.canvas_ics_url && String(saved.canvas_ics_url).trim().length > 10);
      return json({
        ok: true,
        connected: hasToken || hasIcs,
        mode: hasToken ? 'api' : hasIcs ? 'ics' : null,
        canvasUserName: saved.canvas_user_name || '',
        lastSync: saved.canvas_last_sync || null,
        lastError: saved.canvas_last_error || '',
        summary: saved.canvas_summary || {},
      });
    }

    // 2) Отключение Canvas
    if (action === 'disconnect') {
      if (auth) {
        await saveIntegration(auth, {
          canvas_token: '',
          canvas_ics_url: '',
          canvas_user_name: '',
          canvas_last_error: '',
          canvas_summary: {},
        });
      }
      return json({ ok: true, disconnected: true });
    }

    // 3) Синхронизация (API Token или Calendar Feed .ics URL)
    let baseUrl = validateCanvasOrigin(body.canvasBaseUrl || DEFAULT_CANVAS_BASE);
    let token = String(body.canvasToken || '').trim();
    let icsUrl = String(body.canvasIcsUrl || '').trim();
    const shouldSave = body.save !== false;

    if (!token && !icsUrl && auth) {
      const saved = await loadSavedIntegration(auth);
      if (saved) {
        if (saved.canvas_base_url) baseUrl = validateCanvasOrigin(saved.canvas_base_url);
        token = String(saved.canvas_token || '').trim();
        icsUrl = String(saved.canvas_ics_url || '').trim();
      }
    }

    if (!token && !icsUrl) {
      return json({ error: 'NO_CANVAS_CREDENTIALS', message: 'Укажи токен Canvas или ссылку .ics календаря' }, 400);
    }

    const syncedAt = new Date().toISOString();

    if (token) {
      try {
        const data = await syncCanvasViaApi(baseUrl, token);
        if (auth && shouldSave) {
          await saveIntegration(auth, {
            canvas_base_url: baseUrl,
            canvas_token: token,
            canvas_ics_url: data.profile.icsUrl || icsUrl || '',
            canvas_user_name: data.profile.name || '',
            canvas_last_sync: syncedAt,
            canvas_last_error: '',
            canvas_summary: data.summary,
          });
        }
        return json({ ok: true, mode: 'api', syncedAt, savedToCloud: Boolean(auth && shouldSave), ...data });
      } catch (err) {
        const msg = (err as Error)?.message === 'CANVAS_AUTH_FAILED'
          ? 'Токен Canvas недействителен или отозван — создай новый в Настройках Canvas.'
          : String((err as Error)?.message || err);
        if (auth) {
          await saveIntegration(auth, { canvas_last_error: msg }).catch(() => {});
        }
        return json({ error: msg }, 401);
      }
    }

    // Режим Calendar Feed (.ics URL)
    const validIcs = validateIcsUrl(icsUrl);
    const icsRes = await fetch(validIcs, { headers: { Accept: 'text/calendar,text/plain,*/*' } });
    if (!icsRes.ok) {
      return json({ error: `Не удалось скачать .ics с Canvas (HTTP ${icsRes.status})` }, 502);
    }
    const icsText = await icsRes.text();
    if (!icsText.includes('BEGIN:VCALENDAR')) {
      return json({ error: 'Ответ сервера не похож на календарь .ics — проверь ссылку Канала календаря' }, 400);
    }
    if (auth && shouldSave) {
      await saveIntegration(auth, {
        canvas_base_url: baseUrl,
        canvas_ics_url: validIcs,
        canvas_last_sync: syncedAt,
        canvas_last_error: '',
        canvas_summary: { mode: 'ics' },
      });
    }
    return json({ ok: true, mode: 'ics', syncedAt, savedToCloud: Boolean(auth && shouldSave), icsText });
  } catch (err) {
    return json({ error: String((err as Error)?.message || err) }, 400);
  }
});
