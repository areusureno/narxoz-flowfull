// Экран 6: «Профиль и Настройки 3.0» — Визуальная студия тем (Spatial / Obsidian),
// Центр синхронизации Canvas + DU, Supabase Auth (с входом по эске), AI-настройки, Язык, Безопасная админка
import { DAYS } from '../../data/schedule.js';
import {
  db, isAuthenticated, isAdmin, isCloudConfigured,
  signInWithEmail, signUpWithEmail, getGoogleOAuthUrl, signOut,
  syncFromCloud, updateLocalProfile, createTelegramLinkCode,
  adminSetBanner, adminUpdateGroupLesson, adminAddSharedTopic, getSubject,
} from '../db.js';
import { getCourses } from '../courses.js';
import {
  isCanvasConnected, formatRelativeSync, openCanvasConnectSheet, refreshCanvasSync,
} from '../connectors/canvas.js';
import { isDuConnected, openDuConnectSheet } from '../connectors/du.js';
import { getLocalGeminiKey, setLocalGeminiKey } from '../ai.js';
import { icon } from '../icons.js';
import { getLang, setLang } from '../i18n.js';
import { esc, showToast, openSheet, closeSheet } from '../ui.js';
import { isTelegram, haptic } from '../telegram.js';
import { startOnboardingTour } from '../tour.js';

let authTab = 'login';
let adminTab = 'schedule';

export function renderProfile(container, ctx) {
  const { onRefreshShell, onSetTheme, getTheme, onOpenAuthGate } = ctx;
  const authed = isAuthenticated();
  const curTheme = getTheme ? getTheme() : (document.documentElement.dataset.theme || 'spatial');
  const isObsidian = curTheme === 'obsidian' || curTheme === 'dark';
  const curLang = getLang();
  const hasKey = Boolean(getLocalGeminiKey());
  const syncMeta = db.personal.syncMeta || {};

  container.innerHTML = `
    <div class="view-in stack">
      <div>
        <p class="eyebrow">${icon('user', 13)} Аккаунт, стиль и синхронизация</p>
        <h1>Профиль</h1>
      </div>

      <div class="two-col">
        <!-- Левая колонка: Аккаунт + Центр синхронизации Narxoz -->
        <div class="stack">
          <section class="card stack">
            <div class="between" style="flex-wrap:wrap">
              <div style="min-width:0">
                <div class="row" style="gap:7px">
                  <h2>${esc(db.profile.displayName || 'Студент')}</h2>
                  ${isAdmin() ? '<span class="badge badge-crimson">Admin</span>' : authed ? '<span class="badge badge-green">Облако ✓</span>' : '<span class="badge">Без аккаунта</span>'}
                </div>
                <p class="xs muted" style="margin-top:3px">
                  ${authed ? esc(db.profile.email) : 'Локальный режим · войди по эске или Google для облачной синхронизации'}
                </p>
              </div>
              ${authed
                ? `<button type="button" class="btn btn-sm btn-danger" id="btn-signout">${icon('logOut', 14)} Выйти</button>`
                : `<button type="button" class="btn btn-sm btn-primary" id="btn-open-gate">${icon('logIn', 14)} Войти</button>`}
            </div>

            <form id="prof-meta-form" class="stack-sm">
              <div class="field">
                <label for="pm-name">Как к тебе обращаться</label>
                <input class="input" id="pm-name" value="${esc(db.profile.displayName)}" required>
              </div>
              <div class="row">
                <div class="field" style="flex:1"><label for="pm-group">Группа / специальность</label><input class="input" id="pm-group" value="${esc(db.profile.groupCode)}"></div>
                <div class="field" style="flex:1"><label for="pm-major">Программа / курс</label><input class="input" id="pm-major" value="${esc(db.profile.major)}"></div>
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
                  <input class="input" id="sa-email" placeholder="Эска (например, s00000000)" autocomplete="username" required>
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

          <!-- Центр подключений к порталам Narxoz (Эпизоды 2 и 3) -->
          <section class="card stack-sm">
            <div class="between">
              <div class="row" style="gap:7px">
                <span style="color:var(--crimson-strong)">${icon('link', 18)}</span>
                <h3>Синхронизация с Narxoz</h3>
              </div>
              <span class="badge badge-blue">DU + Canvas</span>
            </div>
            <p class="xs muted">Подключи оба портала, чтобы автоматически склеить 100% оценок (ВСК-1 + ВСК-2 + Экзамен), посещаемость, расписание и файлы курсов.</p>

            <div class="sync-service-card">
              <div style="min-width:0">
                <div class="row" style="gap:6px">
                  <strong class="small">canvas.narxoz.kz</strong>
                  <span class="badge ${isCanvasConnected() ? 'badge-green' : 'badge-amber'}">
                    ${isCanvasConnected() ? `Подключён · ${syncMeta.canvasMode === 'ics' ? '.ics' : 'API'}` : 'Не подключён'}
                  </span>
                </div>
                <div class="xs muted" style="margin-top:2px">
                  ${isCanvasConnected()
                    ? `${esc(formatRelativeSync(syncMeta.canvasLastSync))}${syncMeta.canvasSummary?.coursesCount ? ` · ${syncMeta.canvasSummary.coursesCount} курсов · ${syncMeta.canvasSummary.tasksCount || 0} ДЗ` : ''}`
                    : 'Курсы, ДЗ, ВСК-2 (30%), Экзамен (40%), комментарии, файлы'}
                </div>
              </div>
              <div class="row" style="gap:5px;flex-wrap:nowrap">
                ${isCanvasConnected() ? `<button type="button" class="btn btn-icon btn-secondary" id="prof-cv-refresh" title="Обновить Canvas сейчас">${icon('rotate', 15)}</button>` : ''}
                <button type="button" class="btn btn-sm ${isCanvasConnected() ? 'btn-secondary' : 'btn-primary'}" id="prof-cv-connect">
                  ${isCanvasConnected() ? 'Настроить' : 'Подключить'}
                </button>
              </div>
            </div>

            <div class="sync-service-card">
              <div style="min-width:0">
                <div class="row" style="gap:6px">
                  <strong class="small">du.narxoz.kz (AIS DU)</strong>
                  <span class="badge ${isDuConnected() ? 'badge-green' : 'badge-amber'}">
                    ${isDuConnected() ? 'Подключён · DU' : '1-клик / Скан'}
                  </span>
                </div>
                <div class="xs muted" style="margin-top:2px">
                  ${isDuConnected()
                    ? `${esc(formatRelativeSync(syncMeta.duLastSync))}${syncMeta.duSummary ? ` · ВСК-1: ${syncMeta.duSummary.gradesCount || 0} · Явка: ${syncMeta.duSummary.attendanceCount || 0}` : ''}`
                    : 'Профиль, расписание, ВСК-1 (30%), экзамены и уведомления'}
                </div>
              </div>
              <button type="button" class="btn btn-sm ${isDuConnected() ? 'btn-secondary' : 'btn-primary'}" id="prof-du-connect">
                ${isDuConnected() ? 'Обновить' : 'Подключить'}
              </button>
            </div>

            <div class="sync-service-card">
              <div style="min-width:0">
                <div class="row" style="gap:6px">
                  <strong class="small">Telegram-бот</strong>
                  <span class="badge badge-blue">Эпизод 6</span>
                </div>
                <div class="xs muted" style="margin-top:2px">Утренний брифинг, пуши Canvas, /today, /deadlines, /gpa и AI-фото</div>
              </div>
              <button type="button" class="btn btn-sm btn-secondary" id="prof-tg-connect">Привязать</button>
            </div>
          </section>

          <!-- Хаб «Кампус & ЦОО» (Эпизод 5: полезные разделы DU в 1 тап без анкет) -->
          <section class="card stack-sm">
            <div class="between">
              <div class="row" style="gap:7px">
                <span style="color:var(--crimson-strong)">${icon('compass', 18)}</span>
                <h3>Кампус & ЦОО Narxoz</h3>
              </div>
              <span class="badge">Быстрый доступ</span>
            </div>
            <p class="xs muted">Прямые переходы в нужные разделы DU без поиска по меню.</p>
            <div class="campus-grid">
              ${[
                { title: 'Справки ЦОО', sub: 'Запрос документов', url: 'https://du.narxoz.kz/document-requests', ic: 'fileText', c: 'var(--crimson)' },
                { title: 'Справка ЛФК', sub: 'Закрыть болезнь', url: 'https://du.narxoz.kz/lfk/me', ic: 'shield', c: 'var(--green)' },
                { title: 'N-Otinish', sub: 'Обращения в ЦОО', url: 'https://du.narxoz.kz/appeals/list', ic: 'messageSquare', c: 'var(--blue)' },
                { title: 'Пересдача', sub: 'Заявки FX / Retake', url: 'https://du.narxoz.kz/retakes/my', ic: 'alert', c: 'var(--amber)' },
                { title: 'Транскрипт', sub: 'Скачать оценки', url: 'https://du.narxoz.kz/student-grades/me', ic: 'award', c: 'var(--violet)' },
                { title: 'Мероприятия', sub: 'Афиша кампуса', url: 'https://du.narxoz.kz/events', ic: 'calendar', c: 'var(--crimson)' },
                { title: 'Вакансии', sub: 'Стажировки IT', url: 'https://du.narxoz.kz/vacancies', ic: 'zap', c: 'var(--blue)' },
                { title: 'Правила вуза', sub: 'Положения Narxoz', url: 'https://du.narxoz.kz/university-rules', ic: 'book', c: 'var(--green)' },
              ].map((it) => `
                <a class="campus-tile" href="${it.url}" target="_blank" rel="noopener noreferrer" style="--cc:${it.c}">
                  <span class="campus-tile-ic">${icon(it.ic, 16)}</span>
                  <div style="min-width:0">
                    <div class="small" style="font-weight:800;line-height:1.15">${it.title}</div>
                    <div class="xs dim">${it.sub}</div>
                  </div>
                </a>
              `).join('')}
            </div>
          </section>
        </div>

        <!-- Правая колонка: Визуальная студия тем (Spatial vs Obsidian) + Язык + Gemini AI -->
        <div class="stack">
          <section class="card stack">
            <div>
              <p class="eyebrow">${icon('sparkles', 12)} Стиль интерфейса 3.0</p>
              <h3>Выбери оформление</h3>
            </div>

            <div class="theme-studio">
              <button type="button" class="theme-card ${!isObsidian ? 'active' : ''}" data-pick-theme="spatial">
                <div class="theme-preview spatial">
                  <span class="theme-preview-bar"></span>
                  <div class="theme-preview-dots"><i></i><i></i><i></i></div>
                </div>
                <div>
                  <strong class="small">Spatial Warm</strong>
                  <div class="xs muted">Мягкий тёплый · не режет глаза</div>
                </div>
              </button>

              <button type="button" class="theme-card ${isObsidian ? 'active' : ''}" data-pick-theme="obsidian">
                <div class="theme-preview obsidian">
                  <span class="theme-preview-bar"></span>
                  <div class="theme-preview-dots"><i></i><i></i><i></i></div>
                </div>
                <div>
                  <strong class="small">Obsidian Black</strong>
                  <div class="xs muted">Глубокий чёрный · яркие акценты</div>
                </div>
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
                <div class="xs muted">${isTelegram() ? 'Telegram Mini App активен ✓' : 'PWA / Веб-приложение (совместимо с Telegram)'}</div>
              </div>
              <span class="badge ${isTelegram() ? 'badge-green' : 'badge-blue'}">${isTelegram() ? 'Telegram' : 'PWA 3.0'}</span>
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
            <p class="xs muted">Нужен для генерации AI-конспектов и распознавания скриншотов, если не задана серверная функция <code>ai-study</code>. Ключ хранится только в твоём браузере.</p>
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

  container.querySelector('#prof-tg-connect')?.addEventListener('click', () => {
    haptic('light');
    openTelegramBotSheet();
  });

  container.querySelector('#prof-du-connect')?.addEventListener('click', () => {
    haptic('light');
    openDuConnectSheet(() => {
      onRefreshShell();
      renderProfile(container, ctx);
    });
  });

  container.querySelector('#prof-cv-connect')?.addEventListener('click', () => {
    haptic('light');
    openCanvasConnectSheet(() => {
      onRefreshShell();
      renderProfile(container, ctx);
    });
  });

  container.querySelector('#prof-cv-refresh')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const r = await refreshCanvasSync();
      showToast(
        r.mode === 'api'
          ? `Canvas обновлён: ${r.coursesCount} курсов, ${r.tasksCount} ДЗ!`
          : `Календарь Canvas обновлён (+${r.added})!`,
        'success'
      );
      onRefreshShell();
      renderProfile(container, ctx);
    } catch (err) {
      btn.disabled = false;
      showToast(err.message === 'EDGE_NOT_DEPLOYED' ? 'Сначала задеплой canvas-sync в Supabase' : err.message, 'error');
    }
  });

  container.querySelector('#btn-open-gate')?.addEventListener('click', () => {
    haptic('light');
    onOpenAuthGate?.();
  });

  container.querySelectorAll('[data-pick-theme]').forEach((b) =>
    b.addEventListener('click', () => {
      haptic('selection');
      onSetTheme?.(b.dataset.pickTheme);
      showToast(b.dataset.pickTheme === 'obsidian' ? 'Стиль: Obsidian Command (тёмный)' : 'Стиль: Spatial SuperApp (яркий)');
      renderProfile(container, ctx);
    })
  );

  container.querySelectorAll('[data-atab]').forEach((b) =>
    b.addEventListener('click', () => { authTab = b.dataset.atab; renderProfile(container, ctx); })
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
    renderProfile(container, ctx);
  });

  container.querySelector('#btn-signout')?.addEventListener('click', async () => {
    await signOut();
    onRefreshShell();
    showToast('Ты вышел из облачного аккаунта');
    onOpenAuthGate?.();
  });

  container.querySelector('#btn-sync-now')?.addEventListener('click', async () => {
    await syncFromCloud();
    onRefreshShell();
    showToast('Данные синхронизированы', 'success');
    renderProfile(container, ctx);
  });

  container.querySelector('#prof-replay-tour')?.addEventListener('click', () => {
    location.hash = '#today';
    setTimeout(() => startOnboardingTour({ force: true }), 180);
  });

  container.querySelectorAll('[data-set-lang]').forEach((b) =>
    b.addEventListener('click', () => {
      setLang(b.dataset.setLang);
      onRefreshShell();
      renderProfile(container, ctx);
    })
  );

  container.querySelector('#ai-key-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    setLocalGeminiKey(container.querySelector('#ai-key-in').value);
    showToast(getLocalGeminiKey() ? 'Ключ Gemini сохранён локально!' : 'Ключ очищен', 'success');
    renderProfile(container, ctx);
  });

  if (isAdmin()) bindAdminEvents(container, ctx);
}

function openTelegramBotSheet() {
  const authed = isAuthenticated();
  openSheet('Telegram-бот Narxoz Flow', `
    <div class="stack">
      <div class="card-subtle stack-sm">
        <strong class="small">Что умеет бот-компаньон:</strong>
        <p class="xs muted" style="line-height:1.55">
          • <code>/today</code> — твои пары и аудитории на сегодня<br>
          • <code>/deadlines</code> — 🔥 горящие дедлайны Canvas<br>
          • <code>/gpa</code> — 100% прогноз GPA и статус стипендии<br>
          • <code>/sync</code> — живое обновление Canvas прямо из чата<br>
          • <strong>Фото доски / текст с <code>#конспект</code></strong> → Gemini сохранит конспект и SRS прямо в Narxoz Flow!
        </p>
      </div>

      ${authed ? `
        <div id="tg-code-box" class="card stack-sm" style="text-align:center">
          <p class="xs muted">Нажми кнопку, чтобы получить одноразовый код привязки (действует 10 минут):</p>
          <button type="button" class="btn btn-primary btn-full" id="tg-gen-code">${icon('zap', 15)} Получить код привязки</button>
        </div>
      ` : `
        <div class="card-subtle">
          <p class="xs muted">Чтобы привязать Telegram-бота к своим оценкам и расписанию, сначала войди в облачный аккаунт Narxoz Flow выше.</p>
        </div>
      `}
    </div>
  `, (sh) => {
    sh.querySelector('#tg-gen-code')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const box = sh.querySelector('#tg-code-box');
      btn.disabled = true;
      btn.textContent = 'Генерируем код…';
      try {
        const code = await createTelegramLinkCode();
        const cmd = `/start ${code}`;
        box.innerHTML = `
          <p class="xs muted">Отправь эту команду своему боту Narxoz Flow в Telegram:</p>
          <div class="formula-box mono" style="margin:6px 0;text-align:center;font-size:1.1rem">${esc(cmd)}</div>
          <button type="button" class="btn btn-sm btn-soft btn-full" id="tg-copy-cmd">${icon('copy', 14)} Скопировать команду</button>
        `;
        box.querySelector('#tg-copy-cmd')?.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(cmd);
            showToast('Команда скопирована — отправь её боту!', 'success');
          } catch {}
        });
      } catch (err) {
        btn.disabled = false;
        btn.innerHTML = `${icon('zap', 15)} Получить код привязки`;
        showToast(err.message, 'error');
      }
    });
  });
}

function renderSecureAdminPanel() {
  const courses = getCourses();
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
      <select class="select" id="at-sub">${courses.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select>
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
    showToast('Тема опубликована в «Курсы»!', 'success');
    renderProfile(container, ctx);
  });
}
