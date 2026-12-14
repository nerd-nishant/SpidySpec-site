import { ArrowLeft, Check, Cpu, ExternalLink, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { GameCard } from '../components/GameCard';
import { QuickPeekDrawer } from '../components/QuickPeekDrawer';
import { SpiderRadarChart } from '../components/SpiderRadarChart';
import { SpiderWebCardOverlay } from '../components/SpiderWebCardOverlay';
import { ComponentStatusPill, VerdictBadge } from '../components/VerdictBadge';
import { useCatalog } from '../context/CatalogContext';
import { useRig } from '../context/RigContext';
import { evaluateCompatibility } from '../lib/compatibility/engine';
import { fastVerdict } from '../lib/compatibility/fastCatalog';
import type { GameDetail, GameIndexItem } from '../types/catalog';

export function GameDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { games, scoreMap, getGameDetail, loading: catalogLoading } = useCatalog();
  const { rigs, activeRig, hasConfiguredDevice, setActiveRigId, playlistIds, togglePlaylistGame } = useRig();

  const indexItem = useMemo(() => games.find((g) => g.id === slug) ?? null, [games, slug]);
  const [detail, setDetail] = useState<GameDetail | null>(null);
  const [peekGame, setPeekGame] = useState<GameIndexItem | null>(null);

  useEffect(() => {
    if (!indexItem) return;
    document.title = `${indexItem.t} System Requirements — SpidySpec | Can your PC run it?`;
    return () => {
      document.title = 'SpidySpec | Can your PC run it?';
    };
  }, [indexItem]);

  useEffect(() => {
    let cancelled = false;
    if (!indexItem) {
      setDetail(null);
      return;
    }
    getGameDetail(indexItem.id, indexItem.sh).then((res) => {
      if (!cancelled) setDetail(res);
    });
    return () => {
      cancelled = true;
    };
  }, [indexItem, getGameDetail]);

  const report = useMemo(() => {
    if (!indexItem) return null;
    return evaluateCompatibility(indexItem, activeRig);
  }, [indexItem, activeRig]);

  const similarPlayable = useMemo(() => {
    if (!indexItem) return [];
    const primaryGenre = indexItem.g[0];
    return games
      .filter((g) => {
        if (g.id === indexItem.id) return false;
        if (primaryGenre && !g.g.includes(primaryGenre)) return false;
        const v = fastVerdict(scoreMap.get(g.id), activeRig);
        return v === 'OPTIMAL' || v === 'PLAYABLE';
      })
      .slice(0, 3);
  }, [games, indexItem, scoreMap, activeRig]);

  if (catalogLoading) {
    return <div className="sp-panel h-72 animate-pulse" />;
  }

  if (!indexItem || !report) {
    return (
      <div className="sp-panel p-10 text-center">
        <h1 className="font-display text-3xl font-black italic text-white uppercase">
          Game Not Found
        </h1>
        <Link
          to="/"
          className="sp-btn-red mt-5 inline-flex items-center gap-2 px-5 py-2 font-display text-xs font-extrabold italic uppercase"
        >
          <ArrowLeft className="h-4 w-4" />
          All Games
        </Link>
      </div>
    );
  }

  const inPlaylist = playlistIds.includes(indexItem.id);
  const minBlock = detail?.requirements.minimum;
  const recBlock = detail?.requirements.recommended;

  const minRows = [
    { label: 'PROCESSOR', val: minBlock?.cpu ?? indexItem.min?.cpu ?? 'Not specified', status: report.components.cpu.status },
    { label: 'GRAPHICS', val: minBlock?.gpu ?? indexItem.min?.gpu ?? 'Not specified', status: report.components.gpu.status },
    {
      label: 'MEMORY',
      val: minBlock?.ram ?? (indexItem.min?.ram !== undefined ? `${indexItem.min.ram} GB RAM` : 'Not specified'),
      status: report.components.ram.status,
    },
    {
      label: 'STORAGE',
      val: minBlock?.storage ?? (indexItem.min?.sto !== undefined ? `${indexItem.min.sto} GB` : 'Not specified'),
      status: report.components.storage.status,
    },
    { label: 'OS', val: minBlock?.os ?? indexItem.min?.os ?? 'Not specified', status: report.components.os.status },
  ];

  const recRows = [
    {
      label: 'PROCESSOR',
      val: recBlock?.cpu ?? indexItem.rec?.cpu ?? 'Not specified',
      status: report.components.cpu.recStatus ?? 'UNKNOWN',
    },
    {
      label: 'GRAPHICS',
      val: recBlock?.gpu ?? indexItem.rec?.gpu ?? 'Not specified',
      status: report.components.gpu.recStatus ?? 'UNKNOWN',
    },
    {
      label: 'MEMORY',
      val: recBlock?.ram ?? (indexItem.rec?.ram !== undefined ? `${indexItem.rec.ram} GB RAM` : 'Not specified'),
      status: report.components.ram.recStatus ?? 'UNKNOWN',
    },
    {
      label: 'STORAGE',
      val: recBlock?.storage ?? (indexItem.rec?.sto !== undefined ? `${indexItem.rec.sto} GB` : 'Not specified'),
      status: report.components.storage.recStatus ?? 'UNKNOWN',
    },
    {
      label: 'OS',
      val: recBlock?.os ?? indexItem.rec?.os ?? 'Not specified',
      status: report.components.os.recStatus ?? 'UNKNOWN',
    },
  ];

  const steamUrl =
    detail?.officialUrl?.includes('steampowered.com')
      ? detail.officialUrl
      : indexItem.aid
        ? `https://store.steampowered.com/app/${indexItem.aid}/`
        : `https://store.steampowered.com/search/?term=${encodeURIComponent(indexItem.t)}`;
  const gamedriveUrl = `https://www.gamedrive.org/search/${encodeURIComponent(indexItem.t)}`;
  const ankerUrl = `https://www.ankergames.net/search/${encodeURIComponent(indexItem.t)}`;

  return (
    <div className="space-y-8">
      {/* Header matching Reference Screenshot 2 */}
      <div>
        <div className="font-display text-xs font-extrabold italic tracking-wider text-[#00E5FF] uppercase">
          {(indexItem.g[0] ?? 'PC').toUpperCase()}
          {indexItem.y ? ` • ${indexItem.y}` : ''}
        </div>

        <h1 className="mt-1 font-display text-4xl sm:text-5xl lg:text-6xl font-black italic tracking-tight text-white uppercase sp-glitch-white">
          {indexItem.t}
        </h1>

        <div className="mt-2 flex flex-wrap items-center gap-4">
          {!hasConfiguredDevice ? (
            <Link
              to="/my-rig"
              className="text-sm font-medium text-[#FF2242] underline decoration-[#FF2242] underline-offset-4 hover:text-[#ff526c]"
            >
              Set up your device to see if it can run this →
            </Link>
          ) : (
            <>
              <VerdictBadge verdict={report.verdict} />
              <span className="text-xs text-slate-300">{report.estimatedFpsHint}</span>
              <Link
                to="/my-rig"
                className="text-xs font-medium text-[#00E5FF] underline underline-offset-4 hover:text-white"
              >
                Change device specs →
              </Link>
            </>
          )}
        </div>
      </div>

      {/* Side-by-Side MINIMUM & RECOMMENDED Cards with Spider-Web Hover */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {[
          {
            title: 'MINIMUM',
            cardClass: 'sp-min-card relative overflow-hidden p-6',
            accent: 'cyan' as const,
            rows: minRows,
          },
          {
            title: 'RECOMMENDED',
            cardClass: 'sp-rec-card relative overflow-hidden p-6',
            accent: 'magenta' as const,
            rows: recRows,
          },
        ].map((panel) => (
          <div key={panel.title} className={panel.cardClass}>
            <SpiderWebCardOverlay accent={panel.accent} topCorner="right" />
            <h2 className="relative z-10 font-display text-2xl font-black italic tracking-wide text-white uppercase">
              {panel.title}
            </h2>
            <div className="relative z-10 mt-4 divide-y divide-white/10">
              {panel.rows.map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-4 py-3 text-xs">
                  <div className="flex items-baseline gap-5 min-w-0">
                    <span className="w-20 shrink-0 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      {row.label}
                    </span>
                    <span className="font-medium text-white break-words">{row.val}</span>
                  </div>
                  {hasConfiguredDevice ? (
                    <ComponentStatusPill status={row.status} />
                  ) : (
                    <Link
                      to="/my-rig"
                      title="Set up your PC to grade this spec"
                      className="inline-flex shrink-0 items-center whitespace-nowrap rounded border border-white/15 bg-white/[0.04] px-2 py-0.5 font-display text-[10px] font-bold italic tracking-wider text-slate-400 uppercase transition-colors hover:border-[#00E5FF] hover:text-[#00E5FF]"
                    >
                      Check PC
                    </Link>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>

      {/* Integrated Features: Spider-Sense Diagnostic, Official Store Links & Overview */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="sp-panel relative overflow-hidden p-6 lg:col-span-7 space-y-4">
          <SpiderWebCardOverlay accent="cyan" topCorner="right" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-xl font-extrabold italic text-white uppercase">
              Official Overview &amp; Actions
            </h3>
            <span className="border border-white/20 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">
              Source: {indexItem.s.join(' + ')}
            </span>
          </div>

          {indexItem.c && (
            <div className="aspect-[460/215] w-full overflow-hidden border border-white/15 bg-[#08080F]">
              <img
                src={indexItem.c}
                alt={indexItem.t}
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain"
              />
            </div>
          )}

          <p className="text-sm leading-relaxed text-slate-300">
            {detail?.description ?? `Official hardware compatibility profile for ${indexItem.t}.`}
          </p>

          {(minBlock?.notes || recBlock?.notes) && (
            <p className="border-t border-white/10 pt-3 text-xs text-slate-400">
              <strong className="text-slate-200">Notes:</strong> {recBlock?.notes || minBlock?.notes}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3.5 pt-2">
            <button
              type="button"
              onClick={() => togglePlaylistGame(indexItem.id, indexItem.t)}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-5 py-3 font-display text-sm sm:text-base font-extrabold italic uppercase ${inPlaylist
                ? 'border-[#22E56D] bg-[#22E56D]/15 text-[#22E56D]'
                : 'border-white/30 bg-[#08080F] text-white hover:border-[#FFD600]'
                }`}
            >
              {inPlaylist ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {inPlaylist ? 'In Storage Queue' : 'Add to Storage Queue'}
            </button>

            {detail?.officialUrl && !detail.officialUrl.includes('steampowered.com') && (
              <a
                href={detail.officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-[#FF2242]/70 bg-[#FF2242]/15 px-5 py-3 font-display text-sm sm:text-base font-extrabold italic text-white uppercase hover:bg-[#FF2242]/30"
              >
                {detail.officialUrl.includes('systemrequirementslab.com') ? 'CYRI Specs' : 'Official Site'}
                <ExternalLink className="h-4 w-4" />
              </a>
            )}

            <a
              href={steamUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-[#00E5FF]/60 bg-[#00E5FF]/10 px-5 py-3 font-display text-sm sm:text-base font-extrabold italic text-[#00E5FF] uppercase hover:bg-[#00E5FF]/20"
            >
              Steam Store
              <ExternalLink className="h-4 w-4" />
            </a>

            <a
              href={gamedriveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-[#08080F] px-5 py-3 font-display text-sm sm:text-base font-extrabold italic text-white uppercase hover:border-[#00E5FF] hover:text-[#00E5FF]"
            >
              GameDrive
              <ExternalLink className="h-4 w-4" />
            </a>

            <a
              href={ankerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-[#08080F] px-5 py-3 font-display text-sm sm:text-base font-extrabold italic text-white uppercase hover:border-[#FF1EE6] hover:text-[#FF1EE6]"
            >
              AnkerGames
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>

        <div className="sp-panel relative overflow-hidden p-6 lg:col-span-5 flex flex-col justify-between space-y-4">
          <SpiderWebCardOverlay accent="magenta" topCorner="right" />
          <div className="relative z-10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-xl font-extrabold italic text-[#00E5FF] uppercase">
                Spider-Sense Radar
              </h3>
              <select
                value={activeRig.id}
                onChange={(e) => setActiveRigId(e.target.value)}
                aria-label="Test different device"
                className="max-w-[175px] cursor-pointer border border-white/25 bg-[#08080F] px-2 py-1 text-xs text-white"
              >
                {rigs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>

            {report.bottleneck && (
              <div className="border border-[#FFD600]/40 bg-[#FFD600]/10 px-3 py-2 text-xs text-[#FFD600]">
                {report.bottleneck}
              </div>
            )}

            <SpiderRadarChart components={report.components} verdict={report.verdict} size={245} />
          </div>

          <Link
            to="/my-rig"
            className="inline-flex items-center justify-center gap-1.5 border border-white/25 bg-[#08080F] py-2 font-display text-xs font-bold italic text-white uppercase hover:border-[#FF2242]"
          >
            <Cpu className="h-3.5 w-3.5" />
            Run Upgrade "What-If" Simulator
          </Link>
        </div>
      </section>

      {similarPlayable.length > 0 && (
        <section className="space-y-4">
          <h3 className="font-display text-2xl font-black italic text-white uppercase sp-glitch-white">
            Similar Games Your Rig Can Run
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {similarPlayable.map((g) => (
              <GameCard key={g.id} game={g} onQuickPeek={setPeekGame} />
            ))}
          </div>
        </section>
      )}

      <QuickPeekDrawer game={peekGame} onClose={() => setPeekGame(null)} />
    </div>
  );
}
