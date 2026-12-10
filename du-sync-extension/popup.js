const syncBtn = document.getElementById('sync-btn');
const copyBtn = document.getElementById('copy-btn');
const statusEl = document.getElementById('status');
let lastPayload = null;

function setStatus(text, cls = '') {
  statusEl.className = `status ${cls}`;
  statusEl.textContent = text;
}

syncBtn.addEventListener('click', async () => {
  syncBtn.disabled = true;
  copyBtn.hidden = true;
  setStatus('Ищем открытую вкладку du.narxoz.kz…');

  try {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    let duTab = activeTab && activeTab.url?.startsWith('https://du.narxoz.kz') ? activeTab : null;
    if (!duTab) {
      const duTabs = await chrome.tabs.query({ url: 'https://du.narxoz.kz/*' });
      duTab = duTabs[0] || null;
    }

    if (!duTab) {
      setStatus('Открой сначала https://du.narxoz.kz и войди через Microsoft, затем нажми кнопку снова.', 'err');
      syncBtn.disabled = false;
      return;
    }

    setStatus('Читаем потоки, ВСК-1, посещаемость и расписание из твоей сессии DU…');

    await chrome.scripting.executeScript({
      target: { tabId: duTab.id },
      files: ['du-reader.js'],
    });

    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: duTab.id },
      func: () => window.__NF_READ_DU__(),
    });

    if (!result || !result.ok) {
      setStatus(result?.error || 'Не удалось прочитать данные DU.', 'err');
      syncBtn.disabled = false;
      return;
    }

    lastPayload = result.payload;
    copyBtn.hidden = false;

    const cCnt = lastPayload.courses?.length || 0;
    const gCnt = lastPayload.grades?.length || 0;
    const aCnt = lastPayload.attendance?.length || 0;
    const sCnt = lastPayload.schedule?.length || 0;

    // Кладём в chrome.storage.local — bridge.js на вкладке Narxoz Flow сразу подхватит
    await chrome.storage.local.set({
      nf_pending_du_sync: { ts: Date.now(), payload: lastPayload },
    });

    // Ищем уже открытую вкладку Narxoz Flow или открываем локальную
    const nfTabs = await chrome.tabs.query({
      url: ['http://localhost:4173/*', 'http://127.0.0.1:4173/*', 'https://*.github.io/*', 'https://*.vercel.app/*'],
    });
    if (nfTabs.length) {
      await chrome.tabs.update(nfTabs[0].id, { active: true });
    } else {
      await chrome.tabs.create({ url: 'http://localhost:4173/#learn' });
    }

    setStatus(
      `Готово! Отправлено в Narxoz Flow:\n• Курсы: ${cCnt}\n• ВСК-1: ${gCnt}\n• Посещаемость: ${aCnt}\n• Пар в расписании: ${sCnt}`,
      'ok'
    );
  } catch (err) {
    setStatus(`Ошибка: ${err?.message || err}`, 'err');
  } finally {
    syncBtn.disabled = false;
  }
});

copyBtn.addEventListener('click', async () => {
  if (!lastPayload) return;
  try {
    await navigator.clipboard.writeText(JSON.stringify(lastPayload));
    setStatus('JSON скопирован! Вставь его в Narxoz Flow → Профиль → DU → Вставить JSON.', 'ok');
  } catch {
    setStatus('Не удалось скопировать в буфер обмена.', 'err');
  }
});
