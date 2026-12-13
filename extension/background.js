async function detectOsLabel() {
  try {
    const platform = await chrome.runtime.getPlatformInfo();
    if (platform?.os === 'linux') return 'Linux / SteamOS';
  } catch {
    // ignore
  }

  try {
    if (navigator.userAgentData?.getHighEntropyValues) {
      const info = await navigator.userAgentData.getHighEntropyValues(['platformVersion']);
      const major = parseInt((info.platformVersion || '0').split('.')[0], 10);
      if (!Number.isNaN(major)) {
        return major >= 13 ? 'Windows 11' : 'Windows 10';
      }
    }
  } catch {
    // ignore
  }

  return 'Windows 11';
}

let offscreenCreating = null;

async function ensureOffscreenDocument() {
  if (chrome.runtime.getContexts) {
    const existing = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
    });
    if (existing.length > 0) return;
  }

  if (offscreenCreating) {
    await offscreenCreating;
    return;
  }

  offscreenCreating = chrome.offscreen
    .createDocument({
      url: 'offscreen.html',
      reasons: ['DOM_SCRAPING'],
      justification: 'Read unmasked WebGPU/WebGL GPU adapter details for SpidySpec hardware compatibility.',
    })
    .finally(() => {
      offscreenCreating = null;
    });

  await offscreenCreating;
}

async function getGpuViaOffscreen() {
  try {
    await ensureOffscreenDocument();
    const res = await chrome.runtime.sendMessage({ type: 'SPIDYSPEC_OFFSCREEN_GPU' });
    return Array.isArray(res?.gpusRaw) ? res.gpusRaw : [];
  } catch {
    return [];
  } finally {
    try {
      await chrome.offscreen.closeDocument();
    } catch {
      // ignore if already closed
    }
  }
}

async function collectExactSystemSpecs() {
  const [cpuInfo, memInfo, gpusRaw, os] = await Promise.all([
    chrome.system.cpu.getInfo(),
    chrome.system.memory.getInfo(),
    getGpuViaOffscreen(),
    detectOsLabel(),
  ]);

  const cpuRaw = String(cpuInfo?.modelName || '').replace(/\s+/g, ' ').trim();
  const threads = Number(cpuInfo?.numOfProcessors) || null;
  const totalBytes = Number(memInfo?.capacity) || 0;
  const ramGB = totalBytes > 0 ? Math.max(2, Math.round(totalBytes / 1024 ** 3)) : null;

  return {
    cpuRaw,
    gpusRaw,
    threads,
    ramGB,
    freeStorageGB: null,
    os,
  };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== 'SPIDYSPEC_GET_SPECS') return false;
  collectExactSystemSpecs()
    .then((payload) => sendResponse({ ok: true, payload }))
    .catch((err) => sendResponse({ ok: false, error: String(err) }));
  return true;
});
