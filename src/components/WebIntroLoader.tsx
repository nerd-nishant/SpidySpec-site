import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';

const INTRO_KEY = 'spidyspec_web_intro_v1';

export function WebIntroLoader() {
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const isDesktop = window.matchMedia('(min-width: 768px)').matches;
    if (!isDesktop) return false;
    try {
      return sessionStorage.getItem(INTRO_KEY) !== '1';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => {
      try {
        sessionStorage.setItem(INTRO_KEY, '1');
      } catch {
        // ignore
      }
      setVisible(false);
    }, 1350);
    return () => window.clearTimeout(timer);
  }, [visible]);

  const handleDismiss = () => {
    try {
      sessionStorage.setItem(INTRO_KEY, '1');
    } catch {
      // ignore
    }
    setVisible(false);
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="spidy-web-intro"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.03 }}
          transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[120] hidden md:flex items-center justify-center overflow-hidden bg-[#08080F]"
          aria-hidden="true"
        >
          {/* Ambient Spider-Verse Halftone Glow */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                'radial-gradient(ellipse 46% 58% at 15% 75%, rgba(255,34,66,0.22), transparent 65%), radial-gradient(ellipse 42% 52% at 75% 30%, rgba(0,229,255,0.16), transparent 65%), radial-gradient(rgba(255,255,255,0.05) 1px, transparent 1px)',
              backgroundSize: '100% 100%, 100% 100%, 12px 12px',
            }}
          />

          <svg
            viewBox="0 0 1000 560"
            className="relative h-full w-full max-w-6xl"
            preserveAspectRatio="xMidYMid slice"
          >
            {/* Expanding Center Target Spider-Web Lattice */}
            <g className="sp-intro-rings" strokeWidth="1.35" fill="none">
              <circle cx="500" cy="270" r="65" stroke="rgba(255,255,255,0.25)" />
              <circle cx="500" cy="270" r="125" stroke="rgba(0,229,255,0.28)" />
              <circle cx="500" cy="270" r="195" stroke="rgba(255,255,255,0.16)" />
              <circle cx="500" cy="270" r="275" stroke="rgba(255,34,66,0.22)" />
              <path
                d="M500 0 V560 M180 270 H820 M270 40 L730 500 M730 40 L270 500"
                stroke="rgba(255,255,255,0.14)"
              />
            </g>

            {/* Spider-Man Mask & Shooting Hand Silhouette (Bottom-Left) */}
            <g transform="translate(85, 360)">
              <circle cx="52" cy="48" r="38" fill="#120B18" stroke="#FF2242" strokeWidth="2.5" />
              <path
                d="M28 42 C34 32, 46 36, 48 47 C40 50, 32 49, 28 42 Z"
                fill="#FFFFFF"
                stroke="#00E5FF"
                strokeWidth="1"
              />
              <path
                d="M76 42 C70 32, 58 36, 56 47 C64 50, 72 49, 76 42 Z"
                fill="#FFFFFF"
                stroke="#FF1EE6"
                strokeWidth="1"
              />
              {/* Extended Web-Shooter Arm */}
              <path
                d="M78 72 L138 38 L152 24"
                fill="none"
                stroke="#FF2242"
                strokeWidth="7"
                strokeLinecap="round"
              />
              <circle cx="152" cy="24" r="5.5" fill="#00E5FF" />
            </g>

            {/* High-Speed Shot Web Strand (Shooter Wrist -> Center Anchor) */}
            <path
              d="M237 384 Q360 320 500 270"
              fill="none"
              stroke="#00E5FF"
              strokeWidth="5"
              strokeLinecap="round"
              opacity="0.45"
              className="sp-intro-strand"
            />
            <path
              d="M237 384 Q360 320 500 270"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.6"
              strokeLinecap="round"
              className="sp-intro-strand"
            />
          </svg>

          {/* Center Brand Stamp */}
          <motion.div
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.28, delay: 0.36, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute flex items-center gap-3 rounded-xl border border-white/25 bg-[#0E0F1A]/90 px-6 py-3 shadow-[5px_5px_0_#FF2242]"
          >
            <img src="/favicon.svg" alt="" className="h-9 w-9" />
            <span className="font-display text-3xl font-black italic tracking-tight">
              <span className="text-white">SPIDY</span>
              <span className="text-[#FF2242]">SPEC</span>
            </span>
          </motion.div>

          <button
            type="button"
            onClick={handleDismiss}
            className="absolute right-6 bottom-6 cursor-pointer rounded-md border border-white/25 bg-[#0E0F1A]/85 px-3 py-1.5 font-display text-xs font-bold italic text-slate-300 uppercase hover:border-[#00E5FF] hover:text-white"
          >
            Skip →
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
