// Правая шторка «Мои оценки» (Narxoz Flow 4.4):
// - Независимая кнопка сверху справа (стиль Canvas + живые % + GPA + Спасатель стипендии + Wrapped)
// - Калькулятор Retake в тенге (₸) с настраиваемым тарифом за 1 кредит
// - Детектор расхождений Canvas ↔ AIS DU (Auto-Audit) + 1-клик генератор письма преподавателю!
import {
  db, computeSemesterGPA, getAllTasks, isTaskDone, getFocusStreak,
  getCreditPriceKzt, setCreditPriceKzt, computeAcademicCalendar,
} from '../db.js';
import { getCourses, getCourseMetrics } from '../courses.js';
import {
  computeSemesterRetakeSummary, detectCanvasDuMismatches,
  buildAppealEmailText, formatKzt,
} from '../grades-math.js';
import { refreshCanvasSync, isCanvasConnected, openCanvasConnectSheet } from '../connectors/canvas.js';
import { isDuConnected } from '../connectors/du.js';
import { openFloatingAI } from './fab-dock.js';
import { icon } from '../icons.js';
import { t, getLang } from '../i18n.js';
import { esc, showToast, openSheet, renderHintBox } from '../ui.js';
import { haptic } from '../telegram.js';

let drawerCleanup = null;

export function updateTopGradesBadge() {
  const icEl = document.getElementById('top-grades-ic');
  if (icEl && !icEl.innerHTML) icEl.innerHTML = icon('award', 15);
  const badge = document.getElementById('top-grades-badge');
  if (!badge) return;
  const gpa = computeSemesterGPA();
  badge.textContent = gpa.hasRealData ? gpa.gpa.toFixed(2) : (gpa.rows.length ? `${gpa.gpa.toFixed(2)}*` : '—');
}

export function openAppealEmailSheet(issue) {
  const { subject, body } = buildAppealEmailText(issue, db.profile?.displayName || 'Студент');
  const fullText = `Тема: ${subject}\n\n${body}`;

  openSheet('✉️ Письмо преподавателю (Сверка Canvas ↔ DU)', `
    <div class="stack">
      <div class="card card-flat stack-xs" style="padding:12px;border-color:var(--crimson-border);background:var(--surface-2)">
        <div class="row-between" style="flex-wrap:wrap;gap:6px">
          <strong class="sm">${esc(issue.courseName)}</strong>
          <span class="badge badge-crimson mono">${esc(issue.field)}: ${issue.diff > 0 ? `+${issue.diff}` : issue.diff}%</span>
        </div>
        <div class="xs muted mono">Canvas LMS: <strong>${issue.canvas}%</strong> · AIS DU: <strong>${issue.du}%</strong></div>
      </div>

      <div class="field">
        <label>Тема письма</label>
        <input class="input" id="ap-subj" value="${esc(subject)}">
      </div>
      <div class="field">
        <label>Текст обращения (можно отредактировать)</label>
        <textarea class="textarea" id="ap-body" style="min-height:175px">${esc(body)}</textarea>
      </div>

      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button type="button" class="btn btn-primary" id="ap-copy" style="flex:1">${icon('copy', 15)} Скопировать письмо</button>
        <button type="button" class="btn btn-ai" id="ap-ai">${icon('sparkles', 14)} В AI (KZ/EN)</button>
      </div>
    </div>
  `, (box, close) => {
    box.querySelector('#ap-copy')?.addEventListener('click', async () => {
      const s = box.querySelector('#ap-subj')?.value || subject;
      const b = box.querySelector('#ap-body')?.value || body;
      try {
        await navigator.clipboard.writeText(`Тема: ${s}\n\n${b}`);
        haptic('success');
        showToast('Письмо скопировано — вставляй в Outlook или Canvas Inbox!', 'success');
      } catch {
        showToast('Не удалось скопировать', 'error');
      }
    });
    box.querySelector('#ap-ai')?.addEventListener('click', () => {
      const b = box.querySelector('#ap-body')?.value || body;
      close();
      openFloatingAI(`Сделай это обращение к преподавателю максимально вежливым и аккуратным (и при необходимости переведи на казахский/английский):\n\n${b}`);
    });
  });
}

function schemeShortLabel(scheme) {
  if (scheme === '1rk') return '60/40';
  if (scheme === 'summative') return '100%';
  return '30/30/40';
}

function targetHintText(score) {
  if (score.scheme === 'summative') {
    return score.total >= 70 ? t('grades.alreadyOk') : `Нужно ≥ 70% (${Math.max(0, Math.round(70 - score.total))}% до цели)`;
  }
  if (score.failedAdmission) return t('grades.retakeRisk');
  const req70 = score.targets.scholarship;
  if (req70 === Infinity) {
    const req50 = score.targets.pass;
    return req50 === Infinity ? t('grades.needImpossible') : `${t('grades.needImpossible')} · ${t('grades.needFinal50', { n: req50 })}`;
  }
  if (req70 !== null && req70 <= 50) return `${t('grades.alreadyOk')} · Final ≥ 50`;
  return req70 ? t('grades.needFinal70', { n: req70 }) : '';
}

export function openWrappedSheet() {
  const gpa = computeSemesterGPA();
  const courses = getCourses();
  const tasks = getAllTasks();
  const doneCnt = tasks.filter((tk) => isTaskDone(tk.id)).length;
  const focusMin = db.personal.focusMin || 0;
  const focusHrs = (focusMin / 60).toFixed(1);
  const streak = getFocusStreak();
  const topCourse = gpa.rows.slice().sort((a, b) => (b.currentPct ?? b.total) - (a.currentPct ?? a.total))[0];

  const archetype = gpa.gpa >= 3.67
    ? 'Легенда Нархоза (A-уровень)'
    : gpa.scholarshipSafe
      ? 'Стипендия под замком'
      : doneCnt >= 15
        ? 'Укротитель дедлайнов Canvas'
        : 'Выживший на силе воли';

  const shareText = [
    `🎓 Мой Narxoz Semester Wrapped (${db.personal.syncMeta?.semester || '2026-2027'})`,
    `• Прогноз GPA: ${gpa.gpa.toFixed(2)} / 4.00`,
    `• Закрыто ДЗ: ${doneCnt} из ${tasks.length}`,
    `• В фокусе: ${focusHrs} ч (стрик ${streak} дн.)`,
    topCourse ? `• Лучший курс: ${topCourse.subject.name} (${Math.round(topCourse.currentPct ?? topCourse.total)}%)` : '',
    `• Архетип: ${archetype}`,
    `Собрано в Narxoz Flow → https://narxoz-flow.vercel.app`,
  ].filter(Boolean).join('\n');

  openSheet('Narxoz Semester Wrapped', `
    <div class="wrapped-card">
      <div class="row-between">
        <span class="badge" style="background:rgba(255,36,78,.22);color:#FF7A94">NARXOZ WRAPPED · ${esc(db.personal.syncMeta?.semester || '2026-2027')}</span>
        <span class="mono xs" style="opacity:.7">4.6</span>
      </div>
      <div>
        <div class="xs" style="opacity:.72;text-transform:uppercase;letter-spacing:.08em">Твой архетип семестра</div>
        <h2 style="font-size:1.55rem;margin-top:4px">${esc(archetype)}</h2>
      </div>
      <div class="wrapped-stat-grid">
        <div class="wrapped-stat">
          <div class="xs" style="opacity:.7">Прогноз GPA</div>
          <div class="mono" style="font-size:1.55rem;font-weight:900;color:#10B981">${gpa.gpa.toFixed(2)}</div>
        </div>
        <div class="wrapped-stat">
          <div class="xs" style="opacity:.7">Закрыто ДЗ</div>
          <div class="mono" style="font-size:1.55rem;font-weight:900;color:#FF5274">${doneCnt} / ${tasks.length}</div>
        </div>
        <div class="wrapped-stat">
          <div class="xs" style="opacity:.7">Часов в фокусе</div>
          <div class="mono" style="font-size:1.4rem;font-weight:900;color:#38BDF8">${focusHrs} ч</div>
        </div>
        <div class="wrapped-stat">
          <div class="xs" style="opacity:.7">Курсов в работе</div>
          <div class="mono" style="font-size:1.4rem;font-weight:900;color:#C084FC">${courses.length}</div>
        </div>
      </div>
      ${topCourse ? `<div class="wrapped-stat">
        <div class="xs" style="opacity:.7">Твой сильнейший предмет</div>
        <div style="font-weight:800;margin-top:3px">${esc(topCourse.subject.name)} · <span class="mono" style="color:#10B981">${Math.round(topCourse.currentPct ?? topCourse.total)}%</span></div>
      </div>` : ''}
      <div class="xs" style="opacity:.6;text-align:center">narxoz-flow.vercel.app · @narxozflow_bot</div>
    </div>
    <button type="button" class="btn btn-primary btn-full" id="wr-copy">${icon('copy', 15)} Скопировать итоги для Telegram / сторис</button>
  `, (box) => {
    box.querySelector('#wr-copy')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(shareText);
        showToast('Итоги скопированы — кидай в чат или сторис!', 'success');
      } catch {
        showToast('Не удалось скопировать', 'error');
      }
    });
  });
}

export function closeGradesDrawer() {
  const bg = document.getElementById('grades-drawer-bg');
  if (!bg) return;
  bg.classList.remove('open');
  document.body.classList.remove('no-scroll');
  if (drawerCleanup) { drawerCleanup(); drawerCleanup = null; }
  setTimeout(() => { if (!bg.classList.contains('open')) bg.hidden = true; }, 190);
}

export function openGradesDrawer() {
  const bg = document.getElementById('grades-drawer-bg');
  const box = document.getElementById('grades-drawer');
  if (!bg || !box) return;

  const paint = () => {
    const gpa = computeSemesterGPA();
    const courses = getCourses();
    const metrics = courses.map((c) => getCourseMetrics(c.id));
    const creditPrice = getCreditPriceKzt();
    const retakeSummary = computeSemesterRetakeSummary(metrics, creditPrice);
    const retakeById = new Map(retakeSummary.rows.map((r) => [r.course.id, r.retake]));
    const mismatches = detectCanvasDuMismatches(metrics);
    const bothSynced = isCanvasConnected() && isDuConnected();

    const curLang = getLang();
    const cal = computeAcademicCalendar();
    const dynSem = curLang === 'kz' ? cal.semesterKz : curLang === 'en' ? cal.semesterEn : cal.semester;
    const semLbl = (db.personal.syncMeta?.semester && !/^Осень 2026-2027$/i.test(db.personal.syncMeta.semester))
      ? db.personal.syncMeta.semester
      : dynSem;
    const crUnit = curLang === 'en' ? 'cr.' : 'кр.';
    const rk1Lbl = curLang === 'kz' ? 'АБ1' : curLang === 'en' ? 'MT1' : 'ВСК1';
    const rk2Lbl = curLang === 'kz' ? 'АБ2' : curLang === 'en' ? 'MT2' : 'ВСК2';
    const rkSingleLbl = curLang === 'kz' ? 'АБ' : curLang === 'en' ? 'MT' : 'РК';
    const sumLbl = curLang === 'kz' ? 'Жиынтық' : curLang === 'en' ? 'Summative' : 'Суммативно';

    box.innerHTML = `
      <div class="drawer-head">
        <div>
          <h2 style="font-size:1.15rem">${esc(t('grades.title'))}</h2>
          <p class="xs muted">${esc(semLbl)}</p>
        </div>
        <div class="row" style="gap:6px">
          <button type="button" class="btn btn-xs btn-soft" id="gd-sync" title="${esc(t('today.refresh'))}">${icon('rotate', 14)}</button>
          <button type="button" class="btn btn-icon btn-ghost" id="gd-close" aria-label="Закрыть">${icon('x', 18)}</button>
        </div>
      </div>

      <!-- Сводка GPA + Спасатель стипендии -->
      <div class="card card-flat" style="padding:14px;background:var(--surface-2)">
        <div class="row-between">
          <div>
            <div class="xs muted">${esc(t('grades.semesterGpa'))}${!courses.length ? '' : gpa.hasRealData ? '' : ' (What-If)'}</div>
            <div class="mono" style="font-size:1.9rem;font-weight:900;line-height:1.1;margin-top:2px">${courses.length ? gpa.gpa.toFixed(2) : '—'} <span class="sm muted">/ 4.00</span></div>
          </div>
          ${courses.length ? `<span class="badge ${gpa.retakeRiskCount ? 'badge-crimson' : gpa.scholarshipSafe ? 'badge-green' : 'badge-amber'}">
            ${gpa.retakeRiskCount ? esc(t('grades.retakeRisk')) : gpa.scholarshipSafe ? '≥ 70% ✓' : '< 70%'}
          </span>` : `<span class="badge badge-soft">${curLang === 'en' ? 'Waiting for sync' : curLang === 'kz' ? 'Синх күтуде' : 'Ожидает синк'}</span>`}
        </div>
        <p class="xs muted" style="margin-top:6px">
          ${courses.length
            ? `${gpa.scholarshipSafe ? esc(t('grades.scholarshipOk')) : esc(t('grades.scholarshipRisk'))} · ${gpa.totalCredits} ${crUnit}`
            : 'Подключи Canvas LMS или AIS DU, чтобы здесь автоматически появились все твои дисциплины и живые баллы.'}
        </p>
        <div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap">
          ${courses.length
            ? `<button type="button" class="btn btn-xs btn-ai" id="gd-wrapped">${icon('sparkles', 13)} ${esc(t('grades.wrappedBtn'))}</button>`
            : `<button type="button" class="btn btn-xs btn-primary" id="gd-connect-empty">${icon('link', 13)} Подключить Canvas</button>`}
        </div>
      </div>

      <!-- Калькулятор Retake в тенге (₸) -->
      ${courses.length ? `
        <div class="card card-flat stack-xs" style="padding:12px 14px;background:var(--surface-2);${retakeSummary.totalRiskKzt > 0 ? 'border-color:var(--crimson-border)' : ''}">
          <div class="row-between" style="gap:6px;flex-wrap:wrap">
            <strong class="sm">${esc(t('retake.title'))}</strong>
            <span class="badge ${retakeSummary.totalRiskKzt > 0 ? 'badge-crimson' : 'badge-green'} mono">
              ${retakeSummary.totalRiskKzt > 0 ? esc(t('retake.risk', { sum: formatKzt(retakeSummary.totalRiskKzt) })) : esc(t('retake.safe'))}
            </span>
          </div>
          <div class="row-between" style="gap:6px;flex-wrap:wrap">
            <span class="xs muted">${esc(t('retake.tariff'))}</span>
            <div class="row" style="gap:4px;flex-wrap:wrap">
              ${[28000, 35000, 42000, 50000].map((p) => `
                <button type="button" class="chip${creditPrice === p ? ' active' : ''}" data-gd-price="${p}" style="min-height:26px;padding:0 8px;font-size:.72rem">${Math.round(p / 1000)}k ₸</button>
              `).join('')}
            </div>
          </div>
        </div>
      ` : ''}

      <!-- Детектор расхождений Canvas ↔ AIS DU -->
      ${mismatches.length ? `
        <div class="card card-flat stack-xs" style="padding:12px 14px;border-color:var(--crimson-border);background:var(--crimson-soft)">
          <div class="row-between">
            <strong class="sm" style="color:var(--crimson-strong)">${esc(t('audit.title', { n: mismatches.length }))}</strong>
            <span class="xs muted">&gt; 2%</span>
          </div>
          ${mismatches.map((iss, idx) => `
            <div class="rk-mini-row" style="background:var(--surface);padding:8px 10px;border-radius:var(--r-sm)">
              <div style="min-width:0;flex:1">
                <div style="font-weight:750;font-size:.82rem">${esc(iss.courseName)} · ${esc(iss.field)}</div>
                <div class="xs mono muted">Canvas <strong>${iss.canvas}%</strong> vs DU <strong>${iss.du}%</strong> (<span style="color:var(--crimson-strong)">${iss.diff > 0 ? `+${iss.diff}` : iss.diff}%</span>)</div>
              </div>
              <button type="button" class="btn btn-xs btn-primary" data-gd-appeal="${idx}" title="Сгенерировать письмо преподавателю">${esc(t('audit.letterBtn'))}</button>
            </div>
          `).join('')}
        </div>
      ` : bothSynced ? `
        <div class="row" style="gap:6px;padding:8px 12px;border-radius:var(--r-sm);background:var(--surface-2);border:1px solid var(--line)">
          <span style="color:var(--green)">${icon('check', 14)}</span>
          <span class="xs muted">${esc(t('audit.ok'))}</span>
        </div>
      ` : ''}

      ${metrics.length ? `<div class="stack-sm">
        ${metrics.map(({ course, score }) => {
          const pct = score.currentPct;
          const pctColor = pct === null ? 'var(--ink-3)' : pct >= 70 ? 'var(--green)' : pct >= 50 ? 'var(--amber)' : 'var(--crimson-strong)';
          const hint = targetHintText(score);
          const rt = retakeById.get(course.id);
          const rkSummary = score.scheme === 'summative'
            ? `${sumLbl}: ${Math.round(score.total)}%`
            : score.scheme === '1rk'
              ? `${rkSingleLbl}: ${Math.round(score.rk1)} · Final: ${Math.round(score.exam)}`
              : `${rk1Lbl}: ${Math.round(score.rk1)} · ${rk2Lbl}: ${Math.round(score.rk2)} · Final: ${Math.round(score.exam)}`;
          return `<button type="button" class="grade-drawer-row" data-gd-course="${esc(course.id)}" style="--course-col:${course.color}">
            <div class="grade-drawer-top">
              <strong style="font-size:.92rem;line-height:1.25">${esc(course.name)}</strong>
              <span class="grade-drawer-pct" style="color:${pctColor}">${pct !== null ? `${pct}%` : esc(t('grades.noGrade'))}</span>
            </div>
            <div class="row-between" style="gap:6px;flex-wrap:wrap">
              <span class="xs muted mono">${esc(rkSummary)}</span>
              <span class="badge badge-soft">${schemeShortLabel(score.scheme)} · ${score.grade.letter}</span>
            </div>
            ${hint ? `<div class="xs" style="color:${score.failedAdmission ? 'var(--crimson-strong)' : 'var(--ink-2)'}">${esc(hint)}</div>` : ''}
            ${rt && rt.riskKzt > 0 ? `<div class="xs mono" style="color:${rt.level === 'high' ? 'var(--crimson-strong)' : 'var(--amber)'}">💸 ${esc(rt.label)}</div>` : ''}
          </button>`;
        }).join('')}
      </div>` : `<div class="empty-box"><strong class="sm">Курсов пока нет</strong><p class="xs muted" style="margin-top:4px">Как только синхронизируешь Canvas или DU (либо добавишь курс вручную), все баллы и прогноз стипендии появятся здесь.</p></div>`}

      ${renderHintBox(t('grades.hint'), { iconName: 'info', compact: true })}
    `;

    box.querySelector('#gd-close')?.addEventListener('click', closeGradesDrawer);
    box.querySelector('#gd-wrapped')?.addEventListener('click', () => {
      closeGradesDrawer();
      openWrappedSheet();
    });
    box.querySelector('#gd-connect-empty')?.addEventListener('click', () => {
      closeGradesDrawer();
      openCanvasConnectSheet(() => { updateTopGradesBadge(); window.dispatchEvent(new CustomEvent('nf:data-updated')); });
    });
    box.querySelectorAll('[data-gd-price]').forEach((b) => {
      b.addEventListener('click', () => {
        haptic('light');
        setCreditPriceKzt(Number(b.dataset.gdPrice));
        paint();
      });
    });
    box.querySelectorAll('[data-gd-appeal]').forEach((b) => {
      b.addEventListener('click', () => {
        const iss = mismatches[Number(b.dataset.gdAppeal)];
        if (!iss) return;
        closeGradesDrawer();
        openAppealEmailSheet(iss);
      });
    });
    box.querySelector('#gd-sync')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      haptic('light');
      if (!isCanvasConnected()) {
        closeGradesDrawer();
        openCanvasConnectSheet(() => { updateTopGradesBadge(); window.dispatchEvent(new CustomEvent('nf:data-updated')); });
        return;
      }
      btn.disabled = true;
      try {
        await refreshCanvasSync();
        updateTopGradesBadge();
        paint();
        window.dispatchEvent(new CustomEvent('nf:data-updated'));
        showToast('Оценки обновлены из Canvas!', 'success');
      } catch (err) {
        showToast(`Ошибка синка: ${err.message}`, 'error');
      } finally {
        btn.disabled = false;
      }
    });
    box.querySelectorAll('[data-gd-course]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.gdCourse;
        closeGradesDrawer();
        location.hash = `#learn/${encodeURIComponent(cid)}/grades`;
      });
    });
  };

  paint();
  bg.hidden = false;
  document.body.classList.add('no-scroll');
  requestAnimationFrame(() => bg.classList.add('open'));

  const onBg = (e) => { if (e.target === bg) closeGradesDrawer(); };
  const onKey = (e) => { if (e.key === 'Escape') closeGradesDrawer(); };
  bg.addEventListener('click', onBg);
  window.addEventListener('keydown', onKey);
  drawerCleanup = () => {
    bg.removeEventListener('click', onBg);
    window.removeEventListener('keydown', onKey);
  };
  box.focus();
}
