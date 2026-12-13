import { CheckCircle2, Database, ShieldCheck } from 'lucide-react';
import { useCatalog } from '../context/CatalogContext';

export function AboutPage() {
  const { stats } = useCatalog();

  return (
    <div className="space-y-8">
      <div>
        <div className="inline-flex items-center gap-1.5 font-display text-xs font-extrabold italic tracking-wider text-[#00E5FF] uppercase">
          <ShieldCheck className="h-4 w-4" />
          Official Sources Only • Zero Piracy
        </div>
        <h1 className="mt-1 font-display text-4xl sm:text-5xl font-black italic text-white uppercase sp-glitch-white">
          OFFICIAL DATA SOURCES
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
          Every game title, description, genre, cover image, and PC hardware requirement in
          SPIDYSPEC is collected directly from official public storefronts and verified game
          directories—with zero download mirrors, torrents, or unofficial links.
        </p>
      </div>

      {stats && (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sp-min-card p-5">
            <div className="text-xs text-slate-400 uppercase">Verified Official Games</div>
            <div className="mt-1 font-mono-tabular text-3xl font-bold text-[#00E5FF]">
              {stats.canonicalGames.toLocaleString()}
            </div>
          </div>
          <div className="sp-rec-card p-5">
            <div className="text-xs text-slate-400 uppercase">Minimum + Recommended</div>
            <div className="mt-1 font-mono-tabular text-3xl font-bold text-white">
              {stats.gamesWithMinSpecs.toLocaleString()} / {stats.gamesWithRecSpecs.toLocaleString()}
            </div>
          </div>
          <div className="sp-panel p-5">
            <div className="text-xs text-slate-400 uppercase">Compliance Audit</div>
            <div className="mt-1 flex items-center gap-2 font-display text-2xl font-extrabold italic text-[#22E56D] uppercase">
              <CheckCircle2 className="h-6 w-6" />
              {stats.sanitizationAuditPassed ? 'PASSED' : 'FAILED'}
            </div>
          </div>
        </section>
      )}

      <section className="sp-panel p-6 space-y-4">
        <div className="flex items-center gap-2 font-display text-xl font-extrabold italic text-white uppercase">
          <Database className="h-5 w-5 text-[#00E5FF]" />
          Active Official APIs
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
          <div className="border border-white/15 bg-[#08080F] p-4">
            <div className="font-bold text-[#22E56D] uppercase">Steam Store Public API</div>
            <p className="mt-1 text-slate-300">
              Official publisher-submitted Minimum &amp; Recommended PC requirements, genres, release years, and store links.
            </p>
            {stats?.sources.steam && (
              <div className="mt-2 font-mono-tabular text-slate-400">
                Indexed games: <strong className="text-white">{stats.sources.steam.games?.toLocaleString()}</strong>
              </div>
            )}
          </div>
          <div className="border border-white/15 bg-[#08080F] p-4">
            <div className="font-bold text-[#22E56D] uppercase">FreeToGame Official Directory</div>
            <p className="mt-1 text-slate-300">
              Official free-to-play PC catalog entries with verified system requirements and store links.
            </p>
            {stats?.sources.freetogame && (
              <div className="mt-2 font-mono-tabular text-slate-400">
                Directory items: <strong className="text-white">{stats.sources.freetogame.games?.toLocaleString()}</strong>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
