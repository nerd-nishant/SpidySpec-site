import { Check, Copy, Download, Laptop, Monitor, Plus, Puzzle, Search, Sparkles, Terminal, Trash2, Zap } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { VerdictBadge } from '../components/VerdictBadge';
import { CPU_MAP, CPU_OPTIONS, GPU_MAP, GPU_OPTIONS } from '../data/hardwareTiers';
import { useCatalog } from '../context/CatalogContext';
import { useRig } from '../context/RigContext';
import {
  applyHardwareHintsToRig,
  detectBrowserHardwareHints,
  getEffectiveHardwareSummary,
  isExactDetectionSource,
  isSpidySpecExtensionInstalled,
  parseLocalHardwarePayload,
} from '../lib/compatibility/browserDetect';
import { fastUpgradeDelta, fastVerdict } from '../lib/compatibility/fastCatalog';
import { encodeRigToQuery } from '../lib/compatibility/rigStorage';
import type { OsOption, UserRigProfile } from '../types/catalog';

const RAM_CHOICES = [4, 6, 8, 12, 16, 24, 32, 48, 64];
const OS_CHOICES: OsOption[] = ['Windows 11', 'Windows 10', 'Windows 8.1', 'Windows 7', 'Linux / SteamOS'];
const SCANNER_RUN_CMD =
  'powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\\Downloads\\spidyspec-scanner.ps1"';
type FormFactorFilter = 'all' | 'laptop' | 'desktop';

export function MyRigPage() {
  const [searchParams] = useSearchParams();
  const { games, scoreMap } = useCatalog();
  const {
    rigs,
    activeRig,
    hasConfiguredDevice,
    setActiveRigId,
    updateRig,
    addRig,
    deleteRig,
    triggerToast,
  } = useRig();

  const extensionConnected = isSpidySpecExtensionInstalled();

  const [formFactor, setFormFactor] = useState<FormFactorFilter>('all');
  const [partSearch, setPartSearch] = useState('');
  const [listQuery, setListQuery] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showScannerHelper, setShowScannerHelper] = useState(() => searchParams.get('scanner') === '1');
  const [scanJsonInput, setScanJsonInput] = useState('');
  const [copiedScannerCmd, setCopiedScannerCmd] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [detectedHints, setDetectedHints] = useState<Awaited<ReturnType<typeof detectBrowserHardwareHints>> | null>(null);

  // Simulator state
  const [simCpuId, setSimCpuId] = useState<string>(activeRig.cpuId);
  const [simGpuId, setSimGpuId] = useState<string>('nvidia-rtx-4060-laptop');
  const [simRamGB, setSimRamGB] = useState<number>(Math.max(16, activeRig.ramGB));

  const { laptopCpus, desktopCpus, laptopGpus, integratedGpus, desktopGpus } = useMemo(() => {
    const q = partSearch.trim().toLowerCase();
    const matchQ = (label: string) => !q || label.toLowerCase().includes(q);
    const includeLaptop = formFactor === 'all' || formFactor === 'laptop';
    const includeDesktop = formFactor === 'all' || formFactor === 'desktop';

    const lapC = includeLaptop
      ? CPU_OPTIONS.filter((c) => c.isMobile && (c.id === activeRig.cpuId || matchQ(c.label)))
      : CPU_OPTIONS.filter((c) => c.id === activeRig.cpuId && c.isMobile);
    const deskC = includeDesktop
      ? CPU_OPTIONS.filter((c) => !c.isMobile && (c.id === activeRig.cpuId || matchQ(c.label)))
      : CPU_OPTIONS.filter((c) => c.id === activeRig.cpuId && !c.isMobile);

    const isIntegrated = (g: (typeof GPU_OPTIONS)[number]) =>
      Boolean(g.isMobile) &&
      (g.label.includes('Integrated') ||
        g.label.includes('UHD') ||
        g.label.includes('Iris') ||
        g.label.includes('Steam Deck') ||
        g.label.includes('Apple'));

    const lapG = includeLaptop
      ? GPU_OPTIONS.filter((g) => g.isMobile && !isIntegrated(g) && (g.id === activeRig.gpuId || matchQ(g.label)))
      : GPU_OPTIONS.filter((g) => g.id === activeRig.gpuId && g.isMobile && !isIntegrated(g));
    const intG = includeLaptop
      ? GPU_OPTIONS.filter((g) => isIntegrated(g) && (g.id === activeRig.gpuId || matchQ(g.label)))
      : GPU_OPTIONS.filter((g) => g.id === activeRig.gpuId && isIntegrated(g));
    const deskG = includeDesktop
      ? GPU_OPTIONS.filter((g) => !g.isMobile && (g.id === activeRig.gpuId || matchQ(g.label)))
      : GPU_OPTIONS.filter((g) => g.id === activeRig.gpuId && !g.isMobile);

    return {
      laptopCpus: lapC,
      desktopCpus: deskC,
      laptopGpus: lapG,
      integratedGpus: intG,
      desktopGpus: deskG,
    };
  }, [formFactor, partSearch, activeRig.cpuId, activeRig.gpuId]);

  const { counts, rows } = useMemo(() => {
    let great = 0;
    let low = 0;
    let cant = 0;
    const matched: Array<{ id: string; title: string; verdict: ReturnType<typeof fastVerdict> }> = [];
    const q = listQuery.trim().toLowerCase();

    for (const g of games) {
      const v = fastVerdict(scoreMap.get(g.id), activeRig);
      if (v === 'OPTIMAL') great++;
      else if (v === 'PLAYABLE' || v === 'BORDERLINE') low++;
      else if (v === 'BELOW_SPEC') cant++;

      if (v !== 'NO_SPECS' && (!q || g.t.toLowerCase().includes(q))) {
        matched.push({ id: g.id, title: g.t, verdict: v });
      }
    }

    return {
      counts: { great, low, cant },
      rows: matched,
    };
  }, [games, scoreMap, activeRig, listQuery]);

  const simDelta = useMemo(() => {
    const simulated: UserRigProfile = {
      ...activeRig,
      cpuId: simCpuId,
      gpuId: simGpuId,
      ramGB: simRamGB,
    };
    return fastUpgradeDelta(games, scoreMap, activeRig, simulated);
  }, [games, scoreMap, activeRig, simCpuId, simGpuId, simRamGB]);

  const applyDetectedHints = (detected: Awaited<ReturnType<typeof detectBrowserHardwareHints>>) => {
    setDetectedHints(detected);
    const exactScan = isExactDetectionSource(detected.detectionSource);
    const mergedRig = applyHardwareHintsToRig(activeRig, detected, hasConfiguredDevice && !exactScan);
    if (mergedRig) {
      updateRig(mergedRig);
    }

    if (exactScan) {
      triggerToast(
        'DETECTED',
        `${detected.cleanCpuName ?? CPU_MAP.get(mergedRig?.cpuId ?? '')?.label} • ${
          detected.cleanGpuName ?? GPU_MAP.get(mergedRig?.gpuId ?? '')?.label
        } • ${mergedRig?.ramGB ?? activeRig.ramGB} GB (${detected.detectionSource})`
      );
    } else if (detected.matchedGpuId) {
      triggerToast(
        detected.gpuConfidence === 'exact' ? 'EXACT GPU' : 'CLOSEST GPU',
        `${detected.cleanGpuName ?? GPU_MAP.get(detected.matchedGpuId)?.label} (${detected.detectionSource}) • Install Chrome Extension for exact CPU`
      );
    } else {
      setShowScannerHelper(true);
      triggerToast(
        'MASKED GPU',
        'Browser shields hid hardware. Install SpidySpec Extension or select GPU manually.'
      );
    }
  };

  const handleBrowserScan = async () => {
    setDetecting(true);
    try {
      const detected = await detectBrowserHardwareHints();
      applyDetectedHints(detected);
    } finally {
      setDetecting(false);
    }
  };

  const handleCopyScannerCmd = async () => {
    try {
      await navigator.clipboard.writeText(SCANNER_RUN_CMD);
      setCopiedScannerCmd(true);
      triggerToast('COPIED', 'PowerShell run command copied');
      window.setTimeout(() => setCopiedScannerCmd(false), 2000);
    } catch {
      triggerToast('RUN COMMAND', SCANNER_RUN_CMD);
    }
  };

  const handleApplyPastedScan = () => {
    const parsed = parseLocalHardwarePayload(scanJsonInput);
    if (!parsed) {
      triggerToast('INVALID SCAN', 'Paste the single-line JSON printed by spidyspec-scanner.ps1');
      return;
    }
    applyDetectedHints(parsed);
    setScanJsonInput('');
  };

  const handleCopyShareUrl = async () => {
    const url = `${window.location.origin}/?${encodeRigToQuery(activeRig)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      triggerToast('COPIED', 'Copied shareable device link');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      triggerToast('SHARE LINK', url);
    }
  };

  const handleExportRigCard = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 500;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#08080F';
    ctx.fillRect(0, 0, 960, 500);
    ctx.strokeStyle = '#00E5FF';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, 912, 452);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold italic 38px sans-serif';
    ctx.fillText(`SPIDYSPEC // ${activeRig.name.toUpperCase()}`, 48, 86);

    ctx.font = 'bold 22px monospace';
    ctx.fillStyle = '#00E5FF';
    ctx.fillText(`GPU: ${GPU_MAP.get(activeRig.gpuId)?.label ?? activeRig.gpuId}`, 48, 165);
    ctx.fillStyle = '#F5F6FA';
    ctx.fillText(`CPU: ${CPU_MAP.get(activeRig.cpuId)?.label ?? activeRig.cpuId}`, 48, 215);
    ctx.fillText(`RAM: ${activeRig.ramGB} GB  |  DISK: ${activeRig.storageFreeGB} GB  |  OS: ${activeRig.os}`, 48, 265);

    ctx.fillStyle = '#22E56D';
    ctx.font = 'bold italic 26px sans-serif';
    ctx.fillText(`${counts.great} RUN GREAT   •   ${counts.low} RUN ON LOW   •   ${counts.cant} CAN'T RUN`, 48, 360);

    const a = document.createElement('a');
    a.download = `${activeRig.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-spidyspec.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
    triggerToast('EXPORTED', 'Downloaded device summary card PNG');
  };

  const ramChoicesWithActive = useMemo(() => {
    if (RAM_CHOICES.includes(activeRig.ramGB)) return RAM_CHOICES;
    return [...RAM_CHOICES, activeRig.ramGB].sort((a, b) => a - b);
  }, [activeRig.ramGB]);

  return (
    <div className="space-y-8">
      {/* Header matching Reference Screenshot 3 */}
      <section>
        <h1 className="font-display text-4xl sm:text-5xl font-black italic tracking-tight text-white uppercase sp-glitch-white">
          CAN I RUN IT?
        </h1>
        <p className="mt-1.5 text-sm text-slate-400">
          Pick your Laptop or Desktop parts manually, or run Auto-Detect to scan your system.
        </p>

        {/* Form Factor Filter + Quick Part Search */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center border border-white/25 bg-[#0E0F1A] p-0.5 text-xs">
            {(
              [
                ['all', 'All Parts', null],
                ['laptop', 'Laptop / Mobile', Laptop],
                ['desktop', 'Desktop', Monitor],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFormFactor(key)}
                className={`inline-flex cursor-pointer items-center gap-1.5 px-3 py-1 font-display font-extrabold italic uppercase transition-colors ${
                  formFactor === key
                    ? 'bg-[#FFD600] text-[#08080F]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {Icon && <Icon className="h-3.5 w-3.5" />}
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={partSearch}
              onChange={(e) => setPartSearch(e.target.value)}
              placeholder="Filter CPU/GPU (e.g. 7235HS, 3050, 4060)..."
              className="w-full border border-white/25 bg-[#0E0F1A] py-1.5 pr-3 pl-8 text-xs text-white placeholder-slate-500 focus:border-[#00E5FF] focus:outline-none"
            />
          </div>
        </div>

        {/* 3-Column Selector Row matching Screenshot 3 */}
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="block font-display text-sm font-extrabold italic tracking-wider text-white uppercase">
              PROCESSOR
            </label>
            <select
              value={activeRig.cpuId}
              onChange={(e) =>
                updateRig({ ...activeRig, cpuId: e.target.value, detectedCpuName: undefined })
              }
              className="mt-1.5 w-full cursor-pointer border border-white/30 bg-[#0E0F1A] px-3 py-2.5 text-sm text-white focus:border-[#00E5FF] focus:outline-none"
            >
              {laptopCpus.length > 0 && (
                <optgroup label="Laptop / Mobile CPUs">
                  {laptopCpus.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </optgroup>
              )}
              {desktopCpus.length > 0 && (
                <optgroup label="Desktop CPUs">
                  {desktopCpus.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div>
            <label className="block font-display text-sm font-extrabold italic tracking-wider text-white uppercase">
              GRAPHICS CARD
            </label>
            <select
              value={activeRig.gpuId}
              onChange={(e) =>
                updateRig({ ...activeRig, gpuId: e.target.value, detectedGpuName: undefined })
              }
              className="mt-1.5 w-full cursor-pointer border border-white/30 bg-[#0E0F1A] px-3 py-2.5 text-sm text-white focus:border-[#00E5FF] focus:outline-none"
            >
              {laptopGpus.length > 0 && (
                <optgroup label="Laptop Dedicated GPUs">
                  {laptopGpus.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                </optgroup>
              )}
              {integratedGpus.length > 0 && (
                <optgroup label="Integrated / Laptop iGPU / Handheld">
                  {integratedGpus.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                </optgroup>
              )}
              {desktopGpus.length > 0 && (
                <optgroup label="Desktop GPUs">
                  {desktopGpus.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div>
            <label className="block font-display text-sm font-extrabold italic tracking-wider text-white uppercase">
              MEMORY (RAM)
            </label>
            <select
              value={activeRig.ramGB}
              onChange={(e) => updateRig({ ...activeRig, ramGB: Number(e.target.value) })}
              className="mt-1.5 w-full cursor-pointer border border-white/30 bg-[#0E0F1A] px-3 py-2.5 text-sm text-white focus:border-[#00E5FF] focus:outline-none"
            >
              {ramChoicesWithActive.map((gb) => (
                <option key={gb} value={gb}>
                  {gb} GB
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={detecting}
            onClick={handleBrowserScan}
            className="sp-btn-red inline-flex cursor-pointer items-center gap-2 px-6 py-2.5 font-display text-sm font-extrabold italic tracking-wider uppercase disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4 text-[#FFD600]" />
            {detecting ? 'DETECTING PC...' : 'DETECT MY PC'}
          </button>

          <button
            type="button"
            onClick={() => setShowScannerHelper((s) => !s)}
            className="inline-flex cursor-pointer items-center gap-1.5 border border-[#00E5FF]/50 bg-[#0E0F1A] px-4 py-2.5 font-display text-xs font-bold italic text-[#00E5FF] uppercase hover:bg-[#00E5FF]/10"
          >
            <Puzzle className="h-3.5 w-3.5" />
            {extensionConnected ? 'Chrome Extension Connected' : 'Chrome Extension / Scanner'}
          </button>

          <button
            type="button"
            onClick={() => setShowAdvanced((s) => !s)}
            className="cursor-pointer border border-white/20 bg-[#0E0F1A] px-4 py-2.5 font-display text-xs font-bold italic text-slate-300 uppercase hover:border-white/50"
          >
            {showAdvanced ? 'Hide Disk / Profiles' : 'Storage, OS & Profiles'}
          </button>

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 border border-[#22E56D]/50 bg-[#22E56D]/10 px-4 py-2.5 font-display text-xs font-extrabold italic text-[#22E56D] uppercase hover:bg-[#22E56D]/20"
          >
            Browse Compatible Games →
          </Link>
        </div>

        {showScannerHelper && (
          <div className="mt-4 sp-rec-card p-4 text-xs space-y-4">
            {/* Option A: SpidySpec Chrome / Brave Extension */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 font-display text-sm font-extrabold italic text-[#00E5FF] uppercase">
                    <span>SpidySpec Chrome / Brave Extension</span>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-bold ${
                        extensionConnected
                          ? 'bg-[#22E56D] text-[#08080F]'
                          : 'bg-white/15 text-slate-300'
                      }`}
                    >
                      {extensionConnected ? 'INSTALLED' : 'ONE-TIME SETUP'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-slate-400">
                    Uses Chrome/Brave <code className="text-slate-200">system.cpu</code> &amp;{' '}
                    <code className="text-slate-200">system.memory</code> + offscreen GPU probe to detect exact
                    CPU, GPU &amp; RAM automatically even with Brave Shields ON.
                  </p>
                </div>
                <a
                  href="/spidyspec-extension.zip"
                  download="spidyspec-extension.zip"
                  className="inline-flex items-center gap-1.5 border border-[#00E5FF] bg-[#00E5FF]/15 px-3 py-1.5 font-display text-xs font-extrabold italic text-[#00E5FF] uppercase hover:bg-[#00E5FF]/25"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Extension (.zip)
                </a>
              </div>
              <ol className="list-decimal list-inside space-y-0.5 text-slate-300">
                <li>
                  Extract <code className="text-white">spidyspec-extension.zip</code> into a folder.
                </li>
                <li>
                  Open <code className="text-white">chrome://extensions</code> (or{' '}
                  <code className="text-white">brave://extensions</code>), enable{' '}
                  <strong className="text-white">Developer mode</strong>, click{' '}
                  <strong className="text-white">Load unpacked</strong>, and pick the folder.
                </li>
                <li>
                  Reload this tab and click <strong className="text-[#FF2242]">DETECT MY PC</strong>.
                </li>
              </ol>
            </div>

            {/* Option B: Windows Local PowerShell Scanner Fallback */}
            <div className="space-y-2 border-t border-white/15 pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 font-display text-xs font-extrabold italic text-[#FF2E93] uppercase">
                    <Terminal className="h-3.5 w-3.5" />
                    Alternative: Windows PowerShell Local Scanner
                  </div>
                  <p className="mt-0.5 text-slate-400">
                    Read-only CIM script on <code className="text-slate-200">127.0.0.1:47821</code> (no extension needed).
                  </p>
                </div>
                <a
                  href="/spidyspec-scanner.ps1"
                  download="spidyspec-scanner.ps1"
                  className="inline-flex items-center gap-1.5 border border-[#FF2E93]/60 bg-[#FF2E93]/10 px-3 py-1.5 font-display text-[11px] font-extrabold italic text-[#FF2E93] uppercase hover:bg-[#FF2E93]/20"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .ps1
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <code className="flex-1 overflow-x-auto border border-white/15 bg-[#08080F] px-3 py-2 font-mono text-[11px] text-slate-200">
                  {SCANNER_RUN_CMD}
                </code>
                <button
                  type="button"
                  onClick={handleCopyScannerCmd}
                  className="inline-flex cursor-pointer items-center gap-1 border border-white/25 bg-[#0E0F1A] px-3 py-2 font-display text-[11px] font-bold italic text-white uppercase hover:border-[#00E5FF]"
                >
                  {copiedScannerCmd ? <Check className="h-3.5 w-3.5 text-[#22E56D]" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedScannerCmd ? 'Copied' : 'Copy Cmd'}
                </button>
                <button
                  type="button"
                  disabled={detecting}
                  onClick={handleBrowserScan}
                  className="inline-flex cursor-pointer items-center gap-1 border border-[#22E56D] bg-[#22E56D]/10 px-3 py-2 font-display text-[11px] font-extrabold italic text-[#22E56D] uppercase hover:bg-[#22E56D]/20 disabled:opacity-60"
                >
                  <Zap className="h-3.5 w-3.5" />
                  {detecting ? 'Connecting...' : 'Read Running Scanner'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={scanJsonInput}
                  onChange={(e) => setScanJsonInput(e.target.value)}
                  placeholder='Or paste JSON printed by scanner / extension popup Copy JSON...'
                  className="flex-1 border border-white/20 bg-[#08080F] px-3 py-1.5 font-mono text-[11px] text-white placeholder-slate-600 focus:border-[#00E5FF] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleApplyPastedScan}
                  className="cursor-pointer border border-[#FFD600] bg-[#FFD600]/10 px-3 py-1.5 font-display text-[11px] font-extrabold italic text-[#FFD600] uppercase hover:bg-[#FFD600]/20"
                >
                  Apply JSON
                </button>
              </div>
            </div>
          </div>
        )}

        {detectedHints && (() => {
          const rigSummary = getEffectiveHardwareSummary(activeRig, hasConfiguredDevice, detectedHints);
          const isExact = isExactDetectionSource(detectedHints.detectionSource);
          return (
            <div className="mt-4 sp-min-card p-4 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display text-sm font-extrabold italic text-[#00E5FF] uppercase">
                  Hardware Scan Report ({detectedHints.detectionSource})
                </span>
                <span
                  className={`px-2 py-0.5 font-bold uppercase text-[10px] ${
                    detectedHints.matchedGpuId
                      ? 'bg-[#22E56D] text-[#08080F]'
                      : 'bg-[#FFD600] text-[#08080F]'
                  }`}
                >
                  {isExact
                    ? 'EXACT HARDWARE (NO CAP)'
                    : detectedHints.matchedGpuId
                    ? `${detectedHints.gpuConfidence.toUpperCase()} GPU MATCH`
                    : 'GPU MASKED BY BROWSER'}
                </span>
              </div>
              <div className="text-slate-300">
                <span className="text-slate-500">CPU:</span>{' '}
                <span className="font-mono-tabular text-white">{rigSummary.cpuLabel}</span>
                {rigSummary.cpuStatus === 'Detected' ? (
                  <span className="text-[#22E56D]"> (Detected)</span>
                ) : rigSummary.cpuStatus === 'Estimated' ? (
                  <span className="text-amber-300"> (Estimated — install Chrome Extension above for exact CPU)</span>
                ) : null}
              </div>
              <div className="text-slate-300">
                <span className="text-slate-500">GPU:</span>{' '}
                <span className="font-mono-tabular text-white">
                  {detectedHints.matchedGpuId
                    ? rigSummary.gpuLabel
                    : `${rigSummary.gpuLabel} (${detectedHints.rawGpuRenderer ?? 'Unavailable'})`}
                </span>
                {rigSummary.gpuStatus === 'Detected' ? (
                  <span className="text-[#22E56D]"> (Detected)</span>
                ) : rigSummary.gpuStatus === 'Masked' ? (
                  <span className="text-[#FFD600]"> (Masked)</span>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-slate-400">
                <span>
                  OS: <strong className="text-white">{detectedHints.osHint}</strong>
                </span>
                <span>
                  Threads: <strong className="text-white">{detectedHints.logicalCores ?? 'Unknown'}</strong>
                </span>
                <span>
                  RAM:{' '}
                  <strong className="text-white">
                    {rigSummary.ramGB} GB
                    {rigSummary.ramStatus === 'Browser Cap' ? ' (Browser Cap)' : ''}
                  </strong>
                </span>
                {detectedHints.freeStorageGB !== null && (
                  <span>
                    Free Disk: <strong className="text-white">{detectedHints.freeStorageGB} GB</strong>
                  </span>
                )}
              </div>
            </div>
          );
        })()}

        {/* Optional Expandable Storage, OS, Saved Profiles & Share Tools */}
        {showAdvanced && (
          <div className="mt-4 sp-panel p-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase">Profile Name</label>
                <input
                  type="text"
                  value={activeRig.name}
                  onChange={(e) => updateRig({ ...activeRig, name: e.target.value })}
                  className="mt-1 w-full border border-white/25 bg-[#08080F] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase">
                  Free Storage: <span className="text-[#FFD600]">{activeRig.storageFreeGB} GB</span>
                </label>
                <input
                  type="range"
                  min={20}
                  max={2000}
                  step={10}
                  value={activeRig.storageFreeGB}
                  onChange={(e) => updateRig({ ...activeRig, storageFreeGB: Number(e.target.value) })}
                  className="mt-2.5 w-full accent-[#FF2242]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase">Operating System</label>
                <select
                  value={activeRig.os}
                  onChange={(e) => updateRig({ ...activeRig, os: e.target.value as OsOption })}
                  className="mt-1 w-full cursor-pointer border border-white/25 bg-[#08080F] px-3 py-2 text-xs text-white"
                >
                  {OS_CHOICES.map((os) => (
                    <option key={os} value={os}>
                      {os}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
              <div className="flex flex-wrap items-center gap-2">
                {rigs.map((r) => (
                  <div key={r.id} className="inline-flex items-center">
                    <button
                      type="button"
                      onClick={() => setActiveRigId(r.id)}
                      className={`cursor-pointer border px-2.5 py-1 text-xs font-semibold ${
                        r.id === activeRig.id
                          ? 'border-[#FF2242] bg-[#FF2242] text-white'
                          : 'border-white/20 bg-[#08080F] text-slate-300'
                      }`}
                    >
                      {r.name}
                    </button>
                    {rigs.length > 1 && (
                      <button
                        type="button"
                        onClick={() => deleteRig(r.id)}
                        className="cursor-pointer border border-l-0 border-white/20 bg-[#08080F] p-1 text-slate-400 hover:text-[#FF2242]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    addRig({
                      id: `rig-${Date.now()}`,
                      name: `Device #${rigs.length + 1}`,
                      cpuId: 'amd-r5-7235hs',
                      gpuId: 'nvidia-rtx-3050-laptop',
                      ramGB: 16,
                      storageFreeGB: 500,
                      hasSSD: true,
                      os: 'Windows 11',
                    });
                    triggerToast('CREATED', 'Added new device profile');
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 border border-dashed border-[#00E5FF]/50 px-2.5 py-1 text-xs text-[#00E5FF]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Profile
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyShareUrl}
                  className="inline-flex cursor-pointer items-center gap-1.5 border border-white/25 px-3 py-1 text-xs text-white hover:border-[#00E5FF]"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5 text-[#22E56D]" /> : <Copy className="h-3.5 w-3.5" />}
                  Share Link
                </button>
                <button
                  type="button"
                  onClick={handleExportRigCard}
                  className="inline-flex cursor-pointer items-center gap-1.5 border border-white/25 px-3 py-1 text-xs text-white hover:border-[#00E5FF]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Card
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Summary Counts + 2-Column Verdict List matching Screenshot 3 */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-5 font-display text-base font-extrabold italic tracking-wide uppercase">
            <span className="text-[#22E56D]">{counts.great.toLocaleString()} RUN GREAT</span>
            <span className="text-[#FFD600]">{counts.low.toLocaleString()} RUN ON LOW</span>
            <span className="text-[#FF2242]">{counts.cant.toLocaleString()} CAN'T RUN</span>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={listQuery}
              onChange={(e) => setListQuery(e.target.value)}
              placeholder="Filter game list..."
              className="w-full border border-white/25 bg-[#0E0F1A] py-1.5 pr-3 pl-8 text-xs text-white placeholder-slate-500 focus:border-[#00E5FF] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {rows.slice(0, 24).map((item) => (
            <Link
              key={item.id}
              to={`/game/${item.id}`}
              className="flex items-center justify-between gap-3 border border-white/20 bg-[#0E0F1A] px-4 py-2.5 transition-colors hover:border-[#00E5FF]"
            >
              <span className="truncate text-sm font-medium text-white">{item.title}</span>
              <VerdictBadge verdict={item.verdict} compact />
            </Link>
          ))}
        </div>
      </section>

      {/* Upgrade "What-If" Simulator */}
      <section className="sp-min-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 font-display text-xs font-extrabold italic tracking-wider text-[#00E5FF] uppercase">
              <Zap className="h-3.5 w-3.5 text-[#FFD600]" />
              Upgrade "What-If" Simulator
            </div>
            <h2 className="mt-1 font-display text-2xl font-black italic text-white uppercase">
              Preview Hardware Upgrades Across {games.length.toLocaleString()} Games
            </h2>
          </div>

          <div className="border border-white/20 bg-[#08080F] px-4 py-2 text-right">
            <div className="font-mono-tabular text-lg font-bold text-[#22E56D]">
              +{simDelta.unlockedPlayable.toLocaleString()} Playable
            </div>
            <div className="font-mono-tabular text-xs text-[#FFD600]">
              +{simDelta.unlockedOptimal.toLocaleString()} Run Great
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase">Simulated CPU</label>
            <select
              value={simCpuId}
              onChange={(e) => setSimCpuId(e.target.value)}
              className="mt-1 w-full cursor-pointer border border-white/25 bg-[#08080F] px-3 py-2 text-xs text-white"
            >
              {CPU_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase">Simulated GPU</label>
            <select
              value={simGpuId}
              onChange={(e) => setSimGpuId(e.target.value)}
              className="mt-1 w-full cursor-pointer border border-white/25 bg-[#08080F] px-3 py-2 text-xs text-white"
            >
              {GPU_OPTIONS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase">Simulated RAM</label>
            <select
              value={simRamGB}
              onChange={(e) => setSimRamGB(Number(e.target.value))}
              className="mt-1 w-full cursor-pointer border border-white/25 bg-[#08080F] px-3 py-2 text-xs text-white"
            >
              {RAM_CHOICES.map((gb) => (
                <option key={gb} value={gb}>
                  {gb} GB
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>
    </div>
  );
}
