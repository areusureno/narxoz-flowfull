// Экран 6: «Профиль» — Supabase Auth (без паролей в коде), Облачный синк, AI-настройки, Язык, Безопасная админка
import { SUBJECTS, DAYS } from '../../data/schedule.js';
import {
  db, isAuthenticated, isAdmin, isCloudConfigured,
  signInWithEmail, signUpWithEmail, getGoogleOAuthUrl, signOut,
  syncFromCloud, updateLocalProfile,
  adminSetBanner, adminUpdateGroupLesson, adminAddSharedTopic, getSubject,
} from '../db.js';
import { getLocalGeminiKey, setLocalGeminiKey } from '../ai.js';
import { icon } from '../icons.js';
import { getLang, setLang } from '../i18n.js';
import { esc, showToast, openSheet, closeSheet } from '../ui.js';
import { isTelegram } from '../telegram.js';
import { startOnboardingTour } from '../tour.js';

let authTab = 'login';
let adminTab = 'schedule';

export function renderProfile(container, { onRefreshShell, onToggleTheme }) {
  const authed = isAuthenticated();
  const curTheme = document.documentElement.dataset.theme;
  const curLang = getLang();
  const hasKey = Boolean(getLocalGeminiKey());

  container.innerHTML = `
    <div class="view-in stack">
      <div>
        <p class="eyebrow">${icon('user', 13)} Аккаунт и настройки</p>
        <h1>Профиль</h1>
      </div>

      <div class="two-col">
        <!-- Карточка аккаунта и облачного синка -->
        <section class="card stack">
          <div class="between">
            <div>
              <div class="row" style="gap:7px">
                <h2>${esc(db.profile.displayName || 'Студент')}</h2>
                ${isAdmin() ? '<span class="badge badge-crimson">Admin</span>' : authed ? '<span class="badge badge-green">Облако ✓</span>' : '<span class="badge">Гость</span>'}
              </div>
              <p class="xs muted" style="margin-top:3px">
                ${authed ? esc(db.profile.email) : 'Данные хранятся локально · войди для синхронизации между устройствами'}
              </p>
            </div>
            ${authed ? `<button type="button" class="btn btn-sm btn-danger" id="btn-signout">${icon('logOut', 14)} Выйти</button>` : ''}
          </div>

          <form id="prof-meta-form" class="stack-sm">
            <div class="field">
              <label for="pm-name">Как к тебе обращаться</label>
              <input class="input" id="pm-name" value="${esc(db.profile.displayName)}" required>
            </div>
            <div class="row">
              <div class="field" style="flex:1"><label for="pm-group">Группа / специальность</label><input class="input" id="pm-group" value="${esc(db.profile.groupCode)}"></div>
              <div class="field" style="flex:1"><label for="pm-major">Курс</label><input class="input" id="pm-major" value="${esc(db.profile.major)}"></div>
            </div>
            <button type="submit" class="btn btn-sm btn-secondary">Сохранить профиль</button>
          </form>

          ${!authed && isCloudConfigured() ? `
            <div style="padding-top:12px;border-top:1px solid var(--line)" class="stack-sm">
              <div class="seg two">
                <button type="button" class="${authTab === 'login' ? 'active' : ''}" data-atab="login">Вход</button>
                <button type="button" class="${authTab === 'signup' ? 'active' : ''}" data-atab="signup">Регистрация</button>
              </div>
              <form id="sb-auth-form" class="stack-sm">
                <input class="input" type="email" id="sa-email" placeholder="name@narxoz.kz или gmail" autocomplete="email" required>
                <input class="input" type="password" id="sa-pass" placeholder="Пароль (от 6 символов)" autocomplete="${authTab === 'login' ? 'current-password' : 'new-password'}" minlength="6" required>
                <p id="sa-err" class="xs" style="color:var(--crimson-strong);font-weight:700" hidden></p>
                <button type="submit" class="btn btn-primary btn-full">${authTab === 'login' ? 'Войти и синхронизировать' : 'Создать аккаунт'}</button>
              </form>
              <a class="btn btn-secondary btn-full" href="${esc(getGoogleOAuthUrl())}">${icon('globe', 15)} Продолжить через Google</a>
            </div>` : authed ? `
            <div class="between" style="padding-top:10px;border-top:1px solid var(--line)">
              <span class="xs muted">${db.cloudSchemaReady ? 'Синхронизация Supabase RLS активна' : 'Выполни новый supabase-schema.sql в Supabase'}</span>
              <button type="button" class="btn btn-sm btn-ghost" id="btn-sync-now">${icon('rotate', 14)} Синк</button>
            </div>` : ''}
        </section>

        <!-- Оформление, язык, Telegram & Gemini AI -->
        <div class="stack">
          <section class="card stack-sm">
            <h3>Интерфейс и язык</h3>
            <div class="between">
              <div>
                <strong class="small">Тема оформления</strong>
                <div class="xs muted">${curTheme === 'dark' ? 'OLED Тёмная' : 'Narxoz White & Crimson'}</div>
              </div>
              <button type="button" class="btn btn-sm btn-secondary" id="prof-theme">
                ${curTheme === 'dark' ? `${icon('sun', 14)} Светлая` : `${icon('moon', 14)} Тёмная`}
              </button>
            </div>
            <div class="between" style="padding-top:10px;border-top:1px solid var(--line)">
              <div>
                <strong class="small">Язык / Тіл / Language</strong>
                <div class="xs muted">Интерфейс приложения</div>
              </div>
              <div class="row" style="gap:4px">
                ${[['ru', 'RU'], ['kz', 'KZ'], ['en', 'EN']].map(([code, lbl]) => `
                  <button type="button" class="btn btn-sm ${curLang === code ? 'btn-primary' : 'btn-ghost'}" data-set-lang="${code}">${lbl}</button>
                `).join('')}
              </div>
            </div>
            <div class="between" style="padding-top:10px;border-top:1px solid var(--line)">
              <div>
                <strong class="small">Режим запуска</strong>
                <div class="xs muted">${isTelegram() ? 'Telegram Mini App активен ✓' : 'PWA / Веб-приложение (совместимо с Telegram Mini App)'}</div>
              </div>
              <span class="badge ${isTelegram() ? 'badge-green' : 'badge-blue'}">${isTelegram() ? 'Telegram' : 'PWA'}</span>
            </div>
            <div class="between" style="padding-top:10px;border-top:1px solid var(--line)">
              <div>
                <strong class="small">Подсказки для новичков</strong>
                <div class="xs muted">Быстрый тур по всем фишкам (5 шагов)</div>
              </div>
              <button type="button" class="btn btn-sm btn-secondary" id="prof-replay-tour">${icon('sparkles', 14)} Показать</button>
            </div>
          </section>

          <section class="card stack-sm">
            <div class="between">
              <div class="row" style="gap:7px">
                <span style="color:var(--violet)">${icon('sparkles', 18)}</span>
                <h3>Gemini AI (Google AI Studio)</h3>
              </div>
              <span class="badge ${hasKey ? 'badge-green' : 'badge-violet'}">${hasKey ? 'Ключ задан' : 'Опционально'}</span>
            </div>
            <p class="xs muted">Нужен для генерации AI-конспектов и распознавания скриншотов расписания, если ещё не задеплоена серверная функция <code>ai-study</code>. Ключ хранится только в твоём браузере.</p>
            <form id="ai-key-form" class="row" style="gap:8px;flex-wrap:nowrap">
              <input class="input" type="password" id="ai-key-in" value="${esc(getLocalGeminiKey())}" placeholder="AIzaSy… (ключ Google AI Studio)">
              <button type="submit" class="btn btn-sm btn-ai">Сохранить</button>
            </form>
          </section>
        </div>
      </div>

      ${isAdmin() ? renderSecureAdminPanel() : ''}
    </div>
  `;

  container.querySelector('#prof-meta-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await updateLocalProfile({
      displayName: container.querySelector('#pm-name').value,
      groupCode: container.querySelector('#pm-group').value,
      major: container.querySelector('#pm-major').value,
    });
    onRefreshShell();
    showToast('Профиль обновлён', 'success');
  });

  container.querySelectorAll('[data-atab]').forEach((b) =>
    b.addEventListener('click', () => { authTab = b.dataset.atab; renderProfile(container, { onRefreshShell, onToggleTheme }); })
  );

  container.querySelector('#sb-auth-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = container.querySelector('#sa-email').value;
    const password = container.querySelector('#sa-pass').value;
    const errEl = container.querySelector('#sa-err');
    errEl.hidden = true;

    const res = authTab === 'login'
      ? await signInWithEmail({ email, password })
      : await signUpWithEmail({ email, password, displayName: db.profile.displayName });

    if (res.error) {
      errEl.textContent = res.error;
      errEl.hidden = false;
      return;
    }
    if (res.confirmEmail) {
      showToast('Проверь почту для подтверждения аккаунта!', 'success');
    } else {
      showToast('Синхронизация включена!', 'success');
    }
    onRefreshShell();
    renderProfile(container, { onRefreshShell, onToggleTheme });
  });

  container.querySelector('#btn-signout')?.addEventListener('click', async () => {
    await signOut();
    onRefreshShell();
    showToast('Ты вышел из облачного аккаунта');
    renderProfile(container, { onRefreshShell, onToggleTheme });
  });

  container.querySelector('#btn-sync-now')?.addEventListener('click', async () => {
    await syncFromCloud();
    onRefreshShell();
    showToast('Данные синхронизированы', 'success');
    renderProfile(container, { onRefreshShell, onToggleTheme });
  });

  container.querySelector('#prof-theme')?.addEventListener('click', () => {
    onToggleTheme();
    renderProfile(container, { onRefreshShell, onToggleTheme });
  });

  container.querySelector('#prof-replay-tour')?.addEventListener('click', () => {
    location.hash = '#today';
    setTimeout(() => startOnboardingTour({ force: true }), 180);
  });

  container.querySelectorAll('[data-set-lang]').forEach((b) =>
    b.addEventListener('click', () => {
      setLang(b.dataset.setLang);
      onRefreshShell();
      renderProfile(container, { onRefreshShell, onToggleTheme });
    })
  );

  container.querySelector('#ai-key-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    setLocalGeminiKey(container.querySelector('#ai-key-in').value);
    showToast(getLocalGeminiKey() ? 'Ключ Gemini сохранён локально!' : 'Ключ очищен', 'success');
    renderProfile(container, { onRefreshShell, onToggleTheme });
  });

  if (isAdmin()) bindAdminEvents(container, { onRefreshShell, onToggleTheme });
}

function renderSecureAdminPanel() {
  const body = adminTab === 'schedule' ? `
    <form id="adm-banner-form" class="stack-sm" style="padding-bottom:14px;border-bottom:1px solid var(--line)">
      <div class="field">
        <label for="adm-banner">Срочный баннер для всего потока (пусто — скрыть)</label>
        <input class="input" id="adm-banner" value="${esc(db.banner)}" placeholder="Например: Линал сегодня перенесён в 305 ауд.">
      </div>
      <button type="submit" class="btn btn-sm btn-soft">Опубликовать баннер</button>
    </form>
    <div class="stack-sm">
      ${db.sharedSchedule.map((l) => {
        const sub = getSubject(l.subjectId);
        const day = DAYS.find((d) => d.id === l.day)?.short || '';
        return `
          <div class="user-row">
            <div>
              <strong>${day} ${esc(l.start)} · ${esc(sub.short)}</strong>
              <div class="xs muted">Ауд. ${esc(l.room)}${l.canceled ? ' · ОТМЕНЕНА' : ''}</div>
            </div>
            <div class="row" style="gap:6px">
              <button type="button" class="btn btn-sm btn-secondary" data-adm-room="${l.id}">Ауд.</button>
              <button type="button" class="btn btn-sm ${l.canceled ? 'btn-soft' : 'btn-ghost'}" data-adm-cancel="${l.id}">${l.canceled ? 'Вернуть' : 'Отмена'}</button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  ` : `
    <form id="adm-topic-form" class="stack-sm">
      <h3>Добавить общую тему для потока</h3>
      <select class="select" id="at-sub">${SUBJECTS.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select>
      <input class="input" id="at-title" placeholder="Название темы" required>
      <input class="input" id="at-subtitle" placeholder="Короткое описание">
      <textarea class="textarea" id="at-formula" placeholder="Главная формула, код или правило (поддерживает LaTeX)" required></textarea>
      <input class="input" id="at-note" placeholder="Пояснение простыми словами">
      <div class="row">
        <input class="input" style="flex:1" id="at-q" placeholder="Карточка: вопрос">
        <input class="input" style="flex:1" id="at-a" placeholder="Карточка: ответ">
      </div>
      <button type="submit" class="btn btn-primary">Опубликовать тему</button>
    </form>
  `;

  return `
    <section class="card stack">
      <div class="between">
        <div>
          <p class="eyebrow">${icon('shield', 12)} Проверено через Supabase RLS</p>
          <h2>Панель куратора / админа</h2>
        </div>
        <span class="badge badge-green">Отзывы 100% анонимны</span>
      </div>
      <div class="seg two">
        <button type="button" class="${adminTab === 'schedule' ? 'active' : ''}" data-admtab="schedule">Баннер и расписание</button>
        <button type="button" class="${adminTab === 'content' ? 'active' : ''}" data-admtab="content">Общие конспекты</button>
      </div>
      ${body}
    </section>
  `;
}

function bindAdminEvents(container, ctx) {
  container.querySelectorAll('[data-admtab]').forEach((b) =>
    b.addEventListener('click', () => { adminTab = b.dataset.admtab; renderProfile(container, ctx); })
  );
  container.querySelector('#adm-banner-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await adminSetBanner(container.querySelector('#adm-banner').value);
    showToast('Баннер обновлён для всех', 'success');
  });
  container.querySelectorAll('[data-adm-cancel]').forEach((b) =>
    b.addEventListener('click', async () => {
      const l = db.sharedSchedule.find((x) => x.id === b.dataset.admCancel);
      if (!l) return;
      await adminUpdateGroupLesson(l.id, { canceled: !l.canceled });
      showToast(l.canceled ? 'Пара отменена' : 'Пара возвращена');
      renderProfile(container, ctx);
    })
  );
  container.querySelectorAll('[data-adm-room]').forEach((b) =>
    b.addEventListener('click', () => {
      const l = db.sharedSchedule.find((x) => x.id === b.dataset.admRoom);
      if (!l) return;
      openSheet('Изменить аудиторию / время', `
        <form id="adm-ed-l" class="stack">
          <div class="field"><label for="ael-room">Аудитория</label><input class="input" id="ael-room" value="${esc(l.room)}" required></div>
          <div class="row">
            <div class="field" style="flex:1"><label for="ael-s">Начало</label><input class="input" id="ael-s" value="${esc(l.start)}" required></div>
            <div class="field" style="flex:1"><label for="ael-e">Конец</label><input class="input" id="ael-e" value="${esc(l.end)}" required></div>
          </div>
          <button type="submit" class="btn btn-primary btn-full">Сохранить</button>
        </form>
      `, (sh) => {
        sh.querySelector('#adm-ed-l')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          await adminUpdateGroupLesson(l.id, {
            room: sh.querySelector('#ael-room').value.trim(),
            start: sh.querySelector('#ael-s').value.trim(),
            end: sh.querySelector('#ael-e').value.trim(),
          });
          closeSheet();
          showToast('Расписание потока обновлено', 'success');
          renderProfile(container, ctx);
        });
      });
    })
  );
  container.querySelector('#adm-topic-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await adminAddSharedTopic({
      subjectId: container.querySelector('#at-sub').value,
      title: container.querySelector('#at-title').value,
      subtitle: container.querySelector('#at-subtitle').value,
      formula: container.querySelector('#at-formula').value,
      note: container.querySelector('#at-note').value,
      q: container.querySelector('#at-q').value,
      a: container.querySelector('#at-a').value,
    });
    showToast('Тема опубликована в «Учёбу»!', 'success');
    renderProfile(container, ctx);
  });
}
