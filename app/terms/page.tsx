import type { Metadata } from "next";
import Link from "next/link";
import { Network } from "lucide-react";

export const metadata: Metadata = {
  title: "Terms of Use | RepoLens AI",
  description: "Terms for using RepoLens AI repository analysis and pull request review.",
};

export default function TermsPage() {
  return <main className="legal-page">
    <header className="simple-header"><Link className="brand" href="/"><span className="brand-mark"><Network size={17} /></span><span>REPOLENS<span className="brand-ai"> / AI</span></span></Link><Link href="/">Back to analyzer</Link></header>
    <article className="prose-wrap">
      <div className="eyebrow"><span className="eyebrow-line" /> POLICIES</div>
      <h1>Terms of use</h1>
      <p className="updated">Last updated: December 7, 2026</p>
      <p>By using RepoLens, you agree to these terms. If you do not agree, do not use the application.</p>
      <h2>Service scope</h2>
      <p>RepoLens provides automated analysis of public GitHub repository contents, dependency relationships, repository questions, and pull request diffs. The service is provided for engineering assistance and is not a substitute for human code review, security assessment, or testing.</p>
      <h2>Your responsibilities</h2>
      <ul><li>Submit only public repositories and content you are authorized to analyze.</li><li>Do not submit secrets, credentials, personal information, or unlawful content.</li><li>Review generated findings independently before making engineering or security decisions.</li><li>Use the service in compliance with GitHub, Google, and applicable laws and service terms.</li></ul>
      <h2>Automated output</h2>
      <p>Model-generated explanations and findings may be incomplete or incorrect. RepoLens does not guarantee that it will detect every dependency, breaking change, or security issue, and it does not guarantee that a reported issue is exploitable.</p>
      <h2>Availability and limitations</h2>
      <p>Access may be affected by third-party service availability, API rate limits, repository size, and operator configuration. The application is provided without warranties to the extent permitted by law.</p>
      <h2>Changes</h2>
      <p>These terms may be updated as the application changes. Continued use after an update means you accept the revised terms.</p>
    </article>
    <footer className="prose-footer">© {new Date().getFullYear()} RepoLens AI</footer>
  </main>;
}
