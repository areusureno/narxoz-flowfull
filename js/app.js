// Главная точка входа Narxoz Flow 2.0: роутинг, Telegram Mini App, без стены логина, плавные обновления
import { initDB, db, isAdmin, isAuthenticated, decodeScheduleShare, replacePersonalSchedule } from './db.js';
import { icon } from './icons.js';
import { applyStaticTranslations, cycleLang } from './i18n.js';
import { initTelegram, syncTelegramTheme, setTelegramBackButton, haptic } from './telegram.js';
import { initialsOf, showToast } from './ui.js';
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

function setTheme(next) {
  const theme = next === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('nf_theme', theme); } catch {}
  const meta = document.getElementById('meta-theme-color');
  if (meta) meta.content = theme === 'dark' ? '#090A0D' : '#FFFFFF';
  const btn = document.getElementById('theme-btn');
  if (btn) btn.innerHTML = icon(theme === 'dark' ? 'sun' : 'moon', 18);
  syncTelegramTheme(theme);
}

function toggleTheme() {
  haptic('light');
  setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
}

function refreshShellMeta() {
  const badge = document.getElementById('role-badge');
  if (badge) badge.hidden = !isAdmin();
  const groupSub = document.getElementById('brand-group-sub');
  if (groupSub) groupSub.textContent = db.profile.groupCode || 'Narxoz · IT';
  const initEl = document.getElementById('profile-avatar-initials');
  if (initEl) initEl.textContent = initialsOf(db.profile.displayName);
  const dot = document.getElementById('sync-dot');
  if (dot) {
    dot.classList.toggle('online', isAuthenticated() && db.cloudSchemaReady);
    dot.title = isAuthenticated() ? 'Облако синхронизировано' : 'Локальный режим';
  }
  applyStaticTranslations();
}

function parseRoute() {
  const raw = (location.hash || '#today').slice(1);
  if (raw.startsWith('import=')) {
    return { name: 'import', code: raw.slice('import='.length), segs: [] };
  }
  const segs = (raw.split('?')[0] || 'today').split('/').filter(Boolean).map(decodeURIComponent);
  return { name: segs[0] || 'today', segs };
}

function render() {
  refreshShellMeta();
  const route = parseRoute();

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
    renderToday(appEl);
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

  if (name === 'today') renderToday(appEl);
  else if (name === 'learn') renderLearn(appEl, segs[1], segs[2]);
  else if (name === 'teachers') renderTeachers(appEl, segs[1], segs[2]);
  else if (name === 'tasks') renderTasks(appEl);
  else if (name === 'focus') renderFocusHub(appEl);
  else if (name === 'profile') renderProfile(appEl, { onRefreshShell: refreshShellMeta, onToggleTheme: toggleTheme });
  else renderToday(appEl);
}

// События шапки
document.getElementById('theme-btn')?.addEventListener('click', toggleTheme);
document.getElementById('lang-btn')?.addEventListener('click', () => {
  haptic('selection');
  cycleLang();
  render();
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
setTheme(document.documentElement.dataset.theme || 'light');
applyStaticTranslations();

initDB().then(() => {
  render();
  maybeStartTourOnFirstVisit();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./service-worker.js').catch(() => {});
  }
});
