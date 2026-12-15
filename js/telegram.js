// Нативный мост Telegram Mini App 4.4 (безопасно работает и как обычный PWA в браузере)
// - Полноэкранный режим, синхронизация цвета шапки, HapticFeedback, BackButton
// - Мгновенный криптографический авто-вход (HMAC-SHA256 initData) без пароля!
import { CONFIG } from './config.js';

function tg() {
  return window.Telegram?.WebApp || null;
}

export function isTelegram() {
  const w = tg();
  return Boolean(w && w.initData && w.initData.length > 0);
}

export function getTelegramInitData() {
  return String(tg()?.initData || '').trim();
}

export function getTelegramStartParam() {
  const raw = tg()?.initDataUnsafe?.start_param
    || new URLSearchParams(window.location.search).get('tgWebAppStartParam')
    || '';
  return String(raw).trim();
}

export function getTelegramUser() {
  const u = tg()?.initDataUnsafe?.user;
  if (!u) return null;
  const full = [u.first_name, u.last_name].filter(Boolean).join(' ').trim();
  return {
    id: u.id,
    displayName: full || u.username || 'Студент',
    username: u.username || '',
    languageCode: u.language_code || 'ru',
  };
}

let backHandler = null;

export function initTelegram() {
  const w = tg();
  if (!w) return;
  try {
    w.ready();
    w.expand();
    if (isTelegram()) document.documentElement.classList.add('in-telegram');
    if (typeof w.disableVerticalSwipes === 'function') w.disableVerticalSwipes();
    const applyViewport = () => {
      if (w.viewportStableHeight) {
        document.documentElement.style.setProperty('--tg-viewport-stable-height', `${w.viewportStableHeight}px`);
      }
    };
    applyViewport();
    w.onEvent?.('viewportChanged', applyViewport);
  } catch {}
}

export function syncTelegramTheme(theme) {
  const w = tg();
  if (!w) return;
  try {
    const isDark = theme === 'dark' || theme === 'obsidian';
    const bg = isDark ? '#020203' : '#E2DFD7';
    const header = isDark ? '#040406' : '#EFECE5';
    w.setHeaderColor?.(header);
    w.setBackgroundColor?.(bg);
  } catch {}
}

export function setTelegramBackButton(visible, onClick) {
  const bb = tg()?.BackButton;
  if (!bb) return;
  try {
    if (backHandler) bb.offClick(backHandler);
    backHandler = null;
    if (visible && typeof onClick === 'function') {
      backHandler = onClick;
      bb.onClick(backHandler);
      bb.show();
    } else {
      bb.hide();
    }
  } catch {}
}

export async function tryTelegramWebAppAuth() {
  const initData = getTelegramInitData();
  if (!initData || !CONFIG.TELEGRAM_BOT_EDGE_URL) return { ok: false, reason: 'not_telegram' };
  try {
    const res = await fetch(`${CONFIG.TELEGRAM_BOT_EDGE_URL}?webapp-auth=1`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) return { ok: false, reason: data?.error || `HTTP ${res.status}` };
    return data; // { ok: true, linked: true, session } или { ok: true, linked: false, tgUser }
  } catch (err) {
    return { ok: false, reason: err?.message || 'network' };
  }
}

export function openExternalLink(url) {
  const clean = String(url || '').trim();
  if (!clean) return;
  const w = tg();
  if (w && isTelegram() && typeof w.openLink === 'function') {
    try {
      w.openLink(clean);
      return;
    } catch {}
  }
  window.open(clean, '_blank', 'noopener');
}

export function haptic(type = 'light') {
  const hf = tg()?.HapticFeedback;
  if (hf) {
    try {
      if (type === 'success' || type === 'error' || type === 'warning') hf.notificationOccurred(type);
      else if (type === 'selection') hf.selectionChanged();
      else hf.impactOccurred(type);
      return;
    } catch {}
  }
  try {
    if (type === 'success') navigator.vibrate?.([35, 45, 35]);
    else if (type === 'medium') navigator.vibrate?.(18);
    else navigator.vibrate?.(8);
  } catch {}
}
