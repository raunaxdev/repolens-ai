"use client";

import { useMemo, useState } from "react";
import { GitMerge, Loader2, Sparkles } from "lucide-react";
import type { RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis;
  onOpenFile: (path: string) => void;
};

type ImpactAiResult = {
  summary: string;
  runtimeRisks: string[];
  breakingChangePotential: "Low" | "Medium" | "High";
  recommendedTests: string[];
  migrationNotes: string[];
  confidence: string;
};

export default function ImpactAnalysisModule({ analysis, onOpenFile }: Props) {
  const [targetPath, setTargetPath] = useState(analysis.files[0]?.path ?? "");
  const [aiResult, setAiResult] = useState<ImpactAiResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const trace = useMemo(() => {
    if (!targetPath) return { directlyAffected: [], indirectlyAffected: [], impactedEndpoints: [], relatedTests: [] };
    const reverseDeps = new Map<string, string[]>();
    for (const e of analysis.edges) {
      if (!reverseDeps.has(e.target)) reverseDeps.set(e.target, []);
      reverseDeps.get(e.target)!.push(e.source);
    }

    const direct = new Set<string>(reverseDeps.get(targetPath) ?? []);
    const indirect = new Set<string>();
    const queue = [...direct];
    let steps = 0;
    while (queue.length > 0 && steps < 100) {
      steps++;
      const curr = queue.shift()!;
      for (const next of reverseDeps.get(curr) ?? []) {
        if (next !== targetPath && !direct.has(next) && !indirect.has(next)) {
          indirect.add(next);
          queue.push(next);
        }
      }
    }

    const allAffected = new Set([targetPath, ...direct, ...indirect]);
    const impactedEndpoints = analysis.apiEndpoints
      .filter((ep) => allAffected.has(ep.handlerFile) || ep.connectedServices.some((s) => allAffected.has(s)))
      .map((ep) => `${ep.method} ${ep.path} (${ep.handlerFile})`);

    const relatedTests = analysis.testing.testFiles
      .filter((t) => {
        if (allAffected.has(t.path)) return true;
        const stem = (targetPath.split("/").pop() ?? "").replace(/\.[^.]+$/, "").toLowerCase();
        return stem.length > 2 && t.path.toLowerCase().includes(stem);
      })
      .map((t) => t.path);

    return {
      directlyAffected: [...direct],
      indirectlyAffected: [...indirect],
      impactedEndpoints,
      relatedTests,
    };
  }, [analysis, targetPath]);

  async function runGeminiImpact() {
    if (!targetPath) return;
    setBusy(true);
    setError("");
    try {
      const targetFile = analysis.files.find((f) => f.path === targetPath);
      const res = await fetch("/api/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task: "impact-analysis",
          repository: {
            owner: analysis.repository.owner,
            name: analysis.repository.name,
            commitSha: analysis.repository.commitSha,
          },
          payload: {
            targetPath,
            directlyAffected: trace.directlyAffected,
            indirectlyAffected: trace.indirectlyAffected,
            impactedEndpoints: trace.impactedEndpoints,
            relatedTests: trace.relatedTests,
            targetContent: targetFile?.content,
          },
        }),
      });
      const json = (await res.json()) as { result?: ImpactAiResult; error?: string };
      if (!res.ok || !json.result) throw new Error(json.error ?? "Impact analysis failed.");
      setAiResult(json.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not run impact analysis.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rl-module-stack">
      <div className="rl-card rl-module-banner">
        <div>
          <span className="rl-mini-label">DETERMINISTIC + AI CHANGE IMPACT</span>
          <h3>Change Impact Analysis</h3>
          <p className="rl-muted-copy">
            Select a file to trace verified static dependents, downstream modules, impacted API routes, and related test suites.
          </p>
        </div>
        <div className="rl-meta-line">
          <select value={targetPath} onChange={(e) => { setTargetPath(e.target.value); setAiResult(null); }}>
            {analysis.files.map((f) => (
              <option key={f.path} value={f.path}>{f.path}</option>
            ))}
          </select>
          <button type="button" className="rl-btn-primary-sm" onClick={() => void runGeminiImpact()} disabled={busy || !targetPath}>
            {busy ? <Loader2 size={13} className="rl-spin" /> : <Sparkles size={13} />}
            Assess Runtime Impact
          </button>
        </div>
      </div>

      <div className="rl-metrics-grid">
        <article className="rl-metric-card"><span>Direct Dependents (Static)</span><strong>{trace.directlyAffected.length}</strong></article>
        <article className="rl-metric-card"><span>Indirect Dependents (Static)</span><strong>{trace.indirectlyAffected.length}</strong></article>
        <article className="rl-metric-card"><span>Impacted Endpoints</span><strong>{trace.impactedEndpoints.length}</strong></article>
        <article className="rl-metric-card"><span>Related Tests</span><strong>{trace.relatedTests.length}</strong></article>
      </div>

      {error && <div className="rl-alert-banner error">{error}</div>}

      {aiResult && (
        <div className="rl-card rl-ai-summary-card">
          <div className="rl-card-head">
            <h4>Gemini Runtime & Breaking-Change Assessment</h4>
            <div className="rl-meta-line">
              <span className={`rl-badge ${aiResult.breakingChangePotential === "High" ? "danger" : aiResult.breakingChangePotential === "Medium" ? "warn" : "ok"}`}>
                Breaking Potential: {aiResult.breakingChangePotential}
              </span>
              <span className="rl-badge">Confidence: {aiResult.confidence}</span>
            </div>
          </div>
          <p>{aiResult.summary}</p>
          <div className="rl-summary-grid">
            <div className="rl-subcard">
              <h5>Possible Runtime Effects (Inferred)</h5>
              <ul className="rl-compact-list">{aiResult.runtimeRisks.map((r, i) => <li key={i}>{r}</li>)}</ul>
            </div>
            <div className="rl-subcard">
              <h5>Recommended Regression Tests</h5>
              <ul className="rl-compact-list">{aiResult.recommendedTests.map((t, i) => <li key={i}>{t}</li>)}</ul>
            </div>
          </div>
        </div>
      )}

      <div className="rl-analytics-grid">
        <article className="rl-card">
          <h4><GitMerge size={14} /> Directly Affected Files ({trace.directlyAffected.length})</h4>
          {trace.directlyAffected.length ? (
            <div className="rl-dep-links">
              {trace.directlyAffected.map((p) => (
                <button key={p} type="button" onClick={() => onOpenFile(p)}>{p}</button>
              ))}
            </div>
          ) : (
            <div className="rl-empty-mini">No indexed files directly import this module.</div>
          )}
        </article>

        <article className="rl-card">
          <h4>Indirectly Affected Downstream ({trace.indirectlyAffected.length})</h4>
          {trace.indirectlyAffected.length ? (
            <div className="rl-dep-links">
              {trace.indirectlyAffected.map((p) => (
                <button key={p} type="button" onClick={() => onOpenFile(p)}>{p}</button>
              ))}
            </div>
          ) : (
            <div className="rl-empty-mini">No transitive downstream dependents found in indexed graph.</div>
          )}
        </article>

        <article className="rl-card">
          <h4>Impacted API Endpoints ({trace.impactedEndpoints.length})</h4>
          {trace.impactedEndpoints.length ? (
            <ul className="rl-compact-list">{trace.impactedEndpoints.map((e, i) => <li key={i}><code>{e}</code></li>)}</ul>
          ) : (
            <div className="rl-empty-mini">No discovered API endpoints depend on this file.</div>
          )}
        </article>

        <article className="rl-card">
          <h4>Related Tests ({trace.relatedTests.length})</h4>
          {trace.relatedTests.length ? (
            <div className="rl-dep-links">
              {trace.relatedTests.map((t) => (
                <button key={t} type="button" onClick={() => onOpenFile(t)}>{t}</button>
              ))}
            </div>
          ) : (
            <div className="rl-empty-mini">No matching test files detected.</div>
          )}
        </article>
      </div>
    </div>
  );
}
