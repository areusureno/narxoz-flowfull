// Общие UI-утилиты: экранирование, тосты, шторки, конфетти, подсветка Java, KaTeX, шкала оценок Narxoz
import { icon } from './icons.js';
import { haptic } from './telegram.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

let toastTimer = null;
export function showToast(msg, tone = 'light') {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  haptic(tone);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

export function openSheet(title, html, onBind) {
  const bg = document.getElementById('sheet-bg');
  const sh = document.getElementById('sheet');
  if (!bg || !sh) return;
  haptic('light');
  sh.innerHTML = `
    <div class="sheet-handle" aria-hidden="true"></div>
    <div class="between" style="margin-bottom:14px">
      <h2>${esc(title)}</h2>
      <button type="button" class="btn btn-icon btn-ghost" data-close-sheet aria-label="Закрыть">${icon('x', 18)}</button>
    </div>
    ${html}
  `;
  bg.hidden = false;
  document.body.classList.add('no-scroll');
  requestAnimationFrame(() => bg.classList.add('open'));
  sh.querySelector('[data-close-sheet]')?.addEventListener('click', closeSheet);
  if (onBind) onBind(sh);
}

export function closeSheet() {
  const bg = document.getElementById('sheet-bg');
  if (!bg || bg.hidden) return;
  bg.classList.remove('open');
  document.body.classList.remove('no-scroll');
  setTimeout(() => { bg.hidden = true; }, 200);
}

document.getElementById('sheet-bg')?.addEventListener('click', (e) => {
  if (e.target.id === 'sheet-bg') closeSheet();
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeSheet();
});

export function celebrateConfetti() {
  const host = document.getElementById('confetti-layer');
  if (!host) return;
  haptic('success');
  const colors = ['#C8102E', '#10B981', '#F59E0B', '#2563EB', '#7C3AED'];
  for (let i = 0; i < 28; i++) {
    const p = document.createElement('span');
    p.className = 'confetti-piece';
    p.style.left = `${Math.random() * 100}%`;
    p.style.background = colors[i % colors.length];
    p.style.animationDelay = `${(Math.random() * 0.35).toFixed(2)}s`;
    p.style.transform = `rotate(${Math.random() * 360}deg)`;
    host.appendChild(p);
    setTimeout(() => p.remove(), 1700);
  }
}

// Подсветка Java-кода (без внешних зависимостей, 100% безопасно после esc)
export function highlightJava(raw) {
  let code = esc(raw);
  const placeholders = [];
  const toTag = (idx) => {
    let n = idx;
    let s = '';
    do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
    return `\u0000JPH${s}JPH\u0000`;
  };
  const keep = (html) => {
    const tag = toTag(placeholders.length);
    placeholders.push([tag, html]);
    return tag;
  };
  // Комментарии и строки прячем первыми (буквенные маркеры не задеваются регэкспом чисел)
  code = code.replace(/(\/\/[^\n]*)/g, (m) => keep(`<span class="tok-cm">${m}</span>`));
  code = code.replace(/(&quot;[^&]*?&quot;|&#39;[^&]*?&#39;)/g, (m) => keep(`<span class="tok-str">${m}</span>`));
  // Ключевые слова и типы
  code = code.replace(/\b(import|public|private|protected|class|static|void|return|if|else|for|while|do|switch|case|break|continue|new|try|catch|final|true|false|null)\b/g,
    '<span class="tok-kw">$1</span>');
  code = code.replace(/\b(int|long|double|float|boolean|char|byte|short|String|Scanner|System|Math|Arrays|ArrayList)\b/g,
    '<span class="tok-type">$1</span>');
  code = code.replace(/\b(\d+(?:_\d+)*(?:\.\d+)?L?)\b/g, '<span class="tok-num">$1</span>');
  for (const [tag, html] of placeholders) code = code.replace(tag, html);
  return code;
}

// Рендер блока формулы / кода с авто-KaTeX (если есть LaTeX) и кнопкой копирования
export function renderFormulaBlock(text, isCode = false) {
  const raw = String(text ?? '');
  if (isCode) {
    return `
      <div class="formula-box code-box">
        <button type="button" class="copy-code-btn" data-copy-text="${esc(raw)}">${icon('copy', 13)} Копировать</button>
        <code>${highlightJava(raw)}</code>
      </div>
    `;
  }
  const hasLatex = /(\\[a-zA-Z]+|\$\$)/.test(raw);
  if (hasLatex && window.katex) {
    try {
      const cleaned = raw.replace(/^\$\$|\$\$$/g, '').trim();
      const rendered = window.katex.renderToString(cleaned, { displayMode: true, throwOnError: false });
      return `<div class="formula-box">${rendered}</div>`;
    } catch {}
  }
  return `<div class="formula-box">${esc(raw)}</div>`;
}

export function bindCopyButtons(root) {
  root.querySelectorAll('[data-copy-text]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      try {
        await navigator.clipboard.writeText(btn.dataset.copyText || '');
        showToast('Скопировано в буфер');
      } catch {
        showToast('Не удалось скопировать');
      }
    });
  });
}

export function formatDue(iso) {
  if (!iso) return { text: '', urgent: false, overdue: false, diffDays: null };
  try {
    const d = new Date(`${iso}T00:00:00`);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diff = Math.round((d - today) / 86400000);
    const label = d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
    if (diff < 0) return { text: `${label} (просрочено ${Math.abs(diff)} дн.)`, urgent: true, overdue: true, diffDays: diff };
    if (diff === 0) return { text: `${label} · сегодня!`, urgent: true, overdue: false, diffDays: 0 };
    if (diff === 1) return { text: `${label} · завтра`, urgent: true, overdue: false, diffDays: 1 };
    if (diff <= 3) return { text: `${label} · через ${diff} дн.`, urgent: true, overdue: false, diffDays: diff };
    if (diff <= 7) return { text: `${label} · через ${diff} дн.`, urgent: false, overdue: false, diffDays: diff };
    return { text: label, urgent: false, overdue: false, diffDays: diff };
  } catch {
    return { text: iso, urgent: false, overdue: false, diffDays: null };
  }
}

// Определяет, «горит» ли дедлайн (просрочено / сегодня / завтра / <= 3 дней / статус missing в Canvas)
export function isBurningTask(tk) {
  if (!tk) return false;
  if (tk.submissionState === 'missing') return true;
  if (!tk.due) return false;
  const d = formatDue(tk.due);
  return Boolean(d.overdue || (typeof d.diffDays === 'number' && d.diffDays <= 3));
}

// Официальная шкала оценок вузов РК / Narxoz (ECTS → GPA 4.0)
export function calcNarxozGrade(totalScore) {
  const s = Math.round(Number(totalScore) || 0);
  if (s >= 95) return { letter: 'A', gpa: 4.0, color: 'green' };
  if (s >= 90) return { letter: 'A−', gpa: 3.67, color: 'green' };
  if (s >= 85) return { letter: 'B+', gpa: 3.33, color: 'green' };
  if (s >= 80) return { letter: 'B', gpa: 3.0, color: 'blue' };
  if (s >= 75) return { letter: 'B−', gpa: 2.67, color: 'blue' };
  if (s >= 70) return { letter: 'C+', gpa: 2.33, color: 'amber' };
  if (s >= 65) return { letter: 'C', gpa: 2.0, color: 'amber' };
  if (s >= 60) return { letter: 'C−', gpa: 1.67, color: 'amber' };
  if (s >= 55) return { letter: 'D+', gpa: 1.33, color: 'crimson' };
  if (s >= 50) return { letter: 'D', gpa: 1.0, color: 'crimson' };
  return { letter: 'F', gpa: 0.0, color: 'crimson' };
}

export function initialsOf(name) {
  const parts = String(name || 'NF').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'NF';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

// Кольцо прогресса в стиле Spatial SuperApp / Apple Fitness (SVG, без зависимостей)
export function renderRingSVG({ pct = 0, size = 54, stroke = 5.5, color = 'var(--crimson)', label = '', sub = '' } = {}) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - clamped / 100);
  return `
    <div class="ring-box" style="width:${size}px;height:${size}px">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
        <circle class="ring-track" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" />
        <circle class="ring-fill" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}"
          stroke="${color}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" />
      </svg>
      <div class="ring-center">
        <strong>${esc(label)}</strong>
        ${sub ? `<span>${esc(sub)}</span>` : ''}
      </div>
    </div>
  `;
}
