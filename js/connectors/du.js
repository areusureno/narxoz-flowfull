// Коннектор AIS DU (du.narxoz.kz) -> Narxoz Flow 4.1
// Работает БЕЗ передачи пароля Microsoft:
//   1) 1-клик Chrome-расширение `du-sync-extension/` (забирает данные из уже открытой вкладки DU)
//   2) AI-скан скриншота ведомости ВСК / посещаемости с телефона (Gemini Vision)
//   3) Импорт JSON из буфера обмена
// Склеивает ВСК-1 (30% из DU) + ВСК-2 (30% из Canvas) + Посещаемость п/нб + Расписание + Экзамены!
import {
  db, commitPersonalState, getSubjectGrade, replacePersonalSchedule,
  appendPersonalSchedule, adoptMatchingManualCourses, computeAcademicCalendar, updateLocalProfile,
} from '../db.js';
import { matchCourseByCodeOrName, resolveBuiltinCourseId, baseCourseCode } from '../courses.js';
import { formatRelativeSync } from './canvas.js';
import { parseDuGradesScreenshotAI, parseScheduleScreenshotAI } from '../ai.js';
import { icon } from '../icons.js';
import { esc, showToast, openSheet, closeSheet, celebrateConfetti } from '../ui.js';
import { haptic } from '../telegram.js';

export function isDuConnected() {
  return Boolean(db.personal.syncMeta?.duConnected);
}

// Компактное UTF-8 безопасное кодирование для Safari-закладки (#du-import=...)
export function encodeDuShare(payload) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeDuShare(code) {
  const b64 = String(code || '').trim().replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}

// Генератор 1-клик закладки для Safari (Mac / iOS) — работает прямо в открытой вкладке du.narxoz.kz без пароля!
export function buildSafariDuBookmarklet(appBaseUrl) {
  const target = String(appBaseUrl || `${window.location.origin}${window.location.pathname}`).replace(/#.*$/, '');
  const fnBody = `async function(T){
if(!location.hostname.includes('narxoz.kz')){alert('Открой сначала вкладку du.narxoz.kz и нажми закладку NF DU Sync ещё раз!');return;}
const box=document.createElement('div');
box.style.cssText='position:fixed;top:16px;right:16px;z-index:999999;width:320px;padding:16px;border-radius:16px;background:#09090b;color:#f5f5f7;border:1px solid rgba(255,42,84,.45);box-shadow:0 18px 48px rgba(0,0,0,.65);font:500 13px/1.45 -apple-system,system-ui,sans-serif';
box.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><strong style="font-size:14px">Narxoz Flow · DU Sync</strong><button id="nf-x" style="background:none;border:0;color:#a1a1aa;font-size:18px;cursor:pointer">&times;</button></div><div id="nf-st" style="color:#a1a1aa">Читаем потоки, ВСК-1 и посещаемость…</div>';
document.body.appendChild(box);
box.querySelector('#nf-x').onclick=()=>box.remove();
const st=box.querySelector('#nf-st');
const jwtRe=/^eyJ[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+$/;
let jwt='';
const scan=(v)=>{if(!v||typeof v!=='string')return '';const s=v.trim().replace(/^Bearer\\s+/i,'');if(jwtRe.test(s))return s;if(s[0]==='{'||s[0]==='['){try{const q=[JSON.parse(s)];while(q.length){const o=q.pop();if(!o||typeof o!=='object')continue;for(const x of Object.values(o)){if(typeof x==='string'&&jwtRe.test(x.replace(/^Bearer\\s+/i,'')))return x.replace(/^Bearer\\s+/i,'');if(x&&typeof x==='object')q.push(x);}}}catch{}}return '';};
for(const S of [localStorage,sessionStorage]){try{for(let i=0;i<S.length;i++){const f=scan(S.getItem(S.key(i)));if(f){jwt=f;break;}}}catch{}if(jwt)break;}
const H={Accept:'application/json'};if(jwt)H.Authorization='Bearer '+jwt;
const G=async(p)=>{try{const r=await fetch(location.origin+p,{headers:H,credentials:'include'});return r.ok?await r.json():null;}catch{return null;}};
const A=(d)=>Array.isArray(d)?d:(d&&(d.content||d.items||d.data||d.rows||d.list||d.results||d.sessions||d.events)||[]);
const P=(o,ks)=>{if(!o||typeof o!=='object')return '';for(const k of ks){const v=o[k];if(typeof v==='string'&&v.trim())return v.trim();if(v&&typeof v==='object'){const n=v.ru||v.kk||v.en||v.nameRu||v.name||v.fullName||v.title;if(typeof n==='string'&&n.trim())return n.trim();}}return '';};
const N=(v)=>{if(typeof v==='number'&&!isNaN(v))return v;if(typeof v==='string'){const c=v.replace(',','.').replace(/[^\\d.-]/g,'');const n=Number(c);if(c!==''&&!isNaN(n))return n;}return null;};
const TM=(v)=>{const m=String(v||'').match(/(\\d{1,2}):(\\d{2})/);return m?m[1].padStart(2,'0')+':'+m[2]:'';};
const DY=(d)=>{if(typeof d==='number')return d>=1&&d<=6?d:1;const s=String(d||'').toLowerCase();if(/mon|пн|понед|дс/.test(s))return 1;if(/tue|вт|втор|сс/.test(s))return 2;if(/wed|ср|сред/.test(s))return 3;if(/thu|чт|четв|бс/.test(s))return 4;if(/fri|пт|пятн|жм/.test(s))return 5;if(/sat|сб|субб/.test(s))return 6;const t=Date.parse(String(d||''));if(!isNaN(t)){const w=new Date(t).getDay();return w===0?1:w;}return 1;};
const streams=A(await G('/api/academic-streams/my/paged?page=0&size=30'));
if(!streams.length){st.innerHTML='<span style="color:#ff5577">Не удалось прочитать потоки. Убедись, что вошёл в du.narxoz.kz и нажал «Позже» на анкете.</span>';return;}
const courses=[],grades=[],attendance=[],schedule=[],seen=new Set();
await Promise.all(streams.map(async(s)=>{
const id=String(s.id||s.academicStreamId||'');if(!id)return;
const code=P(s,['code','streamCode','name','cipher']);
const name=P(s,['disciplineName','discipline','subjectName','courseName','title'])||P(s.discipline,['nameRu','name','title'])||code;
const tc=P(s,['teacherFullName','teacherName','lecturerName','teacher'])||P(s.teacher,['fullName','name']);
const cr=N(s.credits??s.creditCount??s.discipline?.credits)||5;
courses.push({streamId:id,code,name,teacherName:tc,credits:cr});
const [sesR,asR,aoR,scR]=await Promise.all([G('/api/academic-streams/'+id+'/sessions'),G('/api/academic-streams/'+id+'/attendance/summary/me'),G('/api/academic-streams/'+id+'/attendance/overview/me'),G('/api/academic-streams/'+id+'/schedule')]);
let rk1=null,rk2=null,ex=null;
const walk=(nd,h='')=>{if(!nd||typeof nd!=='object')return;if(Array.isArray(nd)){nd.forEach(x=>walk(x,h));return;}const lb=(h+' '+P(nd,['name','title','categoryName','gradeCategoryName','sessionType','type'])).toLowerCase();const v=N(nd.grade??nd.score??nd.finalGrade??nd.totalGrade??nd.value??nd.percent??nd.percentage);if(v!==null&&v>=0&&v<=100){if(/вск[\\s_-]*1|рк[\\s_-]*1|контроль\\s*1/.test(lb)&&rk1===null)rk1=v;else if(/вск[\\s_-]*2|рк[\\s_-]*2|контроль\\s*2/.test(lb)&&rk2===null)rk2=v;else if(/экзамен|емтихан|final|exam/.test(lb)&&ex===null)ex=v;}['categories','children','items','grades','sessionGrades','gradeItems','subCategories'].forEach(k=>{if(nd[k])walk(nd[k],lb);});};
await Promise.all(A(sesR).map(async(se)=>{const h=P(se,['name','title','type','sessionType']);walk(se,h);const sid=se?.id||se?.sessionId;if(sid)walk(await G('/api/sessions/'+sid+'/session-grades/my'),h);}));
if(rk1!==null||rk2!==null||ex!==null)grades.push({streamId:id,code,courseName:name,rk1,rk2,exam:ex,credits:cr});
let att=null,tot=null,pct=null,ss=[];
if(asR&&typeof asR==='object'){att=N(asR.attendedCount??asR.presentCount??asR.attended??asR.visitedCount);tot=N(asR.totalCount??asR.lessonsCount??asR.total??asR.allCount);pct=N(asR.attendancePercentage??asR.percentage??asR.percent??asR.rate);}
if(aoR&&typeof aoR==='object'){for(const r of A(aoR.lessons||aoR.sessions||aoR.records||aoR.attendances||aoR)){if(!r||typeof r!=='object')continue;const rs=String(r.status||r.attendanceStatus||r.mark||r.state||'').toUpperCase();let mk='—';if(/PRESENT|ATTENDED|П$|TRUE|^1$/.test(rs))mk='п';else if(/ABSENT|MISSED|НБ|FALSE|^0$/.test(rs))mk='нб';ss.push({date:String(r.date||r.lessonDate||r.startDate||r.start||'').slice(0,10),time:TM(r.startTime||r.time||r.start),status:mk});}if(att===null&&ss.length){const m=ss.filter(x=>x.status!=='—');att=m.filter(x=>x.status==='п').length;tot=m.length||ss.length;}}
if(att!==null||tot!==null||pct!==null)attendance.push({streamId:id,code,courseName:name,attended:att??0,total:tot??0,pct:pct!==null?pct:(tot?Math.round(att/tot*1000)/10:100),sessions:ss.slice(-24)});
for(const l of A(scR)){if(!l||typeof l!=='object')continue;const d=DY(l.dayOfWeek??l.weekDay??l.day??l.startDate??l.date),sa=TM(l.startTime||l.start||l.timeFrom),en=TM(l.endTime||l.end||l.timeTo);if(!sa)continue;const k=d+'|'+sa+'|'+code;if(seen.has(k))continue;seen.add(k);schedule.push({day:d,start:sa,end:en||sa,code,courseName:name,subjectName:name,room:(P(l,['room','cabinet','auditorium','location','classroom'])||'Главный корпус').replace(/^Главный учебный корпус,?\\s*/i,''),teacherName:P(l,['teacherFullName','teacherName'])||tc,type:P(l,['lessonType','type','classType'])||'Пара'});}
}));
const [exR,nfR]=await Promise.all([G('/api/exam-plans/exams/my'),G('/api/notifications/me/filter?size=15&sort=createdAt&type=PUSH&excludeAttendanceDebt=true')]);
const exams=A(exR).map((e,i)=>({id:'du-ex-'+(e.id||i),code:P(e,['streamCode','code']),courseName:P(e,['disciplineName','subjectName','courseName','title']),title:P(e,['title','examType','disciplineName'])||'Экзамен',date:String(e.date||e.examDate||e.startDate||'').slice(0,10),time:TM(e.startTime||e.time||e.examDate),room:P(e,['room','cabinet','auditorium','location'])||'Главный корпус',source:'DU'}));
const notifications=A(nfR).map((n,i)=>({id:'du-n-'+(n.id||i),title:P(n,['title','subject','header','type']),body:P(n,['message','body','text','content']).slice(0,140)})).filter(n=>n.title&&!/анкет|опрос/i.test(n.title)).slice(0,8);
const payload={syncedAt:new Date().toISOString(),courses,grades,attendance,schedule,exams,notifications};
const raw=JSON.stringify(payload);
const bytes=new TextEncoder().encode(raw);let bin='';for(let i=0;i<bytes.length;i++)bin+=String.fromCharCode(bytes[i]);
const b64=btoa(bin).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
const url=T+'#du-import='+b64;
st.innerHTML='<div style="color:#10b981;font-weight:700;margin-bottom:10px">Готово! Курсы: '+courses.length+' · ВСК-1: '+grades.length+' · Явка: '+attendance.length+' · Пар: '+schedule.length+'</div><a href="'+url+'" target="_blank" style="display:block;text-align:center;padding:10px 12px;border-radius:11px;background:linear-gradient(135deg,#EE1D48,#A90B2A);color:#fff;font-weight:800;text-decoration:none;margin-bottom:7px">Открыть в Narxoz Flow →</a><button id="nf-cp" style="width:100%;padding:8px 10px;border-radius:10px;background:#18181b;color:#e4e4e7;border:1px solid rgba(255,255,255,.14);font-weight:700;cursor:pointer">Скопировать JSON</button>';
box.querySelector('#nf-cp').onclick=async()=>{try{await navigator.clipboard.writeText(raw);box.querySelector('#nf-cp').textContent='Скопировано ✓';}catch{prompt('Скопируй JSON:',raw);}};
}`;
  const minified = fnBody.replace(/\n+/g, '');
  return `javascript:(${minified})(${JSON.stringify(target)});`;
}

function resolveCourseId(item) {
  const text = `${item?.code || ''} ${item?.courseCode || ''} ${item?.courseName || ''} ${item?.name || ''}`;
  const normCode = String(item?.code || item?.courseCode || '').toUpperCase().trim();
  const base = baseCourseCode(normCode || text);

  // 1) Если курс с таким базовым кодом уже синхронизирован из Canvas (FIN1001, CSS1002, MATH1004, LAW1001 и др.) — склеиваем в ОДНУ карточку!
  if (base && /^[A-Z]{2,5}\d{3,4}$/.test(base)) {
    const existingByCode = (db.personal.customCourses || []).find((c) => baseCourseCode(c.code || c.name) === base);
    if (existingByCode) return existingByCode.id;
  }

  // 2) Строгое совпадение с 5 встроенными модулями (без ложных склеек!)
  const builtinId = resolveBuiltinCourseId(text);
  if (builtinId) return builtinId;

  // 3) Совпадение по имени с уже существующими курсами студента
  const matched = matchCourseByCodeOrName(text);
  if (matched && !['linalg', 'calc1', 'algo', 'ethics', 'english'].includes(matched)) return matched;
  if (item?.streamId) return `du-stream-${item.streamId}`;
  if (normCode) return `du-${normCode.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return matched || 'general';
}

// ── Мягкое 100% слияние данных DU с данными Canvas и личным состоянием ──
export function applyDuSyncPayload(payload, { syncSchedule = true } = {}) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Некорректный формат данных DU');
  }

  let coursesCount = 0;
  let gradesCount = 0;
  let attendanceCount = 0;
  let scheduleCount = 0;

  // 1. Профиль студента из DU (мягко заполняем, если есть)
  if (payload.profile && typeof payload.profile === 'object') {
    const p = payload.profile;
    db.personal.duMeta = {
      ...(db.personal.duMeta || {}),
      ...p,
    };
    const profPatch = {};
    if (p.displayName && (!db.profile.displayName || db.profile.displayName === 'Студент')) {
      profPatch.displayName = p.displayName;
    }
    if (p.program) profPatch.major = `${p.program}${p.courseYear ? ` · ${p.courseYear}` : ''}`;
    if (p.school) profPatch.groupCode = p.school;
    if (Object.keys(profPatch).length) {
      updateLocalProfile(profPatch).catch(() => {});
    }
  }

  // 2. Потоки / курсы из DU (сохраняем canvasId, дописываем duStreamId и склеиваем ручные дубли!)
  if (Array.isArray(payload.courses) && payload.courses.length) {
    let existingCustom = Array.isArray(db.personal.customCourses) ? [...db.personal.customCourses] : [];
    for (const c of payload.courses) {
      const internalId = resolveCourseId(c);
      const entry = {
        id: internalId,
        duStreamId: c.streamId || '',
        code: c.code || '',
        name: c.name || c.courseName || c.code || 'Курс DU',
        short: (c.name || c.courseName || c.code || 'Курс').slice(0, 18),
        teacherName: c.teacherName || '',
        credits: Number(c.credits) || 5,
      };
      existingCustom = adoptMatchingManualCourses(existingCustom, entry);
      const idx = existingCustom.findIndex((x) => x.id === internalId || (c.streamId && x.duStreamId === c.streamId));
      if (idx >= 0) existingCustom[idx] = { ...existingCustom[idx], ...entry };
      else existingCustom.push(entry);
      coursesCount++;
    }
    db.personal.customCourses = existingCustom;
  }

  // 3. Оценки из DU — ГЛАВНОЕ: ВСК-1 (30%) из DU НЕ затирает живой ВСК-2 (30%) из Canvas!
  if (Array.isArray(payload.grades)) {
    for (const row of payload.grades) {
      const internalId = resolveCourseId(row);
      const g = getSubjectGrade(internalId);
      let touched = false;
      if (typeof row.rk1 === 'number' && !Number.isNaN(row.rk1)) {
        g.rk1 = Math.round(row.rk1 * 10) / 10;
        g.rk1Source = 'du';
        touched = true;
      }
      // ВСК-2 из DU пишем только если в DU уже выставлен балл (>0), а в Canvas его ещё нет
      if (typeof row.rk2 === 'number' && !Number.isNaN(row.rk2) && row.rk2 > 0 && g.rk2Source !== 'canvas') {
        g.rk2 = Math.round(row.rk2 * 10) / 10;
        g.rk2Source = 'du';
        touched = true;
      }
      if (typeof row.exam === 'number' && !Number.isNaN(row.exam) && row.exam > 0 && g.examSource !== 'canvas') {
        g.exam = Math.round(row.exam * 10) / 10;
        g.examSource = 'du';
        touched = true;
      }
      if (Number(row.credits) > 0) g.credits = Number(row.credits);
      // Сохраняем «сырой» снимок AIS DU для детектора расхождений Canvas ↔ AIS DU
      const duSnap = { ...(g.duSnap || {}), updatedAt: Date.now() };
      if (typeof row.rk1 === 'number' && !Number.isNaN(row.rk1)) duSnap.rk1 = Math.round(row.rk1 * 10) / 10;
      if (typeof row.rk2 === 'number' && !Number.isNaN(row.rk2) && row.rk2 > 0) duSnap.rk2 = Math.round(row.rk2 * 10) / 10;
      if (typeof row.exam === 'number' && !Number.isNaN(row.exam) && row.exam > 0) duSnap.exam = Math.round(row.exam * 10) / 10;
      g.duSnap = duSnap;
      if (touched) gradesCount++;
    }
  }

  // 4. Поурочная посещаемость из DU (п / нб / —, attended/total, pct)
  if (Array.isArray(payload.attendance)) {
    if (!db.personal.courseAttendance) db.personal.courseAttendance = {};
    for (const att of payload.attendance) {
      const internalId = resolveCourseId(att);
      const attended = Number(att.attended) || 0;
      const total = Number(att.total) || 0;
      const pct = typeof att.pct === 'number' && !Number.isNaN(att.pct)
        ? Math.round(att.pct * 10) / 10
        : (total > 0 ? Math.round((attended / total) * 1000) / 10 : 100);
      const sessions = Array.isArray(att.sessions) ? att.sessions : [];

      db.personal.courseAttendance[internalId] = {
        attended,
        total,
        pct,
        sessions,
        updatedAt: Date.now(),
      };

      // Синхронизируем счётчик пропусков в grades для обратной совместимости
      const g = getSubjectGrade(internalId);
      if (total > 0) {
        g.absences = Math.max(0, total - attended);
        g.maxAbsences = Math.max(1, Math.floor(total * 0.2));
      }
      attendanceCount++;
    }
  }

  // 5. Расписание из DU
  if (syncSchedule && Array.isArray(payload.schedule) && payload.schedule.length) {
    const mapped = payload.schedule.map((l, idx) => ({
      id: l.id || `du-l-${idx}`,
      day: Math.max(1, Math.min(6, Number(l.day) || 1)),
      start: l.start || '08:00',
      end: l.end || '09:15',
      subjectId: resolveCourseId(l),
      subjectName: l.subjectName || l.courseName || '',
      room: String(l.room || '').trim() || 'Главный корпус',
      teacherName: l.teacherName || '',
      type: l.type || 'Пара',
      canceled: Boolean(l.canceled),
    }));
    replacePersonalSchedule(mapped);
    scheduleCount = mapped.length;
  }

  // 6. Экзамены из DU (объединяем с Canvas-экзаменами!)
  if (Array.isArray(payload.exams) && payload.exams.length) {
    const nonDuExams = (db.personal.exams || []).filter((e) => e.source !== 'DU');
    const duExams = payload.exams.map((ex, i) => ({
      id: ex.id || `du-exam-${i}`,
      subjectId: resolveCourseId(ex),
      title: ex.title || 'Экзамен',
      date: ex.date || '',
      time: ex.time || '',
      room: ex.room || 'Главный корпус',
      source: 'DU',
    }));
    db.personal.exams = [...duExams, ...nonDuExams];
  }

  // 7. Уведомления из DU (чистые, без анкет!)
  if (Array.isArray(payload.notifications)) {
    db.personal.duNotifications = payload.notifications
      .filter((n) => n && !/анкет|опрос/i.test(String(n.title || '')))
      .slice(0, 10);
  }

  // 8. Метаданные синхронизации DU
  db.personal.syncMeta = {
    ...(db.personal.syncMeta || {}),
    duConnected: true,
    duLastSync: Date.now(),
    duSummary: {
      coursesCount: coursesCount || gradesCount || attendanceCount,
      gradesCount,
      attendanceCount,
      scheduleCount,
      notificationsCount: (db.personal.duNotifications || []).length,
    },
    weekNumber: Number(payload.weekNumber) || computeAcademicCalendar().weekNumber,
  };

  commitPersonalState();
  return db.personal.syncMeta.duSummary;
}

export function disconnectDu() {
  // Очищаем расписание и DU-снимки, чтобы при переключении на другого студента старые пары не оставались
  db.personal.customSchedule = null;
  db.personal.customCourses = (db.personal.customCourses || []).filter((c) => c && (c.canvasId || c.manual || !String(c.id || '').startsWith('du-')));
  db.personal.exams = (db.personal.exams || []).filter((e) => e.source !== 'DU');
  db.personal.duNotifications = [];
  for (const g of Object.values(db.personal.grades || {})) {
    if (!g) continue;
    delete g.duSnap;
    if (g.rk1Source === 'du') { g.rk1 = 0; delete g.rk1Source; }
  }
  db.personal.syncMeta = {
    ...(db.personal.syncMeta || {}),
    duConnected: false,
    duLastSync: 0,
    duSummary: null,
  };
  commitPersonalState();
}

// ── Мост для Chrome-расширения (мгновенный приём данных с du.narxoz.kz по window.postMessage) ──
let bridgeBound = false;
export function initDuExtensionBridge(onSynced) {
  if (bridgeBound) return;
  bridgeBound = true;

  window.addEventListener('message', (ev) => {
    if (ev.source !== window) return;
    const msg = ev.data;
    if (!msg || msg.source !== 'narxoz-flow-du-extension' || msg.type !== 'DU_SYNC_PAYLOAD') return;
    try {
      const sum = applyDuSyncPayload(msg.payload);
      window.postMessage({ source: 'narxoz-flow-app', type: 'DU_SYNC_ACK', ok: true, summary: sum }, '*');
      celebrateConfetti();
      showToast(
        `DU синхронизирован! ВСК-1: ${sum.gradesCount} · Явка: ${sum.attendanceCount}${sum.scheduleCount ? ` · Пар: ${sum.scheduleCount}` : ''}`,
        'success'
      );
      onSynced?.();
    } catch (err) {
      window.postMessage({ source: 'narxoz-flow-app', type: 'DU_SYNC_ACK', ok: false, error: err.message }, '*');
      showToast(`Ошибка синка DU: ${err.message}`, 'error');
    }
  });
}

// ── Интерактивная шторка подключения du.narxoz.kz (автовыбор iPhone AI-скан vs Mac Safari!) ──
export function openDuConnectSheet(onSynced) {
  const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '') || window.innerWidth < 768;
  let tab = isMobile ? 'ai' : 'safari'; // 'safari' | 'ai' | 'json' | 'chrome'
  let aiScanKind = 'schedule'; // 'schedule' | 'grades'
  let aiSchedMode = Array.isArray(db.personal.customSchedule) && db.personal.customSchedule.length ? 'append' : 'replace';

  const draw = () => {
    const connected = isDuConnected();
    const meta = db.personal.syncMeta || {};
    const sum = meta.duSummary || {};
    const bookmarkletHref = buildSafariDuBookmarklet();

    openSheet('Синхронизация du.narxoz.kz (AIS DU)', `
      <div class="stack">
        ${connected ? `
          <div class="card-subtle stack-sm" style="border-color:var(--green)">
            <div class="between">
              <span class="badge badge-green">${icon('check', 12)} AIS DU синхронизирован</span>
              <span class="xs muted">${esc(formatRelativeSync(meta.duLastSync))}</span>
            </div>
            <p class="xs muted">ВСК-1: <strong>${sum.gradesCount || 0}</strong> · Расписание: <strong>${sum.scheduleCount || 0}</strong> пар</p>
            <div class="row" style="gap:8px;margin-top:2px">
              <a href="https://du.narxoz.kz/academic-streams/my" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-primary" style="flex:1">${icon('externalLink', 14)} Открыть DU для синка</a>
              <button type="button" class="btn btn-sm btn-danger" id="du-disc-btn">${icon('trash', 14)} Сброс</button>
            </div>
          </div>` : ''}

        <div class="seg four">
          <button type="button" class="${tab === 'ai' ? 'active' : ''}" data-dutab="ai">📱 Скриншот AI</button>
          <button type="button" class="${tab === 'safari' ? 'active' : ''}" data-dutab="safari">Safari / Mac</button>
          <button type="button" class="${tab === 'json' ? 'active' : ''}" data-dutab="json">JSON</button>
          <button type="button" class="${tab === 'chrome' ? 'active' : ''}" data-dutab="chrome">Chrome</button>
        </div>

        ${tab === 'safari' ? `
          <div class="card-subtle stack-sm">
            <div class="between">
              <strong class="small">1-клик закладка для Safari на Mac:</strong>
              <a href="https://du.narxoz.kz/academic-streams/my" target="_blank" rel="noopener noreferrer" class="xs" style="color:var(--crimson-strong);font-weight:800">Открыть DU ↗</a>
            </div>
            <p class="xs muted" style="line-height:1.55">
              1. В Safari покажи панель закладок (<code>Shift + Cmd + B</code>).<br>
              2. <strong>Перетащи красную кнопку ниже</strong> прямо на панель закладок Safari.<br>
              3. Открой вкладку <strong>du.narxoz.kz</strong> (уже вошёл через Microsoft) и нажми эту закладку → появится карточка <strong>«Открыть в Narxoz Flow →»</strong>!
            </p>
          </div>

          <div class="row" style="gap:8px">
            <a href="${esc(bookmarkletHref)}" class="btn btn-primary" style="flex:1;cursor:grab" id="du-bm-drag" title="Перетащи на панель закладок Safari">
              ${icon('zap', 15)} NF DU Sync (перетащи в Safari)
            </a>
          </div>

          <button type="button" class="btn btn-sm btn-secondary btn-full" id="du-bm-copy">
            ${icon('copy', 14)} Скопировать код закладки (если не перетаскивается)
          </button>

          <div class="auth-trust" style="margin-top:0">
            <span style="color:var(--green);flex:none">${icon('lock', 15)}</span>
            <span class="xs muted">
              Работает прямо в Safari без расширений и без передачи пароля Microsoft — всё читается локально из твоей открытой вкладки DU.
            </span>
          </div>
        ` : tab === 'chrome' ? `
          <div class="card-subtle stack-sm">
            <div class="between">
              <strong class="small">1-клик расширение для Chrome / Arc:</strong>
              <a href="https://du.narxoz.kz/academic-streams/my" target="_blank" rel="noopener noreferrer" class="xs" style="color:var(--crimson-strong);font-weight:800">Открыть DU ↗</a>
            </div>
            <p class="xs muted" style="line-height:1.55">
              1. В Chrome открой <code>chrome://extensions</code> и включи <strong>«Режим разработчика»</strong>.<br>
              2. Нажми <strong>«Загрузить распакованное»</strong> → выбери папку <code>du-sync-extension</code>.<br>
              3. На открытой вкладке <strong>du.narxoz.kz</strong> нажми иконку <strong>NF DU Sync</strong>!
            </p>
          </div>
        ` : tab === 'ai' ? `
          <form id="du-ai-form" class="stack-sm">
            <div class="seg two">
              <button type="button" class="${aiScanKind === 'schedule' ? 'active' : ''}" data-aiscan="schedule">📅 Скрин расписания</button>
              <button type="button" class="${aiScanKind === 'grades' ? 'active' : ''}" data-aiscan="grades">📊 Скрин оценок ВСК</button>
            </div>
            <p class="xs muted">
              ${aiScanKind === 'schedule'
                ? 'Удобно с iPhone / Android: сделай скриншот своего <strong>Расписания</strong> в du.narxoz.kz — если расписание на 2 экрана, сначала загрузи 1-й скрин, а затем 2-й в режиме «Добавить»!'
                : 'Удобно с iPhone / Android: сделай скриншот экрана <strong>«Оценки (студент)»</strong> в du.narxoz.kz — Gemini сам вытащит ВСК-1 и ВСК-2 по каждому курсу!'}
            </p>
            ${aiScanKind === 'schedule' && Array.isArray(db.personal.customSchedule) && db.personal.customSchedule.length ? `
              <div class="row" style="gap:6px;flex-wrap:wrap">
                <button type="button" class="chip${aiSchedMode === 'append' ? ' active' : ''}" data-aisched="append" style="min-height:30px;font-size:.74rem">➕ Добавить к текущим (${db.personal.customSchedule.length})</button>
                <button type="button" class="chip${aiSchedMode === 'replace' ? ' active' : ''}" data-aisched="replace" style="min-height:30px;font-size:.74rem">♻️ Заменить всё расписание</button>
              </div>
            ` : ''}
            <div class="field">
              <label for="du-ai-file">Скриншот из du.narxoz.kz (PNG / JPG)</label>
              <input class="input" type="file" id="du-ai-file" accept="image/*" required>
            </div>
            <p id="du-ai-err" class="xs auth-err" hidden></p>
            <button type="submit" class="btn btn-ai btn-full" id="du-ai-go">
              ${icon('sparkles', 15)} ${aiScanKind === 'schedule' ? 'Распознать расписание пар' : 'Распознать оценки ВСК'}
            </button>
          </form>
        ` : `
          <form id="du-json-form" class="stack-sm">
            <p class="xs muted">Вставь JSON, скопированный из закладки Safari или Chrome-расширения:</p>
            <textarea class="textarea mono small" id="du-json-in" style="min-height:120px" placeholder='{"courses":[...],"grades":[...],"schedule":[...]}' required></textarea>
            <p id="du-json-err" class="xs auth-err" hidden></p>
            <button type="submit" class="btn btn-primary btn-full">${icon('check', 15)} Применить данные DU</button>
          </form>
        `}
      </div>
    `, (sh) => {
      sh.querySelectorAll('[data-dutab]').forEach((b) =>
        b.addEventListener('click', () => { haptic('selection'); tab = b.dataset.dutab; draw(); })
      );
      sh.querySelectorAll('[data-aiscan]').forEach((b) =>
        b.addEventListener('click', () => { haptic('selection'); aiScanKind = b.dataset.aiscan; draw(); })
      );
      sh.querySelectorAll('[data-aisched]').forEach((b) =>
        b.addEventListener('click', () => { haptic('selection'); aiSchedMode = b.dataset.aisched; draw(); })
      );

      sh.querySelector('#du-bm-drag')?.addEventListener('click', (e) => {
        e.preventDefault();
        showToast('Не кликай здесь — перетащи эту кнопку мышкой на панель закладок Safari!', 'light');
      });

      sh.querySelector('#du-bm-copy')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(bookmarkletHref);
          showToast('Скопировано! В Safari создай любую закладку и вставь это в её адрес (URL).', 'success');
        } catch {
          prompt('Скопируй код закладки Safari:', bookmarkletHref);
        }
      });

      sh.querySelector('#du-disc-btn')?.addEventListener('click', () => {
        disconnectDu();
        showToast('Статус DU сброшен');
        draw();
        onSynced?.();
      });

      sh.querySelector('#du-ai-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const file = sh.querySelector('#du-ai-file').files?.[0];
        const btn = sh.querySelector('#du-ai-go');
        const errEl = sh.querySelector('#du-ai-err');
        if (!file) return;
        errEl.hidden = true;
        btn.disabled = true;
        btn.textContent = aiScanKind === 'schedule' ? 'Gemini распознаёт расписание…' : 'Gemini распознаёт оценки ВСК…';
        try {
          if (aiScanKind === 'schedule') {
            const lessons = await parseScheduleScreenshotAI(file);
            if (!Array.isArray(lessons) || !lessons.length) throw new Error('Не удалось найти пары на скриншоте — сделай более чёткий кадр расписания');
            let toastMsg = '';
            let totalCount = lessons.length;
            if (aiSchedMode === 'append' && Array.isArray(db.personal.customSchedule) && db.personal.customSchedule.length) {
              const res = appendPersonalSchedule(lessons);
              totalCount = res.total;
              toastMsg = `Добавлено пар: +${res.added} (всего в расписании: ${res.total})!`;
            } else {
              replacePersonalSchedule(lessons);
              toastMsg = `Распознано и сохранено пар: ${lessons.length}!`;
            }
            db.personal.syncMeta = {
              ...(db.personal.syncMeta || {}),
              duConnected: true,
              duLastSync: Date.now(),
              duSummary: { ...(db.personal.syncMeta?.duSummary || {}), scheduleCount: totalCount },
            };
            commitPersonalState();
            closeSheet();
            celebrateConfetti();
            showToast(toastMsg, 'success');
            onSynced?.();
          } else {
            const parsed = await parseDuGradesScreenshotAI(file);
            const sum = applyDuSyncPayload(parsed, { syncSchedule: false });
            closeSheet();
            celebrateConfetti();
            showToast(`Распознано из DU: оценок ВСК — ${sum.gradesCount}!`, 'success');
            onSynced?.();
          }
        } catch (err) {
          btn.disabled = false;
          btn.innerHTML = `${icon('sparkles', 15)} ${aiScanKind === 'schedule' ? 'Распознать расписание пар' : 'Распознать оценки ВСК'}`;
          errEl.textContent = err.message === 'NO_AI_KEY'
            ? 'Добавь ключ Google AI Studio в Профиль → Ключи ускорения.'
            : err.message;
          errEl.hidden = false;
        }
      });

      sh.querySelector('#du-json-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const raw = sh.querySelector('#du-json-in').value.trim();
        const errEl = sh.querySelector('#du-json-err');
        errEl.hidden = true;
        try {
          const parsed = JSON.parse(raw);
          const sum = applyDuSyncPayload(parsed);
          closeSheet();
          celebrateConfetti();
          showToast(`DU загружен: ВСК-1 (${sum.gradesCount}), Явка (${sum.attendanceCount}), Пар (${sum.scheduleCount})!`, 'success');
          onSynced?.();
        } catch (err) {
          errEl.textContent = `Ошибка JSON: ${err.message}`;
          errEl.hidden = false;
        }
      });
    });
  };

  draw();
}
