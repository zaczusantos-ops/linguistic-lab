#!/usr/bin/env python3
"""Migration adapter for merging an existing UKLO repository into Linguistic Lab.

Designed to ingest legacy UKLO archives stored in any of three common layouts:
  1. A single JSON file containing a list of problems (or {"problems": [...]})
  2. A directory of individual `.json` problem files
  3. A directory of `.md` problem files with simple `key: value` headers and pipe tables

Every imported record is normalized into the unified Linguistic Lab schema, written to
`public/data/problems/<id>.json`, and merged into `public/data/catalog.json` with strict
deduplication (by `id` and by `(olympiad, year, normalized title)`).

Customizing for your previous UKLO repo:
  Adjust `FIELD_MAP` below if your legacy JSON uses different key names (for example,
  `"problem_name"` instead of `"title"`, or `"data"` instead of `"corpus"`).

Usage:
  python3 scripts/import_uklo.py --source /path/to/old-uklo-repo/data --dry-run
  python3 scripts/import_uklo.py --source /path/to/old-uklo-repo/problems.json
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

from schema import (
    make_problem_id,
    normalize_difficulty,
    write_problem_and_update_catalog,
)

# ---------------------------------------------------------------------------
# Customize these candidate field names to match your previous UKLO repository
# ---------------------------------------------------------------------------
FIELD_MAP: dict[str, tuple[str, ...]] = {
    "id": ("id", "slug", "problem_id", "code"),
    "title": ("title", "name", "problem_title", "heading"),
    "year": ("year", "edition", "competition_year"),
    "language": ("language", "lang", "target_language"),
    "type": ("type", "format", "category", "mode"),
    "difficulty": ("difficulty", "level", "round", "tier"),
    "source_url": ("source_url", "url", "pdf_url", "link"),
    "intro": ("intro", "description", "statement", "prompt", "notes", "background"),
    "corpus": ("corpus", "data", "dataset", "examples", "pairs", "items"),
    "tasks": ("tasks", "questions", "assignments", "exercises"),
    "solution": ("solution", "answers", "answer_key", "key"),
}

TYPE_ALIASES: dict[str, str] = {
    "rosetta": "rosetta",
    "rosetta_stone": "rosetta",
    "morphology": "rosetta",
    "parallel": "rosetta",
    "translation": "rosetta",
    "kibuzi": "kibuzi",
    "match": "kibuzi",
    "matching": "kibuzi",
    "scrambled": "kibuzi",
    "numerals": "numerals",
    "numbers": "numerals",
    "arithmetic": "numerals",
    "phonology": "phonology",
    "sound_change": "phonology",
    "morphophonology": "phonology",
}


def pick_field(record: dict[str, Any], canonical: str, default: Any = None) -> Any:
    """Look up the first present non-empty alias for a canonical field."""
    for alias in FIELD_MAP.get(canonical, (canonical,)):
        if alias in record and record[alias] not in (None, ""):
            return record[alias]
    return default


def normalize_type(raw_type: Any, raw_corpus: Any) -> str:
    if isinstance(raw_type, str):
        key = raw_type.strip().lower().replace(" ", "_").replace("-", "_")
        if key in TYPE_ALIASES:
            return TYPE_ALIASES[key]
    if isinstance(raw_corpus, dict):
        if "sourceItems" in raw_corpus or "source_items" in raw_corpus:
            return "kibuzi"
        if "formALabel" in raw_corpus or "underlying" in raw_corpus:
            return "phonology"
    return "rosetta"


def normalize_corpus(ptype: str, raw_corpus: Any, language: str) -> dict[str, Any]:
    """Adapt legacy UKLO corpus shapes into the standardized schema."""
    # Already in canonical dictionary form?
    if isinstance(raw_corpus, dict):
        if ptype == "kibuzi" and ("sourceItems" in raw_corpus or "source_items" in raw_corpus):
            src = raw_corpus.get("sourceItems") or raw_corpus.get("source_items") or []
            tgt = raw_corpus.get("targetItems") or raw_corpus.get("target_items") or []
            return {
                "sourceLabel": raw_corpus.get("sourceLabel", language),
                "targetLabel": raw_corpus.get("targetLabel", "English (Scrambled)"),
                "sourceItems": [
                    item if isinstance(item, dict) else {"id": f"s-{i}", "text": str(item)}
                    for i, item in enumerate(src, start=1)
                ],
                "targetItems": [
                    item
                    if isinstance(item, dict)
                    else {"id": f"t-{i}", "label": chr(64 + ((i - 1) % 26) + 1), "text": str(item)}
                    for i, item in enumerate(tgt, start=1)
                ],
            }
        if "entries" in raw_corpus and isinstance(raw_corpus["entries"], list):
            return raw_corpus

    # Legacy list of pairs/objects (e.g. [{"word": "...", "english": "..."}] or [["...", "..."]])
    rows = raw_corpus if isinstance(raw_corpus, list) else []
    if ptype == "numerals":
        entries = []
        for idx, row in enumerate(rows, start=1):
            if isinstance(row, dict):
                expr = row.get("expression") or row.get("equation") or row.get("text") or ""
                hint = row.get("hint") or row.get("note")
            else:
                expr, hint = str(row), None
            item: dict[str, Any] = {"id": f"n-{idx}", "expression": str(expr)}
            if hint:
                item["hint"] = str(hint)
            entries.append(item)
        return {"kind": "equations", "entries": entries}

    if ptype == "phonology":
        entries = []
        for idx, row in enumerate(rows, start=1):
            if isinstance(row, dict):
                a = row.get("formA") or row.get("underlying") or row.get("singular") or ""
                b = row.get("formB") or row.get("surface") or row.get("plural") or ""
                gloss = row.get("gloss") or row.get("meaning") or ""
            elif isinstance(row, list) and len(row) >= 2:
                a, b = str(row[0]), str(row[1])
                gloss = str(row[2]) if len(row) >= 3 else ""
            else:
                continue
            entries.append({"id": f"p-{idx}", "formA": str(a), "formB": str(b), "gloss": str(gloss)})
        return {
            "formALabel": "Form A (Source)",
            "formBLabel": "Form B (Surface)",
            "entries": entries,
        }

    # Default Rosetta Stone entries
    entries = []
    for idx, row in enumerate(rows, start=1):
        if isinstance(row, dict):
            src = row.get("source") or row.get("word") or row.get("form") or row.get("foreign") or ""
            tgt = row.get("target") or row.get("english") or row.get("translation") or row.get("gloss") or ""
            note = row.get("note")
        elif isinstance(row, list) and len(row) >= 2:
            src, tgt = str(row[0]), str(row[1])
            note = str(row[2]) if len(row) >= 3 else None
        else:
            continue
        item = {"id": f"r-{idx}", "source": str(src), "target": str(tgt)}
        if note:
            item["note"] = str(note)
        entries.append(item)
    return {
        "sourceLabel": language,
        "targetLabel": "English",
        "entries": entries,
    }


def normalize_tasks(raw_tasks: Any) -> list[dict[str, str]]:
    if not isinstance(raw_tasks, list):
        return []
    out: list[dict[str, str]] = []
    for idx, item in enumerate(raw_tasks, start=1):
        if isinstance(item, dict):
            out.append(
                {
                    "id": str(item.get("id") or f"t{idx}"),
                    "label": str(item.get("label") or idx),
                    "prompt": str(item.get("prompt") or item.get("question") or item.get("text") or ""),
                }
            )
        else:
            out.append({"id": f"t{idx}", "label": str(idx), "prompt": str(item)})
    return out


def normalize_solution(raw_solution: Any) -> dict[str, Any] | None:
    if not raw_solution:
        return None
    if isinstance(raw_solution, dict):
        if "answers" in raw_solution and isinstance(raw_solution["answers"], dict):
            return {
                "notes": str(raw_solution.get("notes") or ""),
                "answers": {str(k): str(v) for k, v in raw_solution["answers"].items()},
            }
        # Flat dict of {task_id: answer}
        return {"notes": "", "answers": {str(k): str(v) for k, v in raw_solution.items()}}
    if isinstance(raw_solution, str):
        return {"notes": raw_solution, "answers": {}}
    return None


def convert_legacy_record(record: dict[str, Any]) -> dict[str, Any]:
    """Map one legacy UKLO dictionary to the standardized Linguistic Lab schema."""
    title = str(pick_field(record, "title", "Untitled UKLO Problem")).strip()
    raw_year = pick_field(record, "year", 2020)
    try:
        year = int(re.search(r"\d{4}", str(raw_year)).group(0))  # type: ignore[union-attr]
    except Exception:  # noqa: BLE001
        year = 2020

    language = str(pick_field(record, "language", "Unspecified Language")).strip()
    raw_corpus = pick_field(record, "corpus", [])
    ptype = normalize_type(pick_field(record, "type"), raw_corpus)
    raw_id = pick_field(record, "id")
    problem_id = (
        str(raw_id).strip().lower()
        if raw_id and str(raw_id).strip().lower().startswith("uklo-")
        else make_problem_id("UKLO", year, title)
    )

    problem: dict[str, Any] = {
        "id": problem_id,
        "title": title,
        "olympiad": "UKLO",
        "year": year,
        "language": language,
        "type": ptype,
        "difficulty": normalize_difficulty(pick_field(record, "difficulty")),
        "source_url": str(pick_field(record, "source_url", "https://www.uklo.org/")),
        "intro": str(pick_field(record, "intro", "")).strip() or f"Migrated UKLO problem: {title}.",
        "corpus": normalize_corpus(ptype, raw_corpus, language),
        "tasks": normalize_tasks(pick_field(record, "tasks", [])),
    }

    solution = normalize_solution(pick_field(record, "solution"))
    if solution:
        problem["solution"] = solution

    return problem


def parse_markdown_problem(md_path: Path) -> dict[str, Any]:
    """Minimal parser for UKLO problems stored as Markdown with frontmatter & pipe tables."""
    text = md_path.read_text(encoding="utf-8")
    meta: dict[str, Any] = {"title": md_path.stem.replace("-", " ").title()}
    body = text
    fm_match = re.match(r"^---\s*\n([\s\S]*?)\n---\s*\n", text)
    if fm_match:
        for line in fm_match.group(1).splitlines():
            if ":" in line:
                k, v = line.split(":", 1)
                meta[k.strip().lower()] = v.strip().strip('"').strip("'")
        body = text[fm_match.end() :]

    pairs: list[list[str]] = []
    tasks: list[str] = []
    intro_lines: list[str] = []
    for line in body.splitlines():
        s = line.strip()
        if s.startswith("|") and s.endswith("|") and not re.match(r"^\|[\s\-:|]+\|$", s):
            cells = [c.strip() for c in s.strip("|").split("|")]
            if len(cells) >= 2 and cells[0].lower() not in {"source", "word", "form", "#"}:
                pairs.append(cells)
        elif re.match(r"^\d+\.\s+", s):
            tasks.append(re.sub(r"^\d+\.\s+", "", s))
        elif s and not s.startswith("#"):
            intro_lines.append(s)

    meta["intro"] = "\n".join(intro_lines)
    meta["corpus"] = pairs
    meta["tasks"] = tasks
    return convert_legacy_record(meta)


def load_legacy_records(source_path: Path) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    if source_path.is_file():
        if source_path.suffix.lower() == ".json":
            data = json.loads(source_path.read_text(encoding="utf-8"))
            if isinstance(data, list):
                records.extend(convert_legacy_record(r) for r in data if isinstance(r, dict))
            elif isinstance(data, dict):
                items = data.get("problems") or data.get("items") or [data]
                records.extend(convert_legacy_record(r) for r in items if isinstance(r, dict))
        elif source_path.suffix.lower() == ".md":
            records.append(parse_markdown_problem(source_path))
        return records

    if source_path.is_dir():
        for file_path in sorted(source_path.rglob("*")):
            if file_path.name == "catalog.json":
                continue
            if file_path.suffix.lower() == ".json":
                data = json.loads(file_path.read_text(encoding="utf-8"))
                if isinstance(data, list):
                    records.extend(convert_legacy_record(r) for r in data if isinstance(r, dict))
                elif isinstance(data, dict):
                    records.append(convert_legacy_record(data))
            elif file_path.suffix.lower() == ".md":
                records.append(parse_markdown_problem(file_path))
        return records

    raise FileNotFoundError(f"Source path not found: {source_path}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Migrate and merge a legacy UKLO problem archive into Linguistic Lab without duplicates."
    )
    parser.add_argument(
        "--source",
        "-s",
        required=True,
        type=Path,
        help="Path to legacy UKLO JSON file, JSON directory, or Markdown directory.",
    )
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=Path(__file__).resolve().parent.parent / "public" / "data",
        help="Target Linguistic Lab data directory (default: public/data).",
    )
    parser.add_argument("--overwrite", action="store_true", help="Update existing UKLO entries if IDs collide.")
    parser.add_argument("--dry-run", action="store_true", help="Preview migration without writing files.")

    args = parser.parse_args(argv)
    problems = load_legacy_records(args.source)
    if not problems:
        print(f"No legacy UKLO problems found at {args.source}", file=sys.stderr)
        return 1

    counts = {"created": 0, "updated": 0, "skipped_duplicate": 0, "errors": 0}
    for problem in problems:
        try:
            action, target = write_problem_and_update_catalog(
                problem,
                args.data_dir,
                overwrite=args.overwrite,
                dry_run=args.dry_run,
            )
            counts[action] += 1
            prefix = "[DRY-RUN] " if args.dry_run else ""
            print(f"{prefix}{action:17s} | {problem['id']} ({problem['type']}) -> {target.name}")
        except Exception as exc:  # noqa: BLE001
            counts["errors"] += 1
            print(f"ERROR             | {problem.get('id')}: {exc}", file=sys.stderr)

    print(
        f"\nUKLO Migration Summary: {counts['created']} created, {counts['updated']} updated, "
        f"{counts['skipped_duplicate']} skipped (duplicate), {counts['errors']} errors."
    )
    return 0 if counts["errors"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
