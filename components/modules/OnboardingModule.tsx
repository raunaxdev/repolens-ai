"use client";

import { useState } from "react";
import { Compass, Download, Loader2, Sparkles } from "lucide-react";
import { downloadTextFile } from "@/lib/export";
import type { RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis;
  onOpenFile: (path: string) => void;
};

type OnboardingGuide = {
  introduction: string;
  techStackOverview: string;
  prerequisites: string[];
  installationSteps: string[];
  environmentVariables: Array<{ name: string; purpose: string; sourceFile: string }>;
  localDevCommands: Array<{ command: string; description: string }>;
  readingOrder: Array<{ path: string; reason: string }>;
  architecturalConcepts: string[];
  testingInstructions: string[];
  contributionNotes: string;
  starterTasks: Array<{ title: string; issueNumber?: number; guidance: string }>;
  learningRoadmap: Array<{ phase: string; focus: string; files: string[] }>;
};

export default function OnboardingModule({ analysis, onOpenFile }: Props) {
  const [level, setLevel] = useState<"Junior" | "Mid-level" | "Senior" | "Staff">("Mid-level");
  const [guide, setGuide] = useState<OnboardingGuide | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function generateGuide() {
    setBusy(true);
    setError("");
    try {
      const files = analysis.files.slice(0, 18).map((f) => ({ path: f.path, content: f.content }));
      const openIssues = analysis.issues
        .filter((i) => i.state === "open")
        .slice(0, 12)
        .map((i) => ({ number: i.number, title: i.title, labels: i.labels.map((l) => l.name) }));

      const res = await fetch("/api/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task: "onboarding",
          repository: {
            owner: analysis.repository.owner,
            name: analysis.repository.name,
            commitSha: analysis.repository.commitSha,
          },
          payload: { experienceLevel: level, files, openIssues },
        }),
      });
      const json = (await res.json()) as { result?: OnboardingGuide; error?: string };
      if (!res.ok || !json.result) throw new Error(json.error ?? "Could not generate onboarding guide.");
      setGuide(json.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Onboarding generation failed.");
    } finally {
      setBusy(false);
    }
  }

  function exportGuide() {
    if (!guide) return;
    const md = [
      `# Developer Onboarding Guide — ${analysis.repository.fullName} (${level})`,
      ``,
      guide.introduction,
      ``,
      `## Tech Stack`,
      guide.techStackOverview,
      ``,
      `## Prerequisites & Setup`,
      ...guide.prerequisites.map((p) => `- ${p}`),
      ...guide.installationSteps.map((s, i) => `${i + 1}. ${s}`),
      ``,
      `## Environment Variables`,
      ...guide.environmentVariables.map((v) => `- \`${v.name}\`: ${v.purpose} (${v.sourceFile})`),
      ``,
      `## Local Commands`,
      ...guide.localDevCommands.map((c) => `- \`${c.command}\` — ${c.description}`),
      ``,
      `## Recommended Reading Order`,
      ...guide.readingOrder.map((r, i) => `${i + 1}. \`${r.path}\` — ${r.reason}`),
      ``,
      `## Testing`,
      ...guide.testingInstructions.map((t) => `- ${t}`),
      ``,
      `## Starter Tasks`,
      ...guide.starterTasks.map((t) => `- **${t.title}**${t.issueNumber ? ` (#${t.issueNumber})` : ""}: ${t.guidance}`),
    ].join("\n");
    downloadTextFile(`${analysis.repository.name}-onboarding.md`, md);
  }

  return (
    <div className="rl-module-stack">
      <div className="rl-card rl-module-banner">
        <div>
          <span className="rl-mini-label">PERSONALIZED DEVELOPER ONBOARDING</span>
          <h3>Developer Onboarding Roadmap</h3>
          <p className="rl-muted-copy">
            Generates setup commands, environment configuration, reading order, and starter tasks grounded in real repository configs and open GitHub issues.
          </p>
        </div>
        <div className="rl-meta-line">
          <select value={level} onChange={(e) => setLevel(e.target.value as typeof level)} aria-label="Experience level">
            <option value="Junior">Junior Engineer</option>
            <option value="Mid-level">Mid-level Engineer</option>
            <option value="Senior">Senior Engineer</option>
            <option value="Staff">Staff / Architect</option>
          </select>
          <button type="button" className="rl-btn-primary-sm" onClick={() => void generateGuide()} disabled={busy}>
            {busy ? <Loader2 size={13} className="rl-spin" /> : <Sparkles size={13} />}
            Generate Guide
          </button>
          {guide && (
            <button type="button" className="rl-btn-secondary-sm" onClick={exportGuide}>
              <Download size={13} /> Export MD
            </button>
          )}
        </div>
      </div>

      {error && <div className="rl-alert-banner error">{error}</div>}

      {!guide ? (
        <div className="rl-card rl-empty-state">
          <Compass size={22} />
          <strong>Choose your experience level and generate a roadmap</strong>
          <span>RepoLens will extract real install scripts, environment variables, reading order, and starter tasks from the indexed codebase.</span>
        </div>
      ) : (
        <div className="rl-module-stack">
          <div className="rl-card">
            <h4>Repository Introduction</h4>
            <p>{guide.introduction}</p>
            <p className="rl-muted-copy" style={{ marginTop: "8px" }}>{guide.techStackOverview}</p>
          </div>

          <div className="rl-analytics-grid">
            <article className="rl-card">
              <h4>Prerequisites & Installation</h4>
              <ul className="rl-compact-list">{guide.prerequisites.map((p, i) => <li key={i}>{p}</li>)}</ul>
              <ol className="rl-compact-list" style={{ marginTop: "8px" }}>{guide.installationSteps.map((s, i) => <li key={i}>{s}</li>)}</ol>
            </article>

            <article className="rl-card">
              <h4>Local Development Commands</h4>
              <div className="rl-stack-sm">
                {guide.localDevCommands.map((c, i) => (
                  <div key={i} className="rl-cmd-row">
                    <code>{c.command}</code>
                    <span className="rl-muted-copy">{c.description}</span>
                  </div>
                ))}
              </div>
              {guide.environmentVariables.length > 0 && (
                <>
                  <h5 style={{ marginTop: "12px" }}>Environment Variables</h5>
                  <ul className="rl-compact-list">
                    {guide.environmentVariables.map((v, i) => (
                      <li key={i}><code>{v.name}</code>: {v.purpose} <small className="rl-muted-text">({v.sourceFile})</small></li>
                    ))}
                  </ul>
                </>
              )}
            </article>

            <article className="rl-card">
              <h4>Recommended Reading Order</h4>
              <div className="rl-dep-links">
                {guide.readingOrder.map((r, i) => (
                  <button key={i} type="button" onClick={() => onOpenFile(r.path)}>
                    {i + 1}. {r.path} — {r.reason}
                  </button>
                ))}
              </div>
            </article>

            <article className="rl-card">
              <h4>Learning Roadmap ({level})</h4>
              <div className="rl-stack-sm">
                {guide.learningRoadmap.map((step, i) => (
                  <div key={i} className="rl-subcard">
                    <strong>{step.phase}</strong>
                    <p>{step.focus}</p>
                    <div className="rl-chip-list">
                      {step.files.map((f) => (
                        <button key={f} type="button" className="rl-citation-btn" onClick={() => onOpenFile(f)}>{f}</button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </article>
          </div>

          <div className="rl-card">
            <h4>Starter Tasks (Grounded in Open Issues & Codebase)</h4>
            <div className="rl-summary-grid">
              {guide.starterTasks.map((t, i) => (
                <div key={i} className="rl-subcard">
                  <strong>{t.issueNumber ? `#${t.issueNumber} ` : ""}{t.title}</strong>
                  <p>{t.guidance}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
