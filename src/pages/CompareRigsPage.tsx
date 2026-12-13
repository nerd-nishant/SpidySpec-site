import { GitCompare, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { GameCard } from '../components/GameCard';
import { QuickPeekDrawer } from '../components/QuickPeekDrawer';
import { VerdictBadge } from '../components/VerdictBadge';
import { CPU_MAP, DEFAULT_RIGS_PRESETS, GPU_MAP } from '../data/hardwareTiers';
import { useCatalog } from '../context/CatalogContext';
import { useRig } from '../context/RigContext';
import { fastVerdict } from '../lib/compatibility/fastCatalog';
import type { GameIndexItem, UserRigProfile } from '../types/catalog';

export function CompareRigsPage() {
  const { games, scoreMap } = useCatalog();
  const { rigs, activeRig } = useRig();

  const allChoices: UserRigProfile[] = useMemo(() => {
    const map = new Map<string, UserRigProfile>();
    for (const r of rigs) map.set(r.id, r);
    for (const p of DEFAULT_RIGS_PRESETS) if (!map.has(p.id)) map.set(p.id, p);
    return Array.from(map.values());
  }, [rigs]);

  const [rigAId, setRigAId] = useState<string>(activeRig.id);
  const [rigBId, setRigBId] = useState<string>(
    allChoices.find((r) => r.id !== activeRig.id)?.id ?? allChoices[0].id
  );
  const [query, setQuery] = useState('');
  const [peekGame, setPeekGame] = useState<GameIndexItem | null>(null);

  const rigA = allChoices.find((r) => r.id === rigAId) ?? activeRig;
  const rigB = allChoices.find((r) => r.id === rigBId) ?? allChoices[0];

  const stats = useMemo(() => {
    let aPlay = 0;
    let bPlay = 0;
    const bothPlayable: GameIndexItem[] = [];
    const q = query.trim().toLowerCase();

    for (const g of games) {
      const sc = scoreMap.get(g.id);
      const va = fastVerdict(sc, rigA);
      const vb = fastVerdict(sc, rigB);
      const aOk = va === 'OPTIMAL' || va === 'PLAYABLE';
      const bOk = vb === 'OPTIMAL' || vb === 'PLAYABLE';
      if (aOk) aPlay++;
      if (bOk) bPlay++;
      if (aOk && bOk && (!q || g.t.toLowerCase().includes(q))) {
        bothPlayable.push(g);
      }
    }
    return { aPlay, bPlay, bothPlayable };
  }, [games, scoreMap, rigA, rigB, query]);

  return (
    <div className="space-y-8">
      <section>
        <div className="inline-flex items-center gap-1.5 font-display text-xs font-extrabold italic tracking-wider text-[#00E5FF] uppercase">
          <GitCompare className="h-3.5 w-3.5" />
          Multi-Device &amp; Co-Op Finder
        </div>
        <h1 className="mt-1 font-display text-4xl sm:text-5xl font-black italic text-white uppercase sp-glitch-white">
          COMPARE DEVICES
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Compare two PCs side-by-side to find games both devices can run smoothly.
        </p>

        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="sp-min-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-sm font-extrabold italic text-[#00E5FF] uppercase">
                Device A
              </span>
              <select
                value={rigAId}
                onChange={(e) => setRigAId(e.target.value)}
                className="max-w-[230px] cursor-pointer border border-white/25 bg-[#08080F] px-2.5 py-1 text-xs text-white"
              >
                {allChoices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 text-xs text-slate-300">
              <div>GPU: <strong className="text-white">{GPU_MAP.get(rigA.gpuId)?.label}</strong></div>
              <div>CPU: <strong className="text-white">{CPU_MAP.get(rigA.cpuId)?.label}</strong></div>
              <div>RAM: <strong className="text-white">{rigA.ramGB} GB</strong> • Disk: <strong className="text-white">{rigA.storageFreeGB} GB</strong></div>
            </div>
            <div className="border-t border-white/10 pt-2 font-display text-sm font-extrabold italic text-[#22E56D] uppercase">
              {stats.aPlay.toLocaleString()} Playable Games
            </div>
          </div>

          <div className="sp-rec-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-sm font-extrabold italic text-[#FF1EE6] uppercase">
                Device B
              </span>
              <select
                value={rigBId}
                onChange={(e) => setRigBId(e.target.value)}
                className="max-w-[230px] cursor-pointer border border-white/25 bg-[#08080F] px-2.5 py-1 text-xs text-white"
              >
                {allChoices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 text-xs text-slate-300">
              <div>GPU: <strong className="text-white">{GPU_MAP.get(rigB.gpuId)?.label}</strong></div>
              <div>CPU: <strong className="text-white">{CPU_MAP.get(rigB.cpuId)?.label}</strong></div>
              <div>RAM: <strong className="text-white">{rigB.ramGB} GB</strong> • Disk: <strong className="text-white">{rigB.storageFreeGB} GB</strong></div>
            </div>
            <div className="border-t border-white/10 pt-2 font-display text-sm font-extrabold italic text-[#22E56D] uppercase">
              {stats.bPlay.toLocaleString()} Playable Games
            </div>
          </div>
        </div>
      </section>

      <section className="sp-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-black italic text-white uppercase">
            Games Both Can Run ({stats.bothPlayable.length.toLocaleString()})
          </h2>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter shared games..."
              className="w-full border border-white/25 bg-[#08080F] py-1.5 pr-3 pl-8 text-xs text-white"
            />
          </div>
        </div>

        {stats.bothPlayable.length > 0 && (
          <div className="overflow-x-auto border border-white/15">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead className="border-b border-white/15 bg-[#08080F] text-[11px] font-bold text-slate-400 uppercase">
                <tr>
                  <th className="px-3 py-2.5">Game</th>
                  <th className="px-3 py-2.5">{rigA.name}</th>
                  <th className="px-3 py-2.5">{rigB.name}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {stats.bothPlayable.slice(0, 8).map((g) => {
                  const sc = scoreMap.get(g.id);
                  return (
                    <tr key={g.id} className="hover:bg-white/[0.02]">
                      <td className="px-3 py-2.5 font-semibold text-white">
                        <Link to={`/game/${g.id}`} className="hover:text-[#00E5FF]">
                          {g.t}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5">
                        <VerdictBadge verdict={fastVerdict(sc, rigA)} compact />
                      </td>
                      <td className="px-3 py-2.5">
                        <VerdictBadge verdict={fastVerdict(sc, rigB)} compact />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.bothPlayable.slice(0, 12).map((g) => (
          <GameCard key={g.id} game={g} onQuickPeek={setPeekGame} />
        ))}
      </div>

      <QuickPeekDrawer game={peekGame} onClose={() => setPeekGame(null)} />
    </div>
  );
}
