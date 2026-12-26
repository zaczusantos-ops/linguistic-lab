#!/usr/bin/env python3
"""Migration adapter for merging the UKLO repository (`uklo_archive.json` or legacy files)
into Linguistic Lab without duplicates.

Directly supports the `zaczusantos-ops/uklo` repository schema (`data/uklo_archive.json`,
257 UKLO problems from 2010–2027 across Breakthrough, Foundation, Intermediate, Advanced,
and Round 2), downloading each problem PDF, splitting Problem pages from Answer/Explanation
pages cleanly (zero spoilers; official answers stored in `solution.notes`), extracting real
tasks and corpus tables, and deduplicating against existing UKLO entries in `catalog.json`.

Also retains generic support for legacy JSON arrays, directories of JSON files, or Markdown files.

Usage:
  python3 scripts/import_uklo.py --source /tmp/uklo_repo/data/uklo_archive.json --workers 10
  python3 scripts/import_uklo.py --source /path/to/legacy-uklo.json --dry-run
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from pdf_parser import (
    build_problem_from_text,
    download_and_extract_pdf_url,
    split_uklo_problem_and_solution,
)
from schema import (
    make_problem_id,
    normalize_difficulty,
    slugify,
    validate_problem,
    write_problem_and_update_catalog,
)

# ---------------------------------------------------------------------------
# Generic legacy field aliases (for non-uklo_archive.json sources)
# ---------------------------------------------------------------------------
FIELD_MAP: dict[str, tuple[str, ...]] = {
    "id": ("id", "slug", "problem_id", "code"),
    "title": ("title", "name", "problem_title", "heading"),
    "year": ("year", "edition", "competition_year"),
    "language": ("language", "lang", "target_language"),
    "type": ("type", "format", "category", "mode"),
    "difficulty": ("difficulty", "level", "round", "tier"),
    "source_url": ("source_url", "url", "pdfUrl", "pdf_url", "link"),
    "intro": ("intro", "description", "statement", "prompt", "notes", "background"),
    "corpus": ("corpus", "data", "dataset", "examples", "pairs", "items"),
    "tasks": ("tasks", "questions", "assignments", "exercises"),
    "solution": ("solution", "answers", "answer_key", "key"),
}


def map_uklo_archive_type(rec: dict[str, Any]) -> str | None:
    """Use UKLO's authoritative official format & subject tags to choose the ideal workbench mode."""
    formats = {f.lower() for f in rec.get("formats", [])}
    subjects = set(rec.get("subjects", []))
    if "match-up" in formats:
        return "kibuzi"
    if "Nu" in subjects:
        return "numerals"
    if "Ph" in subjects and "Mo" not in subjects and "Sy" not in subjects:
        return "phonology"
    if "rosetta" in formats:
        return "rosetta"
    return None


def map_uklo_archive_difficulty(rec: dict[str, Any]) -> str:
    levels = rec.get("levels", [])
    if "Round 2" in levels or rec.get("round") == "R2":
        return "Olympiad"
    if "Advanced" in levels:
        return "Advanced"
    if "Intermediate" in levels:
        return "Intermediate"
    if "Foundation" in levels or "Breakthrough" in levels:
        return "Foundation"
    return "Intermediate"


def import_uklo_archive(
    archive_data: dict[str, Any],
    data_dir: Path,
    cache_dir: Path,
    *,
    workers: int = 10,
    overwrite: bool = False,
    dry_run: bool = False,
) -> int:
    """Import all 257 problems from `zaczusantos-ops/uklo` `data/uklo_archive.json`."""
    problems_list: list[dict[str, Any]] = archive_data.get("problems", [])
    if not problems_list:
        print("No problems found in uklo_archive.json", file=sys.stderr)
        return 1

    cache_dir.mkdir(parents=True, exist_ok=True)
    problems_dir = data_dir / "problems"
    problems_dir.mkdir(parents=True, exist_ok=True)
    catalog_path = data_dir / "catalog.json"

    # Download & extract all UKLO PDFs concurrently
    pdf_jobs = [(p["id"], p["pdfUrl"]) for p in problems_list if p.get("pdfUrl")]
    print(f"Downloading & extracting {len(pdf_jobs)} UKLO PDFs ({workers} workers)...")

    extracted_texts: dict[str, str] = {}
    errors: list[tuple[str, str]] = []

    def _job(item: tuple[str, str]) -> tuple[str, str]:
        uid, url = item
        txt = download_and_extract_pdf_url(url, cache_dir, f"uklo__{uid}")
        return (uid, txt)

    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        futs = {pool.submit(_job, item): item for item in pdf_jobs}
        done = 0
        for fut in concurrent.futures.as_completed(futs):
            uid, _ = futs[fut]
            done += 1
            try:
                _, txt = fut.result()
                extracted_texts[uid] = txt
            except Exception as exc:  # noqa: BLE001
                errors.append((uid, str(exc)))
                extracted_texts[uid] = ""
            if done % 50 == 0 or done == len(pdf_jobs):
                print(f"  UKLO PDFs processed: {done}/{len(pdf_jobs)} (errors: {len(errors)})")

    catalog = (
        json.loads(catalog_path.read_text(encoding="utf-8"))
        if catalog_path.exists()
        else {"version": "1.2.0", "problems": []}
    )
    entries_by_id: dict[str, dict[str, Any]] = {
        e["id"]: e for e in catalog.get("problems", [])
    }

    # Build fingerprint index for existing UKLO entries from olimpicos.net (year, title slug)
    # so we merge cleanly without duplicating Round 2 problems!
    existing_uklo_by_fp: dict[tuple[int, str], str] = {}
    for eid, entry in entries_by_id.items():
        if entry.get("olympiad") == "UKLO":
            fp = (int(entry.get("year", 0)), slugify(entry.get("title", ""), max_len=40))
            existing_uklo_by_fp[fp] = eid

    counts = {"created": 0, "merged_enriched": 0, "skipped_duplicate": 0}

    for rec in problems_list:
        uid = str(rec["id"])
        year = int(rec.get("year", 2020))
        title = str(rec.get("title", "Untitled UKLO Problem")).strip()
        round_code = str(rec.get("round", "R1"))
        levels_str = ", ".join(rec.get("levels", []))
        round_label = f"{round_code} · {levels_str}" if levels_str else round_code
        q_code = str(rec.get("questionCode") or rec.get("number") or "")
        pdf_url = rec.get("pdfUrl")

        fp = (year, slugify(title, max_len=40))
        existing_id = existing_uklo_by_fp.get(fp)

        # Keep deterministic id: reuse existing olimpicos UKLO id if it's the same R2 problem (so no duplicates!),
        # otherwise create clean uklo-archive-<year>-<round>-<qcode>-<slug>
        if existing_id:
            if not overwrite and existing_id == "uklo-2021-swahili-verbs":
                counts["skipped_duplicate"] += 1
                continue
            target_id = existing_id
            existing_sol_url = entries_by_id[existing_id].get("solution_pdf_url")
            action = "merged_enriched"
        else:
            target_id = f"uklo-archive-{year}-{round_code.lower()}-{slugify(q_code or uid, max_len=10)}-{slugify(title, max_len=28)}"
            existing_sol_url = None
            action = "created"

        raw_pdf_text = extracted_texts.get(uid, "")
        prob_text, sol_notes = split_uklo_problem_and_solution(raw_pdf_text)

        # Build rich UKLO archival metadata footer for intro
        meta_bits: list[str] = []
        if rec.get("languageFamily"):
            meta_bits.append(f"Language family: {rec['languageFamily']}")
        if rec.get("author"):
            meta_bits.append(f"Author: {rec['author']}")
        if rec.get("rawLevelScore"):
            meta_bits.append(f"UKLO official level/mean score: {rec['rawLevelScore']}")
        extra_footer = " | ".join(meta_bits) if meta_bits else None

        problem = build_problem_from_text(
            problem_id=target_id,
            title=title,
            olympiad="UKLO",
            year=year,
            difficulty=map_uklo_archive_difficulty(rec),
            raw_text=prob_text,
            source_url="https://www.uklo.org/past-exam-papers/",
            round_label=round_label,
            problem_number=q_code,
            pdf_url=pdf_url,
            solution_pdf_url=existing_sol_url or pdf_url,
            type_override=map_uklo_archive_type(rec),
            solution_notes=sol_notes or None,
            extra_intro_footer=extra_footer,
        )

        errs = validate_problem(problem)
        if errs:
            print(f"WARN validation failed for {target_id}: {errs}", file=sys.stderr)
            continue

        if not dry_run:
            out_path = problems_dir / f"{target_id}.json"
            out_path.write_text(
                json.dumps(problem, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
            entry: dict[str, Any] = {
                "id": target_id,
                "title": problem["title"],
                "olympiad": "UKLO",
                "year": year,
                "language": problem["language"],
                "type": problem["type"],
                "difficulty": problem["difficulty"],
                "round": round_label,
                "problem_number": q_code,
                "source_url": problem["source_url"],
                "pdf_url": pdf_url,
                "solution_pdf_url": problem.get("solution_pdf_url"),
                "path": f"data/problems/{target_id}.json",
            }
            entries_by_id[target_id] = entry

        counts[action] += 1

    if not dry_run:
        sorted_entries = sorted(
            entries_by_id.values(),
            key=lambda e: (
                -int(e.get("year", 0)),
                str(e.get("olympiad", "")),
                str(e.get("problem_number", "")),
                str(e.get("title", "")),
            ),
        )
        catalog["version"] = "1.2.0"
        catalog["updated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        catalog["problems"] = sorted_entries
        catalog_path.write_text(
            json.dumps(catalog, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

    print(
        f"\nUKLO Archive Merge Summary: {counts['created']} created, "
        f"{counts['merged_enriched']} merged/enriched (existing R2), "
        f"{counts['skipped_duplicate']} skipped, {len(errors)} PDF fetch errors."
    )
    if errors:
        print("Sample PDF errors:", errors[:5])
    return 0


def _pick_field(record: dict[str, Any], canonical: str, default: Any = None) -> Any:
    for alias in FIELD_MAP.get(canonical, (canonical,)):
        if alias in record and record[alias] not in (None, ""):
            return record[alias]
    return default


def convert_generic_legacy_record(record: dict[str, Any]) -> dict[str, Any]:
    """Fallback converter for simple legacy UKLO JSON objects."""
    title = str(_pick_field(record, "title", "Untitled UKLO Problem")).strip()
    raw_year = _pick_field(record, "year", 2020)
    ym = re.search(r"\d{4}", str(raw_year))
    year = int(ym.group(0)) if ym else 2020
    language = str(_pick_field(record, "language", title)).strip()
    raw_corpus = _pick_field(record, "corpus", [])
    raw_tasks = _pick_field(record, "tasks", [])
    entries = []
    if isinstance(raw_corpus, list):
        for idx, row in enumerate(raw_corpus, start=1):
            if isinstance(row, dict):
                s = row.get("source") or row.get("word") or row.get("form") or ""
                t = row.get("target") or row.get("english") or row.get("translation") or ""
                entries.append({"id": f"r-{idx}", "source": str(s), "target": str(t)})
    tasks = [
        {"id": f"t{i}", "label": str(i), "prompt": str(t if isinstance(t, str) else t.get("prompt", ""))}
        for i, t in enumerate(raw_tasks if isinstance(raw_tasks, list) else [], start=1)
    ]
    return {
        "id": make_problem_id("UKLO", year, title),
        "title": title,
        "olympiad": "UKLO",
        "year": year,
        "language": language,
        "type": "rosetta",
        "difficulty": normalize_difficulty(_pick_field(record, "difficulty")),
        "source_url": str(_pick_field(record, "source_url", "https://www.uklo.org/")),
        "intro": str(_pick_field(record, "intro", f"Migrated UKLO problem: {title}.")),
        "corpus": {"sourceLabel": language, "targetLabel": "English", "entries": entries},
        "tasks": tasks,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Import and merge UKLO problems (uklo_archive.json or legacy JSON) into Linguistic Lab."
    )
    parser.add_argument("--source", "-s", required=True, type=Path)
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=Path(__file__).resolve().parent.parent / "public" / "data",
    )
    parser.add_argument(
        "--cache-dir",
        type=Path,
        default=Path("/tmp/uklo_pdf_cache"),
    )
    parser.add_argument("--workers", type=int, default=10)
    parser.add_argument("--overwrite", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)

    if args.source.is_file() and args.source.suffix.lower() == ".json":
        data = json.loads(args.source.read_text(encoding="utf-8"))
        # Detect zaczusantos-ops/uklo uklo_archive.json schema
        if isinstance(data, dict) and "problems" in data and "taxonomy" in data:
            return import_uklo_archive(
                data,
                args.data_dir,
                args.cache_dir,
                workers=args.workers,
                overwrite=args.overwrite,
                dry_run=args.dry_run,
            )
        items = data if isinstance(data, list) else data.get("problems", [data])
        for rec in items:
            if not isinstance(rec, dict):
                continue
            prob = convert_generic_legacy_record(rec)
            action, target = write_problem_and_update_catalog(
                prob, args.data_dir, overwrite=args.overwrite, dry_run=args.dry_run
            )
            print(f"{action:17s} | {prob['id']} -> {target.name}")
        return 0

    print(f"Unsupported or missing source: {args.source}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
