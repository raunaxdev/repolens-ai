"use client";

import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Braces,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  FileCode2,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  GitPullRequest,
  Layers,
  Sparkles,
  Star,
  Tag,
  Users,
} from "lucide-react";
import {
  CommitActivityChart,
  HorizontalBreakdownChart,
  LanguageDistributionChart,
} from "@/components/Charts";
import MarkdownView from "@/components/MarkdownView";
import type { MetricAvailability, RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis;
  onOpenFile: (path: string) => void;
  onNavigateTab: (tab: string) => void;
};

function formatCompact(n: number | null): string {
  if (n === null) return "N/A";
  return new Intl.NumberFormat("en", { notation: n > 9999 ? "compact" : "standard", maximumFractionDigits: 1 }).format(n);
}

function formatDate(iso: string | null): string {
  if (!iso) return "Unknown";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Unknown";
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(d);
}

function MetricBadge({ meta }: { meta: MetricAvailability<number> }) {
  return (
    <span className={`rl-avail-tag avail-${meta.status}`} title={meta.note ?? `Metric status: ${meta.status}`}>
      {meta.status}
    </span>
  );
}

export default function OverviewModule({ analysis, onOpenFile, onNavigateTab }: Props) {
  const [readmeOpen, setReadmeOpen] = useState(false);
  const r = analysis.repository;

  const moduleCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of analysis.tree) {
      if (entry.type !== "blob") continue;
      const top = entry.path.includes("/") ? entry.path.split("/")[0] : "(root)";
      counts.set(top, (counts.get(top) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7)
      .map(([label, value]) => ({ label, value }));
  }, [analysis.tree]);

  const issueStatusItems = useMemo(() => {
    const open = analysis.issues.filter((i) => i.state === "open").length;
    const closed = analysis.issues.filter((i) => i.state === "closed").length;
    return [
      { label: "Open Issues (sampled)", value: open, color: "#10b981" },
      { label: "Closed Issues (sampled)", value: closed, color: "#64748b" },
    ].filter((x) => x.value > 0);
  }, [analysis.issues]);

  const prStatusItems = useMemo(() => {
    const open = analysis.pullRequests.filter((p) => p.state === "open").length;
    const merged = analysis.pullRequests.filter((p) => p.state === "merged").length;
    const closed = analysis.pullRequests.filter((p) => p.state === "closed").length;
    return [
      { label: "Open PRs", value: open, color: "#06b6d4" },
      { label: "Merged PRs", value: merged, color: "#8b5cf6" },
      { label: "Closed (unmerged)", value: closed, color: "#64748b" },
    ].filter((x) => x.value > 0);
  }, [analysis.pullRequests]);

  const topContributors = useMemo(
    () =>
      analysis.contributors.slice(0, 6).map((c) => ({
        label: `@${c.login}`,
        value: c.commits,
        detail: `${c.percentage}%`,
      })),
    [analysis.contributors],
  );

  const frequentFiles = useMemo(
    () =>
      analysis.frequentlyModifiedFiles.slice(0, 6).map((f) => ({
        label: f.path,
        value: f.modifications,
        detail: "touches",
      })),
    [analysis.frequentlyModifiedFiles],
  );

  return (
    <div className="rl-module-stack">
      {/* Warnings if any */}
      {analysis.warnings.length > 0 && (
        <div className="rl-alert-banner warning">
          <CircleAlert size={15} />
          <div>
            <strong>Analysis Scope & Notices:</strong>{" "}
            {analysis.warnings.join(" · ")}
          </div>
        </div>
      )}

      {/* Repository Header Card */}
      <section className="rl-card rl-overview-hero">
        <div className="rl-overview-id">
          {r.ownerAvatar && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={r.ownerAvatar} alt={`${r.owner} avatar`} className="rl-avatar-lg" />
          )}
          <div>
            <div className="rl-meta-line">
              <span className="rl-badge">{r.visibility}</span>
              {r.isArchived && <span className="rl-badge warn">Archived</span>}
              {r.isFork && <span className="rl-badge">Fork</span>}
              {r.license && <span className="rl-badge">{r.license}</span>}
              {r.latestRelease && (
                <a href={r.latestRelease.url} target="_blank" rel="noreferrer" className="rl-badge accent">
                  <Tag size={11} /> {r.latestRelease.tagName}
                </a>
              )}
            </div>
            <h2>{r.fullName}</h2>
            <p className="rl-muted-copy">{r.description || "No repository description provided on GitHub."}</p>
            {r.topics.length > 0 && (
              <div className="rl-chip-list">
                {r.topics.slice(0, 10).map((t) => (
                  <span key={t} className="rl-topic-chip">
                    {t}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="rl-overview-facts">
          <div><span>Default Branch</span><code>{r.defaultBranch}</code></div>
          <div><span>Primary Language</span><strong>{r.language ?? "Unspecified"}</strong></div>
          <div><span>Created</span><strong>{formatDate(r.createdAt)}</strong></div>
          <div><span>Last Updated</span><strong>{formatDate(r.updatedAt)}</strong></div>
          <div><span>Repo Size</span><strong>{formatCompact(r.sizeKb)} KB</strong></div>
          <div><span>Latest Release</span><strong>{r.latestRelease?.tagName ?? "None"}</strong></div>
        </div>
      </section>

      {/* Real Key Metrics Grid */}
      <section className="rl-metrics-grid" aria-label="Repository key metrics">
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span><Star size={13} /> Stars</span><span className="rl-avail-tag avail-exact">exact</span></div>
          <strong>{formatCompact(r.stars)}</strong>
        </article>
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span><GitFork size={13} /> Forks</span><span className="rl-avail-tag avail-exact">exact</span></div>
          <strong>{formatCompact(r.forks)}</strong>
        </article>
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span><Users size={13} /> Contributors</span><span className="rl-avail-tag avail-partial">sampled</span></div>
          <strong>{analysis.contributors.length}{analysis.contributors.length >= 50 ? "+" : ""}</strong>
        </article>
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span><GitCommitHorizontal size={13} /> Commits Sampled</span><span className="rl-avail-tag avail-partial">partial</span></div>
          <strong>{analysis.commits.length}</strong>
        </article>
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span><CircleAlert size={13} /> Open Issues</span><MetricBadge meta={r.openIssuesCount} /></div>
          <strong>{formatCompact(r.openIssuesCount.value)}</strong>
        </article>
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span><GitPullRequest size={13} /> Open PRs</span><MetricBadge meta={r.openPrsCount} /></div>
          <strong>{formatCompact(r.openPrsCount.value)}</strong>
        </article>
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span><GitBranch size={13} /> Branches</span><MetricBadge meta={r.branchesCount} /></div>
          <strong>{formatCompact(r.branchesCount.value)}</strong>
        </article>
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span><FileCode2 size={13} /> Indexed Files</span><span className="rl-avail-tag avail-exact">exact</span></div>
          <strong>{r.indexedFilesCount} <small>/ {r.totalTreeFilesCount}</small></strong>
        </article>
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span><Braces size={13} /> Indexed LOC</span><MetricBadge meta={r.totalLoc} /></div>
          <strong>{formatCompact(r.totalLoc.value)}</strong>
        </article>
        <article className="rl-metric-card">
          <div className="rl-metric-top"><span><Layers size={13} /> Dependency Edges</span><span className="rl-avail-tag avail-exact">static</span></div>
          <strong>{analysis.edges.length}</strong>
        </article>
      </section>

      {/* AI-Powered Repository Summary */}
      <section className="rl-card rl-ai-summary-card">
        <div className="rl-card-head">
          <div>
            <span className="rl-mini-label"><Sparkles size={12} /> GEMINI ARCHITECTURAL SUMMARY</span>
            <h3>Understanding {r.name}</h3>
          </div>
          <div className="rl-meta-line">
            <span className="rl-badge">Confidence: {analysis.architecture.confidence}</span>
            {analysis.analysisScope.aiModelUsed && (
              <span className="rl-badge">{analysis.analysisScope.aiModelUsed}</span>
            )}
          </div>
        </div>

        <p className="rl-summary-lead">
          {analysis.architecture.summary ?? "Gemini narrative summary was unavailable for this request; inspect deterministic metrics and source files directly."}
        </p>

        <div className="rl-summary-grid">
          <div className="rl-subcard">
            <h4>Problem & Intended Users</h4>
            <p>{analysis.architecture.problemSolved ?? "See README and entry points below."}</p>
            {analysis.architecture.intendedUsers && (
              <p className="rl-muted-copy"><strong>Users:</strong> {analysis.architecture.intendedUsers}</p>
            )}
          </div>
          <div className="rl-subcard">
            <h4>Component Interactions & Data Flow</h4>
            <p>{analysis.architecture.componentInteractions ?? analysis.architecture.dataFlow ?? "Inspect Architecture & Graph for resolved module dependencies."}</p>
          </div>
          <div className="rl-subcard">
            <h4>Patterns & Technologies</h4>
            <div className="rl-chip-list">
              {analysis.architecture.architecturalPatterns.map((p) => (
                <span key={p} className="rl-badge accent">{p}</span>
              ))}
              {analysis.architecture.techStack.map((t) => (
                <span key={t} className="rl-badge">{t}</span>
              ))}
            </div>
          </div>
          <div className="rl-subcard">
            <h4>Where to Start Exploring</h4>
            <div className="rl-dep-links">
              {(analysis.architecture.startExploringHere.length
                ? analysis.architecture.startExploringHere
                : analysis.architecture.entryPoints
              ).map((path) => (
                <button key={path} type="button" onClick={() => onOpenFile(path)}>
                  <FileCode2 size={12} /> {path} <ArrowUpRight size={11} />
                </button>
              ))}
            </div>
          </div>
        </div>

        {(analysis.architecture.codeSmells.length > 0 || analysis.architecture.tightCoupling.length > 0) && (
          <div className="rl-concerns-strip">
            <strong>Potential Engineering Concerns:</strong>{" "}
            {[...analysis.architecture.codeSmells, ...analysis.architecture.tightCoupling].slice(0, 5).join(" · ")}
          </div>
        )}

        {analysis.architecture.citations.length > 0 && (
          <div className="rl-citations-bar">
            <span>Source Evidence:</span>
            {analysis.architecture.citations.map((c, idx) => (
              <button key={`${c.path}-${idx}`} type="button" className="rl-citation-btn" onClick={() => onOpenFile(c.path)}>
                {c.path}{c.startLine ? `:${c.startLine}` : ""}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Real-Data Visual Analytics */}
      <section className="rl-analytics-grid">
        <article className="rl-card">
          <div className="rl-card-head">
            <h4>Language Distribution</h4>
            <span className="rl-avail-tag avail-exact">exact bytes</span>
          </div>
          <LanguageDistributionChart languages={r.languages} />
        </article>

        <article className="rl-card">
          <div className="rl-card-head">
            <h4>Commit Activity (Sampled {analysis.commits.length} commits)</h4>
            <button type="button" className="rl-link-btn" onClick={() => onNavigateTab("commits")}>
              Explore history
            </button>
          </div>
          <CommitActivityChart dates={analysis.commits.map((c) => c.date)} />
        </article>

        <article className="rl-card">
          <div className="rl-card-head">
            <h4>Top Contributors</h4>
            <button type="button" className="rl-link-btn" onClick={() => onNavigateTab("contributors")}>
              Directory
            </button>
          </div>
          <HorizontalBreakdownChart items={topContributors} emptyLabel="No contributor telemetry returned." valueSuffix=" commits" />
        </article>

        <article className="rl-card">
          <div className="rl-card-head">
            <h4>Module File Distribution</h4>
            <span className="rl-avail-tag avail-exact">tree</span>
          </div>
          <HorizontalBreakdownChart items={moduleCounts} emptyLabel="Single-root repository." valueSuffix=" files" />
        </article>

        <article className="rl-card">
          <div className="rl-card-head">
            <h4>Issue & PR Breakdown (Recent Sample)</h4>
            <button type="button" className="rl-link-btn" onClick={() => onNavigateTab("issues")}>
              View issues
            </button>
          </div>
          <HorizontalBreakdownChart
            items={[...issueStatusItems, ...prStatusItems]}
            emptyLabel="No recent issues or pull requests returned."
          />
        </article>

        <article className="rl-card">
          <div className="rl-card-head">
            <h4>Frequently Modified Files (Sampled Commits)</h4>
            <span className="rl-avail-tag avail-partial">sampled</span>
          </div>
          <HorizontalBreakdownChart items={frequentFiles} emptyLabel="Not enough commit diff samples available." />
        </article>
      </section>

      {/* README Preview */}
      {r.readmeContent && (
        <section className="rl-card">
          <button type="button" className="rl-collapse-head" onClick={() => setReadmeOpen(!readmeOpen)}>
            <span className="rl-meta-line">
              <BookOpen size={15} />
              <strong>README Preview</strong>
            </span>
            {readmeOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          </button>
          {readmeOpen && (
            <div className="rl-readme-body">
              <MarkdownView content={r.readmeContent} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
