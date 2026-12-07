"use client";

import { CheckCircle2, FileCheck2, FlaskConical, XCircle } from "lucide-react";
import type { RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis;
  onOpenFile: (path: string) => void;
};

export default function TestingCoverageModule({ analysis, onOpenFile }: Props) {
  const t = analysis.testing;

  return (
    <div className="rl-module-stack">
      <div className="rl-metrics-grid">
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span><FlaskConical size={13} /> Frameworks</span></div>
          <strong>{t.frameworks.length > 0 ? t.frameworks.join(", ") : "None detected"}</strong>
        </article>
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span><FileCheck2 size={13} /> Test Files in Tree</span></div>
          <strong>{t.testFiles.length}</strong>
        </article>
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span><CheckCircle2 size={13} /> Modules With Tests</span></div>
          <strong>{t.modulesWithTests.length}</strong>
        </article>
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span><XCircle size={13} /> Without Detected Tests</span></div>
          <strong>{t.modulesWithoutTests.length}</strong>
        </article>
      </div>

      {/* Coverage Report Card (strictly real or unavailable) */}
      <section className="rl-card">
        <div className="rl-card-head">
          <h4>Code Coverage Report</h4>
          <span className={`rl-avail-tag ${t.coverageReport.found ? "avail-exact" : "avail-unavailable"}`}>
            {t.coverageReport.found ? "Verified Artifact" : "Unavailable"}
          </span>
        </div>
        {t.coverageReport.found ? (
          <div className="rl-metrics-grid" style={{ marginTop: "12px" }}>
            <div className="rl-metric-card"><span>Lines</span><strong>{t.coverageReport.linesPct ?? "N/A"}%</strong></div>
            <div className="rl-metric-card"><span>Statements</span><strong>{t.coverageReport.statementsPct ?? "N/A"}%</strong></div>
            <div className="rl-metric-card"><span>Functions</span><strong>{t.coverageReport.functionsPct ?? "N/A"}%</strong></div>
            <div className="rl-metric-card"><span>Branches</span><strong>{t.coverageReport.branchesPct ?? "N/A"}%</strong></div>
          </div>
        ) : (
          <p className="rl-muted-copy" style={{ marginTop: "8px" }}>{t.coverageReport.note}</p>
        )}
      </section>

      <div className="rl-analytics-grid">
        <article className="rl-card">
          <h4>Detected Test Suites ({t.testFiles.length})</h4>
          {t.testFiles.length ? (
            <div className="rl-dep-links">
              {t.testFiles.slice(0, 30).map((tf) => (
                <button key={tf.path} type="button" onClick={() => onOpenFile(tf.path)}>
                  <span className="rl-badge">{tf.kind}</span> {tf.path}
                </button>
              ))}
            </div>
          ) : (
            <div className="rl-empty-mini">No test files discovered in the repository tree.</div>
          )}
        </article>

        <article className="rl-card">
          <h4>Module Test Mapping</h4>
          <h5 className="rl-mini-label">Covered ({t.modulesWithTests.length})</h5>
          {t.modulesWithTests.length ? (
            <div className="rl-dep-links" style={{ marginBottom: "12px" }}>
              {t.modulesWithTests.slice(0, 12).map((m) => (
                <button key={m.module} type="button" onClick={() => onOpenFile(m.module)}>
                  {m.module} ← {m.testFiles[0]?.split("/").pop()}
                </button>
              ))}
            </div>
          ) : (
            <p className="rl-muted-text" style={{ marginBottom: "12px" }}>No mapped module tests detected.</p>
          )}

          <h5 className="rl-mini-label">No Detected Tests ({t.modulesWithoutTests.length})</h5>
          <div className="rl-dep-links">
            {t.modulesWithoutTests.slice(0, 12).map((p) => (
              <button key={p} type="button" onClick={() => onOpenFile(p)}>{p}</button>
            ))}
          </div>
        </article>
      </div>
    </div>
  );
}
