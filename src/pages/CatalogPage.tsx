import { ArrowRight, ChevronLeft, ChevronRight, Download, RotateCcw, Sparkles, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { GameCard } from '../components/GameCard';
import { QuickPeekDrawer } from '../components/QuickPeekDrawer';
import { CPU_MAP, GPU_MAP } from '../data/hardwareTiers';
import { useCatalog } from '../context/CatalogContext';
import { useRig } from '../context/RigContext';
import {
  applyDetectedSpecsToRig,
  detectPcWithExe,
  getEffectiveHardwareSummary,
  type BrowserHardwareHints,
} from '../lib/compatibility/browserDetect';
import { fastVerdict } from '../lib/compatibility/fastCatalog';
import type { GameIndexItem, OverallVerdict } from '../types/catalog';

const PAGE_SIZE = 30;

type CompatFilter = 'ALL' | 'CAN_RUN' | 'OPTIMAL' | 'PLAYABLE' | 'BELOW_SPEC';
type SortMode = 'popular' | 'newest' | 'compatible' | 'az' | 'lightest';

const VERDICT_ORDER: Record<OverallVerdict, number> = {
  OPTIMAL: 0,
  PLAYABLE: 1,
  BORDERLINE: 2,
  BELOW_SPEC: 3,
  NO_SPECS: 4,
};

const CORE_GENRE_CHIPS = [
  'ACTION',
  'ADVENTURE',
  'HORROR',
  'INDIE',
  'RPG',
  'RACING',
  'SANDBOX',
  'SHOOTER',
  'SPORTS',
  'STRATEGY',
  'SIMULATION',
];

export function CatalogPage() {
  const { games, scoreMap, loading, error } = useCatalog();
  const { activeRig, hasConfiguredDevice, clearConfiguredDevice, updateRig, triggerToast } = useRig();

  const [queryInput, setQueryInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [compatFilter, setCompatFilter] = useState<CompatFilter>('ALL');
  const [genreFilter, setGenreFilter] = useState<string>('ALL');
  const [maxStorageGB, setMaxStorageGB] = useState<number>(0);
  const [sortMode, setSortMode] = useState<SortMode>('popular');
  const [page, setPage] = useState<number>(1);
  const [peekGame, setPeekGame] = useState<GameIndexItem | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [showExePrompt, setShowExePrompt] = useState(false);
  const [lastHints, setLastHints] = useState<BrowserHardwareHints | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQuery(queryInput.trim().toLowerCase());
      setPage(1);
    }, 120);
    return () => window.clearTimeout(t);
  }, [queryInput]);

  const runExeDetect = useCallback(
    async (silent: boolean) => {
      if (!silent) setDetecting(true);
      try {
        const hints = await detectPcWithExe();
        if (!hints) {
          if (!silent) {
            setShowExePrompt(true);
            triggerToast(
              'RUN DETECTOR',
              'Download & run SpidySpec-Detector.exe to detect exact CPU, GPU, RAM & Storage.'
            );
          }
          return;
        }
        const merged = applyDetectedSpecsToRig(activeRig, hints);
        setLastHints(hints);
        setShowExePrompt(false);
        updateRig(merged);

        if (!silent) {
          triggerToast(
            'DETECTED',
            `${hints.cleanCpuName ?? CPU_MAP.get(merged.cpuId)?.label} • ${
              hints.cleanGpuName ?? GPU_MAP.get(merged.gpuId)?.label
            } • ${merged.ramGB} GB • ${merged.storageFreeGB} GB Free`
          );
        }
      } finally {
        if (!silent) setDetecting(false);
      }
    },
    [activeRig, triggerToast, updateRig]
  );

  // Automatically detect when user returns to browser after launching SpidySpec-Detector.exe
  useEffect(() => {
    if (!showExePrompt) return;
    const onFocus = () => {
      void runExeDetect(false);
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [showExePrompt, runExeDetect]);

  const { verdictById, rigSummary } = useMemo(() => {
    const map = new Map<string, OverallVerdict>();
    let optimal = 0;
    let playable = 0;
    let cantRun = 0;

    for (const g of games) {
      const v = fastVerdict(scoreMap.get(g.id), activeRig);
      map.set(g.id, v);
      if (v === 'OPTIMAL') optimal++;
      else if (v === 'PLAYABLE' || v === 'BORDERLINE') playable++;
      else if (v === 'BELOW_SPEC') cantRun++;
    }
    return {
      verdictById: map,
      rigSummary: { optimal, playable, cantRun },
    };
  }, [games, scoreMap, activeRig]);

  const availableGenres = useMemo(() => {
    const present = new Set<string>();
    for (const g of games) {
      for (const gen of g.g) present.add(gen.toUpperCase());
    }
    const ordered = CORE_GENRE_CHIPS.filter((g) => present.has(g));
    return ordered.length > 0 ? ordered : CORE_GENRE_CHIPS.slice(0, 9);
  }, [games]);

  const filteredGames = useMemo(() => {
    const list = games.filter((g) => {
      if (debouncedQuery && !g.t.toLowerCase().includes(debouncedQuery)) return false;
      if (genreFilter !== 'ALL' && !g.g.some((x) => x.toUpperCase() === genreFilter)) return false;
      if (maxStorageGB > 0) {
        const sto = g.min?.sto ?? g.rec?.sto;
        if (sto === undefined || sto > maxStorageGB) return false;
      }
      if (hasConfiguredDevice && compatFilter !== 'ALL') {
        const v = verdictById.get(g.id) ?? 'NO_SPECS';
        if (compatFilter === 'CAN_RUN' && v !== 'OPTIMAL' && v !== 'PLAYABLE' && v !== 'BORDERLINE') return false;
        if (compatFilter === 'OPTIMAL' && v !== 'OPTIMAL') return false;
        if (compatFilter === 'PLAYABLE' && v !== 'PLAYABLE' && v !== 'BORDERLINE') return false;
        if (compatFilter === 'BELOW_SPEC' && v !== 'BELOW_SPEC') return false;
      }
      return true;
    });

    if (sortMode === 'newest') {
      list.sort((a, b) => (b.y ?? 0) - (a.y ?? 0));
    } else if (sortMode === 'az') {
      list.sort((a, b) => a.t.localeCompare(b.t));
    } else if (hasConfiguredDevice && sortMode === 'compatible') {
      list.sort((a, b) => {
        const va = VERDICT_ORDER[verdictById.get(a.id) ?? 'NO_SPECS'];
        const vb = VERDICT_ORDER[verdictById.get(b.id) ?? 'NO_SPECS'];
        return va - vb;
      });
    } else if (sortMode === 'lightest') {
      list.sort((a, b) => (a.min?.sto ?? a.rec?.sto ?? 99999) - (b.min?.sto ?? b.rec?.sto ?? 99999));
    }
    return list;
  }, [games, debouncedQuery, genreFilter, maxStorageGB, compatFilter, sortMode, verdictById]);

  const totalPages = Math.max(1, Math.ceil(filteredGames.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleGames = useMemo(
    () => filteredGames.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredGames, safePage]
  );

  const resetFilters = () => {
    setQueryInput('');
    setDebouncedQuery('');
    setCompatFilter('ALL');
    setGenreFilter('ALL');
    setMaxStorageGB(0);
    setSortMode('popular');
    setPage(1);
  };

  const hwSummary = getEffectiveHardwareSummary(activeRig, lastHints);
  const shortGpuDisplay = hwSummary.gpuLabel
    .replace('NVIDIA GeForce ', '')
    .replace('AMD Radeon ', '');

  return (
    <div className="space-y-8">
      {/* Clean Hero Matching Reference Screenshot 4 */}
      <section className="pt-2 pb-1">
        <p className="font-display text-xs sm:text-sm font-bold italic tracking-wider text-[#00E5FF] uppercase">
          ANYONE CAN WEAR THE MASK. NOT EVERY PC CAN RUN THE GAME.
        </p>

        <h1 className="mt-2 font-display text-5xl sm:text-6xl lg:text-7xl font-black italic leading-[0.92] tracking-tight uppercase">
          <span className="block text-white sp-glitch-white">CAN YOUR RIG</span>
          <span className="block sp-glitch-red">RUN IT?</span>
        </h1>

        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Link
            to="/my-rig"
            className="sp-btn-red inline-flex items-center gap-2 px-6 py-2.5 font-display text-sm font-extrabold italic tracking-wider uppercase"
          >
            SET UP MY DEVICE
            <ArrowRight className="h-4 w-4" />
          </Link>

          <button
            type="button"
            disabled={detecting}
            onClick={() => void runExeDetect(false)}
            className="inline-flex cursor-pointer items-center gap-1.5 border border-white/25 bg-[#0E0F1A] px-4 py-2.5 font-display text-xs font-bold italic tracking-wider text-slate-200 uppercase hover:border-[#00E5FF] hover:text-[#00E5FF] disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#FFD600]" />
            {detecting ? 'Detecting...' : 'Detect My PC'}
          </button>

          {hasConfiguredDevice && (
            <div className="flex flex-wrap items-center gap-3 text-xs font-display font-extrabold italic uppercase">
              <span className="text-slate-400">
                Your PC:{' '}
                <span className="text-white">
                  {hwSummary.cpuLabel} • {shortGpuDisplay} • {hwSummary.ramGB} GB • {hwSummary.storageFreeGB} GB Free
                </span>
              </span>
              <span className="text-[#22E56D]">{rigSummary.optimal} RUN GREAT</span>
              <span className="text-[#FFD600]">{rigSummary.playable} RUN LOW</span>
              <button
                type="button"
                title="Clear device specs"
                onClick={() => {
                  clearConfiguredDevice();
                  setLastHints(null);
                  setCompatFilter('ALL');
                  if (sortMode === 'compatible') setSortMode('popular');
                }}
                className="inline-flex cursor-pointer items-center gap-1 border border-white/20 px-2 py-0.5 text-[10px] text-slate-400 hover:border-[#FF2242] hover:text-white"
              >
                <X className="h-3 w-3" />
                Clear
              </button>
            </div>
          )}
        </div>

        {showExePrompt && (
          <div className="mt-4 sp-rec-card px-4 py-3 text-xs text-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="font-display text-sm font-extrabold italic text-[#00E5FF] uppercase">
                Run SpidySpec-Detector.exe
              </span>
              <span className="ml-2 text-slate-300">
                Download &amp; double-click <code className="text-white">SpidySpec-Detector.exe</code> on Windows to
                detect exact CPU, GPU, RAM &amp; Storage — then click <strong>Detect My PC</strong>.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/SpidySpec-Detector.exe"
                download="SpidySpec-Detector.exe"
                className="inline-flex items-center gap-1.5 border border-[#00E5FF] bg-[#00E5FF]/15 px-3 py-1.5 font-display text-xs font-extrabold italic text-[#00E5FF] uppercase hover:bg-[#00E5FF]/25"
              >
                <Download className="h-3.5 w-3.5" />
                Download SpidySpec-Detector.exe
              </a>
              <button
                type="button"
                disabled={detecting}
                onClick={() => void runExeDetect(false)}
                className="cursor-pointer border border-[#22E56D] bg-[#22E56D]/10 px-3 py-1.5 font-display text-xs font-extrabold italic text-[#22E56D] uppercase hover:bg-[#22E56D]/20 disabled:opacity-60"
              >
                {detecting ? 'Connecting...' : 'Retry Scan'}
              </button>
            </div>
          </div>
        )}

        {lastHints && !showExePrompt && (
          <div className="mt-4 border border-white/20 bg-[#0E0F1A] px-4 py-2.5 text-xs text-slate-300 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-bold text-[#22E56D] uppercase">{lastHints.detectionSource}:</span>
            <span>
              <span className="text-slate-400">CPU:</span>{' '}
              <strong className="text-white">{hwSummary.cpuLabel}</strong>
            </span>
            <span>
              <span className="text-slate-400">GPU:</span>{' '}
              <strong className="text-white">{hwSummary.gpuLabel}</strong>
            </span>
            <span>
              <span className="text-slate-400">RAM:</span>{' '}
              <strong className="text-white">{hwSummary.ramGB} GB</strong>
            </span>
            <span>
              <span className="text-slate-400">Storage:</span>{' '}
              <strong className="text-white">
                {hwSummary.storageFreeGB} GB Free
                {lastHints.totalStorageGB ? ` / ${lastHints.totalStorageGB} GB` : ''}
                {` (${hwSummary.hasSSD ? 'SSD/NVMe' : 'HDD'})`}
              </strong>
            </span>
            <span>{lastHints.osHint}</span>
          </div>
        )}
      </section>

      {/* Search + Genre Chips Row Matching Reference Screenshots 1 & 4 */}
      <section className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
          <input
            type="search"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder="Search games..."
            className="w-full lg:w-72 shrink-0 border border-white/30 bg-[#0E0F1A] px-4 py-2 text-sm text-white placeholder-slate-400 focus:border-[#00E5FF] focus:outline-none"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setGenreFilter('ALL');
                setPage(1);
              }}
              className={`cursor-pointer border px-3 py-1.5 font-display text-xs font-extrabold italic tracking-wider uppercase transition-colors ${
                genreFilter === 'ALL'
                  ? 'border-[#FFD600] bg-[#FFD600] text-[#08080F]'
                  : 'border-white/30 bg-[#0E0F1A] text-white hover:border-[#00E5FF]'
              }`}
            >
              ALL
            </button>
            {availableGenres.map((genre) => (
              <button
                key={genre}
                type="button"
                onClick={() => {
                  setGenreFilter(genre);
                  setPage(1);
                }}
                className={`cursor-pointer border px-3 py-1.5 font-display text-xs font-extrabold italic tracking-wider uppercase transition-colors ${
                  genreFilter === genre
                    ? 'border-[#FFD600] bg-[#FFD600] text-[#08080F]'
                    : 'border-white/30 bg-[#0E0F1A] text-white hover:border-[#00E5FF]'
                }`}
              >
                {genre}
              </button>
            ))}
          </div>
        </div>

        {/* Sleek Single-Line Compatibility & Sort Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {hasConfiguredDevice && (
              <select
                value={compatFilter}
                onChange={(e) => {
                  setCompatFilter(e.target.value as CompatFilter);
                  setPage(1);
                }}
                aria-label="Filter by compatibility"
                className="cursor-pointer border border-white/25 bg-[#0E0F1A] px-2.5 py-1.5 text-xs text-slate-200 focus:border-[#00E5FF] focus:outline-none"
              >
                <option value="ALL">Compatibility: All Games</option>
                <option value="CAN_RUN">Can Run (Great + Low)</option>
                <option value="OPTIMAL">Runs Great Only</option>
                <option value="PLAYABLE">Runs (Low) Only</option>
                <option value="BELOW_SPEC">Can't Run</option>
              </select>
            )}

            <select
              value={maxStorageGB}
              onChange={(e) => {
                setMaxStorageGB(Number(e.target.value));
                setPage(1);
              }}
              aria-label="Filter by disk space"
              className="cursor-pointer border border-white/25 bg-[#0E0F1A] px-2.5 py-1.5 text-xs text-slate-200 focus:border-[#00E5FF] focus:outline-none"
            >
              <option value={0}>Any Disk Space</option>
              <option value={10}>≤ 10 GB</option>
              <option value={30}>≤ 30 GB</option>
              <option value={75}>≤ 75 GB</option>
              <option value={120}>≤ 120 GB</option>
            </select>

            <select
              value={sortMode}
              onChange={(e) => {
                setSortMode(e.target.value as SortMode);
                setPage(1);
              }}
              aria-label="Sort games"
              className="cursor-pointer border border-white/25 bg-[#0E0F1A] px-2.5 py-1.5 text-xs text-slate-200 focus:border-[#00E5FF] focus:outline-none"
            >
              <option value="popular">Sort: Featured &amp; Popular</option>
              <option value="newest">Sort: Release Year</option>
              <option value="compatible">Sort: Best Rig Match</option>
              <option value="az">Sort: A–Z</option>
              <option value="lightest">Sort: Smallest Disk</option>
            </select>
          </div>

          <div className="flex items-center gap-3 text-slate-400">
            <span className="font-mono-tabular">
              {filteredGames.length.toLocaleString()} official games
            </span>
            {(queryInput || genreFilter !== 'ALL' || compatFilter !== 'ALL' || maxStorageGB > 0) && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex cursor-pointer items-center gap-1 text-slate-300 hover:text-[#00E5FF]"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 3-Column Minimalist Game Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 9 }).map((_, idx) => (
            <div key={idx} className="sp-card h-36 animate-pulse" />
          ))}
        </div>
      ) : error ? (
        <div className="sp-panel p-8 text-center">
          <p className="font-display text-xl font-bold italic text-[#FF2242] uppercase">{error}</p>
        </div>
      ) : visibleGames.length === 0 ? (
        <div className="sp-panel p-10 text-center">
          <h2 className="font-display text-2xl font-extrabold italic text-white uppercase">
            No Matching Games Found
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Clear a filter or try another search term.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="sp-btn-red mt-4 cursor-pointer px-5 py-2 font-display text-xs font-extrabold italic uppercase"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleGames.map((game) => (
              <GameCard key={game.id} game={game} onQuickPeek={setPeekGame} />
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/15 pt-5">
              <div className="font-mono-tabular text-xs text-slate-400">
                Page <strong className="text-white">{safePage}</strong> of{' '}
                <strong className="text-white">{totalPages}</strong>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => {
                    setPage((p) => Math.max(1, p - 1));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 border border-white/25 bg-[#0E0F1A] px-3 py-1.5 font-display text-xs font-bold italic uppercase text-white disabled:cursor-not-allowed disabled:opacity-40 hover:border-[#00E5FF]"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => {
                    setPage((p) => Math.min(totalPages, p + 1));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 border border-white/25 bg-[#0E0F1A] px-3 py-1.5 font-display text-xs font-bold italic uppercase text-white disabled:cursor-not-allowed disabled:opacity-40 hover:border-[#00E5FF]"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <QuickPeekDrawer game={peekGame} onClose={() => setPeekGame(null)} />
    </div>
  );
}
