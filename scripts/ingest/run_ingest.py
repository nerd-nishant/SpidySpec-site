"""Official PC game catalog ingestion pipeline.

Collects verified PC game titles, official descriptions, cover artwork,
and Minimum/Recommended system requirements exclusively from official
public APIs and hardware requirement directories:
  1. Steam Store API (Top Sellers, Popular PC Games & AppDetails)
  2. FreeToGame Official PC Directory API
  3. SystemRequirementsLab (CYRI) PC Requirements Directory
"""

from __future__ import annotations

import concurrent.futures
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

from cyri_source import collect_cyri_games, infer_cyri_genres
from sanitizer import (
    canonical_key,
    clean_official_title,
    clean_summary_text,
    contains_forbidden_references,
    slugify,
)
from spec_parser import parse_freetogame_requirements, parse_steam_requirements

ROOT_DIR = Path(__file__).resolve().parents[2]
CACHE_DIR = ROOT_DIR / "scripts" / "ingest" / "cache"
OUT_DIR = ROOT_DIR / "public" / "data"
SHARDS_DIR = OUT_DIR / "shards"

USER_AGENT = "SpidySpecOfficialCatalog/2.0 (+PC-Requirements-Checker)"
SHARD_SIZE = 500

# Flagship & iconic official PC titles guaranteed in the catalog
FEATURED_STEAM_APPIDS = [
    1817070,  # Marvel's Spider-Man Remastered
    1817190,  # Marvel's Spider-Man: Miles Morales
    2651280,  # Marvel's Spider-Man 2
    1091500,  # Cyberpunk 2077
    1245620,  # Elden Ring
    1174180,  # Red Dead Redemption 2
    271590,   # Grand Theft Auto V
    292030,   # The Witcher 3: Wild Hunt
    1593500,  # God of War
    2322010,  # God of War Ragnarök
    990080,   # Hogwarts Legacy
    1086940,  # Baldur's Gate 3
    2358720,  # Black Myth: Wukong
    1551360,  # Forza Horizon 5
    2215430,  # Ghost of Tsushima DIRECTOR'S CUT
    2050650,  # Resident Evil 4
    730,      # Counter-Strike 2
    553850,   # HELLDIVERS 2
    1623730,  # Palworld
    367520,   # Hollow Knight
    1145360,  # Hades
    814380,   # Sekiro: Shadows Die Twice
    782330,   # DOOM Eternal
    1172470,  # Apex Legends
    1716740,  # Starfield
    397540,   # Borderlands 3
    870780,   # Control Ultimate Edition
    1151640,  # Horizon Zero Dawn
    1259420,  # Days Gone
    1850570,  # DEATH STRANDING DIRECTOR'S CUT
    208650,   # Batman: Arkham Knight
    105600,   # Terraria
    413150,   # Stardew Valley
    1672970,  # Minecraft Dungeons
    2379780,  # Balatro
    1938090,  # Call of Duty
    2515020,  # FINAL FANTASY XVI
    2909400,  # FINAL FANTASY VII REBIRTH
    1449850,  # Yu-Gi-Oh! Master Duel
    578080,   # PUBG: BATTLEGROUNDS
    252490,   # Rust
    1085660,  # Destiny 2
    230410,   # Warframe
    1888930,  # The Last of Us Part I
    2246340,  # Monster Hunter Wilds
    2622380,  # Elden Ring Nightreign
    1240440,  # Halo Infinite
    2195250,  # EA SPORTS FC 24
    2669320,  # EA SPORTS FC 25
    1222670,  # The Sims 4
    1326470,  # Sons Of The Forest
    1966720,  # Lethal Company
    892970,   # Valheim
    1144200,  # Ready or Not
    268910,   # Cuphead
    381210,   # Dead by Daylight
    582010,   # Monster Hunter: World
    49520,    # Borderlands 2
    218620,   # PAYDAY 2
    275850,   # No Man's Sky
    1903340,  # Clair Obscur: Expedition 33
    2161700,  # Persona 3 Reload
    1687950,  # Persona 5 Royal
    1462040,  # FINAL FANTASY VII REMAKE INTERGRADE
    2399830,  # ARK: Survival Ascended
    1517290,  # Battlefield 2042
    1238810,  # Battlefield V
    1811260,  # EA SPORTS FIFA 23
    1363080,  # Manor Lords
    1794680,  # Vampire Survivors
    1196590,  # Resident Evil Village
    883710,   # Resident Evil 2
    1172620,  # Sea of Thieves
    1203220,  # NARAKA: BLADEPOINT
    359550,   # Tom Clancy's Rainbow Six Siege
    440,      # Team Fortress 2
    570,      # Dota 2
    227300,   # Euro Truck Simulator 2
    294100,   # RimWorld
    648800,   # Raft
    242760,   # The Forest
    526870,   # Satisfactory
    427520,   # Factorio
]

GENRE_NORMALIZE = {
    "action": "Action",
    "adventure": "Adventure",
    "arcade": "Arcade",
    "casual": "Casual",
    "fighting": "Fighting",
    "horror": "Horror",
    "indie": "Indie",
    "massively multiplayer": "MMO",
    "mmo": "MMO",
    "mmorpg": "MMO",
    "moba": "Strategy",
    "puzzle": "Puzzle",
    "racing": "Racing",
    "rpg": "RPG",
    "sandbox": "Sandbox",
    "sci-fi": "Sci-Fi",
    "shooter": "Shooter",
    "simulation": "Simulation",
    "sports": "Sports",
    "strategy": "Strategy",
    "survival": "Survival",
    "battle royale": "Shooter",
    "card game": "Strategy",
}


def http_get_json(url: str, timeout: int = 20, retries: int = 3) -> Any:
    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
                return json.loads(raw)
        except urllib.error.HTTPError as exc:
            last_err = exc
            if exc.code in (400, 404):
                raise
            time.sleep(1.5 * (attempt + 1))
        except Exception as exc:
            last_err = exc
            time.sleep(1.2 * (attempt + 1))
    raise RuntimeError(f"Failed GET {url}: {last_err}")


def discover_steam_appids(target_search_pages: int = 5) -> list[int]:
    """Collect official Steam PC App IDs from featured list, Steam top sellers, and SteamSpy."""
    ordered: list[int] = list(FEATURED_STEAM_APPIDS)
    seen = set(ordered)

    # 1. Official Steam Store PC Game Search (sorted by Top Sellers)
    for page_idx in range(target_search_pages):
        start = page_idx * 100
        url = f"https://store.steampowered.com/search/results/?query=&start={start}&count=100&category1=998&filter=topsellers&json=1"
        try:
            data = http_get_json(url, timeout=15, retries=2)
            for item in data.get("items") or []:
                logo = item.get("logo") or ""
                m = re.search(r"steam/apps/(\d+)/", logo)
                if m:
                    appid = int(m.group(1))
                    if appid not in seen:
                        seen.add(appid)
                        ordered.append(appid)
        except Exception as exc:
            print(f"[SteamSearch] Page {page_idx} warning: {exc}", flush=True)

    # 2. Official Steam Featured Categories
    try:
        feat = http_get_json("https://store.steampowered.com/api/featuredcategories/?cc=US&l=english", timeout=15, retries=2)
        for cat_key in ("top_sellers", "new_releases", "coming_soon", "specials"):
            block = feat.get(cat_key) or {}
            for item in block.get("items") or []:
                appid = item.get("id")
                if isinstance(appid, int) and appid not in seen:
                    seen.add(appid)
                    ordered.append(appid)
    except Exception as exc:
        print(f"[SteamFeatured] Warning: {exc}", flush=True)

    # 3. SteamSpy Top 3000 official Steam App IDs + title lookup map
    for spy_page in range(3):
        try:
            spy_cache = CACHE_DIR / "steam_directory" / f"steamspy_page{spy_page}.json"
            if spy_cache.exists():
                spy = json.loads(spy_cache.read_text(encoding="utf-8"))
            else:
                spy = http_get_json(f"https://steamspy.com/api.php?request=all&page={spy_page}", timeout=20, retries=2)
                spy_cache.parent.mkdir(parents=True, exist_ok=True)
                spy_cache.write_text(json.dumps(spy), encoding="utf-8")
            for appid_str in spy.keys():
                if appid_str.isdigit():
                    appid = int(appid_str)
                    if appid not in seen:
                        seen.add(appid)
                        ordered.append(appid)
        except Exception as exc:
            print(f"[SteamSpy] Page {spy_page} warning: {exc}", flush=True)

    # Include already-cached official Steam entries
    steam_cache_dir = CACHE_DIR / "steam"
    if steam_cache_dir.exists():
        for p in sorted(steam_cache_dir.glob("*.json")):
            if p.stem.isdigit():
                aid = int(p.stem)
                if aid not in seen:
                    seen.add(aid)
                    ordered.append(aid)

    return ordered


def fetch_steam_app(appid: int) -> dict[str, Any] | None:
    """Fetch & cache official Steam Store appdetails for a single App ID."""
    cache_file = CACHE_DIR / "steam" / f"{appid}.json"
    if cache_file.exists():
        data = json.loads(cache_file.read_text(encoding="utf-8"))
        return data or None

    url = f"https://store.steampowered.com/api/appdetails?appids={appid}&l=english"
    try:
        payload = http_get_json(url, timeout=15, retries=2)
        entry = payload.get(str(appid), {})
        if entry.get("success") and isinstance(entry.get("data"), dict):
            d = entry["data"]
            if d.get("type") and d.get("type") != "game":
                cache_file.parent.mkdir(parents=True, exist_ok=True)
                cache_file.write_text("{}", encoding="utf-8")
                return None

            # Filter out adult-only content descriptors (Steam descriptor id 3 = Adult Only)
            desc_ids = (d.get("content_descriptors") or {}).get("ids") or []
            if 3 in desc_ids:
                cache_file.parent.mkdir(parents=True, exist_ok=True)
                cache_file.write_text("{}", encoding="utf-8")
                return None

            compact = {
                "appid": appid,
                "name": d.get("name"),
                "short_description": d.get("short_description"),
                "header_image": d.get("header_image"),
                "screenshots": [s.get("path_thumbnail") or s.get("path_full") for s in (d.get("screenshots") or [])[:3]],
                "genres": [g.get("description") for g in (d.get("genres") or []) if g.get("description")],
                "categories": [c.get("description") for c in (d.get("categories") or []) if c.get("description")],
                "release_date": (d.get("release_date") or {}).get("date"),
                "requirements": parse_steam_requirements(d.get("pc_requirements")),
            }
            cache_file.parent.mkdir(parents=True, exist_ok=True)
            cache_file.write_text(json.dumps(compact, ensure_ascii=False), encoding="utf-8")
            return compact

        cache_file.parent.mkdir(parents=True, exist_ok=True)
        cache_file.write_text("{}", encoding="utf-8")
        return None
    except Exception:
        return None


def fetch_freetogame_item(game_id: int) -> dict[str, Any] | None:
    cache_file = CACHE_DIR / "freetogame" / f"{game_id}.json"
    if cache_file.exists():
        data = json.loads(cache_file.read_text(encoding="utf-8"))
        return data or None

    try:
        d = http_get_json(f"https://www.freetogame.com/api/game?id={game_id}", timeout=12, retries=2)
        if not isinstance(d, dict) or not d.get("title"):
            return None
        cache_file.parent.mkdir(parents=True, exist_ok=True)
        cache_file.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
        return d
    except Exception:
        return None


def fetch_all_freetogame() -> list[dict[str, Any]]:
    print("[FreeToGame] Fetching official PC directory...", flush=True)
    list_cache = CACHE_DIR / "freetogame" / "_list.json"
    if list_cache.exists():
        items = json.loads(list_cache.read_text(encoding="utf-8"))
    else:
        items = http_get_json("https://www.freetogame.com/api/games?platform=pc", timeout=15, retries=3)
        list_cache.parent.mkdir(parents=True, exist_ok=True)
        list_cache.write_text(json.dumps(items, ensure_ascii=False), encoding="utf-8")

    ids = [int(x["id"]) for x in items if isinstance(x, dict) and x.get("id")]
    print(f"[FreeToGame] Fetching details for {len(ids)} official PC titles...", flush=True)
    results: list[dict[str, Any]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        for res in pool.map(fetch_freetogame_item, ids):
            if res:
                results.append(res)
    print(f"[FreeToGame] Collected {len(results)} titles.", flush=True)
    return results


def _year_from_date(date_str: str | None) -> int | None:
    if not date_str:
        return None
    m = re.search(r"\b(199\d|20[0-2]\d)\b", str(date_str))
    return int(m.group(1)) if m else None


def normalize_genres(raw_names: list[str], extra_text: str = "") -> list[str]:
    out: list[str] = []
    for name in raw_names:
        norm = GENRE_NORMALIZE.get(name.strip().lower())
        if norm and norm not in out:
            out.append(norm)
    lower = extra_text.lower()
    if "sandbox" in lower or "open world" in lower:
        if "Sandbox" not in out:
            out.append("Sandbox")
    if "horror" in lower and "Horror" not in out:
        out.append("Horror")
    if ("fps" in lower or "shooter" in lower) and "Shooter" not in out:
        out.append("Shooter")
    return out[:4]


def _spec_richness(reqs: dict[str, Any]) -> int:
    score = 0
    for tier in ("minimum", "recommended"):
        block = reqs.get(tier) or {}
        for k in ("cpu", "gpu", "ramGB", "storageGB", "os"):
            if block.get(k) is not None:
                score += 1
    return score


def _merge_specs(primary: dict[str, Any], secondary: dict[str, Any]) -> dict[str, Any]:
    out = {
        "minimum": dict(primary.get("minimum") or {}),
        "recommended": dict(primary.get("recommended") or {}),
    }
    for tier in ("minimum", "recommended"):
        sec_block = secondary.get(tier) or {}
        for k, v in sec_block.items():
            if out[tier].get(k) is None and v is not None:
                out[tier][k] = v
    return {k: v for k, v in out.items() if v}


def write_outputs(games: list[dict[str, Any]], stats: dict[str, Any]) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    SHARDS_DIR.mkdir(parents=True, exist_ok=True)
    for old in SHARDS_DIR.glob("shard-*.json"):
        old.unlink()

    # Keep flagship/featured order first, then newest release year
    featured_rank = {aid: i for i, aid in enumerate(FEATURED_STEAM_APPIDS)}
    games.sort(
        key=lambda g: (
            0 if (g.get("steamAppId") in featured_rank or g.get("pinnedUpcoming")) else 1,
            featured_rank.get(g.get("steamAppId") or -1, 9999),
            -(g.get("year") or 0),
            g["title"].lower(),
        )
    )

    used_slugs: set[str] = set()
    index_entries: list[dict[str, Any]] = []
    shards: dict[int, list[dict[str, Any]]] = {}
    genre_counts: dict[str, int] = {}
    with_min_specs = 0
    with_rec_specs = 0

    for idx, g in enumerate(games):
        base_slug = slugify(g["title"])
        slug = base_slug
        suffix = 2
        while slug in used_slugs:
            slug = f"{base_slug}-{suffix}"
            suffix += 1
        used_slugs.add(slug)

        shard_id = idx // SHARD_SIZE
        reqs = g.get("requirements") or {}
        mn = reqs.get("minimum") or {}
        rc = reqs.get("recommended") or {}
        if mn:
            with_min_specs += 1
        if rc:
            with_rec_specs += 1

        for gen in g.get("genres") or []:
            genre_counts[gen] = genre_counts.get(gen, 0) + 1

        compact_min = {
            k: v
            for k, v in {
                "cpu": mn.get("cpu"),
                "gpu": mn.get("gpu"),
                "ram": mn.get("ramGB"),
                "sto": mn.get("storageGB"),
                "os": mn.get("os"),
            }.items()
            if v is not None
        }
        compact_rec = {
            k: v
            for k, v in {
                "cpu": rc.get("cpu"),
                "gpu": rc.get("gpu"),
                "ram": rc.get("ramGB"),
                "sto": rc.get("storageGB"),
                "os": rc.get("os"),
            }.items()
            if v is not None
        }

        index_entries.append(
            {
                "id": slug,
                "t": g["title"],
                "y": g.get("year"),
                "g": g.get("genres") or [],
                "c": g.get("coverImage"),
                "s": g.get("sources") or [],
                "aid": g.get("steamAppId"),
                "sh": shard_id,
                "min": compact_min or None,
                "rec": compact_rec or None,
            }
        )

        shards.setdefault(shard_id, []).append(
            {
                "id": slug,
                "title": g["title"],
                "year": g.get("year"),
                "postDate": g.get("releaseDate"),
                "earlyAccess": g.get("earlyAccess", False),
                "genres": g.get("genres") or [],
                "sources": g.get("sources") or [],
                "coverImage": g.get("coverImage"),
                "screenshots": g.get("screenshots") or [],
                "description": g["description"],
                "steamAppId": g.get("steamAppId"),
                "officialUrl": g.get("officialUrl"),
                "requirements": reqs,
            }
        )

    for shard_id, items in shards.items():
        shard_path = SHARDS_DIR / f"shard-{shard_id:03d}.json"
        shard_path.write_text(json.dumps(items, ensure_ascii=False), encoding="utf-8")

    (OUT_DIR / "catalog-index.json").write_text(
        json.dumps(index_entries, ensure_ascii=False),
        encoding="utf-8",
    )

    stats_out = {
        **stats,
        "canonicalGames": len(games),
        "gamesWithMinSpecs": with_min_specs,
        "gamesWithRecSpecs": with_rec_specs,
        "shardCount": len(shards),
        "shardSize": SHARD_SIZE,
        "genres": dict(sorted(genre_counts.items(), key=lambda kv: (-kv[1], kv[0]))),
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }

    audit_violations: list[dict[str, Any]] = []
    for json_file in [OUT_DIR / "catalog-index.json", *sorted(SHARDS_DIR.glob("shard-*.json"))]:
        hits = contains_forbidden_references(json_file.read_text(encoding="utf-8"))
        if hits:
            audit_violations.append({"file": json_file.name, "hits": hits})

    stats_out["sanitizationAuditPassed"] = len(audit_violations) == 0
    stats_out["auditViolations"] = audit_violations
    (OUT_DIR / "stats.json").write_text(json.dumps(stats_out, ensure_ascii=False, indent=2), encoding="utf-8")

    print(
        f"[DONE] Official catalog games: {len(games)} | With Min Specs: {with_min_specs} | "
        f"With Rec Specs: {with_rec_specs} | Audit passed: {stats_out['sanitizationAuditPassed']}",
        flush=True,
    )
    if audit_violations:
        raise RuntimeError(f"Compliance audit failed: {audit_violations}")


def main() -> None:
    t0 = time.time()
    CACHE_DIR.mkdir(parents=True, exist_ok=True)

    appids = discover_steam_appids(target_search_pages=5)
    max_live = int(os.environ.get("STEAM_FETCH_LIMIT", "260"))
    print(f"[Steam] Discovered {len(appids)} candidate Steam App IDs (live fetch budget: {max_live}).", flush=True)

    games_by_key: dict[str, dict[str, Any]] = {}
    steam_count = 0
    live_calls = 0

    for aid in appids:
        cache_file = CACHE_DIR / "steam" / f"{aid}.json"
        if not cache_file.exists():
            if live_calls >= max_live:
                continue
            live_calls += 1
            time.sleep(0.32)

        d = fetch_steam_app(aid)
        if not d or not d.get("name"):
            continue
        reqs = d.get("requirements") or {}
        if _spec_richness(reqs) < 2:
            continue

        title = clean_official_title(d["name"])
        key = canonical_key(title)
        if not key or key in games_by_key:
            continue

        steam_count += 1
        genres = normalize_genres(d.get("genres") or [], d.get("short_description") or "")
        games_by_key[key] = {
            "title": title,
            "year": _year_from_date(d.get("release_date")),
            "releaseDate": d.get("release_date"),
            "earlyAccess": "Early Access" in (d.get("genres") or []),
            "genres": genres or ["Action"],
            "sources": ["Steam Store"],
            "coverImage": d.get("header_image"),
            "screenshots": [s for s in (d.get("screenshots") or []) if s],
            "description": clean_summary_text(d.get("short_description") or "", title),
            "steamAppId": aid,
            "officialUrl": f"https://store.steampowered.com/app/{aid}/",
            "requirements": reqs,
        }

        if live_calls > 0 and live_calls % 50 == 0:
            print(f"[Steam] Progress: {live_calls}/{max_live} live fetches ({steam_count} valid games)...", flush=True)

    print(f"[Steam] Total Steam games with verified specs: {steam_count} (live calls: {live_calls})", flush=True)

    ftg_items = fetch_all_freetogame()
    ftg_added = 0
    for item in ftg_items:
        title = clean_official_title(item.get("title") or "")
        key = canonical_key(title)
        if not key:
            continue
        reqs = parse_freetogame_requirements(item.get("minimum_system_requirements"))
        if _spec_richness(reqs) < 2:
            continue
        genres = normalize_genres([item.get("genre") or ""], item.get("short_description") or "")

        existing = games_by_key.get(key)
        if existing:
            if "FreeToGame" not in existing["sources"]:
                existing["sources"].append("FreeToGame")
            existing["requirements"] = _merge_specs(existing["requirements"], reqs)
        else:
            ftg_added += 1
            games_by_key[key] = {
                "title": title,
                "year": _year_from_date(item.get("release_date")),
                "releaseDate": item.get("release_date"),
                "earlyAccess": False,
                "genres": genres or ["Action"],
                "sources": ["FreeToGame"],
                "coverImage": item.get("thumbnail"),
                "screenshots": [s.get("image") for s in (item.get("screenshots") or [])[:3] if isinstance(s, dict) and s.get("image")],
                "description": clean_summary_text(item.get("short_description") or "", title),
                "steamAppId": None,
                "officialUrl": item.get("game_url"),
                "requirements": reqs,
            }

    # Build normalized Steam title -> AppID map from cached SteamSpy pages for cross-linking
    steam_title_map: dict[str, int] = {}
    for spy_file in sorted((CACHE_DIR / "steam_directory").glob("steamspy_page*.json")):
        try:
            spy_data = json.loads(spy_file.read_text(encoding="utf-8"))
            for aid_str, info in spy_data.items():
                if aid_str.isdigit() and isinstance(info, dict) and info.get("name"):
                    k = canonical_key(clean_official_title(info["name"]))
                    if k and k not in steam_title_map:
                        steam_title_map[k] = int(aid_str)
        except Exception:
            continue

    cyri_limit = int(os.environ.get("CYRI_FETCH_LIMIT", "200"))
    cyri_items, cyri_dir_total, _ = collect_cyri_games(
        CACHE_DIR,
        steam_title_map,
        fetch_limit=cyri_limit,
    )
    cyri_added = 0
    cyri_merged = 0
    for item in cyri_items:
        title = clean_official_title(item.get("title") or "")
        key = canonical_key(title)
        if not key:
            continue
        reqs = item.get("requirements") or {}
        if _spec_richness(reqs) < 2:
            continue

        existing = games_by_key.get(key)
        if existing:
            cyri_merged += 1
            if "SystemRequirementsLab" not in existing["sources"]:
                existing["sources"].append("SystemRequirementsLab")
            existing["requirements"] = _merge_specs(existing["requirements"], reqs)
            if not existing.get("coverImage") and item.get("coverImage"):
                existing["coverImage"] = item["coverImage"]
            if not existing.get("year") and item.get("year"):
                existing["year"] = item["year"]
        else:
            cyri_added += 1
            genres = infer_cyri_genres(
                title,
                item.get("description") or "",
                item.get("listGenres") or [],
            )
            games_by_key[key] = {
                "title": title,
                "year": item.get("year"),
                "releaseDate": str(item["year"]) if item.get("year") else None,
                "earlyAccess": False,
                "genres": genres,
                "sources": ["SystemRequirementsLab"],
                "coverImage": item.get("coverImage"),
                "screenshots": [],
                "description": item.get("description") or clean_summary_text("", title),
                "steamAppId": steam_title_map.get(key),
                "officialUrl": item.get("officialUrl"),
                "requirements": reqs,
            }

    upcoming_path = Path(__file__).resolve().parent / "upcoming_games.json"
    upcoming_added = 0
    if upcoming_path.exists():
        upcoming_items = json.loads(upcoming_path.read_text(encoding="utf-8"))
        for item in upcoming_items:
            if not isinstance(item, dict) or not item.get("title"):
                continue
            title = clean_official_title(item["title"])
            key = canonical_key(title)
            if not key or key in games_by_key:
                continue
            upcoming_added += 1
            games_by_key[key] = {
                "title": title,
                "year": item.get("year"),
                "releaseDate": item.get("releaseDate"),
                "earlyAccess": bool(item.get("earlyAccess", False)),
                "genres": item.get("genres") or ["Action"],
                "sources": item.get("sources") or ["Official Announcement"],
                "coverImage": item.get("coverImage"),
                "screenshots": [],
                "description": item.get("description") or f"Upcoming official release profile for {title}.",
                "steamAppId": None,
                "officialUrl": item.get("officialUrl"),
                "requirements": {},
                "pinnedUpcoming": True,
            }

    stats = {
        "sources": {
            "steam": {"games": steam_count, "status": "official_api"},
            "freetogame": {"games": len(ftg_items), "added": ftg_added, "status": "official_api"},
            "cyri": {
                "directoryCount": cyri_dir_total,
                "games": len(cyri_items),
                "added": cyri_added,
                "merged": cyri_merged,
                "status": "public_directory",
            },
            "upcoming": {"added": upcoming_added, "status": "official_announcements"},
        },
        "excludedNonGame": 0,
        "excludedInvalidTitle": 0,
    }

    write_outputs(list(games_by_key.values()), stats)
    print(f"Elapsed: {time.time() - t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
