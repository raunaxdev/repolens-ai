"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, Bug, CircleAlert, Download, Loader2, Search, Sparkles } from "lucide-react";
import { buildBugReportMarkdown, downloadTextFile } from "@/lib/export";
import type { BugFinding, IssueInfo, RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis;
  onOpenFile: (path: string) => void;
};

type IssueInvestigation = {
  discussionSummary: string;
  reportedSymptoms: string[];
  reproductionSteps: string[];
  relatedFiles: Array<{ path: string; reason: string }>;
  investigationPaths: string[];
  likelyRootCauses: string[];
  suggestedApproaches: string[];
  confidence: string;
  limitations: string;
};

export default function IssuesBugsModule({ analysis, onOpenFile }: Props) {
  const [subTab, setSubTab] = useState<"issues" | "bugs">("issues");

  // GitHub Issues state
  const [issueQuery, setIssueQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "closed">("open");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [selectedIssue, setSelectedIssue] = useState<IssueInfo | null>(analysis.issues[0] ?? null);
  const [issueBusy, setIssueBusy] = useState(false);
  const [issueError, setIssueError] = useState("");
  const [investigations, setInvestigations] = useState<Record<number, IssueInvestigation>>({});

  // AI Bug Detection state
  const [aiBugs, setAiBugs] = useState<BugFinding[]>([]);
  const [aiBugSummary, setAiBugSummary] = useState("");
  const [bugBusy, setBugBusy] = useState(false);
  const [bugError, setBugError] = useState("");
  const [severityFilter, setSeverityFilter] = useState("all");

  const filteredIssues = useMemo(() => {
    const q = issueQuery.trim().toLowerCase();
    return analysis.issues.filter((i) => {
      if (statusFilter !== "all" && i.state !== statusFilter) return false;
      if (categoryFilter !== "all" && i.category !== categoryFilter) return false;
      if (q && !i.title.toLowerCase().includes(q) && !String(i.number).includes(q)) return false;
      return true;
    });
  }, [analysis.issues, categoryFilter, issueQuery, statusFilter]);

  const allBugFindings = useMemo(() => {
    const combined = [...analysis.staticBugCandidates, ...aiBugs];
    if (severityFilter === "all") return combined;
    return combined.filter((b) => b.severity === severityFilter);
  }, [aiBugs, analysis.staticBugCandidates, severityFilter]);

  async function investigateIssue(issue: IssueInfo) {
    setIssueBusy(true);
    setIssueError("");
    try {
      // Fetch full issue + comments first
      const detailRes = await fetch("/api/github-detail", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "issue",
          owner: analysis.repository.owner,
          repo: analysis.repository.name,
          number: issue.number,
        }),
      });
      const detailJson = (await detailRes.json()) as {
        issue?: { number: number; title: string; body: string; comments: Array<{ author: string; body: string }> };
        error?: string;
      };
      if (!detailRes.ok || !detailJson.issue) throw new Error(detailJson.error ?? "Failed to fetch issue thread.");

      const terms = `${issue.title} ${detailJson.issue.body}`.toLowerCase().match(/[a-z0-9_./-]{3,}/g) ?? [];
      const candidateFiles = analysis.files
        .map((f) => {
          const hay = `${f.path} ${f.content}`.toLowerCase();
          const score = terms.slice(0, 20).reduce((acc, t) => acc + (hay.includes(t) ? 1 : 0), 0);
          return { f, score };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 6)
        .map(({ f }) => ({ path: f.path, content: f.content }));

      const res = await fetch("/api/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task: "issue-investigation",
          repository: {
            owner: analysis.repository.owner,
            name: analysis.repository.name,
            commitSha: analysis.repository.commitSha,
          },
          payload: {
            issue: detailJson.issue,
            candidateFiles,
          },
        }),
      });
      const json = (await res.json()) as { result?: IssueInvestigation; error?: string };
      if (!res.ok || !json.result) throw new Error(json.error ?? "Issue investigation failed.");
      setInvestigations((prev) => ({ ...prev, [issue.number]: json.result! }));
    } catch (err) {
      setIssueError(err instanceof Error ? err.message : "Could not investigate issue.");
    } finally {
      setIssueBusy(false);
    }
  }

  async function runAiBugScan() {
    setBugBusy(true);
    setBugError("");
    try {
      const targetFiles = analysis.files
        .filter((f) => !f.isTest && !f.isConfig)
        .slice(0, 12)
        .map((f) => ({ path: f.path, content: f.content }));
      const res = await fetch("/api/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task: "bugs",
          repository: {
            owner: analysis.repository.owner,
            name: analysis.repository.name,
            commitSha: analysis.repository.commitSha,
          },
          payload: { files: targetFiles },
        }),
      });
      const json = (await res.json()) as { result?: { summary: string; findings: BugFinding[] }; error?: string };
      if (!res.ok || !json.result) throw new Error(json.error ?? "Bug detection failed.");
      setAiBugSummary(json.result.summary);
      setAiBugs(json.result.findings);
    } catch (err) {
      setBugError(err instanceof Error ? err.message : "Could not complete AI bug detection.");
    } finally {
      setBugBusy(false);
    }
  }

  return (
    <div className="rl-module-stack">
      <div className="rl-subtab-bar">
        <button
          type="button"
          className={`rl-subtab ${subTab === "issues" ? "is-active" : ""}`}
          onClick={() => setSubTab("issues")}
        >
          <CircleAlert size={14} /> GitHub Issues ({analysis.issues.length})
        </button>
        <button
          type="button"
          className={`rl-subtab ${subTab === "bugs" ? "is-active" : ""}`}
          onClick={() => setSubTab("bugs")}
        >
          <Bug size={14} /> Bug Detection ({analysis.staticBugCandidates.length + aiBugs.length})
        </button>
      </div>

      {subTab === "issues" ? (
        <>
          <div className="rl-toolbar-row">
            <label className="rl-search-box">
              <Search size={13} />
              <input value={issueQuery} onChange={(e) => setIssueQuery(e.target.value)} placeholder="Search GitHub issues (#number or title)…" />
            </label>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | "open" | "closed")}>
              <option value="all">All states</option>
              <option value="open">Open</option>
              <option value="closed">Closed</option>
            </select>
            <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="all">All categories</option>
              <option value="Bug">Bug</option>
              <option value="Security">Security</option>
              <option value="Feature">Feature</option>
              <option value="Performance">Performance</option>
              <option value="Documentation">Documentation</option>
              <option value="General">General</option>
            </select>
          </div>

          {filteredIssues.length === 0 ? (
            <div className="rl-card rl-empty-state">
              <CircleAlert size={20} />
              <strong>No issues match the current filters</strong>
              <span>Pull requests are excluded from issue counts. Try switching state to All or clearing search.</span>
            </div>
          ) : (
            <div className="rl-split-two">
              <div className="rl-card rl-list-pane">
                <div className="rl-issue-list">
                  {filteredIssues.map((issue) => (
                    <button
                      key={issue.number}
                      type="button"
                      className={`rl-issue-item ${selectedIssue?.number === issue.number ? "is-active" : ""}`}
                      onClick={() => setSelectedIssue(issue)}
                    >
                      <div className="rl-issue-top">
                        <span className={`rl-badge ${issue.state === "open" ? "ok" : ""}`}>{issue.state}</span>
                        <span className="rl-muted-text">#{issue.number}</span>
                        <span className="rl-badge">{issue.category}</span>
                      </div>
                      <strong>{issue.title}</strong>
                      <div className="rl-issue-foot">
                        <span>@{issue.author}</span>
                        <span>{issue.comments} comments</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rl-detail-pane">
                {selectedIssue && (
                  <div className="rl-card">
                    <div className="rl-card-head">
                      <div>
                        <span className="rl-mini-label">ISSUE #{selectedIssue.number} · {selectedIssue.state.toUpperCase()}</span>
                        <h4>{selectedIssue.title}</h4>
                      </div>
                      <div className="rl-meta-line">
                        <button
                          type="button"
                          className="rl-btn-primary-sm"
                          disabled={issueBusy}
                          onClick={() => void investigateIssue(selectedIssue)}
                        >
                          {issueBusy ? <Loader2 size={13} className="rl-spin" /> : <Sparkles size={13} />}
                          Investigate with Gemini
                        </button>
                        <a href={selectedIssue.url} target="_blank" rel="noreferrer" className="rl-btn-ghost">
                          GitHub <ArrowUpRight size={13} />
                        </a>
                      </div>
                    </div>

                    {selectedIssue.labels.length > 0 && (
                      <div className="rl-chip-list" style={{ marginTop: "8px" }}>
                        {selectedIssue.labels.map((l) => (
                          <span key={l.name} className="rl-badge">{l.name}</span>
                        ))}
                      </div>
                    )}

                    <p className="rl-body-sm" style={{ marginTop: "12px", whiteSpace: "pre-wrap" }}>
                      {selectedIssue.bodyPreview || "No issue body description provided."}
                    </p>

                    {issueError && <div className="rl-alert-banner error">{issueError}</div>}

                    {investigations[selectedIssue.number] && (
                      <div className="rl-inspector-ai-box" style={{ marginTop: "14px" }}>
                        <div className="rl-card-head">
                          <strong>Gemini Issue Investigation</strong>
                          <span className="rl-badge">Confidence: {investigations[selectedIssue.number].confidence}</span>
                        </div>
                        <p>{investigations[selectedIssue.number].discussionSummary}</p>

                        {investigations[selectedIssue.number].reportedSymptoms.length > 0 && (
                          <>
                            <h5>Reported Symptoms</h5>
                            <ul className="rl-compact-list">
                              {investigations[selectedIssue.number].reportedSymptoms.map((s, idx) => <li key={idx}>{s}</li>)}
                            </ul>
                          </>
                        )}

                        {investigations[selectedIssue.number].relatedFiles.length > 0 && (
                          <>
                            <h5>Potentially Related Files</h5>
                            <div className="rl-dep-links">
                              {investigations[selectedIssue.number].relatedFiles.map((f) => (
                                <button key={f.path} type="button" onClick={() => onOpenFile(f.path)}>
                                  {f.path} — {f.reason}
                                </button>
                              ))}
                            </div>
                          </>
                        )}

                        {investigations[selectedIssue.number].likelyRootCauses.length > 0 && (
                          <>
                            <h5>Likely Root Causes & Approaches</h5>
                            <ul className="rl-compact-list">
                              {investigations[selectedIssue.number].likelyRootCauses.map((r, idx) => <li key={idx}>{r}</li>)}
                              {investigations[selectedIssue.number].suggestedApproaches.map((a, idx) => <li key={`a-${idx}`}>{a}</li>)}
                            </ul>
                          </>
                        )}

                        <p className="rl-muted-text" style={{ marginTop: "8px" }}>
                          {investigations[selectedIssue.number].limitations}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="rl-card rl-module-banner">
            <div>
              <span className="rl-mini-label">STATIC & AI BUG DETECTION</span>
              <h3>Potential Code Defects</h3>
              <p className="rl-muted-copy">
                Static pattern checks run deterministically; Gemini deep scan inspects indexed source for logic, async, validation, and concurrency risks. Suspected findings are never presented as confirmed runtime defects.
              </p>
            </div>
            <div className="rl-meta-line">
              <button type="button" className="rl-btn-primary-sm" onClick={() => void runAiBugScan()} disabled={bugBusy}>
                {bugBusy ? <Loader2 size={13} className="rl-spin" /> : <Sparkles size={13} />}
                Run Gemini Bug Scan
              </button>
              <button
                type="button"
                className="rl-btn-secondary-sm"
                onClick={() =>
                  downloadTextFile(`${analysis.repository.name}-bug-report.md`, buildBugReportMarkdown(analysis, allBugFindings))
                }
              >
                <Download size={13} /> Export MD
              </button>
            </div>
          </div>

          <div className="rl-toolbar-row">
            <select value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)}>
              <option value="all">All severities</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
              <option value="Informational">Informational</option>
            </select>
          </div>

          {bugError && <div className="rl-alert-banner error">{bugError}</div>}
          {aiBugSummary && <div className="rl-card"><p>{aiBugSummary}</p></div>}

          {allBugFindings.length === 0 ? (
            <div className="rl-card rl-empty-state">
              <Bug size={20} />
              <strong>No bug findings yet</strong>
              <span>No static anti-patterns matched, or run the Gemini Bug Scan above to inspect indexed logic files.</span>
            </div>
          ) : (
            <div className="rl-findings-list">
              {allBugFindings.map((b) => (
                <article key={b.id} className="rl-card rl-finding-card">
                  <div className="rl-card-head">
                    <div className="rl-meta-line">
                      <span className={`rl-sev-pill sev-${b.severity.toLowerCase()}`}>{b.severity}</span>
                      <strong>{b.title}</strong>
                    </div>
                    <div className="rl-meta-line">
                      <span className="rl-badge">{b.category}</span>
                      <span className="rl-badge">Confidence: {b.confidence}</span>
                      <span className="rl-badge accent">{b.verificationStatus}</span>
                    </div>
                  </div>
                  <button type="button" className="rl-link-btn" onClick={() => onOpenFile(b.filePath)}>
                    {b.filePath}:{b.startLine}-{b.endLine}
                  </button>
                  {b.codeSnippet && <pre className="rl-snippet-pre">{b.codeSnippet}</pre>}
                  <p>{b.explanation}</p>
                  <p className="rl-muted-copy"><strong>Potential Impact:</strong> {b.potentialImpact}</p>
                  <p className="rl-muted-copy"><strong>Suggested Correction:</strong> {b.suggestedCorrection}</p>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
