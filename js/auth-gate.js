// Стартовый экран входа Narxoz Flow 4.2 (Auth Gate)
// - Вход и мгновенная регистрация по эске студента (sXXXXXXXX -> @narxoz.kz) или Email + пароль (без Google OAuth)
// - Поддерживает быстрый ввод вида sXXXXXXXX:пароль и восстановление пароля
// - Всегда есть честная кнопка «Посмотреть без аккаунта» (гостевой просмотр)
// - Переключатель тем Spatial Warm (мягкий светлый) / Obsidian Black (чёрный) прямо на старте
import {
  db, signInWithEmail, signUpWithEmail, resetPasswordEmail,
  enterGuestMode, normalizeLoginToEmail, isCloudConfigured,
} from './db.js';
import { CONFIG } from './config.js';
import { t, getLang, cycleLang } from './i18n.js';
import { icon } from './icons.js';
import { esc, showToast } from './ui.js';
import { haptic } from './telegram.js';

let gateMode = 'login'; // 'login' | 'signup'
let showPass = false;

export function closeAuthGate() {
  const host = document.getElementById('auth-gate');
  if (!host) return;
  host.classList.remove('open');
  document.body.classList.remove('gate-open');
  setTimeout(() => { host.hidden = true; host.innerHTML = ''; }, 180);
}

export function openAuthGate({ allowClose = false, onSuccess, onGuest, onToggleTheme, getTheme } = {}) {
  const host = document.getElementById('auth-gate');
  if (!host) return;

  const draw = () => {
    const curTheme = getTheme ? getTheme() : (document.documentElement.dataset.theme || 'spatial');
    const isDark = curTheme === 'obsidian' || curTheme === 'dark';

    host.innerHTML = `
      <div class="auth-gate-shell view-in">
        <div class="auth-gate-bar">
          <div class="row" style="gap:10px">
            <span class="brand-logo">NF</span>
            <div class="brand-text">
              <span class="brand-title">Narxoz Flow</span>
              <span class="brand-sub">Student OS · ${esc(CONFIG.APP_VERSION)}</span>
            </div>
          </div>
          <div class="row" style="gap:7px">
            <button type="button" class="pill-btn mono" id="ag-lang" aria-label="Язык">${esc(getLang().toUpperCase())}</button>
            <button type="button" class="pill-btn" id="ag-theme" title="Переключить стиль Spatial / Obsidian">
              ${icon(isDark ? 'sun' : 'moon', 15)}
              <span style="margin-left:5px">${isDark ? 'Obsidian' : 'Spatial'}</span>
            </button>
            ${allowClose ? `<button type="button" class="btn btn-icon btn-secondary" id="ag-close" aria-label="Закрыть">${icon('x', 17)}</button>` : ''}
          </div>
        </div>

        <div class="auth-gate-grid">
          <section class="auth-showcase">
            <span class="auth-eyebrow">${icon('sparkles', 13)} ${esc(t('auth.eyebrow'))}</span>
            <h1 class="auth-hero-title">${t('auth.title')}</h1>
            <p class="auth-hero-sub">${esc(t('auth.sub'))}</p>

            <div class="auth-features">
              <div class="auth-feat">
                <span class="auth-feat-ic" style="--fc:var(--crimson)">${icon('award', 18)}</span>
                <div>
                  <strong>Универсальные оценки & GPA</strong>
                  <p class="xs muted">ВСК-1 из DU + ВСК-2 из Canvas + Спасатель стипендии и Retake (₸)</p>
                </div>
              </div>
              <div class="auth-feat">
                <span class="auth-feat-ic" style="--fc:var(--blue)">${icon('layers', 18)}</span>
                <div>
                  <strong>Свои курсы, файлы & AI-сканер</strong>
                  <p class="xs muted">Силлабус из PDF, прямые ссылки на слайды и AI-конспекты</p>
                </div>
              </div>
              <div class="auth-feat">
                <span class="auth-feat-ic" style="--fc:var(--green)">${icon('shield', 18)}</span>
                <div>
                  <strong>Регистрация А/Б/В & Банк РК</strong>
                  <p class="xs muted">Конструктор потоков без конфликтов + 100% анонимный Банк РК</p>
                </div>
              </div>
            </div>
          </section>

          <section class="auth-card">
            <div class="seg two" role="tablist">
              <button type="button" class="${gateMode === 'login' ? 'active' : ''}" data-ag-mode="login">${esc(t('auth.loginTab'))}</button>
              <button type="button" class="${gateMode === 'signup' ? 'active' : ''}" data-ag-mode="signup">${esc(t('auth.signupTab'))}</button>
            </div>

            <form id="ag-form" class="stack-sm" style="margin-top:14px">
              ${gateMode === 'signup' ? `
                <div class="field">
                  <label for="ag-name">${esc(t('auth.nameLbl'))}</label>
                  <input class="input" id="ag-name" placeholder="Например: Алихан Касымов" value="${esc(db.profile.displayName === 'Студент' ? '' : db.profile.displayName)}" autocomplete="name">
                </div>` : ''}

              <div class="field">
                <label for="ag-login">${esc(t('auth.loginLbl'))}</label>
                <input class="input" id="ag-login" placeholder="Например: s00000000 или email" autocomplete="username" required>
                <span class="xs muted mono" id="ag-login-hint" hidden></span>
              </div>

              <div class="field">
                <div class="row-between">
                  <label for="ag-pass">${esc(t('auth.passLbl'))}</label>
                  ${gateMode === 'login' && isCloudConfigured() ? `<button type="button" class="xs" id="ag-forgot" style="color:var(--crimson-strong);font-weight:750">${esc(t('auth.forgot'))}</button>` : ''}
                </div>
                <div class="pass-wrap">
                  <input class="input" type="${showPass ? 'text' : 'password'}" id="ag-pass"
                    placeholder="Минимум 6 символов"
                    autocomplete="${gateMode === 'login' ? 'current-password' : 'new-password'}"
                    minlength="6" required>
                  <button type="button" class="pass-eye" id="ag-eye" aria-label="Показать пароль">
                    ${icon(showPass ? 'eyeOff' : 'eye', 17)}
                  </button>
                </div>
              </div>

              <p id="ag-err" class="xs auth-err" hidden></p>

              <button type="submit" class="btn btn-primary btn-full" id="ag-submit" style="margin-top:4px">
                ${icon('logIn', 16)} ${esc(gateMode === 'login' ? t('auth.submitLogin') : t('auth.submitSignup'))}
              </button>
            </form>

            <div class="auth-trust">
              <span style="color:var(--green);flex:none;margin-top:1px">${icon('lock', 15)}</span>
              <span class="xs muted">${esc(t('auth.trust'))}</span>
            </div>

            <button type="button" class="btn btn-ghost btn-full" id="ag-guest" style="margin-top:6px">
              ${esc(t('auth.guest'))}
            </button>
          </section>
        </div>
      </div>
    `;

    host.querySelector('#ag-lang')?.addEventListener('click', () => {
      haptic('light');
      cycleLang();
      draw();
    });

    host.querySelector('#ag-theme')?.addEventListener('click', () => {
      haptic('light');
      onToggleTheme?.();
      draw();
    });

    host.querySelector('#ag-close')?.addEventListener('click', () => {
      haptic('light');
      closeAuthGate();
    });

    host.querySelectorAll('[data-ag-mode]').forEach((b) =>
      b.addEventListener('click', () => {
        haptic('selection');
        gateMode = b.dataset.agMode;
        draw();
      })
    );

    const loginInp = host.querySelector('#ag-login');
    const passInp = host.querySelector('#ag-pass');
    const hintEl = host.querySelector('#ag-login-hint');
    loginInp?.addEventListener('input', () => {
      let val = loginInp.value.trim();
      // Поддержка быстрого ввода вида sXXXXXXXX:пароль
      if (val.includes(':') && !val.includes('@') && passInp && !passInp.value) {
        const idx = val.indexOf(':');
        const idPart = val.slice(0, idx).trim();
        const pwPart = val.slice(idx + 1);
        if (/^[a-z0-9._-]{3,40}$/i.test(idPart) && pwPart.length >= 1) {
          loginInp.value = idPart;
          passInp.value = pwPart;
          val = idPart;
        }
      }
      if (val && !val.includes('@') && /^[a-z0-9._-]{3,40}$/i.test(val)) {
        hintEl.textContent = `Аккаунт: ${normalizeLoginToEmail(val)}`;
        hintEl.hidden = false;
      } else {
        hintEl.hidden = true;
      }
    });

    host.querySelector('#ag-eye')?.addEventListener('click', () => {
      showPass = !showPass;
      const inp = host.querySelector('#ag-pass');
      if (inp) inp.type = showPass ? 'text' : 'password';
      const btn = host.querySelector('#ag-eye');
      if (btn) btn.innerHTML = icon(showPass ? 'eyeOff' : 'eye', 17);
    });

    host.querySelector('#ag-forgot')?.addEventListener('click', async () => {
      const login = host.querySelector('#ag-login')?.value.trim() || '';
      if (!login) {
        showToast('Сначала введи свою эску или email в поле логина', 'error');
        host.querySelector('#ag-login')?.focus();
        return;
      }
      const res = await resetPasswordEmail(login);
      if (res.error) showToast(res.error, 'error');
      else showToast(t('auth.forgotSent', { email: res.email }), 'success');
    });

    host.querySelector('#ag-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = host.querySelector('#ag-login').value.trim();
      const password = host.querySelector('#ag-pass').value;
      const displayName = host.querySelector('#ag-name')?.value.trim() || '';
      const errEl = host.querySelector('#ag-err');
      const submitBtn = host.querySelector('#ag-submit');
      errEl.hidden = true;
      submitBtn.disabled = true;
      submitBtn.textContent = gateMode === 'login' ? 'Входим…' : 'Создаём аккаунт…';

      const res = gateMode === 'login'
        ? await signInWithEmail({ email, password })
        : await signUpWithEmail({ email, password, displayName: displayName || email.split('@')[0] });

      if (res.error) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `${icon('logIn', 16)} ${gateMode === 'login' ? 'Войти и синхронизировать' : 'Создать аккаунт'}`;
        if (gateMode === 'login' && /неверный/i.test(res.error)) {
          errEl.innerHTML = `
            <div>${esc(res.error)}. Если ты в <strong>Narxoz Flow</strong> впервые, аккаунт сначала нужно создать:</div>
            <button type="button" class="btn btn-sm btn-soft" id="ag-quick-signup" style="margin-top:8px;width:100%">
              Зарегистрировать ${esc(normalizeLoginToEmail(email))} с этим паролем →
            </button>
          `;
          errEl.querySelector('#ag-quick-signup')?.addEventListener('click', () => {
            gateMode = 'signup';
            const savedEmail = email;
            const savedPass = password;
            draw();
            const lIn = host.querySelector('#ag-login');
            const pIn = host.querySelector('#ag-pass');
            if (lIn) lIn.value = savedEmail;
            if (pIn) pIn.value = savedPass;
            host.querySelector('#ag-form')?.requestSubmit();
          });
        } else {
          errEl.textContent = res.error;
        }
        errEl.hidden = false;
        haptic('error');
        return;
      }

      if (res.confirmEmail) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `${icon('check', 16)} Проверь почту`;
        showToast(`Письмо отправлено на ${res.resolvedEmail || email}! Подтверди и войди.`, 'success');
        gateMode = 'login';
        draw();
        return;
      }

      haptic('success');
      showToast(`Добро пожаловать в Narxoz Flow ${CONFIG.APP_VERSION}!`, 'success');
      closeAuthGate();
      onSuccess?.();
    });

    host.querySelector('#ag-guest')?.addEventListener('click', () => {
      haptic('selection');
      enterGuestMode();
      closeAuthGate();
      showToast('Режим просмотра без аккаунта · войти можно в любой момент');
      onGuest?.();
    });
  };

  host.hidden = false;
  document.body.classList.add('gate-open');
  draw();
  requestAnimationFrame(() => host.classList.add('open'));
}
