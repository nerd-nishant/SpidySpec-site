(() => {
  document.documentElement.dataset.spidyspecExtension = '1.0.0';

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || data.type !== 'SPIDYSPEC_SCAN_REQUEST' || typeof data.requestId !== 'string') {
      return;
    }

    chrome.runtime.sendMessage({ type: 'SPIDYSPEC_GET_SPECS' }, (response) => {
      if (chrome.runtime.lastError || !response?.ok) {
        window.postMessage(
          { type: 'SPIDYSPEC_SCAN_RESULT', requestId: data.requestId, payload: null },
          window.location.origin
        );
        return;
      }

      window.postMessage(
        { type: 'SPIDYSPEC_SCAN_RESULT', requestId: data.requestId, payload: response.payload },
        window.location.origin
      );
    });
  });
})();
