// Панель основателя Narxoz Flow 4.4 (доступна СТРОГО только для role = 'admin')
// Живые метрики из Supabase RPC `nf4_founder_analytics()`:
// - Студенты, рост за 24ч / 7д, воронка Canvas / DU / Telegram / WebCal
// - Активность комьюнити (Банк РК, чаты потоков, опросы, Swap Board)
// - Разбивка по факультетам/специальностям, топ-рефереры и последние регистрации (анонимно «Имя Ф.»)
import { isAdmin, fetchFounderAnalytics } from '../db.js';
import { icon } from '../icons.js';
import { esc, showToast } from '../ui.js';
import { haptic } from '../telegram.js';

function pct(part, total) {
  if (!total) return 0;
  return Math.min(100, Math.round((Number(part || 0) / Number(total)) * 100));
}

function relTime(iso) {
  if (!iso) return '';
  const diffMin = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (diffMin < 2) return 'только что';
  if (diffMin < 60) return `${diffMin} мин назад`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `${h} ч назад`;
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

export async function renderAdmin(root) {
  if (!isAdmin()) {
    root.innerHTML = `<section class="card stack-sm"><h2>Доступ ограничен</h2><p class="sm muted">Эта панель доступна только администратору Narxoz Flow.</p><a class="btn btn-sm btn-primary" href="#today">На главную</a></section>`;
    return;
  }

  root.innerHTML = `<div class="view-in stack">
    <div class="row-between" style="flex-wrap:wrap;gap:10px">
      <div>
        <div class="eyebrow">Founder Analytics · Narxoz Flow 4.4</div>
        <h1>👑 Панель основателя</h1>
      </div>
      <div class="row" style="gap:7px">
        <button type="button" class="btn btn-xs btn-primary" id="adm-refresh">${icon('rotate', 13)} Обновить</button>
        <a class="btn btn-xs btn-soft" href="#profile">${icon('arrowLeft', 13)} Профиль</a>
      </div>
    </div>
    <div class="card center muted sm" style="padding:28px" id="adm-body">Загружаем живую аналитику из Supabase…</div>
  </div>`;

  const paintData = async () => {
    const body = root.querySelector('#adm-body');
    if (!body) return;
    try {
      const d = await fetchFounderAnalytics();
      const total = Number(d?.totalUsers) || 0;
      const funnel = [
        { label: 'Canvas LMS', val: Number(d?.canvasLinked) || 0, color: 'var(--crimson)' },
        { label: 'Telegram-бот (@narxozflow_bot)', val: Number(d?.tgLinked) || 0, color: 'var(--blue)' },
        { label: 'AIS DU синхронизирован', val: Number(d?.duLinked) || 0, color: 'var(--green)' },
        { label: 'Живой календарь (WebCal)', val: Number(d?.webcalActive) || 0, color: 'var(--violet)' },
      ];
      const majors = Array.isArray(d?.majors) ? d.majors : [];
      const topRefs = Array.isArray(d?.topReferrers) ? d.topReferrers : [];
      const recent = Array.isArray(d?.recentSignups) ? d.recentSignups : [];

      body.className = 'stack';
      body.style.padding = '0';
      body.style.background = 'transparent';
      body.style.border = 'none';
      body.style.boxShadow = 'none';

      body.innerHTML = `
        <!-- Главные KPI -->
        <div class="founder-kpi-grid">
          <div class="card card-flat stack-xs" style="padding:14px">
            <span class="xs muted">Всего студентов</span>
            <div class="mono" style="font-size:1.75rem;font-weight:900;line-height:1">${total}</div>
            <span class="xs" style="color:var(--green)">+${Number(d?.newToday) || 0} сегодня · +${Number(d?.newLast7d) || 0} за 7д</span>
          </div>
          <div class="card card-flat stack-xs" style="padding:14px">
            <span class="xs muted">Подключили Canvas</span>
            <div class="mono" style="font-size:1.75rem;font-weight:900;line-height:1">${Number(d?.canvasLinked) || 0}</div>
            <span class="xs muted">${pct(d?.canvasLinked, total)}% от всех</span>
          </div>
          <div class="card card-flat stack-xs" style="padding:14px">
            <span class="xs muted">Привязали Telegram</span>
            <div class="mono" style="font-size:1.75rem;font-weight:900;line-height:1">${Number(d?.tgLinked) || 0}</div>
            <span class="xs muted">${pct(d?.tgLinked, total)}% от всех</span>
          </div>
          <div class="card card-flat stack-xs" style="padding:14px">
            <span class="xs muted">По рефералке</span>
            <div class="mono" style="font-size:1.75rem;font-weight:900;line-height:1;color:var(--crimson-strong)">${Number(d?.totalReferrals) || 0}</div>
            <span class="xs muted">WebCal: ${Number(d?.webcalActive) || 0} · DU: ${Number(d?.duLinked) || 0}</span>
          </div>
        </div>

        <!-- Воронка подключений -->
        <section class="card stack-sm">
          <div class="row-between">
            <h3>Воронка активации</h3>
            <span class="xs muted mono">Обновлено: ${new Date(d?.generatedAt || Date.now()).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</span>
          </div>
          <div class="stack-xs">
            ${funnel.map((f) => {
              const p = pct(f.val, total);
              return `<div class="stack-xs" style="gap:4px">
                <div class="row-between xs">
                  <strong>${esc(f.label)}</strong>
                  <span class="mono muted">${f.val} / ${total} (${p}%)</span>
                </div>
                <div class="founder-bar"><i style="width:${p}%;background:${f.color}"></i></div>
              </div>`;
            }).join('')}
          </div>
        </section>

        <!-- Активность комьюнити -->
        <section class="card stack-sm">
          <h3>Активность кампуса</h3>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <span class="badge badge-soft mono">🛡 Банк РК: ${Number(d?.totalExamReports) || 0}</span>
            <span class="badge badge-soft mono">⭐ Отзывы: ${Number(d?.totalReviews) || 0}</span>
            <span class="badge badge-soft mono">💬 Сообщения потоков: ${Number(d?.totalStreamMessages) || 0}</span>
            <span class="badge badge-soft mono">🔥 Голосов в опросах: ${Number(d?.totalPollVotes) || 0}</span>
            <span class="badge badge-soft mono">🔄 Swap Board: ${Number(d?.totalSwapPosts) || 0}</span>
          </div>
          <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:4px">
            <a class="btn btn-xs btn-soft" href="#reg">📋 Импорт таблицы DU</a>
            <a class="btn btn-xs btn-soft" href="#today">🔥 Создать Опрос дня</a>
            <a class="btn btn-xs btn-soft" href="#teachers">🛡 Модерация Банка РК</a>
          </div>
        </section>

        <div class="two-col">
          <!-- Специальности / факультеты -->
          <section class="card stack-sm">
            <h3>🎓 Специальности</h3>
            ${majors.length ? `<div class="stack-xs">
              ${majors.map((m) => `
                <div class="rk-mini-row">
                  <span class="sm" style="min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(m.major)}</span>
                  <span class="badge badge-soft mono">${m.cnt}</span>
                </div>
              `).join('')}
            </div>` : `<p class="xs muted">Пока нет данных</p>`}
          </section>

          <!-- Топ-амбассадоры -->
          <section class="card stack-sm">
            <h3>🏆 Топ-рефереры</h3>
            ${topRefs.length ? `<div class="stack-xs">
              ${topRefs.map((r, i) => `
                <div class="rk-mini-row">
                  <div style="min-width:0;flex:1">
                    <strong class="sm">${i + 1}. ${esc(r.tag)}</strong>
                    <span class="xs muted mono" style="margin-left:6px">${esc(r.code || '')}</span>
                  </div>
                  <span class="badge ${r.count >= 3 ? 'badge-green' : 'badge-soft'} mono">+${r.count}</span>
                </div>
              `).join('')}
            </div>` : `<p class="xs muted">Пока никто не пригласил друзей — поделись ссылкой из Профиля!</p>`}
          </section>
        </div>

        <!-- Последние регистрации -->
        <section class="card stack-sm">
          <h3>🆕 Последние регистрации</h3>
          ${recent.length ? `<div class="stack-xs">
            ${recent.map((u) => `
              <div class="rk-mini-row">
                <div style="min-width:0;flex:1">
                  <div style="font-weight:750;font-size:.86rem">${esc(u.tag)} <span class="xs muted" style="font-weight:500">· ${esc(u.major)}</span></div>
                  <div class="xs muted">${esc(relTime(u.created_at))}</div>
                </div>
                <div class="row" style="gap:4px;flex:none">
                  ${u.has_canvas ? `<span class="badge badge-green">Canvas</span>` : ''}
                  ${u.has_tg ? `<span class="badge badge-soft">TG</span>` : ''}
                  ${u.has_cal ? `<span class="badge badge-soft">Cal</span>` : ''}
                </div>
              </div>
            `).join('')}
          </div>` : `<p class="xs muted">Регистраций пока нет</p>`}
        </section>
      `;
    } catch (err) {
      body.innerHTML = `<div class="nf-hint">⚠️ Не удалось загрузить аналитику: ${esc(err?.message || err)}</div>`;
    }
  };

  root.querySelector('#adm-refresh')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    haptic('light');
    btn.disabled = true;
    await paintData();
    btn.disabled = false;
    showToast('Аналитика обновлена', 'success');
  });

  await paintData();
}
