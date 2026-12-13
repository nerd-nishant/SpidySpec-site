import { describe, expect, it } from 'vitest';
import {
  computeUpgradeDelta,
  evaluateCompatibility,
  parseRequirementHardwareScore,
  scoreCpuClause,
  scoreGpuClause,
} from './engine';
import { fastUpgradeDelta, fastVerdict, precomputeAllScores } from './fastCatalog';
import { decodeRigFromSearch, encodeRigToQuery } from './rigStorage';
import {
  applyHardwareHintsToRig,
  buildHintsFromLocalResponse,
  cleanHardwareDisplayName,
  getEffectiveHardwareSummary,
  isExactDetectionSource,
  isMaskedRenderer,
  matchCpuFromString,
  matchGpuFromRenderer,
  parseLocalHardwarePayload,
} from './browserDetect';
import type { GameIndexItem, UserRigProfile } from '../../types/catalog';

const BUDGET_RIG: UserRigProfile = {
  id: 'budget',
  name: 'Budget Rig',
  cpuId: 'intel-i3-10100',
  gpuId: 'nvidia-gtx-1050ti',
  ramGB: 8,
  storageFreeGB: 100,
  hasSSD: true,
  os: 'Windows 10',
};

const HIGH_RIG: UserRigProfile = {
  id: 'high',
  name: 'High Rig',
  cpuId: 'amd-r7-7800x3d',
  gpuId: 'nvidia-rtx-4070-super',
  ramGB: 32,
  storageFreeGB: 1000,
  hasSSD: true,
  os: 'Windows 11',
};

const SAMPLE_HEAVY_GAME: GameIndexItem = {
  id: 'forza-horizon-6',
  t: 'Forza Horizon 6',
  y: 2026,
  g: ['Racing'],
  c: null,
  s: ['GameDrive'],
  aid: null,
  sh: 0,
  min: {
    cpu: 'Intel i5-8400 / Ryzen 5 1600',
    gpu: 'GTX 1650 / RX 6500 XT',
    ram: 16,
    sto: 155,
    os: 'Windows 10 22H2 (64-bit)',
  },
  rec: {
    cpu: 'i5-12400F / Ryzen 5 5600X',
    gpu: 'RTX 3060 Ti / RX 6700 XT',
    ram: 16,
    sto: 155,
    os: 'Windows 11 64-bit',
  },
};

const SAMPLE_INDIE_GAME: GameIndexItem = {
  id: 'maya-ek-pishachini',
  t: 'Maya: Ek Pishachini',
  y: 2025,
  g: ['Horror', 'Indie'],
  c: null,
  s: ['GameDrive'],
  aid: null,
  sh: 0,
  min: {
    cpu: 'Intel i3 / Ryzen 3',
    gpu: 'GT 730',
    ram: 4,
    sto: 6,
    os: 'Windows 10/11',
  },
  rec: {
    cpu: 'Intel i5 / Ryzen 5',
    gpu: 'GTX 1650',
    ram: 6,
    sto: 8,
    os: 'Windows 10/11',
  },
};

describe('Hardware Spec Scoring & Compatibility Engine', () => {
  it('parses slash-separated CPU and GPU alternatives cleanly', () => {
    const cpuScore = parseRequirementHardwareScore('Intel i5-8400 / Ryzen 5 1600', scoreCpuClause);
    const gpuScore = parseRequirementHardwareScore('GTX 1650 / RX 6500 XT', scoreGpuClause);
    expect(cpuScore).toBe(275);
    expect(gpuScore).toBe(220);
  });

  it('flags exact bottlenecks when budget rig falls below minimum', () => {
    const report = evaluateCompatibility(SAMPLE_HEAVY_GAME, BUDGET_RIG);
    expect(report.verdict).toBe('BELOW_SPEC');
    expect(report.components.ram.status).toBe('FAIL');
    expect(report.components.storage.status).toBe('FAIL');
    expect(report.components.gpu.status).toBe('FAIL');
    expect(report.bottleneck).toBeTruthy();
  });

  it('marks high-end rig as OPTIMAL when all recommended tiers are exceeded', () => {
    const report = evaluateCompatibility(SAMPLE_HEAVY_GAME, HIGH_RIG);
    expect(report.verdict).toBe('OPTIMAL');
    expect(report.components.cpu.status).toBe('PASS_REC');
    expect(report.components.gpu.status).toBe('PASS_REC');
    expect(report.components.ram.status).toBe('PASS_REC');
    expect(report.components.storage.status).toBe('PASS_REC');
    expect(report.components.os.status).toBe('PASS_REC');
  });

  it('computes upgrade unlock deltas identically across standard and fast catalog paths', () => {
    const upgraded: UserRigProfile = {
      ...BUDGET_RIG,
      cpuId: 'intel-i5-12400f',
      gpuId: 'nvidia-rtx-3060ti',
      ramGB: 16,
      storageFreeGB: 500,
    };
    const catalog = [SAMPLE_HEAVY_GAME, SAMPLE_INDIE_GAME];
    const delta = computeUpgradeDelta(catalog, BUDGET_RIG, upgraded);
    const scoreMap = precomputeAllScores(catalog);
    const fastDelta = fastUpgradeDelta(catalog, scoreMap, BUDGET_RIG, upgraded);

    expect(delta.basePlayable).toBe(1);
    expect(delta.newPlayable).toBe(2);
    expect(delta.unlockedPlayable).toBe(1);
    expect(fastDelta).toEqual(delta);
    expect(fastVerdict(scoreMap.get(SAMPLE_HEAVY_GAME.id), HIGH_RIG)).toBe('OPTIMAL');
  });

  it('round-trips shareable rig query strings safely', () => {
    const qs = encodeRigToQuery(HIGH_RIG);
    const decoded = decodeRigFromSearch(`?${qs}`);
    expect(decoded).not.toBeNull();
    expect(decoded?.cpuId).toBe(HIGH_RIG.cpuId);
    expect(decoded?.gpuId).toBe(HIGH_RIG.gpuId);
    expect(decoded?.ramGB).toBe(HIGH_RIG.ramGB);
    expect(decoded?.os).toBe(HIGH_RIG.os);

    const malicious = decodeRigFromSearch(
      '?rigName=<script>alert(1)</script>&cpu=intel-i5-12400f&gpu=nvidia-rtx-3060&ram=NaN&sto=999999&os=FakeOS'
    );
    expect(malicious).not.toBeNull();
    expect(malicious?.name).not.toContain('<');
    expect(malicious?.ramGB).toBe(16);
    expect(malicious?.storageFreeGB).toBe(16000);
    expect(malicious?.os).toBe('Windows 10');
  });

  it('matches real-world ANGLE, Radeon, Intel UHD, Apple Silicon, and masked renderers accurately', () => {
    expect(
      matchGpuFromRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU Direct3D11 vs_5_0 ps_5_0, D3D11)')
    ).toEqual({ gpuId: 'nvidia-rtx-4060-laptop', confidence: 'exact' });

    expect(
      matchGpuFromRenderer('ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 Ti Direct3D11 vs_5_0 ps_5_0)')
    ).toEqual({ gpuId: 'nvidia-gtx-1650', confidence: 'closest' });

    expect(
      matchGpuFromRenderer('ANGLE (AMD, AMD Radeon RX 6700 XT Direct3D11)')
    ).toEqual({ gpuId: 'amd-rx-6700xt', confidence: 'exact' });

    expect(
      matchGpuFromRenderer('ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11)')
    ).toEqual({ gpuId: 'amd-vega-8', confidence: 'closest' });

    expect(
      matchGpuFromRenderer('ANGLE (Intel, Intel(R) UHD Graphics 770 Direct3D11)')
    ).toEqual({ gpuId: 'intel-uhd-770', confidence: 'closest' });

    expect(matchGpuFromRenderer('Apple M2')).toEqual({ gpuId: 'apple-m2-gpu', confidence: 'closest' });

    expect(
      matchGpuFromRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)))')
    ).toEqual({ gpuId: null, confidence: 'masked' });

    expect(matchGpuFromRenderer('Brave')).toEqual({ gpuId: null, confidence: 'masked' });
    expect(isMaskedRenderer('Brave')).toBe(true);
    expect(isMaskedRenderer('WebKit WebGL')).toBe(true);
    expect(cleanHardwareDisplayName('Brave')).toBeNull();
    expect(cleanHardwareDisplayName('ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 Laptop GPU Direct3D11 vs_5_0 ps_5_0)')).toBe(
      'NVIDIA GeForce RTX 3050 Laptop GPU'
    );

    expect(matchGpuFromRenderer('nvidia lovelace')).toEqual({
      gpuId: 'nvidia-rtx-4060',
      confidence: 'closest',
    });
    expect(matchGpuFromRenderer('amd rdna-3')).toEqual({
      gpuId: 'amd-rx-7600',
      confidence: 'closest',
    });

    expect(matchGpuFromRenderer('NVIDIA GeForce RTX 3050 A Laptop GPU')).toEqual({
      gpuId: 'nvidia-rtx-3050a-laptop',
      confidence: 'exact',
    });

    expect(matchCpuFromString('AMD Ryzen 5 7235HS')).toEqual({
      cpuId: 'amd-r5-7235hs',
      confidence: 'exact',
    });

    expect(matchCpuFromString('13th Gen Intel(R) Core(TM) i7-13620H')).toEqual({
      cpuId: 'intel-i7-13620h',
      confidence: 'exact',
    });
  });

  it('preserves user CPU during browser GPU scans and rejects masked GPUs', () => {
    const userLaptop: UserRigProfile = {
      ...BUDGET_RIG,
      cpuId: 'amd-r5-7235hs',
      gpuId: 'nvidia-rtx-3050a-laptop',
      detectedCpuName: 'AMD Ryzen 5 7235HS',
    };

    const browserScanMerged = applyHardwareHintsToRig(
      userLaptop,
      {
        rawGpuRenderer: 'NVIDIA GeForce RTX 3050 A Laptop GPU',
        rawCpuName: null,
        cleanGpuName: 'NVIDIA GeForce RTX 3050 A Laptop GPU',
        cleanCpuName: null,
        detectionSource: 'WebGL2',
        gpuConfidence: 'exact',
        cpuConfidence: 'estimated',
        matchedGpuId: 'nvidia-rtx-3050a-laptop',
        suggestedCpuId: 'intel-i5-12450h',
        logicalCores: 8,
        deviceMemoryHintGB: 8,
        ramIsCapped: true,
        freeStorageGB: null,
        osHint: 'Windows 11',
      },
      true
    );

    expect(browserScanMerged?.cpuId).toBe('amd-r5-7235hs');
    expect(browserScanMerged?.detectedCpuName).toBe('AMD Ryzen 5 7235HS');
    expect(browserScanMerged?.gpuId).toBe('nvidia-rtx-3050a-laptop');

    const maskedResult = applyHardwareHintsToRig(
      userLaptop,
      {
        rawGpuRenderer: 'Brave',
        rawCpuName: null,
        cleanGpuName: null,
        cleanCpuName: null,
        detectionSource: 'WebGL2',
        gpuConfidence: 'masked',
        cpuConfidence: 'estimated',
        matchedGpuId: null,
        suggestedCpuId: 'intel-i3-10100',
        logicalCores: 4,
        deviceMemoryHintGB: 8,
        ramIsCapped: true,
        freeStorageGB: null,
        osHint: 'Windows 11',
      },
      true
    );
    expect(maskedResult).toBeNull();
  });

  it('parses local scanner JSON payloads and rejects malformed input', () => {
    const parsed = parseLocalHardwarePayload(
      JSON.stringify({
        cpuRaw: 'AMD Ryzen 5 7235HS',
        gpusRaw: ['Intel(R) UHD Graphics', 'NVIDIA GeForce RTX 3050 A Laptop GPU'],
        threads: 8,
        ramGB: 12,
        freeStorageGB: 30,
        os: 'Windows 11',
      })
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.detectionSource).toBe('Local System Scan');
    expect(parsed?.suggestedCpuId).toBe('amd-r5-7235hs');
    expect(parsed?.matchedGpuId).toBe('nvidia-rtx-3050a-laptop');
    expect(parsed?.deviceMemoryHintGB).toBe(12);
    expect(parsed?.ramIsCapped).toBe(false);

    expect(parseLocalHardwarePayload('not json')).toBeNull();
    expect(parseLocalHardwarePayload('[]')).toBeNull();

    const savedLaptopRig: UserRigProfile = {
      ...BUDGET_RIG,
      cpuId: 'intel-i5-12450h',
      gpuId: 'nvidia-rtx-3050a-laptop',
      ramGB: 16,
    };
    const consistentSummary = getEffectiveHardwareSummary(savedLaptopRig, true, {
      rawGpuRenderer: 'NVIDIA GeForce RTX 3050 A Laptop GPU',
      rawCpuName: null,
      cleanGpuName: 'NVIDIA GeForce RTX 3050 A Laptop GPU',
      cleanCpuName: null,
      detectionSource: 'WebGL2',
      gpuConfidence: 'exact',
      cpuConfidence: 'estimated',
      matchedGpuId: 'nvidia-rtx-3050a-laptop',
      suggestedCpuId: 'intel-i5-12450h',
      logicalCores: 12,
      deviceMemoryHintGB: 8,
      ramIsCapped: true,
      freeStorageGB: null,
      osHint: 'Windows 11',
    });
    expect(consistentSummary.cpuLabel).toBe('Intel Core i5-12450H (Laptop)');
    expect(consistentSummary.cpuStatus).toBe('Manual');
    expect(consistentSummary.gpuLabel).toBe('NVIDIA GeForce RTX 3050 A Laptop GPU');
    expect(consistentSummary.gpuStatus).toBe('Detected');
    expect(consistentSummary.ramGB).toBe(16);
    expect(consistentSummary.ramStatus).toBe('Manual');

    const extHints = buildHintsFromLocalResponse(
      {
        cpuRaw: 'AMD Ryzen 5 7235HS',
        gpusRaw: ['NVIDIA GeForce RTX 3050 A Laptop GPU'],
        threads: 8,
        ramGB: 16,
        os: 'Windows 11',
      },
      'Chrome Extension'
    );
    expect(extHints?.detectionSource).toBe('Chrome Extension');
    expect(isExactDetectionSource('Chrome Extension')).toBe(true);
    expect(extHints?.suggestedCpuId).toBe('amd-r5-7235hs');
    expect(extHints?.matchedGpuId).toBe('nvidia-rtx-3050a-laptop');
  });
});
