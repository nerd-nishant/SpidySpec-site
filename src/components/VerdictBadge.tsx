import type { ComponentStatus, OverallVerdict } from '../types/catalog';

const VERDICT_STYLES: Record<
  OverallVerdict,
  { label: string; badgeClass: string }
> = {
  OPTIMAL: {
    label: 'RUNS GREAT',
    badgeClass: 'bg-[#22E56D] text-[#08080F]',
  },
  PLAYABLE: {
    label: 'RUNS (LOW)',
    badgeClass: 'bg-[#FFD600] text-[#08080F]',
  },
  BORDERLINE: {
    label: 'RUNS (LOW)',
    badgeClass: 'bg-[#FFD600] text-[#08080F]',
  },
  BELOW_SPEC: {
    label: "CAN'T RUN",
    badgeClass: 'bg-[#FF2242] text-white',
  },
  NO_SPECS: {
    label: 'PENDING',
    badgeClass: 'bg-slate-700 text-white',
  },
};

export function VerdictBadge({ verdict, compact = false }: { verdict: OverallVerdict; compact?: boolean }) {
  const cfg = VERDICT_STYLES[verdict];
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap font-display font-extrabold italic uppercase tracking-wider ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs'
      } ${cfg.badgeClass}`}
    >
      {cfg.label}
    </span>
  );
}

const COMP_STATUS_MAP: Record<ComponentStatus, { text: string; cls: string }> = {
  PASS_REC: {
    text: 'GREAT',
    cls: 'bg-[#22E56D]/15 text-[#22E56D] border border-[#22E56D]/50',
  },
  PASS_MIN: {
    text: 'MEETS MIN',
    cls: 'bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/50',
  },
  CLOSE: {
    text: 'TIGHT FIT',
    cls: 'bg-[#FFD600]/15 text-[#FFD600] border border-[#FFD600]/50',
  },
  FAIL: {
    text: 'BELOW MIN',
    cls: 'bg-[#FF2242]/20 text-[#FF5E75] border border-[#FF2242]/60',
  },
  UNKNOWN: {
    text: 'MANUAL',
    cls: 'bg-slate-800 text-slate-300 border border-white/15',
  },
};

export function ComponentStatusPill({ status }: { status: ComponentStatus }) {
  const cfg = COMP_STATUS_MAP[status];
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center whitespace-nowrap px-2 py-0.5 font-display text-[11px] font-bold italic tracking-wider uppercase ${cfg.cls}`}
    >
      {cfg.text}
    </span>
  );
}
