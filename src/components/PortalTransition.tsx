import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useRig } from '../context/RigContext';

export function PortalTransition({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { toast } = useRig();
  const [transitionKey, setTransitionKey] = useState(0);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setTransitionKey((k) => k + 1);
  }, [location.pathname]);

  return (
    <>
      {transitionKey > 1 && (
        <div
          key={`sp-transition-${transitionKey}`}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
        >
          {/* Subtle top silk strand & delicate corner spider-web pulse */}
          <div className="sp-web-sweep absolute top-0 left-0 h-[2px] w-full bg-gradient-to-r from-[#00E5FF]/55 via-white/75 to-[#FF2242]/55" />
          <svg
            viewBox="0 0 180 180"
            className="sp-web-pulse absolute -top-6 -right-6 h-44 w-44 text-white/25"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
          >
            <path d="M180 0 L90 90 M180 0 L45 145 M180 0 L150 170 M180 0 L10 60" />
            <path d="M125 0 A125 125 0 0 1 180 55 M90 0 A90 90 0 0 1 180 90 M55 0 A55 55 0 0 1 180 125" />
          </svg>
        </div>
      )}

      <AnimatePresence mode="wait" initial={false}>
        <motion.main
          key={location.pathname}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -5 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 mx-auto min-h-[calc(100vh-120px)] max-w-6xl px-4 py-8 sm:px-6"
        >
          {children}
        </motion.main>
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.16 }}
            className="pointer-events-none fixed right-5 bottom-5 z-50 flex items-center gap-3 border border-white/30 bg-[#0E0F1A] px-4 py-2.5 shadow-[4px_4px_0_#00E5FF]"
          >
            <span className="bg-[#FFD600] px-2 py-0.5 font-display text-xs font-extrabold italic text-[#08080F] uppercase">
              {toast.tag}
            </span>
            <span className="text-xs font-medium text-white">{toast.text}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
