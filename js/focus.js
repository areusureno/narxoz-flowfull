// Фокус-таймер (Pomodoro на Date.now() + офлайн фоновый шум Web Audio) и калькулятор РК/Экзамена
import { addFocusMinutes, getPersonal } from './db.js';

const focusState = {
  presetMin: 25,
  totalSec: 25 * 60,
  remainingSec: 25 * 60,
  endAt: null,
  running: false,
  noise: 'off', // 'off' | 'brown' | 'rain'
};

let tickId = null;
let audioCtx = null;
let noiseNode = null;
let noiseGain = null;

function getRem() {
  if (!focusState.running || !focusState.endAt) return focusState.remainingSec;
  return Math.max(0, Math.ceil((focusState.endAt - Date.now()) / 1000));
}

function fmt(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function startNoise(kind) {
  stopNoise();
  focusState.noise = kind;
  if (kind === 'off') return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    // Генерируем 3 секунды мягкого шума в буфере (офлайн, без аудиофайлов)
    const sr = audioCtx.sampleRate;
    const len = sr * 3;
    const buf = audioCtx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      if (kind === 'brown') {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.2;
      } else {
        // Мягкий дождь (фильтрованный розовый оттенок)
        last = 0.85 * last + 0.15 * white;
        data[i] = last * 1.4;
      }
    }
    noiseNode = audioCtx.createBufferSource();
    noiseNode.buffer = buf;
    noiseNode.loop = true;

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = kind === 'brown' ? 380 : 1200;

    noiseGain = audioCtx.createGain();
    noiseGain.gain.value = 0.14;

    noiseNode.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(audioCtx.destination);
    noiseNode.start();
  } catch {}
}

function stopNoise() {
  try { if (noiseNode) noiseNode.stop(); } catch {}
  noiseNode = null;
}

function chimeDone() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    [523.25, 659.25, 783.99].forEach((f, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.001, now + i * 0.16);
      g.gain.exponentialRampToValueAtTime(0.18, now + i * 0.16 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.45);
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start(now + i * 0.16);
      o.stop(now + i * 0.16 + 0.46);
    });
  } catch {}
}

function ensureTicker(onToast) {
  if (tickId) return;
  tickId = setInterval(() => {
    if (!focusState.running) return;
    const rem = getRem();
    updateFocusDOM(rem);
    if (rem <= 0) {
      focusState.running = false;
      focusState.remainingSec = focusState.totalSec;
      focusState.endAt = null;
      stopNoise();
      focusState.noise = 'off';
      addFocusMinutes(focusState.presetMin);
      chimeDone();
      try { navigator.vibrate?.([140, 60, 140]); } catch {}
      if (onToast) onToast(`Отлично! +${focusState.presetMin} мин в копилку учёбы`);
      const host = document.getElementById('focus-view-root');
      if (host) renderFocusView(host, onToast);
    }
  }, 400);
}

function updateFocusDOM(rem) {
  const digits = document.getElementById('focus-digits');
  const ring = document.getElementById('focus-ring');
  if (digits) digits.textContent = fmt(rem);
  if (ring) ring.style.setProperty('--pct', String((rem / focusState.totalSec) * 100));
}

export function renderFocusView(container, onToast) {
  ensureTicker(onToast);
  const rem = getRem();
  const pct = (rem / focusState.totalSec) * 100;
  const totalStudied = getPersonal().focusMin || 0;

  container.innerHTML = `
    <div id="focus-view-root" class="view-in stack">
      <div class="between">
        <div>
          <p class="eyebrow">Режим концентрации</p>
          <h1>Фокус и инструменты</h1>
        </div>
        <span class="badge badge-crimson">🔥 ${totalStudied} мин учёбы</span>
      </div>

      <section class="card" style="text-align:center">
        <div class="row" style="justify-content:center;margin-bottom:8px">
          ${[15, 25, 50].map((m) => `
            <button type="button" class="btn ${focusState.presetMin === m ? 'btn-soft' : 'btn-ghost'}" data-preset="${m}">${m} мин</button>
          `).join('')}
        </div>

        <div class="focus-ring" id="focus-ring" style="--pct:${pct}">
          <div class="focus-digits" id="focus-digits">${fmt(rem)}</div>
        </div>

        <div class="row" style="justify-content:center;margin-top:10px">
          <button type="button" class="btn btn-primary" style="min-width:160px" id="focus-toggle">
            ${focusState.running ? '⏸ Пауза' : '▶ Старт'}
          </button>
          <button type="button" class="btn btn-ghost" id="focus-reset">↻ Сброс</button>
        </div>

        <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--line)">
          <p class="small muted" style="margin-bottom:8px">Фоновый шум для учёбы (работает офлайн):</p>
          <div class="row" style="justify-content:center">
            ${[['off', '🔇 Тишина'], ['brown', '🌊 Глубокий шум'], ['rain', '🌧 Дождь']].map(([k, l]) => `
              <button type="button" class="btn ${focusState.noise === k ? 'btn-soft' : 'btn-secondary'}" data-noise="${k}">${l}</button>
            `).join('')}
          </div>
        </div>
      </section>

      <!-- Аккуратная доп. фича: калькулятор РК1 / РК2 / Экзамен (Narxoz 30/30/40) -->
      <section class="card">
        <div class="between" style="margin-bottom:10px">
          <div>
            <h3>Калькулятор РК1 / РК2 / Экзамен</h3>
            <p class="small muted">Формула 0.3 · РК1 + 0.3 · РК2 + 0.4 · Экзамен</p>
          </div>
          <span class="badge">Утилита</span>
        </div>

        <div class="row" style="align-items:flex-end">
          <div class="field" style="flex:1;min-width:120px">
            <label for="rk1-in">РК1 (0–100)</label>
            <input class="input" type="number" id="rk1-in" min="0" max="100" value="75">
          </div>
          <div class="field" style="flex:1;min-width:120px">
            <label for="rk2-in">РК2 (0–100)</label>
            <input class="input" type="number" id="rk2-in" min="0" max="100" value="80">
          </div>
        </div>

        <div id="rk-out" style="margin-top:14px"></div>
      </section>
    </div>
  `;

  container.querySelectorAll('[data-preset]').forEach((b) =>
    b.addEventListener('click', () => {
      const m = Number(b.dataset.preset);
      focusState.presetMin = m;
      focusState.totalSec = m * 60;
      focusState.remainingSec = m * 60;
      focusState.running = false;
      focusState.endAt = null;
      renderFocusView(container, onToast);
    })
  );

  container.querySelector('#focus-toggle')?.addEventListener('click', () => {
    if (focusState.running) {
      focusState.remainingSec = getRem();
      focusState.running = false;
      focusState.endAt = null;
    } else {
      focusState.running = true;
      focusState.endAt = Date.now() + focusState.remainingSec * 1000;
    }
    renderFocusView(container, onToast);
  });

  container.querySelector('#focus-reset')?.addEventListener('click', () => {
    focusState.running = false;
    focusState.endAt = null;
    focusState.remainingSec = focusState.totalSec;
    renderFocusView(container, onToast);
  });

  container.querySelectorAll('[data-noise]').forEach((b) =>
    b.addEventListener('click', () => {
      startNoise(b.dataset.noise);
      renderFocusView(container, onToast);
    })
  );

  const calcRK = () => {
    const rk1 = Math.max(0, Math.min(100, Number(container.querySelector('#rk1-in')?.value) || 0));
    const rk2 = Math.max(0, Math.min(100, Number(container.querySelector('#rk2-in')?.value) || 0));
    const rating = (rk1 + rk2) / 2;
    const base = rk1 * 0.3 + rk2 * 0.3;
    const targets = [
      { label: 'A (95)', need: 95 },
      { label: 'A− (90)', need: 90 },
      { label: 'B (80)', need: 80 },
      { label: 'C (70 / стипендия)', need: 70 },
      { label: 'Проходной (50)', need: 50 },
    ];
    const out = container.querySelector('#rk-out');
    if (!out) return;
    if (rating < 50) {
      out.innerHTML = `<div class="announce-bar"><strong>Рейтинг допуска ${rating.toFixed(1)}%</strong>Нужно минимум 50% среднее за РК1 + РК2 для допуска к экзамену.</div>`;
      return;
    }
    out.innerHTML = `
      <p class="small muted" style="margin-bottom:8px">Рейтинг допуска: <strong>${rating.toFixed(1)}%</strong> (вклад в итог: <strong>${base.toFixed(1)}</strong> из 60)</p>
      <div class="stack" style="gap:8px">
        ${targets.map((tg) => {
          const examNeed = Math.ceil((tg.need - base) / 0.4);
          const clamped = Math.max(50, examNeed); // минимальный порог экзамена 50%
          const status = examNeed > 100
            ? `<span class="badge">недостижимо (${examNeed}%)</span>`
            : `<span class="badge ${clamped <= 60 ? 'badge-green' : clamped <= 80 ? 'badge-amber' : 'badge-crimson'}">нужно ${clamped}% на экзамене</span>`;
          return `<div class="user-row"><strong>${tg.label}</strong>${status}</div>`;
        }).join('')}
      </div>
    `;
  };
  container.querySelector('#rk1-in')?.addEventListener('input', calcRK);
  container.querySelector('#rk2-in')?.addEventListener('input', calcRK);
  calcRK();
}
