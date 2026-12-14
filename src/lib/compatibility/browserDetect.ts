import { CPU_MAP, CPU_OPTIONS, GPU_MAP, GPU_OPTIONS } from '../../data/hardwareTiers';
import type { OsOption, UserRigProfile } from '../../types/catalog';

export type GpuMatchConfidence = 'exact' | 'closest' | 'masked' | 'unavailable';

export interface BrowserHardwareHints {
  rawGpuRenderer: string | null;
  rawCpuName: string | null;
  cleanGpuName: string | null;
  cleanCpuName: string | null;
  detectionSource: 'Browser scan' | 'Local System Scan' | 'Windows DxDiag';
  gpuConfidence: GpuMatchConfidence;
  cpuConfidence: 'exact' | 'estimated';
  matchedGpuId: string | null;
  suggestedCpuId: string | null;
  logicalCores: number | null;
  deviceMemoryHintGB: number | null;
  ramIsCapped: boolean;
  freeStorageGB: number | null;
  totalStorageGB: number | null;
  hasSSD: boolean | null;
  osHint: OsOption | null;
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
  s = s.replace(/\((?:R|TM)\)/gi, '');
  // Extract inner GPU name from Chrome ANGLE strings: "ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 A Laptop GPU (0x...) Direct3D11...)"
  const angleMatch = s.match(/^ANGLE\s*\([^,]+,\s*([^)]+?)(?:\s*\(0x[0-9a-f]+\))?\s*(?:Direct3D|OpenGL|Vulkan|Metal|D3D)/i);
  if (angleMatch) {
    s = angleMatch[1].trim();
  }
  s = s.replace(/\s*\(0x[0-9a-f]+\)\s*/gi, ' ');
  s = s.replace(/\s+vs_\d+_\d+\s+ps_\d+_\d+.*$/i, '');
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
    const exact = CPU_OPTIONS.find((c) => c.label.toLowerCase().split(' (')[0].endsWith(target));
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

  if (/\bryzen\s*ai\s*9\s*hx\s*370\b/.test(s)) return { cpuId: 'amd-ai9-hx370', confidence: 'exact' };
  if (/\bz1\s*extreme\b/.test(s)) return { cpuId: 'amd-z1-extreme', confidence: 'exact' };

  // 2. Intel Core Ultra (100/200 series)
  const ultra = s.match(/\bcore\s*ultra\s*([579])\s*(\d{3}[a-z]*)\b/);
  if (ultra) {
    const target = `ultra ${ultra[1]} ${ultra[2]}`;
    const exact = CPU_OPTIONS.find((c) => c.label.toLowerCase().split(' (')[0].endsWith(target));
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
    const exact = CPU_OPTIONS.find((c) => c.label.toLowerCase().split(' (')[0].endsWith(target));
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
  if (/\bm3\b/.test(s)) return { cpuId: 'apple-m3', confidence: 'exact' };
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
  const nv = lower.match(/\b(rtx|gtx|gt)\s*(\d{3,4})\s*(ti super|ti|super|a)?\b/);
  if (nv) {
    const model = `${nv[1]} ${nv[2]}`;
    const full = `${model}${nv[3] ? ' ' + nv[3] : ''}`;

    const exact = GPU_OPTIONS.find(g => Boolean(g.isMobile) === isLaptop &&
      g.label.toLowerCase().split(' (')[0].endsWith(full));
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
    const exact = GPU_OPTIONS.find(g => g.label.toLowerCase().split(' (')[0].endsWith(full));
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

interface LocalHardwareResponse {
  cpuRaw?: string;
  gpusRaw?: string[];
  threads?: number;
  ramGB?: number;
  freeStorageGB?: number | null;
  totalStorageGB?: number | null;
  hasSSD?: boolean | null;
  os?: OsOption;
}

const VALID_OS_OPTIONS: OsOption[] = ['Windows 11', 'Windows 10', 'Windows 8.1', 'Windows 7', 'Linux / SteamOS'];

function sanitizeHardwareString(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140);
  return cleaned || undefined;
}

export function buildHintsFromLocalResponse(
  data: LocalHardwareResponse,
  source: BrowserHardwareHints['detectionSource'] = 'Local System Scan'
): BrowserHardwareHints | null {
  const cpuRaw = sanitizeHardwareString(data.cpuRaw);
  const gpusRaw = Array.isArray(data.gpusRaw)
    ? data.gpusRaw.map(sanitizeHardwareString).filter((x): x is string => !!x && !isMaskedRenderer(x))
    : [];

  const browser = source === 'Browser scan';

  // Pick highest-scoring discrete GPU if multiple adapters exist (e.g. iGPU + RTX Laptop)
  let bestGpuId: string | null = null;
  let bestGpuRaw: string | null = gpusRaw[0] ?? null;
  let bestGpuConf: GpuMatchConfidence = 'unavailable';
  let bestGpuScore = -2;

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
  const ramGB = Number.isFinite(ramNum) && ramNum > 0
    ? Math.min(512, browser ? ramNum : Math.round(ramNum)) : null;

  const freeNum =
    data.freeStorageGB === null || data.freeStorageGB === undefined ? NaN : Number(data.freeStorageGB);
  const freeStorageGB =
    Number.isFinite(freeNum) && freeNum >= 0 ? Math.min(64000, freeNum) : null;

  const totalNum =
    data.totalStorageGB === null || data.totalStorageGB === undefined ? NaN : Number(data.totalStorageGB);
  const totalStorageGB =
    Number.isFinite(totalNum) && totalNum >= 1 ? Math.min(64000, totalNum) : null;

  const hasSSD = typeof data.hasSSD === 'boolean' ? data.hasSSD : null;

  const osHint = data.os && VALID_OS_OPTIONS.includes(data.os) ? data.os : null;
  if (!cpuRaw && !bestGpuRaw && !threads && !ramGB && !osHint) return null;

  const cpuMatch = matchCpuFromString(cpuRaw ?? '');
  return {
    rawGpuRenderer: bestGpuRaw,
    rawCpuName: cpuRaw ?? null,
    cleanGpuName: cleanHardwareDisplayName(bestGpuRaw),
    cleanCpuName: cleanHardwareDisplayName(cpuRaw),
    detectionSource: source,
    gpuConfidence: bestGpuConf,
    cpuConfidence: cpuMatch.confidence,
    matchedGpuId: bestGpuId,
    suggestedCpuId: cpuMatch.cpuId,
    logicalCores: threads,
    deviceMemoryHintGB: ramGB,
    ramIsCapped: browser,
    freeStorageGB,
    totalStorageGB,
    hasSSD,
    osHint,
  };
}

async function readLocalHardware(): Promise<BrowserHardwareHints | null> {
  try {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 3500);
    const res = await fetch('/api/local-hardware', { signal: ctrl.signal, cache: 'no-store' })
      .finally(() => window.clearTimeout(timer));
    if (!res.ok) return null;
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (!ctype.includes('application/json')) return null;
    const data = (await res.json()) as LocalHardwareResponse;
    return buildHintsFromLocalResponse(data);
  } catch {
    return null;
  }
}

interface PcNavigator extends Pick<Navigator, 'userAgent' | 'hardwareConcurrency'> {
  deviceMemory?: number;
  gpu?: {
    requestAdapter(options: { powerPreference: 'high-performance' }): Promise<{
      info?: { description?: string };
    } | null>;
  };
  userAgentData?: {
    platform: string;
    getHighEntropyValues: (keys: string[]) => Promise<{ platformVersion?: string }>;
  };
}

async function readOs(nav: PcNavigator): Promise<OsOption | undefined> {
  const ua = nav.userAgent;
  if (/Android|CrOS|iPhone|iPad/i.test(ua)) return;
  if (/Linux/i.test(ua)) return 'Linux / SteamOS';
  if (/Windows NT 6\.1/.test(ua)) return 'Windows 7';
  if (/Windows NT 6\.3/.test(ua)) return 'Windows 8.1';
  // Both Windows 10 and 11 report NT 10.0 in the legacy user agent.
  if (nav.userAgentData?.platform === 'Windows') {
    const { platformVersion } = await nav.userAgentData.getHighEntropyValues(['platformVersion']);
    const major = Number(platformVersion?.split('.')[0]);
    if (major >= 13) return 'Windows 11';
    if (major >= 1 && major <= 10) return 'Windows 10';
  }
}

function readWebGL(): string | undefined {
  const canvas = document.createElement('canvas');
  const options: WebGLContextAttributes = { powerPreference: 'high-performance' };
  const gl = canvas.getContext('webgl2', options) ?? canvas.getContext('webgl', options);
  if (!gl) return;
  try {
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    if (!debug) return;
    const name = gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
    if (typeof name === 'string' && !isMaskedRenderer(name)) return name;
  } finally {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

async function readGpu(nav: PcNavigator): Promise<string | undefined> {
  let renderer: string | undefined;
  try {
    renderer = readWebGL();
    if (renderer && matchGpuFromRenderer(renderer).confidence === 'exact') return renderer;
  } catch {
    // WebGL may be disabled independently of WebGPU.
  }
  try {
    const adapter = await nav.gpu?.requestAdapter({ powerPreference: 'high-performance' });
    const description = adapter?.info?.description;
    if (description && !isMaskedRenderer(description) &&
        (!renderer || matchGpuFromRenderer(description).confidence === 'exact')) {
      return description;
    }
  } catch {
    // Adapter information is optional.
  }
  return renderer;
}

async function withTimeout<T>(work: Promise<T>): Promise<T | undefined> {
  let timer: number | undefined;
  try {
    return await Promise.race([work, new Promise<undefined>(resolve => {
      timer = window.setTimeout(resolve, 1500);
    })]);
  } catch {
    return undefined;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function detectPc(): Promise<BrowserHardwareHints | null> {
  // Vite can inspect its own host only when the site runs on this same computer.
  if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    const local = await readLocalHardware();
    if (local?.cleanGpuName) return local;
    if (local) {
      const renderer = await withTimeout(readGpu(navigator));
      if (!renderer) return local;
      const match = matchGpuFromRenderer(renderer);
      return { ...local, rawGpuRenderer: renderer, cleanGpuName: cleanHardwareDisplayName(renderer),
        matchedGpuId: match.gpuId, gpuConfidence: match.confidence };
    }
  }

  const nav: PcNavigator = navigator;
  const [gpu, os] = await Promise.all([withTimeout(readGpu(nav)), withTimeout(readOs(nav))]);
  // Origin storage quota is unrelated to the free space on a game drive.
  return buildHintsFromLocalResponse({
    gpusRaw: gpu ? [gpu] : [],
    os,
    threads: nav.hardwareConcurrency,
    ramGB: nav.deviceMemory,
  }, 'Browser scan');
}

// Optional Windows fallback. Only extract hardware fields, never upload the file.
export function parseDxDiag(text: string): BrowserHardwareHints | null {
  const cpuRaw = text.match(/^[ \t]*Processor:[ \t]*(.+)$/im)?.[1];
  const gpusRaw = Array.from(text.matchAll(/^[ \t]*Card name:[ \t]*(.+)$/gim), m => m[1]);
  const memory = text.match(/^[ \t]*Memory:\s*(\d+)\s*MB RAM/im);
  const os = text.match(/^[ \t]*Operating System:\s*(Windows (?:11|10|8\.1|7))\b/im)?.[1] as OsOption | undefined;
  if (!cpuRaw || !memory || !gpusRaw.length) return null;
  const systemDrive = text.match(/^[ \t]*Windows Dir:[ \t]*([A-Z]:)/im)?.[1];
  const drives = text.split(/^[ \t]*Drive:[ \t]*/im).slice(1);
  const drive = drives.find(d => d.slice(0, 2).toUpperCase() === systemDrive?.toUpperCase());
  const free = drive?.match(/^[ \t]*Free Space:\s*(\d+(?:[.,]\d+)?)\s*GB/im);
  const total = drive?.match(/^[ \t]*Total Space:\s*(\d+(?:[.,]\d+)?)\s*GB/im);
  return buildHintsFromLocalResponse({
    cpuRaw: cpuRaw.replace(/\s*\(\d+ CPUs?\).*$/i, ''), gpusRaw, os,
    freeStorageGB: free ? Number(free[1].replace(',', '.')) : null,
    totalStorageGB: total ? Number(total[1].replace(',', '.')) : null,
    ramGB: Number(memory[1]) / 1024,
    threads: Number(cpuRaw.match(/\((\d+) CPUs?\)/i)?.[1]),
  }, 'Windows DxDiag');
}

export function completeScan(hints: BrowserHardwareHints): boolean {
  return hints.detectionSource !== 'Browser scan' &&
    hints.cpuConfidence === 'exact' && hints.gpuConfidence === 'exact' &&
    !!hints.suggestedCpuId && CPU_MAP.has(hints.suggestedCpuId) &&
    !!hints.matchedGpuId && GPU_MAP.has(hints.matchedGpuId) &&
    !!hints.deviceMemoryHintGB && !hints.ramIsCapped &&
    hints.freeStorageGB !== null && !!hints.osHint;
}

// Restore just the hardware fields from a successful import, never the original file.
export function savedDxDiag(rig: UserRigProfile): BrowserHardwareHints | null {
  if (!rig.windowsReport || !rig.detectedCpuName || !rig.detectedGpuName) return null;
  return buildHintsFromLocalResponse({
    cpuRaw: rig.detectedCpuName,
    gpusRaw: [rig.detectedGpuName],
    ramGB: rig.ramGB,
    os: rig.os,
    freeStorageGB: rig.storageFreeGB,
    totalStorageGB: rig.windowsReport.totalStorageGB,
    threads: rig.windowsReport.logicalCores ?? undefined,
  }, 'Windows DxDiag');
}

export function applyDetectedSpecsToRig(
  activeRig: UserRigProfile,
  hints: BrowserHardwareHints
): UserRigProfile {
  if (activeRig.windowsReport && hints.detectionSource === 'Browser scan') return activeRig;
  const cpu = hints.cpuConfidence === 'exact' && hints.suggestedCpuId;
  const gpu = hints.gpuConfidence === 'exact' && hints.matchedGpuId;
  return {
    ...activeRig,
    windowsReport: hints.detectionSource === 'Windows DxDiag' && completeScan(hints)
      ? { importedAt: Date.now(), logicalCores: hints.logicalCores, totalStorageGB: hints.totalStorageGB }
      : undefined,
    ...(cpu && CPU_MAP.has(cpu) ? { cpuId: cpu, detectedCpuName: hints.cleanCpuName ?? undefined } : {}),
    ...(gpu && GPU_MAP.has(gpu) ? { gpuId: gpu, detectedGpuName: hints.cleanGpuName ?? undefined } : {}),
    os: hints.osHint ?? activeRig.os,
    ramGB: hints.ramIsCapped ? activeRig.ramGB : hints.deviceMemoryHintGB ?? activeRig.ramGB,
    storageFreeGB: hints.freeStorageGB ?? activeRig.storageFreeGB,
    hasSSD: hints.hasSSD ?? activeRig.hasSSD,
  };
}

export interface EffectiveHardwareSummary {
  cpuLabel: string;
  gpuLabel: string;
  ramGB: number;
  storageFreeGB: number;
  hasSSD: boolean;
}

/**
 * Produces one consistent CPU/GPU/RAM/Storage summary shared across hero and device pages.
 */
export function getEffectiveHardwareSummary(
  activeRig: UserRigProfile,
  hints: BrowserHardwareHints | null
): EffectiveHardwareSummary {
  const activeCpuLabel =
    (activeRig.detectedCpuName && !isMaskedRenderer(activeRig.detectedCpuName)
      ? activeRig.detectedCpuName
      : null) ??
    CPU_MAP.get(activeRig.cpuId)?.label ??
    activeRig.cpuId;

  const safeStoredGpu =
    activeRig.detectedGpuName && !isMaskedRenderer(activeRig.detectedGpuName)
      ? activeRig.detectedGpuName
      : null;

  const activeGpuLabel = hints?.matchedGpuId
    ? hints.cleanGpuName ?? GPU_MAP.get(hints.matchedGpuId)?.label ?? activeRig.gpuId
    : safeStoredGpu ?? GPU_MAP.get(activeRig.gpuId)?.label ?? activeRig.gpuId;

  return {
    cpuLabel: hints?.cleanCpuName ?? activeCpuLabel,
    gpuLabel: activeGpuLabel,
    ramGB: hints?.deviceMemoryHintGB ?? activeRig.ramGB,
    storageFreeGB: hints?.freeStorageGB ?? activeRig.storageFreeGB,
    hasSSD: hints?.hasSSD ?? activeRig.hasSSD,
  };
}
