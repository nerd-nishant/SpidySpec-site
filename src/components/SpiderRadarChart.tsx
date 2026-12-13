import type { ComponentCheck, OverallVerdict } from '../types/catalog';

interface Props {
  components: Record<'cpu' | 'gpu' | 'ram' | 'storage' | 'os', ComponentCheck>;
  verdict: OverallVerdict;
  size?: number;
}

const AXES: Array<{ key: 'cpu' | 'gpu' | 'ram' | 'storage' | 'os'; label: string }> = [
  { key: 'gpu', label: 'GPU' },
  { key: 'cpu', label: 'CPU' },
  { key: 'ram', label: 'RAM' },
  { key: 'storage', label: 'STORAGE' },
  { key: 'os', label: 'OS' },
];

function polarPoint(cx: number, cy: number, radius: number, index: number, total: number): [number, number] {
  const angle = -Math.PI / 2 + (index * Math.PI * 2) / total;
  return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
}

function toPolyPoints(values: number[], cx: number, cy: number, maxR: number): string {
  return values
    .map((pct, i) => {
      const r = (Math.max(6, Math.min(100, pct)) / 100) * maxR;
      const [x, y] = polarPoint(cx, cy, r, i, values.length);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export function SpiderRadarChart({ components, verdict, size = 260 }: Props) {
  const cx = size / 2;
  const cy = size / 2;
  const maxR = size * 0.34;
  const rings = [20, 40, 60, 80, 100];

  const userValues = AXES.map((a) => components[a.key].userPercent);
  const minValues = AXES.map((a) => components[a.key].minPercent);
  const recValues = AXES.map((a) => components[a.key].recPercent);

  const userFill =
    verdict === 'OPTIMAL'
      ? 'rgba(34, 229, 109, 0.24)'
      : verdict === 'PLAYABLE' || verdict === 'BORDERLINE'
      ? 'rgba(255, 214, 0, 0.22)'
      : 'rgba(255, 34, 66, 0.26)';
  const userStroke =
    verdict === 'OPTIMAL'
      ? '#22E56D'
      : verdict === 'PLAYABLE' || verdict === 'BORDERLINE'
      ? '#FFD600'
      : '#FF2242';

  return (
    <div className="flex flex-col items-center">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="overflow-visible select-none"
        role="img"
        aria-label="5-Axis Spider-Web Hardware Comparison Radar"
      >
        {rings.map((ring) => {
          const pts = AXES.map((_, i) => {
            const [x, y] = polarPoint(cx, cy, (ring / 100) * maxR, i, AXES.length);
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          }).join(' ');
          return (
            <polygon
              key={ring}
              points={pts}
              fill="none"
              stroke="rgba(255, 255, 255, 0.14)"
              strokeWidth={ring === 100 ? 1.25 : 1}
            />
          );
        })}

        {AXES.map((axis, i) => {
          const [x, y] = polarPoint(cx, cy, maxR, i, AXES.length);
          const [lx, ly] = polarPoint(cx, cy, maxR + 20, i, AXES.length);
          const comp = components[axis.key];
          return (
            <g key={axis.key}>
              <line x1={cx} y1={cy} x2={x} y2={y} stroke="rgba(255,255,255,0.14)" strokeWidth={1} />
              <text
                x={lx}
                y={ly}
                textAnchor="middle"
                dominantBaseline="central"
                className="fill-slate-200 text-[11px] font-bold tracking-wider uppercase"
                style={{ fontFamily: "'Barlow Condensed', sans-serif" }}
              >
                {axis.label}
              </text>
              <title>{`${axis.label}: Your ${comp.userValue} | Min: ${comp.minValue} | Rec: ${comp.recValue}`}</title>
            </g>
          );
        })}

        {recValues.some((v) => v > 0) && (
          <polygon
            points={toPolyPoints(recValues, cx, cy, maxR)}
            fill="rgba(255, 30, 230, 0.06)"
            stroke="#FF1EE6"
            strokeWidth={1.75}
            strokeDasharray="4 3"
          />
        )}

        {minValues.some((v) => v > 0) && (
          <polygon
            points={toPolyPoints(minValues, cx, cy, maxR)}
            fill="rgba(0, 229, 255, 0.06)"
            stroke="#00E5FF"
            strokeWidth={1.75}
            strokeDasharray="2 3"
          />
        )}

        <polygon
          points={toPolyPoints(userValues, cx, cy, maxR)}
          fill={userFill}
          stroke={userStroke}
          strokeWidth={2.5}
        />

        {userValues.map((pct, i) => {
          const r = (Math.max(6, Math.min(100, pct)) / 100) * maxR;
          const [vx, vy] = polarPoint(cx, cy, r, i, AXES.length);
          return <circle key={AXES[i].key} cx={vx} cy={vy} r={3.5} fill={userStroke} stroke="#08080F" strokeWidth={1.5} />;
        })}
      </svg>

      <div className="mt-2 flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: userStroke }} />
          Your Device
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-[#00E5FF]" />
          Minimum
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-[#FF1EE6]" />
          Recommended
        </span>
      </div>
    </div>
  );
}
