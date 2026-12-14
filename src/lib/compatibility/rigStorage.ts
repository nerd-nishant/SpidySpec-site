import { CPU_MAP, DEFAULT_RIGS_PRESETS, GPU_MAP } from '../../data/hardwareTiers';
import type { GlitchMode, OsOption, UserRigProfile } from '../../types/catalog';
import { isMaskedRenderer } from './browserDetect';

const RIGS_KEY = 'spidyspec_rigs_v1';
const LEGACY_RIGS_KEY = 'spiderspec_rigs_v1';
const ACTIVE_RIG_KEY = 'spidyspec_active_rig_v1';
const LEGACY_ACTIVE_RIG_KEY = 'spiderspec_active_rig_v1';
const PLAYLIST_KEY = 'spidyspec_playlist_v1';
const LEGACY_PLAYLIST_KEY = 'spiderspec_playlist_v1';
const GLITCH_KEY = 'spidyspec_glitch_mode_v2';

const VALID_OS: OsOption[] = ['Windows 11', 'Windows 10', 'Windows 8.1', 'Windows 7', 'Linux / SteamOS'];

function sanitizeName(raw: unknown, fallback: string, maxLen = 60): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[<>]/g, '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function sanitizeRigProfile(raw: unknown): UserRigProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id.trim()) return null;
  if (typeof r.cpuId !== 'string' || !CPU_MAP.has(r.cpuId)) return null;
  if (typeof r.gpuId !== 'string' || !GPU_MAP.has(r.gpuId)) return null;

  const ramNum = Number(r.ramGB);
  const stoNum = Number(r.storageFreeGB);
  const ramGB = Number.isFinite(ramNum) ? Math.max(2, Math.min(256, ramNum)) : 16;
  const storageFreeGB = Number.isFinite(stoNum) ? Math.max(0, Math.min(64000, stoNum)) : 250;
  const os = VALID_OS.includes(r.os as OsOption) ? (r.os as OsOption) : 'Windows 10';

  const profile: UserRigProfile = {
    id: r.id.slice(0, 64),
    name: sanitizeName(r.name, 'Custom Rig', 48),
    cpuId: r.cpuId,
    gpuId: r.gpuId,
    ramGB,
    storageFreeGB,
    hasSSD: typeof r.hasSSD === 'boolean' ? r.hasSSD : true,
    os,
  };

  if (typeof r.detectedCpuName === 'string' && r.detectedCpuName.trim()) {
    const cleanedCpu = sanitizeName(r.detectedCpuName, '', 80);
    if (cleanedCpu && !isMaskedRenderer(cleanedCpu)) {
      profile.detectedCpuName = cleanedCpu;
    }
  }
  if (typeof r.detectedGpuName === 'string' && r.detectedGpuName.trim()) {
    const cleanedGpu = sanitizeName(r.detectedGpuName, '', 80);
    if (cleanedGpu && !isMaskedRenderer(cleanedGpu)) {
      profile.detectedGpuName = cleanedGpu;
    }
  }
  if (profile.detectedCpuName && profile.detectedGpuName && r.windowsReport && typeof r.windowsReport === 'object') {
    const report = r.windowsReport as Record<string, unknown>;
    const importedAt = Number(report.importedAt);
    const threads = Number(report.logicalCores);
    const total = Number(report.totalStorageGB);
    if (importedAt > 0 && importedAt <= Date.now()) {
      profile.windowsReport = {
        importedAt,
        logicalCores: Number.isInteger(threads) && threads > 0 && threads <= 256 ? threads : null,
        totalStorageGB: total > 0 && total <= 64000 ? total : null,
      };
    }
  }
  return profile;
}

export function loadSavedRigs(): UserRigProfile[] {
  try {
    const raw = localStorage.getItem(RIGS_KEY) ?? localStorage.getItem(LEGACY_RIGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const valid = parsed.map(sanitizeRigProfile).filter((x): x is UserRigProfile => x !== null);
        if (valid.length > 0) return valid;
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_RIGS_PRESETS.slice(0, 2);
}

export function saveRigs(rigs: UserRigProfile[]): void {
  try {
    localStorage.setItem(RIGS_KEY, JSON.stringify(rigs));
  } catch {
    // ignore
  }
}

export function loadActiveRigId(rigs: UserRigProfile[]): string {
  try {
    const saved = localStorage.getItem(ACTIVE_RIG_KEY) ?? localStorage.getItem(LEGACY_ACTIVE_RIG_KEY);
    if (saved && rigs.some((r) => r.id === saved)) return saved;
  } catch {
    // ignore
  }
  return rigs[0]?.id ?? DEFAULT_RIGS_PRESETS[0].id;
}

export function saveActiveRigId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_RIG_KEY, id);
  } catch {
    // ignore
  }
}

export function loadPlaylistIds(): string[] {
  try {
    const raw = localStorage.getItem(PLAYLIST_KEY) ?? localStorage.getItem(LEGACY_PLAYLIST_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((x): x is string => typeof x === 'string' && /^[a-z0-9-]+$/i.test(x)).slice(0, 200);
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function savePlaylistIds(ids: string[]): void {
  try {
    localStorage.setItem(PLAYLIST_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

export function loadGlitchMode(): GlitchMode {
  try {
    const saved = localStorage.getItem(GLITCH_KEY);
    if (saved === 'full' || saved === 'reduced' || saved === 'clean') return saved;
  } catch {
    // ignore
  }
  return 'clean';
}

export function saveGlitchMode(mode: GlitchMode): void {
  try {
    localStorage.setItem(GLITCH_KEY, mode);
  } catch {
    // ignore
  }
}

export function encodeRigToQuery(rig: UserRigProfile): string {
  const params = new URLSearchParams({
    rigName: rig.name,
    cpu: rig.cpuId,
    gpu: rig.gpuId,
    ram: String(rig.ramGB),
    sto: String(rig.storageFreeGB),
    ssd: rig.hasSSD ? '1' : '0',
    os: rig.os,
  });
  return params.toString();
}

export function decodeRigFromSearch(search: string): UserRigProfile | null {
  const params = new URLSearchParams(search);
  const cpu = params.get('cpu');
  const gpu = params.get('gpu');
  if (!cpu || !gpu || !CPU_MAP.has(cpu) || !GPU_MAP.has(gpu)) return null;

  const rawRam = Number(params.get('ram') || '16');
  const rawSto = Number(params.get('sto') || '250');
  const ram = Number.isFinite(rawRam) ? Math.max(2, Math.min(256, rawRam)) : 16;
  const sto = Number.isFinite(rawSto) ? Math.max(10, Math.min(16000, rawSto)) : 250;
  const osRaw = (params.get('os') || 'Windows 10') as OsOption;
  const os = VALID_OS.includes(osRaw) ? osRaw : 'Windows 10';

  return {
    id: `shared-${cpu}-${gpu}-${ram}`,
    name: sanitizeName(params.get('rigName'), 'Shared Friend Rig', 40),
    cpuId: cpu,
    gpuId: gpu,
    ramGB: ram,
    storageFreeGB: sto,
    hasSSD: params.get('ssd') !== '0',
    os,
  };
}
