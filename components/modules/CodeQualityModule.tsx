"use client";

import { Activity, AlertTriangle, CheckCircle2, FileWarning, GitBranch } from "lucide-react";
import type { RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis;
  onOpenFile: (path: string) => void;
};

export default function CodeQualityModule({ analysis, onOpenFile }: Props) {
  const q = analysis.codeQuality;

  return (
    <div className="rl-module-stack">
      <div className="rl-metrics-grid">
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span><Activity size={13} /> Avg Complexity</span><span className="rl-avail-tag avail-exact">static</span></div>
          <strong>{q.averageComplexity}</strong>
          <small className="rl-muted-text">Max: {q.maxComplexityFile ? `${q.maxComplexityFile.path.split("/").pop()} (${q.maxComplexityFile.score})` : "N/A"}</small>
        </article>
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span><FileWarning size={13} /> Large Files (&ge;220 LOC)</span></div>
          <strong>{q.largeFiles.length}</strong>
        </article>
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span><AlertTriangle size={13} /> Large Functions (&ge;45 LOC)</span></div>
          <strong>{q.largeFunctions.length}</strong>
        </article>
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span><GitBranch size={13} /> Circular Dependencies</span></div>
          <strong>{q.circularDependencies.length}</strong>
        </article>
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span>TODO / FIXME Markers</span></div>
          <strong>{q.todoCount}</strong>
        </article>
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span>Dead-Code Candidates</span></div>
          <strong>{q.deadCodeCandidates.length}</strong>
        </article>
      </div>

      <div className="rl-analytics-grid">
        {/* Circular Dependencies */}
        <article className="rl-card">
          <h4>Circular Dependencies ({q.circularDependencies.length})</h4>
          {q.circularDependencies.length ? (
            <ul className="rl-compact-list">
              {q.circularDependencies.map((cycle, i) => (
                <li key={i}><code>{cycle.join(" → ")}</code></li>
              ))}
            </ul>
          ) : (
            <div className="rl-empty-mini"><CheckCircle2 size={14} /> No circular import cycles detected among indexed files.</div>
          )}
        </article>

        {/* High Coupling */}
        <article className="rl-card">
          <h4>High Coupling Modules ({q.highCouplingFiles.length})</h4>
          {q.highCouplingFiles.length ? (
            <div className="rl-dep-links">
              {q.highCouplingFiles.map((item) => (
                <button key={item.path} type="button" onClick={() => onOpenFile(item.path)}>
                  {item.path} — {item.incoming} in / {item.outgoing} out
                </button>
              ))}
            </div>
          ) : (
            <div className="rl-empty-mini">No high-coupling hotspots detected.</div>
          )}
        </article>

        {/* Large Files & Functions */}
        <article className="rl-card">
          <h4>Large Files & Functions</h4>
          {q.largeFiles.length === 0 && q.largeFunctions.length === 0 ? (
            <div className="rl-empty-mini">All indexed files and functions are within concise size thresholds.</div>
          ) : (
            <div className="rl-dep-links">
              {q.largeFiles.map((f) => (
                <button key={f.path} type="button" onClick={() => onOpenFile(f.path)}>
                  File: {f.path} ({f.lineCount} lines)
                </button>
              ))}
              {q.largeFunctions.map((fn, idx) => (
                <button key={`${fn.path}-${fn.name}-${idx}`} type="button" onClick={() => onOpenFile(fn.path)}>
                  Fn: {fn.name}() in {fn.path}:{fn.startLine} ({fn.lines} lines)
                </button>
              ))}
            </div>
          )}
        </article>

        {/* Duplicate Symbol Names & Dead Code Candidates */}
        <article className="rl-card">
          <h4>Unreferenced Exports & Duplicate Symbols</h4>
          <p className="rl-muted-copy" style={{ marginBottom: "8px" }}>
            Dead-code candidates are exports not referenced inside other indexed files (may still be used by unindexed files or external consumers).
          </p>
          {q.deadCodeCandidates.slice(0, 8).map((d, i) => (
            <div key={i} className="rl-inline-row">
              <button type="button" className="rl-link-btn" onClick={() => onOpenFile(d.path)}>
                {d.path}:{d.line}
              </button>
              <code>{d.symbol}</code>
            </div>
          ))}
          {q.duplicateNameGroups.slice(0, 5).map((g) => (
            <div key={g.name} className="rl-inline-row">
              <code>{g.name}</code>
              <span className="rl-muted-text">defined in {g.files.length} files</span>
            </div>
          ))}
        </article>

        {/* Error Handling Coverage & TODOs */}
        <article className="rl-card">
          <h4>Files Without Explicit Error Handling ({q.filesWithoutErrorHandling.length})</h4>
          {q.filesWithoutErrorHandling.length ? (
            <div className="rl-dep-links">
              {q.filesWithoutErrorHandling.slice(0, 10).map((p) => (
                <button key={p} type="button" onClick={() => onOpenFile(p)}>{p}</button>
              ))}
            </div>
          ) : (
            <div className="rl-empty-mini">All non-trivial code files include try/catch or error guards.</div>
          )}
        </article>

        <article className="rl-card">
          <h4>TODO / FIXME Comments ({q.todoCount})</h4>
          {q.todos.length ? (
            <div className="rl-todo-list">
              {q.todos.slice(0, 12).map((t, idx) => (
                <div key={idx} className="rl-todo-item">
                  <span className="rl-badge">{t.kind}</span>
                  <button type="button" className="rl-link-btn" onClick={() => onOpenFile(t.path)}>
                    {t.path}:{t.line}
                  </button>
                  <span>{t.text}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="rl-empty-mini">No TODO or FIXME markers found in indexed files.</div>
          )}
        </article>
      </div>
    </div>
  );
}
