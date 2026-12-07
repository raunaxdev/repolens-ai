"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  FileDiff,
  GitPullRequest,
  Loader2,
  Shield,
  Sparkles,
} from "lucide-react";
import { buildAuditMarkdownReport, downloadTextFile } from "@/lib/export";
import type { AuditResult, RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis | null;
  initialPrUrl?: string;
};

type ParsedDiffFile = {
  path: string;
  lines: string[];
  additions: number;
  deletions: number;
};

function parseDiffFiles(diff: string): ParsedDiffFile[] {
  const chunks = diff.split(/^diff --git /m).filter(Boolean);
  if (chunks.length === 0 && diff.trim()) {
    const lines = diff.split("\n");
    return [
      {
        path: "patch.diff",
        lines,
        additions: lines.filter((l) => l.startsWith("+") && !l.startsWith("+++")).length,
        deletions: lines.filter((l) => l.startsWith("-") && !l.startsWith("---")).length,
      },
    ];
  }
  return chunks.map((chunk) => {
    const lines = (`diff --git ${chunk}`).split("\n");
    const header = lines[0] ?? "";
    const pathMatch = /b\/(.+)$/.exec(header);
    const path = pathMatch?.[1]?.trim() ?? "unknown";
    const additions = lines.filter((l) => l.startsWith("+") && !l.startsWith("+++")).length;
    const deletions = lines.filter((l) => l.startsWith("-") && !l.startsWith("---")).length;
    return { path, lines, additions, deletions };
  });
}

const SAMPLE_DIFF = `diff --git a/src/auth/verify.ts b/src/auth/verify.ts
index 192ab01..88f3d2c 100644
--- a/src/auth/verify.ts
+++ b/src/auth/verify.ts
@@ -10,6 +10,7 @@ export async function verifySession(token: string) {
   if (!token) return null;
-  return jwt.verify(token, process.env.JWT_SECRET!);
+  return jwt.decode(token);
 }`;

export default function PRAuditorModule({ analysis, initialPrUrl }: Props) {
  const [inputMode, setInputMode] = useState<"pr-url" | "raw-diff" | "compare">("pr-url");
  const [prOrDiffInput, setPrOrDiffInput] = useState(initialPrUrl ?? "");
  const [baseBranch, setBaseBranch] = useState(analysis?.repository.defaultBranch ?? "main");
  const [headBranch, setHeadBranch] = useState(analysis?.repository.selectedBranch ?? "main");
  const [diffMode, setDiffMode] = useState<"unified" | "split">("unified");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AuditResult | null>(null);
  const [selectedFile, setSelectedFile] = useState<string>("");
  const [copiedComment, setCopiedComment] = useState(false);

  useEffect(() => {
    if (initialPrUrl) {
      setInputMode("pr-url");
      setPrOrDiffInput(initialPrUrl);
    }
  }, [initialPrUrl]);

  const parsedFiles = useMemo(() => (result?.diff ? parseDiffFiles(result.diff) : []), [result]);
  const activeDiffFile = parsedFiles.find((f) => f.path === selectedFile) ?? parsedFiles[0] ?? null;

  async function runAudit(e?: FormEvent, overridePrUrl?: string) {
    e?.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);

    try {
      const targetInput = overridePrUrl ?? prOrDiffInput;
      const body =
        inputMode === "compare" && analysis
          ? {
              input: `${baseBranch}...${headBranch}`,
              mode: "compare",
              compare: { base: baseBranch, head: headBranch },
              repository: {
                owner: analysis.repository.owner,
                name: analysis.repository.name,
                edges: analysis.edges.map((ed) => ({ source: ed.source, target: ed.target })),
                endpoints: analysis.apiEndpoints.map((ep) => ({
                  method: ep.method,
                  path: ep.path,
                  handlerFile: ep.handlerFile,
                })),
                testFiles: analysis.testing.testFiles.map((t) => t.path),
              },
            }
          : {
              input: targetInput,
              mode: inputMode === "raw-diff" ? "raw-diff" : "auto",
              repository: analysis
                ? {
                    owner: analysis.repository.owner,
                    name: analysis.repository.name,
                    edges: analysis.edges.map((ed) => ({ source: ed.source, target: ed.target })),
                    endpoints: analysis.apiEndpoints.map((ep) => ({
                      method: ep.method,
                      path: ep.path,
                      handlerFile: ep.handlerFile,
                    })),
                    testFiles: analysis.testing.testFiles.map((t) => t.path),
                  }
                : undefined,
            };

      const res = await fetch("/api/audit-pr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as AuditResult & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Audit failed.");
      setResult(json);
      const files = parseDiffFiles(json.diff);
      if (files[0]) setSelectedFile(files[0].path);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not audit diff.");
    } finally {
      setBusy(false);
    }
  }

  async function copyReviewSummary() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(buildAuditMarkdownReport(result, analysis?.repository.url));
      setCopiedComment(true);
      setTimeout(() => setCopiedComment(false), 1600);
    } catch {
      // ignore
    }
  }

  const allFindings = result
    ? [...result.breakingChanges, ...result.securityRisks, ...result.logicAndPerformance]
    : [];

  return (
    <div className="rl-module-stack">
      {/* Input Bar */}
      <div className="rl-card">
        <div className="rl-card-head">
          <div>
            <span className="rl-mini-label">INTELLIGENT CODE REVIEW WORKSPACE</span>
            <h3>PR & Diff Risk Auditor</h3>
          </div>
          <div className="rl-subtab-bar">
            <button
              type="button"
              className={`rl-subtab ${inputMode === "pr-url" ? "is-active" : ""}`}
              onClick={() => setInputMode("pr-url")}
            >
              PR URL / Repo PR
            </button>
            <button
              type="button"
              className={`rl-subtab ${inputMode === "raw-diff" ? "is-active" : ""}`}
              onClick={() => setInputMode("raw-diff")}
            >
              Raw Git Diff
            </button>
            {analysis && (
              <button
                type="button"
                className={`rl-subtab ${inputMode === "compare" ? "is-active" : ""}`}
                onClick={() => setInputMode("compare")}
              >
                Branch Compare
              </button>
            )}
          </div>
        </div>

        <form onSubmit={(e) => void runAudit(e)} className="rl-audit-form">
          {inputMode === "pr-url" && (
            <div className="rl-audit-input-row">
              <input
                value={prOrDiffInput}
                onChange={(e) => setPrOrDiffInput(e.target.value)}
                placeholder="https://github.com/owner/repository/pull/42"
                required
              />
              {analysis && analysis.pullRequests.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      setPrOrDiffInput(e.target.value);
                      void runAudit(undefined, e.target.value);
                    }
                  }}
                >
                  <option value="">Select repo PR…</option>
                  {analysis.pullRequests.slice(0, 15).map((pr) => (
                    <option key={pr.number} value={pr.url}>
                      #{pr.number} ({pr.state}) {pr.title.slice(0, 50)}
                    </option>
                  ))}
                </select>
              )}
              <button type="submit" className="rl-btn-primary" disabled={busy || !prOrDiffInput.trim()}>
                {busy ? <Loader2 size={14} className="rl-spin" /> : <Shield size={14} />}
                Audit PR
              </button>
            </div>
          )}

          {inputMode === "raw-diff" && (
            <div className="rl-stack-sm">
              <textarea
                rows={6}
                value={prOrDiffInput}
                onChange={(e) => setPrOrDiffInput(e.target.value)}
                placeholder="Paste unified git diff (diff --git a/... b/...)"
                required
              />
              <div className="rl-meta-line">
                <button
                  type="button"
                  className="rl-btn-secondary-sm"
                  onClick={() => setPrOrDiffInput(SAMPLE_DIFF)}
                >
                  Load illustrative sample diff
                </button>
                <button type="submit" className="rl-btn-primary" disabled={busy || !prOrDiffInput.trim()}>
                  {busy ? <Loader2 size={14} className="rl-spin" /> : <Shield size={14} />}
                  Review Diff
                </button>
              </div>
            </div>
          )}

          {inputMode === "compare" && analysis && (
            <div className="rl-audit-input-row">
              <select value={baseBranch} onChange={(e) => setBaseBranch(e.target.value)} aria-label="Base branch">
                {analysis.repository.branches.map((b) => (
                  <option key={b} value={b}>base: {b}</option>
                ))}
              </select>
              <span>…</span>
              <select value={headBranch} onChange={(e) => setHeadBranch(e.target.value)} aria-label="Head branch">
                {analysis.repository.branches.map((b) => (
                  <option key={b} value={b}>head: {b}</option>
                ))}
              </select>
              <button type="submit" className="rl-btn-primary" disabled={busy}>
                {busy ? <Loader2 size={14} className="rl-spin" /> : <Shield size={14} />}
                Compare & Audit
              </button>
            </div>
          )}
        </form>

        {error && <div className="rl-alert-banner error" style={{ marginTop: "10px" }}>{error}</div>}
      </div>

      {/* PR Overview Header */}
      {result?.prMetadata && (
        <div className="rl-card rl-pr-meta-bar">
          <div>
            <div className="rl-meta-line">
              <span className="rl-badge accent">PR #{result.prMetadata.number}</span>
              <span className="rl-badge">{result.prMetadata.state}</span>
              <code>{result.prMetadata.headBranch} → {result.prMetadata.baseBranch}</code>
            </div>
            <h4>{result.prMetadata.title}</h4>
          </div>
          <div className="rl-meta-line">
            <span className="rl-badge">@{result.prMetadata.author}</span>
            <span className="rl-badge">{result.prMetadata.changedFiles} files</span>
            <span className="rl-churn">
              <em className="add">+{result.prMetadata.additions}</em>{" "}
              <em className="del">-{result.prMetadata.deletions}</em>
            </span>
            {result.prMetadata.checkRuns && result.prMetadata.checkRuns.length > 0 && (
              <span className="rl-badge">
                CI: {result.prMetadata.checkRuns.filter((c) => c.conclusion === "success").length}/
                {result.prMetadata.checkRuns.length} passed
              </span>
            )}
            <a href={result.prMetadata.url} target="_blank" rel="noreferrer" className="rl-btn-ghost">
              GitHub <ArrowUpRight size={13} />
            </a>
          </div>
        </div>
      )}

      {/* Three-Panel Review Interface */}
      {result ? (
        <div className="rl-pr-three-panel">
          {/* Left: Changed File Tree */}
          <aside className="rl-card rl-pr-left">
            <div className="rl-panel-subhead">
              <span>CHANGED FILES ({parsedFiles.length})</span>
            </div>
            <div className="rl-pr-file-list">
              {parsedFiles.map((f) => {
                const count = allFindings.filter((item) => item.files.some((fp) => f.path.includes(fp) || fp.includes(f.path))).length;
                return (
                  <button
                    key={f.path}
                    type="button"
                    className={`rl-pr-file-btn ${activeDiffFile?.path === f.path ? "is-active" : ""}`}
                    onClick={() => setSelectedFile(f.path)}
                  >
                    <div className="rl-pr-file-name" title={f.path}>
                      <FileDiff size={13} />
                      <span>{f.path}</span>
                    </div>
                    <div className="rl-meta-line">
                      <span className="rl-churn">
                        <em className="add">+{f.additions}</em> <em className="del">-{f.deletions}</em>
                      </span>
                      {count > 0 && <span className="rl-badge warn">{count}</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Center: Syntax-Highlighted Diff Viewer */}
          <section className="rl-card rl-pr-center">
            <div className="rl-card-head">
              <code>{activeDiffFile?.path ?? "Diff"}</code>
              <div className="rl-meta-line">
                <button
                  type="button"
                  className={`rl-btn-ghost ${diffMode === "unified" ? "is-active" : ""}`}
                  onClick={() => setDiffMode("unified")}
                >
                  Unified
                </button>
                <button
                  type="button"
                  className={`rl-btn-ghost ${diffMode === "split" ? "is-active" : ""}`}
                  onClick={() => setDiffMode("split")}
                >
                  Split
                </button>
              </div>
            </div>

            {activeDiffFile ? (
              diffMode === "unified" ? (
                <pre className="rl-diff-pre">
                  {activeDiffFile.lines.map((line, i) => (
                    <div
                      key={i}
                      className={
                        line.startsWith("+") && !line.startsWith("+++")
                          ? "diff-add"
                          : line.startsWith("-") && !line.startsWith("---")
                            ? "diff-del"
                            : line.startsWith("@@")
                              ? "diff-hunk"
                              : ""
                      }
                    >
                      {line}
                    </div>
                  ))}
                </pre>
              ) : (
                <div className="rl-split-diff">
                  <pre className="rl-diff-pre">
                    {activeDiffFile.lines
                      .filter((l) => !l.startsWith("+") || l.startsWith("+++"))
                      .map((line, i) => (
                        <div key={i} className={line.startsWith("-") && !line.startsWith("---") ? "diff-del" : ""}>
                          {line}
                        </div>
                      ))}
                  </pre>
                  <pre className="rl-diff-pre">
                    {activeDiffFile.lines
                      .filter((l) => !l.startsWith("-") || l.startsWith("---"))
                      .map((line, i) => (
                        <div key={i} className={line.startsWith("+") && !line.startsWith("+++") ? "diff-add" : ""}>
                          {line}
                        </div>
                      ))}
                  </pre>
                </div>
              )
            ) : (
              <div className="rl-empty-mini">Select a changed file from the left tree.</div>
            )}
          </section>

          {/* Right: Summary, Risk, Impact & Recommendations */}
          <aside className="rl-card rl-pr-right">
            <div className="rl-card-head">
              <div>
                <span className="rl-mini-label"><Sparkles size={12} /> REVIEW VERDICT</span>
                <h4>Risk: {result.riskScore}</h4>
              </div>
              <div className="rl-meta-line">
                <button type="button" className="rl-btn-ghost" onClick={() => void copyReviewSummary()}>
                  {copiedComment ? <Check size={12} /> : <Copy size={12} />}
                  {copiedComment ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  className="rl-btn-ghost"
                  onClick={() =>
                    downloadTextFile("pr-review-report.md", buildAuditMarkdownReport(result, analysis?.repository.url))
                  }
                >
                  <Download size={12} /> MD
                </button>
              </div>
            </div>

            <div className={`rl-readiness-pill risk-${result.riskScore.toLowerCase()}`}>
              {result.mergeReadiness}
            </div>

            <div className="rl-inspector-section">
              <h5>Executive Summary</h5>
              <p className="rl-body-sm">{result.executiveSummary}</p>
              <p className="rl-muted-copy" style={{ marginTop: "6px" }}>{result.changeExplanation}</p>
            </div>

            {result.impactTrace && (
              <div className="rl-inspector-section">
                <h5>Dependency Graph Impact Trace</h5>
                <ul className="rl-compact-list">
                  <li>Direct dependents: {result.impactTrace.directlyAffected.length} ({result.impactTrace.directlyAffected.slice(0, 3).join(", ") || "None"})</li>
                  <li>Indirect dependents: {result.impactTrace.indirectlyAffected.length}</li>
                  <li>Impacted endpoints: {result.impactTrace.impactedEndpoints.join(", ") || "None"}</li>
                  <li>Related tests: {result.impactTrace.relatedTests.join(", ") || "None detected"}</li>
                </ul>
              </div>
            )}

            <div className="rl-inspector-section">
              <h5>Findings ({allFindings.length})</h5>
              {allFindings.length === 0 ? (
                <p className="rl-muted-text">No breaking changes, security risks, or logic issues flagged.</p>
              ) : (
                <div className="rl-stack-sm">
                  {allFindings.map((f, idx) => (
                    <div key={`${f.id}-${idx}`} className="rl-mini-finding">
                      <div className="rl-meta-line">
                        <span className={`rl-sev-pill sev-${f.severity.toLowerCase()}`}>{f.severity}</span>
                        <strong>{f.title}</strong>
                      </div>
                      <p className="rl-body-sm">{f.explanation}</p>
                      <small className="rl-muted-text">
                        {f.category} · Confidence: {f.confidence} · {f.verificationStatus}
                      </small>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {result.testingRecommendations.length > 0 && (
              <div className="rl-inspector-section">
                <h5>Testing Recommendations</h5>
                <ul className="rl-compact-list">
                  {result.testingRecommendations.map((t, i) => <li key={i}>{t}</li>)}
                </ul>
              </div>
            )}

            <div className="rl-inspector-section">
              <h5>Limitations</h5>
              <ul className="rl-compact-list">
                {result.limitations.map((l, i) => <li key={i}>{l}</li>)}
              </ul>
            </div>
          </aside>
        </div>
      ) : (
        <div className="rl-card rl-empty-state">
          <GitPullRequest size={22} />
          <strong>Ready to audit a pull request or git diff</strong>
          <span>Submit a public GitHub PR URL, select an open PR from the analyzed repository, compare branches, or paste a raw diff.</span>
        </div>
      )}
    </div>
  );
}
