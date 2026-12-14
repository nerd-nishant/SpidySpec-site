import {
  CPU_MAP,
  CPU_OPTIONS,
  GPU_MAP,
  GPU_OPTIONS,
} from '../../data/hardwareTiers';
import type {
  CompatibilityReport,
  ComponentCheck,
  ComponentStatus,
  GameIndexItem,
  OsOption,
  OverallVerdict,
  UserRigProfile,
} from '../../types/catalog';

const OS_RANK: Record<OsOption, number> = {
  'Windows 7': 1,
  'Windows 8.1': 2,
  'Windows 10': 3,
  'Windows 11': 4,
  'Linux / SteamOS': 3, // Proton handles most Win10 titles cleanly; flagged specifically if Win11-only
};

function normalizeToken(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Match an individual hardware clause to a curated option or algorithmic estimate. */
export function scoreCpuClause(clause: string): number | null {
  const s = clause.toLowerCase();
  if (!s || /not\s+specified|tbd|any\b/.test(s)) return null;

  // 1. Direct token/model match against curated CPU list
  const intelModel = s.match(/\bi([3579])[-\s]?(\d{4,5}[a-z]{0,2})\b/);
  if (intelModel) {
    const target = `i${intelModel[1]} ${intelModel[2]}`.toLowerCase();
    const exact = CPU_OPTIONS.find((c) => normalizeToken(c.label).includes(target));
    if (exact) return exact.score;

    // Algorithmic Intel Core estimation: tier * gen
    const tier = Number(intelModel[1]);
    const digits = intelModel[2].replace(/[a-z]/g, '');
    const gen = digits.length === 5 ? Number(digits.slice(0, 2)) : Number(digits.slice(0, 1));
    const tierBase = tier === 3 ? 0.72 : tier === 5 ? 1.0 : tier === 7 ? 1.24 : 1.42;
    const isLaptop = /[uhg]$|hx$|hk$/.test(intelModel[2]);
    return Math.round((85 + gen * 38) * tierBase * (isLaptop ? 0.85 : 1));
  }

  const ryzenModel = s.match(/\bryzen\s*([3579])\s*(\d{4}[a-z0-9]*)\b/);
  if (ryzenModel) {
    const target = `ryzen ${ryzenModel[1]} ${ryzenModel[2]}`.toLowerCase();
    const exact = CPU_OPTIONS.find((c) => normalizeToken(c.label).includes(target));
    if (exact) return exact.score;

    const tier = Number(ryzenModel[1]);
    const series = Number(ryzenModel[2][0]); // 1..9
    const tierBase = tier === 3 ? 0.75 : tier === 5 ? 1.0 : tier === 7 ? 1.2 : 1.38;
    const isLaptop = /[uh]$|hs$|hx$/.test(ryzenModel[2]);
    return Math.round((170 + series * 55) * tierBase * (isLaptop ? 0.86 : 1));
  }

  const coreUltra = s.match(/\bcore\s+ultra\s*([579])\s*(\d{3}[a-z]*)\b/);
  if (coreUltra) {
    const tier = Number(coreUltra[1]);
    return tier === 5 ? 730 : tier === 7 ? 860 : 940;
  }

  // Generic Intel i3/i5/i7 without model number (e.g., "Intel i5 / Ryzen 5")
  const genericIntel = s.match(/\b(?:core\s*)?i([3579])\b/);
  if (genericIntel) {
    const t = Number(genericIntel[1]);
    return t === 3 ? 170 : t === 5 ? 240 : t === 7 ? 320 : 450;
  }
  const genericRyzen = s.match(/\bryzen\s*([3579])\b/);
  if (genericRyzen) {
    const t = Number(genericRyzen[1]);
    return t === 3 ? 190 : t === 5 ? 260 : t === 7 ? 360 : 500;
  }

  // Legacy mentions
  if (/\bfx[-\s]?8\d{3}\b/.test(s)) return 165;
  if (/\bfx[-\s]?[46]\d{3}\b/.test(s)) return 130;
  if (/\bcore\s*2\s*(?:duo|quad)\b|\bpentium\b|\bceleron\b|\bathlon\b/.test(s)) return 90;
  if (/\bquad[-\s]?core\b/.test(s)) return 180;
  if (/\bdual[-\s]?core\b/.test(s)) return 100;
  if (/\blast\s*5\s*years\b/.test(s)) return 320;

  return null;
}

export function scoreGpuClause(clause: string): number | null {
  const s = clause.toLowerCase();
  if (!s || /not\s+specified|tbd/.test(s)) return null;

  // 1. NVIDIA RTX / GTX / GT
  const nv = s.match(/\b(rtx|gtx|gt)\s*(\d{3,4})\s*(ti|super)?\b/);
  if (nv) {
    const family = nv[1];
    const num = nv[2];
    const suffix = nv[3] ? ` ${nv[3]}` : '';
    const isLaptop = /\blaptop\b|\bmobile\b|\bmax-q\b/.test(s);
    const search = `${family} ${num}${suffix}`.trim();
    const match = GPU_OPTIONS.find(
      (g) =>
        normalizeToken(g.label).includes(search) &&
        Boolean(g.isMobile) === isLaptop
    ) ?? GPU_OPTIONS.find((g) => normalizeToken(g.label).includes(search));
    if (match) return isLaptop && !match.isMobile ? Math.round(match.score * 0.82) : match.score;

    // Algorithmic NVIDIA estimation
    const n = Number(num);
    if (family === 'gt') return 60;
    const gen = Math.floor(n / 100); // e.g., 10, 16, 20, 30, 40, 50
    const tier = n % 100; // 50, 60, 70, 80, 90
    const genScore = gen <= 7 ? 75 : gen === 9 ? 130 : gen === 10 ? 185 : gen === 16 ? 210 : gen * 14.5;
    const tierMult = tier <= 50 ? 0.8 : tier <= 60 ? 1.25 : tier <= 70 ? 1.65 : tier <= 80 ? 2.05 : 2.55;
    const suffixMult = nv[3] === 'ti' ? 1.15 : nv[3] === 'super' ? 1.09 : 1.0;
    return Math.round(genScore * tierMult * suffixMult * (isLaptop ? 0.82 : 1));
  }

  // 2. AMD Radeon RX / R9 / R7 / HD
  const rx = s.match(/\brx\s*(\d{3,4})\s*(xt|xtx)?\b/);
  if (rx) {
    const num = rx[1];
    const suffix = rx[2] ? ` ${rx[2]}` : '';
    const search = `rx ${num}${suffix}`.trim();
    const match = GPU_OPTIONS.find((g) => normalizeToken(g.label).includes(search));
    if (match) return match.score;

    const n = Number(num);
    const gen = num.length === 3 ? Number(num[0]) : Math.floor(n / 1000); // 4,5 vs 5,6,7,9
    const base = num.length === 3 ? 110 + gen * 25 : 230 + gen * 65;
    const tier = num.length === 3 ? (n % 100) / 10 : Math.floor((n % 1000) / 100);
    const suffixMult = rx[2] === 'xtx' ? 1.22 : rx[2] === 'xt' ? 1.12 : 1.0;
    return Math.round(base * (0.7 + tier * 0.08) * suffixMult);
  }

  if (/\br9\s*(?:290|380|390)\b/.test(s)) return 190;
  if (/\br7\s*(?:260|360|370)\b/.test(s)) return 120;

  // 3. Intel Arc / Iris / UHD
  const arc = s.match(/\barc\s*([ab]\d{3})\b/);
  if (arc) {
    const match = GPU_OPTIONS.find((g) => normalizeToken(g.label).includes(`arc ${arc[1]}`));
    if (match) return match.score;
  }
  if (/\biris\s*xe\b/.test(s)) return 95;
  if (/\buhd\s*(?:graphics\s*)?(?:6[23]0|7[37]0)\b/.test(s)) return 48;
  if (/\bradeon\s*780m\b/.test(s)) return 175;
  if (/\bradeon\s*680m\b/.test(s)) return 135;

  // 4. VRAM-only fallback ("DirectX 11 GPU with 4 GB VRAM")
  const vram = s.match(/(\d+(?:\.\d+)?)\s*gb\s*(?:vram|video)/);
  if (vram) {
    const gb = Number(vram[1]);
    if (gb <= 1) return 55;
    if (gb <= 2) return 110;
    if (gb <= 4) return 190;
    if (gb <= 6) return 275;
    if (gb <= 8) return 380;
    return 520;
  }

  return null;
}

/** Split multi-option hardware lines like "Intel i5-8400 / Ryzen 5 1600" and take baseline passing score. */
export function parseRequirementHardwareScore(
  rawText: string | undefined,
  scorer: (clause: string) => number | null
): number | null {
  if (!rawText) return null;
  const clauses = rawText
    .split(/\s*(?:\/|\bor\b|,|\|)\s*/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const scores = clauses
    .map((c) => scorer(c))
    .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));

  if (scores.length === 0) {
    return scorer(rawText);
  }
  return Math.min(...scores);
}

export function parseRequiredOsMinRank(rawOs: string | undefined): { rank: number; win11Only: boolean } | null {
  if (!rawOs) return null;
  const s = rawOs.toLowerCase();
  if (s.includes('windows 7') || s.includes('win 7') || s.includes('win7')) return { rank: 1, win11Only: false };
  if (s.includes('windows 8') || s.includes('win 8')) return { rank: 2, win11Only: false };
  if (s.includes('windows 10') || s.includes('win 10') || /\b10\s*64/.test(s)) return { rank: 3, win11Only: false };
  if (s.includes('windows 11') || s.includes('win 11') || /\b11\s*64/.test(s)) return { rank: 4, win11Only: true };
  return null;
}

function ratioToStatus(userVal: number, minVal: number | null, recVal: number | null): ComponentStatus {
  if (minVal === null && recVal === null) return 'UNKNOWN';
  if (recVal !== null && userVal >= recVal) return 'PASS_REC';
  if (minVal !== null) {
    if (userVal >= minVal) return 'PASS_MIN';
    if (userVal >= minVal * 0.85) return 'CLOSE';
    return 'FAIL';
  }
  // Only recommended specified
  if (recVal !== null) {
    if (userVal >= recVal * 0.65) return 'PASS_MIN';
    if (userVal >= recVal * 0.5) return 'CLOSE';
    return 'FAIL';
  }
  return 'UNKNOWN';
}

function recommendedRowStatus(userVal: number, minVal: number | null, recVal: number | null): ComponentStatus {
  if (recVal === null) return 'UNKNOWN';
  if (userVal >= recVal) return 'PASS_REC';
  if (minVal !== null) {
    if (userVal >= minVal) return 'PASS_MIN';
    if (userVal >= minVal * 0.85) return 'CLOSE';
    return 'FAIL';
  }
  if (userVal >= recVal * 0.65) return 'PASS_MIN';
  if (userVal >= recVal * 0.5) return 'CLOSE';
  return 'FAIL';
}

function toRadarPercent(val: number | null, ceiling: number): number {
  if (val === null) return 0;
  return Math.max(8, Math.min(100, Math.round((val / ceiling) * 100)));
}

export function evaluateCompatibility(game: GameIndexItem, rig: UserRigProfile): CompatibilityReport {
  const userCpu = CPU_MAP.get(rig.cpuId) ?? CPU_OPTIONS[12];
  const userGpu = GPU_MAP.get(rig.gpuId) ?? GPU_OPTIONS[18];

  const minCpuText = game.min?.cpu ?? 'Not specified';
  const recCpuText = game.rec?.cpu ?? 'Not specified';
  const minGpuText = game.min?.gpu ?? 'Not specified';
  const recGpuText = game.rec?.gpu ?? 'Not specified';

  const minCpuScore = parseRequirementHardwareScore(game.min?.cpu, scoreCpuClause);
  const recCpuScore = parseRequirementHardwareScore(game.rec?.cpu, scoreCpuClause);
  const minGpuScore = parseRequirementHardwareScore(game.min?.gpu, scoreGpuClause);
  const recGpuScore = parseRequirementHardwareScore(game.rec?.gpu, scoreGpuClause);

  const minRam = game.min?.ram ?? null;
  const recRam = game.rec?.ram ?? null;
  const minSto = game.min?.sto ?? null;
  const recSto = game.rec?.sto ?? null;

  const minOsReq = parseRequiredOsMinRank(game.min?.os);
  const recOsReq = parseRequiredOsMinRank(game.rec?.os);
  const userOsRank = OS_RANK[rig.os];

  const cpuCeiling = Math.max(userCpu.score, recCpuScore ?? 0, minCpuScore ?? 0, 500);
  const gpuCeiling = Math.max(userGpu.score, recGpuScore ?? 0, minGpuScore ?? 0, 550);
  const ramCeiling = Math.max(rig.ramGB, recRam ?? 0, minRam ?? 0, 32);
  const stoCeiling = Math.max(rig.storageFreeGB, recSto ?? 0, minSto ?? 0, 120);

  const cpuStatus = ratioToStatus(userCpu.score, minCpuScore, recCpuScore);
  const gpuStatus = ratioToStatus(userGpu.score, minGpuScore, recGpuScore);
  const ramStatus = ratioToStatus(rig.ramGB, minRam, recRam);
  const cpuRecStatus = recommendedRowStatus(userCpu.score, minCpuScore, recCpuScore);
  const gpuRecStatus = recommendedRowStatus(userGpu.score, minGpuScore, recGpuScore);
  const ramRecStatus = recommendedRowStatus(rig.ramGB, minRam, recRam);
  // Storage is tracked for display/queue planning only and never blocks compatibility verdicts
  const stoStatus: ComponentStatus =
    minSto === null && recSto === null
      ? 'UNKNOWN'
      : recSto !== null && rig.storageFreeGB >= recSto
      ? 'PASS_REC'
      : minSto !== null && rig.storageFreeGB >= minSto
      ? 'PASS_MIN'
      : 'CLOSE';
  const stoRecStatus: ComponentStatus =
    recSto === null
      ? 'UNKNOWN'
      : rig.storageFreeGB >= recSto
      ? 'PASS_REC'
      : minSto !== null && rig.storageFreeGB >= minSto
      ? 'PASS_MIN'
      : 'CLOSE';

  let osStatus: ComponentStatus = 'UNKNOWN';
  if (minOsReq || recOsReq) {
    if (recOsReq && userOsRank >= recOsReq.rank) osStatus = 'PASS_REC';
    else if (minOsReq && userOsRank >= minOsReq.rank) osStatus = 'PASS_MIN';
    else if (minOsReq && userOsRank >= minOsReq.rank - 1) osStatus = 'CLOSE';
    else osStatus = 'FAIL';
  }
  let osRecStatus: ComponentStatus = 'UNKNOWN';
  if (recOsReq) {
    if (userOsRank >= recOsReq.rank) osRecStatus = 'PASS_REC';
    else if (minOsReq && userOsRank >= minOsReq.rank) osRecStatus = 'PASS_MIN';
    else if (userOsRank >= recOsReq.rank - 1) osRecStatus = 'CLOSE';
    else osRecStatus = 'FAIL';
  }

  const components: Record<'cpu' | 'gpu' | 'ram' | 'storage' | 'os', ComponentCheck> = {
    cpu: {
      axis: 'cpu',
      label: 'Processor (CPU)',
      userValue: rig.detectedCpuName || userCpu.label,
      minValue: minCpuText,
      recValue: recCpuText,
      status: cpuStatus,
      recStatus: cpuRecStatus,
      userPercent: toRadarPercent(userCpu.score, cpuCeiling),
      minPercent: toRadarPercent(minCpuScore, cpuCeiling),
      recPercent: toRadarPercent(recCpuScore, cpuCeiling),
      reason:
        cpuStatus === 'FAIL'
          ? `CPU tier is below minimum (${minCpuText})`
          : cpuStatus === 'CLOSE'
          ? `Close to minimum CPU threshold`
          : undefined,
    },
    gpu: {
      axis: 'gpu',
      label: 'Graphics (GPU)',
      userValue: rig.detectedGpuName || userGpu.label,
      minValue: minGpuText,
      recValue: recGpuText,
      status: gpuStatus,
      recStatus: gpuRecStatus,
      userPercent: toRadarPercent(userGpu.score, gpuCeiling),
      minPercent: toRadarPercent(minGpuScore, gpuCeiling),
      recPercent: toRadarPercent(recGpuScore, gpuCeiling),
      reason:
        gpuStatus === 'FAIL'
          ? `GPU falls below minimum (${minGpuText})`
          : gpuStatus === 'CLOSE'
          ? `Within ~15% of minimum GPU threshold`
          : undefined,
    },
    ram: {
      axis: 'ram',
      label: 'Memory (RAM)',
      userValue: `${rig.ramGB} GB`,
      minValue: minRam !== null ? `${minRam} GB` : 'Not specified',
      recValue: recRam !== null ? `${recRam} GB` : 'Not specified',
      status: ramStatus,
      recStatus: ramRecStatus,
      userPercent: toRadarPercent(rig.ramGB, ramCeiling),
      minPercent: toRadarPercent(minRam, ramCeiling),
      recPercent: toRadarPercent(recRam, ramCeiling),
      reason:
        ramStatus === 'FAIL' && minRam !== null
          ? `Requires ${minRam} GB RAM (your rig has ${rig.ramGB} GB)`
          : undefined,
    },
    storage: {
      axis: 'storage',
      label: 'Free Storage',
      userValue: `${rig.storageFreeGB} GB (${rig.hasSSD ? 'SSD' : 'HDD'})`,
      minValue: minSto !== null ? `${minSto} GB` : 'Not specified',
      recValue: recSto !== null ? `${recSto} GB` : 'Not specified',
      status: stoStatus,
      recStatus: stoRecStatus,
      userPercent: toRadarPercent(rig.storageFreeGB, stoCeiling),
      minPercent: toRadarPercent(minSto, stoCeiling),
      recPercent: toRadarPercent(recSto, stoCeiling),
      reason: undefined,
    },
    os: {
      axis: 'os',
      label: 'Operating System',
      userValue: rig.os,
      minValue: game.min?.os ?? 'Not specified',
      recValue: game.rec?.os ?? 'Not specified',
      status: osStatus,
      recStatus: osRecStatus,
      userPercent: Math.round((userOsRank / 4) * 100),
      minPercent: minOsReq ? Math.round((minOsReq.rank / 4) * 100) : 0,
      recPercent: recOsReq ? Math.round((recOsReq.rank / 4) * 100) : 0,
      reason: osStatus === 'FAIL' ? `Requires ${game.min?.os ?? game.rec?.os}` : undefined,
    },
  };

  // Exclude storage from blocking verdicts; only evaluate CPU, GPU, RAM, and OS
  const coreComponents = [components.cpu, components.gpu, components.ram, components.os];
  const tracked = coreComponents.filter((c) => c.status !== 'UNKNOWN');
  if (tracked.length === 0) {
    return {
      verdict: 'NO_SPECS',
      headline: 'System Specs Pending',
      estimatedFpsHint: 'Check official store listing for exact hardware specs',
      bottleneck: null,
      components,
    };
  }

  const fails = tracked.filter((c) => c.status === 'FAIL');
  const closes = tracked.filter((c) => c.status === 'CLOSE');
  const nonRec = tracked.filter((c) => c.status !== 'PASS_REC');

  let verdict: OverallVerdict;
  let headline: string;
  let estimatedFpsHint: string;

  if (fails.length > 0) {
    verdict = 'BELOW_SPEC';
    headline = 'Below Minimum Specs';
    estimatedFpsHint = 'Below minimum hardware requirements';
  } else if (closes.length > 0) {
    verdict = 'BORDERLINE';
    headline = 'Near Minimum (Tight Fit)';
    estimatedFpsHint = 'May run at 720p–1080p Low (~30 FPS)';
  } else if (nonRec.length === 0 && tracked.length >= 2) {
    verdict = 'OPTIMAL';
    headline = 'Great (Meets Recommended)';
    estimatedFpsHint = '1080p–1440p High / 60+ FPS expected';
  } else {
    verdict = 'PLAYABLE';
    headline = 'Meets Minimum Specs';
    estimatedFpsHint = '1080p Low–Medium / 30–60 FPS expected';
  }

  const priorityOrder: Array<'gpu' | 'cpu' | 'ram' | 'os'> = ['gpu', 'ram', 'cpu', 'os'];
  let bottleneck: string | null = null;
  for (const ax of priorityOrder) {
    const item = components[ax];
    if (item.status === 'FAIL' || item.status === 'CLOSE') {
      bottleneck = item.reason ?? `${item.label} is limiting performance`;
      break;
    }
  }
  if (!bottleneck && verdict === 'PLAYABLE') {
    const gap = priorityOrder.find((ax) => components[ax].status === 'PASS_MIN');
    if (gap) {
      bottleneck = `${components[gap].label} meets Minimum — upgrade to hit Recommended (Great)`;
    }
  }

  return {
    verdict,
    headline,
    estimatedFpsHint,
    bottleneck,
    components,
  };
}

/** Compute how many catalog games unlock when simulating an upgraded rig. */
export function computeUpgradeDelta(
  games: GameIndexItem[],
  baseRig: UserRigProfile,
  upgradedRig: UserRigProfile
): {
  basePlayable: number;
  baseOptimal: number;
  newPlayable: number;
  newOptimal: number;
  unlockedPlayable: number;
  unlockedOptimal: number;
} {
  let basePlayable = 0;
  let baseOptimal = 0;
  let newPlayable = 0;
  let newOptimal = 0;

  for (const g of games) {
    if (!g.min && !g.rec) continue;
    const b = evaluateCompatibility(g, baseRig).verdict;
    const u = evaluateCompatibility(g, upgradedRig).verdict;
    if (b === 'OPTIMAL') {
      baseOptimal++;
      basePlayable++;
    } else if (b === 'PLAYABLE') {
      basePlayable++;
    }
    if (u === 'OPTIMAL') {
      newOptimal++;
      newPlayable++;
    } else if (u === 'PLAYABLE') {
      newPlayable++;
    }
  }

  return {
    basePlayable,
    baseOptimal,
    newPlayable,
    newOptimal,
    unlockedPlayable: Math.max(0, newPlayable - basePlayable),
    unlockedOptimal: Math.max(0, newOptimal - baseOptimal),
  };
}

export interface RigBenchmarkResult {
  verdict: OverallVerdict;
  specTierLabel: string;
  targetFps: number;
  fpsLow1080p: number;
  fpsMed1080p: number;
  fpsHigh1080p: number;
  recommendedPreset: string;
  performanceScorePercent: number;
  bottleneckNote: string;
}

function clampInt(val: number, minVal: number, maxVal: number): number {
  return Math.max(minVal, Math.min(maxVal, Math.round(val)));
}

/**
 * Estimates real-world FPS presets, recommended quality tier, and CPU/GPU bottleneck
 * for benchmarking two PCs side-by-side on any game.
 */
export function benchmarkGameForRig(game: GameIndexItem, rig: UserRigProfile): RigBenchmarkResult {
  const report = evaluateCompatibility(game, rig);
  const userCpu = CPU_MAP.get(rig.cpuId) ?? CPU_OPTIONS[12];
  const userGpu = GPU_MAP.get(rig.gpuId) ?? GPU_OPTIONS[18];

  const minCpuScore = parseRequirementHardwareScore(game.min?.cpu, scoreCpuClause);
  const recCpuScore = parseRequirementHardwareScore(game.rec?.cpu, scoreCpuClause);
  const minGpuScore = parseRequirementHardwareScore(game.min?.gpu, scoreGpuClause);
  const recGpuScore = parseRequirementHardwareScore(game.rec?.gpu, scoreGpuClause);

  const gpuTargetRec = recGpuScore ?? (minGpuScore ? minGpuScore * 1.65 : 280);
  const cpuTargetRec = recCpuScore ?? (minCpuScore ? minCpuScore * 1.55 : 280);

  const gpuRelRec = userGpu.score / Math.max(40, gpuTargetRec);
  const cpuRelRec = userCpu.score / Math.max(40, cpuTargetRec);
  const weighted = gpuRelRec * 0.72 + cpuRelRec * 0.28;
  const bottleneckCap = Math.min(gpuRelRec, cpuRelRec) * 1.28;
  let combined = Math.min(weighted, bottleneckCap);

  const minRam = game.min?.ram ?? null;
  if (minRam !== null && rig.ramGB < minRam) {
    combined *= 0.68;
  }

  const fpsHigh1080p = clampInt(64 * combined, 12, 200);
  const fpsMed1080p = clampInt(fpsHigh1080p * 1.32, 16, 240);
  const fpsLow1080p = clampInt(fpsHigh1080p * 1.68, 20, 280);

  let targetFps = fpsMed1080p;
  let recommendedPreset = '1080p Medium';
  let specTierLabel = 'Meets Minimum Specs';

  if (report.verdict === 'NO_SPECS') {
    targetFps = clampInt(userGpu.score * 0.22, 25, 165);
    recommendedPreset = 'Specs Pending (Estimated Tier)';
    specTierLabel = 'Pending Official Specs';
  } else if (report.verdict === 'OPTIMAL') {
    targetFps = fpsHigh1080p;
    recommendedPreset = fpsHigh1080p >= 90 ? '1440p High / 1080p Ultra' : '1080p High';
    specTierLabel = 'Great (Recommended Specs)';
  } else if (report.verdict === 'PLAYABLE') {
    targetFps = fpsMed1080p;
    recommendedPreset = '1080p Low–Medium';
    specTierLabel = 'Meets Minimum Specs';
  } else if (report.verdict === 'BORDERLINE') {
    targetFps = fpsLow1080p;
    recommendedPreset = '1080p Low (30 FPS Target)';
    specTierLabel = 'Near Minimum';
  } else {
    targetFps = clampInt(fpsLow1080p * 0.85, 12, 90);
    recommendedPreset = '720p Low (Below Min)';
    specTierLabel = 'Below Minimum';
  }

  let bottleneckNote = 'Well Balanced';
  if (report.components.ram.status === 'FAIL') {
    bottleneckNote = 'RAM Limited';
  } else if (gpuRelRec < cpuRelRec * 0.86) {
    bottleneckNote = 'GPU Bound';
  } else if (cpuRelRec < gpuRelRec * 0.86) {
    bottleneckNote = 'CPU Bound';
  }

  return {
    verdict: report.verdict,
    specTierLabel,
    targetFps,
    fpsLow1080p,
    fpsMed1080p,
    fpsHigh1080p,
    recommendedPreset,
    performanceScorePercent: clampInt(combined * 100, 15, 220),
    bottleneckNote,
  };
}
