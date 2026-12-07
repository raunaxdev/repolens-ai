import type { Metadata } from "next";
import Link from "next/link";
import { Network } from "lucide-react";

export const metadata: Metadata = {
  title: "Documentation | RepoLens AI",
  description: "Configure RepoLens AI and learn how repository analysis, Q&A, and pull request review work.",
};

export default function DocsPage() {
  return <main className="docs-page">
    <header className="simple-header"><Link className="brand" href="/"><span className="brand-mark"><Network size={17} /></span><span>REPOLENS<span className="brand-ai"> / AI</span></span></Link><Link href="/">Back to analyzer</Link></header>
    <article className="prose-wrap">
      <div className="eyebrow"><span className="eyebrow-line" /> REFERENCE</div>
      <h1>Documentation</h1>
      <p className="updated">Repository analysis, grounded questions, and change review.</p>
      <section className="docs-section"><h2>Configure the server</h2><p>Copy <code>.env.example</code> to <code>.env.local</code>, then set <code>GEMINI_API_KEY</code>. Set <code>GITHUB_TOKEN</code> to a fine-grained token with public repository read access to increase GitHub API rate limits. These values are read only by server route handlers. Restart the Next.js server after configuration.</p></section>
      <section className="docs-section"><h2>Analyze a repository</h2><p>Submit a public repository URL in the form <code>https://github.com/owner/repository</code>. RepoLens fetches metadata, the recursive file tree, the latest commit date, and up to 25 relevant source and configuration files. The dependency view only includes imports that resolve to files in the ingested set; external packages and files outside that set are not represented.</p></section>
      <section className="docs-section"><h2>Ask the codebase</h2><p>Questions are ranked against indexed file paths and contents. Up to six relevant files are sent with your question to Gemini. Answers are instructed to use only that context and cite exact paths. Inspect a citation to see the file content fetched for this analysis.</p></section>
      <section className="docs-section"><h2>Audit a change</h2><p>Paste a public GitHub pull request URL or a raw git diff. The auditor requests the GitHub diff on the server and returns a risk score, breaking change findings, security findings, and actionable fixes based on the submitted diff. Always verify findings and review the full change independently.</p></section>
      <section className="docs-section"><h2>Gemini model routing</h2><p>Repository analysis, codebase Q&amp;A, and PR reviews use <code>gemini-3.8-flash</code> as the primary model and retry with <code>gemini-3.5-flash-lite</code> if that model request fails. Both models receive the same structured JSON output schema for each workflow.</p></section>
      <section className="docs-section"><h2>Data handling</h2><p>RepoLens does not persist analyzed source files. Repository content and prompts are sent to GitHub and Gemini as needed to provide the requested functionality. Read the <a href="/privacy">Privacy Policy</a> and <a href="/terms">Terms of Use</a>.</p></section>
      <section className="docs-section"><h2>API routes</h2><p><code>POST /api/analyze</code> accepts a JSON body containing a repository <code>url</code>. <code>POST /api/chat</code> accepts a question and the client-held analyzed file context. <code>POST /api/audit-pr</code> accepts an <code>input</code> string containing a PR URL or git diff. Invalid input and provider failures return a JSON <code>error</code> with an appropriate HTTP status.</p></section>
    </article>
    <footer className="prose-footer">© {new Date().getFullYear()} RepoLens AI</footer>
  </main>;
}
