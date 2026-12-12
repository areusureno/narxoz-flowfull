// Supabase Edge Function: Живая авто-подписка на календарь Narxoz Flow (WebCal / .ics)
// URL: https://pcaroixxpeefkzkxzlci.supabase.co/functions/v1/calendar-feed?token=<cal_token>
// Проксируется через Vercel: webcal://narxoz-flow.vercel.app/api/cal?token=<cal_token>
// Автоматически обновляет пары DU, горящие ДЗ Canvas и экзамены в Apple / Google Calendar!

const ALMATY_OFFSET_MS = 5 * 60 * 60 * 1000;
const BY_DAY: Record<number, string> = { 1: 'MO', 2: 'TU', 3: 'WE', 4: 'TH', 5: 'FR', 6: 'SA' };
const SUBJECT_NAMES: Record<string, string> = {
  linalg: 'Линейная алгебра',
  calc1: 'Математический анализ I',
  algo: 'АиП',
  ethics: 'Этика и письмо',
  english: 'Иностранный язык',
};
const CODE_HUMAN_NAMES: Record<string, string> = {
  MATH1001: 'Линейная алгебра',
  MATH1002: 'Математический анализ I',
  MATH1003: 'Дискретная математика',
  MATH1004: 'Математический анализ II',
  CSS1001: 'АиП',
  CSS1002: 'ООП',
  ENL1010: 'Иностранный язык',
  ICT1214: 'ИКТ',
  GED1111: 'Этика и письмо',
  ECN1001: 'Микроэкономика',
  ECN1002: 'Макроэкономика',
  FIN1001: 'Финансы',
  FIN2001: 'Корпоративные финансы',
  ACC1001: 'Бухгалтерский учёт',
  MGT1001: 'Менеджмент',
  MKT1001: 'Маркетинг',
  LAW1001: 'Основы права',
};

function escIcs(s: unknown): string {
  return String(s ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function fmtLocal(d: Date, hhmm: string): string {
  const [h = '09', m = '00'] = String(hhmm || '09:00').split(':');
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  return `${y}${mo}${da}T${h.padStart(2, '0')}${m.padStart(2, '0')}00`;
}

function addMin(hhmm: string, mins: number): string {
  const [h = 23, m = 0] = String(hhmm || '23:00').split(':').map(Number);
  const tot = Math.max(0, Math.min(23 * 60 + 59, h * 60 + m + mins));
  return `${String(Math.floor(tot / 60)).padStart(2, '0')}:${String(tot % 60).padStart(2, '0')}`;
}

function courseTitle(state: Record<string, unknown>, id: string): string {
  const renamed = (state.renamedCourses || {}) as Record<string, string>;
  if (renamed[id]) return String(renamed[id]);
  const custom = Array.isArray(state.customCourses) ? (state.customCourses as Array<Record<string, unknown>>) : [];
  const found = custom.find((c) => c.id === id);
  const raw = String(found?.name || found?.short || SUBJECT_NAMES[id] || id);
  const codeMatch = raw.toUpperCase().match(/\b([A-Z]{2,5}\d{3,4})\b/);
  if (codeMatch && CODE_HUMAN_NAMES[codeMatch[1]] && /^[A-Z]{2,5}\d{3,4}(?:-[A-Z0-9]+)*$/i.test(raw.trim())) {
    return CODE_HUMAN_NAMES[codeMatch[1]];
  }
  return raw;
}

function buildIcs(state: Record<string, unknown>): string {
  const nowAlm = new Date(Date.now() + ALMATY_OFFSET_MS);
  const monday = new Date(nowAlm.getTime());
  const diffToMon = (monday.getUTCDay() + 6) % 7;
  monday.setUTCDate(monday.getUTCDate() - diffToMon);
  const dtstamp = `${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Narxoz Flow//Live Student OS 4.4//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Narxoz Flow (Живое расписание)',
    'X-WR-TIMEZONE:Asia/Almaty',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Almaty',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0500',
    'TZOFFSETTO:+0500',
    'TZNAME:+05',
    'END:STANDARD',
    'END:VTIMEZONE',
  ];

  // 1. Пары из DU / личного расписания
  const sched = Array.isArray(state.customSchedule) ? (state.customSchedule as Array<Record<string, unknown>>) : [];
  for (const l of sched) {
    if (l.canceled) continue;
    const dayNum = Number(l.day) || 1;
    if (dayNum < 1 || dayNum > 6) continue;
    const d = new Date(monday.getTime());
    d.setUTCDate(monday.getUTCDate() + (dayNum - 1));
    const title = courseTitle(state, String(l.subjectId || ''));
    const room = String(l.room || '').trim();
    const start = String(l.start || '09:00');
    const end = String(l.end || addMin(start, 75));
    const uid = `nf-les-${String(l.id || `${dayNum}-${start}`).replace(/[^a-zA-Z0-9_-]/g, '')}@narxoz-flow`;

    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${dtstamp}`,
      `SUMMARY:${escIcs(`📚 ${title}${room ? ` · ${room}` : ''}`)}`,
      `LOCATION:${escIcs(room ? `Narxoz · ауд. ${room}` : 'Narxoz University')}`,
      `DESCRIPTION:${escIcs(`${l.type || 'Пара'} · Обновляется автоматически из Narxoz Flow`)}`,
      `DTSTART;TZID=Asia/Almaty:${fmtLocal(d, start)}`,
      `DTEND;TZID=Asia/Almaty:${fmtLocal(d, end)}`,
      `RRULE:FREQ=WEEKLY;BYDAY=${BY_DAY[dayNum] || 'MO'};COUNT=16`,
      'BEGIN:VALARM',
      'TRIGGER:-PT15M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escIcs(`Через 15 мин: ${title}${room ? ` (${room})` : ''}`)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  // 2. Открытые дедлайны Canvas / личные задачи (за последние 7 дней и впереди)
  const tasks = Array.isArray(state.tasks) ? (state.tasks as Array<Record<string, unknown>>) : [];
  const doneSet = new Set(Array.isArray(state.doneIds) ? (state.doneIds as string[]) : []);
  const cutoffIso = new Date(Date.now() + ALMATY_OFFSET_MS - 7 * 86400000).toISOString().slice(0, 10);

  for (const tk of tasks) {
    if (doneSet.has(String(tk.id))) continue;
    const due = String(tk.due || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || due < cutoffIso) continue;
    const [y, m, d] = due.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const endTime = /^\d{2}:\d{2}$/.test(String(tk.dueTime || '')) ? String(tk.dueTime) : '23:55';
    const startTime = addMin(endTime, -30);
    const courseName = courseTitle(state, String(tk.subjectId || ''));
    const uid = `nf-hw-${String(tk.id || due).replace(/[^a-zA-Z0-9_-]/g, '')}@narxoz-flow`;

    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${dtstamp}`,
      `SUMMARY:${escIcs(`🔥 ДЗ: ${tk.title} (${courseName})`)}`,
      `DESCRIPTION:${escIcs(`${tk.note || 'Дедлайн Canvas'}${tk.htmlUrl ? `\n${tk.htmlUrl}` : ''}`)}`,
      `DTSTART;TZID=Asia/Almaty:${fmtLocal(dt, startTime)}`,
      `DTEND;TZID=Asia/Almaty:${fmtLocal(dt, endTime)}`,
      'BEGIN:VALARM',
      'TRIGGER:-PT3H',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escIcs(`До дедлайна 3 часа: ${tk.title}`)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  // 3. Экзамены (DU + Canvas)
  const exams = Array.isArray(state.exams) ? (state.exams as Array<Record<string, unknown>>) : [];
  for (const ex of exams) {
    const dtIso = String(ex.date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dtIso) || dtIso < cutoffIso) continue;
    const [y, m, d] = dtIso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const startTime = /^\d{2}:\d{2}$/.test(String(ex.time || '')) ? String(ex.time) : '10:00';
    const endTime = addMin(startTime, 90);
    const courseName = courseTitle(state, String(ex.subjectId || ''));
    const uid = `nf-ex-${String(ex.id || `${dtIso}-${courseName}`).replace(/[^a-zA-Z0-9_-]/g, '')}@narxoz-flow`;

    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${dtstamp}`,
      `SUMMARY:${escIcs(`🎓 Экзамен: ${courseName} — ${ex.title || 'Final'}`)}`,
      `LOCATION:${escIcs(ex.room ? `Narxoz · ауд. ${ex.room}` : 'Narxoz University')}`,
      `DESCRIPTION:${escIcs(`Источник: ${ex.source || 'Narxoz Flow'}`)}`,
      `DTSTART;TZID=Asia/Almaty:${fmtLocal(dt, startTime)}`,
      `DTEND;TZID=Asia/Almaty:${fmtLocal(dt, endTime)}`,
      'BEGIN:VALARM',
      'TRIGGER:-P1D',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escIcs(`Завтра экзамен: ${courseName}`)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS' } });
  }

  const url = new URL(req.url);
  const token = (url.searchParams.get('token') || '').trim();
  if (!token || token.length < 16 || !/^[a-zA-Z0-9_-]+$/.test(token)) {
    return new Response('Invalid calendar token', { status: 400 });
  }

  const sbUrl = (Deno.env.get('SUPABASE_URL') || 'https://pcaroixxpeefkzkxzlci.supabase.co').replace(/\/+$/, '');
  const sbKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();
  if (!sbKey) return new Response('Server not configured', { status: 500 });

  const headers = { apikey: sbKey, Authorization: `Bearer ${sbKey}`, Accept: 'application/json' };
  const intRes = await fetch(`${sbUrl}/rest/v1/nf2_integrations?cal_token=eq.${encodeURIComponent(token)}&select=user_id`, { headers });
  const intRows = intRes.ok ? await intRes.json().catch(() => []) : [];
  const userId = Array.isArray(intRows) && intRows[0]?.user_id ? String(intRows[0].user_id) : '';
  if (!userId) return new Response('Calendar feed not found', { status: 404 });

  const stRes = await fetch(`${sbUrl}/rest/v1/nf2_user_state?user_id=eq.${encodeURIComponent(userId)}&select=state`, { headers });
  const stRows = stRes.ok ? await stRes.json().catch(() => []) : [];
  const state = (Array.isArray(stRows) && stRows[0]?.state && typeof stRows[0].state === 'object') ? stRows[0].state : {};

  const ics = buildIcs(state as Record<string, unknown>);
  return new Response(ics, {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="narxoz-flow.ics"',
      'Cache-Control': 'public, max-age=900',
      'Access-Control-Allow-Origin': '*',
    },
  });
});
