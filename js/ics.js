// Импорт дедлайнов из Canvas LMS (.ics файл или копипаст списка) + Экспорт расписания в Apple/Google Calendar (.ics)
import { SUBJECTS } from '../data/schedule.js';

function guessSubjectId(text) {
  const s = String(text || '').toLowerCase();
  if (/math1001|линал|линейн|матриц|вектор|kuis|определит/.test(s)) return 'linalg';
  if (/math1002|матан|анализ|производн|предел|интеграл|calc/.test(s)) return 'calc1';
  if (/css1001|алго|java|лаб|программ|code|массив/.test(s)) return 'algo';
  if (/ged1111|этик|письм|эссе|кант|essay|ethics/.test(s)) return 'ethics';
  if (/enl1010|engl|иностран|англий|b1|grammar|ielts|speaking/.test(s)) return 'english';
  return SUBJECTS[0].id;
}

// Расклеиваем RFC 5545 folded lines (\r\n + space/tab)
function unfoldICS(raw) {
  return String(raw || '').replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
}

function parseICSDateToISO(val) {
  if (!val) return '';
  const m = String(val).match(/(\d{4})(\d{2})(\d{2})/);
  if (!m) return '';
  return `${m[1]}-${m[2]}-${m[3]}`;
}

export function parseCanvasICS(icsText) {
  const unfolded = unfoldICS(icsText);
  const blocks = unfolded.split(/BEGIN:VEVENT/i).slice(1);
  const out = [];
  const todayIso = new Date(Date.now() - 86400000 * 3).toISOString().slice(0, 10);

  for (const blk of blocks) {
    const endIdx = blk.search(/END:VEVENT/i);
    const body = endIdx >= 0 ? blk.slice(0, endIdx) : blk;
    const getField = (name) => {
      const re = new RegExp(`^${name}(?:;[^:]*)?:(.*)$`, 'im');
      const m = body.match(re);
      return m ? m[1].replace(/\\n/g, ' ').replace(/\\,/g, ',').replace(/\\\\/g, '\\').trim() : '';
    };
    const summary = getField('SUMMARY');
    if (!summary) continue;
    const due = parseICSDateToISO(getField('DTSTART') || getField('DTEND') || getField('DUE'));
    // Пропускаем совсем старые события старше 3 дней, если дата есть
    if (due && due < todayIso) continue;
    const desc = getField('DESCRIPTION').slice(0, 180);
    out.push({
      title: summary.replace(/\[[^\]]+\]\s*$/, '').trim(),
      note: desc ? `Canvas: ${desc}` : 'Импортировано из Canvas (.ics)',
      due,
      subjectId: guessSubjectId(`${summary} ${desc}`),
      priority: /midterm|рк|final|exam|экзамен|quiz|kuis/i.test(summary) ? 'high' : 'med',
    });
  }
  return out;
}

// Умный парсер текста, если студент просто выделил и скопировал список To-Do из Canvas
export function parseCanvasTextPaste(rawText) {
  const lines = String(rawText || '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length >= 3);

  const items = [];
  const monthMap = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
    янв: '01', фев: '02', мар: '03', апр: '04', май: '05', мая: '05', июн: '06',
    июл: '07', авг: '08', сен: '09', окт: '10', ноя: '11', дек: '12',
  };
  const year = new Date().getFullYear();

  const extractDate = (str) => {
    const iso = str.match(/(\d{4}-\d{2}-\d{2})/);
    if (iso) return iso[1];
    const dm = str.match(/(\d{1,2})\.(\d{2})(?:\.(\d{2,4}))?/);
    if (dm) {
      const y = dm[3] ? (dm[3].length === 2 ? `20${dm[3]}` : dm[3]) : String(year);
      return `${y}-${dm[2]}-${dm[1].padStart(2, '0')}`;
    }
    const word = str.toLowerCase().match(/(\d{1,2})\s+([a-zа-я]{3,4})|([a-zа-я]{3,4})\s+(\d{1,2})/);
    if (word) {
      const day = (word[1] || word[4]).padStart(2, '0');
      const monKey = (word[2] || word[3]).slice(0, 3);
      if (monthMap[monKey]) return `${year}-${monthMap[monKey]}-${day}`;
    }
    return '';
  };

  for (const line of lines) {
    if (/^(to do|coming up|view calendar|предстоящие|список дел)$/i.test(line)) continue;
    const due = extractDate(line);
    const cleanTitle = line.replace(/\s*[-–|·]\s*\d{1,2}\.\d{2}(?:\.\d{2,4})?.*$/, '').trim();
    if (cleanTitle.length < 3) continue;
    items.push({
      title: cleanTitle.slice(0, 120),
      note: 'Импортировано из текста Canvas',
      due,
      subjectId: guessSubjectId(line),
      priority: /midterm|рк|final|exam|quiz|kuis|лаб/i.test(line) ? 'high' : 'med',
    });
  }
  return items;
}

// Генерация .ics файла расписания на 15 недель семестра (с напоминанием за 10 мин до пары!)
export function generateScheduleICS(schedule, getSubject, getTeacherById) {
  const byDay = { 1: 'MO', 2: 'TU', 3: 'WE', 4: 'TH', 5: 'FR', 6: 'SA' };
  const now = new Date();
  const monday = new Date(now);
  const diffToMon = (now.getDay() + 6) % 7;
  monday.setDate(now.getDate() - diffToMon);

  const fmtDate = (d, hhmm) => {
    const [h, m] = hhmm.split(':');
    const y = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const da = String(d.getDate()).padStart(2, '0');
    return `${y}${mo}${da}T${h.padStart(2, '0')}${m.padStart(2, '0')}00`;
  };

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Narxoz Flow//Student OS 2.0//RU',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Narxoz Flow — Расписание',
    'X-WR-TIMEZONE:Asia/Almaty',
  ];

  for (const l of schedule) {
    if (l.canceled) continue;
    const sub = getSubject(l.subjectId);
    const tc = getTeacherById(l.teacherId);
    const d = new Date(monday);
    d.setDate(monday.getDate() + (l.day - 1));
    lines.push(
      'BEGIN:VEVENT',
      `UID:${l.id}@narxoz-flow`,
      `SUMMARY:${sub.name} (${l.type || 'Пара'})`,
      `LOCATION:Narxoz · Ауд. ${l.room || ''}`,
      `DESCRIPTION:${tc ? `Преподаватель: ${tc.name} · ` : ''}${sub.code || ''}`,
      `DTSTART;TZID=Asia/Almaty:${fmtDate(d, l.start)}`,
      `DTEND;TZID=Asia/Almaty:${fmtDate(d, l.end)}`,
      `RRULE:FREQ=WEEKLY;BYDAY=${byDay[l.day] || 'MO'};COUNT=15`,
      'BEGIN:VALARM',
      'TRIGGER:-PT10M',
      'ACTION:DISPLAY',
      `DESCRIPTION:Через 10 мин: ${sub.short} в ауд. ${l.room || ''}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

// Narxoz Flow 4.1 (#15): Единый .ics для экрана блокировки iPhone / Mac (Пары DU + Горящие ДЗ Canvas + Экзамены!)
export function generateLockScreenICS({ schedule = [], tasks = [], exams = [], getCourseById }) {
  const byDay = { 1: 'MO', 2: 'TU', 3: 'WE', 4: 'TH', 5: 'FR', 6: 'SA' };
  const now = new Date();
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));

  const escIcs = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const fmtLocal = (d, hhmm) => {
    const [h = '09', m = '00'] = String(hhmm || '09:00').split(':');
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}T${h.padStart(2, '0')}${m.padStart(2, '0')}00`;
  };
  const addMin = (hhmm, mins) => {
    const [h = 23, m = 0] = String(hhmm || '23:00').split(':').map(Number);
    const tot = Math.max(0, Math.min(23 * 60 + 59, h * 60 + m + mins));
    return `${String(Math.floor(tot / 60)).padStart(2, '0')}:${String(tot % 60).padStart(2, '0')}`;
  };

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Narxoz Flow//Student OS 4.1//RU',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Narxoz Flow (Пары и ДЗ)',
    'X-WR-TIMEZONE:Asia/Almaty',
  ];

  // 1) Еженедельные пары (15 недель + уведомление за 15 мин)
  for (const l of schedule) {
    if (!l || l.canceled) continue;
    const c = getCourseById ? getCourseById(l.subjectId) : { name: l.subjectId, short: l.subjectId };
    const d = new Date(monday);
    d.setDate(monday.getDate() + (Number(l.day || 1) - 1));
    lines.push(
      'BEGIN:VEVENT',
      `UID:nf-les-${escIcs(l.id)}@narxoz-flow`,
      `SUMMARY:${escIcs(c?.short || c?.name || 'Пара')}${l.room ? ` · Ауд. ${escIcs(l.room)}` : ''}`,
      `LOCATION:Narxoz University${l.room ? `, ауд. ${escIcs(l.room)}` : ''}`,
      `DESCRIPTION:${escIcs(c?.name || '')} (${escIcs(l.type || 'Пара')})`,
      `DTSTART;TZID=Asia/Almaty:${fmtLocal(d, l.start)}`,
      `DTEND;TZID=Asia/Almaty:${fmtLocal(d, l.end)}`,
      `RRULE:FREQ=WEEKLY;BYDAY=${byDay[l.day] || 'MO'};COUNT=15`,
      'BEGIN:VALARM',
      'TRIGGER:-PT15M',
      'ACTION:DISPLAY',
      `DESCRIPTION:Через 15 мин: ${escIcs(c?.short || 'Пара')}${l.room ? ` (ауд. ${escIcs(l.room)})` : ''}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  // 2) Открытые ДЗ с датой сдачи (алерт за 3 часа и за 1 час)
  const todayIso = now.toISOString().slice(0, 10);
  for (const tk of tasks) {
    if (!tk || !tk.due || tk.due < todayIso) continue;
    const c = getCourseById ? getCourseById(tk.subjectId) : null;
    const dt = new Date(`${tk.due}T00:00:00`);
    if (Number.isNaN(dt.getTime())) continue;
    const endT = tk.dueTime || '23:59';
    const startT = addMin(endT, -45);
    lines.push(
      'BEGIN:VEVENT',
      `UID:nf-hw-${escIcs(tk.id)}@narxoz-flow`,
      `SUMMARY:🔥 ДЗ: ${escIcs(tk.title)}${c?.short ? ` (${escIcs(c.short)})` : ''}`,
      `DESCRIPTION:${escIcs(tk.note || 'Задание Canvas LMS')}${tk.htmlUrl ? `\\n${escIcs(tk.htmlUrl)}` : ''}`,
      `DTSTART;TZID=Asia/Almaty:${fmtLocal(dt, startT)}`,
      `DTEND;TZID=Asia/Almaty:${fmtLocal(dt, endT)}`,
      'BEGIN:VALARM',
      'TRIGGER:-PT3H',
      'ACTION:DISPLAY',
      `DESCRIPTION:Через 3 часа дедлайн: ${escIcs(tk.title)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  // 3) Ближайшие экзамены (алерт за 1 день)
  for (const ex of exams) {
    if (!ex || !ex.date || ex.date < todayIso) continue;
    const c = getCourseById ? getCourseById(ex.subjectId) : null;
    const dt = new Date(`${ex.date}T00:00:00`);
    if (Number.isNaN(dt.getTime())) continue;
    const startT = ex.time || '10:00';
    const endT = addMin(startT, 90);
    lines.push(
      'BEGIN:VEVENT',
      `UID:nf-ex-${escIcs(ex.id || `${ex.subjectId}-${ex.date}`)}@narxoz-flow`,
      `SUMMARY:🎓 Экзамен: ${escIcs(c?.short || ex.title)}`,
      `LOCATION:${escIcs(ex.room || 'Narxoz University')}`,
      `DTSTART;TZID=Asia/Almaty:${fmtLocal(dt, startT)}`,
      `DTEND;TZID=Asia/Almaty:${fmtLocal(dt, endT)}`,
      'BEGIN:VALARM',
      'TRIGGER:-P1D',
      'ACTION:DISPLAY',
      `DESCRIPTION:Завтра экзамен: ${escIcs(ex.title)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadTextFile(filename, content, mime = 'text/calendar;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
