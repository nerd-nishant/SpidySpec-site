import { Gauge, GitCompare, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { GameCard } from '../components/GameCard';
import { QuickPeekDrawer } from '../components/QuickPeekDrawer';
import { VerdictBadge } from '../components/VerdictBadge';
import { CPU_OPTIONS, DEFAULT_RIGS_PRESETS, GPU_OPTIONS } from '../data/hardwareTiers';
import { useCatalog } from '../context/CatalogContext';
import { useRig } from '../context/RigContext';
import { benchmarkGameForRig, type RigBenchmarkResult } from '../lib/compatibility/engine';
import { fastVerdict } from '../lib/compatibility/fastCatalog';
import type { GameIndexItem, UserRigProfile } from '../types/catalog';

const RAM_CHOICES = [4, 6, 8, 12, 16, 24, 32, 48, 64];
const STORAGE_CHOICES = [50, 100, 150, 250, 500, 1000, 2000];

const LAPTOP_CPUS = CPU_OPTIONS.filter((c) => Boolean(c.isMobile));
const DESKTOP_CPUS = CPU_OPTIONS.filter((c) => !c.isMobile);
const LAPTOP_GPUS = GPU_OPTIONS.filter((g) => Boolean(g.isMobile));
const DESKTOP_GPUS = GPU_OPTIONS.filter((g) => !g.isMobile);

interface DeviceCompareCardProps {
  title: string;
  accentClass: string;
  cardClass: string;
  selectedPresetId: string;
  presets: UserRigProfile[];
  rig: UserRigProfile;
  playableCount: number;
  onSelectPreset: (id: string) => void;
  onChangeRig: (next: UserRigProfile) => void;
}

function DeviceCompareCard({
  title,
  accentClass,
  cardClass,
  selectedPresetId,
  presets,
  rig,
  playableCount,
  onSelectPreset,
  onChangeRig,
}: DeviceCompareCardProps) {
  const ramChoices = RAM_CHOICES.includes(rig.ramGB)
    ? RAM_CHOICES
    : [...RAM_CHOICES, rig.ramGB].sort((a, b) => a - b);
  const storageChoices = STORAGE_CHOICES.includes(rig.storageFreeGB)
    ? STORAGE_CHOICES
    : [...STORAGE_CHOICES, rig.storageFreeGB].sort((a, b) => a - b);

  return (
    <div className={`${cardClass} p-5 space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`font-display text-sm font-extrabold italic uppercase ${accentClass}`}>
          {title}
        </span>
        <select
          value={selectedPresetId}
          onChange={(e) => onSelectPreset(e.target.value)}
          aria-label={`${title} preset or custom`}
          className="max-w-[230px] cursor-pointer border border-white/25 bg-[#08080F] px-2.5 py-1 text-xs text-white focus:border-[#00E5FF] focus:outline-none"
        >
          {presets.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
          <option value="__custom__">Custom Manual Specs</option>
        </select>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
        <label className="block space-y-1">
          <span className="text-[11px] font-bold text-slate-400 uppercase">Processor (CPU)</span>
          <select
            value={rig.cpuId}
            onChange={(e) => onChangeRig({ ...rig, cpuId: e.target.value })}
            className="w-full cursor-pointer border border-white/25 bg-[#08080F] px-2.5 py-1.5 text-xs text-white focus:border-[#00E5FF] focus:outline-none"
          >
            <optgroup label="Laptop / Mobile CPUs">
              {LAPTOP_CPUS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="Desktop CPUs">
              {DESKTOP_CPUS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </optgroup>
          </select>
        </label>

        <label className="block space-y-1">
          <span className="text-[11px] font-bold text-slate-400 uppercase">Graphics Card (GPU)</span>
          <select
            value={rig.gpuId}
            onChange={(e) => onChangeRig({ ...rig, gpuId: e.target.value })}
            className="w-full cursor-pointer border border-white/25 bg-[#08080F] px-2.5 py-1.5 text-xs text-white focus:border-[#00E5FF] focus:outline-none"
          >
            <optgroup label="Laptop / Integrated GPUs">
              {LAPTOP_GPUS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="Desktop GPUs">
              {DESKTOP_GPUS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </optgroup>
          </select>
        </label>

        <label className="block space-y-1">
          <span className="text-[11px] font-bold text-slate-400 uppercase">RAM</span>
          <select
            value={rig.ramGB}
            onChange={(e) => onChangeRig({ ...rig, ramGB: Number(e.target.value) })}
            className="w-full cursor-pointer border border-white/25 bg-[#08080F] px-2.5 py-1.5 text-xs text-white focus:border-[#00E5FF] focus:outline-none"
          >
            {ramChoices.map((gb) => (
              <option key={gb} value={gb}>
                {gb} GB
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1">
          <span className="text-[11px] font-bold text-slate-400 uppercase">Free Storage</span>
          <select
            value={rig.storageFreeGB}
            onChange={(e) => onChangeRig({ ...rig, storageFreeGB: Number(e.target.value) })}
            className="w-full cursor-pointer border border-white/25 bg-[#08080F] px-2.5 py-1.5 text-xs text-white focus:border-[#00E5FF] focus:outline-none"
          >
            {storageChoices.map((gb) => (
              <option key={gb} value={gb}>
                {gb} GB
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="border-t border-white/10 pt-2 font-display text-sm font-extrabold italic text-[#22E56D] uppercase">
        {playableCount.toLocaleString()} Playable Games
      </div>
    </div>
  );
}

function RigBenchmarkColumn({
  slotName,
  accentClass,
  barColor,
  rigName,
  bench,
  isWinner,
  fpsDeltaPct,
}: {
  slotName: string;
  accentClass: string;
  barColor: string;
  rigName: string;
  bench: RigBenchmarkResult;
  isWinner: boolean;
  fpsDeltaPct: number;
}) {
  const maxBar = 180;
  const rows: Array<[string, number]> = [
    ['1080p Low', bench.fpsLow1080p],
    ['1080p Medium', bench.fpsMed1080p],
    ['1080p High', bench.fpsHigh1080p],
  ];

  return (
    <div className="rounded-lg border border-white/20 bg-[#08080F] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className={`font-display text-xs font-extrabold italic uppercase ${accentClass}`}>
            {slotName} — {rigName}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <VerdictBadge verdict={bench.verdict} compact />
            <span className="text-[11px] font-semibold text-slate-300">{bench.specTierLabel}</span>
          </div>
        </div>
        <div className="text-right">
          <div className="font-mono-tabular text-2xl font-black text-white">
            ~{bench.targetFps} <span className="text-xs font-bold text-slate-400">FPS</span>
          </div>
          {isWinner && fpsDeltaPct > 0 && (
            <span className="inline-block rounded bg-[#22E56D]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#22E56D] uppercase">
              +{fpsDeltaPct}% Faster
            </span>
          )}
        </div>
      </div>

      <div className="space-y-1.5 text-[11px]">
        {rows.map(([label, fps]) => (
          <div key={label} className="space-y-0.5">
            <div className="flex justify-between text-slate-300">
              <span>{label}</span>
              <span className="font-mono-tabular font-bold text-white">{fps} FPS</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full ${barColor}`}
                style={{ width: `${Math.min(100, Math.round((fps / maxBar) * 100))}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2 text-[11px] text-slate-400">
        <span>
          Preset: <strong className="text-white">{bench.recommendedPreset}</strong>
        </span>
        <span>
          Score: <strong className="text-white">{bench.performanceScorePercent}%</strong> ·{' '}
          <strong className="text-[#FFD600]">{bench.bottleneckNote}</strong>
        </span>
      </div>
    </div>
  );
}

export function CompareRigsPage() {
  const { games, scoreMap } = useCatalog();
  const { rigs, activeRig } = useRig();

  const allChoices: UserRigProfile[] = useMemo(() => {
    const map = new Map<string, UserRigProfile>();
    for (const r of rigs) map.set(r.id, r);
    for (const p of DEFAULT_RIGS_PRESETS) if (!map.has(p.id)) map.set(p.id, p);
    return Array.from(map.values());
  }, [rigs]);

  const initialB = allChoices.find((r) => r.id !== activeRig.id) ?? allChoices[0];
  const [presetAId, setPresetAId] = useState<string>(activeRig.id);
  const [presetBId, setPresetBId] = useState<string>(initialB.id);
  const [rigA, setRigA] = useState<UserRigProfile>(() => ({ ...activeRig }));
  const [rigB, setRigB] = useState<UserRigProfile>(() => ({ ...initialB }));
  const [query, setQuery] = useState('');
  const [benchQuery, setBenchQuery] = useState('');
  const [benchGameId, setBenchGameId] = useState<string>('');
  const [peekGame, setPeekGame] = useState<GameIndexItem | null>(null);

  const handleSelectPresetA = (id: string) => {
    setPresetAId(id);
    const found = allChoices.find((r) => r.id === id);
    if (found) setRigA({ ...found });
  };

  const handleSelectPresetB = (id: string) => {
    setPresetBId(id);
    const found = allChoices.find((r) => r.id === id);
    if (found) setRigB({ ...found });
  };

  const benchGameOptions = useMemo(() => {
    const q = benchQuery.trim().toLowerCase();
    const list = q ? games.filter((g) => g.t.toLowerCase().includes(q)) : games;
    return list.slice(0, 60);
  }, [games, benchQuery]);

  const selectedBenchGame = useMemo(
    () =>
      games.find((g) => g.id === benchGameId) ??
      benchGameOptions[0] ??
      games[0] ??
      null,
    [games, benchGameId, benchGameOptions]
  );

  const benchmarkComparison = useMemo(() => {
    if (!selectedBenchGame) return null;
    const benchA = benchmarkGameForRig(selectedBenchGame, rigA);
    const benchB = benchmarkGameForRig(selectedBenchGame, rigB);
    const deltaAB =
      benchB.targetFps > 0 ? Math.round(((benchA.targetFps - benchB.targetFps) / benchB.targetFps) * 100) : 0;
    const deltaBA =
      benchA.targetFps > 0 ? Math.round(((benchB.targetFps - benchA.targetFps) / benchA.targetFps) * 100) : 0;
    return { benchA, benchB, deltaAB, deltaBA };
  }, [selectedBenchGame, rigA, rigB]);

  const stats = useMemo(() => {
    let aPlay = 0;
    let bPlay = 0;
    const bothPlayable: GameIndexItem[] = [];
    const q = query.trim().toLowerCase();

    for (const g of games) {
      const sc = scoreMap.get(g.id);
      const va = fastVerdict(sc, rigA);
      const vb = fastVerdict(sc, rigB);
      const aOk = va === 'OPTIMAL' || va === 'PLAYABLE';
      const bOk = vb === 'OPTIMAL' || vb === 'PLAYABLE';
      if (aOk) aPlay++;
      if (bOk) bPlay++;
      if (aOk && bOk && (!q || g.t.toLowerCase().includes(q))) {
        bothPlayable.push(g);
      }
    }
    return { aPlay, bPlay, bothPlayable };
  }, [games, scoreMap, rigA, rigB, query]);

  return (
    <div className="space-y-8">
      <section>
        <div className="inline-flex items-center gap-1.5 font-display text-xs font-extrabold italic tracking-wider text-[#00E5FF] uppercase">
          <GitCompare className="h-3.5 w-3.5" />
          Multi-Device &amp; Co-Op Finder
        </div>
        <h1 className="mt-1 font-display text-4xl sm:text-5xl font-black italic text-white uppercase sp-glitch-white">
          COMPARE DEVICES
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Pick presets or manually customize CPU, GPU, RAM &amp; storage, and benchmark estimated FPS on any game.
        </p>

        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
          <DeviceCompareCard
            title="Device A"
            accentClass="text-[#00E5FF]"
            cardClass="sp-min-card"
            selectedPresetId={presetAId}
            presets={allChoices}
            rig={rigA}
            playableCount={stats.aPlay}
            onSelectPreset={handleSelectPresetA}
            onChangeRig={(next) => {
              setPresetAId('__custom__');
              setRigA({ ...next, name: 'Custom Device A' });
            }}
          />

          <DeviceCompareCard
            title="Device B"
            accentClass="text-[#FF1EE6]"
            cardClass="sp-rec-card"
            selectedPresetId={presetBId}
            presets={allChoices}
            rig={rigB}
            playableCount={stats.bPlay}
            onSelectPreset={handleSelectPresetB}
            onChangeRig={(next) => {
              setPresetBId('__custom__');
              setRigB({ ...next, name: 'Custom Device B' });
            }}
          />
        </div>
      </section>

      {/* Head-to-Head Game Benchmark Section */}
      {selectedBenchGame && benchmarkComparison && (
        <section className="sp-panel p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 font-display text-xs font-extrabold italic tracking-wider text-[#FFD600] uppercase">
                <Gauge className="h-3.5 w-3.5" />
                Live Game Performance Benchmark
              </div>
              <h2 className="mt-0.5 font-display text-2xl font-black italic text-white uppercase">
                {selectedBenchGame.t}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-52">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={benchQuery}
                  onChange={(e) => setBenchQuery(e.target.value)}
                  placeholder="Search game to benchmark..."
                  className="w-full rounded border border-white/25 bg-[#08080F] py-1.5 pr-2.5 pl-8 text-xs text-white focus:border-[#00E5FF] focus:outline-none"
                />
              </div>
              <select
                value={selectedBenchGame.id}
                onChange={(e) => setBenchGameId(e.target.value)}
                aria-label="Select game for benchmark"
                className="max-w-[260px] cursor-pointer rounded border border-white/25 bg-[#08080F] px-2.5 py-1.5 text-xs text-white focus:border-[#00E5FF] focus:outline-none"
              >
                {benchGameOptions.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <RigBenchmarkColumn
              slotName="Device A"
              accentClass="text-[#00E5FF]"
              barColor="bg-[#00E5FF]"
              rigName={rigA.name}
              bench={benchmarkComparison.benchA}
              isWinner={benchmarkComparison.deltaAB > 0}
              fpsDeltaPct={benchmarkComparison.deltaAB}
            />
            <RigBenchmarkColumn
              slotName="Device B"
              accentClass="text-[#FF1EE6]"
              barColor="bg-[#FF1EE6]"
              rigName={rigB.name}
              bench={benchmarkComparison.benchB}
              isWinner={benchmarkComparison.deltaBA > 0}
              fpsDeltaPct={benchmarkComparison.deltaBA}
            />
          </div>
        </section>
      )}

      <section className="sp-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-black italic text-white uppercase">
            Games Both Can Run ({stats.bothPlayable.length.toLocaleString()})
          </h2>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter shared games..."
              className="w-full rounded border border-white/25 bg-[#08080F] py-1.5 pr-3 pl-8 text-xs text-white"
            />
          </div>
        </div>

        {stats.bothPlayable.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-white/15">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="border-b border-white/15 bg-[#08080F] text-[11px] font-bold text-slate-400 uppercase">
                <tr>
                  <th className="px-3 py-2.5">Game</th>
                  <th className="px-3 py-2.5">{rigA.name}</th>
                  <th className="px-3 py-2.5">{rigB.name}</th>
                  <th className="px-3 py-2.5 text-right">Benchmark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {stats.bothPlayable.slice(0, 8).map((g) => {
                  const bA = benchmarkGameForRig(g, rigA);
                  const bB = benchmarkGameForRig(g, rigB);
                  return (
                    <tr key={g.id} className="hover:bg-white/[0.02]">
                      <td className="px-3 py-2.5 font-semibold text-white">
                        <Link to={`/game/${g.id}`} className="hover:text-[#00E5FF]">
                          {g.t}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <VerdictBadge verdict={bA.verdict} compact />
                          <span className="font-mono-tabular text-slate-300">~{bA.targetFps} FPS</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <VerdictBadge verdict={bB.verdict} compact />
                          <span className="font-mono-tabular text-slate-300">~{bB.targetFps} FPS</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setBenchGameId(g.id)}
                          className="cursor-pointer rounded border border-[#00E5FF]/50 px-2.5 py-1 font-display text-[11px] font-bold italic text-[#00E5FF] uppercase hover:bg-[#00E5FF]/15"
                        >
                          Compare FPS
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.bothPlayable.slice(0, 12).map((g) => (
          <GameCard key={g.id} game={g} onQuickPeek={setPeekGame} />
        ))}
      </div>

      <QuickPeekDrawer game={peekGame} onClose={() => setPeekGame(null)} />
    </div>
  );
}
