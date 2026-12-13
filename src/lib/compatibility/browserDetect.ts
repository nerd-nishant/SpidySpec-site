import { CPU_MAP, CPU_OPTIONS, GPU_MAP, GPU_OPTIONS } from '../../data/hardwareTiers';
import type { OsOption, UserRigProfile } from '../../types/catalog';

export type GpuMatchConfidence = 'exact' | 'closest' | 'masked' | 'unavailable';

export interface BrowserHardwareHints {
  rawGpuRenderer: string | null;
  rawCpuName: string | null;
  cleanGpuName: string | null;
  cleanCpuName: string | null;
  detectionSource: 'Local System Scan' | 'Chrome Extension' | 'WebGPU' | 'WebGL2' | 'WebGL' | 'None';
  gpuConfidence: GpuMatchConfidence;
  cpuConfidence: 'exact' | 'estimated';
  matchedGpuId: string | null;
  suggestedCpuId: string | null;
  logicalCores: number | null;
  deviceMemoryHintGB: number | null;
  ramIsCapped: boolean;
  freeStorageGB: number | null;
  osHint: OsOption;
}

const MASKED_OR_SW_PATTERNS = [
  /swiftshader/i,
  /llvmpipe/i,
  /software\s+adapter/i,
  /microsoft\s+basic\s+render/i,
  /^webgl\s*$/i,
  /^webkit\s*webgl/i,
  /^mozilla/i,
  /\bbrave\b/i,
  /^(?:firefox|safari|chrome|edge|opera|vivaldi|duckduckgo|tor|librewolf|chromium)\b/i,
  /^(?:masked|hidden|redacted|blocked|spoofed|unavailable|unknown|generic|default)$/i,
];

export function isMaskedRenderer(raw: string | null | undefined): boolean {
  const s = (raw || '').trim();
  if (!s || s.length < 4) return true;
  if (MASKED_OR_SW_PATTERNS.some((p) => p.test(s))) return true;
  if (
    /^angle\s*\((?:google|generic|brave)/i.test(s) &&
    !/(nvidia|geforce|radeon|intel|apple|rtx|gtx|rx|arc)/i.test(s)
  ) {
    return true;
  }
  return false;
}

export function cleanHardwareDisplayName(raw: string | null | undefined): string | null {
  if (!raw || isMaskedRenderer(raw)) return null;
  let s = raw.trim();
  // Extract inner GPU name from Chrome ANGLE strings: "ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 A Laptop GPU (0x...) Direct3D11...)"
  const angleMatch = s.match(/^ANGLE\s*\([^,]+,\s*([^)]+?)(?:\s*\(0x[0-9a-f]+\))?\s*(?:Direct3D|OpenGL|Vulkan|Metal|D3D)/i);
  if (angleMatch) {
    s = angleMatch[1].trim();
  }
  s = s.replace(/\s*\(0x[0-9a-f]+\)\s*/gi, ' ');
  s = s.replace(/\s+vs_\d+_\d+\s+ps_\d+_\d+.*$/i, '');
  s = s.replace(/\s*\(R\)|\s*\(TM\)/gi, '');
  s = s.replace(/\s{2,}/g, ' ').trim();
  return !s || isMaskedRenderer(s) ? null : s;
}

export function matchCpuFromString(
  rawCpu: string
): { cpuId: string | null; confidence: 'exact' | 'estimated' } {
  const s = (rawCpu || '').toLowerCase().replace(/\(r\)|\(tm\)|@/g, ' ');
  if (!s.trim()) return { cpuId: null, confidence: 'estimated' };

  // 1. AMD Ryzen mobile & desktop SKUs (e.g. "AMD Ryzen 5 7235HS", "Ryzen 7 7800X3D")
  const ryzen = s.match(/\bryzen\s*([3579])\s*(?:pro\s*)?(\d{4}[a-z0-9]*)\b/);
  if (ryzen) {
    const target = `ryzen ${ryzen[1]} ${ryzen[2]}`;
    const exact = CPU_OPTIONS.find((c) => c.label.toLowerCase().includes(target));
    if (exact) return { cpuId: exact.id, confidence: 'exact' };

    const isMobile = /[uh]$|hs$|hx$/.test(ryzen[2]);
    const series = Number(ryzen[2][0]);
    const candidate =
      CPU_OPTIONS.find(
        (c) =>
          c.brand === 'AMD' &&
          Boolean(c.isMobile) === isMobile &&
          c.label.toLowerCase().includes(`ryzen ${ryzen[1]} ${series}`)
      ) ?? CPU_OPTIONS.find((c) => c.brand === 'AMD' && Boolean(c.isMobile) === isMobile);
    if (candidate) return { cpuId: candidate.id, confidence: 'estimated' };
  }

  if (/\bryzen\s*ai\s*9\b/.test(s)) return { cpuId: 'amd-ai9-hx370', confidence: 'exact' };
  if (/\bz1\s*extreme\b/.test(s)) return { cpuId: 'amd-z1-extreme', confidence: 'exact' };

  // 2. Intel Core Ultra (100/200 series)
  const ultra = s.match(/\bcore\s*ultra\s*([579])\s*(\d{3}[a-z]*)\b/);
  if (ultra) {
    const target = `ultra ${ultra[1]} ${ultra[2]}`;
    const exact = CPU_OPTIONS.find((c) => c.label.toLowerCase().includes(target));
    if (exact) return { cpuId: exact.id, confidence: 'exact' };
    const isMobile = /[huv]$|hx$/.test(ultra[2]);
    const fallback = CPU_OPTIONS.find(
      (c) => c.label.toLowerCase().includes(`ultra ${ultra[1]}`) && Boolean(c.isMobile) === isMobile
    );
    if (fallback) return { cpuId: fallback.id, confidence: 'estimated' };
  }

  // 3. Intel Core i3/i5/i7/i9
  const intel = s.match(/\bi([3579])[-\s]?(\d{4,5}[a-z]{0,2})\b/);
  if (intel) {
    const target = `i${intel[1]}-${intel[2]}`;
    const exact = CPU_OPTIONS.find((c) => c.label.toLowerCase().includes(target));
    if (exact) return { cpuId: exact.id, confidence: 'exact' };

    const isMobile = /[uhg]$|hx$|hk$|p$/.test(intel[2]);
    const digits = intel[2].replace(/[a-z]/g, '');
    const genPrefix = digits.length === 5 ? digits.slice(0, 2) : digits.slice(0, 1);
    const sameGen =
      CPU_OPTIONS.find(
        (c) =>
          c.brand === 'Intel' &&
          Boolean(c.isMobile) === isMobile &&
          c.label.toLowerCase().includes(`i${intel[1]}-${genPrefix}`)
      ) ??
      CPU_OPTIONS.find(
        (c) =>
          c.brand === 'Intel' &&
          Boolean(c.isMobile) === isMobile &&
          c.label.toLowerCase().includes(`i${intel[1]}-`)
      );
    if (sameGen) return { cpuId: sameGen.id, confidence: 'estimated' };
  }

  // 4. Apple Silicon
  if (/\bm4\b|\bm3\b/.test(s)) return { cpuId: 'apple-m3', confidence: 'exact' };
  if (/\bm2\b/.test(s)) return { cpuId: 'apple-m2', confidence: 'exact' };
  if (/\bm1\b/.test(s)) return { cpuId: 'apple-m1', confidence: 'exact' };

  return { cpuId: null, confidence: 'estimated' };
}

export function matchGpuFromRenderer(
  renderer: string
): { gpuId: string | null; confidence: GpuMatchConfidence } {
  if (!renderer || isMaskedRenderer(renderer)) {
    return { gpuId: null, confidence: 'masked' };
  }

  const lower = renderer.toLowerCase();
  const isLaptop = /\blaptop\b|\bmobile\b|\bmax-q\b|\bnotebook\b/.test(lower);

  // 1. NVIDIA GeForce RTX / GTX / GT / MX
  const nv = lower.match(/\b(rtx|gtx|gt)\s*(\d{3,4})\s*(ti|super|a)?\b/);
  if (nv) {
    const model = `${nv[1]} ${nv[2]}`;
    const full = `${model}${nv[3] ? ' ' + nv[3] : ''}`;

    const exactMatches = (gLabel: string) => {
      const gl = gLabel.toLowerCase();
      if (nv[3]) {
        return gl.includes(full) || (gl.includes(model) && gl.includes(`${nv[2]} ${nv[3]}`));
      }
      // Base model without suffix (e.g. "RTX 3050") must NOT greedily match "RTX 3050 Ti" or "RTX 3050 A"
      return gl.includes(model) && !new RegExp(`${model}\\s+(?:ti|super|a)\\b`, 'i').test(gl);
    };

    const exact =
      GPU_OPTIONS.find(
        (g) => exactMatches(g.label) && Boolean(g.isMobile) === isLaptop
      ) ?? (!nv[3] ? GPU_OPTIONS.find((g) => exactMatches(g.label)) : undefined);
    if (exact) return { gpuId: exact.id, confidence: 'exact' };

    const baseMatch =
      GPU_OPTIONS.find(
        (g) => g.label.toLowerCase().includes(model) && Boolean(g.isMobile) === isLaptop
      ) ?? GPU_OPTIONS.find((g) => g.label.toLowerCase().includes(model));
    if (baseMatch) return { gpuId: baseMatch.id, confidence: 'closest' };
  }

  if (/\bmx\s*[1-5]\d{2}\b/.test(lower)) {
    return { gpuId: 'nvidia-mx450', confidence: 'closest' };
  }

  // 2. AMD Radeon RX (Desktop & Mobile M/S) / Integrated RDNA / Vega
  const rx = lower.match(/\brx\s*(\d{3,4})\s*(xt|xtx|m|s)?\b/);
  if (rx) {
    const suffix = rx[2] || '';
    const model = `rx ${rx[1]}`;
    const full = `${model}${suffix ? (suffix === 'm' || suffix === 's' ? suffix : ' ' + suffix) : ''}`;
    const exact = GPU_OPTIONS.find((g) => g.label.toLowerCase().includes(full));
    if (exact) return { gpuId: exact.id, confidence: 'exact' };
    const baseMatch = GPU_OPTIONS.find((g) => g.label.toLowerCase().includes(model));
    if (baseMatch) return { gpuId: baseMatch.id, confidence: 'closest' };
  }

  if (/\b(?:760m|780m|880m|890m)\b/.test(lower)) return { gpuId: 'amd-radeon-780m', confidence: 'closest' };
  if (/\b(?:660m|680m)\b/.test(lower)) return { gpuId: 'amd-radeon-680m', confidence: 'closest' };
  if (/\b(?:radeon.*vega|radeon\(tm\)\s*graphics|amd\s+radeon\s+graphics)\b/.test(lower)) {
    return { gpuId: 'amd-vega-8', confidence: 'closest' };
  }

  // 3. Intel Arc / Iris Xe / UHD / HD
  const arc = lower.match(/\barc\s*(?:\(tm\)\s*)?([ab]\d{3})\b/);
  if (arc) {
    const hit = GPU_OPTIONS.find((g) => g.label.toLowerCase().includes(`arc ${arc[1]}`));
    if (hit) return { gpuId: hit.id, confidence: 'exact' };
  }
  if (/\biris\b/.test(lower)) return { gpuId: 'intel-iris-xe', confidence: 'closest' };
  if (/\buhd\b.*\b7[357]0\b/.test(lower)) return { gpuId: 'intel-uhd-770', confidence: 'closest' };
  if (/\b(?:uhd|hd)\s*graphics\b/.test(lower)) return { gpuId: 'intel-uhd-630', confidence: 'closest' };

  // 4. Apple Silicon
  if (/\bapple\s*m4\b|\bapple\s*m3\b/.test(lower)) return { gpuId: 'apple-m3-gpu', confidence: 'closest' };
  if (/\bapple\s*m2\b/.test(lower)) return { gpuId: 'apple-m2-gpu', confidence: 'closest' };
  if (/\bapple\s*m1\b|\bapple\s*gpu\b/.test(lower)) return { gpuId: 'apple-m1-gpu', confidence: 'closest' };

  // 5. WebGPU GPU Architecture fallback
  if (/\bblackwell\b/.test(lower)) return { gpuId: isLaptop ? 'nvidia-rtx-5060-laptop' : 'nvidia-rtx-5060', confidence: 'closest' };
  if (/\blovelace\b|\bada\b/.test(lower)) return { gpuId: isLaptop ? 'nvidia-rtx-4060-laptop' : 'nvidia-rtx-4060', confidence: 'closest' };
  if (/\bampere\b/.test(lower)) return { gpuId: isLaptop ? 'nvidia-rtx-3060-laptop' : 'nvidia-rtx-3060', confidence: 'closest' };
  if (/\bturing\b/.test(lower)) return { gpuId: isLaptop ? 'nvidia-rtx-2050-laptop' : 'nvidia-rtx-2060', confidence: 'closest' };
  if (/\bpascal\b/.test(lower)) return { gpuId: isLaptop ? 'nvidia-gtx-1060-laptop' : 'nvidia-gtx-1060-6gb', confidence: 'closest' };
  if (/\brdna[-\s]?4\b/.test(lower)) return { gpuId: 'amd-rx-9070', confidence: 'closest' };
  if (/\brdna[-\s]?3\b/.test(lower)) return { gpuId: isLaptop ? 'amd-rx-7600s-laptop' : 'amd-rx-7600', confidence: 'closest' };
  if (/\brdna[-\s]?2\b/.test(lower)) return { gpuId: isLaptop ? 'amd-rx-6600m-laptop' : 'amd-rx-6600', confidence: 'closest' };
  if (/\brdna[-\s]?1\b/.test(lower)) return { gpuId: isLaptop ? 'amd-rx-5500m-laptop' : 'amd-rx-5600xt', confidence: 'closest' };
  if (/\balchemist\b|\bxe[-\s]?hpg\b/.test(lower)) return { gpuId: 'intel-arc-a750', confidence: 'closest' };
  if (/\bbattlemage\b/.test(lower)) return { gpuId: 'intel-arc-b580', confidence: 'closest' };

  return { gpuId: null, confidence: 'unavailable' };
}

function suggestCpuFromSignals(
  logicalCores: number | null,
  matchedGpuId: string | null,
  rawRenderer: string | null
): string | null {
  const gpu = matchedGpuId ? GPU_MAP.get(matchedGpuId) : null;
  const rawLower = (rawRenderer || '').toLowerCase();

  if (gpu?.brand === 'Apple' || rawLower.includes('apple')) {
    if (rawLower.includes('m3') || rawLower.includes('m4')) return 'apple-m3';
    if (rawLower.includes('m2')) return 'apple-m2';
    return 'apple-m1';
  }

  const isMobile = Boolean(gpu?.isMobile);
  const isAmd = gpu?.brand === 'AMD' || rawLower.includes('amd');
  const cores = logicalCores ?? 8;

  if (isMobile) {
    const isGamingLaptop = (gpu?.score ?? 0) >= 200;
    if (isAmd) {
      if (cores >= 16) return 'amd-r7-7840hs';
      if (cores >= 12) return 'amd-r5-7535hs';
      return isGamingLaptop ? 'amd-r5-7235hs' : 'amd-r5-5500u';
    }
    if (cores >= 20) return 'intel-i7-14700hx';
    if (cores >= 14) return 'intel-i7-12700h';
    if (cores >= 8 || isGamingLaptop) return isGamingLaptop ? 'intel-i5-12450h' : 'intel-i5-1135g7';
    return 'intel-i3-1215u';
  }

  const isMidHighDesktopGpu = (gpu?.score ?? 0) >= 240;
  if (isAmd) {
    if (cores >= 16) return 'amd-r7-7700x';
    if (cores >= 12 || isMidHighDesktopGpu) return 'amd-r5-5600x';
    if (cores >= 8) return 'amd-r3-3100';
    return 'amd-r3-1200';
  }

  if (cores >= 20) return 'intel-i7-14700k';
  if (cores >= 16) return 'intel-i7-10700k';
  if (cores >= 12 || isMidHighDesktopGpu) return 'intel-i5-12400f';
  if (cores >= 8) return 'intel-i3-12100f';
  if (cores >= 6) return 'intel-i5-10400f';
  return CPU_OPTIONS.find((c) => c.id === 'intel-i3-10100')?.id ?? null;
}

async function detectOsHint(): Promise<OsOption> {
  if (typeof navigator === 'undefined') return 'Windows 10';
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('linux') && !ua.includes('android')) return 'Linux / SteamOS';
  if (ua.includes('windows nt 6.1')) return 'Windows 7';
  if (ua.includes('windows nt 6.3')) return 'Windows 8.1';

  const navUad = navigator as Navigator & {
    userAgentData?: {
      platform?: string;
      getHighEntropyValues?: (hints: string[]) => Promise<{ platformVersion?: string }>;
    };
  };

  if (navUad.userAgentData?.getHighEntropyValues) {
    try {
      const info = await navUad.userAgentData.getHighEntropyValues(['platformVersion']);
      const major = parseInt((info.platformVersion || '0').split('.')[0], 10);
      if (!Number.isNaN(major)) {
        return major >= 13 ? 'Windows 11' : 'Windows 10';
      }
    } catch {
      // fall through
    }
  }

  return ua.includes('windows nt 10.0') ? 'Windows 11' : 'Windows 10';
}

interface LocalHardwareResponse {
  cpuRaw?: string;
  gpusRaw?: string[];
  threads?: number;
  ramGB?: number;
  freeStorageGB?: number | null;
  os?: OsOption;
}

export const LOCAL_SCANNER_ENDPOINT = 'http://127.0.0.1:47821/hardware';

const VALID_OS_OPTIONS: OsOption[] = ['Windows 11', 'Windows 10', 'Windows 8.1', 'Windows 7', 'Linux / SteamOS'];

function sanitizeHardwareString(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140);
  return cleaned || undefined;
}

export function buildHintsFromLocalResponse(
  data: LocalHardwareResponse,
  source: 'Local System Scan' | 'Chrome Extension' = 'Local System Scan'
): BrowserHardwareHints | null {
  const cpuRaw = sanitizeHardwareString(data.cpuRaw);
  const gpusRaw = Array.isArray(data.gpusRaw)
    ? data.gpusRaw.map(sanitizeHardwareString).filter((x): x is string => Boolean(x))
    : [];

  if (!cpuRaw && gpusRaw.length === 0) return null;

  // Pick highest-scoring GPU if multiple adapters exist (e.g. iGPU + RTX Laptop)
  let bestGpuId: string | null = null;
  let bestGpuRaw: string | null = gpusRaw[0] ?? null;
  let bestGpuConf: GpuMatchConfidence = 'unavailable';
  let bestGpuScore = -1;

  for (const raw of gpusRaw) {
    const m = matchGpuFromRenderer(raw);
    const score = m.gpuId ? GPU_MAP.get(m.gpuId)?.score ?? 0 : -1;
    if (score > bestGpuScore) {
      bestGpuScore = score;
      bestGpuId = m.gpuId;
      bestGpuRaw = raw;
      bestGpuConf = m.confidence;
    }
  }

  const threadsNum = Number(data.threads);
  const threads = Number.isFinite(threadsNum) && threadsNum > 0 ? Math.min(256, Math.round(threadsNum)) : null;

  const ramNum = Number(data.ramGB);
  const ramGB = Number.isFinite(ramNum) && ramNum >= 2 ? Math.min(512, Math.round(ramNum)) : null;

  const stoNum = data.freeStorageGB === null || data.freeStorageGB === undefined ? NaN : Number(data.freeStorageGB);
  const freeStorageGB = Number.isFinite(stoNum) && stoNum >= 1 ? Math.min(64000, Math.round(stoNum)) : null;

  const osHint: OsOption =
    data.os && VALID_OS_OPTIONS.includes(data.os) ? data.os : 'Windows 11';

  const cpuMatch = cpuRaw ? matchCpuFromString(cpuRaw) : { cpuId: null, confidence: 'estimated' as const };
  const suggestedCpuId =
    cpuMatch.cpuId ?? suggestCpuFromSignals(threads, bestGpuId, bestGpuRaw);

  return {
    rawGpuRenderer: bestGpuRaw,
    rawCpuName: cpuRaw ?? null,
    cleanGpuName: cleanHardwareDisplayName(bestGpuRaw),
    cleanCpuName: cleanHardwareDisplayName(cpuRaw),
    detectionSource: source,
    gpuConfidence: bestGpuConf,
    cpuConfidence: cpuMatch.cpuId ? cpuMatch.confidence : 'estimated',
    matchedGpuId: bestGpuId,
    suggestedCpuId,
    logicalCores: threads,
    deviceMemoryHintGB: ramGB,
    ramIsCapped: false,
    freeStorageGB,
    osHint,
  };
}

/**
 * Checks whether the SpidySpec Chrome/Brave hardware extension injected its marker on documentElement.
 */
export function isSpidySpecExtensionInstalled(): boolean {
  return (
    typeof document !== 'undefined' &&
    Boolean(document.documentElement?.dataset?.spidyspecExtension)
  );
}

/**
 * Queries the SpidySpec Chrome/Brave MV3 extension via same-origin window.postMessage.
 */
async function tryChromeExtensionDetection(): Promise<BrowserHardwareHints | null> {
  if (typeof window === 'undefined' || !isSpidySpecExtensionInstalled()) return null;

  return new Promise((resolve) => {
    const requestId = `sp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    let settled = false;

    const cleanup = (timerId: number) => {
      window.clearTimeout(timerId);
      window.removeEventListener('message', onMessage);
    };

    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const msg = event.data as { type?: string; requestId?: string; payload?: LocalHardwareResponse | null } | null;
      if (!msg || msg.type !== 'SPIDYSPEC_SCAN_RESULT' || msg.requestId !== requestId) return;
      if (settled) return;
      settled = true;
      cleanup(timer);
      resolve(msg.payload ? buildHintsFromLocalResponse(msg.payload, 'Chrome Extension') : null);
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup(timer);
      resolve(null);
    }, 1200);

    window.addEventListener('message', onMessage);
    window.postMessage({ type: 'SPIDYSPEC_SCAN_REQUEST', requestId }, window.location.origin);
  });
}

/**
 * Parses a pasted JSON payload printed by spidyspec-scanner.ps1 cleanly and safely.
 */
export function parseLocalHardwarePayload(rawText: string): BrowserHardwareHints | null {
  const trimmed = (rawText || '').trim();
  if (!trimmed || trimmed.length > 4096) return null;
  try {
    const parsed = JSON.parse(trimmed) as LocalHardwareResponse;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return buildHintsFromLocalResponse(parsed, 'Local System Scan');
  } catch {
    return null;
  }
}

async function fetchLocalScanUrl(url: string, timeoutMs: number): Promise<BrowserHardwareHints | null> {
  try {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    window.clearTimeout(timer);
    if (!res.ok) return null;
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (!ctype.includes('application/json')) return null;
    const data = (await res.json()) as LocalHardwareResponse;
    return buildHintsFromLocalResponse(data, 'Local System Scan');
  } catch {
    return null;
  }
}

async function tryLocalHardwareEndpoint(): Promise<BrowserHardwareHints | null> {
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  if (isLocalHost) {
    const devScan = await fetchLocalScanUrl('/api/local-hardware', 2200);
    if (devScan) return devScan;
  }

  const extScan = await tryChromeExtensionDetection();
  if (extScan) return extScan;

  return fetchLocalScanUrl(LOCAL_SCANNER_ENDPOINT, 1400);
}

export async function detectBrowserHardwareHints(): Promise<BrowserHardwareHints> {
  // 1. Try local dev scanner, Chrome/Brave extension, or Windows helper first
  const localScan = await tryLocalHardwareEndpoint();
  if (localScan) return localScan;

  // 2. Browser-only fallback: WebGPU + WebGL2 high-performance dual probe
  let webgpuRaw: string | null = null;
  let webglRaw: string | null = null;
  let webglSource: 'WebGL2' | 'WebGL' | 'None' = 'None';

  try {
    interface WebGpuAdapterInfo {
      description?: string;
      device?: string;
      vendor?: string;
      architecture?: string;
    }
    interface WebGpuAdapter {
      info?: WebGpuAdapterInfo;
      requestAdapterInfo?: () => Promise<WebGpuAdapterInfo>;
    }
    const navGpu = (navigator as unknown as {
      gpu?: {
        requestAdapter?: (opts?: { powerPreference?: string }) => Promise<WebGpuAdapter | null>;
      };
    }).gpu;
    if (navGpu?.requestAdapter) {
      const adapter: WebGpuAdapter | null =
        (await navGpu.requestAdapter({ powerPreference: 'high-performance' })) ??
        (await navGpu.requestAdapter());
      const info = adapter?.info ?? (await adapter?.requestAdapterInfo?.());
      const desc = [info?.vendor, info?.description || info?.device || info?.architecture]
        .filter(Boolean)
        .join(' ')
        .trim();
      if (desc && !isMaskedRenderer(desc)) {
        webgpuRaw = desc;
      }
    }
  } catch {
    // ignore
  }

  try {
    const canvas = document.createElement('canvas');
    const gl2 = canvas.getContext('webgl2', { powerPreference: 'high-performance' });
    const gl =
      gl2 ||
      canvas.getContext('webgl', { powerPreference: 'high-performance' }) ||
      canvas.getContext('experimental-webgl');

    if (gl && 'getExtension' in gl) {
      const glCtx = gl as WebGLRenderingContext;
      const ext = glCtx.getExtension('WEBGL_debug_renderer_info');
      const unmasked = ext ? String(glCtx.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '').trim() : '';
      const basicRenderer = String(glCtx.getParameter(glCtx.RENDERER) || '').trim();
      const candidate = unmasked || basicRenderer;
      if (candidate) {
        webglRaw = candidate;
        webglSource = gl2 ? 'WebGL2' : 'WebGL';
      }
    }
  } catch {
    webglRaw = null;
  }

  const webgpuMatch = webgpuRaw
    ? matchGpuFromRenderer(webgpuRaw)
    : { gpuId: null, confidence: 'unavailable' as const };
  const webglMatch = webglRaw
    ? matchGpuFromRenderer(webglRaw)
    : { gpuId: null, confidence: 'unavailable' as const };

  let rawGpuRenderer: string | null = webgpuRaw || webglRaw;
  let detectionSource: BrowserHardwareHints['detectionSource'] = webgpuRaw ? 'WebGPU' : webglSource;
  let matchedGpuId = webgpuMatch.gpuId;
  let gpuConfidence = webgpuMatch.confidence;

  if (webglMatch.confidence === 'exact' && webgpuMatch.confidence !== 'exact') {
    rawGpuRenderer = webglRaw;
    detectionSource = webglSource;
    matchedGpuId = webglMatch.gpuId;
    gpuConfidence = webglMatch.confidence;
  } else if (!matchedGpuId && webglMatch.gpuId) {
    rawGpuRenderer = webglRaw;
    detectionSource = webglSource;
    matchedGpuId = webglMatch.gpuId;
    gpuConfidence = webglMatch.confidence;
  }

  const logicalCores =
    typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : null;

  const navAny = navigator as Navigator & { deviceMemory?: number };
  const deviceMemoryHintGB =
    typeof navAny !== 'undefined' && typeof navAny.deviceMemory === 'number'
      ? navAny.deviceMemory
      : null;

  const osHint = await detectOsHint();
  const suggestedCpuId = suggestCpuFromSignals(logicalCores, matchedGpuId, rawGpuRenderer);

  return {
    rawGpuRenderer,
    rawCpuName: null,
    cleanGpuName: cleanHardwareDisplayName(rawGpuRenderer),
    cleanCpuName: null,
    detectionSource,
    gpuConfidence,
    cpuConfidence: 'estimated',
    matchedGpuId,
    suggestedCpuId,
    logicalCores,
    deviceMemoryHintGB,
    ramIsCapped: true,
    freeStorageGB: null,
    osHint,
  };
}

/**
 * Merges detected hardware hints into the user's rig profile without clobbering
 * their manually selected CPU when browser privacy limits hide exact CPU identity.
 */
export function isExactDetectionSource(source: BrowserHardwareHints['detectionSource']): boolean {
  return source === 'Local System Scan' || source === 'Chrome Extension';
}

export function applyHardwareHintsToRig(
  activeRig: UserRigProfile,
  hints: BrowserHardwareHints,
  preserveExistingCpu: boolean
): UserRigProfile | null {
  const isExactScan = isExactDetectionSource(hints.detectionSource);
  if (!isExactScan && !hints.matchedGpuId) {
    return null;
  }

  const nextRam =
    !hints.ramIsCapped && hints.deviceMemoryHintGB
      ? hints.deviceMemoryHintGB
      : hints.deviceMemoryHintGB && hints.deviceMemoryHintGB > activeRig.ramGB
      ? hints.deviceMemoryHintGB
      : activeRig.ramGB;

  const hasExactCpu = Boolean(hints.cleanCpuName) || hints.cpuConfidence === 'exact';
  const nextCpuId = hasExactCpu
    ? (hints.suggestedCpuId ?? activeRig.cpuId)
    : preserveExistingCpu
    ? activeRig.cpuId
    : (hints.suggestedCpuId ?? activeRig.cpuId);

  const nextDetectedCpuName = hasExactCpu
    ? (hints.cleanCpuName ?? undefined)
    : preserveExistingCpu
    ? activeRig.detectedCpuName
    : undefined;

  return {
    ...activeRig,
    cpuId: nextCpuId,
    gpuId: hints.matchedGpuId ?? activeRig.gpuId,
    detectedCpuName: nextDetectedCpuName,
    detectedGpuName: hints.cleanGpuName ?? undefined,
    os: hints.osHint,
    ramGB: nextRam,
    storageFreeGB:
      hints.freeStorageGB !== null && hints.freeStorageGB > activeRig.storageFreeGB
        ? hints.freeStorageGB
        : activeRig.storageFreeGB,
  };
}

export interface EffectiveHardwareSummary {
  cpuLabel: string;
  cpuStatus: 'Detected' | 'Manual' | 'Estimated';
  gpuLabel: string;
  gpuStatus: 'Detected' | 'Manual' | 'Masked';
  ramGB: number;
  ramStatus: 'Detected' | 'Manual' | 'Browser Cap';
}

/**
 * Produces one consistent CPU/GPU/RAM + status readout shared across hero and scan panels.
 */
export function getEffectiveHardwareSummary(
  activeRig: UserRigProfile,
  hasConfiguredDevice: boolean,
  hints: BrowserHardwareHints | null
): EffectiveHardwareSummary {
  const activeCpuLabel =
    (activeRig.detectedCpuName && !isMaskedRenderer(activeRig.detectedCpuName)
      ? activeRig.detectedCpuName
      : null) ??
    CPU_MAP.get(activeRig.cpuId)?.label ??
    activeRig.cpuId;

  const cpuDetectedExact = Boolean(hints?.cleanCpuName || activeRig.detectedCpuName);
  const cpuLabel = hints?.cleanCpuName ?? activeCpuLabel;
  const cpuStatus: EffectiveHardwareSummary['cpuStatus'] = cpuDetectedExact
    ? 'Detected'
    : hasConfiguredDevice
    ? 'Manual'
    : 'Estimated';

  const safeStoredGpu =
    activeRig.detectedGpuName && !isMaskedRenderer(activeRig.detectedGpuName)
      ? activeRig.detectedGpuName
      : null;

  const gpuMatchedLabel = hints?.matchedGpuId
    ? hints.cleanGpuName ?? GPU_MAP.get(hints.matchedGpuId)?.label ?? activeRig.gpuId
    : safeStoredGpu ?? GPU_MAP.get(activeRig.gpuId)?.label ?? activeRig.gpuId;

  let gpuStatus: EffectiveHardwareSummary['gpuStatus'] = hasConfiguredDevice ? 'Manual' : 'Detected';
  let gpuLabel = gpuMatchedLabel;
  if (hints?.matchedGpuId || safeStoredGpu) {
    gpuStatus = 'Detected';
  } else if (hints && !hints.matchedGpuId) {
    gpuStatus = hasConfiguredDevice ? 'Manual' : 'Masked';
    if (!hasConfiguredDevice) {
      gpuLabel = 'Hidden by browser';
    }
  }

  const ramStatus: EffectiveHardwareSummary['ramStatus'] =
    hints && !hints.ramIsCapped && hints.deviceMemoryHintGB
      ? 'Detected'
      : hasConfiguredDevice
      ? 'Manual'
      : 'Browser Cap';

  return {
    cpuLabel,
    cpuStatus,
    gpuLabel,
    gpuStatus,
    ramGB: activeRig.ramGB,
    ramStatus,
  };
}
