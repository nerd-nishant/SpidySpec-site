async function probeExtensionGpu() {
  const candidates = [];

  try {
    if (navigator.gpu && navigator.gpu.requestAdapter) {
      const adapter =
        (await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })) ||
        (await navigator.gpu.requestAdapter());
      const info = adapter && (adapter.info || (adapter.requestAdapterInfo ? await adapter.requestAdapterInfo() : null));
      const desc = [info?.vendor, info?.description || info?.device || info?.architecture]
        .filter(Boolean)
        .join(' ')
        .trim();
      if (desc) candidates.push(desc);
    }
  } catch {
    // ignore WebGPU errors
  }

  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { powerPreference: 'high-performance' }) ||
      canvas.getContext('webgl', { powerPreference: 'high-performance' }) ||
      canvas.getContext('experimental-webgl');

    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const unmasked = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '').trim() : '';
      const basic = String(gl.getParameter(gl.RENDERER) || '').trim();
      if (unmasked) candidates.push(unmasked);
      else if (basic) candidates.push(basic);
    }
  } catch {
    // ignore WebGL errors
  }

  return Array.from(new Set(candidates));
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== 'SPIDYSPEC_OFFSCREEN_GPU') return false;
  probeExtensionGpu()
    .then((gpusRaw) => sendResponse({ gpusRaw }))
    .catch(() => sendResponse({ gpusRaw: [] }));
  return true;
});
