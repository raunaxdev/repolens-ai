"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Braces,
  Check,
  ChevronDown,
  CircleAlert,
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

const samples = [
  { label: "sindresorhus/is", url: "https://github.com/sindresorhus/is", language: "TypeScript" },
  { label: "pallets/click", url: "https://github.com/pallets/click", language: "Python" },
  { label: "sindresorhus/slugify", url: "https://github.com/sindresorhus/slugify", language: "TypeScript" },
];

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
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

export default function RepoLensDashboard() {
  const [repoUrl, setRepoUrl] = useState("");
  const [analysis, setAnalysis] = useState<RepositoryAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState("");
  const [question, setQuestion] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState("");
  const [chatResult, setChatResult] = useState<ChatResponse | null>(null);
  const [citationPath, setCitationPath] = useState<string | null>(null);
  const [auditInput, setAuditInput] = useState("");
  const [auditBusy, setAuditBusy] = useState(false);
  const [auditError, setAuditError] = useState("");
  const [auditResult, setAuditResult] = useState<AuditResult | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  async function analyze(event?: FormEvent, value = repoUrl) {
    event?.preventDefault();
    setAnalyzing(true);
    setAnalyzeError("");
    setChatResult(null);
    try {
      const result = await postJson<RepositoryAnalysis>("/api/analyze", { url: value });
      setAnalysis(result);
      setRepoUrl(value);
      document.getElementById("architecture")?.scrollIntoView({ behavior: "auto", block: "start" });
    } catch (error) {
      setAnalyzeError(error instanceof Error ? error.message : "Repository could not be analyzed.");
    } finally {
      setAnalyzing(false);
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

  const citationFile = analysis?.files.find((file) => file.path === citationPath);

  return (
    <main className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="RepoLens AI home"><span className="brand-mark"><Network size={18} /></span><span>REPOLENS<span className="brand-ai"> / AI</span></span></Link>
        <nav className={`main-nav ${mobileOpen ? "nav-open" : ""}`}>
          <a href="#analyzer" onClick={() => setMobileOpen(false)}>Analyzer</a>
          <a href="#architecture" onClick={() => setMobileOpen(false)}>Architecture Graph</a>
          <a href="#auditor" onClick={() => setMobileOpen(false)}>PR Auditor</a>
          <a href="/docs" onClick={() => setMobileOpen(false)}>Documentation</a>
        </nav>
        <a className="topbar-status" href="#analyzer"><span className="status-indicator" /> SERVER-SIDE CREDENTIALS</a>
        <button className="mobile-menu icon-button" aria-label={mobileOpen ? "Close menu" : "Open menu"} onClick={() => setMobileOpen(!mobileOpen)}>{mobileOpen ? <X size={20} /> : <Menu size={20} />}</button>
      </header>

      <section className="hero wrap" id="analyzer">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> REPOSITORY INTELLIGENCE</div>
          <h1>Understand the code<br /><span>before you change it.</span></h1>
          <p>Map real dependencies, ask questions grounded in source files, and surface risk in pull requests.</p>
          <a className="hero-link" href="#architecture">Explore the workspace <ArrowDown size={15} /></a>
        </div>
        <div className="hero-visual" aria-hidden="true">
          <div className="visual-top"><span>DEPENDENCY TRACE</span><span>01 / 04</span></div>
          <div className="visual-flow">
            <div className="visual-file visual-file-active"><Code2 size={15} /><span>Repository URL</span><i /></div>
            <div className="flow-link"><span /></div>
            <div className="visual-branch">
              <div className="visual-file"><Braces size={15} /><span>Indexed source files</span></div>
              <div className="visual-file"><FileCode2 size={15} /><span>Resolved dependencies</span></div>
            </div>
          </div>
          <div className="visual-bottom"><span>IMPORTS RESOLVED</span><span className="green-text">● LIVE STRUCTURE</span></div>
        </div>
      </section>

      <section className="analyzer-wrap wrap">
        <form className="analyzer-form" onSubmit={(event) => analyze(event)}>
          <div className="input-icon"><GitBranch size={17} /></div>
          <input aria-label="Public GitHub repository URL" type="url" required value={repoUrl} onChange={(event) => setRepoUrl(event.target.value)} placeholder="https://github.com/owner/repository" />
          <button className="button button-primary analyze-button" type="submit" disabled={analyzing}>{analyzing ? <><span className="spinner" /> Indexing</> : <>Analyze repository <ArrowRight size={16} /></>}</button>
        </form>
        {analyzeError && <div className="error-banner" role="alert"><CircleAlert size={16} />{analyzeError}</div>}
        {analyzing && <div className="loading-line"><span className="spinner" /> Fetching repository tree and indexing relevant source files…</div>}
        <div className="sample-row"><span>TRY A PUBLIC REPOSITORY</span>{samples.map((sample) => <button key={sample.url} type="button" className="sample-chip" onClick={() => { setRepoUrl(sample.url); analyze(undefined, sample.url); }} disabled={analyzing}><span>{sample.label}</span><small>{sample.language}</small><ArrowUpRight size={13} /></button>)}</div>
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
          <section className="overview-grid wrap">
            <article className="overview-card"><div className="section-label"><Sparkles size={14} /> ARCHITECTURE</div><p>{analysis.architecture.summary ?? "Architectural summary unavailable. Configure GEMINI_API_KEY on the server to enable grounded AI analysis."}</p>{analysis.architecture.techStack.length > 0 && <div className="tag-row">{analysis.architecture.techStack.slice(0, 5).map((tech) => <span className="tech-tag" key={tech}>{tech}</span>)}</div>}</article>
            <article className="overview-card overview-stat"><div className="section-label"><FileCode2 size={14} /> INDEXED SOURCE</div><strong>{analysis.files.length}</strong><span>files inspected <b>·</b> {analysis.edges.length} internal links</span><div className="index-track"><i style={{ width: `${Math.min(analysis.files.length / 25 * 100, 100)}%` }} /></div><small>Up to 25 relevant source and configuration files</small></article>
            <article className="overview-card"><div className="section-label"><GitBranch size={14} /> ENTRY POINTS</div>{analysis.architecture.entryPoints.length ? <ul className="entry-list">{analysis.architecture.entryPoints.slice(0, 4).map((path) => <li key={path}><code>{path}</code></li>)}</ul> : <p className="muted-copy">No entry points were identified from indexed files.</p>}</article>
          </section>
        </>
      )}

      <section className="workspace-section wrap" id="architecture">
        <div className="section-heading">
          <div><div className="eyebrow"><span className="eyebrow-line" /> SYSTEM MAP</div><h2>Architecture graph</h2><p>Resolved internal imports across the indexed repository.</p></div>
          {analysis && <div className="graph-legend"><span><i className="legend-node" /> Source file</span><span><i className="legend-line" /> Imports</span></div>}
        </div>
        {analysis ? <ArchitectureGraph analysis={analysis} /> : <div className="empty-workspace"><Network size={22} /><strong>Your repository map will appear here</strong><span>Analyze a public GitHub repository to build its dependency graph.</span></div>}
      </section>

      <section className="tools-grid wrap">
        <article className="tool-panel chat-panel" id="assistant">
          <div className="panel-heading"><div className="panel-icon blue"><Search size={17} /></div><div><div className="section-label">SOURCE-GROUNDED Q&A</div><h3>Ask the codebase</h3></div><span className="panel-step">01</span></div>
          <p className="panel-description">Retrieve relevant files and get answers with exact source citations.</p>
          {!analysis && <div className="tool-locked">Analyze a repository to enable codebase questions.</div>}
          <form onSubmit={askQuestion} className="question-form">
            <textarea aria-label="Question about repository" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="How is configuration loaded?" rows={3} disabled={!analysis || chatBusy} required />
            <button className="button button-secondary" disabled={!analysis || chatBusy || !question.trim()}>{chatBusy ? <><span className="spinner" /> Searching files</> : <>Ask with source context <ArrowRight size={15} /></>}</button>
          </form>
          {chatError && <div className="inline-error" role="alert">{chatError}</div>}
          {chatResult && <div className="chat-answer"><div className="answer-label"><Check size={14} /> ANSWER</div><p>{chatResult.answer}</p>{chatResult.citations.length > 0 && <div className="citation-row"><span>FILES</span>{chatResult.citations.map((path) => <button key={path} className="citation-chip" onClick={() => setCitationPath(path)}><FileCode2 size={12} />{path}</button>)}</div>}</div>}
        </article>
        <article className="tool-panel audit-panel" id="auditor">
          <div className="panel-heading"><div className="panel-icon green"><Shield size={17} /></div><div><div className="section-label">CHANGE REVIEW</div><h3>PR risk auditor</h3></div><span className="panel-step">02</span></div>
          <p className="panel-description">Inspect a pull request diff for breaking changes, security risks, and fixes.</p>
          <form onSubmit={audit} className="audit-form">
            <textarea aria-label="Pull request URL or git diff" value={auditInput} onChange={(event) => setAuditInput(event.target.value)} placeholder={"https://github.com/owner/repository/pull/42\n\nor paste a git diff"} rows={4} required disabled={auditBusy} />
            <div className="audit-actions"><span><GitPullRequest size={13} /> GitHub PR URL or raw diff</span><button className="button button-secondary" disabled={auditBusy || !auditInput.trim()}>{auditBusy ? <><span className="spinner" /> Reviewing</> : <>Review changes <ArrowRight size={15} /></>}</button></div>
          </form>
          {auditError && <div className="inline-error" role="alert">{auditError}</div>}
          {auditResult && <AuditReport result={auditResult} />}
        </article>
      </section>

      <section className="smells-section wrap">
        <div className="smells-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> REVIEW SIGNALS</div><h2>Potential code smells</h2></div><span className="smells-caption">Grounded in indexed repository files</span></div>
        {!analysis ? <div className="smells-empty">Code review signals will be derived from the files you analyze.</div> : analysis.architecture.codeSmells.length ? <div className="smell-list">{analysis.architecture.codeSmells.map((smell, index) => <div className="smell-row" key={`${index}-${smell}`}><span className="smell-number">{String(index + 1).padStart(2, "0")}</span><span>{smell}</span><ChevronDown size={15} /></div>)}</div> : <div className="smells-empty">No potential code smells were reported for the indexed context.</div>}
      </section>

      <footer className="footer wrap">
        <Link className="brand footer-brand" href="/"><span className="brand-mark"><Network size={16} /></span><span>REPOLENS<span className="brand-ai"> / AI</span></span></Link>
        <span className="footer-note">Source-aware repository analysis. Nothing indexed is stored on the server.</span>
        <div className="footer-links"><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/docs">Documentation</a><span>© {new Date().getFullYear()} RepoLens</span></div>
      </footer>

      {citationFile && <div className="modal-backdrop" onClick={() => setCitationPath(null)}><div className="citation-modal" role="dialog" aria-modal="true" aria-label={`Source preview: ${citationFile.path}`} onClick={(event) => event.stopPropagation()}><div className="modal-head"><div><span>FILE CITATION</span><strong>{citationFile.path}</strong></div><button className="icon-button" aria-label="Close source preview" onClick={() => setCitationPath(null)}><X size={17} /></button></div><pre>{citationFile.content}</pre></div></div>}
    </main>
  );
}

function AuditReport({ result }: { result: AuditResult }) {
  return <div className="audit-report">
    <div className={`risk-score risk-${result.riskScore.toLowerCase()}`}><span>OVERALL RISK</span><strong>{result.riskScore}</strong></div>
    {[["Breaking changes", result.breakingChanges], ["Security risks", result.securityRisks], ["Actionable fixes", result.fixes]].map(([heading, items]) => (
      <div className="audit-group" key={heading as string}><h4>{heading as string}<span>{(items as Array<{ title: string }>).length}</span></h4>
        {(items as Array<{ title: string; explanation: string; files: string[]; severity?: string }>).length ? (items as Array<{ title: string; explanation: string; files: string[]; severity?: string }>).map((item, index) => <div className="audit-item" key={`${item.title}-${index}`}><div><strong>{item.title}</strong>{item.severity && <em className={`severity-${item.severity.toLowerCase()}`}>{item.severity}</em>}</div><p>{item.explanation}</p>{item.files.length > 0 && <small>{item.files.join(" · ")}</small>}</div>) : <div className="audit-none"><Check size={13} /> No findings reported</div>}
      </div>
    ))}
  </div>;
}
