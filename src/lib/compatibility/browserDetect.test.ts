import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_RIGS_PRESETS } from '../../data/hardwareTiers';
import { applyDetectedSpecsToRig, buildHintsFromLocalResponse, detectPc, parseDxDiag, savedDxDiag } from './browserDetect';
import { loadSavedRigs, saveRigs } from './rigStorage';

describe('PC detection without a companion app', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('detects through browser APIs on a hosted origin, without contacting a server', async () => {
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('location', { hostname: 'spidyspec-site.vercel.app' });
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0)',
      userAgentData: { platform: 'Windows', getHighEntropyValues: async () => ({ platformVersion: '15.0.0' }) },
      hardwareConcurrency: 8, deviceMemory: 8,
    });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({
      getExtension: (name: string) => name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 1 } : null,
      getParameter: () => 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 A Laptop GPU (0x000025) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    }) }) });

    const hints = await detectPc();
    expect(fetch).not.toHaveBeenCalled();
    expect(hints).toMatchObject({
      detectionSource: 'Browser scan', osHint: 'Windows 11', logicalCores: 8,
      matchedGpuId: 'nvidia-rtx-3050a-laptop', cleanGpuName: 'NVIDIA GeForce RTX 3050 A Laptop GPU',
      ramIsCapped: true, freeStorageGB: null, suggestedCpuId: null,
    });
    const rig = { ...DEFAULT_RIGS_PRESETS[0], ramGB: 32, storageFreeGB: 450 };
    expect(applyDetectedSpecsToRig(rig, hints!)).toMatchObject({
      cpuId: rig.cpuId, ramGB: 32, storageFreeGB: 450, gpuId: 'nvidia-rtx-3050a-laptop',
    });
  });

  it('never infers a CPU or a Windows version from masked GPU and thread count', () => {
    const hints = buildHintsFromLocalResponse({ gpusRaw: ['SwiftShader'], threads: 16 }, 'Browser scan');
    expect(hints).toMatchObject({ matchedGpuId: null, suggestedCpuId: null, osHint: null });
    const rig = DEFAULT_RIGS_PRESETS[0];
    expect(applyDetectedSpecsToRig(rig, hints!)).toEqual(rig);
    expect(buildHintsFromLocalResponse({}, 'Browser scan')).toBeNull();
  });

  it('keeps a saved GPU when only a similar model is in the catalog', () => {
    const hints = buildHintsFromLocalResponse({ gpusRaw: ['AMD Radeon(TM) Graphics'] }, 'Browser scan');
    expect(hints?.gpuConfidence).toBe('closest');
    const rig = DEFAULT_RIGS_PRESETS[0];
    expect(applyDetectedSpecsToRig(rig, hints!)).toEqual(rig);
  });

  it('can read installed RAM, hardware and the system drive from a Windows report', () => {
    expect(parseDxDiag('Unrelated file')).toBeNull();
    const hints = parseDxDiag([
      'Operating System: Windows 11 Home 64-bit', 'Windows Dir: C:\\Windows',
      'Processor: AMD Ryzen 5 7235HS (8 CPUs), ~3.2GHz', 'Memory: 12288MB RAM',
      'Card name: Intel(R) UHD Graphics', 'Card name: NVIDIA GeForce RTX 3050 A Laptop GPU',
      'Drive: D:', 'Free Space: 120.0 GB', 'Drive: C:', 'Free Space: 29.6 GB',
    ].join('\r\n'));
    expect(hints).toMatchObject({
      suggestedCpuId: 'amd-r5-7235hs', matchedGpuId: 'nvidia-rtx-3050a-laptop',
      osHint: 'Windows 11', freeStorageGB: 29.6, logicalCores: 8, deviceMemoryHintGB: 12,
    });
  });

  it('restores actual memory and threads after reload and protects them from a limited browser scan', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    const report = parseDxDiag([
      'Machine name: PRIVATE-PC', 'Operating System: Windows 11', 'Windows Dir: C:\\Windows',
      'Processor: AMD Ryzen 5 7235HS      (8 CPUs), ~3.2GHz', 'Memory: 12288MB RAM',
      'Card name: NVIDIA GeForce RTX 3050 A Laptop GPU',
      'Drive: C:', 'Free Space: 0.0 GB', 'Total Space: 201.9 GB',
      'Drive: D:', 'Free Space: 110.5 GB', 'Total Space: 284.2 GB',
    ].join('\n'));
    saveRigs([applyDetectedSpecsToRig(DEFAULT_RIGS_PRESETS[0], report!)]);
    expect([...storage.values()].join('')).not.toContain('PRIVATE-PC');
    const [restored] = loadSavedRigs();
    const limited = buildHintsFromLocalResponse({ threads: 7, ramGB: 4 }, 'Browser scan');
    const rig = applyDetectedSpecsToRig(restored, limited!);
    expect(savedDxDiag(rig)).toMatchObject({
      cleanCpuName: 'AMD Ryzen 5 7235HS', logicalCores: 8, deviceMemoryHintGB: 12,
      freeStorageGB: 0, totalStorageGB: 201.9, detectionSource: 'Windows DxDiag',
    });
  });

  it('does not mark missing drive data as verified or use another drive', () => {
    const partial = parseDxDiag([
      'Operating System: Windows 11', 'Windows Dir: C:\\Windows',
      'Processor: AMD Ryzen 5 7235HS', 'Memory: 12288MB RAM',
      'Card name: NVIDIA GeForce RTX 3050 A Laptop GPU', 'Drive: D:', 'Free Space: 100.0 GB',
    ].join('\n'));
    expect(partial?.freeStorageGB).toBeNull();
    expect(savedDxDiag(applyDetectedSpecsToRig(DEFAULT_RIGS_PRESETS[0], partial!))).toBeNull();
  });
});
