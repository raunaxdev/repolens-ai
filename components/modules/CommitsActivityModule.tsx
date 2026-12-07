"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, GitCommitHorizontal, Loader2, Search, Sparkles } from "lucide-react";
import { CommitActivityChart, ContributionHeatmap } from "@/components/Charts";
import type { CommitDetail, CommitInfo, RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis;
};

type CommitAiSummary = {
  summary: string;
  regressionRisks: string[];
  affectedModules: string[];
  reviewNotes: string[];
  confidence: string;
};

export default function CommitsActivityModule({ analysis }: Props) {
  const [query, setQuery] = useState("");
  const [authorFilter, setAuthorFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [selectedCommit, setSelectedCommit] = useState<CommitDetail | null>(null);
  const [loadingSha, setLoadingSha] = useState<string | null>(null);
  const [detailError, setDetailError] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiSummaries, setAiSummaries] = useState<Record<string, CommitAiSummary>>({});

  const authors = useMemo(
    () => [...new Set(analysis.commits.map((c) => c.authorLogin ?? c.authorName))].sort(),
    [analysis.commits],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return analysis.commits.filter((c) => {
      const author = c.authorLogin ?? c.authorName;
      if (authorFilter !== "all" && author !== authorFilter) return false;
      if (typeFilter !== "all" && c.commitType !== typeFilter) return false;
      if (q && !c.message.toLowerCase().includes(q) && !c.shortSha.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [analysis.commits, authorFilter, query, typeFilter]);

  async function openCommit(commit: CommitInfo) {
    setLoadingSha(commit.sha);
    setDetailError("");
    try {
      const res = await fetch("/api/github-detail", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "commit",
          owner: analysis.repository.owner,
          repo: analysis.repository.name,
          sha: commit.sha,
        }),
      });
      const json = (await res.json()) as { commit?: CommitDetail; error?: string };
      if (!res.ok || !json.commit) throw new Error(json.error ?? "Failed to fetch commit details.");
      setSelectedCommit(json.commit);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Could not load commit diff.");
    } finally {
      setLoadingSha(null);
    }
  }

  async function summarizeCommit(commit: CommitDetail) {
    setAiBusy(true);
    setDetailError("");
    try {
      const res = await fetch("/api/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task: "commit-summary",
          repository: {
            owner: analysis.repository.owner,
            name: analysis.repository.name,
          },
          payload: {
            commit: {
              sha: commit.sha,
              message: commit.message,
              authorName: commit.authorName,
              files: commit.files,
            },
          },
        }),
      });
      const json = (await res.json()) as { result?: CommitAiSummary; error?: string };
      if (!res.ok || !json.result) throw new Error(json.error ?? "Could not summarize commit.");
      setAiSummaries((prev) => ({ ...prev, [commit.sha]: json.result! }));
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Commit summary failed.");
    } finally {
      setAiBusy(false);
    }
  }

  if (analysis.commits.length === 0) {
    return (
      <div className="rl-card rl-empty-state">
        <GitCommitHorizontal size={22} />
        <strong>No commits returned</strong>
        <span>This repository has no visible commit history on the selected branch.</span>
      </div>
    );
  }

  return (
    <div className="rl-module-stack">
      <div className="rl-analytics-grid">
        <article className="rl-card">
          <div className="rl-card-head">
            <h4>Commit Frequency</h4>
            <span className="rl-avail-tag avail-partial">{analysis.commits.length} sampled</span>
          </div>
          <CommitActivityChart dates={analysis.commits.map((c) => c.date)} />
        </article>
        <article className="rl-card">
          <div className="rl-card-head">
            <h4>Activity Heatmap</h4>
            <span className="rl-avail-tag avail-partial">12 weeks</span>
          </div>
          <ContributionHeatmap dates={analysis.commits.map((c) => c.date)} />
        </article>
      </div>

      {/* Filters */}
      <div className="rl-toolbar-row">
        <label className="rl-search-box">
          <Search size={13} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search commit message or SHA…" />
        </label>
        <select value={authorFilter} onChange={(e) => setAuthorFilter(e.target.value)}>
          <option value="all">All contributors</option>
          {authors.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="all">All types</option>
          <option value="feat">feat</option>
          <option value="fix">fix</option>
          <option value="refactor">refactor</option>
          <option value="docs">docs</option>
          <option value="test">test</option>
          <option value="chore">chore</option>
          <option value="merge">merge</option>
          <option value="other">other</option>
        </select>
      </div>

      <div className="rl-split-two">
        {/* Timeline + Parent Graph */}
        <div className="rl-card rl-list-pane">
          <div className="rl-panel-subhead">
            <span>COMMIT TIMELINE ({filtered.length})</span>
          </div>
          <div className="rl-commit-timeline">
            {filtered.map((c) => (
              <button
                key={c.sha}
                type="button"
                className={`rl-commit-row ${selectedCommit?.sha === c.sha ? "is-active" : ""}`}
                onClick={() => void openCommit(c)}
              >
                <div className="rl-commit-rail">
                  <span className={`rl-commit-dot ${c.parents.length > 1 ? "is-merge" : ""}`} />
                  <span className="rl-commit-line" />
                </div>
                <div className="rl-commit-body">
                  <div className="rl-commit-head">
                    <strong>{c.headline}</strong>
                    <code>{c.shortSha}</code>
                  </div>
                  <div className="rl-commit-meta">
                    <span>{c.authorLogin ? `@${c.authorLogin}` : c.authorName}</span>
                    <span>·</span>
                    <span>{c.date ? new Date(c.date).toLocaleDateString() : "Unknown"}</span>
                    <span className="rl-badge">{c.commitType}</span>
                    {c.parents.length > 1 && <span className="rl-badge accent">Merge ({c.parents.length} parents)</span>}
                    {typeof c.additions === "number" && (
                      <span className="rl-churn">
                        <em className="add">+{c.additions}</em> <em className="del">-{c.deletions}</em>
                      </span>
                    )}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Commit Detail Inspector */}
        <div className="rl-detail-pane">
          {loadingSha && (
            <div className="rl-card rl-loading-bar">
              <Loader2 size={15} className="rl-spin" /> Loading commit <code>{loadingSha.slice(0, 7)}</code>…
            </div>
          )}
          {detailError && <div className="rl-alert-banner error">{detailError}</div>}
          {selectedCommit ? (
            <div className="rl-card">
              <div className="rl-card-head">
                <div>
                  <span className="rl-mini-label">COMMIT INSPECTOR · {selectedCommit.shortSha}</span>
                  <h4>{selectedCommit.headline}</h4>
                </div>
                <div className="rl-meta-line">
                  <button
                    type="button"
                    className="rl-btn-primary-sm"
                    disabled={aiBusy}
                    onClick={() => void summarizeCommit(selectedCommit)}
                  >
                    {aiBusy ? <Loader2 size={13} className="rl-spin" /> : <Sparkles size={13} />}
                    AI Change Summary
                  </button>
                  <a href={selectedCommit.url} target="_blank" rel="noreferrer" className="rl-btn-ghost">
                    GitHub <ArrowUpRight size={13} />
                  </a>
                </div>
              </div>

              <div className="rl-meta-line" style={{ marginTop: "8px" }}>
                <span className="rl-badge">Author: {selectedCommit.authorName}</span>
                <span className="rl-badge">{selectedCommit.filesChanged} files changed</span>
                <span className="rl-churn">
                  <em className="add">+{selectedCommit.additions}</em> <em className="del">-{selectedCommit.deletions}</em>
                </span>
                {selectedCommit.associatedPrs.map((pr) => (
                  <a key={pr.number} href={pr.url} target="_blank" rel="noreferrer" className="rl-badge accent">
                    PR #{pr.number} ({pr.state})
                  </a>
                ))}
              </div>

              {aiSummaries[selectedCommit.sha] && (
                <div className="rl-inspector-ai-box" style={{ marginTop: "12px" }}>
                  <p><strong>Gemini Summary ({aiSummaries[selectedCommit.sha].confidence} confidence):</strong> {aiSummaries[selectedCommit.sha].summary}</p>
                  {aiSummaries[selectedCommit.sha].regressionRisks.length > 0 && (
                    <p><strong>Potential Regression Risks:</strong> {aiSummaries[selectedCommit.sha].regressionRisks.join(" · ")}</p>
                  )}
                  {aiSummaries[selectedCommit.sha].affectedModules.length > 0 && (
                    <p><strong>Affected Modules:</strong> {aiSummaries[selectedCommit.sha].affectedModules.join(", ")}</p>
                  )}
                </div>
              )}

              <div className="rl-diff-files">
                {selectedCommit.files.map((f) => (
                  <div key={f.filename} className="rl-diff-file-card">
                    <div className="rl-diff-file-head">
                      <code>{f.filename}</code>
                      <div className="rl-meta-line">
                        <span className="rl-badge">{f.status}</span>
                        <span className="rl-churn">
                          <em className="add">+{f.additions}</em> <em className="del">-{f.deletions}</em>
                        </span>
                      </div>
                    </div>
                    {f.patch && (
                      <pre className="rl-diff-pre">
                        {f.patch.split("\n").map((line, i) => (
                          <div
                            key={i}
                            className={
                              line.startsWith("+")
                                ? "diff-add"
                                : line.startsWith("-")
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
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rl-card rl-empty-state">
              <GitCommitHorizontal size={20} />
              <strong>Select a commit</strong>
              <span>Click any commit from the timeline to inspect changed files, patches, associated PRs, and Gemini change risk notes.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
