"use client";

import { useState } from "react";
import { Check, Copy, Download, FileText, Loader2, Sparkles } from "lucide-react";
import MarkdownView from "@/components/MarkdownView";
import { downloadTextFile } from "@/lib/export";
import type { RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis;
};

type DocResult = {
  title: string;
  markdown: string;
  referencedFiles: string[];
  limitations: string;
};

export default function DocGeneratorModule({ analysis }: Props) {
  const [docType, setDocType] = useState<"architecture" | "api-reference" | "module-guide" | "contributing">("architecture");
  const [targetModule, setTargetModule] = useState("");
  const [doc, setDoc] = useState<DocResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const modules = [...new Set(analysis.nodes.map((n) => n.moduleGroup))].sort();

  async function generateDoc() {
    setBusy(true);
    setError("");
    try {
      const targetFiles = targetModule
        ? analysis.files.filter((f) => f.path.startsWith(targetModule))
        : analysis.files;
      const files = (targetFiles.length ? targetFiles : analysis.files)
        .slice(0, 16)
        .map((f) => ({ path: f.path, content: f.content }));

      const res = await fetch("/api/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task: "documentation",
          repository: {
            owner: analysis.repository.owner,
            name: analysis.repository.name,
            commitSha: analysis.repository.commitSha,
          },
          payload: {
            docType,
            targetModule: targetModule || undefined,
            files,
          },
        }),
      });
      const json = (await res.json()) as { result?: DocResult; error?: string };
      if (!res.ok || !json.result) throw new Error(json.error ?? "Documentation generation failed.");
      setDoc(json.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate documentation.");
    } finally {
      setBusy(false);
    }
  }

  async function copyMd() {
    if (!doc) return;
    try {
      await navigator.clipboard.writeText(doc.markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  }

  return (
    <div className="rl-module-stack">
      <div className="rl-card rl-module-banner">
        <div>
          <span className="rl-mini-label">GROUNDED DOCUMENTATION GENERATOR</span>
          <h3>Generate Engineering Documentation</h3>
          <p className="rl-muted-copy">
            Produce source-grounded Architecture docs, API reference, Module guides, or Contributing docs ready to export as Markdown.
          </p>
        </div>
        <div className="rl-meta-line">
          <select value={docType} onChange={(e) => setDocType(e.target.value as typeof docType)}>
            <option value="architecture">Architecture Overview</option>
            <option value="api-reference">API Reference</option>
            <option value="module-guide">Module Deep-Dive</option>
            <option value="contributing">Contributing Guide</option>
          </select>
          <select value={targetModule} onChange={(e) => setTargetModule(e.target.value)}>
            <option value="">All modules</option>
            {modules.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
          <button type="button" className="rl-btn-primary-sm" onClick={() => void generateDoc()} disabled={busy}>
            {busy ? <Loader2 size={13} className="rl-spin" /> : <Sparkles size={13} />}
            Generate Docs
          </button>
        </div>
      </div>

      {error && <div className="rl-alert-banner error">{error}</div>}

      {doc ? (
        <div className="rl-card">
          <div className="rl-card-head">
            <div>
              <span className="rl-mini-label">GENERATED ARTIFACT</span>
              <h4>{doc.title}</h4>
            </div>
            <div className="rl-meta-line">
              <button type="button" className="rl-btn-ghost" onClick={() => void copyMd()}>
                {copied ? <Check size={13} /> : <Copy size={13} />}
                {copied ? "Copied" : "Copy Markdown"}
              </button>
              <button
                type="button"
                className="rl-btn-secondary-sm"
                onClick={() => downloadTextFile(`${analysis.repository.name}-${docType}.md`, doc.markdown)}
              >
                <Download size={13} /> Download .md
              </button>
            </div>
          </div>

          <div className="rl-doc-body" style={{ marginTop: "14px" }}>
            <MarkdownView content={doc.markdown} />
          </div>

          <div className="rl-uncertainty-note" style={{ marginTop: "14px" }}>
            <strong>Limitations:</strong> {doc.limitations}
          </div>
        </div>
      ) : (
        <div className="rl-card rl-empty-state">
          <FileText size={22} />
          <strong>Select a documentation format and click Generate Docs</strong>
          <span>Every endpoint, symbol, and setup command will be grounded in the indexed files.</span>
        </div>
      )}
    </div>
  );
}
