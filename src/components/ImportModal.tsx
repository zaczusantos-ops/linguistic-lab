import { useRef, useState } from 'react';
import { ArrowLeft, Check, FileCode, FileText, Upload, X } from 'lucide-react';
import type {
  OlympiadCode,
  Problem,
  ProblemDifficulty,
  ProblemType,
} from '../types/problem';
import { OLYMPIADS, PROBLEM_TYPE_META } from '../data/constants';
import {
  draftToProblem,
  extractPdfText,
  parseLatexToDraft,
  parsePlainTextToDraft,
  type ImportDraft,
} from '../utils/importers';

interface ImportModalProps {
  onClose: () => void;
  onImportProblem: (problem: Problem) => void;
}

export function ImportModal({ onClose, onImportProblem }: ImportModalProps) {
  const [step, setStep] = useState<'source' | 'review'>('source');
  const [pasteText, setPasteText] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [draft, setDraft] = useState<ImportDraft | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFile = async (file: File) => {
    setErrorMsg(null);
    const ext = file.name.split('.').pop()?.toLowerCase();
    try {
      if (ext === 'pdf') {
        setBusyMessage(`Extracting text from ${file.name} locally...`);
        const extracted = await extractPdfText(file);
        setDraft(parsePlainTextToDraft(extracted, file.name));
        setStep('review');
      } else if (ext === 'tex' || ext === 'latex') {
        const text = await file.text();
        setDraft(parseLatexToDraft(text, file.name));
        setStep('review');
      } else if (ext === 'json') {
        const text = await file.text();
        const parsed = JSON.parse(text) as Problem;
        if (parsed && parsed.id && parsed.corpus && parsed.type) {
          onImportProblem({ ...parsed, isCustom: true });
          onClose();
          return;
        }
        setErrorMsg('JSON file did not match the Linguistic Lab problem schema.');
      } else {
        const text = await file.text();
        setDraft(parsePlainTextToDraft(text, file.name));
        setStep('review');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to read the selected file.'
      );
    } finally {
      setBusyMessage(null);
    }
  };

  const handleParsePaste = () => {
    setErrorMsg(null);
    const trimmed = pasteText.trim();
    if (!trimmed) {
      setErrorMsg('Paste a LaTeX snippet, corpus lines, or problem text first.');
      return;
    }
    const looksLikeLatex =
      /\\begin\{tabular\}|\\begin\{enumerate\}|\\section|\\documentclass/.test(
        trimmed
      );
    setDraft(
      looksLikeLatex
        ? parseLatexToDraft(trimmed)
        : parsePlainTextToDraft(trimmed)
    );
    setStep('review');
  };

  const handleConfirm = () => {
    if (!draft) return;
    const problem = draftToProblem(draft);
    onImportProblem(problem);
    onClose();
  };

  const olympiadChoices = OLYMPIADS.filter((o): o is OlympiadCode => o !== 'All');

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Import Problem"
      onClick={onClose}
    >
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">
              {step === 'source'
                ? 'Import PDF, LaTeX, or Plain Text'
                : 'Review & Format Blocks'}
            </h2>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
              {step === 'source'
                ? '100% local in-browser parsing via pdfjs-dist & LaTeX table extractor.'
                : 'Verify Corpus A, Corpus B (for Kibuzi), and Tasks before opening on the workbench.'}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="modal-body">
          {errorMsg && (
            <div
              style={{
                padding: '8px 10px',
                marginBottom: 12,
                border: '1px solid var(--accent-terracotta)',
                background: 'var(--accent-terracotta-tint)',
                color: 'var(--accent-terracotta)',
                borderRadius: 'var(--radius-sm)',
                fontSize: 12.5,
              }}
            >
              {errorMsg}
            </div>
          )}

          {step === 'source' && (
            <div>
              <div
                className={`dropzone ${dragActive ? 'drag-active' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleFile(f);
                }}
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.tex,.txt,.md,.json"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFile(f);
                  }}
                />
                <Upload
                  size={22}
                  strokeWidth={1.5}
                  style={{ color: 'var(--accent-terracotta)', marginBottom: 6 }}
                />
                <div style={{ fontWeight: 500, marginBottom: 4 }}>
                  {busyMessage || 'Drop a .pdf, .tex (olimpicos.net), .txt, or .json file here'}
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                  Or click to browse local files. Nothing is uploaded to any server.
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  margin: '16px 0 10px',
                }}
              >
                <span className="form-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <FileCode size={13} strokeWidth={1.5} />
                  Or Paste LaTeX / Problem Text Directly
                </span>
              </div>

              <textarea
                className="field-textarea mono"
                rows={8}
                style={{ fontSize: 12.5 }}
                placeholder={`Paste LaTeX (\\begin{tabular} ... \\end{tabular}) or parallel lines separated by " | " or Tab:\n\nninakuona | I see you\nulinipenda | you loved me`}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
              />
            </div>
          )}

          {step === 'review' && draft && (
            <div>
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">Problem Title</label>
                  <input
                    type="text"
                    className="field-input"
                    value={draft.title}
                    onChange={(e) =>
                      setDraft({ ...draft, title: e.target.value })
                    }
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Language</label>
                  <input
                    type="text"
                    className="field-input"
                    value={draft.language}
                    onChange={(e) =>
                      setDraft({ ...draft, language: e.target.value })
                    }
                  />
                </div>
              </div>

              <div
                className="form-grid"
                style={{ gridTemplateColumns: '1fr 90px 1fr 1fr' }}
              >
                <div className="form-field">
                  <label className="form-label">Olympiad</label>
                  <select
                    className="field-select"
                    value={draft.olympiad}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        olympiad: e.target.value as OlympiadCode,
                      })
                    }
                  >
                    {olympiadChoices.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-label">Year</label>
                  <input
                    type="number"
                    className="field-input mono"
                    value={draft.year}
                    onChange={(e) =>
                      setDraft({ ...draft, year: Number(e.target.value) })
                    }
                  />
                </div>

                <div className="form-field">
                  <label className="form-label">Workbench Format</label>
                  <select
                    className="field-select"
                    value={draft.type}
                    onChange={(e) =>
                      setDraft({ ...draft, type: e.target.value as ProblemType })
                    }
                  >
                    {(Object.keys(PROBLEM_TYPE_META) as ProblemType[]).map(
                      (t) => (
                        <option key={t} value={t}>
                          {PROBLEM_TYPE_META[t].label}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-label">Difficulty</label>
                  <select
                    className="field-select"
                    value={draft.difficulty}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        difficulty: e.target.value as ProblemDifficulty,
                      })
                    }
                  >
                    <option value="Foundation">Foundation</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                    <option value="Olympiad">Olympiad</option>
                  </select>
                </div>
              </div>

              <div className="form-field" style={{ marginBottom: 12 }}>
                <label className="form-label">
                  Introduction &amp; Phonetic / Orthographic Notes
                </label>
                <textarea
                  className="field-textarea"
                  rows={3}
                  value={draft.intro}
                  onChange={(e) => setDraft({ ...draft, intro: e.target.value })}
                />
              </div>

              <div
                className="form-grid"
                style={{
                  gridTemplateColumns: draft.type === 'kibuzi' ? '1fr 1fr' : '1fr',
                }}
              >
                <div className="form-field">
                  <label className="form-label">
                    {draft.type === 'kibuzi'
                      ? 'Corpus A — Source Language Cards (one per line)'
                      : draft.type === 'numerals'
                        ? 'Corpus A — Equations / Numerals (one per line)'
                        : draft.type === 'phonology'
                          ? 'Corpus A — Form A | Form B | Gloss (one per line)'
                          : 'Corpus A — Source | Translation (one pair per line)'}
                  </label>
                  <textarea
                    className="field-textarea mono"
                    rows={7}
                    style={{ fontSize: 12 }}
                    value={draft.corpusA}
                    onChange={(e) =>
                      setDraft({ ...draft, corpusA: e.target.value })
                    }
                  />
                </div>

                {draft.type === 'kibuzi' && (
                  <div className="form-field">
                    <label className="form-label">
                      Corpus B — Scrambled Translations (one per line)
                    </label>
                    <textarea
                      className="field-textarea mono"
                      rows={7}
                      style={{ fontSize: 12 }}
                      value={draft.corpusB}
                      onChange={(e) =>
                        setDraft({ ...draft, corpusB: e.target.value })
                      }
                    />
                  </div>
                )}
              </div>

              <div className="form-field">
                <label className="form-label">
                  Tasks / Questions (one task per line)
                </label>
                <textarea
                  className="field-textarea"
                  rows={4}
                  value={draft.tasksText}
                  onChange={(e) =>
                    setDraft({ ...draft, tasksText: e.target.value })
                  }
                />
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          {step === 'source' ? (
            <>
              <button type="button" className="btn" onClick={onClose}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleParsePaste}
                disabled={Boolean(busyMessage)}
              >
                <FileText size={14} strokeWidth={1.5} />
                Review &amp; Format Blocks
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn"
                onClick={() => setStep('source')}
              >
                <ArrowLeft size={14} strokeWidth={1.5} />
                Back
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirm}
              >
                <Check size={14} strokeWidth={1.5} />
                Open on Workbench
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
