// Главная точка входа Narxoz Flow 4.0:
// - Ленивая загрузка экранов (dynamic import) -> 60fps без тормозов при старте
// - Независимая кнопка «Мои оценки» сверху справа
// - Правый нижний плавающий док: Мини-Фокус + Универсальный AI-Агент с историей
// - Полная анонимность (0 личных маркеров, формат «Имя Ф.») и полная мультиязычность RU/KZ/EN
import {
  initDB, db, isAdmin, isAuthenticated, shouldShowAuthGate,
  decodeScheduleShare, replacePersonalSchedule,
  applyExternalSession, captureReferralFromUrl, getLoginHandle,
} from './db.js';
import { CONFIG } from './config.js';
import { openAuthGate } from './auth-gate.js';
import { initDuExtensionBridge, decodeDuShare, applyDuSyncPayload } from './connectors/du.js';
import { icon } from './icons.js';
import { applyStaticTranslations, cycleLang } from './i18n.js';
import {
  initTelegram, isTelegram, getTelegramStartParam, tryTelegramWebAppAuth,
  syncTelegramTheme, setTelegramBackButton, haptic,
} from './telegram.js';
import { initialsOf, showToast, celebrateConfetti, closeSheet } from './ui.js';
import { openGradesDrawer, closeGradesDrawer, updateTopGradesBadge } from './widgets/grades-drawer.js';
import { renderFabDock, openFloatingFocus, toggleFloatingAI, closeFabPanels } from './widgets/fab-dock.js';
import { maybeStartTourOnFirstVisit } from './tour.js';

const appEl = document.getElementById('app');

// Кэш лениво загруженных модулей экранов
const viewCache = {};
async function loadView(key) {
  if (viewCache[key]) return viewCache[key];
  let mod;
  if (key === 'today') mod = await import('./views/today.js');
  else if (key === 'learn') mod = await import('./views/learn.js');
  else if (key === 'reg') mod = await import('./views/registration.js');
  else if (key === 'tasks') mod = await import('./views/tasks.js');
  else if (key === 'teachers') mod = await import('./views/teachers.js');
  else if (key === 'profile') mod = await import('./views/profile.js');
  else if (key === 'admin') mod = await import('./views/admin.js');
  viewCache[key] = mod;
  return mod;
}

// Инициализация иконок нижней панели
document.querySelectorAll('[data-ic]').forEach((el) => {
  el.innerHTML = icon(el.dataset.ic, 20);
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
    btn.title = theme === 'obsidian' ? 'Spatial (тёплый светлый)' : 'Obsidian (чёрный)';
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
  if (groupSub) groupSub.textContent = db.profile.groupCode || CONFIG.DEFAULT_GROUP;
  const initEl = document.getElementById('profile-avatar-initials');
  if (initEl) {
    const labelForInit = (db.profile.displayName && db.profile.displayName !== 'Студент')
      ? db.profile.displayName
      : (getLoginHandle() || 'NF');
    initEl.textContent = initialsOf(labelForInit);
  }

  const authed = isAuthenticated();
  const loginPill = document.getElementById('login-pill-btn');
  if (loginPill) loginPill.hidden = authed;

  const dot = document.getElementById('sync-dot');
  if (dot) {
    dot.classList.toggle('online', authed && db.cloudSchemaReady);
    dot.title = authed ? 'Облако синхронизировано' : 'Режим без аккаунта';
  }
  updateTopGradesBadge();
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
  if (raw.startsWith('import=')) return { name: 'import', code: raw.slice('import='.length), segs: [] };
  if (raw.startsWith('du-import=')) return { name: 'du-import', code: raw.slice('du-import='.length), segs: [] };
  const segs = (raw.split('?')[0] || 'today').split('/').filter(Boolean).map(decodeURIComponent);
  let name = segs[0] || 'today';
  if (name === 'courses') name = 'learn';
  if (name === 'registration') name = 'reg';
  return { name, segs };
}

let renderSeq = 0;

async function render() {
  const seq = ++renderSeq;
  refreshShellMeta();
  const route = parseRoute();

  // 1-клик импорт DU (#du-import=<base64url>)
  if (route.name === 'du-import' && route.code) {
    try {
      const payload = decodeDuShare(route.code);
      const sum = applyDuSyncPayload(payload);
      celebrateConfetti();
      showToast(`DU синхронизирован! ВСК-1: ${sum.gradesCount}${sum.scheduleCount ? ` · Пар: ${sum.scheduleCount}` : ''}`, 'success');
    } catch (err) {
      showToast(`Не удалось прочитать данные DU: ${err.message}`, 'error');
    }
    history.replaceState(null, '', '#learn');
    const mod = await loadView('learn');
    if (seq === renderSeq) mod.renderLearn(appEl);
    updateTopGradesBadge();
    return;
  }

  // 1-клик импорт расписания (#import=<base64>)
  if (route.name === 'import' && route.code) {
    try {
      const lessons = decodeScheduleShare(route.code);
      replacePersonalSchedule(lessons);
      showToast(`Расписание применено (${lessons.length} пар)!`, 'success');
    } catch {
      showToast('Ссылка на расписание повреждена', 'error');
    }
    history.replaceState(null, '', '#today');
    const mod = await loadView('today');
    if (seq === renderSeq) mod.renderToday(appEl, { onOpenAuthGate: () => launchAuthGate(true) });
    return;
  }

  // Старый алиас #focus -> открываем компактный Мини-Фокус справа снизу
  if (route.name === 'focus') {
    history.replaceState(null, '', '#today');
    openFloatingFocus();
    const mod = await loadView('today');
    if (seq === renderSeq) mod.renderToday(appEl, { onOpenAuthGate: () => launchAuthGate(true) });
    return;
  }

  const { name, segs } = route;
  document.querySelectorAll('[data-nav]').forEach((a) => {
    if (a.dataset.nav === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });

  // Telegram Native BackButton
  if (name === 'learn' && segs[2]) {
    setTelegramBackButton(true, () => { location.hash = `#learn/${segs[1]}`; });
  } else if (name === 'learn' && segs[1]) {
    setTelegramBackButton(true, () => { location.hash = '#learn'; });
  } else if (name === 'teachers' && segs[1] && segs[1] !== 'bank' && segs[1] !== 'profs') {
    setTelegramBackButton(true, () => { location.hash = '#teachers/profs'; });
  } else if (name === 'profile' || name === 'admin') {
    setTelegramBackButton(true, () => { location.hash = '#today'; });
  } else {
    setTelegramBackButton(false);
  }

  try {
    if (name === 'learn') {
      const mod = await loadView('learn');
      if (seq === renderSeq) await mod.renderLearn(appEl, segs[1] || null, segs[2] || null);
    } else if (name === 'reg') {
      const mod = await loadView('reg');
      if (seq === renderSeq) await mod.renderRegistration(appEl, segs[1] || null, segs[2] || null);
    } else if (name === 'teachers') {
      const mod = await loadView('teachers');
      if (seq === renderSeq) mod.renderTeachers(appEl, segs[1] || null, segs[2] || null);
    } else if (name === 'tasks') {
      const mod = await loadView('tasks');
      if (seq === renderSeq) mod.renderTasks(appEl);
    } else if (name === 'admin') {
      if (!isAdmin()) {
        history.replaceState(null, '', '#profile');
        const mod = await loadView('profile');
        if (seq === renderSeq) mod.renderProfile(appEl, {
          onAuthChange: () => render(),
          onOpenAuthGate: () => launchAuthGate(true),
          onToggleTheme: toggleTheme,
          getTheme,
        });
      } else {
        const mod = await loadView('admin');
        if (seq === renderSeq) await mod.renderAdmin(appEl);
      }
    } else if (name === 'profile') {
      const mod = await loadView('profile');
      if (seq === renderSeq) mod.renderProfile(appEl, {
        onAuthChange: () => render(),
        onOpenAuthGate: () => launchAuthGate(true),
        onToggleTheme: toggleTheme,
        getTheme,
      });
    } else {
      const mod = await loadView('today');
      if (seq === renderSeq) mod.renderToday(appEl, { onOpenAuthGate: () => launchAuthGate(true) });
    }
  } catch (err) {
    appEl.innerHTML = `<section class="card"><h3>Не удалось открыть раздел</h3><p class="xs muted" style="margin-top:6px">${err?.message || err}</p></section>`;
  }

  window.scrollTo({ top: 0, behavior: 'instant' });
}

// События шапки и тактильный отклик в Telegram Mini App
document.querySelectorAll('[data-nav]').forEach((a) => {
  a.addEventListener('click', () => haptic('selection'));
});
document.getElementById('role-badge')?.addEventListener('click', (e) => {
  if (!isAdmin()) return;
  e.preventDefault();
  e.stopPropagation();
  haptic('light');
  location.hash = '#admin';
});
document.getElementById('theme-btn')?.addEventListener('click', toggleTheme);
document.getElementById('login-pill-btn')?.addEventListener('click', () => {
  haptic('light');
  launchAuthGate(true);
});
document.getElementById('top-grades-btn')?.addEventListener('click', () => {
  haptic('light');
  openGradesDrawer();
});
document.getElementById('lang-btn')?.addEventListener('click', () => {
  haptic('light');
  const next = cycleLang();
  showToast(next === 'kz' ? 'Тіл: Қазақша' : next === 'en' ? 'Language: English' : 'Язык: Русский');
  render();
  renderFabDock();
});

window.addEventListener('hashchange', () => {
  closeSheet();
  closeGradesDrawer();
  closeFabPanels();
  render();
});
window.addEventListener('nf:data-updated', () => {
  updateTopGradesBadge();
  render();
});

// Обновляем статус текущей пары раз в минуту (без лишних перерисовок DOM)
setInterval(() => {
  if (parseRoute().name === 'today' && viewCache.today?.refreshTodayLiveCard) {
    viewCache.today.refreshTodayLiveCard();
  }
}, 60000);

// Запуск
(async function boot() {
  initTelegram();
  setTheme(getTheme());

  // Сохраняем реферальный код (?ref=NFXXXXX или Telegram start_param=ref_NFXXXXX)
  const tgStart = getTelegramStartParam();
  if (tgStart.toLowerCase().startsWith('ref_')) {
    captureReferralFromUrl(tgStart.slice(4));
  } else {
    captureReferralFromUrl();
  }

  await initDB();

  // Нативный авто-вход внутри Telegram Mini App (@narxozflow_bot) за 0.5 сек без пароля!
  if (isTelegram() && !isAuthenticated()) {
    const tgAuth = await tryTelegramWebAppAuth();
    if (tgAuth?.ok && tgAuth.linked && tgAuth.session) {
      const ok = await applyExternalSession(tgAuth.session);
      if (ok) {
        haptic('success');
        showToast('⚡ Авто-вход через Telegram!', 'success');
      }
    }
  }

  // Deep-link из Telegram start_param (например: grades, tasks, reg, learn, profile)
  if (tgStart && !tgStart.toLowerCase().startsWith('ref_')) {
    if (tgStart === 'grades') setTimeout(() => openGradesDrawer(), 220);
    else if (['today', 'learn', 'reg', 'tasks', 'teachers', 'profile'].includes(tgStart)) {
      history.replaceState(null, '', `#${tgStart}`);
    }
  }

  renderFabDock();
  await render();

  initDuExtensionBridge(() => {
    render();
    updateTopGradesBadge();
  });

  if (shouldShowAuthGate()) {
    launchAuthGate(false);
  } else {
    maybeStartTourOnFirstVisit();
  }
})();

// Глобальные горячие клавиши (⌘K / Ctrl+K -> AI-Агент, Esc -> закрыть плавающие панели)
window.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    haptic('light');
    toggleFloatingAI();
  } else if (e.key === 'Escape') {
    closeFabPanels();
  }
});

// Индикатор офлайн-режима (для аудиторий и цокольных этажей без связи)
function updateOfflineBanner() {
  let el = document.getElementById('nf-offline-pill');
  if (!navigator.onLine) {
    if (!el) {
      el = document.createElement('div');
      el.id = 'nf-offline-pill';
      el.className = 'offline-pill';
      el.textContent = '📡 Офлайн-режим · расписание, оценки и конспекты доступны';
      document.body.appendChild(el);
    }
  } else if (el) {
    el.remove();
    showToast('🟢 Связь восстановлена', 'success');
  }
}
window.addEventListener('offline', updateOfflineBanner);
window.addEventListener('online', updateOfflineBanner);
updateOfflineBanner();

// Service Worker (на localhost чистим старый SW, на проде регистрируем + уведомляем об обновлении)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (isLocal) {
      navigator.serviceWorker.getRegistrations()
        .then((regs) => regs.forEach((r) => r.unregister()))
        .catch(() => {});
      return;
    }
    navigator.serviceWorker.register('./service-worker.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            showToast('✨ Доступна новая версия Narxoz Flow — обнови страницу!', 'success');
          }
        });
      });
    }).catch(() => {});
  });
}
