// Правый нижний плавающий док Narxoz Flow 4.0:
// 1) Мини-кнопка Фокус-таймера (компактный Pomodoro + фоновая музыка поверх любой страницы)
// 2) Универсальный AI-Агент (чат-бот на все случаи жизни + сохранённая история чатов)
import {
  db, getAiChats, createAiChat, saveAiChatMessages, deleteAiChat,
  getAllTasks, isTaskDone, computeSemesterGPA, addFocusMinutes, getFocusStreak,
} from '../db.js';
import { getCourses, getCourseMetrics } from '../courses.js';
import { askUniversalAgentAI, polishAcademicTextAI } from '../ai.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { esc, showToast, isBurningTask, celebrateConfetti, openSheet } from '../ui.js';
import { haptic } from '../telegram.js';

let activePanel = null; // null | 'ai' | 'focus'
let aiViewMode = 'chat'; // 'chat' | 'history'
let activeChatId = null;
let aiSending = false;

// Состояние компактного Фокус-таймера (живёт между переключениями вкладок!)
const focusState = {
  presetMin: 25,
  secLeft: 25 * 60,
  running: false,
  intervalId: null,
  taskId: '',
  audioOn: false,
  audioCtx: null,
  audioNodes: null,
};

function fmtClock(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function toggleAmbientNoise(enable) {
  try {
    if (!enable) {
      if (focusState.audioNodes) {
        try { focusState.audioNodes.src.stop(); } catch {}
        focusState.audioNodes = null;
      }
      focusState.audioOn = false;
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!focusState.audioCtx) focusState.audioCtx = new Ctx();
    const ctx = focusState.audioCtx;
    if (ctx.state === 'suspended') ctx.resume();
    const bufferSize = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const out = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      out[i] = (last + 0.02 * white) / 1.02;
      last = out[i];
      out[i] *= 0.25;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0.28;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start();
    focusState.audioNodes = { src, gain };
    focusState.audioOn = true;
  } catch {
    focusState.audioOn = false;
  }
}

function stopFocusInterval() {
  if (focusState.intervalId) {
    clearInterval(focusState.intervalId);
    focusState.intervalId = null;
  }
  focusState.running = false;
}

function startFocusInterval() {
  if (focusState.running) return;
  focusState.running = true;
  focusState.intervalId = setInterval(() => {
    focusState.secLeft = Math.max(0, focusState.secLeft - 1);
    const dockClock = document.getElementById('fab-focus-label');
    if (dockClock) dockClock.textContent = fmtClock(focusState.secLeft);
    const popClock = document.getElementById('mini-focus-clock');
    if (popClock) popClock.textContent = fmtClock(focusState.secLeft);
    if (focusState.secLeft <= 0) {
      stopFocusInterval();
      addFocusMinutes(focusState.presetMin);
      celebrateConfetti();
      showToast(`Фокус-сессия +${focusState.presetMin} мин завершена!`, 'success');
      focusState.secLeft = focusState.presetMin * 60;
      renderFabDock();
    }
  }, 1000);
}

function buildStudentContextForAI() {
  const courses = getCourses();
  const gpa = computeSemesterGPA();
  const openTasks = getAllTasks()
    .filter((tk) => !isTaskDone(tk.id))
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const hot = openTasks.filter(isBurningTask).slice(0, 6);

  const coursesLine = courses.map((c) => {
    const m = getCourseMetrics(c.id);
    const pct = m.score.currentPct !== null ? `${m.score.currentPct}%` : 'нет оценки';
    return `- ${c.name} (${c.code}): ${pct}, ВСК1=${Math.round(m.score.rk1)}, ВСК2=${Math.round(m.score.rk2)}, схема=${m.score.scheme}`;
  }).join('\n');

  const hotLine = hot.length
    ? hot.map((tk) => `- ${tk.title} (сдать: ${tk.due || 'скоро'}${tk.dueTime ? ` ${tk.dueTime}` : ''})`).join('\n')
    : 'Горящих ДЗ нет.';

  return `Семестр: ${db.personal.syncMeta?.semester || '2026-2027'}, GPA прогноз: ${gpa.gpa.toFixed(2)}\nКурсы:\n${coursesLine}\nГорящие ДЗ:\n${hotLine}`;
}

function getOrEnsureActiveChat() {
  const chats = getAiChats();
  if (activeChatId) {
    const found = chats.find((c) => c.id === activeChatId);
    if (found) return found;
  }
  if (chats.length) {
    activeChatId = chats[0].id;
    return chats[0];
  }
  const created = createAiChat(t('ai.newChat'));
  activeChatId = created.id;
  return created;
}

export function openFloatingFocus() {
  activePanel = 'focus';
  renderFabDock();
}

export function toggleFloatingAI() {
  activePanel = activePanel === 'ai' ? null : 'ai';
  aiViewMode = 'chat';
  renderFabDock();
  if (activePanel === 'ai') {
    setTimeout(() => document.getElementById('ai-float-input')?.focus(), 40);
  }
}

export function closeFabPanels() {
  if (!activePanel) return false;
  activePanel = null;
  renderFabDock();
  return true;
}

function formatBotReplyHtml(text) {
  return esc(String(text || ''))
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`\n]+)`/g, '<code style="background:rgba(255,255,255,.08);padding:1px 5px;border-radius:5px">$1</code>')
    .replace(/\n/g, '<br>');
}

export function openFloatingAI(prefillQuestion = '') {
  activePanel = 'ai';
  aiViewMode = 'chat';
  renderFabDock();
  if (prefillQuestion) {
    const ta = document.getElementById('ai-float-input');
    if (ta) {
      ta.value = prefillQuestion;
      ta.focus();
    }
  }
}

export function renderFabDock() {
  const dock = document.getElementById('fab-dock');
  if (!dock) return;

  // Удаляем старые плавающие панели перед перерисовкой
  document.getElementById('ai-float-panel')?.remove();
  document.getElementById('focus-float-pop')?.remove();

  dock.innerHTML = `
    <button type="button" class="fab-btn fab-focus${focusState.running ? ' running' : ''}" id="fab-focus-btn" title="${esc(t('focus.title'))}" aria-label="${esc(t('focus.title'))}">
      ${icon('timer', 18)}
      <span class="mono xs" id="fab-focus-label" ${focusState.running ? '' : 'hidden'}>${fmtClock(focusState.secLeft)}</span>
    </button>
    <button type="button" class="fab-btn fab-ai" id="fab-ai-btn" aria-label="${esc(t('ai.title'))}" aria-expanded="${activePanel === 'ai'}">
      ${icon('sparkles', 18)}
      <span>AI</span>
    </button>
  `;

  dock.querySelector('#fab-focus-btn')?.addEventListener('click', () => {
    haptic('light');
    activePanel = activePanel === 'focus' ? null : 'focus';
    renderFabDock();
  });
  dock.querySelector('#fab-ai-btn')?.addEventListener('click', () => {
    haptic('light');
    activePanel = activePanel === 'ai' ? null : 'ai';
    renderFabDock();
  });

  if (activePanel === 'focus') renderMiniFocusPopover();
  if (activePanel === 'ai') renderFloatingAiPanel();
}

function renderMiniFocusPopover() {
  const pop = document.createElement('div');
  pop.id = 'focus-float-pop';
  pop.className = 'focus-float-pop';

  const openTasks = getAllTasks().filter((tk) => !isTaskDone(tk.id)).slice(0, 8);
  pop.innerHTML = `
    <div class="row-between">
      <div class="row" style="gap:6px">
        ${icon('timer', 16)}
        <strong style="font-size:.94rem">${esc(t('focus.title'))}</strong>
      </div>
      <div class="row" style="gap:6px">
        <span class="badge badge-soft mono">🔥 ${getFocusStreak()}д</span>
        <button type="button" class="btn btn-xs btn-ghost" id="mf-close" aria-label="Закрыть" title="Закрыть">${icon('x', 15)}</button>
      </div>
    </div>

    <div class="mini-timer-clock" id="mini-focus-clock">${fmtClock(focusState.secLeft)}</div>

    <div class="row" style="justify-content:center;gap:6px">
      ${[15, 25, 45].map((m) => `
        <button type="button" class="chip${focusState.presetMin === m ? ' active' : ''}" data-mf-min="${m}" style="min-height:30px;padding:0 10px">${m}м</button>
      `).join('')}
    </div>

    ${openTasks.length ? `
      <select class="input" id="mf-task" style="height:36px;font-size:.82rem;padding:0 10px">
        <option value="">Без привязки к ДЗ</option>
        ${openTasks.map((tk) => `<option value="${esc(tk.id)}" ${focusState.taskId === tk.id ? 'selected' : ''}>${esc(tk.title.slice(0, 38))}</option>`).join('')}
      </select>` : ''}

    <div class="row" style="gap:7px">
      <button type="button" class="btn btn-sm btn-primary" style="flex:1" id="mf-toggle">
        ${focusState.running ? `${icon('pause', 14)} ${esc(t('focus.pause'))}` : `${icon('play', 14)} ${esc(t('focus.start'))}`}
      </button>
      <button type="button" class="btn btn-sm btn-soft" id="mf-reset" title="${esc(t('focus.reset'))}">${icon('rotate', 14)}</button>
      <button type="button" class="btn btn-sm ${focusState.audioOn ? 'btn-primary' : 'btn-soft'}" id="mf-audio" title="${esc(t('focus.music'))}">
        ${icon(focusState.audioOn ? 'volume2' : 'volumeX', 14)}
      </button>
    </div>
    <div class="xs muted" style="text-align:center">Всего в фокусе: <strong class="mono">${db.personal.focusMin || 0} мин</strong></div>
  `;

  document.body.appendChild(pop);

  pop.querySelector('#mf-close')?.addEventListener('click', () => { activePanel = null; renderFabDock(); });
  pop.querySelectorAll('[data-mf-min]').forEach((btn) => {
    btn.addEventListener('click', () => {
      stopFocusInterval();
      focusState.presetMin = Number(btn.dataset.mfMin) || 25;
      focusState.secLeft = focusState.presetMin * 60;
      renderFabDock();
    });
  });
  pop.querySelector('#mf-task')?.addEventListener('change', (e) => { focusState.taskId = e.target.value; });
  pop.querySelector('#mf-toggle')?.addEventListener('click', () => {
    haptic('light');
    if (focusState.running) stopFocusInterval();
    else startFocusInterval();
    renderFabDock();
  });
  pop.querySelector('#mf-reset')?.addEventListener('click', () => {
    stopFocusInterval();
    focusState.secLeft = focusState.presetMin * 60;
    renderFabDock();
  });
  pop.querySelector('#mf-audio')?.addEventListener('click', () => {
    toggleAmbientNoise(!focusState.audioOn);
    renderFabDock();
  });
}

function renderFloatingAiPanel() {
  const panel = document.createElement('section');
  panel.id = 'ai-float-panel';
  panel.className = 'ai-float-panel';
  panel.setAttribute('aria-label', t('ai.title'));

  const chat = getOrEnsureActiveChat();
  const chats = getAiChats();

  panel.innerHTML = `
    <div class="ai-panel-head">
      <div style="min-width:0">
        <div class="row" style="gap:6px">
          <span style="color:var(--violet)">${icon('sparkles', 16)}</span>
          <strong style="font-size:.93rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(t('ai.title'))}</strong>
        </div>
        <div class="xs muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(t('ai.sub'))}</div>
      </div>
      <div class="row" style="gap:4px;flex:none">
        <button type="button" class="btn btn-xs ${aiViewMode === 'history' ? 'btn-primary' : 'btn-soft'}" id="ai-hist-btn" title="${esc(t('ai.history'))}">${icon('history', 14)}</button>
        <button type="button" class="btn btn-xs btn-soft" id="ai-new-btn" title="${esc(t('ai.newChat'))}">${icon('plus', 14)}</button>
        <button type="button" class="btn btn-xs btn-ghost" id="ai-close-btn" aria-label="Закрыть" title="Закрыть">${icon('x', 15)}</button>
      </div>
    </div>

    ${aiViewMode === 'history' ? `
      <div class="ai-history-list">
        <div class="row-between" style="padding:2px 4px">
          <strong class="sm">${esc(t('ai.history'))} (${chats.length})</strong>
          <button type="button" class="btn btn-xs btn-primary" id="ai-hist-new">${icon('plus', 13)} ${esc(t('ai.newChat'))}</button>
        </div>
        ${chats.map((c) => `
          <div class="ai-hist-item${c.id === chat.id ? ' active' : ''}">
            <button type="button" data-open-chat="${esc(c.id)}" style="flex:1;text-align:left;min-width:0">
              <div style="font-weight:750;font-size:.86rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.title || 'Диалог')}</div>
              <div class="xs muted">${c.messages?.length || 0} сообщ. · ${new Date(c.updatedAt || c.createdAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}</div>
            </button>
            <button type="button" class="btn btn-xs btn-ghost" data-del-chat="${esc(c.id)}" title="Удалить">${icon('trash', 13)}</button>
          </div>
        `).join('')}
      </div>
    ` : `
      <div class="ai-panel-msgs" id="ai-panel-msgs">
        ${!chat.messages.length ? `
          <div class="ai-bubble bot">${esc(t('ai.empty'))}</div>
          <div class="row" style="flex-wrap:wrap;gap:6px;margin-top:4px">
            ${[
              '🔥 Что у меня горит по ДЗ?',
              '📊 Как спасти стипендию?',
              '✉️ Письмо преподу (болезнь / перенос)',
              '📄 Заявление в ЦОО / апелляция',
              '💻 Помоги разобрать задачу / код',
            ].map((q) => `<button type="button" class="chip" data-ai-quick="${esc(q)}" style="min-height:30px;font-size:.76rem">${esc(q)}</button>`).join('')}
            <button type="button" class="chip" id="ai-polish-open" style="min-height:30px;font-size:.76rem">✍️ Проверить эссе / APA</button>
          </div>
        ` : chat.messages.map((m, idx) => `
          <div class="ai-bubble ${m.role === 'user' ? 'user' : 'bot'}">
            <div>${m.role === 'user' ? esc(m.text).replace(/\n/g, '<br>') : formatBotReplyHtml(m.text)}</div>
            ${m.role !== 'user' ? `<button type="button" class="ai-copy-reply" data-copy-reply="${idx}" title="Скопировать ответ">${icon('copy', 12)} Копировать</button>` : ''}
          </div>
          ${Array.isArray(m.followups) && m.followups.length ? `
            <div class="row" style="flex-wrap:wrap;gap:5px">
              ${m.followups.map((f) => `<button type="button" class="chip" data-ai-quick="${esc(f)}" style="min-height:26px;font-size:.73rem">${esc(f)}</button>`).join('')}
            </div>` : ''}
        `).join('')}
        ${aiSending ? `<div class="ai-bubble bot muted">✨ Думаю…</div>` : ''}
      </div>

      <form class="ai-panel-foot" id="ai-float-form">
        <textarea id="ai-float-input" rows="1" placeholder="${esc(t('ai.placeholder'))}" ${aiSending ? 'disabled' : ''}></textarea>
        <button type="submit" class="btn btn-sm btn-ai" style="height:40px;padding:0 12px" ${aiSending ? 'disabled' : ''}>${icon('send', 15)}</button>
      </form>
    `}
  `;

  document.body.appendChild(panel);

  const msgsEl = panel.querySelector('#ai-panel-msgs');
  if (msgsEl) msgsEl.scrollTop = msgsEl.scrollHeight;

  panel.querySelector('#ai-close-btn')?.addEventListener('click', () => { activePanel = null; renderFabDock(); });
  panel.querySelectorAll('[data-copy-reply]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const m = chat.messages[Number(btn.dataset.copyReply)];
      if (!m?.text) return;
      try {
        await navigator.clipboard.writeText(m.text);
        showToast('Ответ скопирован!', 'success');
      } catch {
        showToast('Не удалось скопировать', 'error');
      }
    });
  });
  panel.querySelector('#ai-hist-btn')?.addEventListener('click', () => {
    aiViewMode = aiViewMode === 'history' ? 'chat' : 'history';
    renderFabDock();
  });
  const startNew = () => {
    const c = createAiChat(t('ai.newChat'));
    activeChatId = c.id;
    aiViewMode = 'chat';
    renderFabDock();
  };
  panel.querySelector('#ai-new-btn')?.addEventListener('click', startNew);
  panel.querySelector('#ai-hist-new')?.addEventListener('click', startNew);

  panel.querySelectorAll('[data-open-chat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeChatId = btn.dataset.openChat;
      aiViewMode = 'chat';
      renderFabDock();
    });
  });
  panel.querySelectorAll('[data-del-chat]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteAiChat(btn.dataset.delChat);
      if (activeChatId === btn.dataset.delChat) activeChatId = null;
      renderFabDock();
    });
  });

  const sendQuestion = async (rawQ) => {
    const q = String(rawQ || '').trim();
    if (!q || aiSending) return;
    aiSending = true;
    const current = getOrEnsureActiveChat();
    const nextMsgs = [...(current.messages || []), { role: 'user', text: q, ts: Date.now() }];
    const nextTitle = current.messages?.length ? current.title : q.slice(0, 42);
    saveAiChatMessages(current.id, nextMsgs, nextTitle);
    renderFabDock();

    try {
      const res = await askUniversalAgentAI({
        studentContext: buildStudentContextForAI(),
        history: nextMsgs.slice(0, -1),
        question: q,
      });
      const doneMsgs = [...nextMsgs, { role: 'bot', text: res.answer, followups: res.followups || [], ts: Date.now() }];
      saveAiChatMessages(current.id, doneMsgs, nextTitle);
    } catch (err) {
      const errMsgs = [...nextMsgs, { role: 'bot', text: `⚠️ ${err.message || 'Ошибка AI — проверь ключ в Профиле или повтори через пару секунд.'}`, ts: Date.now() }];
      saveAiChatMessages(current.id, errMsgs, nextTitle);
    } finally {
      aiSending = false;
      renderFabDock();
    }
  };

  panel.querySelectorAll('[data-ai-quick]').forEach((btn) => {
    btn.addEventListener('click', () => sendQuestion(btn.dataset.aiQuick));
  });

  panel.querySelector('#ai-polish-open')?.addEventListener('click', () => {
    activePanel = null;
    renderFabDock();
    openSheet('✍️ Academic Polish & APA / ГОСТ', `
      <div class="stack" id="ap-box">
        <form class="stack" id="ap-form">
          <div class="field">
            <label>Стиль оформления</label>
            <select class="input" name="style">
              <option value="APA 7th">APA 7th (Этика, English, международные)</option>
              <option value="ГОСТ РК">ГОСТ (СРС / рефераты / курсовые)</option>
            </select>
          </div>
          <div class="field">
            <label>Черновик эссе или СРС</label>
            <textarea class="input" name="text" rows="5" required placeholder="Вставь абзац или черновик работы…"></textarea>
          </div>
          <button type="submit" class="btn btn-ai btn-full" id="ap-go">${icon('sparkles', 15)} Проверить стиль и оформление</button>
        </form>
      </div>
    `, (box) => {
      const out = box.querySelector('#ap-box');
      box.querySelector('#ap-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const btn = box.querySelector('#ap-go');
        btn.disabled = true;
        btn.textContent = '✨ Проверяем стиль…';
        try {
          const res = await polishAcademicTextAI({ text: String(fd.get('text') || ''), style: String(fd.get('style') || 'APA 7th') });
          out.innerHTML = `
            <div class="row-between"><strong>Оценка стиля</strong><span class="badge badge-green mono">${res.score}/10</span></div>
            ${res.issues.length ? `<div class="stack-xs"><strong class="sm">Что улучшить:</strong><ul class="exam-q-list xs">${res.issues.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>` : ''}
            <div class="card card-flat stack-xs" style="padding:12px;background:var(--surface-2)">
              <strong class="sm">Улучшенная версия:</strong>
              <p class="sm" style="white-space:pre-wrap">${esc(res.polished)}</p>
              <button type="button" class="btn btn-xs btn-primary" id="ap-copy">${icon('copy', 13)} Скопировать текст</button>
            </div>
            ${res.citations.length ? `<div class="stack-xs"><strong class="sm">Примеры ссылок:</strong><ul class="exam-q-list xs">${res.citations.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>` : ''}
          `;
          out.querySelector('#ap-copy')?.addEventListener('click', async () => {
            await navigator.clipboard.writeText(res.polished);
            showToast('Текст скопирован!', 'success');
          });
        } catch (err) {
          showToast(err.message || 'Ошибка AI', 'error');
          btn.disabled = false;
          btn.textContent = 'Проверить стиль и оформление';
        }
      });
    });
  });

  const form = panel.querySelector('#ai-float-form');
  const ta = panel.querySelector('#ai-float-input');
  ta?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendQuestion(ta.value);
    }
  });
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    sendQuestion(ta?.value || '');
  });
}
