import { useEffect, useRef } from 'react';
import { useRig } from '../context/RigContext';

export function SpiderWebCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { glitchMode } = useRig();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const pointer = {
      x: width * 0.5,
      y: height * 0.5,
      targetX: width * 0.5,
      targetY: height * 0.5,
    };
    let rafId = 0;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawCornerWeb = (
      ax: number,
      ay: number,
      startAngle: number,
      endAngle: number,
      radius: number,
      spokes: number,
      rings: number,
      swayX: number,
      swayY: number,
      alphaScale: number
    ) => {
      const ox = ax + swayX;
      const oy = ay + swayY;

      ctx.lineWidth = 1;
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.09 * alphaScale).toFixed(3)})`;
      ctx.beginPath();
      for (let i = 0; i <= spokes; i++) {
        const angle = startAngle + ((endAngle - startAngle) * i) / spokes;
        ctx.moveTo(ax, ay);
        ctx.lineTo(ox + Math.cos(angle) * radius, oy + Math.sin(angle) * radius);
      }
      ctx.stroke();

      for (let r = 1; r <= rings; r++) {
        const ratio = r / rings;
        const dist = radius * Math.pow(ratio, 1.08);
        ctx.strokeStyle = `rgba(255, 255, 255, ${((0.04 + ratio * 0.07) * alphaScale).toFixed(3)})`;
        ctx.beginPath();
        for (let i = 0; i < spokes; i++) {
          const a1 = startAngle + ((endAngle - startAngle) * i) / spokes;
          const a2 = startAngle + ((endAngle - startAngle) * (i + 1)) / spokes;
          const x1 = ax + (ox - ax) * ratio + Math.cos(a1) * dist;
          const y1 = ay + (oy - ay) * ratio + Math.sin(a1) * dist;
          const x2 = ax + (ox - ax) * ratio + Math.cos(a2) * dist;
          const y2 = ay + (oy - ay) * ratio + Math.sin(a2) * dist;
          const midA = (a1 + a2) * 0.5;
          const sag = dist * 0.91;
          const cx = ax + (ox - ax) * ratio + Math.cos(midA) * sag;
          const cy = ay + (oy - ay) * ratio + Math.sin(midA) * sag;

          if (i === 0) ctx.moveTo(x1, y1);
          ctx.quadraticCurveTo(cx, cy, x2, y2);
        }
        ctx.stroke();
      }
    };

    const renderFrame = (time: number) => {
      ctx.clearRect(0, 0, width, height);

      if (glitchMode !== 'clean') {
        pointer.x += (pointer.targetX - pointer.x) * 0.07;
        pointer.y += (pointer.targetY - pointer.y) * 0.07;
      }

      const normX = (pointer.x / Math.max(1, width) - 0.5) * (glitchMode === 'full' ? 12 : 4);
      const normY = (pointer.y / Math.max(1, height) - 0.5) * (glitchMode === 'full' ? 12 : 4);
      const breath = glitchMode === 'clean' ? 0 : Math.sin(time * 0.001) * 3;

      const topRightR = Math.min(620, Math.max(300, width * 0.45));
      // Primary crisp top-right spider web (matches reference screenshots)
      drawCornerWeb(
        width + 10,
        40,
        Math.PI * 0.52,
        Math.PI * 1.12,
        topRightR,
        11,
        10,
        -normX - breath,
        normY,
        1.1
      );

      // Subtle bottom-left web accent
      drawCornerWeb(
        -15,
        height + 15,
        -Math.PI * 0.48,
        0.04,
        topRightR * 0.65,
        8,
        7,
        normX + breath,
        -normY,
        0.6
      );

      if (glitchMode !== 'clean' && !document.hidden) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
    };

    const onVisibility = () => {
      if (!document.hidden && glitchMode !== 'clean') {
        window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    resize();
    window.addEventListener('resize', resize, { passive: true });
    if (glitchMode !== 'clean') {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      document.addEventListener('visibilitychange', onVisibility);
      rafId = window.requestAnimationFrame(renderFrame);
    } else {
      renderFrame(0);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [glitchMode]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0"
    />
  );
}
