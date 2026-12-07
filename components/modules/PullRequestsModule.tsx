"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, GitPullRequest, Search, Shield } from "lucide-react";
import type { RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis;
  onAuditPullRequest: (prUrl: string) => void;
};

export default function PullRequestsModule({ analysis, onAuditPullRequest }: Props) {
  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState<"all" | "open" | "merged" | "closed">("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return analysis.pullRequests.filter((pr) => {
      if (stateFilter !== "all" && pr.state !== stateFilter) return false;
      if (q && !pr.title.toLowerCase().includes(q) && !String(pr.number).includes(q) && !pr.author.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [analysis.pullRequests, query, stateFilter]);

  return (
    <div className="rl-module-stack">
      <div className="rl-card rl-module-banner">
        <div>
          <span className="rl-mini-label">PULL REQUEST EXPLORER</span>
          <h3>Pull Requests ({analysis.pullRequests.length} sampled)</h3>
          <p className="rl-muted-copy">
            Inspect recent open, merged, and closed pull requests from GitHub and launch any PR directly into the three-panel PR & Diff Auditor.
          </p>
        </div>
      </div>

      <div className="rl-toolbar-row">
        <label className="rl-search-box">
          <Search size={13} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search PR title, #number, or author…" />
        </label>
        <select value={stateFilter} onChange={(e) => setStateFilter(e.target.value as "all" | "open" | "merged" | "closed")}>
          <option value="all">All states</option>
          <option value="open">Open</option>
          <option value="merged">Merged</option>
          <option value="closed">Closed</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="rl-card rl-empty-state">
          <GitPullRequest size={20} />
          <strong>No pull requests matched</strong>
          <span>No pull requests were returned for the selected filter.</span>
        </div>
      ) : (
        <div className="rl-card rl-table-wrap">
          <table className="rl-table">
            <thead>
              <tr>
                <th>PR</th>
                <th>Status</th>
                <th>Branches</th>
                <th>Author</th>
                <th>Updated</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((pr) => (
                <tr key={pr.number}>
                  <td>
                    <strong>#{pr.number} {pr.title}</strong>
                    {pr.draft && <span className="rl-badge" style={{ marginLeft: "6px" }}>Draft</span>}
                  </td>
                  <td>
                    <span className={`rl-badge ${pr.state === "open" ? "ok" : pr.state === "merged" ? "accent" : ""}`}>
                      {pr.state}
                    </span>
                  </td>
                  <td>
                    <code>{pr.headBranch} → {pr.baseBranch}</code>
                  </td>
                  <td>@{pr.author}</td>
                  <td>{new Date(pr.updatedAt).toLocaleDateString()}</td>
                  <td>
                    <div className="rl-meta-line">
                      <button
                        type="button"
                        className="rl-btn-primary-sm"
                        onClick={() => onAuditPullRequest(pr.url)}
                      >
                        <Shield size={12} /> Audit PR
                      </button>
                      <a href={pr.url} target="_blank" rel="noreferrer" className="rl-btn-ghost">
                        GitHub <ArrowUpRight size={12} />
                      </a>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
