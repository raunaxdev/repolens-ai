"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Braces,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Clipboard,
  Code2,
  Compass,
  FileCode2,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
  Globe,
  Layers,
  Loader2,
  Lock,
  Network,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { normalizeGitHubRepoUrl, parseGitHubRepoUrl } from "@/lib/validation";
import type { AnalysisStageId, RepositoryMetadata } from "@/types/repo";

type LiveProgressState = {
  currentStage: AnalysisStageId;
  stageLabel: string;
  completedStages: AnalysisStageId[];
  filesIndexed: number;
  skippedFiles: number;
  failedOperations: string[];
  partialMeta: Partial<RepositoryMetadata> | null;
};

type Props = {
  repoUrl: string;
  onRepoUrlChange: (url: string) => void;
  selectedBranch: string;
  onSelectedBranchChange: (branch: string) => void;
  analyzing: boolean;
  analyzeError: string;
  liveProgress: LiveProgressState | null;
  onAnalyze: (url?: string, branch?: string, destinationTab?: string) => void;
  onCancelAnalyze: () => void;
  onOpenStandaloneAuditor: () => void;
};

const EXAMPLES = [
  { label: "sindresorhus/is", tag: "TypeScript Utility", url: "https://github.com/sindresorhus/is" },
  { label: "expressjs/express", tag: "Node.js Backend", url: "https://github.com/expressjs/express" },
  { label: "shadcn-ui/ui", tag: "React / Monorepo", url: "https://github.com/shadcn-ui/ui" },
  { label: "tiangolo/fastapi", tag: "Python Framework", url: "https://github.com/tiangolo/fastapi" },
];

const PIPELINE_STAGES: Array<{ id: AnalysisStageId; label: string }> = [
  { id: "connecting", label: "Connecting to GitHub" },
  { id: "metadata", label: "Retrieving metadata" },
  { id: "branch", label: "Resolving branch & SHA" },
  { id: "tree", label: "Scanning repository tree" },
  { id: "indexing", label: "Indexing source files" },
  { id: "frameworks", label: "Detecting frameworks" },
  { id: "dependencies", label: "Mapping dependencies" },
  { id: "history", label: "Analyzing commits & issues" },
  { id: "vulnerabilities", label: "Checking OSV advisories" },
  { id: "gemini", label: "Generating Gemini insights" },
  { id: "ready", label: "Preparing workspace" },
];

const FAQS = [
  {
    q: "Does RepoLens AI store or train on repository source code?",
    a: "No. RepoLens processes public repository files in memory for your active session without writing source code to a database. Gemini requests use store: false, and secrets matched by static scanners are redacted before display or model inference.",
  },
  {
    q: "How are dependency graphs and API endpoints built?",
    a: "Deterministically first. RepoLens parses imports, exports, tsconfig path aliases, framework route conventions, and package manifests on the server. Gemini explains architecture and flags patterns, rather than inventing dependency edges.",
  },
  {
    q: "What happens if a repository is very large or has rate limits?",
    a: "RepoLens prioritizes entry points, manifests, routes, and core source modules up to a bounded set of 60 files, while preserving the full repository tree for lazy on-demand file loading. Partial or sampled metrics are explicitly labeled.",
  },
  {
    q: "Are AI-detected bugs or PR audit findings guaranteed?",
    a: "No. Static patterns and OSV vulnerability matches are distinguished from AI-suspected findings. Every finding displays confidence, verification status, and source citations so engineers can verify independently.",
  },
];

export default function LandingPage({
  repoUrl,
  onRepoUrlChange,
  selectedBranch,
  onSelectedBranchChange,
  analyzing,
  analyzeError,
  liveProgress,
  onAnalyze,
  onCancelAnalyze,
  onOpenStandaloneAuditor,
}: Props) {
  const [branches, setBranches] = useState<string[]>([]);
  const [branchesLoading, setBranchesLoading] = useState(false);
  const [previewTab, setPreviewTab] = useState<"graph" | "metrics" | "insights">("graph");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [pasteNote, setPasteNote] = useState("");

  const parsedTarget = parseGitHubRepoUrl(repoUrl);

  useEffect(() => {
    if (!parsedTarget) {
      setBranches([]);
      return;
    }
    const timer = setTimeout(async () => {
      setBranchesLoading(true);
      try {
        const res = await fetch(
          `/api/branches?owner=${encodeURIComponent(parsedTarget.owner)}&repo=${encodeURIComponent(parsedTarget.repo)}`,
        );
        if (res.ok) {
          const json = (await res.json()) as { branches?: string[] };
          setBranches(json.branches ?? []);
        }
      } catch {
        // ignore branch preload error
      } finally {
        setBranchesLoading(false);
      }
    }, 450);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsedTarget?.owner, parsedTarget?.repo]);

  async function handlePaste() {
    setPasteNote("");
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setPasteNote("Clipboard is empty. Copy a GitHub repository URL and try again.");
        return;
      }
      onRepoUrlChange(normalizeGitHubRepoUrl(text));
    } catch {
      setPasteNote("Clipboard access denied by browser. Paste directly into the input field.");
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onAnalyze(normalizeGitHubRepoUrl(repoUrl), selectedBranch || undefined);
  }

  return (
    <div className="rl-landing">
      {/* 1. Hero & Repository Analyzer */}
      <section className="rl-hero rl-wrap" id="analyzer">
        <div className="rl-hero-copy">
          <div className="rl-eyebrow">
            <span className="rl-eyebrow-line" /> REPOSITORY INTELLIGENCE PLATFORM
          </div>
          <h1>Understand any GitHub repo before you write a line of code.</h1>
          <p className="rl-hero-desc">
            Explore repository architecture, understand complex codebases, discover contributors, investigate bugs,
            analyze commit history, and review pull requests with Gemini-powered engineering intelligence.
          </p>

          <form className="rl-analyzer-box" onSubmit={handleSubmit}>
            <div className="rl-analyzer-main">
              <GitBranch size={17} className="rl-analyzer-icon" />
              <input
                type="url"
                value={repoUrl}
                onChange={(e) => onRepoUrlChange(e.target.value)}
                placeholder="https://github.com/owner/repository"
                aria-label="Public GitHub repository URL"
                disabled={analyzing}
              />
              {branches.length > 0 && (
                <select
                  value={selectedBranch}
                  onChange={(e) => onSelectedBranchChange(e.target.value)}
                  className="rl-branch-select"
                  aria-label="Select branch"
                  disabled={analyzing}
                >
                  <option value="">Default branch</option>
                  {branches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              )}
              {branchesLoading && <Loader2 size={14} className="rl-spin rl-muted-text" />}
              <button type="button" className="rl-btn-ghost" onClick={() => void handlePaste()} disabled={analyzing}>
                <Clipboard size={14} /> Paste
              </button>
              <button type="submit" className="rl-btn-primary" disabled={analyzing || !repoUrl.trim()}>
                {analyzing ? (
                  <>
                    <Loader2 size={14} className="rl-spin" /> Analyzing
                  </>
                ) : (
                  <>
                    Analyze Repository <ArrowRight size={15} />
                  </>
                )}
              </button>
            </div>

            <div className="rl-example-bar">
              <span>Examples:</span>
              {EXAMPLES.map((ex) => (
                <button
                  key={ex.url}
                  type="button"
                  disabled={analyzing}
                  onClick={() => {
                    onRepoUrlChange(ex.url);
                    onSelectedBranchChange("");
                    onAnalyze(ex.url);
                  }}
                >
                  <code>{ex.label}</code>
                  <small>{ex.tag}</small>
                </button>
              ))}
              <button type="button" className="rl-example-audit" onClick={onOpenStandaloneAuditor}>
                <Shield size={12} /> Open PR & Diff Auditor
              </button>
            </div>
          </form>

          {pasteNote && <div className="rl-alert-banner warning">{pasteNote}</div>}
          {analyzeError && (
            <div className="rl-alert-banner error">
              <CircleAlert size={15} />
              <span>{analyzeError}</span>
              <button type="button" className="rl-btn-ghost" onClick={() => onAnalyze()}>
                <RefreshCw size={12} /> Retry
              </button>
            </div>
          )}

          {/* Real-Time Analysis Progress Interface */}
          {analyzing && liveProgress && (
            <div className="rl-progress-panel" aria-live="polite">
              <div className="rl-card-head">
                <div className="rl-meta-line">
                  <span className="rl-live-dot" />
                  <strong>{liveProgress.stageLabel}</strong>
                </div>
                <div className="rl-meta-line">
                  <span className="rl-badge">Indexed: {liveProgress.filesIndexed}</span>
                  <span className="rl-badge">Skipped: {liveProgress.skippedFiles}</span>
                  <button type="button" className="rl-btn-ghost" onClick={onCancelAnalyze}>
                    <X size={13} /> Cancel
                  </button>
                </div>
              </div>

              {liveProgress.partialMeta?.fullName && (
                <div className="rl-partial-meta">
                  <strong>{liveProgress.partialMeta.fullName}</strong>
                  <span>Branch: <code>{liveProgress.partialMeta.selectedBranch}</code></span>
                  {liveProgress.partialMeta.commitSha && (
                    <span>SHA: <code>{liveProgress.partialMeta.commitSha.slice(0, 7)}</code></span>
                  )}
                  {liveProgress.partialMeta.language && <span>{liveProgress.partialMeta.language}</span>}
                </div>
              )}

              <div className="rl-stage-grid">
                {PIPELINE_STAGES.map((st) => {
                  const done = liveProgress.completedStages.includes(st.id);
                  const active = liveProgress.currentStage === st.id && !done;
                  return (
                    <div key={st.id} className={`rl-stage-pill ${done ? "is-done" : active ? "is-active" : ""}`}>
                      {done ? <Check size={12} /> : active ? <Loader2 size={12} className="rl-spin" /> : <span className="rl-stage-dot" />}
                      <span>{st.label}</span>
                    </div>
                  );
                })}
              </div>

              {liveProgress.failedOperations.length > 0 && (
                <p className="rl-muted-text" style={{ marginTop: "8px" }}>
                  Notices: {liveProgress.failedOperations.join(" · ")}
                </p>
              )}
            </div>
          )}

          <div className="rl-trust-row">
            <span><Check size={13} /> No login required for public repos</span>
            <span><Check size={13} /> Deterministic static graph first</span>
            <span><Check size={13} /> Commit-pinned source citations</span>
          </div>
        </div>

        {/* 2. Interactive Product Preview (Clearly Labeled Illustrative) */}
        <aside className="rl-hero-preview" aria-label="Illustrative workspace preview">
          <div className="rl-preview-head">
            <div className="rl-meta-line">
              <span className="rl-badge accent">ILLUSTRATIVE PREVIEW</span>
              <span className="rl-muted-text">Sample Workspace Snapshot</span>
            </div>
            <div className="rl-preview-tabs">
              <button type="button" className={previewTab === "graph" ? "is-active" : ""} onClick={() => setPreviewTab("graph")}>
                Graph
              </button>
              <button type="button" className={previewTab === "metrics" ? "is-active" : ""} onClick={() => setPreviewTab("metrics")}>
                Metrics
              </button>
              <button type="button" className={previewTab === "insights" ? "is-active" : ""} onClick={() => setPreviewTab("insights")}>
                AI Insights
              </button>
            </div>
          </div>

          {previewTab === "graph" && (
            <div className="rl-preview-pane">
              <div className="rl-preview-node"><Code2 size={13} /><code>app/api/orders/route.ts</code><span className="rl-badge accent">Route</span></div>
              <div className="rl-preview-edge"><ArrowDown size={12} /><span>imports · verified</span></div>
              <div className="rl-preview-node"><Layers size={13} /><code>services/order-service.ts</code><span className="rl-badge">Service</span></div>
              <div className="rl-preview-edge"><ArrowDown size={12} /><span>queries · verified</span></div>
              <div className="rl-preview-node"><Braces size={13} /><code>db/schema/orders.ts</code><span className="rl-badge">Database</span></div>
            </div>
          )}

          {previewTab === "metrics" && (
            <div className="rl-preview-pane rl-preview-metrics">
              <div><span>Indexed Scope</span><strong>48 / 112 files</strong></div>
              <div><span>Resolved Imports</span><strong>64 static edges</strong></div>
              <div><span>API Endpoints</span><strong>14 routes traced</strong></div>
              <div><span>OSV Advisories</span><strong>0 critical CVEs</strong></div>
            </div>
          )}

          {previewTab === "insights" && (
            <div className="rl-preview-pane rl-preview-insights">
              <div className="rl-badge ok">Confidence: High</div>
              <p>
                Requests enter through <code>app/api/orders/route.ts</code>, validate payloads via Zod, and delegate persistence to <code>services/order-service.ts</code>.
              </p>
              <code>Citation: services/order-service.ts:L18-L42</code>
            </div>
          )}

          <div className="rl-preview-foot">
            <button
              type="button"
              className="rl-btn-primary rl-full-width"
              disabled={analyzing}
              onClick={() => {
                onRepoUrlChange("https://github.com/sindresorhus/is");
                onAnalyze("https://github.com/sindresorhus/is");
              }}
            >
              Run Live Demo on sindresorhus/is <ArrowRight size={14} />
            </button>
            <small>Launches a live GitHub + Gemini analysis. Preview cards above are illustrative.</small>
          </div>
        </aside>
      </section>

      {/* 3. Core Platform Capabilities */}
      <section className="rl-section rl-wrap">
        <div className="rl-section-head">
          <span className="rl-eyebrow"><span className="rl-eyebrow-line" /> CORE CAPABILITIES</span>
          <h2>One developer intelligence console.</h2>
        </div>
        <div className="rl-cap-grid">
          <article className="rl-card"><Network size={18} /><h3>Layered Architecture Maps</h3><p>Explore system, module, file, symbol, and API request-flow graphs built from parsed imports and AST symbols.</p></article>
          <article className="rl-card"><Users size={18} /><h3>Contributor & Ownership Matrix</h3><p>Inspect commit distribution, CODEOWNERS rules, and inferred module maintainers without vanity rankings.</p></article>
          <article className="rl-card"><GitCommitHorizontal size={18} /><h3>Commit & Activity Inspector</h3><p>Browse commit parent graphs, heatmaps, file diffs, associated PRs, and Gemini regression summaries.</p></article>
          <article className="rl-card"><Search size={18} /><h3>Source-Grounded Q&A</h3><p>Ask scoped questions with @file mentions and verify every claim against line-numbered source citations.</p></article>
          <article className="rl-card"><GitPullRequest size={18} /><h3>PR & Diff Risk Auditing</h3><p>Review GitHub PRs, branch comparisons, or raw diffs with dependency-graph change impact tracing.</p></article>
          <article className="rl-card"><Lock size={18} /><h3>OSV & Security Intelligence</h3><p>Check package manifests against OSV.dev advisories and scan code for sinks with automatic secret redaction.</p></article>
        </div>
      </section>

      {/* 4. How Repository Analysis Works */}
      <section className="rl-section rl-wrap">
        <div className="rl-section-head">
          <span className="rl-eyebrow"><span className="rl-eyebrow-line" /> ANALYSIS PIPELINE</span>
          <h2>Deterministic analysis first, Gemini second.</h2>
        </div>
        <div className="rl-steps-4">
          <div className="rl-card"><span>01</span><h4>Fetch & Pin SHA</h4><p>Validates public GitHub URL, resolves branch commit SHA, and indexes prioritized source & manifest files.</p></div>
          <div className="rl-card"><span>02</span><h4>Parse & Classify</h4><p>Resolves relative and alias imports, extracts functions/classes, detects cycles, and discovers HTTP routes.</p></div>
          <div className="rl-card"><span>03</span><h4>Verify Advisories</h4><p>Queries OSV.dev for known package CVEs and runs static security & quality checks with secret redaction.</p></div>
          <div className="rl-card"><span>04</span><h4>Grounded Gemini</h4><p>Constructs retrieval-ranked context with schema validation and verifies every returned file citation.</p></div>
        </div>
      </section>

      {/* 5-8. Visual Feature Highlights (Architecture, Contributors, Q&A, PR Auditing) */}
      <section className="rl-section rl-wrap">
        <div className="rl-highlight-grid">
          <article className="rl-card">
            <span className="rl-mini-label"><Layers size={12} /> ARCHITECTURE VISUALIZATION</span>
            <h3>Three-panel resizable exploration</h3>
            <p>Filter by folder, layer, language, or circular dependency cycles; switch across 10 evidence-gated graph modes; and inspect symbols, callers, and tests in one view.</p>
          </article>
          <article className="rl-card">
            <span className="rl-mini-label"><Activity size={12} /> CONTRIBUTORS & COMMIT HISTORY</span>
            <h3>Real GitHub telemetry, clearly scoped</h3>
            <p>Distinguishes exact repository counts from sampled commit history, separates GitHub issues from pull requests, and highlights knowledge concentration.</p>
          </article>
          <article className="rl-card">
            <span className="rl-mini-label"><Sparkles size={12} /> AI INVESTIGATION & ONBOARDING</span>
            <h3>From issue triage to onboarding roadmaps</h3>
            <p>Investigate bug reports against source files, run static + Gemini defect scans, trace change blast radius, and generate experience-tailored onboarding guides.</p>
          </article>
          <article className="rl-card">
            <span className="rl-mini-label"><Globe size={12} /> API & TESTING DISCOVERY</span>
            <h3>Endpoint flows & honest coverage</h3>
            <p>Statically traces routes through middleware, services, and data access. Reports coverage percentages only when an actual coverage report exists in the repository.</p>
          </article>
        </div>
      </section>

      {/* 9. Supported Languages & Frameworks */}
      <section className="rl-section rl-wrap">
        <div className="rl-card rl-langs-banner">
          <div>
            <span className="rl-mini-label">SUPPORTED ECOSYSTEMS</span>
            <h3>Languages, frameworks & manifests</h3>
            <p className="rl-muted-copy">Static import resolution, symbol extraction, route discovery, and manifest parsing across modern stacks.</p>
          </div>
          <div className="rl-chip-list">
            {["TypeScript / TSX", "JavaScript / JSX", "Next.js", "React / Vue / Svelte", "Node / Express / Fastify", "Python / FastAPI / Flask", "Go / Gin / Chi", "Rust / Cargo", "Java / Maven / Gradle", "SQL / Prisma"].map((item) => (
              <span key={item} className="rl-badge">{item}</span>
            ))}
          </div>
        </div>
      </section>

      {/* 10. Data Handling, Security & Privacy */}
      <section className="rl-section rl-wrap">
        <div className="rl-card rl-privacy-banner">
          <div className="rl-privacy-copy">
            <span className="rl-eyebrow"><span className="rl-eyebrow-line" /> SECURITY & PRIVACY</span>
            <h2>In-memory analysis. Server-side credentials.</h2>
            <p>
              API keys and GitHub tokens stay strictly on the server. When you analyze a repository or ask a question, RepoLens fetches public GitHub data, queries OSV.dev for package identifiers, and sends retrieved source excerpts to Google Gemini with <code>store: false</code> and untrusted-data isolation.
            </p>
          </div>
          <div className="rl-privacy-points">
            <div><Shield size={15} /><span>Strict `api.github.com` SSRF allowlist & rate limiting</span></div>
            <div><Lock size={15} /><span>Automatic secret pattern redaction before UI or AI</span></div>
            <div><Compass size={15} /><span>No arbitrary code execution on analyzed repositories</span></div>
          </div>
        </div>
      </section>

      {/* 11. Frequently Asked Questions */}
      <section className="rl-section rl-wrap">
        <div className="rl-section-head">
          <span className="rl-eyebrow"><span className="rl-eyebrow-line" /> FAQ</span>
          <h2>Frequently asked questions</h2>
        </div>
        <div className="rl-faq-list">
          {FAQS.map((item, idx) => {
            const open = openFaq === idx;
            return (
              <div key={item.q} className="rl-card rl-faq-item">
                <button type="button" className="rl-faq-q" onClick={() => setOpenFaq(open ? null : idx)} aria-expanded={open}>
                  <span>{item.q}</span>
                  {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>
                {open && <p className="rl-faq-a">{item.a}</p>}
              </div>
            );
          })}
        </div>
      </section>

      {/* 12. Footer */}
      <footer className="rl-footer rl-wrap">
        <div className="rl-footer-row">
          <div className="rl-brand-lockup">
            <span className="rl-brand-mark"><Network size={15} /></span>
            <strong>REPOLENS / AI</strong>
            <span className="rl-muted-text">Repository Intelligence Platform</span>
          </div>
          <nav className="rl-footer-nav" aria-label="Footer links">
            <Link href="/docs"><BookOpen size={13} /> Documentation</Link>
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/terms">Terms of Use</Link>
            <a href="https://github.com/raunaxdev/repolens-ai" target="_blank" rel="noreferrer">
              GitHub <ArrowUpRight size={13} />
            </a>
          </nav>
        </div>
        <div className="rl-footer-bottom">
          <span>Source-grounded analysis · No repository persistence · Built with Google Gemini</span>
          <span>© {new Date().getFullYear()} RepoLens AI</span>
        </div>
      </footer>
    </div>
  );
}
