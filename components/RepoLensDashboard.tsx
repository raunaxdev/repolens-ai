"use client";

import { FormEvent, KeyboardEvent, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Braces,
  Check,
  ChevronDown,
  CircleAlert,
  Clipboard,
  Copy,
  Code2,
  FileCode2,
  GitBranch,
  GitPullRequest,
  Menu,
  Network,
  Search,
  Shield,
  Sparkles,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import type { AuditResult, ChatResponse, RepositoryAnalysis } from "@/types/repo";

const ArchitectureGraph = dynamic(() => import("@/components/ArchitectureGraph"), {
  ssr: false,
  loading: () => <div className="graph-loading">Preparing interactive dependency graph…</div>,
});

const sampleRepositories = {
  utility: "https://github.com/sindresorhus/is",
  ui: "https://github.com/shadcn-ui/ui",
  backend: "https://github.com/expressjs/express",
};

const sampleDiff = `diff --git a/src/lib/format-date.ts b/src/lib/format-date.ts
index 9d01a42..b7f4e3a 100644
--- a/src/lib/format-date.ts
+++ b/src/lib/format-date.ts
@@ -1,3 +1,5 @@
 export function formatDate(date: Date): string {
-  return date.toLocaleDateString();
+  return new Intl.DateTimeFormat("en-US", {
+    dateStyle: "medium",
+  }).format(date);
 }`;

const starterQuestions = [
  "Where does this app start?",
  "How is data fetched?",
  "Explain the folder structure",
];

const pipeline = [
  "Fetching Repository Tree",
  "Resolving Module Imports",
  "Mapping Dependency Graph",
  "Generating Grounded Intelligence",
];

type WorkspaceTab = "architecture" | "qa" | "auditor";

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? `Request failed with status ${response.status}.`);
  return data as T;
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("en", { notation: value > 9999 ? "compact" : "standard", maximumFractionDigits: 1 }).format(value);
}

function formatCommitDate(value: string | null) {
  if (!value) return "Unknown";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown" : new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(date);
}

function isGitHubRepositoryUrl(value: string) {
  return /^https:\/\/github\.com\/[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}\/?$/.test(value.trim());
}

export default function RepoLensDashboard() {
  const [repoUrl, setRepoUrl] = useState("");
  const [analysis, setAnalysis] = useState<RepositoryAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState("");
  const [urlTouched, setUrlTouched] = useState(false);
  const [question, setQuestion] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState("");
  const [chatResult, setChatResult] = useState<ChatResponse | null>(null);
  const [auditInput, setAuditInput] = useState("");
  const [auditBusy, setAuditBusy] = useState(false);
  const [auditError, setAuditError] = useState("");
  const [auditResult, setAuditResult] = useState<AuditResult | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(true);
  const [guideExpanded, setGuideExpanded] = useState(true);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("architecture");
  const [inspectedPath, setInspectedPath] = useState<string | null>(null);

  async function analyze(event?: FormEvent, value = repoUrl, destination: WorkspaceTab = "architecture", initialQuestion?: string) {
    event?.preventDefault();
    setUrlTouched(true);
    if (!isGitHubRepositoryUrl(value)) {
      setAnalyzeError("Enter a public GitHub repository URL, such as https://github.com/owner/repository.");
      return;
    }

    setAnalyzing(true);
    setAnalyzeError("");
    setChatResult(null);
    setAnalysis(null);
    setActiveTab(destination);
    if (initialQuestion) setQuestion(initialQuestion);
    try {
      const result = await postJson<RepositoryAnalysis>("/api/analyze", { url: value.trim() });
      setAnalysis(result);
      setRepoUrl(value.trim());
      setInspectedPath(null);
      document.getElementById("workspace")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      setAnalyzeError(error instanceof Error ? error.message : "Repository could not be analyzed.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function pasteRepositoryUrl() {
    try {
      const value = await navigator.clipboard.readText();
      if (!value.trim()) {
        setAnalyzeError("Clipboard is empty. Copy a public GitHub repository URL and try again.");
        return;
      }
      setRepoUrl(value.trim());
      setUrlTouched(true);
      setAnalyzeError("");
    } catch {
      setAnalyzeError("Clipboard access is unavailable. Paste a repository URL into the field instead.");
    }
  }

  async function askQuestion(event: FormEvent) {
    event.preventDefault();
    if (!analysis) return;
    setChatBusy(true);
    setChatError("");
    setChatResult(null);
    try {
      setChatResult(await postJson<ChatResponse>("/api/chat", { question, repository: analysis.repository, files: analysis.files }));
    } catch (error) {
      setChatError(error instanceof Error ? error.message : "Question could not be answered.");
    } finally {
      setChatBusy(false);
    }
  }

  async function audit(event: FormEvent) {
    event.preventDefault();
    setAuditBusy(true);
    setAuditError("");
    setAuditResult(null);
    try {
      setAuditResult(await postJson<AuditResult>("/api/audit-pr", { input: auditInput }));
    } catch (error) {
      setAuditError(error instanceof Error ? error.message : "Pull request could not be audited.");
    } finally {
      setAuditBusy(false);
    }
  }

  function runRepositoryPreset(url: string, destination: WorkspaceTab = "architecture", initialQuestion?: string) {
    setRepoUrl(url);
    setAnalyzeError("");
    void analyze(undefined, url, destination, initialQuestion);
  }

  function openAuditPreset() {
    setAuditInput(sampleDiff);
    setAuditResult(null);
    setAuditError("");
    setActiveTab("auditor");
    document.getElementById("workspace")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const edgeCount = analysis?.edges.length ?? 0;
  const fileCount = analysis?.files.length ?? 0;
  const smellCount = analysis?.architecture.codeSmells.length ?? 0;
  const architectureScore = analysis
    ? Math.max(0, Math.min(100, 100 - smellCount * 12 - (fileCount ? Math.round((edgeCount / fileCount) * 2) : 0)))
    : 0;
  const architectureSignal = architectureScore >= 80 ? "Clear structure signal" : architectureScore >= 55 ? "Some complexity signals" : "Review complexity signals";
  const hub = analysis?.nodes.reduce<{ path: string; connections: number } | null>((best, node) => {
    const connections = analysis.edges.filter((edge) => edge.source === node.id || edge.target === node.id).length;
    return !best || connections > best.connections ? { path: node.path, connections } : best;
  }, null);
  const validationMessage = urlTouched && repoUrl.trim() && !isGitHubRepositoryUrl(repoUrl)
    ? "Use a public GitHub URL in the format github.com/owner/repository."
    : "";

  function openCitation(path: string) {
    setInspectedPath(path);
    setActiveTab("architecture");
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, current: WorkspaceTab) {
    const tabs: WorkspaceTab[] = ["architecture", "qa", "auditor"];
    const currentIndex = tabs.indexOf(current);
    const nextIndex = event.key === "ArrowRight" ? (currentIndex + 1) % tabs.length
      : event.key === "ArrowLeft" ? (currentIndex - 1 + tabs.length) % tabs.length
        : event.key === "Home" ? 0
          : event.key === "End" ? tabs.length - 1
            : -1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    setActiveTab(nextTab);
    document.getElementById(`tab-${nextTab}`)?.focus();
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="RepoLens AI home"><span className="brand-mark"><Network size={18} /></span><span>REPOLENS<span className="brand-ai"> / AI</span></span></Link>
        <nav className={`main-nav ${mobileOpen ? "nav-open" : ""}`}>
          <a href="#analyzer" onClick={() => setMobileOpen(false)}>Analyzer</a>
          <a href="#workspace" onClick={() => setMobileOpen(false)}>Workspace</a>
          <a href="#auditor" onClick={() => { setActiveTab("auditor"); setMobileOpen(false); }}>PR Auditor</a>
          <Link href="/docs" onClick={() => setMobileOpen(false)}>Documentation</Link>
        </nav>
        <span className="topbar-status"><span className="status-indicator" /> SERVER-SIDE CREDENTIALS</span>
        <button className="mobile-menu icon-button" aria-label={mobileOpen ? "Close menu" : "Open menu"} onClick={() => setMobileOpen(!mobileOpen)}>{mobileOpen ? <X size={20} /> : <Menu size={20} />}</button>
      </header>

      <section className="hero editorial-hero wrap" id="analyzer">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> REPOSITORY INTELLIGENCE</div>
          <h1>Understand any GitHub repo before you write a line of code.</h1>
          <p>Paste a public repository to map its files, ask questions with exact citations, and review pull request risk — no setup required.</p>
          <div className="model-badges" aria-label="Gemini model routing">
            <span className="model-badge-primary">PRIMARY <b>gemini-3.8-flash</b></span>
            <span className="model-badge-fallback">FALLBACK <b>gemini-3.5-flash-lite</b></span>
          </div>
          <div className="hero-input-zone">
            <form className={`analyzer-form ${validationMessage ? "input-invalid" : ""}`} onSubmit={(event) => analyze(event)}>
              <div className="input-icon"><GitBranch size={17} /></div>
              <input
                aria-label="Public GitHub repository URL"
                aria-invalid={Boolean(validationMessage)}
                type="url"
                value={repoUrl}
                onBlur={() => setUrlTouched(true)}
                onChange={(event) => { setRepoUrl(event.target.value); setUrlTouched(true); setAnalyzeError(""); }}
                placeholder="https://github.com/owner/repository"
              />
              <button className="paste-button" type="button" onClick={pasteRepositoryUrl} aria-label="Paste from clipboard"><Clipboard size={15} /><span>Paste</span></button>
              <button className="button button-primary analyze-button" type="submit" disabled={analyzing}>{analyzing ? <><span className="spinner" /> Scanning</> : <>Analyze Repo <ArrowRight size={16} /></>}</button>
            </form>
            {validationMessage && !analyzing && <div className="input-feedback" role="status">{validationMessage}</div>}
            {analyzeError && <div className="error-banner" role="alert"><CircleAlert size={16} />{analyzeError}</div>}
            {analyzing && <div className="pipeline-wrap" aria-live="polite">
              <div className="pipeline-heading"><span className="live-dot" /> SCAN REQUEST ACTIVE <small>Server reports completion when the analysis response returns.</small></div>
              <div className="pipeline-steps">{pipeline.map((stage, index) => <div className={`pipeline-step ${index === 0 ? "pipeline-active" : ""}`} key={stage}><span>{index < 9 ? `0${index + 1}` : index + 1}</span><div><i />{stage}</div></div>)}</div>
              <p className="pipeline-note">These are the analysis stages. The current API does not expose per-stage progress events.</p>
            </div>}
          </div>
          <div className="micro-trust" aria-label="Product assurances"><span><Check size={14} /> No login required</span><span><Check size={14} /> Works on public repos</span><span><Check size={14} /> File-cited answers</span></div>
        </div>

        <aside className="hero-preview" aria-label="Illustrative RepoLens analysis preview">
          <div className="preview-topline"><span><i /> REPO FLOW / ILLUSTRATIVE</span><span>01 — 03</span></div>
          <div className="preview-title"><div><span className="preview-kicker">DEPENDENCIES, MADE VISIBLE</span><h2>One repository.<br />A clearer picture.</h2></div><Network size={22} /></div>
          <div className="preview-flow">
            <div className="preview-file"><span className="preview-index">01</span><Code2 size={14} /><code>src/index.ts</code><span className="preview-entry">ENTRY</span></div>
            <div className="preview-connector"><i /><ArrowDown size={13} /></div>
            <div className="preview-file"><span className="preview-index">02</span><Braces size={14} /><code>lib/auth.ts</code></div>
            <div className="preview-connector"><i /><ArrowDown size={13} /></div>
            <div className="preview-file"><span className="preview-index">03</span><GitBranch size={14} /><code>api/route.ts</code></div>
          </div>
          <div className="preview-risk"><div className="preview-risk-icon"><Shield size={15} /></div><div><span>SAMPLE DIFF STATUS</span><strong>Risk: Low <i /> 0 Breaking Changes</strong></div><span className="preview-risk-tag">EXAMPLE</span></div>
          <button type="button" className="button button-primary preview-demo-button" onClick={() => runRepositoryPreset(sampleRepositories.utility)} disabled={analyzing}>{analyzing ? <><span className="spinner" /> Scanning sample</> : <>Run Live Demo <ArrowRight size={15} /></>}</button>
          <p className="preview-footnote">Starts a real analysis of <code>sindresorhus/is</code>. Preview above is illustrative.</p>
        </aside>
      </section>

      <section className="steps-section wrap" aria-labelledby="steps-heading">
        <div className="editorial-section-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> NO INSTALL / NO ACCOUNT</div><h2 id="steps-heading">Three steps, zero setup.</h2></div><p>From unfamiliar code to confident next steps.</p></div>
        <div className="steps-grid">
          <article className="step-card"><span className="step-number">01</span><div className="step-icon"><GitBranch size={18} /></div><h3>Paste a Repository</h3><p>Drop any public GitHub URL or choose a sample project below.</p></article>
          <article className="step-card"><span className="step-number">02</span><div className="step-icon"><Network size={18} /></div><h3>Inspect the Map</h3><p>Explore file dependencies and detected entry points visually.</p></article>
          <article className="step-card"><span className="step-number">03</span><div className="step-icon"><GitPullRequest size={18} /></div><h3>Ask &amp; Audit PRs</h3><p>Get file-cited answers and catch breaking changes before merging.</p></article>
        </div>
      </section>

      <section className="preset-section wrap" aria-labelledby="presets-heading">
        <div className="editorial-section-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> PICK A STARTING POINT</div><h2 id="presets-heading">What you can inspect</h2></div><p>Each preset opens the tool you need.</p></div>
        <div className="use-case-grid">
          <button type="button" className="use-case-card" onClick={() => runRepositoryPreset(sampleRepositories.utility)} disabled={analyzing}><span className="use-case-icon"><Network size={17} /></span><span className="use-case-name">Map Architecture</span><span className="use-case-detail">sindresorhus/is</span><ArrowUpRight size={14} /></button>
          <button type="button" className="use-case-card" onClick={() => runRepositoryPreset(sampleRepositories.ui)} disabled={analyzing}><span className="use-case-icon"><Braces size={17} /></span><span className="use-case-name">Trace UI Components</span><span className="use-case-detail">shadcn-ui/ui</span><ArrowUpRight size={14} /></button>
          <button type="button" className="use-case-card" onClick={() => runRepositoryPreset(sampleRepositories.backend)} disabled={analyzing}><span className="use-case-icon"><GitBranch size={17} /></span><span className="use-case-name">Inspect Backend Routes</span><span className="use-case-detail">expressjs/express</span><ArrowUpRight size={14} /></button>
          <button type="button" className="use-case-card use-case-audit" onClick={openAuditPreset}><span className="use-case-icon"><Shield size={17} /></span><span className="use-case-name">Audit a Pull Request</span><span className="use-case-detail">Load an editable sample diff</span><ArrowUpRight size={14} /></button>
          <button type="button" className="use-case-card" onClick={() => runRepositoryPreset(sampleRepositories.backend, "qa", starterQuestions[0])} disabled={analyzing}><span className="use-case-icon"><Search size={17} /></span><span className="use-case-name">Ask Onboarding Questions</span><span className="use-case-detail">Scan Express, open Q&amp;A</span><ArrowUpRight size={14} /></button>
        </div>
      </section>

      {analysis && (
        <>
          <section className="repo-summary wrap">
            <div className="repo-identity"><div className="repo-avatar"><Code2 size={20} /></div><div><div className="repo-overline">ANALYZED REPOSITORY</div><h2>{analysis.repository.owner}<span>/</span>{analysis.repository.name}</h2><p>{analysis.repository.description || "No repository description provided."}</p></div></div>
            <div className="repo-metrics">
              <div><span>STARS</span><strong>{formatNumber(analysis.repository.stars)}</strong></div>
              <div><span>LANGUAGE</span><strong>{analysis.repository.language || "Not specified"}</strong></div>
              <div><span>DEFAULT BRANCH</span><strong>{analysis.repository.defaultBranch}</strong></div>
              <div><span>LAST COMMIT</span><strong>{formatCommitDate(analysis.repository.lastCommit)}</strong></div>
              <a href={analysis.repository.url} target="_blank" rel="noreferrer" aria-label="Open repository on GitHub"><ArrowUpRight size={17} /></a>
            </div>
          </section>
          {analysis.warnings.map((warning) => <div className="warning-banner wrap" role="status" key={warning}><CircleAlert size={15} />{warning}</div>)}

          <section className="telemetry-grid wrap" aria-label="Repository telemetry">
            <article className="telemetry-card health-card"><div className="section-label"><Sparkles size={14} /> ARCHITECTURE SIGNAL</div><div className="score-line"><strong>{architectureScore}</strong><span>/ 100</span><i>{architectureSignal}</i></div><div className="score-track"><i style={{ width: `${architectureScore}%` }} /></div><small>Heuristic from reported code smells and resolved import density; not a security rating.</small></article>
            <article className="telemetry-card"><div className="section-label"><FileCode2 size={14} /> INDEXED FILES / ENTRY</div><strong className="telemetry-value">{formatNumber(fileCount)} <small>files</small></strong><code className="telemetry-detail">{analysis.architecture.entryPoints[0] ?? "Entry point not detected"}</code><span className="telemetry-foot">{analysis.architecture.entryPoints.length} detected entry point{analysis.architecture.entryPoints.length === 1 ? "" : "s"}</span></article>
            <article className="telemetry-card"><div className="section-label"><GitBranch size={14} /> DEPENDENCY DENSITY</div><strong className="telemetry-value">{formatNumber(edgeCount)} <small>resolved imports</small></strong><code className="telemetry-detail">{hub?.connections ? `Hub · ${hub.path}` : "No import hub detected"}</code><span className="telemetry-foot">Internal edges between indexed files</span></article>
            <article className="telemetry-card"><div className="section-label"><Braces size={14} /> DETECTED TECH STACK</div><div className="tag-row stack-tags">{analysis.architecture.techStack.length ? analysis.architecture.techStack.slice(0, 6).map((tech) => <span className="tech-tag" key={tech}>{tech}</span>) : analysis.repository.language ? <span className="tech-tag">{analysis.repository.language}</span> : <span className="muted-copy">No stack signals reported</span>}</div><span className="telemetry-foot">Framework, language and runtime signals</span></article>
          </section>

          {guideOpen && <aside className="beginner-guide wrap">
            <div className="guide-icon"><BookOpen size={17} /></div>
            <div className="guide-content"><button type="button" className="guide-toggle" aria-expanded={guideExpanded} onClick={() => setGuideExpanded(!guideExpanded)}><strong>Beginner guide: how to read this dashboard</strong><ChevronDown size={14} /></button>{guideExpanded && <ul><li><b>Architecture graph</b> shows indexed files and their local imports.</li><li><b>File citations</b> open source fetched for this scan so you can verify answers.</li><li><b>PR auditor</b> summarizes diff risks; treat results as a review aid, not a guarantee.</li></ul>}</div>
            <button type="button" className="icon-button guide-dismiss" aria-label="Dismiss beginner guide" onClick={() => setGuideOpen(false)}><X size={16} /></button>
          </aside>}
        </>
      )}

      <section className="trust-section wrap" aria-labelledby="trust-heading">
        <div className="trust-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> PRIVATE &amp; GROUNDED BY DEFAULT</div>
          <h2 id="trust-heading">Your codebase stays yours.<br /><span>Every answer is grounded.</span></h2>
          <p>RepoLens analyzes public repositories without saving indexed files to a database. Explore the real import graph, then verify explanations against the cited source.</p>
          <small>AI summaries and questions send the relevant repository context to Google Gemini to provide the requested analysis.</small>
        </div>
        <div className="verification-list">
          <article className="verification-card"><span className="verification-icon"><Shield size={16} /></span><div><h3>In-Memory Processing</h3><p>Repository files are handled for your analysis and are not persisted by RepoLens.</p></div><Check size={15} className="verification-check" /></article>
          <article className="verification-card"><span className="verification-icon"><FileCode2 size={16} /></span><div><h3>Exact File Citations</h3><p>Q&amp;A citations point to indexed repository paths so you can verify the source.</p></div><Check size={15} className="verification-check" /></article>
          <article className="verification-card"><span className="verification-icon"><Network size={16} /></span><div><h3>Deterministic Graph First</h3><p>Dependency edges come from parsed imports in code, not LLM-generated guesses.</p></div><Check size={15} className="verification-check" /></article>
        </div>
      </section>

      <section className="workspace-section wrap" id="workspace">
        <div className="workspace-title">
          <div><div className="eyebrow"><span className="eyebrow-line" /> COMMAND WORKSPACE</div><h2>Repository intelligence console</h2><p>Choose a workspace to inspect structure, ask questions, or review a change.</p></div>
          {analysis && <span className="workspace-repo"><span className="live-dot" /> {analysis.repository.owner}/{analysis.repository.name}</span>}
        </div>
        <div className="workspace-tabs" role="tablist" aria-label="Repository tools">
          <button id="tab-architecture" role="tab" tabIndex={activeTab === "architecture" ? 0 : -1} aria-selected={activeTab === "architecture"} aria-controls="panel-architecture" className={activeTab === "architecture" ? "active" : ""} onKeyDown={(event) => handleTabKeyDown(event, "architecture")} onClick={() => setActiveTab("architecture")}><Network size={15} /> Architecture &amp; Graph</button>
          <button id="tab-qa" role="tab" tabIndex={activeTab === "qa" ? 0 : -1} aria-selected={activeTab === "qa"} aria-controls="panel-qa" className={activeTab === "qa" ? "active" : ""} onKeyDown={(event) => handleTabKeyDown(event, "qa")} onClick={() => setActiveTab("qa")}><Search size={15} /> Codebase Q&amp;A</button>
          <button id="tab-auditor" role="tab" tabIndex={activeTab === "auditor" ? 0 : -1} aria-selected={activeTab === "auditor"} aria-controls="panel-auditor" className={activeTab === "auditor" ? "active" : ""} onKeyDown={(event) => handleTabKeyDown(event, "auditor")} onClick={() => setActiveTab("auditor")}><Shield size={15} /> PR &amp; Diff Auditor</button>
        </div>

        <div id="panel-architecture" role="tabpanel" aria-labelledby="tab-architecture" hidden={activeTab !== "architecture"} className="tab-panel">
          <div className="workspace-section-head"><div><h3>Interactive architecture map</h3><p>Follow imports between files. Select any node for a plain-language file inspection.</p></div>{analysis && <div className="graph-legend"><span><i className="legend-node" /> File</span><span><i className="legend-line" /> Imports</span></div>}</div>
          {analysis ? <ArchitectureGraph analysis={analysis} selectedPath={inspectedPath} onSelectedPathChange={setInspectedPath} /> : <div className="empty-workspace"><Network size={22} /><strong>Your repository map will appear here</strong><span>Analyze a public GitHub repository to build its dependency graph.</span></div>}
          {analysis && <div className="architecture-detail-grid">
            <article className="detail-card"><div className="section-label"><Sparkles size={14} /> ARCHITECTURAL BREAKDOWN</div><p>{analysis.architecture.summary ?? "Architectural summary unavailable. Repository structure and imports are still available above."}</p>{analysis.architecture.techStack.length > 0 && <div className="tag-row">{analysis.architecture.techStack.slice(0, 6).map((tech) => <span className="tech-tag" key={tech}>{tech}</span>)}</div>}</article>
            <article className="detail-card smell-card"><div className="section-label"><CircleAlert size={14} /> REPORTED CODE SMELLS <span className="signal-count">{smellCount}</span></div>{analysis.architecture.codeSmells.length ? <ul>{analysis.architecture.codeSmells.map((smell, index) => <li key={`${index}-${smell}`}>{smell}</li>)}</ul> : <p>No potential code smells were reported for the indexed context.</p>}</article>
          </div>}
        </div>

        <div id="panel-qa" role="tabpanel" aria-labelledby="tab-qa" hidden={activeTab !== "qa"} className="tab-panel">
          <article className="tool-panel chat-panel">
            <div className="panel-heading"><div className="panel-icon blue"><Search size={17} /></div><div><div className="section-label">SOURCE-GROUNDED Q&amp;A</div><h3>Ask the codebase</h3></div><span className="panel-step">01 / 03</span></div>
            <p className="panel-description">Answers use relevant indexed files and return citations you can inspect. Try a starter question or ask your own.</p>
            {!analysis && <div className="tool-locked">Analyze a repository to enable codebase questions.</div>}
            {analysis && <div className="starter-prompts">{starterQuestions.map((prompt) => <button key={prompt} type="button" onClick={() => setQuestion(prompt)}>{prompt}<ArrowRight size={13} /></button>)}</div>}
            <form onSubmit={askQuestion} className="question-form">
              <textarea aria-label="Question about repository" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="How is configuration loaded?" rows={4} disabled={!analysis || chatBusy} required />
              <button className="button button-primary" disabled={!analysis || chatBusy || !question.trim()}>{chatBusy ? <><span className="spinner" /> Searching indexed files</> : <>Ask with source context <ArrowRight size={15} /></>}</button>
            </form>
            {chatBusy && <div className="result-skeleton" aria-label="Searching indexed files"><i /><i /><i /></div>}
            {chatError && <div className="inline-error" role="alert"><CircleAlert size={14} />{chatError}</div>}
            {chatResult && <div className="chat-answer"><div className="answer-label"><Check size={14} /> ANSWER / SOURCE CONTEXT</div><p>{chatResult.answer}</p>{chatResult.citations.length > 0 && <div className="citation-row"><span>OPEN CITATION IN GRAPH INSPECTOR</span>{chatResult.citations.map((path) => <button key={path} className="citation-chip" onClick={() => openCitation(path)}><FileCode2 size={12} />{path}</button>)}</div>}</div>}
          </article>
        </div>

        <div id="panel-auditor" role="tabpanel" aria-labelledby="tab-auditor" hidden={activeTab !== "auditor"} className="tab-panel">
          <article className="tool-panel audit-panel" id="auditor">
            <div className="panel-heading"><div className="panel-icon green"><Shield size={17} /></div><div><div className="section-label">CHANGE REVIEW</div><h3>PR &amp; diff risk auditor</h3></div><span className="panel-step">03 / 03</span></div>
            <p className="panel-description">Paste a public GitHub pull request URL or raw git diff to review breaking changes, security risks, and suggested fixes.</p>
            {auditInput === sampleDiff && <div className="demo-diff-note" role="status"><Sparkles size={13} /> Illustrative sample diff loaded — edit or replace it before review.</div>}
            <form onSubmit={audit} className="audit-form">
              <textarea aria-label="Pull request URL or git diff" value={auditInput} onChange={(event) => setAuditInput(event.target.value)} placeholder={"https://github.com/owner/repository/pull/42\n\nor paste a git diff"} rows={6} required disabled={auditBusy} />
              <div className="audit-actions"><span><GitPullRequest size={13} /> GitHub PR URL or raw diff</span><button className="button button-primary" disabled={auditBusy || !auditInput.trim()}>{auditBusy ? <><span className="spinner" /> Reviewing diff</> : <>Review changes <ArrowRight size={15} /></>}</button></div>
            </form>
            {auditBusy && <div className="result-skeleton" aria-label="Reviewing changes"><i /><i /><i /></div>}
            {auditError && <div className="inline-error" role="alert"><CircleAlert size={14} />{auditError}</div>}
            {auditResult && <AuditReport result={auditResult} />}
          </article>
        </div>
      </section>

      <footer className="editorial-footer wrap">
        <div className="footer-main">
          <div className="footer-brand-lockup"><Link className="brand footer-brand" href="/"><span className="brand-mark"><Network size={16} /></span><span>REPOLENS<span className="brand-ai"> / AI</span></span></Link><span className="footer-position">REPOSITORY INTELLIGENCE / PUBLIC GITHUB</span></div>
          <nav className="footer-links" aria-label="Footer navigation"><Link href="/docs">Docs</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><a href="https://github.com/raunaxdev/repolens-ai" target="_blank" rel="noreferrer">GitHub Repository <ArrowUpRight size={13} /></a></nav>
        </div>
        <div className="footer-meta"><p>Source-aware analysis. Repository content is not persisted by RepoLens.</p><span>© {new Date().getFullYear()} RepoLens AI</span></div>
        <div className="footer-watermark" aria-hidden="true">RepoLens AI</div>
      </footer>
    </main>
  );
}

function AuditReport({ result }: { result: AuditResult }) {
  const riskLevels = ["Low", "Medium", "High"] as const;
  const activeRisk = riskLevels.indexOf(result.riskScore);
  return <div className="audit-report">
    <div className={`risk-score risk-${result.riskScore.toLowerCase()}`}><div><span>OVERALL DIFF RISK</span><small>Model assessment — review findings independently</small></div><strong>{result.riskScore.toUpperCase()}</strong><div className="risk-gauge" aria-label={`${result.riskScore} risk level`}>{riskLevels.map((level, index) => <i key={level} className={index <= activeRisk ? `gauge-${level.toLowerCase()}` : ""} />)}</div></div>
    {[["Breaking changes", result.breakingChanges], ["Security risks", result.securityRisks], ["Actionable fixes", result.fixes]].map(([heading, items]) => (
      <div className="audit-group" key={heading as string}><h4>{heading as string}<span>{(items as Array<{ title: string }>).length}</span></h4>
        {(items as Array<{ title: string; explanation: string; files: string[]; severity?: string }>).length ? (items as Array<{ title: string; explanation: string; files: string[]; severity?: string }>).map((item, index) => <div className="audit-item" key={`${item.title}-${index}`}><div><strong>{item.title}</strong>{item.severity && <em className={`severity-${item.severity.toLowerCase()}`}>{item.severity}</em>}</div><p>{item.explanation}</p>{item.files.length > 0 && <small>{item.files.join(" · ")}</small>}{heading === "Actionable fixes" && <CopyFixButton title={item.title} explanation={item.explanation} files={item.files} />}</div>) : <div className="audit-none"><Check size={13} /> No findings reported</div>}
      </div>
    ))}
  </div>;
}

function CopyFixButton({ title, explanation, files }: { title: string; explanation: string; files: string[] }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  async function copyRecommendation() {
    try {
      await navigator.clipboard.writeText(`${title}\n${explanation}${files.length ? `\nFiles: ${files.join(", ")}` : ""}`);
      setCopied(true);
      setError("");
    } catch {
      setCopied(false);
      setError("Clipboard access failed. Select the recommendation text above to copy it.");
    }
  }

  return <div className="copy-fix-wrap"><button type="button" className="copy-fix" onClick={copyRecommendation}><Copy size={12} />{copied ? "Copied" : "Copy recommendation"}</button>{error && <span role="alert">{error}</span>}</div>;
}
