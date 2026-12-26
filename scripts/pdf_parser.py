"""Unified PDF text, corpus, task, and solution extractor for Linguistic Lab."""

from __future__ import annotations

import re
import shutil
import subprocess
import urllib.request
from pathlib import Path
from typing import Any

USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) LinguisticLab/1.0"


def http_get(url: str, timeout: int = 25) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def download_and_extract_pdf_url(url: str, cache_dir: Path, cache_key: str) -> str:
    """Download a PDF into cache_dir (if not cached) and return pdftotext -layout output."""
    safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", cache_key)
    pdf_path = cache_dir / f"{safe_name}.pdf"
    txt_path = cache_dir / f"{safe_name}.txt"

    if txt_path.exists():
        return txt_path.read_text(encoding="utf-8", errors="replace")

    if not pdf_path.exists():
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
    return text


def is_garbled_or_empty_pdf(text: str) -> bool:
    """Detect scanned/image-only or broken custom-font-encoded PDFs (e.g. legacy 2007 PDFs)."""
    stripped = re.sub(r"\s+", "", text)
    if len(stripped) < 60:
        return True
    alpha = sum(1 for ch in stripped if ch.isalpha())
    return (alpha / max(1, len(stripped))) < 0.42


def split_uklo_problem_and_solution(raw_text: str) -> tuple[str, str]:
    """Separate UKLO problem pages from Answers / Solution / Explanations / References pages."""
    pages = raw_text.split("\x0c")
    prob_pages: list[str] = []
    sol_pages: list[str] = []
    in_solution = False

    sol_header_re = re.compile(
        r"(?im)^\s*(?:Problem\s+\d+[^\n]*\b(?:Answers?|Solutions?|Explanations?|Commentary|Marking)\b|"
        r"(?:Answers?|Solutions?|Solution\s+and\s+marking|Marking\s+scheme|Explanations?|Commentary|Notes\s+for\s+markers)\s*[.:]?\s*$|"
        r"References\s+and\s+further\s+reading)"
    )

    for idx, pg in enumerate(pages):
        # Never treat page 1 as solution unless it explicitly starts with "Solution"
        if not in_solution and idx >= 1:
            top_lines = "\n".join(l.strip() for l in pg.splitlines() if l.strip())[:450]
            if sol_header_re.search(top_lines):
                in_solution = True
        if in_solution:
            sol_pages.append(pg)
        else:
            prob_pages.append(pg)

    prob_text = "\n".join(prob_pages).strip()
    # Also strip trailing inline "Solution and marking" if it appears on the last problem page
    inline_sol = re.search(
        r"(?im)^\s*(?:Solution\s+and\s+marking|Answers?\s+and\s+explanations?|Marking\s+scheme)\b",
        prob_text,
    )
    if inline_sol and inline_sol.start() > 300:
        extra_sol = prob_text[inline_sol.start() :].strip()
        prob_text = prob_text[: inline_sol.start()].strip()
        sol_pages.insert(0, extra_sol)

    sol_text = "\n\n".join(p.strip() for p in sol_pages if p.strip()).strip()
    # Trim references section from solution notes if excessively long
    ref_m = re.search(r"(?im)^\s*References\s+and\s+further\s+reading\b", sol_text)
    if ref_m and ref_m.start() > 120:
        sol_text = sol_text[: ref_m.start()].strip()
    if len(sol_text) > 3600:
        sol_text = sol_text[:3600].rsplit("\n", 1)[0].strip() + "\n…"

    return prob_text, sol_text


def clean_pdf_lines(raw_text: str) -> list[str]:
    """Remove page numbers, olympiad running headers, and copyright footers."""
    raw_text = raw_text.replace("\x0c", "\n")
    lines: list[str] = []
    for line in raw_text.splitlines():
        s = line.strip()
        if not s:
            lines.append("")
            continue
        if re.match(r"^\d{1,2}$", s):
            continue
        if (
            re.search(
                r"\b(?:International|Asia Pacific|North American|United Kingdom|UK|Hong Kong|Panini|Online)\s+.*Olympiad\b",
                s,
                re.I,
            )
            and len(s) <= 120
        ):
            continue
        if re.match(
            r"^(?:en\([A-Z]\)|Problems|Solutions|\d{4}\s*[–-]\s*Round\s*\d|Round\s*[12]|Page\s+\d+|Your\s+name\s*:.*)$",
            s,
            re.I,
        ):
            continue
        if re.match(r"^©|\bCopyright\b|\ball rights reserved\b", s, re.I):
            continue
        if re.match(r"^\([A-Z]\)\s+.+\(\d+/\d+\)$", s):
            continue
        lines.append(line.rstrip())
    return lines


# Comprehensive task start detector covering NACLO, UKLO, IOL, APLO, HKLO, PLO, OnLing
TASK_START_RE = re.compile(
    r"^\s*(?:"
    r"[A-Z]\d+[.):]\s+|"  # NACLO: A1., B2., F1.
    r"Q\.?\s*\d+(?:\.\d+)?[.):]?\s+|"  # UKLO: Q 1.1, Q.1., Q1.2, Q1
    r"Question\s+\d+(?:\.\d+)?[.):]?\s+|"
    r"Assignment(?:\s+\d+[a-z]?)?[.:)]?\s+|"  # IOL / PLO: Assignment. / Assignment 1.
    r"Tasks?(?:\s+\d+[a-z]?)?[.:)]?\s+|"
    r"Problem\s+\d+\.\d+[.:)]?\s+|"  # IOL / APLO: Problem 1.1
    r"Part\s+(?:\d+|[A-Z])[.:)]?\s+|"
    r"\(\d{1,2}\)\s+(?=[A-Z])|"  # HKLO: (1) The following...
    r"(?:Your\s+task|Tasks?\s*:|Questions?\s*:|Answer\s+the\s+following)|"
    r"(?:\d{1,2}\.\d{1,2}[.)]?\s+)(?=[A-Z])|"  # UKLO/IOL: 1.1 Translate...
    r"(?:(?:\([a-z]\)|[a-z]\)|[1-9]\.)\s+)?(?:Translate|Fill\s+in|Determine|Match|Give\s+the|Write\s+(?:the|down|in|out)|"
    r"Mark\s+stress|Explain|Find\s+(?:out|the)|State\s+the|Complete\s+the|Construct\s+a|Predict|Calculate|"
    r"Identify|Decipher|Reconstruct|Show\s+how|Provide\s+the|What\s+(?:is|are|does|do|would)|"
    r"How\s+(?:would|do|does|is|are|many)|Which\s+of|Why\s+(?:do|does|is|are))\b"
    r")",
    re.IGNORECASE,
)

SUB_ITEM_RE = re.compile(
    r"^\s*(?:"
    r"([A-Z]\d+)[.):]\s+|"
    r"(Q\.?\s*\d+(?:\.\d+)?)[.):]?\s+|"
    r"(?:Assignment|Task|Question|Problem|Part)\s*([\dA-Za-z.]+)[.):]?\s+|"
    r"\((\d{1,2}|[a-z])\)\s+|"
    r"(\d{1,2}(?:\.\d{1,2})?|[a-z])[.)]\s+"
    r")(.+)$",
    re.IGNORECASE,
)

# Footer/note boundary inside task tail (stop capturing footnotes as tasks)
FOOTNOTE_BOUNDARY_RE = re.compile(
    r"^\s*(?:Note\s*:|Notes\s*:|Data\s+Source\s*:|Acknowledgements?\b|References\b|—\s*[A-Z]|!\s*$|△)",
    re.IGNORECASE,
)


def extract_tasks_from_lines(lines: list[str], corpus_end_hint: int = 4) -> tuple[int, list[dict[str, str]]]:
    """Locate the task section in cleaned PDF lines and return (task_start_idx, tasks)."""
    n = len(lines)
    start_idx = n

    # Pass 1: find earliest strong task header after opening lines
    min_search = min(max(2, corpus_end_hint), max(2, n - 1))
    for idx in range(min_search, n):
        line = lines[idx]
        s = line.strip()
        if not s:
            continue
        if TASK_START_RE.match(line):
            # Avoid false positive on opening intro sentence like "Translate?" or "What is X?" on line 2
            if idx < 6 and not re.match(r"^(?:[A-Z]\d+[.)]|Q\.?\s*\d|Assignment|Task|Problem\s+\d+\.\d|\(\d+\))", s, re.I):
                continue
            start_idx = idx
            break

    # Pass 2: if no header matched after corpus_end_hint, scan entire document from line 2 for strong markers
    if start_idx == n:
        strong_re = re.compile(
            r"^\s*(?:[A-Z]\d+[.):]\s+|Q\.?\s*\d+(?:\.\d+)?[.):]?\s+|Assignment[.\s:]|Task\s*\d*[.:]|Problem\s+\d+\.\d|\(\d+\)\s+[A-Z])",
            re.I,
        )
        for idx in range(2, n):
            if strong_re.match(lines[idx]):
                start_idx = idx
                break

    # Pass 3: scan for question sentences or imperative lines anywhere in the bottom 60% of the document
    if start_idx == n:
        bottom_start = max(2, int(n * 0.35))
        for idx in range(bottom_start, n):
            s = lines[idx].strip()
            if not s or FOOTNOTE_BOUNDARY_RE.match(s):
                continue
            if (
                s.endswith("?")
                or re.match(
                    r"^(?:Translate|Fill\s+in|Determine|Match|Give|Write|Mark|Explain|Find|State|Complete|Construct|Predict|Calculate|Identify|Decipher|Reconstruct|Answer)\b",
                    s,
                    re.I,
                )
            ):
                start_idx = idx
                break

    if start_idx >= n:
        return (n, [])

    tail = lines[start_idx:]
    tasks: list[dict[str, str]] = []
    current_group_prefix = ""
    cur_label = ""
    cur_buf: list[str] = []

    def flush_current() -> None:
        nonlocal cur_label, cur_buf
        if not cur_buf:
            return
        prompt = re.sub(r"\s+", " ", " ".join(cur_buf)).strip()
        if len(prompt) >= 3:
            tasks.append(
                {
                    "id": f"t{len(tasks) + 1}",
                    "label": cur_label or str(len(tasks) + 1),
                    "prompt": prompt[:550],
                }
            )
        cur_label = ""
        cur_buf = []

    for line in tail:
        s = line.strip()
        if not s:
            continue
        if FOOTNOTE_BOUNDARY_RE.match(s):
            # Stop at language background footnotes at the very end if we already have tasks
            if tasks or cur_buf:
                break
            continue

        # Check for major section header (e.g. "A1. Construct a Totonac sentence..." or "Q 1.1 Fill in...")
        major_m = re.match(
            r"^(?:([A-Z]\d+)[.):]|(Q\.?\s*\d+(?:\.\d+)?)[.):]?|(?:Assignment|Task|Problem|Part|Question)\s*([\dA-Za-z.]*)[.):]?|\((\d{1,2})\))\s*(.*)$",
            s,
            re.I,
        )
        if major_m and (major_m.group(1) or major_m.group(2) or major_m.group(4) or re.match(r"^(?:Assignment|Task|Problem\s+\d+\.\d|Part\s+[A-Z0-9]|Question\s+\d)", s, re.I)):
            flush_current()
            lbl = next((g for g in major_m.groups()[:4] if g), "")
            lbl = re.sub(r"\s+", "", lbl) or str(len(tasks) + 1)
            rest = (major_m.group(5) or "").strip()
            current_group_prefix = lbl
            cur_label = lbl
            cur_buf = [rest] if rest else [s]
            continue

        # Check for sub-item (e.g. "10. The fox comes out...", "(a) a cup", "a. your hair")
        sub_m = SUB_ITEM_RE.match(line)
        if sub_m:
            sub_lbl = next((g for g in sub_m.groups()[:5] if g), "")
            sub_text = sub_m.group(6).strip()
            # Handle 2-column gap lists on one line like "(a) dog    (i) cat"
            split_cols = re.split(r"\s{3,}(?=(?:\([a-z0-9]{1,3}\)|[a-z0-9]{1,2}[.)])\s+)", s)
            if len(split_cols) >= 2:
                flush_current()
                for chunk in split_cols:
                    cm = SUB_ITEM_RE.match(chunk.strip())
                    if cm:
                        cl = next((g for g in cm.groups()[:5] if g), "")
                        ct = cm.group(6).strip()
                        lbl = f"{current_group_prefix}.{cl}" if current_group_prefix and cl != current_group_prefix else cl
                        tasks.append(
                            {
                                "id": f"t{len(tasks) + 1}",
                                "label": lbl[:16] or str(len(tasks) + 1),
                                "prompt": ct[:550],
                            }
                        )
                continue

            flush_current()
            lbl = (
                f"{current_group_prefix}.{sub_lbl}"
                if current_group_prefix and sub_lbl != current_group_prefix and len(sub_lbl) <= 3
                else sub_lbl
            )
            cur_label = re.sub(r"\s+", "", lbl)[:16] or str(len(tasks) + 1)
            cur_buf = [sub_text]
            continue

        # Continuation line or standalone imperative question
        if not cur_buf:
            cur_label = str(len(tasks) + 1)
            cur_buf = [s]
        elif (
            re.match(
                r"^(?:Translate|Explain|Fill\s+in|Determine|Match|Give\s+the|Write|Mark\s+stress|State|What|Why|How)\b",
                s,
                re.I,
            )
            and len(" ".join(cur_buf)) > 40
        ):
            flush_current()
            cur_label = str(len(tasks) + 1)
            cur_buf = [s]
        elif len(" ".join(cur_buf)) < 460:
            cur_buf.append(s)

    flush_current()

    # Deduplicate and cap at 36 tasks so interactive Tasks tab stays snappy
    cleaned_tasks: list[dict[str, str]] = []
    seen_prompts: set[str] = set()
    for t in tasks:
        key = t["prompt"].lower()
        if key in seen_prompts or len(t["prompt"]) < 3:
            continue
        seen_prompts.add(key)
        cleaned_tasks.append(
            {
                "id": f"t{len(cleaned_tasks) + 1}",
                "label": t["label"],
                "prompt": t["prompt"],
            }
        )
        if len(cleaned_tasks) >= 36:
            break

    return (start_idx, cleaned_tasks)


def extract_gap_table_tasks(lines: list[str]) -> list[dict[str, str]]:
    """Fallback for table-only problems like APLO 2019 Urarina where tasks are numbered blanks (1..10) inside a table."""
    gap_tasks: list[dict[str, str]] = []
    for line in lines:
        s = line.strip()
        if not s:
            continue
        cols = [c.strip() for c in re.split(r"\s{2,}", s) if c.strip()]
        if len(cols) >= 3:
            # Look for a bare cell matching a gap number (1..20) or letter (a)..(z)
            for c in cols:
                if re.match(r"^(?:\d{1,2}|\([a-z]\))$", c):
                    gap_tasks.append(
                        {
                            "id": f"t{len(gap_tasks) + 1}",
                            "label": c.strip("()"),
                            "prompt": f"Fill in blank ({c.strip('()')}): {' | '.join(cols)}",
                        }
                    )
                    break
    return gap_tasks[:24]


def infer_language_name(title: str, olympiad: str, text: str) -> str:
    """Infer target language name from problem title or opening paragraph."""
    title_c = title.strip()
    if olympiad in {"IOL", "APLO", "OnLing", "HKLO"} and len(title_c.split()) <= 4:
        if not re.search(r"\b(problem|contest|team|round|paper)\b", title_c, re.I):
            return title_c

    head = re.sub(r"\s+", " ", text[:1600])
    patterns = [
        r"\b(?:words|sentences|phrases|expressions|verb forms|numerals|numbers|examples|text)\s+(?:in|from)\s+(?:the\s+)?([A-ZÀ-Ý][A-Za-zÀ-ÿ'’\-]+(?:\s+[A-ZÀ-Ý][A-Za-zÀ-ÿ'’\-]+)?)",
        r"\b([A-ZÀ-Ý][A-Za-zÀ-ÿ'’\-]+(?:\s+[A-ZÀ-Ý][A-Za-zÀ-ÿ'’\-]+)?)\s+is\s+(?:a|an|one\s+of\s+the)\s+(?:[A-Za-z\-]+\s+){0,4}language",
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
        "Below",
        "Above",
    }
    for pat in patterns:
        m = re.search(pat, head)
        if m:
            cand = m.group(1).strip(" ,.;:()")
            if cand and cand.split()[0] not in stopwords and len(cand) >= 3:
                return cand

    if olympiad == "UKLO" and len(title_c.split()) <= 3:
        return title_c
    return title_c if len(title_c) <= 36 else "Linguistics Problem"


def build_problem_from_text(
    *,
    problem_id: str,
    title: str,
    olympiad: str,
    year: int,
    difficulty: str,
    raw_text: str,
    source_url: str,
    round_label: str | None = None,
    problem_number: str | None = None,
    pdf_url: str | None = None,
    solution_pdf_url: str | None = None,
    language_override: str | None = None,
    type_override: str | None = None,
    solution_notes: str | None = None,
    extra_intro_footer: str | None = None,
) -> dict[str, Any]:
    """Parse extracted problem text into a full standardized Linguistic Lab Problem dict."""
    garbled = is_garbled_or_empty_pdf(raw_text)

    if garbled:
        intro_parts = [
            f"{olympiad} {year}" + (f" ({round_label})" if round_label else "") + f" — {title}."
        ]
        if extra_intro_footer:
            intro_parts.append(extra_intro_footer)
        intro_parts.append(
            "The original PDF for this archival problem uses scanned imagery or non-Unicode font encoding. "
            "Use the Problem PDF button above to inspect the original sheet while recording your glossary, rules, and answers here."
        )
        g_type = type_override or "rosetta"
        if g_type == "kibuzi":
            g_corpus: dict[str, Any] = {
                "sourceLabel": language_override or title,
                "targetLabel": "Translations (Scrambled)",
                "sourceItems": [],
                "targetItems": [],
            }
        elif g_type == "numerals":
            g_corpus = {"kind": "list", "entries": []}
        elif g_type == "phonology":
            g_corpus = {"formALabel": "Form A", "formBLabel": "Form B", "entries": []}
        else:
            g_corpus = {
                "sourceLabel": language_override or title,
                "targetLabel": "English / Gloss",
                "entries": [],
            }

        problem: dict[str, Any] = {
            "id": problem_id,
            "title": title,
            "olympiad": olympiad,
            "year": year,
            "language": language_override or title,
            "type": g_type,
            "difficulty": difficulty,
            "source_url": source_url,
            "intro": "\n\n".join(intro_parts),
            "corpus": g_corpus,
            "tasks": [
                {
                    "id": "t1",
                    "label": "1",
                    "prompt": f"Refer to the archival Problem PDF ({title}) and enter your full translation, correspondence, or rules here.",
                }
            ],
        }
        if round_label:
            problem["round"] = round_label
        if problem_number:
            problem["problem_number"] = problem_number
        if pdf_url:
            problem["pdf_url"] = pdf_url
        if solution_pdf_url:
            problem["solution_pdf_url"] = solution_pdf_url
        if solution_notes:
            problem["solution"] = {"notes": solution_notes, "answers": {}}
        return problem

    lines = clean_pdf_lines(raw_text)
    full_clean = "\n".join(lines).strip()

    # Extract tasks & locate task boundary
    task_start_idx, tasks = extract_tasks_from_lines(lines)
    if not tasks:
        tasks = extract_gap_table_tasks(lines)

    body_lines = lines[:task_start_idx]

    # Parse corpus rows from body_lines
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

        # Arithmetic equations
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

        cols = [c.strip() for c in re.split(r"\s{2,}", stripped) if c.strip()]
        cols = [c for c in cols if not re.match(r"^\([a-z]{1,5}\)\s*=", c)]

        if len(cols) >= 3 and re.match(r"^\d{1,2}[.)]?$", cols[0]):
            cols = cols[1:]

        if len(cols) == 2 and re.match(r"^\d{1,2}$", cols[1]) and len(cols[0]) > 25:
            continue

        if len(cols) == 4 and all(len(c) <= 45 for c in cols):
            pair_rows.append((cols[0], cols[1]))
            pair_rows.append((cols[2], cols[3]))
            seen_corpus = True
            continue

        if len(cols) == 3 and all(len(c) <= 48 for c in cols):
            triple_rows.append((cols[0], cols[1], cols[2]))
            seen_corpus = True
            continue

        if len(cols) == 2 and len(cols[0]) <= 68 and len(cols[1]) <= 95:
            if len(cols[0].split()) <= 10 and not (len(cols[0]) > 40 and cols[0].endswith(",")):
                pair_rows.append((cols[0], cols[1]))
                seen_corpus = True
                continue

        lm = re.match(r"^(?:\(([A-Z])\)|([A-Z])[.)])\s+(.+)$", stripped)
        if lm and len(stripped) <= 130:
            lbl = lm.group(1) or lm.group(2)
            kibuzi_targets.append((lbl, lm.group(3).strip()))
            seen_corpus = True
            continue

        nm = re.match(r"^(\d{1,2})[.)]\s+(.+)$", stripped)
        if nm and len(stripped) <= 130:
            kibuzi_sources.append(nm.group(2).strip())
            seen_corpus = True
            continue

        if not seen_corpus or len(intro_lines) < 14:
            intro_lines.append(stripped)

    # If still no tasks found, extract any question / assignment sentences from intro_lines or tail of body
    if not tasks:
        for ln in reversed(lines):
            s = ln.strip()
            if not s or FOOTNOTE_BOUNDARY_RE.match(s):
                continue
            if "?" in s or re.search(
                r"\b(translate|determine|explain|fill in|find|match|give|write|deduce|identify|reconstruct|complete)\b",
                s,
                re.I,
            ):
                tasks.insert(
                    0,
                    {"id": "t1", "label": "1", "prompt": s[:500]},
                )
                if len(tasks) >= 5:
                    break
        for i, t in enumerate(tasks, start=1):
            t["id"] = f"t{i}"
            t["label"] = str(i)

    # Final fallback: use the concluding non-footnote instruction paragraph from the problem text itself
    if not tasks:
        tail_paras = [ln.strip() for ln in lines if ln.strip() and not FOOTNOTE_BOUNDARY_RE.match(ln.strip())]
        snippet = " ".join(tail_paras[-3:])[:420] if tail_paras else f"Analyze the {title} dataset and write your solution."
        tasks = [{"id": "t1", "label": "1", "prompt": snippet}]

    # Build intro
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
    if extra_intro_footer:
        intro_text = f"{intro_text}\n\n{extra_intro_footer}".strip()
    if len(intro_text) > 2400:
        intro_text = intro_text[:2400].rsplit(" ", 1)[0] + "…"
    if not intro_text:
        intro_text = f"{olympiad} {year} — {title}."

    language = language_override or infer_language_name(title, olympiad, full_clean)
    lower_all = f"{intro_text} {title}".lower()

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

    ptype = type_override or "rosetta"
    if not type_override:
        if len(equation_rows) >= 3 or (is_numeral_hint and len(equation_rows) >= 2):
            ptype = "numerals"
        elif (len(kibuzi_sources) >= 3 and len(kibuzi_targets) >= 3) or (
            is_kibuzi_hint and len(pair_rows) >= 4
        ):
            ptype = "kibuzi"
        elif len(triple_rows) >= 4 and (is_phonology_hint or len(pair_rows) < 4):
            ptype = "phonology"
        elif is_numeral_hint and not pair_rows:
            ptype = "numerals"
        else:
            ptype = "rosetta"

    corpus: dict[str, Any]
    if ptype == "numerals":
        if equation_rows:
            corpus = {
                "kind": "equations",
                "entries": [
                    {"id": f"n-{i}", "expression": expr}
                    for i, expr in enumerate(equation_rows[:45], start=1)
                ],
            }
        elif pair_rows:
            corpus = {
                "kind": "list",
                "entries": [
                    {"id": f"n-{i}", "expression": f"{a} = {b}"}
                    for i, (a, b) in enumerate(pair_rows[:45], start=1)
                ],
            }
        else:
            fallback = [
                ln.strip()
                for ln in body_lines
                if 2 <= len(ln.strip()) <= 110 and ln.strip() not in intro_text
            ][:30]
            corpus = {
                "kind": "list",
                "entries": [
                    {"id": f"n-{i}", "expression": ln}
                    for i, ln in enumerate(fallback, start=1)
                ],
            }
    elif ptype == "kibuzi":
        if len(kibuzi_sources) >= 3 and len(kibuzi_targets) >= 3:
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
        elif pair_rows:
            corpus = {
                "sourceLabel": language,
                "targetLabel": "Translations (Scrambled)",
                "sourceItems": [
                    {"id": f"s-{i}", "text": s}
                    for i, (s, _) in enumerate(pair_rows[:32], start=1)
                ],
                "targetItems": [
                    {"id": f"t-{i}", "label": chr(65 + ((i - 1) % 26)), "text": t}
                    for i, (_, t) in enumerate(pair_rows[:32], start=1)
                ],
            }
        else:
            corpus = {
                "sourceLabel": language,
                "targetLabel": "Translations (Scrambled)",
                "sourceItems": [
                    {"id": f"s-{i}", "text": s}
                    for i, s in enumerate(kibuzi_sources[:32], start=1)
                ],
                "targetItems": [
                    {"id": f"t-{i}", "label": lbl, "text": t}
                    for i, (lbl, t) in enumerate(kibuzi_targets[:32], start=1)
                ],
            }
    elif ptype == "phonology":
        if triple_rows:
            corpus = {
                "formALabel": "Form A",
                "formBLabel": "Form B",
                "entries": [
                    {"id": f"p-{i}", "formA": a, "formB": b, "gloss": g}
                    for i, (a, b, g) in enumerate(triple_rows[:50], start=1)
                ],
            }
        elif pair_rows:
            corpus = {
                "formALabel": "Form A",
                "formBLabel": "Form B / Gloss",
                "entries": [
                    {"id": f"p-{i}", "formA": a, "formB": b}
                    for i, (a, b) in enumerate(pair_rows[:50], start=1)
                ],
            }
        else:
            corpus = {
                "formALabel": "Form A",
                "formBLabel": "Form B",
                "entries": [],
            }
    else:
        if pair_rows:
            corpus = {
                "sourceLabel": language,
                "targetLabel": "English / Gloss",
                "entries": [
                    {"id": f"r-{i}", "source": s, "target": t}
                    for i, (s, t) in enumerate(pair_rows[:55], start=1)
                ],
            }
        elif triple_rows:
            corpus = {
                "sourceLabel": language,
                "targetLabel": "Translation",
                "entries": [
                    {"id": f"r-{i}", "source": a, "target": b, "note": g}
                    for i, (a, b, g) in enumerate(triple_rows[:55], start=1)
                ],
            }
        elif kibuzi_sources:
            corpus = {
                "sourceLabel": language,
                "targetLabel": "Notes",
                "entries": [
                    {"id": f"r-{i}", "source": s, "target": ""}
                    for i, s in enumerate(kibuzi_sources[:45], start=1)
                ],
            }
        else:
            fallback = [
                ln.strip()
                for ln in body_lines
                if 2 <= len(ln.strip()) <= 110 and ln.strip() not in intro_text
            ][:30]
            corpus = {
                "sourceLabel": language,
                "targetLabel": "English / Notes",
                "entries": [
                    {"id": f"r-{i}", "source": ln, "target": ""}
                    for i, ln in enumerate(fallback, start=1)
                ],
            }

    problem = {
        "id": problem_id,
        "title": title,
        "olympiad": olympiad,
        "year": year,
        "language": language,
        "type": ptype,
        "difficulty": difficulty,
        "source_url": source_url,
        "intro": intro_text,
        "corpus": corpus,
        "tasks": tasks,
    }
    if round_label:
        problem["round"] = round_label
    if problem_number:
        problem["problem_number"] = problem_number
    if pdf_url:
        problem["pdf_url"] = pdf_url
    if solution_pdf_url:
        problem["solution_pdf_url"] = solution_pdf_url
    if solution_notes:
        problem["solution"] = {"notes": solution_notes, "answers": {}}

    return problem
