import { AlertTriangle, CheckCircle2, HardDrive, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { VerdictBadge } from '../components/VerdictBadge';
import { useCatalog } from '../context/CatalogContext';
import { useRig } from '../context/RigContext';
import { fastVerdict } from '../lib/compatibility/fastCatalog';

export function PlaylistPage() {
  const { games, scoreMap } = useCatalog();
  const { activeRig, hasConfiguredDevice, playlistIds, togglePlaylistGame, clearPlaylist } = useRig();

  const queuedGames = useMemo(() => {
    const map = new Map(games.map((g) => [g.id, g]));
    return playlistIds.map((id) => map.get(id)).filter((g): g is NonNullable<typeof g> => Boolean(g));
  }, [games, playlistIds]);

  const storageSummary = useMemo(() => {
    let totalGB = 0;
    let unknownCount = 0;
    for (const g of queuedGames) {
      const sto = g.min?.sto ?? g.rec?.sto;
      if (sto !== undefined) totalGB += sto;
      else unknownCount++;
    }
    const rounded = Math.round(totalGB * 10) / 10;
    const diff = Math.round((activeRig.storageFreeGB - rounded) * 10) / 10;
    return { totalGB: rounded, unknownCount, diff, fits: diff >= 0 };
  }, [queuedGames, activeRig.storageFreeGB]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 font-display text-xs font-extrabold italic tracking-wider text-[#00E5FF] uppercase">
            <HardDrive className="h-3.5 w-3.5" />
            Disk Space Budgeter
          </div>
          <h1 className="mt-1 font-display text-4xl sm:text-5xl font-black italic text-white uppercase sp-glitch-white">
            STORAGE QUEUE ({queuedGames.length})
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Sum required disk space across games you plan to install and compare against your free drive space.
          </p>
        </div>

        {queuedGames.length > 0 && (
          <button
            type="button"
            onClick={clearPlaylist}
            className="inline-flex cursor-pointer items-center gap-1.5 border border-[#FF2242]/50 bg-[#FF2242]/15 px-3 py-1.5 font-display text-xs font-bold italic text-[#FF5E75] uppercase"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Queue
          </button>
        )}
      </div>

      <section className="sp-min-card grid grid-cols-1 gap-4 sm:grid-cols-3 p-5">
        <div>
          <div className="text-xs text-slate-400 uppercase">Combined Space Needed</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#00E5FF]">
            {storageSummary.totalGB} GB
          </div>
          {storageSummary.unknownCount > 0 && (
            <div className="text-[11px] text-slate-500">
              +{storageSummary.unknownCount} game(s) without listed disk size
            </div>
          )}
        </div>
        <div>
          <div className="text-xs text-slate-400 uppercase">Device Free Space</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-white">
            {activeRig.storageFreeGB} GB
          </div>
          <div className="text-[11px] text-slate-400">{activeRig.hasSSD ? 'SSD' : 'HDD'}</div>
        </div>
        <div className="flex items-center">
          {queuedGames.length === 0 ? (
            <span className="text-xs text-slate-400">Add games from the catalog to calculate space.</span>
          ) : storageSummary.fits ? (
            <div className="inline-flex items-center gap-2 border border-[#22E56D]/50 bg-[#22E56D]/10 px-3 py-2 text-xs font-bold text-[#22E56D]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Fits cleanly! {storageSummary.diff} GB left
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 border border-[#FF2242]/50 bg-[#FF2242]/15 px-3 py-2 text-xs font-bold text-[#FF5E75]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Need {Math.abs(storageSummary.diff)} GB more
            </div>
          )}
        </div>
      </section>

      {queuedGames.length === 0 ? (
        <div className="sp-panel p-10 text-center">
          <p className="text-sm text-slate-300">Your storage queue is empty.</p>
          <Link
            to="/"
            className="sp-btn-red mt-4 inline-block px-5 py-2 font-display text-xs font-extrabold italic uppercase"
          >
            Browse Games
          </Link>
        </div>
      ) : (
        <div className="space-y-2.5">
          {queuedGames.map((g) => {
            const verdict = fastVerdict(scoreMap.get(g.id), activeRig);
            const sto = g.min?.sto ?? g.rec?.sto;
            return (
              <div
                key={g.id}
                className="flex flex-wrap items-center justify-between gap-4 border border-white/20 bg-[#0E0F1A] px-4 py-3"
              >
                <div className="flex items-center gap-4 min-w-0">
                  {g.c && (
                    <img
                      src={g.c}
                      alt={g.t}
                      referrerPolicy="no-referrer"
                      className="aspect-[460/215] h-14 w-auto shrink-0 border border-white/20 bg-[#08080F] object-contain"
                    />
                  )}
                  <div className="min-w-0">
                    <Link
                      to={`/game/${g.id}`}
                      className="font-display text-lg font-extrabold italic text-white hover:text-[#00E5FF] uppercase block truncate"
                    >
                      {g.t}
                    </Link>
                    <div className="mt-1 flex items-center gap-3">
                      {hasConfiguredDevice && <VerdictBadge verdict={verdict} compact />}
                      <span className="font-mono-tabular text-xs text-slate-400">
                        Disk: {sto !== undefined ? `${sto} GB` : 'Not specified'}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    to={`/game/${g.id}`}
                    className="border border-white/25 px-3 py-1 text-xs font-semibold text-white hover:border-[#00E5FF]"
                  >
                    Specs
                  </Link>
                  <button
                    type="button"
                    onClick={() => togglePlaylistGame(g.id, g.t)}
                    className="cursor-pointer border border-[#FF2242]/50 p-1.5 text-[#FF5E75] hover:bg-[#FF2242]/15"
                    title="Remove from queue"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
