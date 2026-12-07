import type { Metadata } from "next";
import Link from "next/link";
import { Network } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy Policy | RepoLens AI",
  description: "How RepoLens AI handles repository URLs, source files, OSV queries, and Gemini requests.",
};

export default function PrivacyPage() {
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
        <div className="eyebrow"><span className="eyebrow-line" /> POLICIES</div>
        <h1>Privacy policy</h1>
        <p className="updated">Last updated: December 7, 2026</p>
        <p>RepoLens analyzes public GitHub repositories and pull request diffs at your request. This page describes what the application processes when you use it.</p>
        <h2>Information processed</h2>
        <p>When you analyze a repository, RepoLens queries GitHub for public metadata and bounded source/manifest files, queries OSV.dev with parsed package names and versions to check public advisories, and sends retrieved code excerpts and prompts to the configured Google Gemini API (with <code>store: false</code>).</p>
        <h2>Retention & redaction</h2>
        <p>The application does not write repository contents, questions, or reports to a database. Suspected secret patterns are automatically redacted before rendering or model transmission. Analyzed context remains in your browser session.</p>
        <h2>Credentials</h2>
        <p>GitHub and Gemini credentials are configured strictly on the server. They are never exposed to the browser.</p>
      </article>
      <footer className="prose-footer">© {new Date().getFullYear()} RepoLens AI</footer>
    </main>
  );
}
