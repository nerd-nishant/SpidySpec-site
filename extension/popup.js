let latestPayload = null;

function cleanGpuText(raw) {
  if (!raw) return 'Not available';
  const angle = raw.match(
    /^ANGLE\s*\([^,]+,\s*([^)]+?)(?:\s*\(0x[0-9a-f]+\))?\s*(?:Direct3D|OpenGL|Vulkan|Metal|D3D)/i
  );
  return (angle ? angle[1] : raw).replace(/\s*\(0x[0-9a-f]+\)\s*/gi, ' ').trim();
}

function renderSpecs() {
  const cpuEl = document.getElementById('cpu');
  const gpuEl = document.getElementById('gpu');
  const memEl = document.getElementById('mem');
  const statusEl = document.getElementById('status');

  chrome.runtime.sendMessage({ type: 'SPIDYSPEC_GET_SPECS' }, (response) => {
    if (chrome.runtime.lastError || !response?.ok || !response.payload) {
      cpuEl.textContent = 'Unavailable';
      gpuEl.textContent = 'Unavailable';
      memEl.textContent = 'Unavailable';
      statusEl.textContent = 'Could not read hardware info.';
      return;
    }

    latestPayload = response.payload;
    cpuEl.textContent = latestPayload.cpuRaw || 'Unavailable';
    gpuEl.textContent = latestPayload.gpusRaw?.length
      ? cleanGpuText(latestPayload.gpusRaw[0])
      : 'Masked or unavailable';
    memEl.textContent = `${latestPayload.ramGB ?? '?'} GB RAM • ${latestPayload.threads ?? '?'} threads • ${latestPayload.os}`;
    statusEl.textContent = 'Ready — click "Detect My PC" on SpidySpec.';
  });
}

document.getElementById('refreshBtn').addEventListener('click', renderSpecs);
document.getElementById('copyBtn').addEventListener('click', async () => {
  if (!latestPayload) return;
  const statusEl = document.getElementById('status');
  try {
    await navigator.clipboard.writeText(JSON.stringify(latestPayload));
    statusEl.textContent = 'Copied hardware JSON to clipboard!';
  } catch {
    statusEl.textContent = 'Copy blocked; use "Detect My PC" on SpidySpec.';
  }
});

renderSpecs();
