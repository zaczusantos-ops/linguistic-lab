"""Shared schema validation, ID normalization, and catalog management for Linguistic Lab."""

from __future__ import annotations

import json
import re
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

VALID_OLYMPIADS = {"UKLO", "NACLO", "IOL", "APLO", "OnLing", "HKLO", "PLO", "OBL"}
VALID_TYPES = {"rosetta", "kibuzi", "numerals", "phonology"}
VALID_DIFFICULTIES = {"Foundation", "Intermediate", "Advanced", "Olympiad"}


def slugify(text: str, max_len: int = 42) -> str:
    """Convert any UTF-8 title/language string into a clean ASCII URL slug."""
    normalized = unicodedata.normalize("NFKD", text)
    ascii_text = normalized.encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_text.lower()).strip("-")
    return slug[:max_len].strip("-") or "problem"


def make_problem_id(olympiad: str, year: int, title: str) -> str:
    """Generate deterministic problem ID: <olympiad>-<year>-<slug>."""
    return f"{olympiad.lower()}-{year}-{slugify(title)}"


def normalize_olympiad(raw: str | None, fallback: str = "UKLO") -> str:
    if not raw:
        return fallback
    cleaned = raw.strip().lower()
    mapping = {
        "uklo": "UKLO",
        "naclo": "NACLO",
        "iol": "IOL",
        "aplo": "APLO",
        "onling": "OnLing",
        "hklo": "HKLO",
        "plo": "PLO",
        "obl": "OBL",
    }
    for key, canonical in mapping.items():
        if key in cleaned:
            return canonical
    return fallback


def normalize_difficulty(raw: str | None) -> str:
    if not raw:
        return "Intermediate"
    cleaned = raw.strip().lower()
    if cleaned in {"foundation", "easy", "breakthrough", "beginner", "1"}:
        return "Foundation"
    if cleaned in {"intermediate", "medium", "2"}:
        return "Intermediate"
    if cleaned in {"advanced", "hard", "3"}:
        return "Advanced"
    if cleaned in {"olympiad", "round 2", "expert", "4"}:
        return "Olympiad"
    return "Intermediate"


def validate_problem(problem: dict[str, Any]) -> list[str]:
    """Return a list of schema validation errors (empty list means valid)."""
    errors: list[str] = []
    required = ["id", "title", "olympiad", "year", "language", "type", "intro", "corpus", "tasks"]
    for field in required:
        if field not in problem or problem[field] is None:
            errors.append(f"Missing required field: '{field}'")

    if problem.get("olympiad") not in VALID_OLYMPIADS:
        errors.append(
            f"Invalid olympiad '{problem.get('olympiad')}'. Expected one of {sorted(VALID_OLYMPIADS)}."
        )
    if problem.get("type") not in VALID_TYPES:
        errors.append(
            f"Invalid type '{problem.get('type')}'. Expected one of {sorted(VALID_TYPES)}."
        )
    if not isinstance(problem.get("year"), int):
        errors.append("Field 'year' must be an integer.")
    if not isinstance(problem.get("tasks"), list):
        errors.append("Field 'tasks' must be a list.")

    corpus = problem.get("corpus")
    ptype = problem.get("type")
    if isinstance(corpus, dict):
        if ptype == "rosetta" and not isinstance(corpus.get("entries"), list):
            errors.append("Rosetta corpus must contain an 'entries' list.")
        elif ptype == "kibuzi":
            if not isinstance(corpus.get("sourceItems"), list) or not isinstance(
                corpus.get("targetItems"), list
            ):
                errors.append("Kibuzi corpus must contain 'sourceItems' and 'targetItems' lists.")
        elif ptype == "numerals" and not isinstance(corpus.get("entries"), list):
            errors.append("Numerals corpus must contain an 'entries' list.")
        elif ptype == "phonology" and not isinstance(corpus.get("entries"), list):
            errors.append("Phonology corpus must contain an 'entries' list.")
    else:
        errors.append("Field 'corpus' must be an object.")

    return errors


def _dedup_fingerprint(entry: dict[str, Any]) -> tuple[str, int, str]:
    """Secondary deduplication key: (olympiad, year, normalized title slug)."""
    return (
        str(entry.get("olympiad", "")).lower(),
        int(entry.get("year", 0)),
        slugify(str(entry.get("title", "")), max_len=64),
    )


def load_catalog(catalog_path: Path) -> dict[str, Any]:
    if catalog_path.exists():
        return json.loads(catalog_path.read_text(encoding="utf-8"))
    return {
        "version": "1.0.0",
        "updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "problems": [],
    }


def write_problem_and_update_catalog(
    problem: dict[str, Any],
    data_dir: Path,
    *,
    overwrite: bool = False,
    dry_run: bool = False,
) -> tuple[str, Path]:
    """Write problem JSON to public/data/problems/<id>.json and update catalog.json safely.

    Returns a tuple of (action, target_path) where action is one of:
    'created', 'updated', 'skipped_duplicate'.
    """
    errors = validate_problem(problem)
    if errors:
        raise ValueError(f"Schema validation failed for {problem.get('id')}: {'; '.join(errors)}")

    problems_dir = data_dir / "problems"
    catalog_path = data_dir / "catalog.json"
    target_path = problems_dir / f"{problem['id']}.json"

    catalog = load_catalog(catalog_path)
    existing_entries: list[dict[str, Any]] = catalog.get("problems", [])

    existing_by_id = {e["id"]: idx for idx, e in enumerate(existing_entries)}
    existing_by_fp = {_dedup_fingerprint(e): idx for idx, e in enumerate(existing_entries)}

    new_fp = _dedup_fingerprint(problem)
    matched_idx = existing_by_id.get(problem["id"])
    if matched_idx is None:
        matched_idx = existing_by_fp.get(new_fp)

    if matched_idx is not None and not overwrite:
        return ("skipped_duplicate", target_path)

    catalog_entry: dict[str, Any] = {
        "id": problem["id"],
        "title": problem["title"],
        "olympiad": problem["olympiad"],
        "year": problem["year"],
        "language": problem["language"],
        "type": problem["type"],
        "difficulty": problem.get("difficulty", "Intermediate"),
        "source_url": problem.get("source_url", ""),
        "path": f"data/problems/{problem['id']}.json",
    }
    for opt_key in ("round", "problem_number", "pdf_url", "solution_pdf_url"):
        if problem.get(opt_key):
            catalog_entry[opt_key] = problem[opt_key]

    action = "updated" if matched_idx is not None else "created"

    if not dry_run:
        problems_dir.mkdir(parents=True, exist_ok=True)
        target_path.write_text(
            json.dumps(problem, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        if matched_idx is not None:
            existing_entries[matched_idx] = catalog_entry
        else:
            existing_entries.append(catalog_entry)

        existing_entries.sort(
            key=lambda e: (-int(e.get("year", 0)), str(e.get("olympiad", "")), str(e.get("title", "")))
        )
        catalog["problems"] = existing_entries
        catalog["updated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        catalog_path.write_text(
            json.dumps(catalog, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

    return (action, target_path)
