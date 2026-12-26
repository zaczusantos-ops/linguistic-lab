import { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, FileText } from 'lucide-react';
import type { Problem } from '../types/problem';
import { PROBLEM_TYPE_META } from '../data/constants';

interface ProblemIntroProps {
  problem: Problem;
}

export function ProblemIntro({ problem }: ProblemIntroProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <section className="problem-intro">
      <div className="problem-intro-meta">
        <span className="tag tag-terracotta">
          {problem.olympiad} · {problem.year}
          {problem.problem_number ? ` #${problem.problem_number}` : ''}
        </span>
        {problem.round && <span className="tag">{problem.round}</span>}
        <span className="tag">{PROBLEM_TYPE_META[problem.type].label}</span>
        <span className="tag">{problem.language}</span>
        <span className="tag">{problem.difficulty}</span>
        <div
          style={{
            marginLeft: 'auto',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          {problem.pdf_url && (
            <a
              href={problem.pdf_url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm"
              style={{ textDecoration: 'none' }}
              title="Open official problem PDF on olimpicos.net"
            >
              <FileText size={12} strokeWidth={1.5} />
              Problem PDF
            </a>
          )}
          {problem.source_url && (
            <a
              href={problem.source_url}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 12,
                color: 'var(--ink-secondary)',
                textDecoration: 'none',
              }}
            >
              Source
              <ExternalLink size={12} strokeWidth={1.5} />
            </a>
          )}
        </div>
      </div>

      <h1 className="problem-intro-title">{problem.title}</h1>

      {!collapsed && <p className="problem-intro-body">{problem.intro}</p>}

      <button
        type="button"
        className="problem-intro-toggle"
        onClick={() => setCollapsed((v) => !v)}
      >
        {collapsed ? (
          <>
            <ChevronDown size={13} strokeWidth={1.5} />
            Show problem statement &amp; phonetic notes
          </>
        ) : (
          <>
            <ChevronUp size={13} strokeWidth={1.5} />
            Collapse statement
          </>
        )}
      </button>
    </section>
  );
}
