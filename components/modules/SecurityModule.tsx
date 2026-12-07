"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Lock, ShieldAlert } from "lucide-react";
import type { RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis;
  onOpenFile: (path: string) => void;
};

export default function SecurityModule({ analysis, onOpenFile }: Props) {
  const [severityFilter, setSeverityFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const filtered = useMemo(() => {
    return analysis.securityFindings.filter((f) => {
      if (severityFilter !== "all" && f.severity !== severityFilter) return false;
      if (statusFilter !== "all" && f.verificationStatus !== statusFilter) return false;
      return true;
    });
  }, [analysis.securityFindings, severityFilter, statusFilter]);

  const counts = {
    critical: analysis.securityFindings.filter((f) => f.severity === "Critical").length,
    high: analysis.securityFindings.filter((f) => f.severity === "High").length,
    osv: analysis.securityFindings.filter((f) => f.verificationStatus === "OSV Verified").length,
  };

  return (
    <div className="rl-module-stack">
      <div className="rl-card rl-module-banner">
        <div>
          <span className="rl-mini-label">STATIC SECURITY & OSV ADVISORY SCAN</span>
          <h3>Security Analysis ({analysis.securityFindings.length} findings)</h3>
          <p className="rl-muted-copy">
            Inspects indexed code for exposed secret patterns (always redacted), XSS/SQLi/code-execution sinks, weak crypto, insecure TLS, and OSV-verified vulnerable dependencies.
          </p>
        </div>
        <div className="rl-meta-line">
          <span className={`rl-badge ${counts.critical > 0 ? "danger" : "ok"}`}>{counts.critical} Critical</span>
          <span className={`rl-badge ${counts.high > 0 ? "warn" : "ok"}`}>{counts.high} High</span>
          <span className="rl-badge accent">{counts.osv} OSV Verified</span>
        </div>
      </div>

      <div className="rl-toolbar-row">
        <select value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)}>
          <option value="all">All severities</option>
          <option value="Critical">Critical</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All verification states</option>
          <option value="OSV Verified">OSV Verified</option>
          <option value="Confirmed Static">Confirmed Static</option>
          <option value="Needs Verification">Needs Verification</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="rl-card rl-empty-state">
          <CheckCircle2 size={22} />
          <strong>No security findings matched</strong>
          <span>
            No static sinks, suspected secret patterns, or OSV-verified advisories matched the current filter across the {analysis.files.length} indexed files.
          </span>
        </div>
      ) : (
        <div className="rl-findings-list">
          {filtered.map((f) => (
            <article key={f.id} className="rl-card rl-finding-card">
              <div className="rl-card-head">
                <div className="rl-meta-line">
                  <span className={`rl-sev-pill sev-${f.severity.toLowerCase()}`}>{f.severity}</span>
                  <strong>{f.title}</strong>
                </div>
                <div className="rl-meta-line">
                  <span className="rl-badge">{f.category}</span>
                  <span className="rl-badge accent">{f.verificationStatus}</span>
                </div>
              </div>
              <button type="button" className="rl-link-btn" onClick={() => onOpenFile(f.filePath)}>
                <Lock size={12} /> {f.filePath}:{f.startLine}
              </button>
              <p>{f.description}</p>
              <pre className="rl-snippet-pre">{f.evidence}</pre>
              <p className="rl-muted-copy">
                <ShieldAlert size={12} /> <strong>Remediation:</strong> {f.suggestedAction}
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
