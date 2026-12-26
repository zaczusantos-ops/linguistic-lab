#!/usr/bin/env python3
"""Synchronize the full Linguistics archive from https://olimpicos.net/linguistics/.

Fetches all 7 linguistics olympiad index pages on olimpicos.net:
  IOL, APLO, NACLO, UKLO, OnLing, HKLO, and PLO (680 unique problems).

Downloads each problem PDF (cached locally in --cache-dir), extracts text via
`pdftotext -layout` (Poppler) or PyMuPDF/pdfplumber fallback, splits multi-problem
booklets (e.g. IOL Q1-5) into individual problems, heuristically parses tables,
scrambled lists, numeral equations, phonological pairs, and numbered tasks, writes
every problem to `public/data/problems/<id>.json`, and rebuilds `public/data/catalog.json`
without duplicating existing entries.

Usage:
  python3 scripts/sync_olimpicos.py
  python3 scripts/sync_olimpicos.py --olympiads iol aplo uklo --workers 8
"""

from __future__ import annotations

import argparse
import concurrent.futures
import html as htmllib
import json
import re
import shutil
import subprocess
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from schema import slugify, validate_problem

BASE_URL = "https://olimpicos.net"
USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) LinguisticLab/1.0"

OLYMPIAD_SLUGS: list[tuple[str, str]] = [
    ("iol", "IOL"),
    ("aplo", "APLO"),
    ("naclo", "NACLO"),
    ("uklo", "UKLO"),
    ("onling", "OnLing"),
    ("hklo", "HKLO"),
    ("plo", "PLO"),
]


def http_get(url: str, timeout: int = 25) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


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

                # Deterministic unique ID incorporating data-g + title slug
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
                        "pdf_url": f"{BASE_URL}{q_rel}" if q_rel else None,
                        "solution_pdf_url": f"{BASE_URL}{s_rel}" if s_rel else None,
                        "is_band_pdf": is_band_pdf,
                    }
                )

    return records


def download_and_extract_pdf(pdf_rel: str, cache_dir: Path) -> tuple[str, str]:
    """Download a PDF into cache_dir (if missing) and extract layout text."""
    safe_name = pdf_rel.lstrip("/").replace("/", "__")
    pdf_path = cache_dir / safe_name
    txt_path = cache_dir / f"{safe_name}.txt"

    if txt_path.exists():
        return (pdf_rel, txt_path.read_text(encoding="utf-8", errors="replace"))

    if not pdf_path.exists():
        url = f"{BASE_URL}{pdf_rel}"
        data = http_get(url, timeout=30)
        pdf_path.write_bytes(data)

    text = ""
    if shutil.which("pdftotext"):
        proc = subprocess.run(
            ["pdftotext", "-layout", str(pdf_path), "-"],
            capture_output=True,
            text=True,
            errors="replace",
            timeout=30,
        )
        if proc.returncode == 0:
            text = proc.stdout
    else:
        try:
            import fitz  # type: ignore

            with fitz.open(pdf_path) as doc:
                text = "\n\n".join(page.get_text("text") for page in doc)
        except Exception:  # noqa: BLE001
            text = ""

    txt_path.write_text(text, encoding="utf-8")
    return (pdf_rel, text)


def slice_band_problem_text(full_text: str, prob_num: str, title: str) -> str:
    """Extract only the slice corresponding to Problem N inside a multi-problem PDF booklet."""
    if not full_text.strip():
        return ""
    # Clean form feeds and page header noise
    text = full_text.replace("\x0c", "\n")

    # Match headings like "Problem 1 (20 points)." or "Problem 2." or "#2"
    num_esc = re.escape(prob_num.strip())
    if num_esc:
        pat = re.compile(
            rf"(?m)^[ \t]*(?:Problem|Task|Question)\s+{num_esc}\b[^\n]*",
            re.IGNORECASE,
        )
        matches = list(pat.finditer(text))
        if matches:
            start = matches[0].start()
            next_pat = re.compile(
                r"(?m)^[ \t]*(?:Problem|Task|Question)\s+(?:\d+|[A-Z])\b(?:\s*\(|\s*[.:—–-])",
                re.IGNORECASE,
            )
            end = len(text)
            for nm in next_pat.finditer(text, matches[0].end()):
                # Make sure it's not the same number repeated on a page header
                header_line = nm.group(0)
                if not re.search(rf"\b{num_esc}\b", header_line):
                    end = nm.start()
                    break
            return text[start:end].strip()

    # Fallback: locate by title mention
    if title and len(title) >= 4:
        idx = text.lower().find(title.lower())
        if idx >= 0:
            start = max(0, text.rfind("\n", 0, max(0, idx - 120)))
            return text[start : start + 5000].strip()

    return text[:4500].strip()


def infer_language_name(rec: dict[str, Any], text: str) -> str:
    """Infer target language name from problem title or opening paragraph."""
    title = rec["title"].strip()
    olympiad = rec["olympiad"]

    # IOL, APLO, UKLO, OnLing, HKLO titles are usually the language name itself
    if olympiad in {"IOL", "APLO", "OnLing", "HKLO"} and len(title.split()) <= 4:
        if not re.search(r"\b(problem|contest|team|round|paper)\b", title, re.I):
            return title

    # Look for explicit language descriptions in the first 1200 chars
    head = re.sub(r"\s+", " ", text[:1400])
    patterns = [
        r"\b(?:words|sentences|phrases|expressions|verb forms|numerals|numbers|examples|text)\s+(?:in|from)\s+(?:the\s+)?([A-ZÀ-Ý][A-Za-zÀ-ÿ'’\-]+(?:\s+[A-ZÀ-Ý][A-Za-zÀ-ÿ'’\-]+)?)",
        r"\b([A-ZÀ-Ý][A-Za-zÀ-ÿ'’\-]+(?:\s+[A-ZÀ-Ý][A-Za-zÀ-ÿ'’\-]+)?)\s+is\s+(?:a|an)\s+(?:[A-Za-z\-]+\s+){0,3}language\b",
        r"\bspoken\s+by\b.{0,40}\bin\b",
    ]
    stopwords = {
        "English",
        "Problem",
        "Here",
        "Below",
        "Table",
        "Note",
        "Notes",
        "Some",
        "These",
        "The",
        "This",
        "Task",
        "Assignment",
        "Round",
        "Points",
        "Marks",
        "Individual",
        "Contest",
    }
    for pat in patterns[:2]:
        m = re.search(pat, head)
        if m:
            cand = m.group(1).strip(" ,.;:()")
            if cand and cand.split()[0] not in stopwords and len(cand) >= 3:
                return cand

    if olympiad == "UKLO" and len(title.split()) <= 3:
        return title
    return title if len(title) <= 32 else "Linguistics Problem"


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


def clean_pdf_lines(raw_text: str) -> list[str]:
    """Remove page numbers, olympiad running headers, and blank padding lines."""
    raw_text = raw_text.replace("\x0c", "\n")
    lines: list[str] = []
    for line in raw_text.splitlines():
        s = line.strip()
        if not s:
            lines.append("")
            continue
        # Drop running page headers / footers
        if re.match(r"^\d{1,2}$", s):
            continue
        if re.search(
            r"\b(?:International|Asia Pacific|North American|United Kingdom|Hong Kong|Panini|Online)\s+.*Olympiad\b",
            s,
            re.I,
        ) and len(s) <= 110:
            continue
        if re.match(r"^(?:en\([A-Z]\)|Problems|Solutions|\d{4}\s*[–-]\s*Round\s*\d|Page\s+\d+)", s, re.I):
            continue
        if re.match(r"^©|\bCopyright\b|\ball rights reserved\b", s, re.I):
            continue
        lines.append(line.rstrip())
    return lines


def parse_extracted_problem_text(
    rec: dict[str, Any],
    raw_text: str,
) -> dict[str, Any]:
    """Turn extracted PDF layout text into a structured Linguistic Lab problem JSON."""
    lines = clean_pdf_lines(raw_text)
    full_clean = "\n".join(lines).strip()

    # Locate where tasks/assignments begin
    task_start_idx = len(lines)
    task_cue_re = re.compile(
        r"^\s*(?:Assignment\s+\d|Tasks?\b|Questions?\b|Problem\s+\d+\.\d|"
        r"(?:\(a\)|a\)|1\.)\s*(?:Translate|Give|Write|Mark|Explain|Fill|Determine|Match|Find|State|Complete|How)|"
        r"Translate\s+(?:the\s+following|into)|"
        r"Mark\s+stress\s+in|"
        r"Match\s+(?:the|each)|"
        r"Fill\s+in\s+the\s+gaps|"
        r"Write\s+(?:the\s+following|in\s+))",
        re.IGNORECASE,
    )

    # Scan after at least some intro/corpus lines
    for idx, line in enumerate(lines):
        if idx >= 4 and task_cue_re.match(line):
            task_start_idx = idx
            break

    body_lines = lines[:task_start_idx]
    tail_lines = lines[task_start_idx:]

    # Extract table-like rows (2-column or 4-column layout separated by 2+ spaces)
    intro_lines: list[str] = []
    pair_rows: list[tuple[str, str]] = []
    triple_rows: list[tuple[str, str, str]] = []
    equation_rows: list[str] = []
    kibuzi_sources: list[str] = []
    kibuzi_targets: list[tuple[str, str]] = []

    seen_corpus = False
    for line in body_lines:
        stripped = line.strip()
        if not stripped:
            if not seen_corpus and intro_lines and intro_lines[-1] != "":
                intro_lines.append("")
            continue

        # Check for arithmetic equation lines (exclude marginal legend notes like "(sg) = one person")
        if (
            re.search(r"\s[+\-−×÷]\s", stripped)
            and re.search(r"[=]", stripped)
            and not re.search(r"\([a-z]{1,5}\)\s*=", stripped)
            and len(stripped) <= 95
            and not stripped.endswith(".")
        ):
            equation_rows.append(stripped)
            seen_corpus = True
            continue

        # Split by 2+ spaces preserving layout columns
        cols = [c.strip() for c in re.split(r"\s{2,}", stripped) if c.strip()]

        # Filter out obvious marginal glossary notes like "(sg) = one person"
        cols = [c for c in cols if not re.match(r"^\([a-z]{1,5}\)\s*=", c)]

        # Strip leading index number if first column is just "1." or "1"
        if len(cols) >= 3 and re.match(r"^\d{1,2}[.)]?$", cols[0]):
            cols = cols[1:]

        # Drop header/footer artifacts where right column is a bare page number
        if len(cols) == 2 and re.match(r"^\d{1,2}$", cols[1]) and len(cols[0]) > 25:
            continue

        # 4-column side-by-side table (2 pairs on one line, very common in APLO/UKLO!)
        if len(cols) == 4 and all(len(c) <= 45 for c in cols):
            pair_rows.append((cols[0], cols[1]))
            pair_rows.append((cols[2], cols[3]))
            seen_corpus = True
            continue

        # 3-column table (e.g. Form A | Form B | Gloss)
        if len(cols) == 3 and all(len(c) <= 48 for c in cols):
            triple_rows.append((cols[0], cols[1], cols[2]))
            seen_corpus = True
            continue

        # 2-column table (Source | Translation)
        if len(cols) == 2 and len(cols[0]) <= 68 and len(cols[1]) <= 90:
            # Avoid accidentally capturing prose lines split by a typo double-space
            if len(cols[0].split()) <= 10 and not (
                len(cols[0]) > 40 and cols[0].endswith(",")
            ):
                pair_rows.append((cols[0], cols[1]))
                seen_corpus = True
                continue

        # Lettered Kibuzi translations: "A. The dog..." or "(a) The dog..."
        lm = re.match(r"^(?:\(([A-Z])\)|([A-Z])[.)])\s+(.+)$", stripped)
        if lm and len(stripped) <= 130:
            lbl = lm.group(1) or lm.group(2)
            kibuzi_targets.append((lbl, lm.group(3).strip()))
            seen_corpus = True
            continue

        # Numbered Kibuzi source items: "1. Gizonak..."
        nm = re.match(r"^(\d{1,2})[.)]\s+(.+)$", stripped)
        if nm and len(stripped) <= 130:
            kibuzi_sources.append(nm.group(2).strip())
            seen_corpus = True
            continue

        if not seen_corpus or len(intro_lines) < 12:
            intro_lines.append(stripped)

    # Extract tasks from tail_lines
    tasks: list[dict[str, str]] = []
    if tail_lines:
        cur_label = ""
        cur_buf: list[str] = []
        for line in tail_lines:
            s = line.strip()
            if not s:
                continue
            tm = re.match(
                r"^(?:Assignment\s+(\d+[a-z]?)|(?:Problem|Task)\s+(\d+[a-z]?)|\(([a-z0-9]{1,3})\)|(\d{1,2}[a-z]?|[a-z])[.)])\s+(.+)$",
                s,
                re.I,
            )
            if tm:
                if cur_buf:
                    tasks.append(
                        {
                            "id": f"t{len(tasks) + 1}",
                            "label": cur_label or str(len(tasks) + 1),
                            "prompt": " ".join(cur_buf).strip()[:500],
                        }
                    )
                cur_label = next(g for g in tm.groups()[:4] if g is not None)
                cur_buf = [tm.group(5).strip()]
            else:
                if not cur_buf:
                    cur_label = str(len(tasks) + 1)
                    cur_buf = [s]
                elif len(" ".join(cur_buf)) < 420:
                    cur_buf.append(s)
        if cur_buf:
            tasks.append(
                {
                    "id": f"t{len(tasks) + 1}",
                    "label": cur_label or str(len(tasks) + 1),
                    "prompt": " ".join(cur_buf).strip()[:500],
                }
            )
    tasks = tasks[:20]

    # Build clean intro text (collapse wrapped lines into clean paragraphs)
    intro_paragraphs: list[str] = []
    buf: list[str] = []
    for ln in intro_lines:
        if ln == "":
            if buf:
                intro_paragraphs.append(" ".join(buf))
                buf = []
        else:
            buf.append(ln)
    if buf:
        intro_paragraphs.append(" ".join(buf))
    intro_text = "\n\n".join(intro_paragraphs).strip()
    if len(intro_text) > 2200:
        intro_text = intro_text[:2200].rsplit(" ", 1)[0] + "…"
    if not intro_text:
        intro_text = (
            f"{rec['olympiad']} {rec['year']} ({rec['round']}) — Problem {rec['problem_number']}: {rec['title']}.\n\n"
            "Open the Official Problem PDF above to inspect any diagrams, scripts, or full formatting."
        )

    language = infer_language_name(rec, full_clean)
    lower_all = f"{intro_text} {rec['title']}".lower()

    # Decide problem type & build corpus
    is_kibuzi_hint = any(
        kw in lower_all
        for kw in (
            "random order",
            "scrambled",
            "jumbled",
            "out of order",
            "no particular order",
            "determine the correct correspondence",
            "match each",
            "mixed up",
        )
    )
    is_numeral_hint = any(
        kw in lower_all
        for kw in ("arithmetic", "equation", "numeral", "number system", "counting", "math", "base-")
    )
    is_phonology_hint = any(
        kw in lower_all
        for kw in (
            "stressed syllable",
            "stress",
            "phonolog",
            "vowel harmony",
            "devoicing",
            "allophon",
            "consonant mutation",
            "sound change",
            "tone",
            "pronunciation",
        )
    )

    ptype = "rosetta"
    corpus: dict[str, Any]

    if len(equation_rows) >= 3 or (is_numeral_hint and len(equation_rows) >= 2):
        ptype = "numerals"
        corpus = {
            "kind": "equations",
            "entries": [
                {"id": f"n-{i}", "expression": expr}
                for i, expr in enumerate(equation_rows[:40], start=1)
            ],
        }
    elif len(kibuzi_sources) >= 3 and len(kibuzi_targets) >= 3:
        ptype = "kibuzi"
        corpus = {
            "sourceLabel": language,
            "targetLabel": "Translations (Scrambled)",
            "sourceItems": [
                {"id": f"s-{i}", "text": t}
                for i, t in enumerate(kibuzi_sources[:32], start=1)
            ],
            "targetItems": [
                {"id": f"t-{i}", "label": lbl, "text": t}
                for i, (lbl, t) in enumerate(kibuzi_targets[:32], start=1)
            ],
        }
    elif is_kibuzi_hint and len(pair_rows) >= 4:
        ptype = "kibuzi"
        corpus = {
            "sourceLabel": language,
            "targetLabel": "Translations (Scrambled)",
            "sourceItems": [
                {"id": f"s-{i}", "text": s}
                for i, (s, _) in enumerate(pair_rows[:30], start=1)
            ],
            "targetItems": [
                {
                    "id": f"t-{i}",
                    "label": chr(65 + ((i - 1) % 26)),
                    "text": t,
                }
                for i, (_, t) in enumerate(pair_rows[:30], start=1)
            ],
        }
    elif len(triple_rows) >= 4 and (is_phonology_hint or len(pair_rows) < 4):
        ptype = "phonology"
        corpus = {
            "formALabel": "Form A",
            "formBLabel": "Form B",
            "entries": [
                {"id": f"p-{i}", "formA": a, "formB": b, "gloss": g}
                for i, (a, b, g) in enumerate(triple_rows[:45], start=1)
            ],
        }
    elif len(pair_rows) >= 2:
        ptype = "rosetta"
        corpus = {
            "sourceLabel": language,
            "targetLabel": "English / Gloss",
            "entries": [
                {"id": f"r-{i}", "source": s, "target": t}
                for i, (s, t) in enumerate(pair_rows[:55], start=1)
            ],
        }
    elif len(triple_rows) >= 2:
        ptype = "rosetta"
        corpus = {
            "sourceLabel": language,
            "targetLabel": "Translation",
            "entries": [
                {"id": f"r-{i}", "source": a, "target": b, "note": g}
                for i, (a, b, g) in enumerate(triple_rows[:55], start=1)
            ],
        }
    elif len(kibuzi_sources) >= 2:
        ptype = "rosetta"
        corpus = {
            "sourceLabel": language,
            "targetLabel": "Notes",
            "entries": [
                {"id": f"r-{i}", "source": s, "target": ""}
                for i, s in enumerate(kibuzi_sources[:40], start=1)
            ],
        }
    else:
        # Diagram / script / solutions-only problem: include readable lines so workbench stays useful
        fallback_lines = [
            ln.strip()
            for ln in body_lines
            if 2 <= len(ln.strip()) <= 110 and ln.strip() not in intro_text
        ][:25]
        ptype = "numerals" if is_numeral_hint else "rosetta"
        if ptype == "numerals":
            corpus = {
                "kind": "list",
                "entries": [
                    {"id": f"n-{i}", "expression": ln}
                    for i, ln in enumerate(fallback_lines, start=1)
                ],
            }
        else:
            corpus = {
                "sourceLabel": language,
                "targetLabel": "English / Notes",
                "entries": [
                    {"id": f"r-{i}", "source": ln, "target": ""}
                    for i, ln in enumerate(fallback_lines, start=1)
                ],
            }

    if not tasks:
        tasks = [
            {
                "id": "t1",
                "label": "1",
                "prompt": "Solve the tasks in the Official Problem PDF and record your rules and translations here.",
            }
        ]

    problem: dict[str, Any] = {
        "id": rec["id"],
        "title": rec["title"],
        "olympiad": rec["olympiad"],
        "year": rec["year"],
        "language": language,
        "type": ptype,
        "difficulty": infer_difficulty(rec),
        "source_url": rec["source_url"],
        "round": rec["round"],
        "problem_number": rec["problem_number"],
        "intro": intro_text,
        "corpus": corpus,
        "tasks": tasks,
    }
    if rec.get("pdf_url"):
        problem["pdf_url"] = rec["pdf_url"]
    if rec.get("solution_pdf_url"):
        problem["solution_pdf_url"] = rec["solution_pdf_url"]

    return problem


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Sync all Linguistics Olympiad problems from olimpicos.net into Linguistic Lab."
    )
    parser.add_argument(
        "--olympiads",
        nargs="+",
        default=[s for s, _ in OLYMPIAD_SLUGS],
        help="Olympiad slugs to sync (default: all 7 — iol aplo naclo uklo onling hklo plo).",
    )
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=Path(__file__).resolve().parent.parent / "public" / "data",
        help="Target data directory (default: public/data).",
    )
    parser.add_argument(
        "--cache-dir",
        type=Path,
        default=Path("/tmp/olimpicos_pdf_cache"),
        help="Local cache directory for downloaded PDFs and extracted text.",
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=8,
        help="Number of concurrent download/extraction threads (default: 8).",
    )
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
            print(f"Skipping unknown slug: {slug}", file=sys.stderr)
            continue
        recs = scrape_olympiad_index(slug_l, slug_map[slug_l])
        print(f"Indexed {slug_map[slug_l]:6s}: {len(recs):3d} problems")
        all_records.extend(recs)

    unique_pdfs = sorted({r["pdf_rel"] for r in all_records if r.get("pdf_rel")})
    print(f"\nDownloading & extracting {len(unique_pdfs)} unique problem PDFs ({args.workers} workers)...")

    pdf_texts: dict[str, str] = {}
    failed_pdfs: list[tuple[str, str]] = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        future_map = {
            pool.submit(download_and_extract_pdf, rel, args.cache_dir): rel
            for rel in unique_pdfs
        }
        done_count = 0
        for fut in concurrent.futures.as_completed(future_map):
            rel = future_map[fut]
            done_count += 1
            try:
                _, txt = fut.result()
                pdf_texts[rel] = txt
            except Exception as exc:  # noqa: BLE001
                failed_pdfs.append((rel, str(exc)))
                pdf_texts[rel] = ""
            if done_count % 100 == 0 or done_count == len(unique_pdfs):
                print(f"  PDFs processed: {done_count}/{len(unique_pdfs)} (errors: {len(failed_pdfs)})")

    # Preserve existing non-olimpicos curated showcase problems (e.g. OBL + curated demos)
    existing_catalog = (
        json.loads(catalog_path.read_text(encoding="utf-8"))
        if catalog_path.exists()
        else {"version": "1.0.0", "problems": []}
    )
    preserved_entries: dict[str, dict[str, Any]] = {}
    for entry in existing_catalog.get("problems", []):
        if entry["id"] in {
            "uklo-2021-swahili-verbs",
            "iol-2019-basque-clauses",
            "naclo-2018-nahuatl-numerals",
            "obl-2022-turkish-alternations",
        }:
            preserved_entries[entry["id"]] = entry

    new_entries: dict[str, dict[str, Any]] = dict(preserved_entries)
    type_counts: dict[str, int] = {}
    populated_corpus = 0

    for rec in all_records:
        raw_txt = pdf_texts.get(rec["pdf_rel"] or "", "")
        if rec["is_band_pdf"] and raw_txt:
            prob_txt = slice_band_problem_text(raw_txt, rec["problem_number"], rec["title"])
        else:
            prob_txt = raw_txt

        problem = parse_extracted_problem_text(rec, prob_txt)
        errs = validate_problem(problem)
        if errs:
            print(f"WARN validation failed for {problem['id']}: {errs}", file=sys.stderr)
            continue

        out_path = problems_dir / f"{problem['id']}.json"
        out_path.write_text(
            json.dumps(problem, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

        # Count corpus rows
        c = problem["corpus"]
        n_items = len(c.get("entries", [])) + len(c.get("sourceItems", []))
        if n_items > 0:
            populated_corpus += 1
        type_counts[problem["type"]] = type_counts.get(problem["type"], 0) + 1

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
        "version": "1.1.0",
        "updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "problems": sorted_entries,
    }
    catalog_path.write_text(
        json.dumps(catalog, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    print(f"\nSynced {len(all_records)} olimpicos.net problems ({populated_corpus} with parsed corpus entries).")
    print(f"Total catalog size: {len(sorted_entries)} problems.")
    print(f"Type distribution: {type_counts}")
    if failed_pdfs:
        print(f"PDF fetch errors ({len(failed_pdfs)}): {failed_pdfs[:5]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
