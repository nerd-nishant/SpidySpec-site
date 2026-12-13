import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Check, Plus, X } from 'lucide-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useRig } from '../context/RigContext';
import { evaluateCompatibility } from '../lib/compatibility/engine';
import type { GameIndexItem } from '../types/catalog';
import { SpiderRadarChart } from './SpiderRadarChart';
import { ComponentStatusPill, VerdictBadge } from './VerdictBadge';

interface Props {
  game: GameIndexItem | null;
  onClose: () => void;
}

export function QuickPeekDrawer({ game, onClose }: Props) {
  const { activeRig, hasConfiguredDevice, playlistIds, togglePlaylistGame } = useRig();
  const report = game ? evaluateCompatibility(game, activeRig) : null;
  const inPlaylist = game ? playlistIds.includes(game.id) : false;

  useEffect(() => {
    if (!game) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [game, onClose]);

  const content = (
    <AnimatePresence>
      {game && report && (
        <motion.div
          key="peek-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-[100] flex items-center justify-end bg-black/75 backdrop-blur-sm"
        >
          <motion.aside
            key={game.id}
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative h-full w-full max-w-lg overflow-y-auto border-l border-white/25 bg-[#08080F] p-6 shadow-[-6px_0_0_#00E5FF]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  {hasConfiguredDevice && <VerdictBadge verdict={report.verdict} />}
                  {game.y && (
                    <span className="text-xs font-semibold text-slate-400">{game.y}</span>
                  )}
                </div>
                <h2 className="mt-2 font-display text-3xl font-extrabold italic text-white sp-glitch-white uppercase">
                  {game.t}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close quick peek"
                className="cursor-pointer border border-white/25 bg-[#0E0F1A] p-2 text-slate-300 hover:border-[#00E5FF] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {hasConfiguredDevice ? (
              <div className="mt-4 sp-min-card p-4">
                <div className="font-display text-base font-extrabold italic text-[#00E5FF] uppercase">
                  Spider-Sense Bottleneck Radar
                </div>
                <p className="mt-0.5 text-xs text-slate-300">{report.estimatedFpsHint}</p>
                {report.bottleneck && (
                  <p className="mt-1.5 text-xs font-medium text-[#FFD600]">{report.bottleneck}</p>
                )}
                <div className="mt-3">
                  <SpiderRadarChart components={report.components} verdict={report.verdict} size={230} />
                </div>
              </div>
            ) : (
              <div className="mt-4 sp-min-card p-4 text-xs text-slate-300">
                <Link to="/my-rig" onClick={onClose} className="font-semibold text-[#00E5FF] underline">
                  Detect your PC or choose your specs
                </Link>{' '}
                to check compatibility for {game.t}.
              </div>
            )}

            <div className="mt-5 space-y-2">
              {Object.values(report.components).map((comp) => (
                <div
                  key={comp.axis}
                  className="flex items-center justify-between gap-3 border border-white/15 bg-[#0E0F1A] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white">{comp.label}</div>
                    <div className="truncate text-slate-400">
                      Min: <span className="text-slate-200">{comp.minValue}</span>
                    </div>
                  </div>
                  {hasConfiguredDevice && <ComponentStatusPill status={comp.status} />}
                </div>
              ))}
            </div>

            <div className="mt-6 flex items-center gap-3">
              <Link
                to={`/game/${game.id}`}
                onClick={onClose}
                className="sp-btn-red flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 font-display text-sm font-extrabold italic uppercase"
              >
                Full Spec Sheet
                <ArrowRight className="h-4 w-4" />
              </Link>
              <button
                type="button"
                onClick={() => togglePlaylistGame(game.id, game.t)}
                className={`cursor-pointer inline-flex items-center gap-1.5 border px-4 py-2.5 font-display text-sm font-extrabold italic uppercase ${
                  inPlaylist
                    ? 'border-[#22E56D] bg-[#22E56D]/15 text-[#22E56D]'
                    : 'border-white/30 bg-[#0E0F1A] text-white hover:border-[#FFD600]'
                }`}
              >
                {inPlaylist ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                {inPlaylist ? 'Queued' : 'Queue'}
              </button>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
