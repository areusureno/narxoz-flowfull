// Вкладка «Профиль и Синхронизация» (Narxoz Flow 4.0):
// - Анонимный предпросмотр публичного имени («Имя Ф.»)
// - Живые подключения Canvas LMS (с кнопкой 🔄), AIS DU (Safari-кнопка), Telegram-бот @narxozflow_bot (1-клик ссылка!)
// - Опциональный личный ключ Google AI Studio (BYOK) для безлимитного AI-Агента
// - Кампус & ЦОО Narxoz (8 быстрых ссылок)
import { CONFIG } from '../config.js';
import {
  db, isAuthenticated, isAdmin, signOut, updateLocalProfile,
  createTelegramLinkCode, getPublicAuthorTag, getLoginHandle, resetLocalUserData,
} from '../db.js';
import { getLocalGeminiKey, setLocalGeminiKey } from '../ai.js';
import {
  isCanvasConnected, openCanvasConnectSheet, refreshCanvasSync,
  disconnectCanvas, formatRelativeSync,
} from '../connectors/canvas.js';
import { isDuConnected, openDuConnectSheet, disconnectDu } from '../connectors/du.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { esc, showToast, openSheet, renderHintBox } from '../ui.js';
import { updateTopGradesBadge, openWrappedSheet } from '../widgets/grades-drawer.js';
import { openLockScreenExportSheet } from './today.js';
import { startOnboardingTour } from '../tour.js';
import { haptic } from '../telegram.js';

const CAMPUS_LINKS = [
  { title: 'ЦОО / Справки', sub: 'Справка с места учёбы', url: 'https://du.narxoz.kz/' },
  { title: 'N-Otinish', sub: 'Заявления и обращения', url: 'https://du.narxoz.kz/' },
  { title: 'Canvas LMS', sub: 'Курсы, ДЗ и файлы', url: 'https://canvas.narxoz.kz/' },
  { title: 'Транскрипт', sub: 'Оценки и GPA в DU', url: 'https://du.narxoz.kz/' },
  { title: 'Регистрация РУП', sub: 'Add / Drop и потоки', url: 'https://du.narxoz.kz/' },
  { title: 'Почта Outlook', sub: '@narxoz.kz почта', url: 'https://outlook.office.com/' },
  { title: 'Библиотека', sub: 'Электронный каталог', url: 'https://narxoz.edu.kz/' },
  { title: 'Telegram-бот', sub: '@narxozflow_bot', url: `https://t.me/${CONFIG.TELEGRAM_BOT_USERNAME}` },
];

function openTelegramLinkSheet() {
  const bot = CONFIG.TELEGRAM_BOT_USERNAME;
  openSheet(`🤖 ${t('profile.tgTitle')}`, `
    <div class="stack" id="tg-link-box">
      ${renderHintBox('После привязки бот @narxozflow_bot откроет интерактивный пульт (пары, дедлайны с галочкой ✅, GPA, калькулятор Retake в ₸, сверку Canvas↔DU, AI-чат) + мгновенный авто-вход в Mini App без пароля!', { iconName: 'zap', compact: true })}
      <div class="center muted sm" style="padding:14px 0">Генерируем одноразовый код привязки…</div>
    </div>
  `, async (box) => {
    const out = box.querySelector('#tg-link-box');
    if (!isAuthenticated()) {
      out.innerHTML = `<div class="nf-hint">Сначала войди в аккаунт Narxoz Flow, чтобы привязать Telegram-бота к своим данным.</div>`;
      return;
    }
    try {
      const code = await createTelegramLinkCode();
      const deepLink = `https://t.me/${bot}?start=${encodeURIComponent(code)}`;
      out.innerHTML = `
        <div class="card card-flat stack-xs center" style="padding:16px;background:var(--surface-2)">
          <div class="xs muted">Твой одноразовый код (действует 10 минут)</div>
          <div class="mono" style="font-size:1.55rem;font-weight:900;color:var(--crimson-strong);letter-spacing:.05em">${esc(code)}</div>
          <a class="btn btn-primary btn-full" href="${esc(deepLink)}" target="_blank" rel="noopener" style="margin-top:6px">
            Открыть @${esc(bot)} и привязать в 1 клик ${icon('externalLink', 14)}
          </a>
          <button type="button" class="btn btn-xs btn-soft" id="tg-copy-cmd">${icon('copy', 13)} Скопировать /start ${esc(code)}</button>
        </div>
        <div class="xs muted">
          Команды бота: <code>/menu</code> · <code>/today</code> · <code>/deadlines</code> · <code>/gpa</code> · <code>/retake</code> · <code>/audit</code> · <code>/cal</code> · <code>/ask</code> · <code>/settings</code>
        </div>
      `;
      out.querySelector('#tg-copy-cmd')?.addEventListener('click', async () => {
        await navigator.clipboard.writeText(`/start ${code}`);
        showToast('Команда скопирована!', 'success');
      });
    } catch (err) {
      out.innerHTML = `<div class="nf-hint">⚠️ ${esc(err.message || 'Не удалось создать код — проверь вход в аккаунт.')}</div>`;
    }
  });
}

export function renderProfile(root, { onAuthChange, onOpenAuthGate, onToggleTheme, getTheme } = {}) {
  const authed = isAuthenticated();
  const canvasOn = isCanvasConnected();
  const duOn = isDuConnected();
  const syncMeta = db.personal.syncMeta || {};
  const localGemini = getLocalGeminiKey();
  const publicTag = getPublicAuthorTag();
  const loginHandle = getLoginHandle();
  const profileHeading = (db.profile.displayName && db.profile.displayName !== 'Студент')
    ? db.profile.displayName
    : (loginHandle || 'Студент');

  root.innerHTML = `<div class="view-in stack">
    <div class="row-between" style="flex-wrap:wrap;gap:10px">
      <div>
        <div class="eyebrow">${esc(t('profile.eyebrow'))}</div>
        <h1>${esc(t('profile.title'))}</h1>
      </div>
      <div class="row" style="gap:7px;flex-wrap:wrap">
        ${isAdmin() ? `<a class="btn btn-xs btn-primary" href="#admin" id="pr-founder-btn">👑 Founder Analytics</a>` : ''}
        <button type="button" class="btn btn-xs btn-soft" id="pr-tour" title="Повторить краткий гид">${icon('compass', 13)} Гид</button>
        <button type="button" class="btn btn-xs btn-ai" id="pr-wrapped">${icon('sparkles', 13)} Wrapped</button>
        <button type="button" class="btn btn-xs btn-soft" id="pr-theme">
          ${icon(getTheme?.() === 'obsidian' ? 'sun' : 'moon', 14)} ${getTheme?.() === 'obsidian' ? 'Spatial' : 'Obsidian'}
        </button>
      </div>
    </div>

    <!-- Карточка аккаунта и анонимности -->
    <section class="card stack-sm">
      <div class="row-between" style="flex-wrap:wrap;gap:10px">
        <div style="min-width:0;flex:1">
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <strong style="font-size:1.08rem">${esc(profileHeading)}</strong>
            ${authed && loginHandle ? `<span class="badge badge-soft mono">${esc(t('profile.loginLabel'))}: ${esc(loginHandle)}</span>` : ''}
            <span class="badge ${authed ? 'badge-green' : 'badge-amber'}">${esc(authed ? t('profile.cloudOn') : t('profile.localMode'))}</span>
            ${isAdmin() ? `<span class="badge badge-crimson">Admin</span>` : ''}
          </div>
          <div class="xs muted" style="margin-top:4px">
            ${esc(t('profile.publicLine'))} <strong class="mono">${esc(publicTag)}</strong>
          </div>
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <button type="button" class="btn btn-xs btn-ghost" id="pr-reset-local" title="${esc(t('profile.resetCache'))}">${icon('trash', 13)} ${esc(t('profile.resetCache'))}</button>
          ${authed
            ? `<button type="button" class="btn btn-sm btn-soft" id="pr-signout">${icon('logOut', 14)} ${esc(t('profile.signOut'))}</button>`
            : `<button type="button" class="btn btn-sm btn-primary" id="pr-signin">${icon('logIn', 14)} ${esc(t('profile.signIn'))}</button>`
          }
        </div>
      </div>

      ${renderHintBox(t('profile.publicNameHint'), { iconName: 'shield', compact: true })}

      <form class="two-col" id="pr-edit-form" style="margin-top:4px">
        <div class="field">
          <label>${esc(t('profile.nameInput'))}</label>
          <input class="input" name="displayName" value="${esc(db.profile.displayName === 'Студент' ? (loginHandle || '') : (db.profile.displayName || ''))}" placeholder="${esc(loginHandle || 'Например: Алихан Касымов')}">
        </div>
        <div class="field">
          <label>${esc(t('profile.majorInput'))}</label>
          <input class="input" name="major" value="${esc(db.profile.major || '')}" placeholder="Бакалавриат · Narxoz">
        </div>
        <div class="field">
          <label>${esc(t('profile.groupInput'))}</label>
          <input class="input" name="groupCode" value="${esc(db.profile.groupCode || '')}" placeholder="Narxoz University">
        </div>
        <div class="field" style="align-self:end;justify-content:flex-end">
          <button type="submit" class="btn btn-sm btn-primary" style="height:44px;flex:none">${esc(t('profile.save'))}</button>
        </div>
      </form>
    </section>

    <!-- Подключения Narxoz: Canvas LMS · AIS DU · Telegram Bot -->
    <section class="card stack-sm">
      <h2>${esc(t('profile.syncTitle'))}</h2>

      <div class="sync-service-card">
        <div style="flex:1;min-width:190px">
          <div class="row" style="gap:6px;flex-wrap:wrap">
            <strong>Canvas LMS</strong>
            <span class="badge ${canvasOn ? 'badge-green' : 'badge-soft'}">${canvasOn ? 'Подключён' : 'Не подключён'}</span>
          </div>
          <div class="xs muted" style="margin-top:3px">
            Курсы, ВСК-2, Экзамен, ДЗ со сроками, прямые ссылки на файлы · ${esc(formatRelativeSync(syncMeta.canvasLastSync))}
          </div>
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          ${canvasOn ? `<button type="button" class="btn btn-xs btn-primary" id="pr-cv-sync">${icon('rotate', 13)} Обновить</button>` : ''}
          <button type="button" class="btn btn-xs btn-soft" id="pr-cv-cfg">${canvasOn ? 'Настроить' : 'Подключить'}</button>
          ${canvasOn ? `<button type="button" class="btn btn-xs btn-ghost" id="pr-cv-off" title="Отключить">${icon('x', 14)}</button>` : ''}
        </div>
      </div>

      <div class="sync-service-card">
        <div style="flex:1;min-width:190px">
          <div class="row" style="gap:6px;flex-wrap:wrap">
            <strong>AIS DU (du.narxoz.kz)</strong>
            <span class="badge ${duOn ? 'badge-green' : 'badge-soft'}">${duOn ? 'Синхронизирован' : 'Safari-кнопка / AI'}</span>
          </div>
          <div class="xs muted" style="margin-top:3px">
            ВСК-1 (30%) и расписание пар · ${esc(formatRelativeSync(syncMeta.duLastSync))}
          </div>
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <button type="button" class="btn btn-xs btn-primary" id="pr-du-cfg">${duOn ? 'Обновить DU' : 'Подключить DU'}</button>
          ${duOn ? `<button type="button" class="btn btn-xs btn-ghost" id="pr-du-off" title="Сбросить">${icon('x', 14)}</button>` : ''}
        </div>
      </div>

      <div class="sync-service-card">
        <div style="flex:1;min-width:190px">
          <div class="row" style="gap:6px;flex-wrap:wrap">
            <strong>${esc(t('profile.tgTitle'))}</strong>
            <span class="badge badge-soft">@${esc(CONFIG.TELEGRAM_BOT_USERNAME)}</span>
          </div>
          <div class="xs muted" style="margin-top:3px">${esc(t('profile.tgSub'))}</div>
        </div>
        <div class="row" style="gap:6px">
          <button type="button" class="btn btn-xs btn-primary" id="pr-tg-link">Привязать</button>
          <a class="btn btn-xs btn-soft" href="https://t.me/${esc(CONFIG.TELEGRAM_BOT_USERNAME)}" target="_blank" rel="noopener">Открыть ${icon('externalLink', 12)}</a>
        </div>
      </div>

      <div class="sync-service-card">
        <div style="flex:1;min-width:190px">
          <div class="row" style="gap:6px;flex-wrap:wrap">
            <strong>🍏 Живой календарь iPhone / Watch / Google</strong>
            <span class="badge badge-green">WebCal · Авто</span>
          </div>
          <div class="xs muted" style="margin-top:3px">Авто-обновляемая подписка + .ics экспорт: пары DU, горящие ДЗ Canvas и экзамены на экране блокировки</div>
        </div>
        <div class="row" style="gap:6px">
          <button type="button" class="btn btn-xs btn-primary" id="pr-ics-export">${icon('calendar', 13)} Подключить</button>
        </div>
      </div>
    </section>

    <!-- Реферальная программа (Пригласи одногруппников -> Early Adopter) -->
    <section class="card stack-sm" id="pr-ref-card">
      <div class="row-between" style="flex-wrap:wrap;gap:6px">
        <h3>${esc(t('ref.title'))}</h3>
        ${(db.profile.refCount || 0) >= 3
          ? `<span class="badge badge-green">🏅 Campus Ambassador</span>`
          : `<span class="badge badge-soft mono">${esc(t('ref.invited', { n: Number(db.profile.refCount) || 0 }))}</span>`}
      </div>
      ${authed && db.profile.refCode ? `
        <p class="xs muted">${esc(t('ref.sub'))}</p>
        <div class="founder-bar"><i style="width:${Math.min(100, Math.round(((Number(db.profile.refCount) || 0) / 3) * 100))}%;background:var(--crimson)"></i></div>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:2px">
          <input class="input mono xs" id="pr-ref-url" readonly value="https://narxoz-flow.vercel.app/?ref=${esc(db.profile.refCode)}" style="flex:1;min-width:190px;height:38px" onclick="this.select()">
          <button type="button" class="btn btn-xs btn-primary" id="pr-ref-copy">${icon('copy', 13)} ${esc(t('ref.copy'))}</button>
          <a class="btn btn-xs btn-soft" href="https://t.me/share/url?url=${encodeURIComponent(`https://narxoz-flow.vercel.app/?ref=${db.profile.refCode}`)}&text=${encodeURIComponent('Залетай в Narxoz Flow — живые оценки Canvas + DU, расписание, Банк РК и AI-агент в одном приложении!')}" target="_blank" rel="noopener">${esc(t('ref.shareTg'))}</a>
        </div>
      ` : `
        <p class="xs muted">${esc(t('ref.guest'))}</p>
      `}
    </section>

    <!-- Опциональный личный ключ Google AI Studio (BYOK) -->
    <section class="card stack-sm">
      <div class="row-between">
        <h3>${esc(t('profile.keysTitle'))}</h3>
        <span class="badge ${localGemini ? 'badge-green' : 'badge-soft'}">${localGemini ? 'Личный ключ активен' : 'Общий сервер'}</span>
      </div>
      ${renderHintBox(t('profile.keysHint'), { iconName: 'sparkles', compact: true })}
      <form class="row" style="gap:8px;flex-wrap:wrap" id="pr-gemini-form">
        <input class="input mono" type="password" name="key" value="${esc(localGemini)}" placeholder="AIzaSy... (Google AI Studio — опционально)" style="flex:1;min-width:210px">
        <button type="submit" class="btn btn-sm btn-primary">${esc(t('profile.save'))}</button>
        ${localGemini ? `<button type="button" class="btn btn-sm btn-soft" id="pr-gemini-clear">Сбросить</button>` : ''}
      </form>
      <a class="xs" style="color:var(--crimson-strong)" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Получить бесплатный ключ в Google AI Studio →</a>
    </section>

    <!-- Быстрые ссылки Кампус & ЦОО -->
    <section class="card stack-sm">
      <h3>Кампус & ЦОО Narxoz</h3>
      <div class="campus-grid">
        ${CAMPUS_LINKS.map((lk) => `
          <a class="campus-tile" href="${esc(lk.url)}" target="_blank" rel="noopener">
            <strong style="font-size:.86rem">${esc(lk.title)}</strong>
            <span class="xs muted">${esc(lk.sub)}</span>
          </a>
        `).join('')}
      </div>
    </section>
  </div>`;

  root.querySelector('#pr-theme')?.addEventListener('click', () => { onToggleTheme?.(); renderProfile(root, { onAuthChange, onOpenAuthGate, onToggleTheme, getTheme }); });
  root.querySelector('#pr-tour')?.addEventListener('click', () => { location.hash = '#today'; setTimeout(() => startOnboardingTour({ force: true }), 200); });
  root.querySelector('#pr-wrapped')?.addEventListener('click', () => openWrappedSheet());
  root.querySelector('#pr-signin')?.addEventListener('click', () => onOpenAuthGate?.());
  root.querySelector('#pr-reset-local')?.addEventListener('click', () => {
    if (!confirm('Очистить локально сохранённые курсы, задачи и токены в этом браузере? (Облачные данные в аккаунте не удаляются)')) return;
    resetLocalUserData();
    updateTopGradesBadge();
    showToast('Локальные данные очищены');
    onAuthChange?.();
  });
  root.querySelector('#pr-signout')?.addEventListener('click', async () => {
    await signOut();
    showToast('Вы вышли из аккаунта');
    onAuthChange?.();
  });

  root.querySelector('#pr-edit-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    await updateLocalProfile({
      displayName: String(fd.get('displayName') || '').trim() || getLoginHandle() || 'Студент',
      major: String(fd.get('major') || '').trim() || CONFIG.DEFAULT_MAJOR,
      groupCode: String(fd.get('groupCode') || '').trim() || CONFIG.DEFAULT_GROUP,
    });
    showToast('Профиль обновлён', 'success');
    onAuthChange?.();
  });

  root.querySelector('#pr-cv-cfg')?.addEventListener('click', () => openCanvasConnectSheet(() => { updateTopGradesBadge(); renderProfile(root, { onAuthChange, onOpenAuthGate, onToggleTheme, getTheme }); }));
  root.querySelector('#pr-cv-sync')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    showToast(t('today.refreshing'));
    try {
      await refreshCanvasSync();
      updateTopGradesBadge();
      showToast('Canvas обновлён!', 'success');
      renderProfile(root, { onAuthChange, onOpenAuthGate, onToggleTheme, getTheme });
    } catch (err) {
      showToast(`Ошибка: ${err.message}`, 'error');
    } finally {
      btn.disabled = false;
    }
  });
  root.querySelector('#pr-cv-off')?.addEventListener('click', async () => {
    await disconnectCanvas();
    showToast('Canvas отключён');
    renderProfile(root, { onAuthChange, onOpenAuthGate, onToggleTheme, getTheme });
  });

  root.querySelector('#pr-du-cfg')?.addEventListener('click', () => openDuConnectSheet(() => { updateTopGradesBadge(); renderProfile(root, { onAuthChange, onOpenAuthGate, onToggleTheme, getTheme }); }));
  root.querySelector('#pr-du-off')?.addEventListener('click', () => {
    disconnectDu();
    showToast('DU сброшен');
    renderProfile(root, { onAuthChange, onOpenAuthGate, onToggleTheme, getTheme });
  });

  root.querySelector('#pr-tg-link')?.addEventListener('click', () => { haptic('light'); openTelegramLinkSheet(); });
  root.querySelector('#pr-ics-export')?.addEventListener('click', () => { haptic('light'); openLockScreenExportSheet(); });
  root.querySelector('#pr-ref-copy')?.addEventListener('click', async () => {
    const val = root.querySelector('#pr-ref-url')?.value || '';
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      haptic('success');
      showToast('Реферальная ссылка скопирована!', 'success');
    } catch {
      showToast('Скопируй ссылку из поля', 'info');
    }
  });

  root.querySelector('#pr-gemini-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const key = String(new FormData(e.currentTarget).get('key') || '').trim();
    setLocalGeminiKey(key);
    showToast(key ? 'Личный ключ Gemini сохранён!' : 'Используется общий сервер AI', 'success');
    renderProfile(root, { onAuthChange, onOpenAuthGate, onToggleTheme, getTheme });
  });
  root.querySelector('#pr-gemini-clear')?.addEventListener('click', () => {
    setLocalGeminiKey('');
    showToast('Личный ключ удалён');
    renderProfile(root, { onAuthChange, onOpenAuthGate, onToggleTheme, getTheme });
  });
}
