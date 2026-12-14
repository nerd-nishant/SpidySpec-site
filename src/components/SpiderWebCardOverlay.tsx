interface SpiderWebCardOverlayProps {
  accent?: 'cyan' | 'magenta' | 'red';
  topCorner?: 'left' | 'right';
}

const ACCENT_STROKE: Record<NonNullable<SpiderWebCardOverlayProps['accent']>, string> = {
  cyan: 'rgba(0, 229, 255, 0.45)',
  magenta: 'rgba(255, 30, 230, 0.45)',
  red: 'rgba(255, 34, 66, 0.45)',
};

export function SpiderWebCardOverlay({
  accent = 'cyan',
  topCorner = 'left',
}: SpiderWebCardOverlayProps) {
  const accentStroke = ACCENT_STROKE[accent];
  const isRight = topCorner === 'right';

  return (
    <>
      <svg
        aria-hidden="true"
        viewBox="0 0 120 120"
        className={`sp-card-web pointer-events-none absolute top-0 ${
          isRight ? 'right-0 origin-top-right -scale-x-100' : 'left-0 origin-top-left'
        } z-[1] h-24 w-24`}
        fill="none"
      >
        <g stroke="rgba(255,255,255,0.34)" strokeWidth="1">
          <line x1="0" y1="0" x2="112" y2="18" />
          <line x1="0" y1="0" x2="94" y2="54" />
          <line x1="0" y1="0" x2="62" y2="90" />
          <line x1="0" y1="0" x2="22" y2="112" />
          <path d="M28 5 Q24 18 16 26 Q10 29 5 29" />
          <path d="M56 9 Q46 32 31 46 Q20 53 11 56" />
          <path d="M84 14 Q68 48 46 68 Q30 79 16 84" />
        </g>
        <line x1="0" y1="0" x2="78" y2="74" stroke={accentStroke} strokeWidth="1.15" />
      </svg>

      <svg
        aria-hidden="true"
        viewBox="0 0 100 100"
        className="sp-card-web pointer-events-none absolute right-0 bottom-0 z-[1] h-20 w-20 origin-bottom-right"
        fill="none"
      >
        <g stroke={accentStroke} strokeWidth="1">
          <line x1="100" y1="100" x2="8" y2="82" />
          <line x1="100" y1="100" x2="24" y2="50" />
          <line x1="100" y1="100" x2="54" y2="22" />
          <line x1="100" y1="100" x2="86" y2="8" />
          <path d="M76 95 Q80 84 86 78 Q92 74 96 73" />
          <path d="M50 90 Q58 68 72 56 Q84 48 92 45" />
          <path d="M24 85 Q38 54 62 36 Q78 24 89 20" />
        </g>
      </svg>
    </>
  );
}
