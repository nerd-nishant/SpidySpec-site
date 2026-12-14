"""Official PC system requirements collector for SystemRequirementsLab (CYRI)."""

from __future__ import annotations

import concurrent.futures
import gzip
import html
import http.client
import io
import json
import re
import threading
import time
import urllib.request
from pathlib import Path
from typing import Any

from sanitizer import canonical_key, clean_official_title, clean_summary_text
from spec_parser import parse_html_requirements_block, parse_size_to_gb

CYRI_HOST = "www.systemrequirementslab.com"
CYRI_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

ALPHANUM_FILTERS = [str(d) for d in range(10)] + [chr(c) for c in range(ord("a"), ord("z") + 1)]

GAME_LIST_GENRE_HINTS: dict[str, list[str]] = {
    "/cyri/game-lists/first-person-shooters/1098": ["Shooter", "Action"],
    "/cyri/game-lists/third-person-shooters/1097": ["Shooter", "Action"],
    "/cyri/game-lists/battle-royale-games/1088": ["Shooter", "Action"],
    "/cyri/game-lists/battlefield-games/1010": ["Shooter", "Action"],
    "/cyri/game-lists/far-cry-games/1084": ["Shooter", "Adventure"],
    "/cyri/game-lists/incredible-indie-games/1100": ["Indie"],
    "/cyri/game-lists/sports-games/1006": ["Sports"],
    "/cyri/game-lists/best-free-to-play-pc-games/1102": ["Action", "MMO"],
    "/cyri/game-lists/assassins-creed-games/1011": ["Action", "Adventure"],
    "/cyri/game-lists/hitman-games/1103": ["Action", "Adventure"],
    "/cyri/game-lists/tom-clancy-games/1092": ["Shooter", "Action"],
    "/cyri/game-lists/virtual-reality-games/1051": ["Simulation", "Action"],
    "/cyri/game-lists/low-end-favorites/1046": ["Indie", "Action"],
    "/cyri/game-lists/most-popular-games/1069": ["Action"],
    "/cyri/game-lists/xbox-game-pass-games/1095": ["Action"],
    "/cyri/game-lists/im-batman/1075": ["Action", "Adventure"],
    "/cyri/game-lists/obsidian-entertainment-games/1087": ["RPG"],
    "/cyri/game-lists/star-wars-games/1079": ["Action", "Adventure"],
}

GENRE_KEYWORD_RULES: list[tuple[str, re.Pattern[str]]] = [
    (
        "Horror",
        re.compile(
            r"\b(horror|resident evil|silent hill|outlast|phasmophobia|amnesia|"
            r"layers of fear|dead space|dying light|fatal frame|slender|"
            r"five nights|poppy playtime|little nightmares|alien isolation|"
            r"until dawn|the quarry|dead by daylight|visage|scorn|madison|"
            r"sons of the forest|the forest|cronos)\b",
            re.I,
        ),
    ),
    (
        "Racing",
        re.compile(
            r"\b(racing|forza|need for speed|f1\b|dirt|gran turismo|motogp|"
            r"assetto corsa|rally|kart|trackmania|burnout|wrc\b|test drive|"
            r"the crew|wreckfest|f1 manager)\b",
            re.I,
        ),
    ),
    (
        "Sports",
        re.compile(
            r"\b(ea sports|fc 2\d|fifa|nba 2k|madden|wwe 2k|football|soccer|"
            r"basketball|tennis|golf|nhl|mlb|ufc|tony hawk|cricket|rugby|"
            r"efootball|rocket league|rematch)\b",
            re.I,
        ),
    ),
    (
        "Fighting",
        re.compile(
            r"\b(street fighter|tekken|mortal kombat|guilty gear|king of fighters|"
            r"fighterz|soulcalibur|blazblue|brawlhalla|multiversus|injustice|virtua fighter)\b",
            re.I,
        ),
    ),
    (
        "Shooter",
        re.compile(
            r"\b(shooter|fps|call of duty|battlefield|halo|counter-strike|"
            r"valorant|apex legends|doom|quake|sniper|wolfenstein|far cry|"
            r"crysis|titanfall|borderlands|stalker|s\.t\.a\.l\.k\.e\.r|escape from tarkov|"
            r"rainbow six|overwatch|destiny|left 4 dead|gears of war|max payne|"
            r"ready or not|insurgency|hell let loose|arma|half-life|bioshock|"
            r"ultrakill|delta force|helldivers|marvel rivals|the finals)\b",
            re.I,
        ),
    ),
    (
        "RPG",
        re.compile(
            r"\b(rpg|role-playing|witcher|elder scrolls|skyrim|oblivion|morrowind|"
            r"fallout|baldur|dragon age|mass effect|final fantasy|persona|diablo|"
            r"dark souls|elden ring|sekiro|bloodborne|nioh|cyberpunk|starfield|"
            r"kingdom come|monster hunter|tales of|like a dragon|path of exile|"
            r"grim dawn|divinity|pillars of eternity|metaphor|expedition 33|"
            r"dragons dogma|dragon's dogma|avowed|oblivion remastered)\b",
            re.I,
        ),
    ),
    (
        "Strategy",
        re.compile(
            r"\b(strategy|civilization|total war|age of empires|starcraft|xcom|"
            r"tactics|command & conquer|warhammer|anno\b|crusader kings|"
            r"europa universalis|hearts of iron|stellaris|frostpunk|manor lords|"
            r"company of heroes|cities: skylines|tropico|factorio|rimworld)\b",
            re.I,
        ),
    ),
    (
        "Simulation",
        re.compile(
            r"\b(simulator|simulation|tycoon|farming|flight|planet coaster|"
            r"planet zoo|the sims|powerwash|euro truck|american truck|"
            r"train sim|bus simulator|house flipper|kerbal|car mechanic|"
            r"supermarket|msfs|inzoi)\b",
            re.I,
        ),
    ),
    (
        "Sandbox",
        re.compile(
            r"\b(minecraft|terraria|sandbox|open world|open-world|garry's mod|"
            r"roblox|valheim|subnautica|no man's sky|rust\b|palworld|"
            r"enshrouded|astroneer|dune: awakening)\b",
            re.I,
        ),
    ),
    (
        "MMO",
        re.compile(
            r"\b(mmo|mmorpg|world of warcraft|runescape|guild wars|black desert|"
            r"warframe|lost ark|elder scrolls online|albion|throne and liberty)\b",
            re.I,
        ),
    ),
    (
        "Adventure",
        re.compile(
            r"\b(adventure|tomb raider|uncharted|life is strange|walking dead|"
            r"it takes two|split fiction|a way out|spider-man|arkham|god of war|"
            r"horizon|ghost of tsushima|red dead|grand theft auto|assassin's creed|"
            r"alan wake|plague tale|hellblade|hollow knight|outer wilds|indiana jones|"
            r"last of us|death stranding)\b",
            re.I,
        ),
    ),
    (
        "Action",
        re.compile(
            r"\b(action|devil may cry|bayonetta|ninja gaiden|metal gear|hitman|"
            r"splinter cell|sifu|hades|dead cells|yakuza|black myth|wukong|"
            r"armored core|space marine|sekiro|batman|mafia|cyberpunk|elden ring|"
            r"grand theft auto|god of war)\b",
            re.I,
        ),
    ),
]


def infer_cyri_genres(title: str, description: str = "", seed_genres: list[str] | None = None) -> list[str]:
    """Combine list metadata and title/summary keyword cues into normalized catalog genres."""
    out: list[str] = []
    for gen in seed_genres or []:
        if gen not in out:
            out.append(gen)

    combined = f"{title} {description}"
    for genre_name, pattern in GENRE_KEYWORD_RULES:
        if pattern.search(combined) and genre_name not in out:
            out.append(genre_name)

    return (out[:4] or ["Action"])


class _CyriHttpPool:
    """Thread-local HTTP keep-alive client with gzip decompression for CYRI."""

    def __init__(self) -> None:
        self._local = threading.local()

    def _get_conn(self) -> http.client.HTTPSConnection:
        conn = getattr(self._local, "conn", None)
        if conn is None:
            conn = http.client.HTTPSConnection(CYRI_HOST, timeout=16)
            self._local.conn = conn
        return conn

    def _reset_conn(self) -> None:
        conn = getattr(self._local, "conn", None)
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass
            self._local.conn = None

    def get_text(self, path: str, retries: int = 2) -> tuple[int, str]:
        req_path = path if path.startswith("/") else "/" + path
        headers = {
            "User-Agent": CYRI_USER_AGENT,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Encoding": "gzip",
            "Accept-Language": "en-US,en;q=0.9",
        }
        last_status = 0
        for attempt in range(retries + 1):
            try:
                conn = self._get_conn()
                conn.request("GET", req_path, headers=headers)
                resp = conn.getresponse()
                raw = resp.read()
                last_status = resp.status
                if resp.status == 200:
                    if (resp.getheader("Content-Encoding") or "").lower() == "gzip":
                        raw = gzip.GzipFile(fileobj=io.BytesIO(raw)).read()
                    return 200, raw.decode("utf-8", errors="replace")
                if resp.status in (403, 404, 410, 429):
                    return resp.status, ""
            except Exception:
                self._reset_conn()
            if attempt < retries:
                time.sleep(0.5 * (attempt + 1))
        return last_status, ""


def _parse_json_ld_block(html_text: str) -> dict[str, Any]:
    for m in re.finditer(r'<script[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', html_text, re.S | re.I):
        try:
            data = json.loads(m.group(1).strip())
            if isinstance(data, dict) and data.get("@type") == "VideoGame":
                return data
        except Exception:
            continue
    return {}


def _requirements_from_json_ld(ld: dict[str, Any]) -> dict[str, Any]:
    spec: dict[str, Any] = {}
    if isinstance(ld.get("processorRequirements"), str) and ld["processorRequirements"].strip():
        spec["cpu"] = html.unescape(ld["processorRequirements"].strip())
    if isinstance(ld.get("operatingSystem"), str) and ld["operatingSystem"].strip():
        spec["os"] = html.unescape(ld["operatingSystem"].strip())
    if isinstance(ld.get("memoryRequirements"), str) and ld["memoryRequirements"].strip():
        mem = html.unescape(ld["memoryRequirements"].strip())
        spec["ram"] = mem
        ram_gb = parse_size_to_gb(mem)
        if ram_gb is not None:
            spec["ramGB"] = ram_gb
    if isinstance(ld.get("storageRequirements"), str) and ld["storageRequirements"].strip():
        sto = html.unescape(ld["storageRequirements"].strip())
        spec["storage"] = sto
        st_gb = parse_size_to_gb(sto)
        if st_gb is not None:
            spec["storageGB"] = st_gb
    return {"minimum": spec} if len(spec) >= 2 else {}


def _extract_boxshot(html_text: str) -> str | None:
    m = re.search(r'<img[^>]*class=["\'][^"\']*box-shot[^"\']*["\'][^>]*src=["\']([^"\']+)["\']', html_text, re.I)
    if not m:
        m = re.search(r'<img[^>]*src=["\']([^"\']*boxshots[^"\']+)["\'][^>]*class=["\'][^"\']*box-shot[^"\']*["\']', html_text, re.I)
    if not m:
        m = re.search(r'<meta[^>]*property=["\']og:image["\'][^>]*content=["\']([^"\']*boxshots[^"\']+)["\']', html_text, re.I)
    if not m:
        return None
    url = m.group(1).strip()
    if "ThumbsIcon" in url:
        return None
    return url.replace("http://", "https://", 1) if url.startswith("http://") else url


def _extract_prose_description_and_year(html_text: str, title: str) -> tuple[str, int | None]:
    best_desc = ""
    found_year: int | None = None

    for raw_p in re.findall(r"<p(?:\s[^>]*)?>(.*?)</p>", html_text, re.S | re.I):
        text = re.sub(r"<[^>]+>", " ", raw_p)
        text = re.sub(r"\s+", " ", html.unescape(text)).strip()
        lower = text.lower()
        if len(text) < 45:
            continue
        if (
            "runs millions of pc requirements tests" in lower
            or "test your specs and rate your gaming pc" in lower
            or "18 and over" in lower
            or "cookie" in lower
            or "javascript" in lower
            or "click here to see" in lower
        ):
            continue

        if found_year is None:
            ym = re.search(
                r"(?:released|launched|came out|coming out|releases)[^.\n]{0,45}\b(199\d|20[0-2]\d)\b",
                text,
                re.I,
            )
            if ym:
                found_year = int(ym.group(1))

        if not best_desc:
            best_desc = text

    return clean_summary_text(best_desc, title), found_year


def parse_cyri_page(
    html_text: str,
    cyri_id: int,
    slug: str,
    fallback_title: str = "",
) -> dict[str, Any] | None:
    """Parse a SystemRequirementsLab CYRI requirements page into normalized game metadata."""
    if not html_text:
        return None

    ld = _parse_json_ld_block(html_text)
    raw_title = ""
    if isinstance(ld.get("name"), str) and ld["name"].strip():
        raw_title = ld["name"].strip()
    else:
        h1_m = re.search(r"<h1[^>]*>(.*?)</h1>", html_text, re.S | re.I)
        if h1_m:
            raw_title = re.sub(r"<[^>]+>", "", h1_m.group(1)).strip()
    if not raw_title:
        raw_title = fallback_title

    raw_title = re.sub(r"\s+System\s+Requirements\s*$", "", raw_title, flags=re.I).strip()
    title = clean_official_title(raw_title)
    if not title:
        return None

    reqs: dict[str, Any] = {}
    an_idx = html_text.find('id="cyri-original-analysis"')
    if an_idx != -1:
        analysis = html_text[an_idx : min(len(html_text), an_idx + 15000)]
        # Strip HTML comments so commented-out buttons never affect section matching
        analysis = re.sub(r"<!--.*?-->", "", analysis, flags=re.S)
        # Bound before footer/related-article sections if present
        bound_m = re.search(r'id="(?:my-latency|most-popular-games)"|<footer\b', analysis, re.I)
        if bound_m:
            analysis = analysis[: bound_m.start()]

        rec_split = re.search(
            r"<h2\b[^>]*>(?:(?!</h2).)*?Recommended(?:\s+System)?\s+Requirements(?:(?!</h2).)*?</h2>",
            analysis,
            re.S | re.I,
        )
        if rec_split:
            min_chunk = analysis[: rec_split.start()]
            rec_chunk = analysis[rec_split.end() :]
            # Stop rec_chunk at any subsequent heading (e.g. Ultra / Competitive / drivers)
            next_h2 = re.search(r"<h[23]\b", rec_chunk, re.I)
            if next_h2:
                rec_chunk = rec_chunk[: next_h2.start()]
        else:
            min_chunk = analysis
            rec_chunk = ""

        min_ul = re.search(r"<ul[^>]*>(.*?)</ul>", min_chunk, re.S | re.I)
        if min_ul:
            parsed_min = parse_html_requirements_block(min_ul.group(1))
            if parsed_min:
                reqs["minimum"] = parsed_min

        if rec_chunk:
            rec_ul = re.search(r"<ul[^>]*>(.*?)</ul>", rec_chunk, re.S | re.I)
            if rec_ul:
                parsed_rec = parse_html_requirements_block(rec_ul.group(1))
                if parsed_rec:
                    reqs["recommended"] = parsed_rec

    if not reqs and ld:
        reqs = _requirements_from_json_ld(ld)

    # Require at least two core specs in minimum or recommended block
    richness = sum(
        1
        for tier in ("minimum", "recommended")
        for k in ("cpu", "gpu", "ramGB", "storageGB", "os")
        if (reqs.get(tier) or {}).get(k) is not None
    )
    if richness < 2:
        return None

    description, year = _extract_prose_description_and_year(html_text, title)
    cover = _extract_boxshot(html_text)
    if not cover and isinstance(ld.get("image"), str) and "boxshots" in ld["image"]:
        cover = ld["image"].replace("http://", "https://", 1)

    return {
        "cyriId": cyri_id,
        "slug": slug,
        "title": title,
        "year": year,
        "coverImage": cover,
        "description": description,
        "officialUrl": f"https://{CYRI_HOST}/cyri/requirements/{slug}/{cyri_id}",
        "requirements": reqs,
    }


def _extract_req_tuples(html_text: str) -> list[tuple[int, str, str]]:
    """Extract (cyri_id, slug, title_hint) from CYRI anchor tags."""
    out: list[tuple[int, str, str]] = []
    pat = re.compile(
        r'<a[^>]+href=["\'](?:https?://[^"\']+)?(?:/cyri)?/requirements/([^"\'/]+)/(\d+)["\'][^>]*>(.*?)</a>',
        re.S | re.I,
    )
    for m in pat.finditer(html_text):
        slug = m.group(1).strip()
        cid = int(m.group(2))
        inner = re.sub(r"<[^>]+>", " ", m.group(3))
        inner = re.sub(r"\s+", " ", html.unescape(inner)).strip()
        inner = re.sub(r"\s+System\s+Requirements\s*$", "", inner, flags=re.I).strip()
        out.append((cid, slug, inner))
    return out


def discover_cyri_directory(
    pool: _CyriHttpPool,
    cache_dir: Path,
    steam_priority_keys: dict[str, int],
) -> tuple[list[dict[str, Any]], dict[int, list[str]]]:
    """Discover CYRI game URLs & curated genre hints sorted by popularity and recency."""
    dir_cache = cache_dir / "cyri_directory"
    dir_cache.mkdir(parents=True, exist_ok=True)
    index_cache_file = dir_cache / "directory_index.json"

    use_cached = (
        index_cache_file.exists()
        and (time.time() - index_cache_file.stat().st_mtime) < 12 * 3600
    )
    if use_cached:
        payload = json.loads(index_cache_file.read_text(encoding="utf-8"))
        entries = payload.get("entries") or []
        list_genres = {int(k): v for k, v in (payload.get("listGenres") or {}).items()}
        return entries, list_genres

    by_id: dict[int, dict[str, Any]] = {}
    list_genres: dict[int, list[str]] = {}

    def register(cid: int, slug: str, title: str, priority: int) -> None:
        cur = by_id.get(cid)
        if cur is None:
            by_id[cid] = {
                "id": cid,
                "slug": slug,
                "title": title or slug.replace("-", " ").title(),
                "priority": priority,
            }
        else:
            if priority < cur["priority"]:
                cur["priority"] = priority
            if title and (not cur["title"] or len(title) > len(cur["title"])):
                cur["title"] = title

    # 1. CYRI Homepage Most Popular Games
    st_home, home_html = pool.get_text("/cyri")
    if st_home == 200:
        for cid, slug, t in _extract_req_tuples(home_html):
            register(cid, slug, t, priority=0)

    # 2. Curated CYRI Game-Lists (direct genre + popularity signals)
    def fetch_list(path: str) -> tuple[str, str]:
        st, txt = pool.get_text(path)
        return path, txt if st == 200 else ""

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        for list_path, html_txt in ex.map(fetch_list, list(GAME_LIST_GENRE_HINTS.keys())):
            if not html_txt:
                continue
            genres = GAME_LIST_GENRE_HINTS[list_path]
            for cid, slug, t in _extract_req_tuples(html_txt):
                register(cid, slug, t, priority=1)
                lg = list_genres.setdefault(cid, [])
                for g in genres:
                    if g not in lg:
                        lg.append(g)

    # 3. CYRI All-Games A-Z + 0-9 live directory (captures newest 2026 titles too)
    def fetch_alpha(flt: str) -> str:
        st, txt = pool.get_text(f"/all-games-list/?filter={flt}")
        return txt if st == 200 else ""

    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
        for html_txt in ex.map(fetch_alpha, ALPHANUM_FILTERS):
            if not html_txt:
                continue
            for cid, slug, t in _extract_req_tuples(html_txt):
                k = canonical_key(t or slug)
                prio = 2 if k in steam_priority_keys else 3
                register(cid, slug, t, priority=prio)

    # 4. Also merge /sitemap.xml URLs if any entries weren't linked in A-Z pages
    st_sm, sm_xml = pool.get_text("/sitemap.xml")
    if st_sm == 200 and sm_xml:
        for slug, cid_str in re.findall(
            r"<loc>https://www\.systemrequirementslab\.com/cyri/requirements/([^/<]+)/(\d+)</loc>",
            sm_xml,
        ):
            cid = int(cid_str)
            if cid not in by_id:
                k = canonical_key(slug.replace("-", " "))
                prio = 2 if k in steam_priority_keys else 3
                register(cid, slug, slug.replace("-", " ").title(), priority=prio)

    entries = sorted(by_id.values(), key=lambda e: (e["priority"], -e["id"]))
    if entries:
        index_cache_file.write_text(
            json.dumps({"entries": entries, "listGenres": list_genres}, ensure_ascii=False),
            encoding="utf-8",
        )
    elif index_cache_file.exists():
        payload = json.loads(index_cache_file.read_text(encoding="utf-8"))
        entries = payload.get("entries") or []
        list_genres = {int(k): v for k, v in (payload.get("listGenres") or {}).items()}
    return entries, list_genres


def collect_cyri_games(
    cache_dir: Path,
    steam_priority_keys: dict[str, int],
    fetch_limit: int = 200,
    workers: int = 5,
) -> tuple[list[dict[str, Any]], int, int]:
    """Discover and fetch cached + live CYRI game requirement records."""
    cyri_cache = cache_dir / "cyri"
    cyri_cache.mkdir(parents=True, exist_ok=True)
    pool = _CyriHttpPool()

    entries, list_genres = discover_cyri_directory(pool, cache_dir, steam_priority_keys)
    print(f"[CYRI] Discovered {len(entries)} CYRI directory entries (live fetch budget: {fetch_limit}).", flush=True)

    # First load already-cached records cleanly
    results_by_id: dict[int, dict[str, Any]] = {}
    for cache_file in sorted(cyri_cache.glob("*.json")):
        if not cache_file.stem.isdigit():
            continue
        try:
            rec = json.loads(cache_file.read_text(encoding="utf-8"))
            if isinstance(rec, dict) and rec.get("title"):
                cid = int(cache_file.stem)
                rec["listGenres"] = list_genres.get(cid, [])
                results_by_id[cid] = rec
        except Exception:
            continue

    to_fetch = [e for e in entries if e["id"] not in results_by_id and not (cyri_cache / f"{e['id']}.json").exists()]
    to_fetch = to_fetch[: max(0, fetch_limit)]

    live_fetched = 0
    if to_fetch:
        lock = threading.Lock()
        rate_limited = threading.Event()
        completed_count = 0

        def worker(entry: dict[str, Any]) -> dict[str, Any] | None:
            nonlocal completed_count
            if rate_limited.is_set():
                return None
            time.sleep(0.2)
            cid = entry["id"]
            slug = entry["slug"]
            cache_file = cyri_cache / f"{cid}.json"
            st, body = pool.get_text(f"/cyri/requirements/{slug}/{cid}")
            if st in (403, 429):
                rate_limited.set()
                return None
            parsed: dict[str, Any] | None = None
            if st == 200 and body:
                parsed = parse_cyri_page(body, cid, slug, fallback_title=entry.get("title") or "")
            if parsed:
                cache_file.write_text(json.dumps(parsed, ensure_ascii=False), encoding="utf-8")
                parsed["listGenres"] = list_genres.get(cid, [])
            elif st in (200, 404, 410):
                # Cache empty marker only for valid 200/404/410 pages with missing specs
                cache_file.write_text("{}", encoding="utf-8")

            with lock:
                completed_count += 1
                if completed_count % 250 == 0 or completed_count == len(to_fetch):
                    print(f"[CYRI] Progress: {completed_count}/{len(to_fetch)} fetched...", flush=True)
            return parsed

        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
            for item in ex.map(worker, to_fetch):
                if item:
                    results_by_id[item["cyriId"]] = item
                    live_fetched += 1

    # Preserve discovery priority order
    priority_rank = {e["id"]: idx for idx, e in enumerate(entries)}
    ordered = sorted(
        results_by_id.values(),
        key=lambda r: (priority_rank.get(r["cyriId"], 999999), -r["cyriId"]),
    )
    print(f"[CYRI] Total CYRI games ready: {len(ordered)} (live added this run: {live_fetched}).", flush=True)
    return ordered, len(entries), live_fetched
