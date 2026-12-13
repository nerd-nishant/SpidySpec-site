import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useRig } from '../context/RigContext';

export function PortalTransition({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { glitchMode, toast } = useRig();
  const [portalKey, setPortalKey] = useState(0);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (glitchMode === 'full') {
      setPortalKey((k) => k + 1);
    }
  }, [location.pathname, glitchMode]);

  return (
    <>
      {glitchMode === 'full' && portalKey > 1 && (
        <div
          key={`portal-${portalKey}`}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
        >
          <div className="sv-portal-slice-a absolute top-[20%] left-0 h-1 w-full bg-[#00E5FF]/80" />
          <div className="sv-portal-slice-b absolute top-[55%] left-0 h-1 w-full bg-[#FF2242]/80" />
          <div className="sv-portal-slice-a absolute top-[82%] left-0 h-0.5 w-full bg-[#FF1EE6]/75" />
        </div>
      )}

      <AnimatePresence mode="wait" initial={false}>
        <motion.main
          key={location.pathname}
          initial={glitchMode === 'clean' ? { opacity: 0.92 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={glitchMode === 'clean' ? { opacity: 0.92 } : { opacity: 0, y: -4 }}
          transition={{ duration: glitchMode === 'clean' ? 0.08 : 0.16, ease: [0.22, 1, 0.36, 1] }}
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
