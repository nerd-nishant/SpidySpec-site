import { ArrowLeft, Search } from 'lucide-react';
import { useMemo } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useCatalog } from '../context/CatalogContext';
import { useRig } from '../context/RigContext';
import type { GlitchMode } from '../types/catalog';

const GLITCH_MODES: Array<{ id: GlitchMode; label: string }> = [
  { id: 'full', label: 'Full' },
  { id: 'reduced', label: 'Soft' },
  { id: 'clean', label: 'Off' },
];

interface SwingBackButtonProps {
  onClick: () => void;
  className?: string;
}

function SwingBackButton({ onClick, className = '' }: SwingBackButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Go back"
      title="Swing back"
      className={`group relative cursor-pointer items-center gap-1.5 overflow-hidden rounded-lg border border-[#00E5FF]/55 bg-[#0E0F1A] px-2.5 py-1.5 font-display text-xs font-extrabold italic tracking-wider text-white uppercase shadow-[-2px_2px_0_#FF2242,2px_-1px_0_#00E5FF] transition-all duration-150 hover:-translate-x-0.5 hover:border-[#FFD600] hover:text-[#FFD600] hover:shadow-[-3px_3px_0_#FF2242,3px_-2px_0_#00E5FF] active:translate-x-0 ${className}`}
    >
      {/* Subtle web-corner accent anchored to top-left */}
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="pointer-events-none absolute -top-0.5 -left-0.5 h-3.5 w-3.5 text-[#00E5FF]/45 transition-colors group-hover:text-[#FFD600]/60"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path d="M0 0 L18 6 M0 0 L10 14 M0 0 L4 20 M6 2 Q4 7 1 9 M12 4 Q8 11 2 15" />
      </svg>
      <ArrowLeft className="relative h-3.5 w-3.5 text-[#00E5FF] transition-transform duration-150 group-hover:-translate-x-0.5 group-hover:text-[#FFD600]" />
      <span className="relative">Back</span>
    </button>
  );
}

export function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { games } = useCatalog();
  const {
    playlistIds,
    glitchMode,
    setGlitchMode,
    sharedIncomingRig,
    acceptSharedRig,
    dismissSharedRig,
  } = useRig();

  const showTopBack = location.pathname !== '/';
  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  const validQueueCount = useMemo(() => {
    if (games.length === 0) return playlistIds.length;
    const idSet = new Set(games.map((g) => g.id));
    return playlistIds.filter((id) => idSet.has(id)).length;
  }, [games, playlistIds]);

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `font-display text-sm sm:text-base font-extrabold italic uppercase tracking-wider transition-colors duration-150 ${
      isActive ? 'text-[#FF2242]' : 'text-white hover:text-[#00E5FF]'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-white/20 bg-[#08080F]/95 backdrop-blur-md">
      {sharedIncomingRig && (
        <div className="border-b border-[#00E5FF]/40 bg-[#00E5FF]/10 px-4 py-2 text-xs text-[#00E5FF]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
            <span>
              Shared Device Incoming: <strong className="text-white">{sharedIncomingRig.name}</strong> ({sharedIncomingRig.ramGB} GB RAM)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={acceptSharedRig}
                className="cursor-pointer bg-[#00E5FF] px-3 py-0.5 font-display text-xs font-extrabold italic text-[#08080F] uppercase"
              >
                Load Device
              </button>
              <button
                type="button"
                onClick={dismissSharedRig}
                className="cursor-pointer border border-white/25 px-2.5 py-0.5 text-slate-300 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="relative">
        {showTopBack && (
          <SwingBackButton
            onClick={handleBack}
            className="hidden min-[1400px]:inline-flex min-[1400px]:absolute min-[1400px]:left-4 min-[1400px]:top-1/2 min-[1400px]:-translate-y-1/2"
          />
        )}

        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            {showTopBack && (
              <SwingBackButton
                onClick={handleBack}
                className="inline-flex min-[1400px]:hidden"
              />
            )}
            <Link to="/" className="group inline-flex items-center gap-2 select-none">
              <img
                src="/favicon.svg"
                alt=""
                aria-hidden="true"
                className="h-7 w-7 shrink-0 transition-transform duration-150 group-hover:scale-105"
              />
              <span className="inline-flex items-baseline">
                <span className="font-display text-2xl font-black italic tracking-tight text-white sp-glitch-white">
                  SPIDY
                </span>
                <span className="font-display text-2xl font-black italic tracking-tight sp-glitch-red">
                  SPEC
                </span>
              </span>
            </Link>
          </div>

        <nav className="flex flex-wrap items-center gap-5 sm:gap-7" aria-label="Main navigation">
          <Link
            to="/?search=1"
            aria-label="Search games"
            title="Search games"
            className="inline-flex items-center justify-center rounded-md border border-white/20 bg-[#0E0F1A] p-1.5 text-slate-200 transition-colors hover:border-[#00E5FF] hover:text-[#00E5FF]"
          >
            <Search className="h-4 w-4" />
          </Link>
          <NavLink to="/" className={navClass} end>
            Games
          </NavLink>
          <NavLink to="/my-rig" className={navClass}>
            Can I Run It?
          </NavLink>
          <NavLink to="/compare" className={navClass}>
            Compare
          </NavLink>
          <NavLink to="/playlist" className={navClass}>
            Queue{validQueueCount > 0 ? ` (${validQueueCount})` : ''}
          </NavLink>
          <NavLink to="/about" className={navClass}>
            Sources
          </NavLink>

          <div
            className="hidden sm:inline-flex items-center border border-white/20 bg-[#0E0F1A] p-0.5 text-[10px]"
            role="group"
            aria-label="Text glitch effect"
            title="Text glitch effect: Full / Soft / Off"
          >
            {GLITCH_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setGlitchMode(m.id)}
                className={`cursor-pointer px-1.5 py-0.5 font-display font-bold italic uppercase transition-colors ${
                  glitchMode === m.id ? 'bg-[#FFD600] text-[#08080F]' : 'text-slate-400 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </nav>
        </div>
      </div>
    </header>
  );
}
