import { CPU_MAP, GPU_MAP } from '../../data/hardwareTiers';
import type { GameIndexItem, OsOption, OverallVerdict, UserRigProfile } from '../../types/catalog';
import {
  parseRequiredOsMinRank,
  parseRequirementHardwareScore,
  scoreCpuClause,
  scoreGpuClause,
} from './engine';

export interface PrecomputedGameScores {
  minCpu: number | null;
  recCpu: number | null;
  minGpu: number | null;
  recGpu: number | null;
  minRam: number | null;
  recRam: number | null;
  minSto: number | null;
  recSto: number | null;
  minOsRank: number | null;
  recOsRank: number | null;
  hasAnySpec: boolean;
}

const OS_RANK: Record<OsOption, number> = {
  'Windows 7': 1,
  'Windows 8.1': 2,
  'Windows 10': 3,
  'Windows 11': 4,
  'Linux / SteamOS': 3,
};

export function precomputeAllScores(games: GameIndexItem[]): Map<string, PrecomputedGameScores> {
  const map = new Map<string, PrecomputedGameScores>();
  for (const g of games) {
    const minCpu = parseRequirementHardwareScore(g.min?.cpu, scoreCpuClause);
    const recCpu = parseRequirementHardwareScore(g.rec?.cpu, scoreCpuClause);
    const minGpu = parseRequirementHardwareScore(g.min?.gpu, scoreGpuClause);
    const recGpu = parseRequirementHardwareScore(g.rec?.gpu, scoreGpuClause);
    const minRam = g.min?.ram ?? null;
    const recRam = g.rec?.ram ?? null;
    const minSto = g.min?.sto ?? null;
    const recSto = g.rec?.sto ?? null;
    const minOsRank = parseRequiredOsMinRank(g.min?.os)?.rank ?? null;
    const recOsRank = parseRequiredOsMinRank(g.rec?.os)?.rank ?? null;

    const hasAnySpec =
      minCpu !== null ||
      recCpu !== null ||
      minGpu !== null ||
      recGpu !== null ||
      minRam !== null ||
      recRam !== null ||
      minSto !== null ||
      recSto !== null ||
      minOsRank !== null ||
      recOsRank !== null;

    map.set(g.id, {
      minCpu,
      recCpu,
      minGpu,
      recGpu,
      minRam,
      recRam,
      minSto,
      recSto,
      minOsRank,
      recOsRank,
      hasAnySpec,
    });
  }
  return map;
}

type FastAxisState = 0 | 1 | 2 | 3 | 4; // 0=unknown, 1=fail, 2=close, 3=pass_min, 4=pass_rec

function fastAxis(userVal: number, minVal: number | null, recVal: number | null): FastAxisState {
  if (minVal === null && recVal === null) return 0;
  if (recVal !== null && userVal >= recVal) return 4;
  if (minVal !== null) {
    if (userVal >= minVal) return 3;
    if (userVal >= minVal * 0.85) return 2;
    return 1;
  }
  if (recVal !== null) {
    if (userVal >= recVal * 0.65) return 3;
    if (userVal >= recVal * 0.5) return 2;
    return 1;
  }
  return 0;
}

export function fastVerdict(scores: PrecomputedGameScores | undefined, rig: UserRigProfile): OverallVerdict {
  if (!scores || !scores.hasAnySpec) return 'NO_SPECS';

  const cpuScore = CPU_MAP.get(rig.cpuId)?.score ?? 300;
  const gpuScore = GPU_MAP.get(rig.gpuId)?.score ?? 250;
  const osRank = OS_RANK[rig.os];

  const states: FastAxisState[] = [
    fastAxis(cpuScore, scores.minCpu, scores.recCpu),
    fastAxis(gpuScore, scores.minGpu, scores.recGpu),
    fastAxis(rig.ramGB, scores.minRam, scores.recRam),
    fastAxis(rig.storageFreeGB, scores.minSto, scores.recSto),
    scores.minOsRank === null && scores.recOsRank === null
      ? 0
      : scores.recOsRank !== null && osRank >= scores.recOsRank
      ? 4
      : scores.minOsRank !== null && osRank >= scores.minOsRank
      ? 3
      : scores.minOsRank !== null && osRank >= scores.minOsRank - 1
      ? 2
      : 1,
  ];

  let tracked = 0;
  let hasFail = false;
  let hasClose = false;
  let allRec = true;

  for (const st of states) {
    if (st === 0) continue;
    tracked++;
    if (st === 1) hasFail = true;
    else if (st === 2) hasClose = true;
    if (st !== 4) allRec = false;
  }

  if (tracked === 0) return 'NO_SPECS';
  if (hasFail) return 'BELOW_SPEC';
  if (hasClose) return 'BORDERLINE';
  if (allRec && tracked >= 2) return 'OPTIMAL';
  return 'PLAYABLE';
}

export function fastUpgradeDelta(
  games: GameIndexItem[],
  scoreMap: Map<string, PrecomputedGameScores>,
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
    const sc = scoreMap.get(g.id);
    if (!sc || !sc.hasAnySpec) continue;
    const b = fastVerdict(sc, baseRig);
    const u = fastVerdict(sc, upgradedRig);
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
