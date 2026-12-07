import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, Network } from "lucide-react";

export const metadata: Metadata = {
  title: "Page Not Found | RepoLens AI",
  description: "The requested RepoLens AI page could not be found.",
};

export default function NotFound() {
  return <main className="legal-page">
    <header className="simple-header"><Link className="brand" href="/"><span className="brand-mark"><Network size={17} /></span><span>REPOLENS<span className="brand-ai"> / AI</span></span></Link><span>404 / NOT FOUND</span></header>
    <section className="prose-wrap not-found-content">
      <div className="eyebrow"><span className="eyebrow-line" /> ROUTE NOT FOUND</div>
      <h1>This path does not exist.</h1>
      <p>The page may have moved, or the URL may be incorrect.</p>
      <Link href="/" className="button button-primary"><ArrowLeft size={15} /> Return to analyzer</Link>
    </section>
  </main>;
}
