import type { Metadata } from "next";
import Link from "next/link";
import { Network } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy Policy | RepoLens AI",
  description: "How RepoLens AI handles repository URLs, source files, and analysis requests.",
};

export default function PrivacyPage() {
  return <main className="legal-page">
    <header className="simple-header"><Link className="brand" href="/"><span className="brand-mark"><Network size={17} /></span><span>REPOLENS<span className="brand-ai"> / AI</span></span></Link><Link href="/">Back to analyzer</Link></header>
    <article className="prose-wrap">
      <div className="eyebrow"><span className="eyebrow-line" /> POLICIES</div>
      <h1>Privacy policy</h1>
      <p className="updated">Last updated: December 7, 2026</p>
      <p>RepoLens analyzes public GitHub repositories and pull request diffs at your request. This page describes what the application processes when you use it.</p>
      <h2>Information processed</h2>
      <p>When you analyze a repository, RepoLens sends the repository URL to GitHub and retrieves public repository metadata and a limited set of source and configuration files. For repository questions and AI summaries, selected file contents are sent to the configured Google Gemini API. For a pull request review, the supplied diff or public pull request diff is sent to Gemini.</p>
      <h2>Retention</h2>
      <p>The application does not write repository contents or questions to a database. The analyzed files remain in your browser session and are sent to the application server when you ask a question. Hosting providers, GitHub, and Google may process request data under their own retention and privacy policies.</p>
      <h2>Credentials</h2>
      <p>GitHub and Gemini credentials are configured by the operator on the server. They are not sent to the browser. Do not paste credentials, private source code, or other sensitive material into the analyzer.</p>
      <h2>Third-party services</h2>
      <p>GitHub provides repository data and Google Gemini provides model-based analysis. Your use of those integrations is also subject to the applicable provider terms and privacy policies.</p>
      <h2>Contact</h2>
      <p>For questions about this policy, contact the operator of the RepoLens deployment you are using.</p>
    </article>
    <footer className="prose-footer">© {new Date().getFullYear()} RepoLens AI</footer>
  </main>;
}
