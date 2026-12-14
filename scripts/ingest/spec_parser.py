"""Official PC System Requirements parser.

Extracts structured Minimum and Recommended hardware specs from
Steam Store pc_requirements HTML and FreeToGame API JSON objects.
"""

from __future__ import annotations

import html
import re
from typing import Any

SPEC_FIELD_MAP = {
    "os": "os",
    "operating system": "os",
    "system": "os",
    "processor": "cpu",
    "cpu": "cpu",
    "processor (cpu)": "cpu",
    "memory": "ram",
    "ram": "ram",
    "system memory": "ram",
    "graphics": "gpu",
    "video card": "gpu",
    "graphics card": "gpu",
    "gpu": "gpu",
    "graphics (gpu)": "gpu",
    "video": "gpu",
    "directx": "directX",
    "direct x": "directX",
    "storage": "storage",
    "hard drive": "storage",
    "hard disk space": "storage",
    "disk space": "storage",
    "hdd space": "storage",
    "free disk space": "storage",
    "free hard disk space": "storage",
    "additional notes": "notes",
    "sound card": "sound",
    "network": "network",
}

IGNORED_SPEC_KEYS = {
    "cpu speed",
    "processor speed",
    "dedicated video ram",
    "video ram",
    "vram",
    "pixel shader",
    "vertex shader",
    "sound",
    "sound card",
    "network",
}

PLACEHOLDER_VALUES = {"info", "n/a", "na", "tbd", "tba", "none", "unknown", "-"}


def parse_size_to_gb(text: str | None) -> float | None:
    """Convert memory/storage string like '16 GB RAM' or '512 MB' to GB."""
    if not text:
        return None
    m = re.search(r"(\d+(?:[.,]\d+)?)\s*(TB|GB|MB)\b", text, re.I)
    if not m:
        return None
    val = float(m.group(1).replace(",", "."))
    unit = m.group(2).upper()
    if unit == "TB":
        return round(val * 1024, 2)
    if unit == "MB":
        return round(val / 1024, 3)
    return round(val, 2)


def _html_to_lines(fragment: str) -> list[str]:
    text = re.sub(r"<(br|li|p|div|tr|h[1-6])\b[^>]*>", "\n", fragment, flags=re.I)
    text = re.sub(r"</(li|p|div|tr|h[1-6])>", "\n", text, flags=re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html.unescape(text)
    lines = []
    for raw in text.splitlines():
        line = re.sub(r"^[\s*•\-–—·]+", "", raw).strip()
        line = re.sub(r"\s{2,}", " ", line)
        if line:
            lines.append(line)
    return lines


def _parse_block_lines(lines: list[str]) -> dict[str, Any]:
    spec: dict[str, Any] = {}
    notes: list[str] = []

    for line in lines:
        if re.match(r"^(?:requires\s+a\s+64-bit|64-bit\s+processor)", line, re.I):
            notes.append(line)
            continue
        if ":" not in line:
            continue
        key_raw, val = line.split(":", 1)
        key_norm = re.sub(r"[^a-z()\s]", "", key_raw.lower()).strip()
        val = val.strip()
        if not val or val.lower() in PLACEHOLDER_VALUES:
            continue

        if key_norm in IGNORED_SPEC_KEYS:
            continue

        mapped = SPEC_FIELD_MAP.get(key_norm)
        if not mapped:
            if (
                ("processor" in key_norm or re.search(r"\bcpu\b", key_norm))
                and "speed" not in key_norm
            ):
                mapped = "cpu"
            elif (
                ("graphic" in key_norm or "video" in key_norm or "gpu" in key_norm)
                and "ram" not in key_norm
                and "vram" not in key_norm
            ):
                mapped = "gpu"
            elif (
                ("memory" in key_norm or re.search(r"\bram\b", key_norm))
                and "video" not in key_norm
                and "vram" not in key_norm
                and "dedicated" not in key_norm
            ):
                mapped = "ram"
            elif "storage" in key_norm or "hard" in key_norm or "disk" in key_norm or "space" in key_norm:
                mapped = "storage"
            elif key_norm in ("os", "operating system"):
                mapped = "os"
            elif "directx" in key_norm or "direct x" in key_norm:
                mapped = "directX"

        if not mapped:
            continue

        if mapped == "ram":
            spec["ram"] = val
            ram_gb = parse_size_to_gb(val)
            if ram_gb is not None:
                spec["ramGB"] = ram_gb
        elif mapped == "storage":
            spec["storage"] = val
            st_gb = parse_size_to_gb(val)
            if st_gb is not None:
                spec["storageGB"] = st_gb
            if re.search(r"\b(ssd|nvme)\b", val, re.I):
                spec["ssdRecommended"] = True
        elif mapped == "notes":
            notes.append(val)
            if re.search(r"\b(ssd|nvme)\b", val, re.I):
                spec["ssdRecommended"] = True
        elif mapped in ("os", "cpu", "gpu", "directX"):
            spec[mapped] = val

    if notes:
        spec["notes"] = "; ".join(dict.fromkeys(notes))

    return spec


def parse_html_requirements_block(fragment: str) -> dict[str, Any]:
    """Parse an HTML fragment containing key:value requirements lines."""
    if not fragment:
        return {}
    return _parse_block_lines(_html_to_lines(fragment))


def parse_steam_requirements(pc_reqs: dict[str, Any] | list[Any] | None) -> dict[str, Any]:
    """Parse Steam Store API `pc_requirements` object."""
    if not isinstance(pc_reqs, dict):
        return {}
    result: dict[str, Any] = {}
    if isinstance(pc_reqs.get("minimum"), str):
        parsed = _parse_block_lines(_html_to_lines(pc_reqs["minimum"]))
        if parsed:
            result["minimum"] = parsed
    if isinstance(pc_reqs.get("recommended"), str):
        parsed = _parse_block_lines(_html_to_lines(pc_reqs["recommended"]))
        if parsed:
            result["recommended"] = parsed
    return result


def parse_freetogame_requirements(raw_reqs: dict[str, Any] | None) -> dict[str, Any]:
    """Parse FreeToGame API `minimum_system_requirements` object."""
    if not isinstance(raw_reqs, dict):
        return {}
    spec: dict[str, Any] = {}
    if raw_reqs.get("os"):
        spec["os"] = str(raw_reqs["os"]).strip()
    if raw_reqs.get("processor"):
        spec["cpu"] = str(raw_reqs["processor"]).strip()
    if raw_reqs.get("graphics"):
        spec["gpu"] = str(raw_reqs["graphics"]).strip()
    if raw_reqs.get("memory"):
        mem = str(raw_reqs["memory"]).strip()
        spec["ram"] = mem
        ram_gb = parse_size_to_gb(mem)
        if ram_gb is not None:
            spec["ramGB"] = ram_gb
    if raw_reqs.get("storage"):
        sto = str(raw_reqs["storage"]).strip()
        spec["storage"] = sto
        st_gb = parse_size_to_gb(sto)
        if st_gb is not None:
            spec["storageGB"] = st_gb

    hw_keys = {"os", "cpu", "gpu", "ram", "storage"}
    if len(hw_keys.intersection(spec.keys())) >= 2:
        return {"minimum": spec}
    return {}
