#!/usr/bin/env python3
"""Modular ingestion pipeline for Linguistics Olympiad problems (.tex & .pdf).

Processes:
  1. LaTeX (.tex) transcriptions from https://olimpicos.net/linguistics/
     — Accurately extracts \\begin{tabular} tables, \\begin{enumerate} tasks,
       phonetic/orthographic notes, and optional solution blocks.
  2. PDF exams (.pdf) using PyMuPDF (fitz) or pdfplumber as fallback
     — Extracts tables and layout-aware text lines for PDF-only olympiads (e.g. OBL).

Writes each problem to `public/data/problems/<id>.json` and updates `public/data/catalog.json`
without duplicating existing entries.

Usage:
  python3 scripts/ingest_olimpicos.py --input ./raw_tex/ --olympiad IOL
  python3 scripts/ingest_olimpicos.py --input ./uklo_2022_q3.tex --type rosetta --language "Georgian"
  python3 scripts/ingest_olimpicos.py --input ./obl_2023.pdf --olympiad OBL --year 2023 --dry-run
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path
from typing import Any

from schema import (
    make_problem_id,
    normalize_difficulty,
    normalize_olympiad,
    write_problem_and_update_catalog,
)

# Common TIPA -> Unicode IPA replacements for LaTeX transcriptions
TIPA_MAP = {
    r"\textglotstop": "ʔ",
    r"\ng": "ŋ",
    r"\textesh": "ʃ",
    r"\textyogh": "ʒ",
    r"\texttheta": "θ",
    r"\dh": "ð",
    r"\textschwa": "ə",
    r"\textfishhookr": "ɾ",
    r"\textlengthmark": "ː",
    r"\textprimstress": "ˈ",
    r"\textsecstress": "ˌ",
    r"\textopeno": "ɔ",
    r"\textepsilon": "ɛ",
    r"\textturnm": "ɯ",
    r"\emptyset": "∅",
    r"\varnothing": "∅",
    r"\rightarrow": "→",
    r"\to": "→",
    r"\times": "×",
    r"\div": "÷",
}


def strip_latex_comments(tex: str) -> str:
    """Remove unescaped LaTeX % comments line-by-line."""
    return re.sub(r"(?<!\\)%.*$", "", tex, flags=re.MULTILINE)


def clean_latex_fragment(fragment: str) -> str:
    """Convert common LaTeX / TIPA formatting macros into clean UTF-8 text."""
    text = fragment
    for macro, uni in TIPA_MAP.items():
        text = text.replace(macro, uni)

    # Unwrap common inline macros iteratively (handles one level of nesting)
    inline_macros = (
        r"textbf|textit|emph|texttt|textsc|underline|textipa|textsf|textrm|mbox|hbox"
    )
    for _ in range(3):
        text = re.sub(rf"\\(?:{inline_macros})\{{([^{{}}]*)\}}", r"\1", text)

    # Footnotes -> parenthetical note
    text = re.sub(r"\\footnote\{([^{}]*)\}", r" (\1)", text)

    # Escaped punctuation & spacing
    replacements = {
        "``": '"',
        "''": '"',
        "\\&": "&",
        "\\%": "%",
        "\\_": "_",
        "\\$": "$",
        "\\#": "#",
        "\\,": " ",
        "\\;": " ",
        "~": " ",
        "---": "—",
        "--": "–",
    }
    for old, new in replacements.items():
        text = text.replace(old, new)

    # Strip remaining commands and stray braces
    text = re.sub(r"\\[a-zA-Z]+\*?(?:\[[^\]]*\])?", " ", text)
    text = text.replace("{", "").replace("}", "")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def extract_latex_tabulars(tex: str) -> list[list[list[str]]]:
    """Extract all \\begin{tabular}{...} ... \\end{tabular} blocks as lists of rows."""
    tables: list[list[list[str]]] = []
    pattern = re.compile(
        r"\\begin\{tabular\*?\}(?:\{[^}]*\})?\{[^}]*\}([\s\S]*?)\\end\{tabular\*?\}",
        re.IGNORECASE,
    )
    for match in pattern.finditer(tex):
        body = match.group(1)
        body = re.sub(
            r"\\(?:hline|toprule|midrule|bottomrule|cline\{[^}]*\}|cmidrule(?:\([^)]*\))?\{[^}]*\})",
            "",
            body,
        )
        # Unwrap \multicolumn{n}{align}{content} -> content
        body = re.sub(r"\\multicolumn\{[^}]*\}\{[^}]*\}\{([^}]*)\}", r"\1", body)
        rows: list[list[str]] = []
        for raw_row in re.split(r"\\\\(?:\[[^\]]*\])?", body):
            if not raw_row.strip():
                continue
            cells = [clean_latex_fragment(c) for c in re.split(r"(?<!\\)&", raw_row)]
            if any(c for c in cells):
                rows.append(cells)
        if rows:
            tables.append(rows)
    return tables


def extract_latex_enumerates(tex: str) -> list[str]:
    """Extract \\item entries from \\begin{enumerate} ... \\end{enumerate} environments."""
    items: list[str] = []
    pattern = re.compile(
        r"\\begin\{enumerate\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{enumerate\}",
        re.IGNORECASE,
    )
    for match in pattern.finditer(tex):
        body = match.group(1)
        parts = re.split(r"\\item(?:\[[^\]]*\])?", body)
        for part in parts[1:]:
            cleaned = clean_latex_fragment(part)
            if cleaned:
                items.append(cleaned)
    return items


def infer_metadata_from_text_and_path(
    text: str,
    file_path: Path,
    olympiad_override: str | None = None,
    year_override: int | None = None,
    language_override: str | None = None,
) -> dict[str, Any]:
    """Detect olympiad code, year, title, and language from path and header text."""
    probe = f"{file_path.as_posix()} {text[:900]}"
    olympiad = normalize_olympiad(olympiad_override or probe, fallback="UKLO")

    year = year_override
    if year is None:
        ym = re.search(r"(?<!\d)(199\d|20[0-3]\d)(?!\d)", probe)
        year = int(ym.group(1)) if ym else 2024

    title_match = re.search(
        r"\\(?:title|section\*?|problemtitle|subsection\*?)\{([^}]{3,120})\}",
        text,
    )
    if title_match:
        title = clean_latex_fragment(title_match.group(1))
    else:
        first_non_empty = next(
            (ln.strip() for ln in text.splitlines() if 4 <= len(ln.strip()) <= 90),
            file_path.stem.replace("_", " ").replace("-", " ").title(),
        )
        title = first_non_empty

    language = language_override
    if not language:
        lang_match = re.search(
            r"(?:Language|Língua)\s*:\s*([A-ZÀ-Ý][^\n.;,]{1,40})", text, re.IGNORECASE
        )
        language = lang_match.group(1).strip() if lang_match else "Unspecified Language"

    return {
        "olympiad": olympiad,
        "year": year,
        "title": title,
        "language": language,
    }


def detect_problem_type(
    tables: list[list[list[str]]],
    intro: str,
    type_override: str | None = None,
) -> str:
    """Heuristically infer problem type when --type is not explicitly passed."""
    if type_override:
        return type_override

    intro_lower = intro.lower()
    if any(kw in intro_lower for kw in ("scrambled", "random order", "match", "embaralhad", "correspond")):
        return "kibuzi"
    if any(kw in intro_lower for kw in ("equation", "arithmetic", "numeral", "number", "base-", "númer")):
        return "numerals"
    if any(kw in intro_lower for kw in ("phonolog", "devoicing", "harmony", "underlying", "allophone", "fonolog")):
        return "phonology"

    if len(tables) >= 2 and all(len(t) >= 3 for t in tables[:2]):
        return "kibuzi"
    if tables:
        flat = " ".join(" ".join(r) for r in tables[0])
        if any(sym in flat for sym in ("×", "÷", "+", "=")):
            return "numerals"
    return "rosetta"


def build_corpus_from_tables(
    ptype: str,
    tables: list[list[list[str]]],
    language: str,
) -> dict[str, Any]:
    """Convert extracted table rows into the standardized Linguistic Lab corpus structure."""
    if ptype == "kibuzi":
        source_items: list[dict[str, str]] = []
        target_items: list[dict[str, str]] = []
        if len(tables) >= 2:
            for idx, row in enumerate(tables[0], start=1):
                txt = " ".join(c for c in row if c).strip()
                if txt:
                    source_items.append({"id": f"s-{idx}", "text": txt})
            for idx, row in enumerate(tables[1], start=1):
                txt = " ".join(c for c in row if c).strip()
                if txt:
                    target_items.append(
                        {
                            "id": f"t-{idx}",
                            "label": chr(64 + ((idx - 1) % 26) + 1),
                            "text": txt,
                        }
                    )
        elif len(tables) == 1:
            for idx, row in enumerate(tables[0], start=1):
                if len(row) >= 2:
                    source_items.append({"id": f"s-{idx}", "text": row[0]})
                    target_items.append(
                        {
                            "id": f"t-{idx}",
                            "label": chr(64 + ((idx - 1) % 26) + 1),
                            "text": row[1],
                        }
                    )
        return {
            "sourceLabel": language,
            "targetLabel": "Translations (Scrambled)",
            "sourceItems": source_items,
            "targetItems": target_items,
        }

    rows = [r for table in tables for r in table]

    if ptype == "numerals":
        entries = []
        for idx, row in enumerate(rows, start=1):
            expr = row[0] if row else ""
            hint = row[1] if len(row) > 1 else None
            if expr:
                item: dict[str, Any] = {"id": f"n-{idx}", "expression": expr}
                if hint:
                    item["hint"] = hint
                entries.append(item)
        kind = "equations" if any("=" in e["expression"] for e in entries) else "list"
        return {"kind": kind, "entries": entries}

    if ptype == "phonology":
        form_a_label = "Form A (Source)"
        form_b_label = "Form B (Surface)"
        start_idx = 0
        if rows and len(rows[0]) >= 2 and rows[0][0].lower() in {
            "singular",
            "nominative",
            "underlying",
            "form a",
            "stem",
            "base",
        }:
            form_a_label = rows[0][0]
            form_b_label = rows[0][1]
            start_idx = 1
        entries = []
        for idx, row in enumerate(rows[start_idx:], start=1):
            if len(row) >= 2:
                item = {"id": f"p-{idx}", "formA": row[0], "formB": row[1]}
                if len(row) >= 3 and row[2]:
                    item["gloss"] = row[2]
                entries.append(item)
        return {
            "formALabel": form_a_label,
            "formBLabel": form_b_label,
            "entries": entries,
        }

    # Default: Rosetta Stone parallel corpus
    source_label = language
    target_label = "Translation"
    start_idx = 0
    if rows and len(rows[0]) >= 2 and rows[0][1].lower() in {
        "english",
        "translation",
        "gloss",
        "portuguese",
        "português",
        "tradução",
    }:
        source_label = rows[0][0]
        target_label = rows[0][1]
        start_idx = 1

    entries = []
    for idx, row in enumerate(rows[start_idx:], start=1):
        if len(row) >= 2:
            item = {"id": f"r-{idx}", "source": row[0], "target": row[1]}
            if len(row) >= 3 and row[2]:
                item["note"] = row[2]
            entries.append(item)
        elif len(row) == 1:
            entries.append({"id": f"r-{idx}", "source": row[0], "target": ""})

    return {
        "sourceLabel": source_label,
        "targetLabel": target_label,
        "entries": entries,
    }


def parse_tex_file(
    tex_path: Path,
    *,
    olympiad: str | None = None,
    year: int | None = None,
    ptype: str | None = None,
    language: str | None = None,
    difficulty: str | None = None,
    source_url: str | None = None,
) -> dict[str, Any]:
    """Parse a single LaTeX (.tex) file from olimpicos.net into the Problem schema."""
    raw = strip_latex_comments(tex_path.read_text(encoding="utf-8"))

    # Strip preamble if full document
    doc_match = re.search(r"\\begin\{document\}([\s\S]*?)\\end\{document\}", raw)
    body = doc_match.group(1) if doc_match else raw

    # Optional solution block separation
    solution_notes = ""
    sol_match = re.search(
        r"\\(?:section|subsection)\*?\{(?:Solution|Solu[çc][ãa]o|Answer Key)[^}]*\}([\s\S]*)$",
        body,
        re.IGNORECASE,
    )
    if sol_match:
        solution_notes = clean_latex_fragment(sol_match.group(1))
        body = body[: sol_match.start()]

    meta = infer_metadata_from_text_and_path(body, tex_path, olympiad, year, language)
    tables = extract_latex_tabulars(body)
    task_strings = extract_latex_enumerates(body)

    # Extract intro + phonetic notes before first tabular/enumerate, plus any trailing Note block
    first_env = re.search(r"\\begin\{(?:tabular\*?|enumerate)\}", body)
    intro_raw = body[: first_env.start()] if first_env else body
    intro_raw = re.sub(
        r"\\(?:title|section\*?|problemtitle|subsection\*?)\{[^}]*\}", "", intro_raw
    )
    intro = clean_latex_fragment(intro_raw)

    # Capture explicit phonetic / orthographic notes after tables if present
    note_matches = re.findall(
        r"(?:Phonetic|Orthograph|Pronunciation|Nota fon[ée]tica)[^\n]*(?:\n[^\n\\]+){0,3}",
        body,
        re.IGNORECASE,
    )
    for note in note_matches:
        cleaned_note = clean_latex_fragment(note)
        if cleaned_note and cleaned_note not in intro:
            intro = f"{intro}\n\n{cleaned_note}".strip()

    resolved_type = detect_problem_type(tables, intro, ptype)
    corpus = build_corpus_from_tables(resolved_type, tables, meta["language"])
    tasks = [
        {"id": f"t{i}", "label": str(i), "prompt": prompt}
        for i, prompt in enumerate(task_strings, start=1)
    ]

    problem: dict[str, Any] = {
        "id": make_problem_id(meta["olympiad"], meta["year"], meta["title"]),
        "title": meta["title"],
        "olympiad": meta["olympiad"],
        "year": meta["year"],
        "language": meta["language"],
        "type": resolved_type,
        "difficulty": normalize_difficulty(difficulty),
        "source_url": source_url or "https://olimpicos.net/linguistics/",
        "intro": intro or f"Imported from {tex_path.name}.",
        "corpus": corpus,
        "tasks": tasks,
    }

    if solution_notes:
        problem["solution"] = {"notes": solution_notes, "answers": {}}

    return problem


def extract_pdf_content(pdf_path: Path) -> tuple[str, list[list[list[str]]]]:
    """Extract text and tables from a PDF using PyMuPDF (fitz) or pdfplumber."""
    tables: list[list[list[str]]] = []
    full_text_parts: list[str] = []

    try:
        import fitz  # type: ignore  # PyMuPDF

        with fitz.open(pdf_path) as doc:
            for page in doc:
                full_text_parts.append(page.get_text("text"))
                if hasattr(page, "find_tables"):
                    found = page.find_tables()
                    for tab in found.tables:
                        extracted = tab.extract()
                        cleaned_rows = [
                            [(cell or "").strip() for cell in row]
                            for row in extracted
                            if any((cell or "").strip() for cell in row)
                        ]
                        if cleaned_rows:
                            tables.append(cleaned_rows)
        return ("\n\n".join(full_text_parts), tables)
    except ImportError:
        pass

    try:
        import pdfplumber  # type: ignore

        with pdfplumber.open(pdf_path) as pdf:
            for page in pdf.pages:
                text = page.extract_text() or ""
                full_text_parts.append(text)
                for tab in page.extract_tables() or []:
                    cleaned_rows = [
                        [(cell or "").strip() for cell in row]
                        for row in tab
                        if any((cell or "").strip() for cell in row)
                    ]
                    if cleaned_rows:
                        tables.append(cleaned_rows)
        return ("\n\n".join(full_text_parts), tables)
    except ImportError as exc:
        raise RuntimeError(
            "PDF ingestion requires either 'pymupdf' or 'pdfplumber'. "
            "Install via: pip install -r scripts/requirements.txt"
        ) from exc


def parse_pdf_file(
    pdf_path: Path,
    *,
    olympiad: str | None = None,
    year: int | None = None,
    ptype: str | None = None,
    language: str | None = None,
    difficulty: str | None = None,
    source_url: str | None = None,
) -> dict[str, Any]:
    """Parse a PDF exam file into the standardized Linguistic Lab Problem schema."""
    text, tables = extract_pdf_content(pdf_path)
    meta = infer_metadata_from_text_and_path(text, pdf_path, olympiad, year, language)

    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    intro_lines: list[str] = []
    fallback_rows: list[list[str]] = []
    task_lines: list[str] = []

    mode = "intro"
    for line in lines:
        if re.match(r"^(?:task|tasks|assignment|problem\s+\d|quest[ãa]o|perguntas?)\b", line, re.I):
            mode = "tasks"
            continue
        if mode == "tasks" or re.match(r"^(?:\(\w\)|[1-9]\d?[.)])\s+", line):
            if mode == "tasks":
                task_lines.append(re.sub(r"^(?:\(\w\)|[1-9]\d?[.)])\s+", "", line))
                continue
        if not tables and ("\t" in line or " — " in line or " – " in line or re.search(r"\s{3,}", line)):
            parts = [p.strip() for p in re.split(r"\t+|\s+[—–]\s+|\s{3,}", line) if p.strip()]
            if len(parts) >= 2:
                fallback_rows.append(parts)
                continue
        if mode == "intro":
            intro_lines.append(line)

    effective_tables = tables if tables else ([fallback_rows] if fallback_rows else [])
    intro = "\n".join(intro_lines[:18]).strip()
    resolved_type = detect_problem_type(effective_tables, intro, ptype)
    corpus = build_corpus_from_tables(resolved_type, effective_tables, meta["language"])
    tasks = [
        {"id": f"t{i}", "label": str(i), "prompt": prompt}
        for i, prompt in enumerate(task_lines, start=1)
    ]

    return {
        "id": make_problem_id(meta["olympiad"], meta["year"], meta["title"]),
        "title": meta["title"],
        "olympiad": meta["olympiad"],
        "year": meta["year"],
        "language": meta["language"],
        "type": resolved_type,
        "difficulty": normalize_difficulty(difficulty),
        "source_url": source_url or "https://olimpicos.net/linguistics/",
        "intro": intro or f"Imported from {pdf_path.name}.",
        "corpus": corpus,
        "tasks": tasks,
    }


def collect_input_files(input_path: Path) -> list[Path]:
    if input_path.is_file():
        return [input_path]
    if input_path.is_dir():
        files = sorted(
            p for p in input_path.rglob("*") if p.suffix.lower() in {".tex", ".pdf"}
        )
        return files
    raise FileNotFoundError(f"Input path does not exist: {input_path}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Ingest .tex (olimpicos.net) and .pdf Linguistics Olympiad problems into Linguistic Lab."
    )
    parser.add_argument(
        "--input",
        "-i",
        required=True,
        type=Path,
        help="Path to a single .tex/.pdf file or a directory to batch-process recursively.",
    )
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=Path(__file__).resolve().parent.parent / "public" / "data",
        help="Target data directory containing catalog.json and problems/ (default: public/data).",
    )
    parser.add_argument("--olympiad", help="Override Olympiad code (UKLO, NACLO, IOL, APLO, OnLing, HKLO, OBL).")
    parser.add_argument("--year", type=int, help="Override problem year (e.g. 2022).")
    parser.add_argument(
        "--type",
        choices=["rosetta", "kibuzi", "numerals", "phonology"],
        help="Override problem format instead of auto-detecting.",
    )
    parser.add_argument("--language", help="Override target language name.")
    parser.add_argument("--difficulty", help="Override difficulty (Foundation, Intermediate, Advanced, Olympiad).")
    parser.add_argument("--source-url", help="Override source_url metadata field.")
    parser.add_argument("--overwrite", action="store_true", help="Overwrite existing problems with matching IDs.")
    parser.add_argument("--dry-run", action="store_true", help="Parse and validate without writing files.")

    args = parser.parse_args(argv)
    files = collect_input_files(args.input)
    if not files:
        print(f"No .tex or .pdf files found under {args.input}", file=sys.stderr)
        return 1

    counts = {"created": 0, "updated": 0, "skipped_duplicate": 0, "errors": 0}
    for file_path in files:
        try:
            ext = file_path.suffix.lower()
            if ext == ".tex":
                problem = parse_tex_file(
                    file_path,
                    olympiad=args.olympiad,
                    year=args.year,
                    ptype=args.type,
                    language=args.language,
                    difficulty=args.difficulty,
                    source_url=args.source_url,
                )
            elif ext == ".pdf":
                problem = parse_pdf_file(
                    file_path,
                    olympiad=args.olympiad,
                    year=args.year,
                    ptype=args.type,
                    language=args.language,
                    difficulty=args.difficulty,
                    source_url=args.source_url,
                )
            else:
                continue

            action, target = write_problem_and_update_catalog(
                problem,
                args.data_dir,
                overwrite=args.overwrite,
                dry_run=args.dry_run,
            )
            counts[action] += 1
            prefix = "[DRY-RUN] " if args.dry_run else ""
            print(f"{prefix}{action:17s} | {problem['id']} ({problem['type']}) <- {file_path.name} -> {target.name}")
        except Exception as exc:  # noqa: BLE001
            counts["errors"] += 1
            print(f"ERROR             | {file_path}: {exc}", file=sys.stderr)

    print(
        f"\nSummary: {counts['created']} created, {counts['updated']} updated, "
        f"{counts['skipped_duplicate']} skipped (duplicate), {counts['errors']} errors."
    )
    return 0 if counts["errors"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
