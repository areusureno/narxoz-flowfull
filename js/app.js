// Главная точка входа Narxoz Flow: инициализация, роутинг, смена темы и Service Worker
import { initDB, getUser, isAdmin } from './db.js';
import { renderAuth, renderToday, renderLearn, renderTasks, renderProfile, showToast } from './views.js';
import { renderFocusView } from './focus.js';

const appEl = document.getElementById('app');

function setTheme(next) {
  const theme = next === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('nf_theme', theme); } catch {}
  const meta = document.getElementById('meta-theme-color');
  if (meta) meta.content = theme === 'dark' ? '#0A0B0E' : '#FFFFFF';
  const btn = document.getElementById('theme-btn');
  if (btn) btn.textContent = theme === 'dark' ? '☀️' : '🌙';
}

function toggleTheme() {
  setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
}

document.getElementById('theme-btn')?.addEventListener('click', toggleTheme);
setTheme(document.documentElement.dataset.theme || 'light');

function parseRoute() {
  const raw = (location.hash || '#today').slice(1);
  const segs = (raw.split('?')[0] || 'today').split('/').filter(Boolean).map(decodeURIComponent);
  return { name: segs[0] || 'today', segs };
}

function render() {
  const user = getUser();
  const badge = document.getElementById('role-badge');
  if (badge) badge.hidden = !isAdmin();

  if (!user) {
    renderAuth(appEl, () => {
      location.hash = '#today';
      render();
    });
    return;
  }

  document.body.classList.remove('auth-mode');
  const { name, segs } = parseRoute();

  document.querySelectorAll('[data-nav]').forEach((a) => {
    if (a.dataset.nav === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });

  if (name === 'today') renderToday(appEl);
  else if (name === 'learn') renderLearn(appEl, segs[1], segs[2]);
  else if (name === 'tasks') renderTasks(appEl);
  else if (name === 'focus') renderFocusView(appEl, showToast);
  else if (name === 'profile') renderProfile(appEl, () => render(), toggleTheme);
  else renderToday(appEl);
}

// Автообновление прогресса текущей пары раз в 30 секунд на экране «Сегодня»
setInterval(() => {
  if (getUser() && parseRoute().name === 'today') renderToday(appEl);
}, 30000);

window.addEventListener('hashchange', () => {
  render();
  window.scrollTo({ top: 0, behavior: 'instant' });
});

initDB().then(() => {
  render();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./service-worker.js').catch(() => {});
  }
});
