// Вспомогательные UI-утилиты Narxoz Flow 4.0:
// экранирование, тосты, bottom-sheet, конфетти, KaTeX, Java-подсветка, анонимные имена «Имя Ф.», подсказки
import { icon } from './icons.js';
import { getLang } from './i18n.js';

export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Анонимный формат публичного имени: строго «Имя + первая буква фамилии + точка» (например «Алихан К.»)
export function formatShortPublicName(raw) {
  const clean = String(raw || '').trim();
  if (!clean || /@/.test(clean) || /^[smd]\d{4,}$/i.test(clean)) return 'Студент N.';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 18);
  // Если 3 слова в порядке СНГ/DU («Фамилия Имя Отчество»), имя — второе слово, фамилия — первое
  if (parts.length >= 3) {
    const first = parts[1];
    const lastInit = parts[0][0] ? `${parts[0][0].toUpperCase()}.` : '';
    return `${first} ${lastInit}`.trim();
  }
  // 2 слова («Имя Фамилия»)
  const first = parts[0];
  const lastInit = parts[1][0] ? `${parts[1][0].toUpperCase()}.` : '';
  return `${first} ${lastInit}`.trim();
}

export function renderHintBox(text, { iconName = 'spark', compact = false } = {}) {
  return `<div class="nf-hint${compact ? ' nf-hint-compact' : ''}">
    <span class="nf-hint-ic">${icon(iconName, 14)}</span>
    <span>${esc(text)}</span>
  </div>`;
}

let toastTimer = null;
export function showToast(msg, tone = 'light') {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.className = `toast show${tone === 'success' ? ' success' : tone === 'error' ? ' error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 2800);
}

let sheetCleanup = null;
export function openSheet(title, html, onBind) {
  const bg = document.getElementById('sheet-bg');
  const box = document.getElementById('sheet');
  if (!bg || !box) return;
  box.innerHTML = `
    <div class="sheet-handle"></div>
    <div class="sheet-head">
      <h2>${esc(title)}</h2>
      <button type="button" class="btn btn-icon btn-ghost" data-close-sheet aria-label="Закрыть">${icon('x', 18)}</button>
    </div>
    <div class="sheet-body">${html}</div>`;
  bg.hidden = false;
  document.body.classList.add('no-scroll');
  requestAnimationFrame(() => bg.classList.add('open'));
  const close = () => closeSheet();
  box.querySelector('[data-close-sheet]')?.addEventListener('click', close);
  const onBg = (e) => { if (e.target === bg) close(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  bg.addEventListener('click', onBg);
  window.addEventListener('keydown', onKey);
  sheetCleanup = () => {
    bg.removeEventListener('click', onBg);
    window.removeEventListener('keydown', onKey);
  };
  if (typeof onBind === 'function') onBind(box, close);
  box.focus();
}

export function closeSheet() {
  const bg = document.getElementById('sheet-bg');
  if (!bg) return;
  bg.classList.remove('open');
  document.body.classList.remove('no-scroll');
  if (sheetCleanup) { sheetCleanup(); sheetCleanup = null; }
  setTimeout(() => {
    if (!bg.classList.contains('open')) bg.hidden = true;
  }, 200);
}

export function celebrateConfetti() {
  const layer = document.getElementById('confetti-layer');
  if (!layer || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#FF244E', '#10B981', '#F59E0B', '#38BDF8', '#C084FC'];
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 24; i++) {
    const p = document.createElement('i');
    p.className = 'confetti-piece';
    p.style.left = `${12 + Math.random() * 76}%`;
    p.style.background = colors[i % colors.length];
    p.style.animationDelay = `${Math.random() * 0.22}s`;
    frag.appendChild(p);
  }
  layer.innerHTML = '';
  layer.appendChild(frag);
  setTimeout(() => { layer.innerHTML = ''; }, 1350);
}

export function highlightJava(raw) {
  const ph = [];
  const hold = (cls, txt) => {
    const idx = ph.length;
    const tag = idx.toString(26).replace(/[0-9a-p]/g, (ch) => String.fromCharCode(65 + parseInt(ch, 26)));
    ph.push(`<span class="${cls}">${txt}</span>`);
    return `\u0000JPH${tag}JPH\u0000`;
  };
  let s = esc(raw);
  s = s.replace(/\/\*[\s\S]*?\*\//g, (m) => hold('tok-com', m));
  s = s.replace(/\/\/[^\n]*/g, (m) => hold('tok-com', m));
  s = s.replace(/&quot;(?:\\.|[^&]|&(?!quot;))*?&quot;/g, (m) => hold('tok-str', m));
  s = s.replace(/&#39;(?:\\.|[^&])*?&#39;/g, (m) => hold('tok-str', m));
  s = s.replace(/\b(public|private|protected|class|interface|extends|implements|static|final|void|int|double|float|long|boolean|char|byte|short|if|else|for|while|do|switch|case|default|break|continue|return|new|try|catch|finally|throw|throws|import|package|this|super|true|false|null)\b/g,
    '<span class="tok-kw">$1</span>');
  s = s.replace(/\b(String|System|Scanner|Math|Arrays|ArrayList|List|Map|HashMap|Integer|Double|Object|Exception|RuntimeException|StringBuilder)\b/g,
    '<span class="tok-ty">$1</span>');
  s = s.replace(/\b(\d+(?:\.\d+)?[fFdDlL]?)\b/g, '<span class="tok-num">$1</span>');
  s = s.replace(/\u0000JPH([A-Z]+)JPH\u0000/g, (_, tag) => {
    let idx = 0;
    for (let i = 0; i < tag.length; i++) idx = idx * 26 + (tag.charCodeAt(i) - 65);
    return ph[idx] || '';
  });
  return s;
}

export function renderFormulaBlock(text, isCode = false) {
  const raw = String(text || '');
  if (!raw.trim()) return '';
  if (isCode) {
    return `<div class="code-wrap">
      <button type="button" class="copy-btn" data-copy="${esc(raw)}">${icon('copy', 13)} Копировать</button>
      <pre class="code-block"><code>${highlightJava(raw)}</code></pre>
    </div>`;
  }
  const hasLatex = /\\[a-zA-Z]+|[_^]\{/.test(raw);
  if (hasLatex && window.katex) {
    try {
      const rendered = window.katex.renderToString(raw, { throwOnError: false, displayMode: false });
      return `<div class="formula-box">${rendered}</div>`;
    } catch {}
  }
  return `<div class="formula-box mono">${esc(raw)}</div>`;
}

export function bindCopyButtons(root) {
  root.querySelectorAll('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const text = btn.dataset.copy || '';
      try {
        await navigator.clipboard.writeText(text);
        showToast('Скопировано', 'success');
      } catch {
        showToast('Не удалось скопировать', 'error');
      }
    });
  });
}

export function formatDue(iso) {
  if (!iso) return { text: 'Без срока', cls: '' };
  const lang = getLang();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dt = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return { text: iso, cls: '' };
  const diff = Math.round((dt - today) / 86400000);
  if (diff < 0) return { text: lang === 'en' ? `Overdue ${Math.abs(diff)}d` : lang === 'kz' ? `${Math.abs(diff)} күн кешікті` : `Просрочено ${Math.abs(diff)} дн.`, cls: 'due-late' };
  if (diff === 0) return { text: lang === 'en' ? 'Today!' : lang === 'kz' ? 'Бүгін!' : 'Сегодня!', cls: 'due-soon' };
  if (diff === 1) return { text: lang === 'en' ? 'Tomorrow' : lang === 'kz' ? 'Ертең' : 'Завтра', cls: 'due-soon' };
  if (diff <= 3) return { text: lang === 'en' ? `In ${diff}d` : lang === 'kz' ? `${diff} күнде` : `Через ${diff} дн.`, cls: 'due-soon' };
  const locale = lang === 'en' ? 'en-US' : lang === 'kz' ? 'kk-KZ' : 'ru-RU';
  return { text: dt.toLocaleDateString(locale, { day: 'numeric', month: 'short' }), cls: '' };
}

export function isBurningTask(tk) {
  if (!tk) return false;
  if (!tk.due) return tk.submissionState === 'missing';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dt = new Date(`${tk.due}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return false;
  const diff = Math.round((dt - today) / 86400000);
  // Игнорируем старые незакрытые задания прошлого семестра (> 45 дней просрочки), чтобы не забивали «Горящие ДЗ»
  if (diff < -45) return false;
  return tk.submissionState === 'missing' || diff <= 3;
}

export function calcNarxozGrade(totalScore) {
  const s = Math.round(Number(totalScore) || 0);
  if (s >= 95) return { letter: 'A', gpa: 4.00, status: 'Отлично' };
  if (s >= 90) return { letter: 'A−', gpa: 3.67, status: 'Отлично' };
  if (s >= 85) return { letter: 'B+', gpa: 3.33, status: 'Хорошо' };
  if (s >= 80) return { letter: 'B', gpa: 3.00, status: 'Хорошо' };
  if (s >= 75) return { letter: 'B−', gpa: 2.67, status: 'Хорошо' };
  if (s >= 70) return { letter: 'C+', gpa: 2.33, status: 'Стипендия' };
  if (s >= 65) return { letter: 'C', gpa: 2.00, status: 'Удовл.' };
  if (s >= 60) return { letter: 'C−', gpa: 1.67, status: 'Удовл.' };
  if (s >= 55) return { letter: 'D+', gpa: 1.33, status: 'Порог' };
  if (s >= 50) return { letter: 'D', gpa: 1.00, status: 'Минимум' };
  return { letter: 'F', gpa: 0.00, status: 'Ретейк' };
}

export function initialsOf(name) {
  const clean = String(name || 'NF').trim();
  if (!clean) return 'NF';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

export function renderRingSVG({ pct = 0, size = 54, stroke = 5.5, color = 'var(--crimson)', label = '', sub = '' } = {}) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - clamped / 100);
  return `<div class="ring-wrap" style="width:${size}px;height:${size}px">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle class="ring-bg" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" />
      <circle class="ring-fill" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}"
        stroke="${color}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
        transform="rotate(-90 ${size / 2} ${size / 2})" />
    </svg>
    <div class="ring-label">
      <span class="mono">${esc(label || `${Math.round(clamped)}%`)}</span>
      ${sub ? `<small>${esc(sub)}</small>` : ''}
    </div>
  </div>`;
}
