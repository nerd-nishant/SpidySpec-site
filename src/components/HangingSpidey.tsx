import React, { useEffect, useRef, useState } from 'react';

const SPRITE_W = 104;
const SPRITE_H = 138;
// Matches exact gripping hand coordinates in public/spidey-hang.png (166x220 -> grip at 89, 20)
const GRIP_RATIO_X = 0.5361;
const GRIP_RATIO_Y = 0.0909;
const GRIP_OFFSET_X = SPRITE_W * GRIP_RATIO_X;
const GRIP_OFFSET_Y = SPRITE_H * GRIP_RATIO_Y;
const REST_LENGTH = 138;
const ANCHOR_RIGHT_INSET = 64;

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

  const initialAnchorX =
    typeof window !== 'undefined' ? Math.max(200, window.innerWidth - ANCHOR_RIGHT_INSET) : 1200;

  const [render, setRender] = useState<RenderState>({
    anchorX: initialAnchorX,
    x: initialAnchorX,
    y: REST_LENGTH,
    angleDeg: 0,
    slackBow: 0,
    dragging: false,
  });

  const simRef = useRef({
    anchorX: initialAnchorX,
    x: initialAnchorX,
    y: REST_LENGTH,
    vx: 0,
    vy: 0,
    angleDeg: 0,
    angVel: 0,
    dragging: false,
    dragGrabOffsetX: 0,
    dragGrabOffsetY: 0,
    lastPointerX: initialAnchorX,
    lastPointerY: REST_LENGTH,
    lastPointerTime: 0,
  });

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => setIsDesktop(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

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

      if (!s.dragging) {
        // Gentle idle breeze at the ceiling anchor
        const breezeX = Math.sin(now * 0.0014) * 5;
        const restX = s.anchorX + breezeX;
        const restY = REST_LENGTH;

        // Horizontal pendulum + elastic vertical spring return
        const dx = s.x - s.anchorX;
        const dy = s.y;
        const dist = Math.hypot(dx, dy) || 1;

        // Gravity pulls straight down; stretched web silk pulls strongly back toward rest radius
        const springK = 22;
        const horizontalCentering = 9.5;
        const damping = 0.962;

        let ax = -horizontalCentering * (s.x - restX);
        let ay = 18 * (restY - s.y);

        if (dist > REST_LENGTH) {
          const stretch = dist - REST_LENGTH;
          ax += (-dx / dist) * stretch * springK;
          ay += (-dy / dist) * stretch * springK;
        }

        s.vx = (s.vx + ax * dt) * Math.pow(damping, dt * 60);
        s.vy = (s.vy + ay * dt) * Math.pow(damping, dt * 60);

        s.x += s.vx * dt;
        s.y += s.vy * dt;

        // Keep Spider-Man inside viewport bounds gracefully
        s.x = Math.max(60, Math.min(window.innerWidth - 48, s.x));
        s.y = Math.max(46, Math.min(window.innerHeight - 135, s.y));
      }

      // Natural tilt aligned with rope + horizontal momentum
      const ropeDx = s.x - s.anchorX;
      const ropeDy = Math.max(30, s.y);
      const ropeAngleDeg = (Math.atan2(-ropeDx, ropeDy) * 180) / Math.PI;
      const velocityTiltDeg = Math.max(-22, Math.min(22, -s.vx * 0.028));
      const targetAngle = Math.max(-48, Math.min(48, ropeAngleDeg * 0.85 + velocityTiltDeg));

      const angleTorque = (targetAngle - s.angleDeg) * 32;
      s.angVel = (s.angVel + angleTorque * dt) * Math.pow(0.86, dt * 60);
      s.angleDeg += s.angVel * dt;

      const curDist = Math.hypot(s.x - s.anchorX, s.y);
      const slack = curDist < REST_LENGTH ? (REST_LENGTH - curDist) * 0.45 : 0;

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
    // Cap fling impulse cleanly so bounces feel energetic yet controlled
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

  // Compute curved SVG web strand control point
  const midX = (render.anchorX + render.x) * 0.5 + render.slackBow;
  const midY = render.y * 0.52 + render.slackBow * 0.35;
  const webPath = `M ${render.anchorX.toFixed(1)} 0 Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${render.x.toFixed(1)} ${render.y.toFixed(1)}`;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[45] hidden md:block overflow-hidden select-none"
    >
      {/* Dynamic Elastic Spider-Thread Rope */}
      <svg className="absolute inset-0 h-full w-full">
        <circle cx={render.anchorX} cy={3} r={3.5} fill="#00E5FF" opacity="0.85" />
        <circle cx={render.anchorX} cy={3} r={2} fill="#FFFFFF" />
        <path
          d={webPath}
          fill="none"
          stroke="rgba(0, 229, 255, 0.32)"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d={webPath}
          fill="none"
          stroke="rgba(245, 246, 250, 0.88)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>

      {/* Interactive Click & Drag Spider-Man Charm */}
      <div
        role="button"
        tabIndex={-1}
        title="Click & drag Spider-Man!"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{
          width: SPRITE_W,
          height: SPRITE_H,
          transform: `translate3d(${(render.x - GRIP_OFFSET_X).toFixed(1)}px, ${(render.y - GRIP_OFFSET_Y).toFixed(1)}px, 0) rotate(${render.angleDeg.toFixed(2)}deg)`,
          transformOrigin: `${(GRIP_RATIO_X * 100).toFixed(2)}% ${(GRIP_RATIO_Y * 100).toFixed(2)}%`,
          willChange: 'transform',
        }}
        className={`pointer-events-auto touch-none select-none transition-filter ${
          render.dragging
            ? 'cursor-grabbing drop-shadow-[0_10px_22px_rgba(0,229,255,0.45)]'
            : 'cursor-grab drop-shadow-[0_6px_14px_rgba(0,0,0,0.65)] hover:drop-shadow-[0_8px_18px_rgba(255,34,66,0.45)]'
        }`}
      >
        <img
          src="/spidey-hang.png"
          alt="Hanging Spider-Man"
          draggable={false}
          className="h-full w-full pointer-events-none select-none"
        />
      </div>
    </div>
  );
}
