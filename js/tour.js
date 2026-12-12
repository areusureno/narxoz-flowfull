// Интерактивный Spotlight-тур при первом заходе (5 коротких шагов + Skip в любой момент)
import { icon } from './icons.js';
import { esc } from './ui.js';
import { haptic } from './telegram.js';

const TOUR_KEY = 'nf4_tour_v1_done';

const STEPS = [
  {
    selector: '#td-onb-canvas',
    fallback: '#top-grades-btn',
    icon: 'award',
    title: 'Подключение Canvas / DU и Оценки',
    text: 'Подключи Canvas и DU за 30 секунд — и все твои курсы, дедлайны и живой GPA с «Спасателем стипендии» появятся сами (сверху справа всегда открывается шторка «Оценки»).',
  },
  {
    selector: '[data-nav="learn"]',
    icon: 'layers',
    title: 'Курсы, файлы и Закрыть РК за вечер',
    text: 'Внутри каждого курса — реальные оценки Canvas + DU, прямые ссылки на скачивание файлов, AI-конспекты и кнопка «Закрыть РК за вечер».',
  },
  {
    selector: '[data-nav="reg"]',
    icon: 'compass',
    title: 'Штаб Регистрации, Swap Board и Чаты',
    text: 'Собери План А / Б / В заранее без конфликтов, пользуйся Шпаргалкой дня Х в 1 клик, следи за статусом DU и общайся в чате своего потока.',
  },
  {
    selector: '[data-nav="teachers"]',
    icon: 'shield',
    title: 'Банк РК и Преподаватели (Имя Ф.)',
    text: 'Анонимная база реальных вопросов с сессий и РК + отзывы о преподавателях. Твоё имя всегда скрыто в формате «Имя Ф.».',
  },
  {
    selector: '#fab-ai-btn',
    fallback: '#fab-dock',
    icon: 'sparkles',
    title: 'Универсальный AI-Агент и Мини-Фокус',
    text: 'Справа снизу всегда под рукой AI-агент с историей чатов (знает твои ДЗ и оценки!) и компактный Фокус-таймер.',
  },
];

let activeIdx = -1;
let rootEl = null;

function findVisibleTarget(selector, fallback) {
  const pick = (sel) => {
    if (!sel) return null;
    const all = [...document.querySelectorAll(sel)];
    return all.find((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }) || null;
  };
  return pick(selector) || pick(fallback);
}

export function isTourDone() {
  try { return localStorage.getItem(TOUR_KEY) === '1'; } catch { return true; }
}

export function markTourDone() {
  try { localStorage.setItem(TOUR_KEY, '1'); } catch {}
}

export function closeTour(save = true) {
  if (save) markTourDone();
  activeIdx = -1;
  window.removeEventListener('resize', reposition);
  window.removeEventListener('keydown', onKey);
  if (rootEl) {
    rootEl.remove();
    rootEl = null;
  }
}

function onKey(e) {
  if (e.key === 'Escape') closeTour(true);
  else if (e.key === 'ArrowRight' || e.key === 'Enter') nextStep();
  else if (e.key === 'ArrowLeft' && activeIdx > 0) goToStep(activeIdx - 1);
}

function nextStep() {
  if (activeIdx + 1 >= STEPS.length) {
    haptic('success');
    closeTour(true);
  } else {
    haptic('light');
    goToStep(activeIdx + 1);
  }
}

function positionElements() {
  if (!rootEl || activeIdx < 0) return;
  const step = STEPS[activeIdx];
  const target = findVisibleTarget(step.selector, step.fallback);
  const spot = rootEl.querySelector('.tour-spot');
  const pop = rootEl.querySelector('.tour-pop');
  if (!spot || !pop) return;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pad = 7;

  if (target) {
    const r = target.getBoundingClientRect();
    const top = Math.max(4, r.top - pad);
    const left = Math.max(4, r.left - pad);
    const width = Math.min(vw - 8, r.width + pad * 2);
    const height = Math.min(vh - 8, r.height + pad * 2);

    spot.style.opacity = '1';
    spot.style.top = `${top}px`;
    spot.style.left = `${left}px`;
    spot.style.width = `${width}px`;
    spot.style.height = `${height}px`;

    // Умно размещаем карточку сверху или снизу от подсвеченного элемента
    const popRect = pop.getBoundingClientRect();
    const popW = Math.min(360, vw - 24);
    pop.style.width = `${popW}px`;
    const popH = popRect.height || 210;

    const spaceBelow = vh - (top + height) - 16;
    const spaceAbove = top - 16;
    let popTop;
    if (spaceBelow >= popH || spaceBelow >= spaceAbove) {
      popTop = Math.min(vh - popH - 14, top + height + 14);
    } else {
      popTop = Math.max(14, top - popH - 14);
    }
    const centerX = left + width / 2 - popW / 2;
    const popLeft = Math.max(12, Math.min(vw - popW - 12, centerX));
    pop.style.top = `${popTop}px`;
    pop.style.left = `${popLeft}px`;
  } else {
    spot.style.opacity = '0';
    const popW = Math.min(360, vw - 24);
    pop.style.width = `${popW}px`;
    pop.style.left = `${(vw - popW) / 2}px`;
    pop.style.top = `${Math.max(80, vh / 2 - 110)}px`;
  }
}

function reposition() {
  requestAnimationFrame(positionElements);
}

function goToStep(idx) {
  activeIdx = idx;
  const step = STEPS[idx];
  const target = findVisibleTarget(step.selector, step.fallback);
  if (target) {
    const r = target.getBoundingClientRect();
    if (r.top < 70 || r.bottom > window.innerHeight - 80) {
      try { target.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch {}
    }
  }

  const pop = rootEl.querySelector('.tour-pop');
  if (!pop) return;
  const isLast = idx === STEPS.length - 1;

  pop.innerHTML = `
    <div class="between" style="margin-bottom:10px">
      <div class="row" style="gap:6px">
        <span class="badge badge-crimson">Совет ${idx + 1} / ${STEPS.length}</span>
        <span class="tour-dots">${STEPS.map((_, i) => `<i class="${i === idx ? 'on' : ''}"></i>`).join('')}</span>
      </div>
      <button type="button" class="xs muted" id="tour-skip" style="font-weight:750;padding:4px 6px">Пропустить</button>
    </div>
    <div class="row" style="gap:9px;margin-bottom:6px;flex-wrap:nowrap">
      <span class="tour-ic">${icon(step.icon, 18)}</span>
      <h3 style="font-size:1.02rem">${esc(step.title)}</h3>
    </div>
    <p class="small muted" style="line-height:1.45;margin-bottom:14px">${esc(step.text)}</p>
    <div class="between">
      ${idx > 0 ? '<button type="button" class="btn btn-sm btn-ghost" id="tour-prev">← Назад</button>' : '<span></span>'}
      <button type="button" class="btn btn-sm btn-primary" id="tour-next">${isLast ? 'Погнали!' : 'Далее →'}</button>
    </div>
  `;

  pop.querySelector('#tour-skip')?.addEventListener('click', () => closeTour(true));
  pop.querySelector('#tour-prev')?.addEventListener('click', () => { haptic('light'); goToStep(idx - 1); });
  pop.querySelector('#tour-next')?.addEventListener('click', nextStep);

  reposition();
  setTimeout(reposition, 220);
}

export function startOnboardingTour({ force = false } = {}) {
  if (!force && isTourDone()) return;
  closeTour(false);

  rootEl = document.createElement('div');
  rootEl.className = 'tour-layer';
  rootEl.setAttribute('role', 'dialog');
  rootEl.setAttribute('aria-modal', 'true');
  rootEl.innerHTML = `
    <div class="tour-backdrop" id="tour-bg-click"></div>
    <div class="tour-spot" aria-hidden="true"></div>
    <div class="tour-pop view-in"></div>
  `;
  document.body.appendChild(rootEl);

  rootEl.querySelector('#tour-bg-click')?.addEventListener('click', () => closeTour(true));
  window.addEventListener('resize', reposition);
  window.addEventListener('keydown', onKey);

  goToStep(0);
}

export function maybeStartTourOnFirstVisit() {
  if (isTourDone()) return;
  // Запускаем мягко через 450мс после отрисовки «Сегодня»
  setTimeout(() => {
    if (!isTourDone() && (!location.hash || location.hash === '#today')) {
      startOnboardingTour({ force: false });
    }
  }, 450);
}
