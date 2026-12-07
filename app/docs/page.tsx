import type { Metadata } from "next";
import Link from "next/link";
import { Network } from "lucide-react";

export const metadata: Metadata = {
  title: "Documentation | RepoLens AI",
  description: "Configure RepoLens AI and learn how deterministic repository intelligence and Gemini analysis work.",
};

export default function DocsPage() {
  return (
    <main className="legal-page">
      <header className="simple-header">
        <Link className="brand" href="/">
          <span className="brand-mark"><Network size={17} /></span>
          <span>REPOLENS<span className="brand-ai"> / AI</span></span>
        </Link>
        <Link href="/">Back to analyzer</Link>
      </header>
      <article className="prose-wrap">
        <div className="eyebrow"><span className="eyebrow-line" /> REFERENCE</div>
        <h1>Documentation</h1>
        <p className="updated">Deterministic repository analysis, OSV dependency verification, and grounded Gemini intelligence.</p>

        <section className="docs-section">
          <h2>Configure the server</h2>
          <p>
            Copy <code>.env.example</code> to <code>.env.local</code>, then set <code>GEMINI_API_KEY</code>. Optionally set <code>GITHUB_TOKEN</code> to increase GitHub REST API rate limits. You may also configure <code>GEMINI_PRIMARY_MODEL</code> (defaults to <code>gemini-4-hydrogen</code>), <code>GEMINI_FALLBACK_MODEL</code> (<code>gemini-3.8-flash</code>), <code>GEMINI_SECONDARY_FALLBACK_MODEL</code> (<code>gemini-3.5-flash-lite</code>), <code>GEMINI_TEMPERATURE</code>, <code>GEMINI_TIMEOUT_MS</code>, and <code>GEMINI_MAX_OUTPUT_TOKENS</code>.
          </p>
        </section>

        <section className="docs-section">
          <h2>Repository analysis pipeline</h2>
          <p>
            Submit any public GitHub repository URL and optionally select a branch. RepoLens resolves the branch commit SHA, fetches repository metadata, languages, releases, contributors, recent commits, separated issues and pull requests, and indexes up to 60 prioritized source and manifest files. Additional files in the repository tree are fetched lazily on demand in the File Explorer.
          </p>
        </section>

        <section className="docs-section">
          <h2>Deterministic graph & API discovery</h2>
          <p>
            Imports, TypeScript path aliases, symbols, circular dependency cycles, and HTTP endpoints (Next.js, Express/Fastify/Hono, FastAPI/Flask, Go HTTP) are extracted deterministically on the server before Gemini summarizes architectural responsibilities.
          </p>
        </section>

        <section className="docs-section">
          <h2>Dependency & security scanning</h2>
          <p>
            Package manifests are checked against the live OSV.dev vulnerability API. Static code patterns detect potential XSS sinks, SQL interpolation, weak hashes, and suspected secrets (which are immediately redacted in UI, logs, and AI prompts).
          </p>
        </section>

        <section className="docs-section">
          <h2>Grounded Q&A & PR auditing</h2>
          <p>
            Codebase Q&A uses hybrid retrieval (<code>@mentions</code>, symbol matching, keyword scoring, and dependency-neighbor boosting) to pass only relevant chunks to Gemini with strict citation validation. PR & Diff Auditor supports GitHub PR URLs, repository PRs, branch comparisons, and raw diffs with dependency-graph change impact tracing.
          </p>
        </section>

        <section className="docs-section">
          <h2>API routes</h2>
          <p>
            <code>POST /api/analyze</code> (supports NDJSON progress streaming), <code>GET /api/branches</code>, <code>POST /api/file</code>, <code>POST /api/chat</code>, <code>POST /api/audit-pr</code>, <code>POST /api/github-detail</code>, and <code>POST /api/intelligence</code>.
          </p>
        </section>
      </article>
      <footer className="prose-footer">© {new Date().getFullYear()} RepoLens AI</footer>
    </main>
  );
}
