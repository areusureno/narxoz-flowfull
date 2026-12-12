// Мост для Telegram Mini App (безопасно работает и как обычный PWA в браузере)

function tg() {
  return window.Telegram?.WebApp || null;
}

export function isTelegram() {
  const w = tg();
  return Boolean(w && w.initData && w.initData.length > 0);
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
    const bg = theme === 'dark' ? '#020203' : '#E2DFD7';
    const header = theme === 'dark' ? '#040406' : '#EFECE5';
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
