import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Shuffle, Sparkles } from 'lucide-react';
import {
  getCharmById,
  HANGING_CHARM_STORAGE_KEY,
  MARVEL_HANGING_CHARMS,
  type HangingCharm,
} from '../lib/hangingCharms';

const ANCHOR_RIGHT_INSET = 68;

interface RenderState {
  anchorX: number;
  x: number;
  y: number;
  angleDeg: number;
  slackBow: number;
  dragging: boolean;
}

export function HangingSpidey() {
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : false
  );

  const [charmId, setCharmId] = useState<string>(() => {
    if (typeof window === 'undefined') return MARVEL_HANGING_CHARMS[0].id;
    try {
      return getCharmById(window.localStorage.getItem(HANGING_CHARM_STORAGE_KEY)).id;
    } catch {
      return MARVEL_HANGING_CHARMS[0].id;
    }
  });
  const [pickerOpen, setPickerOpen] = useState(false);

  const activeCharm = getCharmById(charmId);
  const activeCharmRef = useRef<HangingCharm>(activeCharm);
  const pickerRef = useRef<HTMLDivElement>(null);

  const initialAnchorX =
    typeof window !== 'undefined' ? Math.max(200, window.innerWidth - ANCHOR_RIGHT_INSET) : 1200;

  const [render, setRender] = useState<RenderState>({
    anchorX: initialAnchorX,
    x: initialAnchorX,
    y: activeCharm.restLength,
    angleDeg: 0,
    slackBow: 0,
    dragging: false,
  });

  const simRef = useRef({
    anchorX: initialAnchorX,
    x: initialAnchorX,
    y: activeCharm.restLength,
    vx: 0,
    vy: 0,
    angleDeg: 0,
    angVel: 0,
    dragging: false,
    dragGrabOffsetX: 0,
    dragGrabOffsetY: 0,
    lastPointerX: initialAnchorX,
    lastPointerY: activeCharm.restLength,
    lastPointerTime: 0,
  });

  useEffect(() => {
    activeCharmRef.current = activeCharm;
    try {
      window.localStorage.setItem(HANGING_CHARM_STORAGE_KEY, activeCharm.id);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [activeCharm]);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => setIsDesktop(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!pickerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [pickerOpen]);

  useEffect(() => {
    if (!isDesktop) return;

    const handleResize = () => {
      const nextAnchor = Math.max(200, window.innerWidth - ANCHOR_RIGHT_INSET);
      const dx = nextAnchor - simRef.current.anchorX;
      simRef.current.anchorX = nextAnchor;
      if (!simRef.current.dragging) {
        simRef.current.x += dx;
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;

      const s = simRef.current;
      const restLen = activeCharmRef.current.restLength;

      if (!s.dragging) {
        const breezeX = Math.sin(now * 0.0014) * 5;
        const restX = s.anchorX + breezeX;
        const restY = restLen;

        const dx = s.x - s.anchorX;
        const dy = s.y;
        const dist = Math.hypot(dx, dy) || 1;

        const springK = 22;
        const horizontalCentering = 9.5;
        const damping = 0.962;

        let ax = -horizontalCentering * (s.x - restX);
        let ay = 18 * (restY - s.y);

        if (dist > restLen) {
          const stretch = dist - restLen;
          ax += (-dx / dist) * stretch * springK;
          ay += (-dy / dist) * stretch * springK;
        }

        s.vx = (s.vx + ax * dt) * Math.pow(damping, dt * 60);
        s.vy = (s.vy + ay * dt) * Math.pow(damping, dt * 60);

        s.x += s.vx * dt;
        s.y += s.vy * dt;

        s.x = Math.max(60, Math.min(window.innerWidth - 48, s.x));
        s.y = Math.max(46, Math.min(window.innerHeight - 135, s.y));
      }

      const ropeDx = s.x - s.anchorX;
      const ropeDy = Math.max(30, s.y);
      const ropeAngleDeg = (Math.atan2(-ropeDx, ropeDy) * 180) / Math.PI;
      const velocityTiltDeg = Math.max(-22, Math.min(22, -s.vx * 0.028));
      const targetAngle = Math.max(-48, Math.min(48, ropeAngleDeg * 0.85 + velocityTiltDeg));

      const angleTorque = (targetAngle - s.angleDeg) * 32;
      s.angVel = (s.angVel + angleTorque * dt) * Math.pow(0.86, dt * 60);
      s.angleDeg += s.angVel * dt;

      const curDist = Math.hypot(s.x - s.anchorX, s.y);
      const slack = curDist < restLen ? (restLen - curDist) * 0.45 : 0;

      setRender({
        anchorX: s.anchorX,
        x: s.x,
        y: s.y,
        angleDeg: s.angleDeg,
        slackBow: slack,
        dragging: s.dragging,
      });

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, [isDesktop]);

  if (!isDesktop) return null;

  const selectCharm = (nextId: string) => {
    setCharmId(nextId);
    const s = simRef.current;
    // Playful Hangly pop when swapping charms
    s.vy = -170;
    s.vx += (Math.random() - 0.5) * 140;
    s.angVel = (Math.random() > 0.5 ? 1 : -1) * 55;
  };

  const stepCharm = (delta: number) => {
    const idx = MARVEL_HANGING_CHARMS.findIndex((c) => c.id === activeCharm.id);
    const nextIdx = (idx + delta + MARVEL_HANGING_CHARMS.length) % MARVEL_HANGING_CHARMS.length;
    selectCharm(MARVEL_HANGING_CHARMS[nextIdx].id);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const s = simRef.current;
    s.dragging = true;
    s.vx = 0;
    s.vy = 0;
    s.dragGrabOffsetX = s.x - e.clientX;
    s.dragGrabOffsetY = s.y - e.clientY;
    s.lastPointerX = e.clientX;
    s.lastPointerY = e.clientY;
    s.lastPointerTime = performance.now();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = simRef.current;
    if (!s.dragging) return;
    const now = performance.now();
    const dt = Math.max(0.008, (now - s.lastPointerTime) / 1000);
    const rawVx = (e.clientX - s.lastPointerX) / dt;
    const rawVy = (e.clientY - s.lastPointerY) / dt;
    s.vx = Math.max(-1400, Math.min(1400, rawVx * 0.72));
    s.vy = Math.max(-1400, Math.min(1400, rawVy * 0.72));
    s.lastPointerX = e.clientX;
    s.lastPointerY = e.clientY;
    s.lastPointerTime = now;

    s.x = Math.max(60, Math.min(window.innerWidth - 48, e.clientX + s.dragGrabOffsetX));
    s.y = Math.max(42, Math.min(window.innerHeight - 135, e.clientY + s.dragGrabOffsetY));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    simRef.current.dragging = false;
  };

  const gripOffsetX = activeCharm.width * activeCharm.gripX;
  const gripOffsetY = activeCharm.height * activeCharm.gripY;
  const midX = (render.anchorX + render.x) * 0.5 + render.slackBow;
  const midY = render.y * 0.52 + render.slackBow * 0.35;
  const webPath = `M ${render.anchorX.toFixed(1)} 0 Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${render.x.toFixed(1)} ${render.y.toFixed(1)}`;

  return (
    <div className="pointer-events-none fixed inset-0 z-[45] hidden md:block overflow-hidden select-none">
      {/* Dynamic Elastic Spider-Silk / Marvel Cord */}
      <svg aria-hidden="true" className="absolute inset-0 h-full w-full">
        <circle cx={render.anchorX} cy={3} r={3.5} fill="#00E5FF" opacity="0.85" />
        <circle cx={render.anchorX} cy={3} r={2} fill="#FFFFFF" />
        <path
          d={webPath}
          fill="none"
          stroke={activeCharm.cordOuter}
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d={webPath}
          fill="none"
          stroke={activeCharm.cordInner}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>

      {/* Subtle Marvel Collection Charm Switcher Pill */}
      <div
        ref={pickerRef}
        className="pointer-events-auto fixed bottom-4 right-4 z-[46] flex flex-col items-end"
      >
        {pickerOpen && (
          <div
            role="dialog"
            aria-label="Marvel Collection Charms"
            className="sp-panel mb-2 w-80 border-[#00E5FF]/50 bg-[#0E0F1A]/95 p-3 shadow-[0_18px_40px_rgba(0,0,0,0.82)] backdrop-blur-md"
          >
            <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-2">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[#FFD600]" />
                <span className="font-display text-xs font-extrabold italic tracking-wider text-white uppercase">
                  Marvel Collection ({MARVEL_HANGING_CHARMS.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const pool = MARVEL_HANGING_CHARMS.filter((c) => c.id !== activeCharm.id);
                  const pick = pool[Math.floor(Math.random() * pool.length)];
                  if (pick) selectCharm(pick.id);
                }}
                title="Randomize charm"
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/20 px-2 py-0.5 text-[10px] font-semibold text-slate-200 hover:border-[#00E5FF] hover:text-[#00E5FF]"
              >
                <Shuffle className="h-3 w-3" />
                Random
              </button>
            </div>

            <div className="grid max-h-[340px] grid-cols-3 gap-2 overflow-y-auto pr-0.5">
              {MARVEL_HANGING_CHARMS.map((charm) => {
                const selected = charm.id === activeCharm.id;
                return (
                  <button
                    key={charm.id}
                    type="button"
                    onClick={() => {
                      selectCharm(charm.id);
                      setPickerOpen(false);
                    }}
                    className={`group flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border p-2 text-center transition-all ${
                      selected
                        ? 'border-[#FFD600] bg-[#FFD600]/15 shadow-[0_0_12px_rgba(255,214,0,0.25)]'
                        : 'border-white/10 bg-[#121426]/80 hover:border-[#00E5FF]/70 hover:bg-[#171A30]'
                    }`}
                  >
                    <div className="flex h-12 w-full items-center justify-center">
                      <img
                        src={charm.src}
                        alt={charm.name}
                        draggable={false}
                        className="max-h-12 max-w-full object-contain transition-transform duration-150 group-hover:scale-110"
                      />
                    </div>
                    <span
                      className={`line-clamp-2 text-[10px] leading-tight font-semibold ${
                        selected ? 'text-[#FFD600]' : 'text-slate-200 group-hover:text-white'
                      }`}
                    >
                      {charm.shortName}
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="mt-2 border-t border-white/10 pt-1.5 text-center text-[10px] text-slate-400">
              Grab &amp; fling any charm • Double-click charm to cycle
            </p>
          </div>
        )}

        <div className="flex items-center gap-1 rounded-full border border-white/20 bg-[#08080F]/90 p-0.5 shadow-[0_6px_20px_rgba(0,0,0,0.65)] backdrop-blur-md">
          <button
            type="button"
            onClick={() => stepCharm(-1)}
            aria-label="Previous Marvel charm"
            title="Previous Marvel charm"
            className="cursor-pointer rounded-full p-1 text-slate-300 transition-colors hover:bg-white/10 hover:text-[#00E5FF]"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setPickerOpen((prev) => !prev)}
            aria-expanded={pickerOpen}
            aria-label="Open Marvel hanging charms collection"
            title="Switch Marvel hanging charm (Hangly Collection)"
            className="flex cursor-pointer items-center gap-1.5 rounded-full px-1.5 py-0.5 text-[11px] font-bold tracking-wider text-slate-100 uppercase transition-colors hover:text-[#00E5FF]"
          >
            <img
              src={activeCharm.src}
              alt=""
              className="h-4 w-4 object-contain"
              draggable={false}
            />
            <span className="font-display italic">{activeCharm.shortName}</span>
            <ChevronDown className={`h-3 w-3 text-[#00E5FF] transition-transform ${pickerOpen ? '' : 'rotate-180'}`} />
          </button>

          <button
            type="button"
            onClick={() => stepCharm(1)}
            aria-label="Next Marvel charm"
            title="Next Marvel charm"
            className="cursor-pointer rounded-full p-1 text-slate-300 transition-colors hover:bg-white/10 hover:text-[#00E5FF]"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive Click & Drag Marvel Charm */}
      <div
        role="button"
        tabIndex={-1}
        aria-label={`${activeCharm.name} hanging charm — drag to swing, double-click to switch`}
        title={`${activeCharm.name} — Drag to swing! Double-click to cycle Marvel charms`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => stepCharm(1)}
        style={{
          width: activeCharm.width,
          height: activeCharm.height,
          transform: `translate3d(${(render.x - gripOffsetX).toFixed(1)}px, ${(render.y - gripOffsetY).toFixed(1)}px, 0) rotate(${render.angleDeg.toFixed(2)}deg)`,
          transformOrigin: `${(activeCharm.gripX * 100).toFixed(2)}% ${(activeCharm.gripY * 100).toFixed(2)}%`,
          willChange: 'transform',
        }}
        className={`pointer-events-auto touch-none select-none transition-filter ${
          render.dragging
            ? `cursor-grabbing ${activeCharm.dragGlow}`
            : `cursor-grab drop-shadow-[0_6px_14px_rgba(0,0,0,0.65)] ${activeCharm.hoverGlow}`
        }`}
      >
        <img
          src={activeCharm.src}
          alt={activeCharm.name}
          draggable={false}
          className="h-full w-full pointer-events-none select-none object-contain"
        />
      </div>
    </div>
  );
}
