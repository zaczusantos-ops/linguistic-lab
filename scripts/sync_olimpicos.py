#!/usr/bin/env python3
"""Synchronize the full Linguistics archive from https://olimpicos.net/linguistics/.

Fetches all 7 linguistics olympiad index pages on olimpicos.net:
  IOL, APLO, NACLO, UKLO, OnLing, HKLO, and PLO (680 unique problems).

Uses `scripts/pdf_parser.py` for layout-preserving PDF extraction, multi-problem
booklet slicing (e.g., IOL Q1-5 and OnLing S1-4), full real task extraction across
all olympiad numbering conventions, and catalog updating.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import html as htmllib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from pdf_parser import (
    build_problem_from_text,
    download_and_extract_pdf_url,
    http_get,
)
from schema import slugify, validate_problem

BASE_URL = "https://olimpicos.net"

OLYMPIAD_SLUGS: list[tuple[str, str]] = [
    ("iol", "IOL"),
    ("aplo", "APLO"),
    ("naclo", "NACLO"),
    ("uklo", "UKLO"),
    ("onling", "OnLing"),
    ("hklo", "HKLO"),
    ("plo", "PLO"),
]


def clean_html_text(fragment: str) -> str:
    txt = re.sub(r"<[^>]+>", "", fragment)
    return htmllib.unescape(txt).strip()


def scrape_olympiad_index(slug: str, olympiad_code: str) -> list[dict[str, Any]]:
    """Parse one olympiad page on olimpicos.net and return all unique problem records."""
    page_url = f"{BASE_URL}/{slug}/"
    page = http_get(page_url).decode("utf-8", "ignore")

    records: list[dict[str, Any]] = []
    seen_data_g: set[str] = set()

    articles = re.findall(r'<article class="row" id="([^"]+)">([\s\S]*?)</article>', page)
    for art_id, art_html in articles:
        year_m = re.search(r"(199\d|20[0-3]\d)", art_id)
        if not year_m:
            year_m = re.search(r'<p class="year">(\d{4})</p>', art_html)
        year = int(year_m.group(1)) if year_m else 2024

        bands = re.split(r'<div class="band\b', art_html)[1:]
        for band_html in bands:
            bh_m = re.search(r'<div class="bandhead">([\s\S]*?)</div>', band_html)
            round_label = "Contest"
            band_q: str | None = None
            band_s: str | None = None
            if bh_m:
                bh = bh_m.group(1)
                rl_m = re.search(r'<span class="rlabel">([\s\S]*?)</span>', bh)
                if rl_m:
                    round_label = clean_html_text(rl_m.group(1))
                qm = re.search(r'class="problem[^"]*"[^>]*href="([^"]+)"', bh)
                sm = re.search(r'class="solution[^"]*"[^>]*href="([^"]+)"', bh)
                if qm:
                    band_q = qm.group(1)
                if sm:
                    band_s = sm.group(1)

            for li_html in re.findall(r"<li\b[^>]*>([\s\S]*?)</li>", band_html):
                gm = re.search(r'data-g="([^"]+)"', li_html)
                if not gm:
                    continue
                data_g = gm.group(1).strip()
                if data_g in seen_data_g:
                    continue
                seen_data_g.add(data_g)

                nm = re.search(r'<span class="n">([\s\S]*?)</span>', li_html)
                tm = re.search(r'<span class="t">([\s\S]*?)</span>', li_html)
                prob_num = clean_html_text(nm.group(1)) if nm else ""
                title = clean_html_text(tm.group(1)) if tm else f"Problem {prob_num}"
                if not title or title.lower() in {"?", "tba"}:
                    title = f"{olympiad_code} {year} {round_label} #{prob_num}".strip()

                qm = re.search(r'class="problem[^"]*"[^>]*href="([^"]+)"', li_html)
                sm = re.search(r'class="solution[^"]*"[^>]*href="([^"]+)"', li_html)
                q_rel = qm.group(1) if qm else band_q
                s_rel = sm.group(1) if sm else band_s

                is_band_pdf = (qm is None) and (band_q is not None)
                # OnLing only publishes Solution booklets (S1-4.pdf) containing each problem's breakdown
                is_solution_only = (q_rel is None) and (s_rel is not None)

                g_slug = slugify(data_g.replace(":", "-"), max_len=32)
                t_slug = slugify(title, max_len=28)
                pid = f"{g_slug}-{t_slug}" if t_slug and t_slug not in g_slug else g_slug

                records.append(
                    {
                        "id": pid,
                        "data_g": data_g,
                        "olympiad": olympiad_code,
                        "slug": slug,
                        "year": year,
                        "round": round_label,
                        "problem_number": prob_num,
                        "title": title,
                        "source_url": f"{page_url}#{year}",
                        "pdf_rel": q_rel,
                        "sol_rel": s_rel,
                        "pdf_url": f"{BASE_URL}{q_rel}" if q_rel else None,
                        "solution_pdf_url": f"{BASE_URL}{s_rel}" if s_rel else None,
                        "is_band_pdf": is_band_pdf,
                        "is_solution_only": is_solution_only,
                    }
                )

    return records


def slice_band_problem_text(full_text: str, prob_num: str, title: str) -> str:
    """Extract only the slice corresponding to Problem N inside a multi-problem PDF booklet."""
    if not full_text.strip():
        return ""
    text = full_text.replace("\x0c", "\n")
    num_esc = re.escape(prob_num.strip())

    if num_esc:
        pat = re.compile(
            rf"(?m)^[ \t]*(?:(?:Problem|Task|Question)\s+{num_esc}\b|{num_esc}\.\s+{re.escape(title[:10])})[^\n]*",
            re.IGNORECASE,
        )
        matches = list(pat.finditer(text))
        if matches:
            start = matches[0].start()
            next_pat = re.compile(
                r"(?m)^[ \t]*(?:(?:Problem|Task|Question)\s+(?:\d+|[A-Z])\b(?:\s*\(|\s*[.:—–-])|(?:\d)\.\s+[A-ZÀ-Ý][A-Za-zÀ-ÿ'’\-]{2,}\s*$)",
                re.IGNORECASE,
            )
            end = len(text)
            for nm in next_pat.finditer(text, matches[0].end()):
                header_line = nm.group(0)
                if not re.search(rf"\b{num_esc}\b", header_line):
                    end = nm.start()
                    break
            return text[start:end].strip()

    if title and len(title) >= 3:
        idx = text.lower().find(title.lower())
        if idx >= 0:
            start = max(0, text.rfind("\n", 0, max(0, idx - 80)))
            return text[start : start + 4800].strip()

    return text[:4500].strip()


def infer_difficulty(rec: dict[str, Any]) -> str:
    ol = rec["olympiad"]
    rnd = rec.get("round", "").lower()
    if ol == "IOL":
        return "Olympiad"
    if ol == "APLO" or "round 2" in rnd or "invitational" in rnd or "senior" in rnd or "team" in rnd:
        return "Advanced"
    if "foundation" in rnd or "breakthrough" in rnd or "junior" in rnd:
        return "Foundation"
    return "Intermediate"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Sync all Linguistics Olympiad problems from olimpicos.net into Linguistic Lab."
    )
    parser.add_argument(
        "--olympiads",
        nargs="+",
        default=[s for s, _ in OLYMPIAD_SLUGS],
        help="Olympiad slugs to sync (default: all 7).",
    )
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=Path(__file__).resolve().parent.parent / "public" / "data",
    )
    parser.add_argument(
        "--cache-dir",
        type=Path,
        default=Path("/tmp/olimpicos_pdf_cache"),
    )
    parser.add_argument("--workers", type=int, default=10)
    args = parser.parse_args(argv)

    args.cache_dir.mkdir(parents=True, exist_ok=True)
    problems_dir = args.data_dir / "problems"
    problems_dir.mkdir(parents=True, exist_ok=True)
    catalog_path = args.data_dir / "catalog.json"

    slug_map = dict(OLYMPIAD_SLUGS)
    all_records: list[dict[str, Any]] = []
    for slug in args.olympiads:
        slug_l = slug.lower()
        if slug_l not in slug_map:
            continue
        recs = scrape_olympiad_index(slug_l, slug_map[slug_l])
        print(f"Indexed {slug_map[slug_l]:6s}: {len(recs):3d} problems")
        all_records.extend(recs)

    # Download both Problem PDFs and solution-only PDFs (e.g. OnLing S1-4)
    pdf_rels_to_fetch = sorted(
        {
            r["pdf_rel"] if r.get("pdf_rel") else r.get("sol_rel")
            for r in all_records
            if r.get("pdf_rel") or r.get("sol_rel")
        }
    )
    print(f"\nDownloading & extracting {len(pdf_rels_to_fetch)} unique PDFs ({args.workers} workers)...")

    pdf_texts: dict[str, str] = {}
    failed: list[tuple[str, str]] = []

    def _fetch_one(rel: str) -> tuple[str, str]:
        # Match cache filename format from earlier run if present
        old_txt = args.cache_dir / f"{rel.lstrip('/').replace('/', '__')}.txt"
        if old_txt.exists():
            return (rel, old_txt.read_text(encoding="utf-8", errors="replace"))
        txt = download_and_extract_pdf_url(
            f"{BASE_URL}{rel}",
            args.cache_dir,
            rel.lstrip("/").replace("/", "__").removesuffix(".pdf"),
        )
        return (rel, txt)

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = {pool.submit(_fetch_one, rel): rel for rel in pdf_rels_to_fetch}
        done = 0
        for fut in concurrent.futures.as_completed(futs):
            rel = futs[fut]
            done += 1
            try:
                _, txt = fut.result()
                pdf_texts[rel] = txt
            except Exception as exc:  # noqa: BLE001
                failed.append((rel, str(exc)))
                pdf_texts[rel] = ""
            if done % 100 == 0 or done == len(pdf_rels_to_fetch):
                print(f"  PDFs processed: {done}/{len(pdf_rels_to_fetch)} (errors: {len(failed)})")

    existing_catalog = (
        json.loads(catalog_path.read_text(encoding="utf-8"))
        if catalog_path.exists()
        else {"version": "1.0.0", "problems": []}
    )
    new_entries: dict[str, dict[str, Any]] = {}
    # Preserve curated demo entries and any previously imported non-olimpicos entries (e.g. UKLO R1 / OBL)
    for entry in existing_catalog.get("problems", []):
        if entry["id"] in {
            "uklo-2021-swahili-verbs",
            "iol-2019-basque-clauses",
            "naclo-2018-nahuatl-numerals",
            "obl-2022-turkish-alternations",
        } or entry["id"].startswith("uklo-archive-"):
            new_entries[entry["id"]] = entry

    type_counts: dict[str, int] = {}
    total_tasks_extracted = 0

    for rec in all_records:
        rel = rec["pdf_rel"] or rec.get("sol_rel") or ""
        raw_txt = pdf_texts.get(rel, "")
        sol_notes = None

        if rec["is_solution_only"] and raw_txt:
            # OnLing: extract the sliced solution analysis as hidden solution notes + clean problem prompt
            sliced_sol = slice_band_problem_text(raw_txt, rec["problem_number"], rec["title"])
            sol_notes = sliced_sol[:3200]
            prob_txt = (
                f"{rec['olympiad']} {rec['year']} — Problem {rec['problem_number']}: {rec['title']}\n\n"
                f"OnLing {rec['year']} publishes its official analysis booklet for {rec['title']}. "
                "Work through the language system and use Reveal All Answers in the Tasks panel to compare with the official solution.\n\n"
                f"Task 1. Analyze the grammatical/phonological system of {rec['title']} and formulate the governing rules.\n"
                f"Task 2. Verify your predictions against the official OnLing {rec['year']} solution notes."
            )
        elif rec["is_band_pdf"] and raw_txt:
            prob_txt = slice_band_problem_text(raw_txt, rec["problem_number"], rec["title"])
        else:
            prob_txt = raw_txt

        problem = build_problem_from_text(
            problem_id=rec["id"],
            title=rec["title"],
            olympiad=rec["olympiad"],
            year=rec["year"],
            difficulty=infer_difficulty(rec),
            raw_text=prob_txt,
            source_url=rec["source_url"],
            round_label=rec["round"],
            problem_number=rec["problem_number"],
            pdf_url=rec.get("pdf_url"),
            solution_pdf_url=rec.get("solution_pdf_url"),
            solution_notes=sol_notes,
        )

        errs = validate_problem(problem)
        if errs:
            print(f"WARN validation failed for {problem['id']}: {errs}", file=sys.stderr)
            continue

        out_path = problems_dir / f"{problem['id']}.json"
        out_path.write_text(
            json.dumps(problem, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

        type_counts[problem["type"]] = type_counts.get(problem["type"], 0) + 1
        total_tasks_extracted += len(problem["tasks"])

        entry: dict[str, Any] = {
            "id": problem["id"],
            "title": problem["title"],
            "olympiad": problem["olympiad"],
            "year": problem["year"],
            "language": problem["language"],
            "type": problem["type"],
            "difficulty": problem["difficulty"],
            "source_url": problem["source_url"],
            "path": f"data/problems/{problem['id']}.json",
        }
        for k in ("round", "problem_number", "pdf_url", "solution_pdf_url"):
            if problem.get(k):
                entry[k] = problem[k]
        new_entries[problem["id"]] = entry

    sorted_entries = sorted(
        new_entries.values(),
        key=lambda e: (
            -int(e.get("year", 0)),
            str(e.get("olympiad", "")),
            str(e.get("problem_number", "")),
            str(e.get("title", "")),
        ),
    )

    catalog = {
        "version": "1.2.0",
        "updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "problems": sorted_entries,
    }
    catalog_path.write_text(
        json.dumps(catalog, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    print(
        f"\nSynced {len(all_records)} olimpicos.net problems ({total_tasks_extracted} total tasks extracted)."
    )
    print(f"Total catalog size: {len(sorted_entries)} problems.")
    print(f"Type distribution: {type_counts}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
