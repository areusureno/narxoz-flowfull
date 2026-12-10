// Мост на стороне Narxoz Flow: пересылает синхронизированные данные DU из chrome.storage.local прямо в PWA
(function () {
  const STORAGE_KEY = 'nf_pending_du_sync';

  function deliver(record) {
    if (!record || !record.payload) return;
    window.postMessage(
      {
        source: 'narxoz-flow-du-extension',
        type: 'DU_SYNC_PAYLOAD',
        payload: record.payload,
      },
      '*'
    );
  }

  window.addEventListener('message', (ev) => {
    if (ev.source !== window) return;
    if (ev.data?.source === 'narxoz-flow-app' && ev.data?.type === 'DU_SYNC_ACK' && ev.data?.ok) {
      chrome.storage.local.remove(STORAGE_KEY).catch(() => {});
    }
  });

  // Проверяем при загрузке страницы (с небольшой паузой, чтобы app.js успел повесить listener)
  setTimeout(() => {
    chrome.storage.local.get(STORAGE_KEY).then((res) => {
      if (res && res[STORAGE_KEY]) deliver(res[STORAGE_KEY]);
    }).catch(() => {});
  }, 600);

  // Мгновенная доставка, если вкладка Narxoz Flow уже была открыта
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[STORAGE_KEY]?.newValue) {
      deliver(changes[STORAGE_KEY].newValue);
    }
  });
})();
