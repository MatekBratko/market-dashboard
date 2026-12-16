"""GURS ETN annual report PDF parser.

The Geodetska uprava (GURS) publishes annual + semi-annual reports for the
Slovenian real-estate market as PDFs at
https://www.e-prostor.gov.si/podrocja/trg-in-vrednosti-nepremicnin/trg-nepremicnin/.
There is no structured (CSV/JSON) data export — the ETN-JV interactive viewer
uses an opaque GWT-RPC binary protocol — so we parse the PDF.

What we extract: per-TAO (Tržno analitično območje) median €/m² for apartments
("Stanovanja na sekundarnem trgu") and full-price medians for houses
("Stanovanjske hiše na sekundarnem trgu"), plus sample sizes.

How we map to NUTS-3: GURS publishes by TAO, not by statistical region. We use
the TAO_TO_NUTS3 mapping below — best-effort based on the geography described
in the report (each TAO's LAO breakdown clarifies which municipalities it
covers). Where multiple TAOs feed one region, we sample-size-weight the median.
"""

from __future__ import annotations

import os
import re
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import httpx

# Public-facing source URL: the URL the user sees in the UI as "verify your
# data" link. Points to the directory page (with all years), not a specific
# PDF, so the link doesn't 404 when GURS publishes a newer report.
SOURCE_URL = (
    "https://www.e-prostor.gov.si/podrocja/trg-in-vrednosti-nepremicnin/"
    "trg-nepremicnin/"
)
SOURCE_LABEL = "GURS — Letno poročilo o trgu nepremičnin"

# Direct PDF URL pattern. Year is the report year; URL changed only in
# subdirectory + filename so it's safe to template on year.
PDF_URL_TEMPLATE = (
    "https://www.e-prostor.gov.si/fileadmin/Podrocja/Trg_vrednosti_nep/"
    "Trg_nepremicnin/Porocila_o_trgu_nepremicnin/{year}/"
    "Letno_porocilo_za_leto_{year}.pdf"
)


# TAO label (as it appears in the PDF, after any in-line line breaks are
# normalized to single spaces) -> NUTS-3 statistical region code.
# Some TAOs intentionally collapse multiple LAOs that span two statistical
# regions (e.g. "KOROŠKA, POHORJE, KOZJAK" covers parts of SI033 + SI032).
# We pick the dominant region. Verify against the LAO breakdown in the
# report when in doubt.
TAO_TO_NUTS3: dict[str, str] = {
    # Osrednjeslovenska (SI041)
    "LJUBLJANA": "SI041",
    "SEVERNA OKOLICA LJUBLJANE": "SI041",
    "VZHODNA OKOLICA LJUBLJANE": "SI041",
    "JUŽNA OKOLICA LJUBLJANE": "SI041",
    # Gorenjska (SI042)
    "GORENJSKO OBMOČJE": "SI042",
    "ALPSKO TURISTIČNO OBMOČJE": "SI042",
    "KRANJ Z OKOLICO": "SI042",
    # Goriška (SI043)
    "POSOČJE IN IDRIJSKO OBMOČJE": "SI043",
    "NOVA GORICA, VIPAVSKA DOLINA, BRDA": "SI043",
    "NOVA GORICA, VIPAVSKA": "SI043",   # short variant when PDF wraps "DOLINA, BRDA"
    "POSOČJE IN IDRIJSKO": "SI043",     # short variant
    # Obalno-kraška (SI044)
    "OBALA": "SI044",
    "KRAS": "SI044",
    "SLOVENSKA ISTRA BREZ OBALE": "SI044",
    # Primorsko-notranjska (SI038)
    "NOTRANJSKO OBMOČJE": "SI038",
    # Jugovzhodna Slovenija (SI037)
    "KOČEVSKO OBMOČJE": "SI037",
    "BELA KRAJINA": "SI037",
    "NOVO MESTO IN OKOLICA": "SI037",
    # Posavska (SI036)
    "KRŠKO-BREŽIŠKO POLJE": "SI036",
    "POSAVJE": "SI036",
    # Zasavska (SI035)
    "ZASAVJE": "SI035",
    # Savinjska (SI034)
    "CELJE": "SI034",
    "SAVINJSKO HRIBOVJE": "SI034",
    "SAVINJSKA DOLINA": "SI034",
    "ŠALEŠKA DOLINA": "SI034",
    # Koroška (SI033)
    "KOROŠKA, POHORJE, KOZJAK": "SI033",
    # Podravska (SI032)
    "MARIBOR": "SI032",
    "JUŽNA OKOLICA MARIBORA": "SI032",
    "HALOZE, BOČ": "SI032",
    "PTUJSKO POLJE": "SI032",
    "SLOVENSKE GORICE": "SI032",
    # Pomurska (SI031)
    "PREKMURJE": "SI031",
}


# TAO summary row regex. The PDF tables emit the leading "TAO " literal then
# the area name (uppercase letters + spaces + punctuation), followed by
# sample size, three quantile prices, year-built, area_m². Houses tack on
# an extra column (land area), which lets us distinguish them.
#
# Slovene number format: "." is thousands separator, "," is decimal.
# Sample size can exceed 1000 in big-city TAOs ("1.082"), so we allow an
# optional thousands segment in that capture too.
# Slovene number with optional thousands separator: matches "84", "565",
# "1.082", "10.000". Used for sample size and land area, both of which
# routinely cross 1000.
_SLO_INT = r"\d{1,3}(?:\.\d{3})?"

_ROW = re.compile(
    r"^TAO\s+([A-ZČŠŽÁÉÍÓÚÄÖÜ \-,]+?)\s+"
    rf"({_SLO_INT})\s+"                      # sample
    r"([\d.,]+)\s+([\d.,]+)\s+([\d.,]+)\s+"  # p25, median, p75
    r"(\d{4})\s+"                            # year built
    r"(\d{1,4})"                             # usable area m² (always < 1000)
    rf"(?:\s+({_SLO_INT}))?\s*$"             # optional land area (houses only)
)


def _parse_slovene_int(s: str) -> int:
    """'1.082' -> 1082; '565' -> 565. Slovenian thousands separator is '.'."""
    return int(s.replace(".", ""))


def _parse_slovene_decimal(s: str) -> float:
    """Slovene: '.' thousands, ',' decimal. Whole-euro prices have no decimals
    so this is mostly stripping thousand separators."""
    s = s.strip()
    if "," in s and "." in s:
        return float(s.replace(".", "").replace(",", "."))
    if "," in s:
        return float(s.replace(",", "."))
    return float(s.replace(".", ""))


@dataclass(frozen=True)
class TaoRow:
    tao: str
    kind: str           # "apartment" | "house"
    sample: int
    median: float       # €/m² for apartments, € for houses
    area_m2: int        # median usable area (lets us derive €/m² for houses)
    page: int


@dataclass(frozen=True)
class LaoRow:
    """Sub-TAO row: a LAO (Lokalno analitično območje) inside TAO LJUBLJANA.
    Same numeric columns as TaoRow; identification is by leading 'LAO '."""
    lao: str
    kind: str
    sample: int
    median: float
    area_m2: int
    page: int


# LAO row regex — identical to _ROW except the leading literal is "LAO ".
_LAO_ROW = re.compile(
    r"^LAO\s+([A-ZČŠŽÁÉÍÓÚÄÖÜ \-,]+?)\s+"
    rf"({_SLO_INT})\s+"
    r"([\d.,]+)\s+([\d.,]+)\s+([\d.,]+)\s+"
    r"(\d{4})\s+"
    r"(\d{1,4})"
    rf"(?:\s+({_SLO_INT}))?\s*$"
)


def parse_pdf(pdf_path: str) -> tuple[list[TaoRow], list[LaoRow]]:
    """Walk every page, match TAO + LAO summary rows. Returns:
    - List of TaoRow (broad market regions)
    - List of LaoRow (Ljubljana sub-districts; we only keep LAO rows on
      pages 43-45 where the TAO LJUBLJANA breakdown lives, to avoid
      picking up LAOs from other TAOs)"""
    import pdfplumber  # local import — pdfplumber is heavy

    tao_rows: list[TaoRow] = []
    lao_rows: list[LaoRow] = []
    with pdfplumber.open(pdf_path) as p:
        # Track which TAO context we're in: LAO rows belong to the most
        # recent TAO row on the same page.
        for i, pg in enumerate(p.pages):
            text = pg.extract_text() or ""
            current_tao = None
            current_kind = None
            for raw in text.split("\n"):
                line = raw.strip()
                m_tao = _ROW.match(line)
                if m_tao:
                    try:
                        sample = _parse_slovene_int(m_tao.group(2))
                        median = _parse_slovene_decimal(m_tao.group(4))
                        area = int(m_tao.group(7))
                    except (ValueError, AttributeError):
                        continue
                    kind = "house" if m_tao.group(8) else "apartment"
                    if sample < 5 or median <= 0 or area <= 0:
                        continue
                    name = m_tao.group(1).strip()
                    current_tao = name
                    current_kind = kind
                    tao_rows.append(
                        TaoRow(
                            tao=name,
                            kind=kind,
                            sample=sample,
                            median=median,
                            area_m2=area,
                            page=i + 1,
                        )
                    )
                    continue
                # LAO rows only matter when we're inside TAO LJUBLJANA. Other
                # TAOs also have LAO breakdowns but we don't surface them yet.
                if current_tao != "LJUBLJANA":
                    continue
                m_lao = _LAO_ROW.match(line)
                if not m_lao:
                    continue
                try:
                    sample = _parse_slovene_int(m_lao.group(2))
                    median = _parse_slovene_decimal(m_lao.group(4))
                    area = int(m_lao.group(7))
                except (ValueError, AttributeError):
                    continue
                kind = "house" if m_lao.group(8) else "apartment"
                if sample < 3 or median <= 0 or area <= 0:
                    continue
                lao_rows.append(
                    LaoRow(
                        lao=m_lao.group(1).strip(),
                        kind=current_kind or kind,
                        sample=sample,
                        median=median,
                        area_m2=area,
                        page=i + 1,
                    )
                )
    return tao_rows, lao_rows


def aggregate_to_nuts3(
    rows: list[TaoRow],
) -> dict[str, dict[str, dict[str, float]]]:
    """{region_code: {property_type: {"median_eur_per_m2", "sample"}}}.
    For houses (which carry full transaction price), convert to €/m² using the
    reported median usable area. Multiple TAOs feeding one region are
    sample-size-weighted."""
    # First convert house rows to €/m² using their reported area.
    normalized: list[tuple[str, str, int, float]] = []   # (region, kind, sample, eur_per_m2)
    for r in rows:
        region = TAO_TO_NUTS3.get(r.tao)
        if region is None:
            continue
        per_m2 = r.median if r.kind == "apartment" else r.median / max(r.area_m2, 1)
        if per_m2 <= 0:
            continue
        normalized.append((region, r.kind, r.sample, per_m2))

    out: dict[str, dict[str, dict[str, float]]] = {}
    # Group by (region, kind) and compute sample-weighted average.
    grouped: dict[tuple[str, str], list[tuple[int, float]]] = {}
    for region, kind, n, v in normalized:
        grouped.setdefault((region, kind), []).append((n, v))

    for (region, kind), pairs in grouped.items():
        total_n = sum(n for n, _ in pairs)
        if total_n == 0:
            continue
        weighted = sum(n * v for n, v in pairs) / total_n
        out.setdefault(region, {})[kind] = {
            "median_eur_per_m2": round(weighted, 0),
            "sample": float(total_n),
            "n_taos": float(len(pairs)),
        }
    return out


# --- Network + caching ----------------------------------------------------

def _cache_path(year: int) -> Path:
    """One persistent cache file per year, kept across worker restarts.
    Lives in the OS temp dir under a stock-dash subfolder so it survives
    venv rebuilds but doesn't pollute the repo."""
    d = Path(tempfile.gettempdir()) / "stock_dash_gurs"
    d.mkdir(parents=True, exist_ok=True)
    return d / f"Letno_porocilo_za_leto_{year}.pdf"


async def download_pdf(year: int, force: bool = False) -> Optional[Path]:
    """Download (or reuse cached) annual report PDF. Returns local path or
    None if the request failed — callers fall back to seeded data."""
    path = _cache_path(year)
    if path.exists() and not force:
        return path
    url = PDF_URL_TEMPLATE.format(year=year)
    try:
        async with httpx.AsyncClient(timeout=60.0, follow_redirects=True) as c:
            r = await c.get(url)
            r.raise_for_status()
            path.write_bytes(r.content)
        return path
    except Exception as e:
        print(f"[gurs_etn] download {year} failed: {e}", flush=True)
        return None


async def fetch_and_aggregate(
    year: int,
) -> tuple[dict[str, dict[str, dict[str, float]]], list[LaoRow]]:
    """End-to-end for a specific year: download → parse → aggregate.
    Empty on any failure. Kept around for tests / one-year fetches."""
    path = await download_pdf(year)
    if path is None or not path.exists():
        return ({}, [])
    try:
        tao_rows, lao_rows = parse_pdf(str(path))
        return (aggregate_to_nuts3(tao_rows), lao_rows)
    except Exception as e:
        print(f"[gurs_etn] parse {year} failed: {e}", flush=True)
        return ({}, [])


async def fetch_latest(
    current_year: int,
    max_lookback: int = 3,
) -> tuple[Optional[int], dict[str, dict[str, dict[str, float]]], list[LaoRow]]:
    """Try the most recent annual report first, falling back to older years
    when newer ones haven't been published yet. GURS typically publishes the
    year-N annual report mid-N+1, so in early year N+1 only year-N-1 data
    will exist; we walk back until we find a report we can parse.

    Returns (year_used, region_anchors, lao_rows). year_used is None on
    total failure across the lookback window."""
    for offset in range(max_lookback):
        year = current_year - offset
        path = await download_pdf(year)
        if path is None or not path.exists():
            continue
        try:
            tao_rows, lao_rows = parse_pdf(str(path))
            agg = aggregate_to_nuts3(tao_rows)
        except Exception as e:
            print(f"[gurs_etn] parse {year} failed: {e}", flush=True)
            continue
        if agg:
            print(
                f"[gurs_etn] using year {year} "
                f"({sum(len(v) for v in agg.values())} region×kind anchors, "
                f"{len(lao_rows)} Ljubljana LAOs)",
                flush=True,
            )
            return (year, agg, lao_rows)
    return (None, {}, [])


async def fetch_history(
    start_year: int,
    end_year: int,
) -> dict[int, tuple[dict[str, dict[str, dict[str, float]]], list[LaoRow]]]:
    """Walk a year range (inclusive, newest first) and return parsed data
    for every year whose annual report exists. Missing years (e.g. 2018
    was never published as a standalone annual) and parse failures are
    silently skipped — callers iterate `out.keys()` to know what's real.

    All PDFs are cached on disk, so subsequent ticks of the worker only
    re-parse rather than re-download. Total disk footprint is ~120MB
    across 8 years."""
    out: dict[int, tuple[dict[str, dict[str, dict[str, float]]], list[LaoRow]]] = {}
    for year in range(end_year, start_year - 1, -1):
        path = await download_pdf(year)
        if path is None or not path.exists():
            continue
        try:
            tao_rows, lao_rows = parse_pdf(str(path))
            agg = aggregate_to_nuts3(tao_rows)
        except Exception as e:
            print(f"[gurs_etn] history {year} parse failed: {e}", flush=True)
            continue
        if agg:
            out[year] = (agg, lao_rows)
    return out
