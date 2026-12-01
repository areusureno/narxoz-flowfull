// Экран 5: «Фокус, GPA и Пропуски» — Pomodoro + Web Audio + Стрики + Семестровый GPA + Retake Alert
import { SUBJECTS } from '../../data/schedule.js';
import {
  db, addFocusMinutes, getFocusStreak, todayKey,
  updateSubjectGrade, computeSemesterGPA,
} from '../db.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { esc, showToast, celebrateConfetti } from '../ui.js';
import { haptic } from '../telegram.js';

let activeSection = 'gpa'; // 'focus' | 'gpa' | 'absences'

const focusState = {
  presetMin: 25,
  totalSec: 25 * 60,
  remainingSec: 25 * 60,
  endAt: null,
  running: false,
  noise: 'off', // 'off' | 'brown' | 'rain' | 'lofi'
  subjectId: SUBJECTS[0].id,
};

let tickId = null;
let audioCtx = null;
let activeNodes = [];

function getRem() {
  if (!focusState.running || !focusState.endAt) return focusState.remainingSec;
  return Math.max(0, Math.ceil((focusState.endAt - Date.now()) / 1000));
}

function fmt(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function stopAudio() {
  for (const n of activeNodes) {
    try { n.stop?.(); n.disconnect?.(); } catch {}
  }
  activeNodes = [];
}

function startAmbient(kind) {
  stopAudio();
  focusState.noise = kind;
  if (kind === 'off') return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    if (kind === 'lofi') {
      // Мягкий офлайн тёплый аккорд-дрон (Fmaj7 в низком тёплом фильтре)
      const freqs = [174.61, 220.0, 261.63, 329.63];
      const master = audioCtx.createGain();
      master.gain.value = 0.035;
      const lp = audioCtx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 520;
      master.connect(lp);
      lp.connect(audioCtx.destination);
      for (const f of freqs) {
        const o = audioCtx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        o.connect(master);
        o.start();
        activeNodes.push(o);
      }
      activeNodes.push(master, lp);
      return;
    }

    const sr = audioCtx.sampleRate;
    const len = sr * 3;
    const buf = audioCtx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      if (kind === 'brown') {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.1;
      } else {
        last = 0.85 * last + 0.15 * white;
        data[i] = last * 1.4;
      }
    }
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = kind === 'brown' ? 360 : 1150;
    const gain = audioCtx.createGain();
    gain.gain.value = 0.13;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);
    src.start();
    activeNodes.push(src, filter, gain);
  } catch {}
}

function chimeDone() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.001, now + i * 0.14);
      g.gain.exponentialRampToValueAtTime(0.16, now + i * 0.14 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.45);
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start(now + i * 0.14);
      o.stop(now + i * 0.14 + 0.48);
    });
  } catch {}
}

function ensureTicker() {
  if (tickId) return;
  tickId = setInterval(() => {
    if (!focusState.running) return;
    const rem = getRem();
    const digits = document.getElementById('focus-digits');
    const ring = document.getElementById('focus-ring');
    if (digits) digits.textContent = fmt(rem);
    if (ring) ring.style.setProperty('--pct', String((rem / focusState.totalSec) * 100));
    if (rem <= 0) {
      focusState.running = false;
      focusState.remainingSec = focusState.totalSec;
      focusState.endAt = null;
      stopAudio();
      focusState.noise = 'off';
      addFocusMinutes(focusState.presetMin, focusState.subjectId);
      chimeDone();
      celebrateConfetti();
      showToast(`Отлично! +${focusState.presetMin} мин в копилку фокуса`, 'success');
      const host = document.getElementById('focus-view-root')?.parentElement;
      if (host) renderFocusHub(host);
    }
  }, 400);
}

export function renderFocusHub(container) {
  ensureTicker();
  const streak = getFocusStreak();
  const gpaData = computeSemesterGPA();

  container.innerHTML = `
    <div id="focus-view-root" class="view-in stack">
      <div class="between" style="flex-wrap:wrap">
        <div>
          <p class="eyebrow">${icon('grad', 13)} ${esc(t('focus.eyebrow'))}</p>
          <h1>${esc(t('focus.title'))}</h1>
        </div>
        <div class="row" style="gap:6px">
          <span class="badge badge-crimson">${icon('flame', 13)} ${streak} дн.</span>
          <span class="badge ${gpaData.scholarshipSafe ? 'badge-green' : 'badge-amber'}">GPA ${gpaData.gpa.toFixed(2)}</span>
        </div>
      </div>

      <div class="seg" role="tablist">
        <button type="button" class="${activeSection === 'gpa' ? 'active' : ''}" data-fsec="gpa">GPA и РК</button>
        <button type="button" class="${activeSection === 'absences' ? 'active' : ''}" data-fsec="absences">Пропуски ${gpaData.retakeRiskCount ? `(${gpaData.retakeRiskCount})` : ''}</button>
        <button type="button" class="${activeSection === 'focus' ? 'active' : ''}" data-fsec="focus">Фокус-таймер</button>
      </div>

      <div id="focus-sec-body"></div>
    </div>
  `;

  container.querySelectorAll('[data-fsec]').forEach((b) =>
    b.addEventListener('click', () => {
      haptic('selection');
      activeSection = b.dataset.fsec;
      renderFocusHub(container);
    })
  );

  const body = container.querySelector('#focus-sec-body');
  if (activeSection === 'focus') renderFocusSection(body, container);
  else if (activeSection === 'absences') renderAbsencesSection(body, container);
  else renderGPASection(body, container);
}

function renderGPASection(host, rootContainer) {
  const data = computeSemesterGPA();

  host.innerHTML = `
    <div class="stack">
      <section class="gpa-hero">
        <div>
          <p class="xs muted" style="font-weight:750;text-transform:uppercase;letter-spacing:.05em">Прогноз GPA семестра</p>
          <div class="row" style="gap:10px;align-items:baseline;margin-top:4px">
            <span class="gpa-num" style="color:${data.gpa >= 3.33 ? 'var(--green)' : data.gpa >= 2.33 ? 'var(--blue)' : 'var(--crimson-strong)'}">${data.gpa.toFixed(2)}</span>
            <span class="small muted">/ 4.00 · ${data.totalCredits} кредитов</span>
          </div>
        </div>
        <div class="stack-sm" style="align-items:flex-end">
          <span class="badge ${data.scholarshipSafe ? 'badge-green' : 'badge-amber'}">
            ${data.scholarshipSafe ? 'Стипендия сохранена (все ≥ 70%)' : 'Риск стипендии (есть < 70%)'}
          </span>
          <span class="xs muted">Формула Narxoz: 0.3·РК1 + 0.3·РК2 + 0.4·Экзамен</span>
        </div>
      </section>

      <div class="stack-sm">
        ${data.rows.map(({ subject, g, admission, total, grade, failedAdmission, failedExam }) => `
          <article class="card stack-sm" style="padding:14px 16px">
            <div class="between" style="flex-wrap:wrap">
              <div>
                <strong>${esc(subject.name)}</strong>
                <div class="xs muted">Рейтинг допуска: <strong>${admission.toFixed(1)}%</strong> · Итог: <strong>${total.toFixed(1)}%</strong></div>
              </div>
              <div class="row" style="gap:6px">
                ${failedAdmission ? '<span class="badge badge-crimson">Недопуск (&lt;50%)</span>' : ''}
                ${failedExam ? '<span class="badge badge-crimson">Экзамен &lt;50%</span>' : ''}
                <span class="badge badge-${grade.color}">${grade.letter} · ${grade.gpa.toFixed(2)}</span>
              </div>
            </div>
            <div class="row" style="gap:8px;flex-wrap:nowrap">
              <div class="field"><label class="xs">РК1</label><input class="input" type="number" min="0" max="100" value="${g.rk1}" data-g-sub="${subject.id}" data-g-field="rk1"></div>
              <div class="field"><label class="xs">РК2</label><input class="input" type="number" min="0" max="100" value="${g.rk2}" data-g-sub="${subject.id}" data-g-field="rk2"></div>
              <div class="field"><label class="xs">Экзамен</label><input class="input" type="number" min="0" max="100" value="${g.exam}" data-g-sub="${subject.id}" data-g-field="exam"></div>
              <div class="field" style="max-width:74px"><label class="xs">Кред.</label><input class="input" type="number" min="1" max="12" value="${g.credits}" data-g-sub="${subject.id}" data-g-field="credits"></div>
            </div>
          </article>
        `).join('')}
      </div>

      <!-- Быстрый калькулятор: сколько нужно на экзамене -->
      <section class="card stack-sm">
        <h3>Сколько нужно набрать на экзамене?</h3>
        <p class="xs muted">Введи текущие РК1 и РК2 любого предмета — сразу увидишь порог на A, B и стипендию.</p>
        <div class="row">
          <div class="field" style="flex:1"><label for="q-rk1">РК1</label><input class="input" type="number" id="q-rk1" min="0" max="100" value="78"></div>
          <div class="field" style="flex:1"><label for="q-rk2">РК2</label><input class="input" type="number" id="q-rk2" min="0" max="100" value="84"></div>
        </div>
        <div id="q-rk-out" class="stack-sm"></div>
      </section>
    </div>
  `;

  host.querySelectorAll('[data-g-sub]').forEach((inp) =>
    inp.addEventListener('change', () => {
      const val = Math.max(0, Math.min(100, Number(inp.value) || 0));
      updateSubjectGrade(inp.dataset.gSub, { [inp.dataset.gField]: val });
      renderFocusHub(rootContainer);
    })
  );

  const calcQuick = () => {
    const rk1 = Math.max(0, Math.min(100, Number(host.querySelector('#q-rk1')?.value) || 0));
    const rk2 = Math.max(0, Math.min(100, Number(host.querySelector('#q-rk2')?.value) || 0));
    const adm = (rk1 + rk2) / 2;
    const base = rk1 * 0.3 + rk2 * 0.3;
    const out = host.querySelector('#q-rk-out');
    if (!out) return;
    if (adm < 50) {
      out.innerHTML = `<div class="announce-bar"><strong>Недопуск (${adm.toFixed(1)}%)</strong>Среднее РК1 + РК2 должно быть не ниже 50%.</div>`;
      return;
    }
    const goals = [
      { label: 'A (95+ · 4.00)', need: 95 },
      { label: 'A− (90+ · 3.67)', need: 90 },
      { label: 'B (80+ · 3.00)', need: 80 },
      { label: 'C+ (70+ · стипендия)', need: 70 },
      { label: 'Проходной (50+)', need: 50 },
    ];
    out.innerHTML = goals.map((tg) => {
      const needEx = Math.ceil((tg.need - base) / 0.4);
      const clamped = Math.max(50, needEx);
      const badge = needEx > 100
        ? `<span class="badge">недостижимо (${needEx}%)</span>`
        : `<span class="badge ${clamped <= 60 ? 'badge-green' : clamped <= 80 ? 'badge-amber' : 'badge-crimson'}">нужно ${clamped}% на экзамене</span>`;
      return `<div class="user-row"><strong class="small">${tg.label}</strong>${badge}</div>`;
    }).join('');
  };
  host.querySelector('#q-rk1')?.addEventListener('input', calcQuick);
  host.querySelector('#q-rk2')?.addEventListener('input', calcQuick);
  calcQuick();
}

function renderAbsencesSection(host, rootContainer) {
  const data = computeSemesterGPA();
  host.innerHTML = `
    <div class="stack">
      <div class="card-subtle row" style="gap:10px">
        <span style="color:var(--amber)">${icon('alert', 19)}</span>
        <p class="xs muted"><strong>Retake Alert (правило 20%):</strong> отмечай пропущенные пары по каждому предмету, чтобы точно знать, сколько пропусков ещё безопасно.</p>
      </div>

      <div class="stack-sm">
        ${data.rows.map(({ subject, g }) => {
          const maxA = Math.max(1, Number(g.maxAbsences) || 6);
          const abs = Math.max(0, Number(g.absences) || 0);
          const pct = Math.min(100, Math.round((abs / maxA) * 100));
          const left = Math.max(0, maxA - abs);
          const color = abs >= maxA ? 'var(--crimson)' : abs >= maxA - 1 ? 'var(--amber)' : 'var(--green)';
          return `
            <article class="card stack-sm" style="padding:14px 16px">
              <div class="between">
                <div>
                  <strong>${esc(subject.name)}</strong>
                  <div class="xs muted">
                    ${abs >= maxA
                      ? '<strong style="color:var(--crimson-strong)">Лимит превышен — риск Retake!</strong>'
                      : `Осталось безопасных пропусков: <strong>${left}</strong> из ${maxA}`}
                  </div>
                </div>
                <div class="row" style="gap:6px;flex-wrap:nowrap">
                  <button type="button" class="btn btn-icon btn-secondary" data-abs-dec="${subject.id}">−</button>
                  <span class="mono" style="min-width:44px;text-align:center;font-weight:800">${abs}/${maxA}</span>
                  <button type="button" class="btn btn-icon btn-soft" data-abs-inc="${subject.id}">+</button>
                </div>
              </div>
              <div class="abs-bar"><i style="width:${pct}%;background:${color}"></i></div>
            </article>
          `;
        }).join('')}
      </div>
    </div>
  `;

  host.querySelectorAll('[data-abs-inc]').forEach((b) =>
    b.addEventListener('click', () => {
      haptic('medium');
      const id = b.dataset.absInc;
      const cur = db.personal.grades[id]?.absences || 0;
      updateSubjectGrade(id, { absences: cur + 1 });
      renderFocusHub(rootContainer);
    })
  );
  host.querySelectorAll('[data-abs-dec]').forEach((b) =>
    b.addEventListener('click', () => {
      haptic('light');
      const id = b.dataset.absDec;
      const cur = db.personal.grades[id]?.absences || 0;
      updateSubjectGrade(id, { absences: Math.max(0, cur - 1) });
      renderFocusHub(rootContainer);
    })
  );
}

function renderFocusSection(host, rootContainer) {
  const rem = getRem();
  const pct = (rem / focusState.totalSec) * 100;
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const k = todayKey(-(6 - i));
    const d = new Date(Date.now() - (6 - i) * 86400000);
    return {
      label: d.toLocaleDateString('ru-RU', { weekday: 'short' }),
      mins: db.personal.focusDays?.[k] || 0,
    };
  });

  host.innerHTML = `
    <div class="two-col">
      <section class="card" style="text-align:center">
        <div class="row" style="justify-content:center;gap:6px;margin-bottom:10px">
          ${[15, 25, 50].map((m) => `
            <button type="button" class="btn btn-sm ${focusState.presetMin === m ? 'btn-soft' : 'btn-ghost'}" data-preset="${m}">${m} мин</button>
          `).join('')}
        </div>

        <select class="select" id="focus-sub-sel" style="max-width:260px;margin:0 auto 6px" aria-label="Предмет фокуса">
          ${SUBJECTS.map((s) => `<option value="${s.id}" ${s.id === focusState.subjectId ? 'selected' : ''}>Учу: ${esc(s.short)}</option>`).join('')}
        </select>

        <div class="focus-ring" id="focus-ring" style="--pct:${pct}">
          <div class="focus-digits" id="focus-digits">${fmt(rem)}</div>
        </div>

        <div class="row" style="justify-content:center;margin-top:10px">
          <button type="button" class="btn btn-primary" style="min-width:150px" id="focus-toggle">
            ${focusState.running ? `${icon('pause', 16)} Пауза` : `${icon('play', 16)} Старт`}
          </button>
          <button type="button" class="btn btn-ghost" id="focus-reset">${icon('rotate', 16)} Сброс</button>
        </div>

        <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line)">
          <p class="xs muted" style="margin-bottom:8px">Офлайн-звук для концентрации (Web Audio):</p>
          <div class="row" style="justify-content:center;gap:6px">
            ${[['off', 'Тишина'], ['brown', 'Глубокий'], ['rain', 'Дождь'], ['lofi', 'Warm Lo-Fi']].map(([k, l]) => `
              <button type="button" class="btn btn-sm ${focusState.noise === k ? 'btn-soft' : 'btn-secondary'}" data-noise="${k}">${l}</button>
            `).join('')}
          </div>
        </div>
      </section>

      <section class="card stack">
        <div class="between">
          <h3>Активность за 7 дней</h3>
          <span class="badge badge-crimson">${db.personal.focusMin || 0} мин всего</span>
        </div>
        <div class="streak-row">
          ${last7.map((d) => `
            <div class="streak-day ${d.mins > 0 ? 'hit' : ''}">
              <div>${esc(d.label)}</div>
              <div class="mono" style="margin-top:4px;font-weight:800">${d.mins}м</div>
            </div>
          `).join('')}
        </div>
        <div class="stack-sm" style="padding-top:8px;border-top:1px solid var(--line)">
          <p class="xs muted" style="font-weight:750">Минуты по предметам:</p>
          ${SUBJECTS.map((s) => {
            const m = db.personal.focusBySub?.[s.id] || 0;
            return `<div class="user-row"><span class="small">${esc(s.short)}</span><strong class="mono small">${m} мин</strong></div>`;
          }).join('')}
        </div>
      </section>
    </div>
  `;

  host.querySelector('#focus-sub-sel')?.addEventListener('change', (e) => { focusState.subjectId = e.target.value; });
  host.querySelectorAll('[data-preset]').forEach((b) =>
    b.addEventListener('click', () => {
      const m = Number(b.dataset.preset);
      focusState.presetMin = m;
      focusState.totalSec = m * 60;
      focusState.remainingSec = m * 60;
      focusState.running = false;
      focusState.endAt = null;
      renderFocusHub(rootContainer);
    })
  );
  host.querySelector('#focus-toggle')?.addEventListener('click', () => {
    haptic('medium');
    if (focusState.running) {
      focusState.remainingSec = getRem();
      focusState.running = false;
      focusState.endAt = null;
    } else {
      focusState.running = true;
      focusState.endAt = Date.now() + focusState.remainingSec * 1000;
    }
    renderFocusHub(rootContainer);
  });
  host.querySelector('#focus-reset')?.addEventListener('click', () => {
    focusState.running = false;
    focusState.endAt = null;
    focusState.remainingSec = focusState.totalSec;
    renderFocusHub(rootContainer);
  });
  host.querySelectorAll('[data-noise]').forEach((b) =>
    b.addEventListener('click', () => {
      haptic('selection');
      startAmbient(b.dataset.noise);
      renderFocusHub(rootContainer);
    })
  );
}
