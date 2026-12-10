// Главная точка входа Narxoz Flow 3.0:
// - Стартовый Auth Gate (логин/пароль + Google + кнопка «Посмотреть без аккаунта»)
// - Две фирменные темы: Spatial SuperApp (яркий) и Obsidian Command Center (тёмный)
// - Единый роутинг с сохранением обратной совместимости всех ссылок и Telegram Mini App
import {
  initDB, db, isAdmin, isAuthenticated, shouldShowAuthGate,
  decodeScheduleShare, replacePersonalSchedule,
} from './db.js';
import { openAuthGate } from './auth-gate.js';
import { initDuExtensionBridge, decodeDuShare, applyDuSyncPayload } from './connectors/du.js';
import { icon } from './icons.js';
import { applyStaticTranslations, cycleLang } from './i18n.js';
import { initTelegram, syncTelegramTheme, setTelegramBackButton, haptic } from './telegram.js';
import { initialsOf, showToast, celebrateConfetti } from './ui.js';
import { renderToday, refreshTodayLiveCard } from './views/today.js';
import { renderLearn } from './views/learn.js';
import { renderTeachers } from './views/teachers.js';
import { renderTasks } from './views/tasks.js';
import { renderFocusHub } from './views/focus.js';
import { renderProfile } from './views/profile.js';
import { maybeStartTourOnFirstVisit } from './tour.js';

const appEl = document.getElementById('app');

// Инициализация иконок нижней панели
document.querySelectorAll('[data-ic]').forEach((el) => {
  el.innerHTML = icon(el.dataset.ic, 21);
});

export function normalizeTheme(val) {
  return (val === 'dark' || val === 'obsidian') ? 'obsidian' : 'spatial';
}

export function getTheme() {
  return normalizeTheme(document.documentElement.dataset.theme);
}

export function setTheme(next) {
  const theme = normalizeTheme(next);
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('nf_theme', theme); } catch {}
  const meta = document.getElementById('meta-theme-color');
  if (meta) meta.content = theme === 'obsidian' ? '#020203' : '#E2DFD7';
  const btn = document.getElementById('theme-btn');
  if (btn) {
    btn.innerHTML = icon(theme === 'obsidian' ? 'sun' : 'moon', 18);
    btn.title = theme === 'obsidian' ? 'Переключить на Spatial (тёплый светлый)' : 'Переключить на Obsidian (чёрный)';
  }
  syncTelegramTheme(theme === 'obsidian' ? 'dark' : 'light');
}

function toggleTheme() {
  haptic('light');
  setTheme(getTheme() === 'obsidian' ? 'spatial' : 'obsidian');
}

function refreshShellMeta() {
  const badge = document.getElementById('role-badge');
  if (badge) badge.hidden = !isAdmin();
  const groupSub = document.getElementById('brand-group-sub');
  if (groupSub) groupSub.textContent = db.profile.groupCode || 'Кибербезопасность · IT-1';
  const initEl = document.getElementById('profile-avatar-initials');
  if (initEl) initEl.textContent = initialsOf(db.profile.displayName);

  const authed = isAuthenticated();
  const loginPill = document.getElementById('login-pill-btn');
  if (loginPill) loginPill.hidden = authed;

  const dot = document.getElementById('sync-dot');
  if (dot) {
    dot.classList.toggle('online', authed && db.cloudSchemaReady);
    dot.title = authed ? 'Облако синхронизировано' : 'Режим без аккаунта';
  }
  applyStaticTranslations();
}

function launchAuthGate(allowClose = false) {
  openAuthGate({
    allowClose,
    getTheme,
    onToggleTheme: toggleTheme,
    onSuccess: () => {
      render();
      maybeStartTourOnFirstVisit();
    },
    onGuest: () => {
      render();
      maybeStartTourOnFirstVisit();
    },
  });
}

function parseRoute() {
  const raw = (location.hash || '#today').slice(1);
  if (raw.startsWith('import=')) {
    return { name: 'import', code: raw.slice('import='.length), segs: [] };
  }
  if (raw.startsWith('du-import=')) {
    return { name: 'du-import', code: raw.slice('du-import='.length), segs: [] };
  }
  const segs = (raw.split('?')[0] || 'today').split('/').filter(Boolean).map(decodeURIComponent);
  let name = segs[0] || 'today';
  if (name === 'courses') name = 'learn'; // 3.0 алиас для единого хаба Курсов
  return { name, segs };
}

function render() {
  refreshShellMeta();
  const route = parseRoute();

  // 1-клик импорт данных DU из Safari-закладки (#du-import=<base64url>)
  if (route.name === 'du-import' && route.code) {
    try {
      const payload = decodeDuShare(route.code);
      const sum = applyDuSyncPayload(payload);
      celebrateConfetti();
      showToast(
        `DU синхронизирован! ВСК-1: ${sum.gradesCount} · Явка: ${sum.attendanceCount}${sum.scheduleCount ? ` · Пар: ${sum.scheduleCount}` : ''}`,
        'success'
      );
    } catch (err) {
      showToast(`Не удалось прочитать данные DU: ${err.message}`, 'error');
    }
    history.replaceState(null, '', '#learn');
    renderLearn(appEl);
    return;
  }

  // 1-клик импорт расписания по ссылке #import=<base64>
  if (route.name === 'import' && route.code) {
    try {
      const lessons = decodeScheduleShare(route.code);
      replacePersonalSchedule(lessons);
      showToast(`Расписание друга применено (${lessons.length} пар)!`, 'success');
    } catch {
      showToast('Ссылка на расписание повреждена', 'error');
    }
    history.replaceState(null, '', '#today');
    renderToday(appEl, { onOpenAuthGate: () => launchAuthGate(true) });
    return;
  }

  const { name, segs } = route;
  document.querySelectorAll('[data-nav]').forEach((a) => {
    if (a.dataset.nav === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });

  // Telegram Native BackButton на вложенных экранах
  if (name === 'learn' && segs[2]) {
    setTelegramBackButton(true, () => { location.hash = `#learn/${segs[1]}`; });
  } else if (name === 'learn' && segs[1]) {
    setTelegramBackButton(true, () => { location.hash = '#learn'; });
  } else if (name === 'teachers' && segs[1] && segs[1] !== 'bank' && segs[1] !== 'profs') {
    setTelegramBackButton(true, () => { location.hash = '#teachers/profs'; });
  } else if (name === 'teachers' && segs[1] === 'bank' && segs[2]) {
    setTelegramBackButton(true, () => { location.hash = `#learn/${segs[2]}`; });
  } else if (name === 'profile') {
    setTelegramBackButton(true, () => { location.hash = '#today'; });
  } else {
    setTelegramBackButton(false);
  }

  if (name === 'today') {
    renderToday(appEl, { onOpenAuthGate: () => launchAuthGate(true) });
  } else if (name === 'learn') {
    renderLearn(appEl, segs[1], segs[2]);
  } else if (name === 'teachers') {
    renderTeachers(appEl, segs[1], segs[2]);
  } else if (name === 'tasks') {
    renderTasks(appEl);
  } else if (name === 'focus') {
    renderFocusHub(appEl);
  } else if (name === 'profile') {
    renderProfile(appEl, {
      onRefreshShell: refreshShellMeta,
      onToggleTheme: toggleTheme,
      onSetTheme: (next) => { setTheme(next); },
      getTheme,
      onOpenAuthGate: () => launchAuthGate(true),
    });
  } else {
    renderToday(appEl, { onOpenAuthGate: () => launchAuthGate(true) });
  }
}

// События шапки
document.getElementById('theme-btn')?.addEventListener('click', () => {
  toggleTheme();
  if (parseRoute().name === 'profile') render();
});
document.getElementById('lang-btn')?.addEventListener('click', () => {
  haptic('selection');
  cycleLang();
  render();
});
document.getElementById('login-pill-btn')?.addEventListener('click', () => {
  haptic('light');
  launchAuthGate(true);
});

// Точечное обновление прогресса пары раз в 20 секунд (без мерцания всего экрана!)
setInterval(() => {
  if (parseRoute().name === 'today') refreshTodayLiveCard();
}, 20000);

window.addEventListener('hashchange', () => {
  render();
  window.scrollTo({ top: 0, behavior: 'instant' });
});

initTelegram();
setTheme(document.documentElement.dataset.theme || 'obsidian');
applyStaticTranslations();
initDuExtensionBridge(() => render());

initDB().then(() => {
  render();
  if (shouldShowAuthGate()) {
    launchAuthGate(false);
  } else {
    maybeStartTourOnFirstVisit();
  }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
    if (isLocal) {
      navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => r.unregister())).catch(() => {});
    } else {
      navigator.serviceWorker.register('./service-worker.js').catch(() => {});
    }
  }
});
