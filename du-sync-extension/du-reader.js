// Скрипт чтения AIS DU (выполняется ТОЛЬКО по клику пользователя в его уже открытой вкладке du.narxoz.kz)
// Строго read-only GET запросы к официальным внутренним эндпоинтам Angular SPA DU.
window.__NF_READ_DU__ = async function readDuData() {
  const origin = window.location.origin;

  // 1. Определяем Bearer JWT из localStorage/sessionStorage (если Angular его использует) + всегда шлём cookies
  function findJwtToken() {
    const stores = [window.localStorage, window.sessionStorage];
    const jwtRe = /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
    const scanVal = (val) => {
      if (!val || typeof val !== 'string') return '';
      const trimmed = val.trim().replace(/^Bearer\s+/i, '');
      if (jwtRe.test(trimmed)) return trimmed;
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          const obj = JSON.parse(trimmed);
          const stack = [obj];
          while (stack.length) {
            const cur = stack.pop();
            if (!cur || typeof cur !== 'object') continue;
            for (const v of Object.values(cur)) {
              if (typeof v === 'string' && jwtRe.test(v.replace(/^Bearer\s+/i, ''))) {
                return v.replace(/^Bearer\s+/i, '');
              }
              if (v && typeof v === 'object') stack.push(v);
            }
          }
        } catch {}
      }
      return '';
    };

    for (const st of stores) {
      try {
        for (let i = 0; i < st.length; i++) {
          const k = st.key(i);
          if (!k) continue;
          const found = scanVal(st.getItem(k));
          if (found) return found;
        }
      } catch {}
    }
    return '';
  }

  const jwt = findJwtToken();
  const headers = { Accept: 'application/json' };
  if (jwt) headers.Authorization = `Bearer ${jwt}`;

  async function apiGet(path) {
    const res = await fetch(`${origin}${path}`, { headers, credentials: 'include' });
    if (!res.ok) return null;
    return res.json().catch(() => null);
  }

  function pickText(obj, keys) {
    if (!obj || typeof obj !== 'object') return '';
    for (const k of keys) {
      const v = obj[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
      if (v && typeof v === 'object') {
        const nested = v.ru || v.kk || v.en || v.nameRu || v.nameKz || v.name || v.fullName || v.title;
        if (typeof nested === 'string' && nested.trim()) return nested.trim();
      }
    }
    return '';
  }

  function toNum(v) {
    if (typeof v === 'number' && !Number.isNaN(v)) return v;
    if (typeof v === 'string') {
      const cleaned = v.replace(',', '.').replace(/[^\d.-]/g, '');
      const n = Number(cleaned);
      if (cleaned !== '' && !Number.isNaN(n)) return n;
    }
    return null;
  }

  function extractArray(data) {
    if (Array.isArray(data)) return data;
    if (!data || typeof data !== 'object') return [];
    for (const k of ['content', 'items', 'data', 'rows', 'list', 'results', 'sessions', 'events']) {
      if (Array.isArray(data[k])) return data[k];
    }
    return [];
  }

  function normalizeDay(rawDay) {
    if (typeof rawDay === 'number') {
      if (rawDay >= 1 && rawDay <= 6) return rawDay;
      if (rawDay === 0) return 1;
    }
    const s = String(rawDay || '').toLowerCase();
    if (/mon|пн|понед|дс|дүйс/.test(s)) return 1;
    if (/tue|вт|втор|сс|сейс/.test(s)) return 2;
    if (/wed|ср|сред|сәрс/.test(s)) return 3;
    if (/thu|чт|четв|бс|бейс/.test(s)) return 4;
    if (/fri|пт|пятн|жм|жұма/.test(s)) return 5;
    if (/sat|сб|субб|сенб/.test(s)) return 6;
    const dt = Date.parse(String(rawDay || ''));
    if (!Number.isNaN(dt)) {
      const d = new Date(dt).getDay();
      return d === 0 ? 1 : d;
    }
    return 1;
  }

  function fmtTime(val) {
    const m = String(val || '').match(/(\d{1,2}):(\d{2})/);
    return m ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
  }

  // 2. Потоки студента
  const streamsRes = await apiGet('/api/academic-streams/my/paged?page=0&size=30');
  const rawStreams = extractArray(streamsRes);
  if (!rawStreams.length) {
    return {
      ok: false,
      error: 'Не удалось получить потоки с du.narxoz.kz. Убедись, что ты вошёл в аккаунт DU и закрыл всплывающую анкету («Позже»).',
    };
  }

  const courses = [];
  const grades = [];
  const attendance = [];
  const schedule = [];
  const seenLessonKeys = new Set();

  await Promise.all(
    rawStreams.map(async (st) => {
      const streamId = String(st.id || st.academicStreamId || '');
      if (!streamId) return;

      const code = pickText(st, ['code', 'streamCode', 'name', 'cipher']) || '';
      const courseName = pickText(st, ['disciplineName', 'discipline', 'subjectName', 'courseName', 'title'])
        || pickText(st.discipline, ['nameRu', 'name', 'title'])
        || code;
      const teacherName = pickText(st, ['teacherFullName', 'teacherName', 'lecturerName', 'teacher'])
        || pickText(st.teacher, ['fullName', 'name'])
        || '';
      const credits = toNum(st.credits ?? st.creditCount ?? st.discipline?.credits) || 5;

      courses.push({ streamId, code, name: courseName, teacherName, credits });

      // Параллельно тянем сессии оценок, посещаемость и расписание потока
      const [sessionsRes, attSumRes, attOverRes, schedRes] = await Promise.all([
        apiGet(`/api/academic-streams/${streamId}/sessions`),
        apiGet(`/api/academic-streams/${streamId}/attendance/summary/me`),
        apiGet(`/api/academic-streams/${streamId}/attendance/overview/me`),
        apiGet(`/api/academic-streams/${streamId}/schedule`),
      ]);

      // --- ОЦЕНКИ (ВСК1 / ВСК2 / Экзамен) ---
      const sessionsList = extractArray(sessionsRes);
      let rk1 = null;
      let rk2 = null;
      let exam = null;

      const inspectGradeTree = (node, hintName = '') => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          node.forEach((x) => inspectGradeTree(x, hintName));
          return;
        }
        const label = `${hintName} ${pickText(node, ['name', 'title', 'categoryName', 'gradeCategoryName', 'sessionType', 'type'])}`.toLowerCase();
        const val = toNum(node.grade ?? node.score ?? node.finalGrade ?? node.totalGrade ?? node.value ?? node.percent ?? node.percentage);
        if (val !== null && val >= 0 && val <= 100) {
          if (/вск[\s_-]*1|рк[\s_-]*1|midterm[\s_-]*1|контроль\s*1/.test(label) && rk1 === null) rk1 = val;
          else if (/вск[\s_-]*2|рк[\s_-]*2|midterm[\s_-]*2|контроль\s*2/.test(label) && rk2 === null) rk2 = val;
          else if (/экзамен|емтихан|final|exam/.test(label) && exam === null) exam = val;
        }
        for (const k of ['categories', 'children', 'items', 'grades', 'sessionGrades', 'gradeItems', 'subCategories']) {
          if (node[k]) inspectGradeTree(node[k], label);
        }
      };

      await Promise.all(
        sessionsList.map(async (sess) => {
          const sid = sess?.id || sess?.sessionId;
          const sHint = pickText(sess, ['name', 'title', 'type', 'sessionType']);
          inspectGradeTree(sess, sHint);
          if (sid) {
            const sg = await apiGet(`/api/sessions/${sid}/session-grades/my`);
            if (sg) inspectGradeTree(sg, sHint);
          }
        })
      );

      if (rk1 !== null || rk2 !== null || exam !== null) {
        grades.push({ streamId, code, courseName, rk1, rk2, exam, credits });
      }

      // --- ПОСЕЩАЕМОСТЬ (summary + overview п/нб/—) ---
      let attended = null;
      let total = null;
      let pct = null;
      const attSessions = [];

      if (attSumRes && typeof attSumRes === 'object') {
        attended = toNum(attSumRes.attendedCount ?? attSumRes.presentCount ?? attSumRes.attended ?? attSumRes.visitedCount);
        total = toNum(attSumRes.totalCount ?? attSumRes.lessonsCount ?? attSumRes.total ?? attSumRes.allCount);
        pct = toNum(attSumRes.attendancePercentage ?? attSumRes.percentage ?? attSumRes.percent ?? attSumRes.rate);
      }

      if (attOverRes && typeof attOverRes === 'object') {
        const rawList = extractArray(attOverRes.lessons || attOverRes.sessions || attOverRes.records || attOverRes.attendances || attOverRes);
        for (const r of rawList) {
          if (!r || typeof r !== 'object') continue;
          const rawStatus = String(r.status || r.attendanceStatus || r.mark || r.state || '').toUpperCase();
          let status = '—';
          if (/PRESENT|ATTENDED|П$|TRUE|^1$/.test(rawStatus)) status = 'п';
          else if (/ABSENT|MISSED|НБ|FALSE|^0$/.test(rawStatus)) status = 'нб';
          const dateStr = String(r.date || r.lessonDate || r.startDate || r.start || '').slice(0, 10);
          const timeStr = fmtTime(r.startTime || r.time || r.start);
          const roomStr = pickText(r, ['room', 'cabinet', 'auditorium', 'location']);
          if (dateStr || rawStatus) {
            attSessions.push({ date: dateStr, time: timeStr, room: roomStr, status });
          }
        }
        if (attended === null && attSessions.length) {
          const marked = attSessions.filter((x) => x.status !== '—');
          attended = marked.filter((x) => x.status === 'п').length;
          total = marked.length || attSessions.length;
        }
      }

      if (attended !== null || total !== null || pct !== null) {
        attendance.push({
          streamId,
          code,
          courseName,
          attended: attended ?? 0,
          total: total ?? 0,
          pct: pct !== null ? pct : (total ? Math.round((attended / total) * 1000) / 10 : 100),
          sessions: attSessions.slice(-40),
        });
      }

      // --- РАСПИСАНИЕ ПОТОКА ---
      const schedList = extractArray(schedRes);
      for (const l of schedList) {
        if (!l || typeof l !== 'object') continue;
        const day = normalizeDay(l.dayOfWeek ?? l.weekDay ?? l.day ?? l.startDate ?? l.date);
        const start = fmtTime(l.startTime || l.start || l.timeFrom);
        const end = fmtTime(l.endTime || l.end || l.timeTo);
        if (!start) continue;
        const room = pickText(l, ['room', 'cabinet', 'auditorium', 'location', 'classroom']) || 'Главный корпус';
        const type = pickText(l, ['lessonType', 'type', 'classType']) || 'Пара';
        const key = `${day}|${start}|${code}`;
        if (seenLessonKeys.has(key)) continue;
        seenLessonKeys.add(key);
        schedule.push({
          day,
          start,
          end: end || start,
          code,
          courseName,
          subjectName: courseName,
          room: room.replace(/^Главный учебный корпус,?\s*/i, '').trim() || room,
          teacherName: pickText(l, ['teacherFullName', 'teacherName']) || teacherName,
          type,
        });
      }
    })
  );

  // 3. Экзамены и уведомления DU
  const [examsRes, notifRes] = await Promise.all([
    apiGet('/api/exam-plans/exams/my'),
    apiGet('/api/notifications/me/filter?size=20&sort=createdAt&type=PUSH&excludeAttendanceDebt=true'),
  ]);

  const exams = extractArray(examsRes).map((ex, i) => ({
    id: `du-ex-${ex.id || i}`,
    code: pickText(ex, ['streamCode', 'code']),
    courseName: pickText(ex, ['disciplineName', 'subjectName', 'courseName', 'title']),
    title: pickText(ex, ['title', 'examType', 'disciplineName']) || 'Экзамен',
    date: String(ex.date || ex.examDate || ex.startDate || '').slice(0, 10),
    time: fmtTime(ex.startTime || ex.time || ex.examDate),
    room: pickText(ex, ['room', 'cabinet', 'auditorium', 'location']) || 'Главный корпус',
    source: 'DU',
  }));

  const notifications = extractArray(notifRes)
    .map((n, i) => ({
      id: `du-n-${n.id || i}`,
      title: pickText(n, ['title', 'subject', 'header', 'type']),
      body: pickText(n, ['message', 'body', 'text', 'content']),
      createdAt: String(n.createdAt || n.date || ''),
    }))
    .filter((n) => n.title && !/анкет|опрос/i.test(n.title))
    .slice(0, 10);

  return {
    ok: true,
    payload: {
      syncedAt: new Date().toISOString(),
      courses,
      grades,
      attendance,
      schedule,
      exams,
      notifications,
    },
  };
};
