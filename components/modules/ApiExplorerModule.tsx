"use client";

import { useState } from "react";
import { ArrowRight, Globe, Loader2, Lock, ShieldQuestion, Sparkles } from "lucide-react";
import MarkdownView from "@/components/MarkdownView";
import type { ApiEndpoint, RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis;
  onOpenFile: (path: string) => void;
};

export default function ApiExplorerModule({ analysis, onOpenFile }: Props) {
  const [selectedId, setSelectedId] = useState<string>(analysis.apiEndpoints[0]?.id ?? "");
  const [explanations, setExplanations] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const activeEndpoint: ApiEndpoint | null =
    analysis.apiEndpoints.find((ep) => ep.id === selectedId) ?? analysis.apiEndpoints[0] ?? null;

  async function explainEndpoint(ep: ApiEndpoint) {
    setBusy(true);
    setError("");
    try {
      const relevantPaths = new Set([ep.handlerFile, ...ep.middleware, ...ep.connectedServices, ...ep.databaseInteractions]);
      const files = analysis.files
        .filter((f) => relevantPaths.has(f.path))
        .map((f) => ({ path: f.path, content: f.content }));

      const res = await fetch("/api/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task: "explain-endpoint",
          repository: {
            owner: analysis.repository.owner,
            name: analysis.repository.name,
            commitSha: analysis.repository.commitSha,
          },
          payload: {
            endpoint: {
              method: ep.method,
              path: ep.path,
              handlerFile: ep.handlerFile,
              framework: ep.framework,
            },
            files,
          },
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        result?: {
          behaviorSummary: string;
          requestLifecycle: string[];
          authAndValidationNotes: string;
          failureModes: string[];
        };
      };
      if (!res.ok || !json.result) throw new Error(json.error ?? "Explanation failed.");
      const r = json.result;
      setExplanations((prev) => ({
        ...prev,
        [ep.id]: [
          `**Behavior:** ${r.behaviorSummary}`,
          `**Request Lifecycle:**\n${r.requestLifecycle.map((s, i) => `${i + 1}. ${s}`).join("\n")}`,
          `**Auth & Validation:** ${r.authAndValidationNotes}`,
          `**Failure Modes:**\n${r.failureModes.map((f) => `- ${f}`).join("\n")}`,
        ].join("\n\n"),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not explain endpoint.");
    } finally {
      setBusy(false);
    }
  }

  if (analysis.apiEndpoints.length === 0) {
    return (
      <div className="rl-card rl-empty-state">
        <Globe size={22} />
        <strong>No HTTP API routes statically detected</strong>
        <span>
          This repository may be a library, CLI, frontend-only app, or use dynamic route registration outside Next.js, Express/Fastify/Hono, FastAPI/Flask, or Go HTTP conventions. RepoLens does not execute unknown repository code to probe routes.
        </span>
      </div>
    );
  }

  return (
    <div className="rl-split-two">
      {/* Left: Discovered Endpoints */}
      <aside className="rl-card rl-list-pane">
        <div className="rl-panel-subhead">
          <span>DISCOVERED ENDPOINTS ({analysis.apiEndpoints.length})</span>
        </div>
        <div className="rl-endpoint-list">
          {analysis.apiEndpoints.map((ep) => (
            <button
              key={ep.id}
              type="button"
              className={`rl-endpoint-item ${activeEndpoint?.id === ep.id ? "is-active" : ""}`}
              onClick={() => setSelectedId(ep.id)}
            >
              <span className={`rl-http-method method-${ep.method.toLowerCase()}`}>{ep.method}</span>
              <div className="rl-endpoint-meta">
                <code>{ep.path}</code>
                <small>{ep.handlerFile}:{ep.startLine}</small>
              </div>
            </button>
          ))}
        </div>
      </aside>

      {/* Right: Request Flow & Details */}
      <div className="rl-detail-pane">
        {activeEndpoint && (
          <>
            <div className="rl-card">
              <div className="rl-card-head">
                <div className="rl-meta-line">
                  <span className={`rl-http-method method-${activeEndpoint.method.toLowerCase()}`}>{activeEndpoint.method}</span>
                  <code className="rl-endpoint-title">{activeEndpoint.path}</code>
                </div>
                <button
                  type="button"
                  className="rl-btn-primary-sm"
                  disabled={busy}
                  onClick={() => void explainEndpoint(activeEndpoint)}
                >
                  {busy ? <Loader2 size={13} className="rl-spin" /> : <Sparkles size={13} />}
                  Explain API Behavior
                </button>
              </div>

              <div className="rl-meta-line" style={{ marginTop: "10px" }}>
                <span className="rl-badge">{activeEndpoint.framework}</span>
                <span className="rl-badge">
                  {activeEndpoint.authRequired === "detected" ? <Lock size={11} /> : <ShieldQuestion size={11} />}
                  Auth: {activeEndpoint.authRequired}
                </span>
                {activeEndpoint.validationSchema && <span className="rl-badge accent">{activeEndpoint.validationSchema}</span>}
                {activeEndpoint.responseHint && <span className="rl-badge">Response: {activeEndpoint.responseHint}</span>}
              </div>

              {/* Interactive Request Flow Visualization */}
              <div className="rl-flow-box">
                <span className="rl-mini-label">STATICALLY TRACED REQUEST FLOW</span>
                <div className="rl-flow-chain">
                  {activeEndpoint.flowSteps.map((step, idx) => (
                    <div key={`${step.stage}-${idx}`} className="rl-flow-step-wrap">
                      <button
                        type="button"
                        className={`rl-flow-node ${step.file ? "clickable" : ""}`}
                        onClick={() => step.file && onOpenFile(step.file)}
                        disabled={!step.file}
                      >
                        <small>{step.stage}</small>
                        <strong>{step.label}</strong>
                      </button>
                      {idx < activeEndpoint.flowSteps.length - 1 && <ArrowRight size={14} className="rl-flow-arrow" />}
                    </div>
                  ))}
                </div>
              </div>

              <div className="rl-summary-grid" style={{ marginTop: "14px" }}>
                <div className="rl-subcard">
                  <h4>Handler & Parameters</h4>
                  <button type="button" className="rl-link-btn" onClick={() => onOpenFile(activeEndpoint.handlerFile)}>
                    {activeEndpoint.handlerFile} (L{activeEndpoint.startLine}-{activeEndpoint.endLine})
                  </button>
                  <div className="rl-chip-list" style={{ marginTop: "8px" }}>
                    {activeEndpoint.params.length ? (
                      activeEndpoint.params.map((p) => (
                        <span key={p} className="rl-badge">{p}</span>
                      ))
                    ) : (
                      <span className="rl-muted-text">No explicit path/query params detected</span>
                    )}
                  </div>
                </div>
                <div className="rl-subcard">
                  <h4>Connected Services, DB & Tests</h4>
                  <div className="rl-dep-links">
                    {activeEndpoint.connectedServices.map((s) => (
                      <button key={s} type="button" onClick={() => onOpenFile(s)}>Service: {s}</button>
                    ))}
                    {activeEndpoint.databaseInteractions.map((d) => (
                      <span key={d} className="rl-muted-text">DB: {d}</span>
                    ))}
                    {activeEndpoint.relatedTests.map((t) => (
                      <button key={t} type="button" onClick={() => onOpenFile(t)}>Test: {t}</button>
                    ))}
                    {!activeEndpoint.connectedServices.length && !activeEndpoint.databaseInteractions.length && !activeEndpoint.relatedTests.length && (
                      <span className="rl-muted-text">No downstream service or test links detected in indexed files.</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {error && <div className="rl-alert-banner error">{error}</div>}
            {explanations[activeEndpoint.id] && (
              <div className="rl-card">
                <MarkdownView content={explanations[activeEndpoint.id]} />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
