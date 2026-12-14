import { Check, Eye, Plus } from 'lucide-react';
import { memo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCatalog } from '../context/CatalogContext';
import { useRig } from '../context/RigContext';
import { fastVerdict } from '../lib/compatibility/fastCatalog';
import type { GameIndexItem } from '../types/catalog';
import { SpiderWebCardOverlay } from './SpiderWebCardOverlay';
import { VerdictBadge } from './VerdictBadge';

interface GameCardProps {
  game: GameIndexItem;
  onQuickPeek: (game: GameIndexItem) => void;
}

export const GameCard = memo(function GameCard({ game, onQuickPeek }: GameCardProps) {
  const { scoreMap, prefetchShard } = useCatalog();
  const { activeRig, hasConfiguredDevice, playlistIds, togglePlaylistGame } = useRig();
  const [imgFailed, setImgFailed] = useState(false);

  const verdict = fastVerdict(scoreMap.get(game.id), activeRig);
  const inPlaylist = playlistIds.includes(game.id);
  const primaryGenre = (game.g[0] ?? 'PC').toUpperCase();
  const gpuText = game.min?.gpu ?? game.rec?.gpu ?? 'See full requirements';
  const ramVal = game.min?.ram ?? game.rec?.ram;
  const stoVal = game.min?.sto ?? game.rec?.sto;

  return (
    <article
      onMouseEnter={() => prefetchShard(game.sh)}
      className="sp-card group relative flex flex-col overflow-hidden"
    >
      {/* Official Game Poster (Full Uncropped Frame Matching Steam 460x215 Ratio) */}
      <div className="relative aspect-[460/215] w-full overflow-hidden border-b border-white/15 bg-[#08080F]">
        <Link to={`/game/${game.id}`} className="block h-full w-full">
          {game.c && !imgFailed ? (
            <img
              src={game.c}
              alt={game.t}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#17122B] via-[#0E0F1A] to-[#0B1E2B] p-4 text-center">
              <span className="font-display text-lg font-extrabold italic text-white/80 uppercase line-clamp-2">
                {game.t}
              </span>
            </div>
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#0E0F1A]/80 to-transparent" />
        </Link>

        {/* Top-left Genre/Year + Verdict */}
        <div className="pointer-events-none absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5">
          <span className="border border-white/25 bg-[#08080F]/85 px-2 py-0.5 text-[10px] font-bold tracking-wider text-slate-200 uppercase backdrop-blur-sm">
            {primaryGenre}
            {game.y ? ` • ${game.y}` : ''}
          </span>
          {hasConfiguredDevice && <VerdictBadge verdict={verdict} compact />}
        </div>

        {/* Top-right Quick Actions */}
        <div className="relative z-10 absolute top-2.5 right-2.5 flex items-center gap-1">
          <button
            type="button"
            onClick={() => onQuickPeek(game)}
            title="Quick Radar Peek"
            className="cursor-pointer border border-white/25 bg-[#08080F]/85 p-1.5 text-slate-200 backdrop-blur-sm transition-colors hover:border-[#00E5FF] hover:text-[#00E5FF]"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => togglePlaylistGame(game.id, game.t)}
            title={inPlaylist ? 'Remove from Storage Queue' : 'Add to Storage Queue'}
            className={`cursor-pointer border p-1.5 backdrop-blur-sm transition-colors ${
              inPlaylist
                ? 'border-[#22E56D] bg-[#08080F]/90 text-[#22E56D]'
                : 'border-white/25 bg-[#08080F]/85 text-slate-200 hover:border-[#FFD600] hover:text-[#FFD600]'
            }`}
          >
            {inPlaylist ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      <SpiderWebCardOverlay accent="cyan" topCorner="left" />

      {/* Card Body */}
      <Link to={`/game/${game.id}`} className="relative z-10 flex flex-1 flex-col justify-between p-4">
        <h3 className="font-display text-xl font-extrabold italic leading-tight tracking-wide text-white uppercase transition-colors group-hover:text-[#00E5FF] line-clamp-2">
          {game.t}
        </h3>

        <div className="mt-3 space-y-0.5 text-xs">
          <div className="truncate text-slate-400">
            Min GPU: <span className="font-semibold text-white">{gpuText}</span>
          </div>
          <div className="truncate text-slate-400">
            Min RAM:{' '}
            <span className="font-semibold text-white">
              {ramVal !== undefined ? `${ramVal} GB` : '—'}
            </span>
            {stoVal !== undefined ? ` • ${stoVal} GB disk` : ''}
          </div>
        </div>
      </Link>
    </article>
  );
});
