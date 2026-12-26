# Linguistic Lab

**Linguistic Lab** is a static, 100% client-side interactive digital workbench for solving Linguistics Olympiad problems across **IOL, APLO, NACLO, UKLO, OnLing, HKLO, PLO, and OBL**.

Designed with an editorial *Paper & Ink* field-notebook aesthetic, it eliminates repetitive copying and rewriting: drag cards to pair scrambled translations, click between letters to slice morphemes, paint morphemes with automatic corpus-wide propagation, sort by word endings (reverse alphabetical order), annotate numeral cycles inline, and inspect character-level phonological diffs.

---

## 1. Using the Workbench

### Local Development
```bash
npm install
npm run dev
```

### Key Features
- **Library & Multi-Olympiad Filters:** Filter by Olympiad (`All`, `UKLO`, `NACLO`, `IOL`, `APLO`, `OnLing`, `HKLO`, `OBL`), Format (`Rosetta Stone`, `Kibuzi / Match`, `Numerals`, `Phonology`), and Progress Status (`Not Started`, `In Progress`, `Solved`). All progress is automatically saved in `localStorage`.
- **Rosetta Stone & Morphophonology:**
  - Hover between any two letters of a corpus word and click to insert a morpheme cut (`-`). Click any hyphen to undo the cut.
  - Click a morpheme segment and choose a category (`Root`, `Subject`, `Object`, `TAM`, `Case/Class`, `Custom`) to highlight every identical occurrence across the entire corpus and update the live Glossary frequency table automatically.
  - Sort corpus rows in one click: **Original**, **A–Z**, or **Reverse (Suffix)** order.
- **Kibuzi / Scrambled Match:**
  - Drag source cards onto translation cards (or click-to-pair) to form pairs.
  - **Lock** confirmed pairs to move them into the collapsible **Confirmed Pairs** section, or toggle **Hypothesis** for tentative matches.
  - Group cards visually with the 5-color earthy palette to cluster shared roots or semantic fields.
- **Numerals:**
  - Click any numeral term to annotate its deduced value and base/cycle marker (`×20`, `+15`, `+5`, etc.). Annotations propagate to every occurrence of that term across all equations.
- **Phonology:**
  - Compare Form A (source/underlying) and Form B (surface) side-by-side with automatic character-level diff highlighting (`p → b`, `+ı`, deletions) and switch between **Character Diff** and **Morpheme Slicer** views.
  - Sort by **Reverse A** (word-final codas) or **Reverse B** (suffix harmony).
- **Live Right Panel:**
  - **Glossary:** Auto-synced table (`Morpheme | Category | Gloss | Count`) with inline editable glosses.
  - **Rules & Scratchpad:** Formal rule list (`A → B / X _ Y`) and field notes with a quick-insert IPA symbol bar (`ʔ`, `ŋ`, `ʃ`, `ʒ`, `θ`, `ð`, `ə`, `ɾ`, `∅`, `→`, `ˈ`, `ː`, `ɯ`, `ɛ`, `ɔ`, `#`).
  - **Tasks & Check:** Interactive answer boxes with a discreet **Reveal Answer / Check** toggle whenever a problem includes a reference `solution`.
- **In-Browser Import & Markdown Export:**
  - Click **Import PDF / LaTeX / Paste** to drop a `.pdf` (parsed locally via `pdfjs-dist`), a `.tex` file from `olimpicos.net`, or pasted text, then edit Corpus A, Corpus B, and Tasks in **Review & Format Blocks**.
  - Click **Export MD** to download a clean Markdown summary of your segmented corpus, matched pairs, glossary, formal rules, scratchpad, and task solutions.

---

## 2. Standardized Problem JSON Schema

Individual problems live in `public/data/problems/<id>.json` and are indexed by `public/data/catalog.json`.

### Catalog Index (`public/data/catalog.json`)
```json
{
  "version": "1.0.0",
  "updated_at": "2026-12-26T00:00:00Z",
  "problems": [
    {
      "id": "uklo-2021-swahili-verbs",
      "title": "Swahili Verbal Morphology & Applicative Harmony",
      "olympiad": "UKLO",
      "year": 2021,
      "language": "Swahili (Kiswahili)",
      "type": "rosetta",
      "difficulty": "Intermediate",
      "source_url": "https://olimpicos.net/linguistics/",
      "path": "data/problems/uklo-2021-swahili-verbs.json"
    }
  ]
}
```

### Problem File (`public/data/problems/<id>.json`)
```json
{
  "id": "uklo-2021-swahili-verbs",
  "title": "Swahili Verbal Morphology & Applicative Harmony",
  "olympiad": "UKLO",
  "year": 2021,
  "language": "Swahili (Kiswahili)",
  "type": "rosetta",
  "difficulty": "Intermediate",
  "source_url": "https://olimpicos.net/linguistics/",
  "intro": "Problem statement and phonetic/orthographic notes (UTF-8 & IPA supported).",
  "corpus": {},
  "tasks": [
    { "id": "t1", "label": "1a", "prompt": "Translate into English: ataniona" }
  ],
  "solution": {
    "notes": "Optional explanation of the linguistic system.",
    "answers": {
      "t1": "he/she will see me (a-ta-ni-on-a)"
    }
  }
}
```

#### Field Reference
| Field | Type | Allowed Values / Notes |
| --- | --- | --- |
| `id` | `string` | Deterministic slug, e.g. `uklo-2021-swahili-verbs` |
| `title` | `string` | Human-readable problem title |
| `olympiad` | `string` | `UKLO` \| `NACLO` \| `IOL` \| `APLO` \| `OnLing` \| `HKLO` \| `PLO` \| `OBL` |
| `year` | `number` | 4-digit competition year |
| `language` | `string` | Target language name (UTF-8 supported) |
| `type` | `string` | `rosetta` \| `kibuzi` \| `numerals` \| `phonology` |
| `difficulty` | `string` | `Foundation` \| `Intermediate` \| `Advanced` \| `Olympiad` |
| `source_url` | `string?` | Optional link to the original exam / archive |
| `intro` | `string` | Statement and phonetic/orthographic notes |
| `corpus` | `object` | Shape depends on `type` (see below) |
| `tasks` | `TaskItem[]` | Numbered list of `{ id, label, prompt }` |
| `solution` | `object?` | Optional `{ notes?: string, answers: Record<string, string> }` |

#### `corpus` Shapes by `type`
- **`rosetta`**:
  ```json
  {
    "sourceLabel": "Swahili",
    "targetLabel": "English",
    "entries": [{ "id": "sw-1", "source": "ninakuona", "target": "I see you (sg.)", "note": "optional" }]
  }
  ```
- **`kibuzi`**:
  ```json
  {
    "sourceLabel": "Basque (Euskara)",
    "targetLabel": "English Translations (Scrambled)",
    "sourceItems": [{ "id": "eu-1", "text": "Gizonak liburua etxean irakurtzen du." }],
    "targetItems": [{ "id": "en-a", "label": "A", "text": "The woman reads the book in the forest." }]
  }
  ```
- **`numerals`**:
  ```json
  {
    "kind": "equations",
    "entries": [{ "id": "nah-1", "expression": "ce + yei = nahui", "hint": "Addition" }]
  }
  ```
- **`phonology`**:
  ```json
  {
    "formALabel": "Nominative Singular",
    "formBLabel": "3SG Possessive",
    "entries": [{ "id": "tr-1", "formA": "kitap", "formB": "kitabı", "gloss": "book" }]
  }
  ```

---

## 3. Batch-Ingesting `.tex` and `.pdf` Files (`scripts/ingest_olimpicos.py`)

`scripts/ingest_olimpicos.py` converts both **LaTeX transcriptions (`.tex`)** from `https://olimpicos.net/linguistics/` (extracting `\begin{tabular}`, `\begin{enumerate}`, TIPA/IPA symbols, phonetic notes, and optional solutions) and **PDF-only exams (`.pdf`)** into standardized JSON files in `public/data/problems/` while updating `public/data/catalog.json` automatically.

### Prerequisites
- Python 3.10+ (`.tex` ingestion uses only the Python standard library)
- For `.pdf` ingestion, install PyMuPDF or pdfplumber:
  ```bash
  pip install -r scripts/requirements.txt
  ```

### Syncing the Full `olimpicos.net/linguistics/` Archive (`scripts/sync_olimpicos.py`)
To re-sync all 7 linguistics olympiads (`IOL`, `APLO`, `NACLO`, `UKLO`, `OnLing`, `HKLO`, `PLO`) directly from `https://olimpicos.net/linguistics/`:
```bash
python3 scripts/sync_olimpicos.py --workers 10
```

### Batch Examples (`scripts/ingest_olimpicos.py`)
```bash
# Preview ingestion of a folder of .tex and .pdf files without writing
python3 scripts/ingest_olimpicos.py --input ./downloads/olimpicos_iol/ --olympiad IOL --dry-run

# Batch-ingest an entire directory recursively and update public/data/catalog.json
python3 scripts/ingest_olimpicos.py --input ./downloads/olimpicos_all/

# Ingest a single .tex file with explicit format and language metadata
python3 scripts/ingest_olimpicos.py \
  --input ./downloads/naclo-2022-p3.tex \
  --olympiad NACLO \
  --year 2022 \
  --type rosetta \
  --language "Quechua"

# Ingest a PDF-only OBL exam
python3 scripts/ingest_olimpicos.py \
  --input ./downloads/obl-2023-fase1.pdf \
  --olympiad OBL \
  --year 2023 \
  --overwrite
```

Duplicate entries (matching either `id` or `(olympiad, year, normalized title)`) are skipped by default unless `--overwrite` is passed.

---

## 4. Merging a Legacy UKLO Repository (`scripts/import_uklo.py`)

`scripts/import_uklo.py` migrates and merges problems from an earlier UKLO repository into `public/data/problems/` and `public/data/catalog.json` without creating duplicates.

It supports:
1. A single legacy `.json` file containing a list of problems (or `{"problems": [...]}`)
2. A directory of individual `.json` files
3. A directory of `.md` files with frontmatter headers and Markdown tables

If your previous UKLO archive uses different JSON property names, edit the `FIELD_MAP` dictionary at the top of `scripts/import_uklo.py`.

```bash
# Preview the merge first
python3 scripts/import_uklo.py --source /path/to/previous-uklo-repo/data --dry-run

# Execute the merge (existing entries are preserved without duplication)
python3 scripts/import_uklo.py --source /path/to/previous-uklo-repo/data

# Force-update matching UKLO IDs
python3 scripts/import_uklo.py --source /path/to/previous-uklo-repo/problems.json --overwrite
```

---

## 5. Deploying to GitHub Pages

The project is pre-configured with `base: './'` in `vite.config.ts` and includes a GitHub Actions workflow at `.github/workflows/deploy.yml`.

1. Push the repository to GitHub (default branch `main`).
2. In your repository **Settings → Pages**, set **Source** to **GitHub Actions**.
3. Every push to `main` builds the static bundle (`npm run build` → `dist/`) and publishes it directly to GitHub Pages.

To test the production static bundle locally:
```bash
npm run build
npm run preview
```
