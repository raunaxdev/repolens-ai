"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, Loader2, ShieldCheck, Sparkles, Users } from "lucide-react";
import { HorizontalBreakdownChart } from "@/components/Charts";
import type { RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis;
};

type ContributorInsights = {
  moduleMaintainers: Array<{ module: string; contributors: string[]; basis: string }>;
  concentratedOwnershipWarnings: string[];
  historicalContextGuide: string;
  limitations: string;
};

export default function ContributorsModule({ analysis }: Props) {
  const [insights, setInsights] = useState<ContributorInsights | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const distribution = useMemo(
    () =>
      analysis.contributors.slice(0, 10).map((c) => ({
        label: `@${c.login}`,
        value: c.commits,
        detail: `${c.percentage}%`,
      })),
    [analysis.contributors],
  );

  // Build contributor-to-module ownership matrix from sampled commits + CODEOWNERS
  const matrixModules = useMemo(() => {
    const mods = new Set<string>();
    for (const c of analysis.contributors) {
      for (const m of c.topModules) mods.add(m);
    }
    return [...mods].slice(0, 10);
  }, [analysis.contributors]);

  async function generateInsights() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task: "contributor-insights",
          repository: {
            owner: analysis.repository.owner,
            name: analysis.repository.name,
            commitSha: analysis.repository.commitSha,
          },
          payload: {
            contributors: analysis.contributors,
            codeownersPresent: analysis.codeownersPresent,
          },
        }),
      });
      const json = (await res.json()) as { result?: ContributorInsights; error?: string };
      if (!res.ok || !json.result) throw new Error(json.error ?? "Failed to analyze contributors.");
      setInsights(json.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate contributor insights.");
    } finally {
      setBusy(false);
    }
  }

  if (analysis.contributors.length === 0) {
    return (
      <div className="rl-card rl-empty-state">
        <Users size={22} />
        <strong>No contributor data returned</strong>
        <span>GitHub did not return contributor records for this repository (it may be empty or rate-limited).</span>
      </div>
    );
  }

  return (
    <div className="rl-module-stack">
      <div className="rl-card rl-module-banner">
        <div>
          <span className="rl-mini-label">OWNERSHIP & HISTORICAL CONTEXT</span>
          <h3>Contributors Intelligence ({analysis.contributors.length})</h3>
          <p className="rl-muted-copy">
            Commit counts reflect GitHub contributor totals; module touch patterns come from sampled recent commits.{" "}
            {analysis.codeownersPresent ? (
              <span className="rl-badge ok"><ShieldCheck size={11} /> CODEOWNERS verified</span>
            ) : (
              <span className="rl-badge">No CODEOWNERS file — ownership is inferred from commit samples</span>
            )}
          </p>
        </div>
        <button type="button" className="rl-btn-primary-sm" onClick={() => void generateInsights()} disabled={busy}>
          {busy ? <Loader2 size={13} className="rl-spin" /> : <Sparkles size={13} />}
          Analyze Ownership with Gemini
        </button>
      </div>

      {error && <div className="rl-alert-banner error">{error}</div>}

      {insights && (
        <div className="rl-card rl-ai-summary-card">
          <h4>Gemini Ownership & Knowledge Concentration Analysis</h4>
          <p>{insights.historicalContextGuide}</p>
          <div className="rl-summary-grid">
            <div className="rl-subcard">
              <h5>Module Maintainers</h5>
              <ul className="rl-compact-list">
                {insights.moduleMaintainers.map((m, i) => (
                  <li key={i}>
                    <code>{m.module}</code>: {m.contributors.join(", ")} <small className="rl-muted-text">({m.basis})</small>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rl-subcard">
              <h5>Knowledge Concentration Indicators</h5>
              <ul className="rl-compact-list">
                {insights.concentratedOwnershipWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
              <p className="rl-muted-text" style={{ marginTop: "8px" }}>{insights.limitations}</p>
            </div>
          </div>
        </div>
      )}

      <div className="rl-analytics-grid">
        <article className="rl-card">
          <div className="rl-card-head">
            <h4>Contribution Distribution (Top 10)</h4>
            <span className="rl-avail-tag avail-exact">GitHub API</span>
          </div>
          <HorizontalBreakdownChart items={distribution} valueSuffix=" commits" />
        </article>

        <article className="rl-card">
          <div className="rl-card-head">
            <h4>Contributor-to-Module Matrix (Sampled)</h4>
            <span className="rl-avail-tag avail-partial">inferred</span>
          </div>
          {matrixModules.length > 0 ? (
            <div className="rl-table-wrap">
              <table className="rl-table rl-table-compact">
                <thead>
                  <tr>
                    <th>Contributor</th>
                    {matrixModules.slice(0, 5).map((m) => (
                      <th key={m}>{m}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {analysis.contributors.slice(0, 8).map((c) => (
                    <tr key={c.login}>
                      <td>@{c.login}</td>
                      {matrixModules.slice(0, 5).map((m) => (
                        <td key={m}>
                          {c.topModules.includes(m) ? <span className="rl-matrix-hit" /> : <span className="rl-muted-text">·</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rl-empty-mini">Not enough sampled commit diffs to compute module matrix.</div>
          )}
        </article>
      </div>

      {/* Contributor Directory Table */}
      <div className="rl-card rl-table-wrap">
        <table className="rl-table">
          <thead>
            <tr>
              <th>Contributor</th>
              <th>Commits</th>
              <th>Share</th>
              <th>Latest Observed</th>
              <th>Recent Churn (Sampled)</th>
              <th>PRs (Sampled)</th>
              <th>Modules / CODEOWNERS</th>
            </tr>
          </thead>
          <tbody>
            {analysis.contributors.map((c) => (
              <tr key={c.login}>
                <td>
                  <div className="rl-user-cell">
                    {c.avatarUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.avatarUrl} alt={c.login} className="rl-avatar-sm" />
                    )}
                    <a href={c.profileUrl} target="_blank" rel="noreferrer" className="rl-link-btn">
                      @{c.login} <ArrowUpRight size={11} />
                    </a>
                  </div>
                </td>
                <td><strong>{c.commits}</strong></td>
                <td>{c.percentage}%</td>
                <td>{c.latestObservedAt ? new Date(c.latestObservedAt).toLocaleDateString() : "—"}</td>
                <td>
                  {c.additions !== null ? (
                    <span className="rl-churn">
                      <em className="add">+{c.additions}</em> <em className="del">-{c.deletions}</em>
                    </span>
                  ) : (
                    <span className="rl-muted-text">—</span>
                  )}
                </td>
                <td>{c.prCount !== null ? c.prCount : "—"}</td>
                <td>
                  <div className="rl-chip-list">
                    {c.codeownersPatterns.map((p) => (
                      <span key={p} className="rl-badge ok">CODEOWNER: {p}</span>
                    ))}
                    {c.topModules.map((m) => (
                      <span key={m} className="rl-badge">{m}</span>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
