"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  FileCode2,
  Loader2,
  MessageSquarePlus,
  Search,
  Sparkles,
} from "lucide-react";
import CodeViewer from "@/components/CodeViewer";
import MarkdownView from "@/components/MarkdownView";
import type { ChatMessage, ChatResponse, RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis;
  initialScopePath?: string | null;
  initialSnippet?: string;
  initialQuestion?: string;
};

type ConversationThread = {
  id: string;
  title: string;
  messages: ChatMessage[];
};

const DEFAULT_SUGGESTED = [
  "How does this repository work?",
  "Where should I start reading the code?",
  "How is authentication or access control handled?",
  "What happens when an API request is received?",
  "Where is the core business logic located?",
  "How do I run and test the project locally?",
];

export default function CodebaseQAModule({
  analysis,
  initialScopePath,
  initialSnippet,
  initialQuestion,
}: Props) {
  const [threads, setThreads] = useState<ConversationThread[]>([
    { id: "thread-1", title: "Session 1", messages: [] },
  ]);
  const [activeThreadId, setActiveThreadId] = useState("thread-1");
  const [scopeKind, setScopeKind] = useState<"repository" | "module" | "file">("repository");
  const [scopeTarget, setScopeTarget] = useState("");
  const [question, setQuestion] = useState(initialQuestion ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [previewFile, setPreviewFile] = useState<{ path: string; startLine?: number; endLine?: number } | null>(null);

  useEffect(() => {
    if (initialScopePath) {
      setScopeKind("file");
      setScopeTarget(initialScopePath);
      setPreviewFile({ path: initialScopePath });
      if (!question) {
        setQuestion(`Explain how @${initialScopePath.split("/").pop()} works and how other modules interact with it.`);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialScopePath]);

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? threads[0];
  const suggestions = analysis.suggestedQuestions.length > 0 ? analysis.suggestedQuestions : DEFAULT_SUGGESTED;

  const lastAssistantMsg = [...activeThread.messages].reverse().find((m) => m.role === "assistant");
  const retrievedList = lastAssistantMsg?.retrievedFiles ?? [];
  const activePreviewPath = previewFile?.path ?? retrievedList[0]?.path ?? analysis.files[0]?.path ?? null;
  const activeFileObj = analysis.files.find((f) => f.path === activePreviewPath) ?? null;

  function newConversation() {
    const id = `thread-${threads.length + 1}-${Date.now().toString().slice(-4)}`;
    setThreads((prev) => [{ id, title: `Session ${prev.length + 1}`, messages: [] }, ...prev]);
    setActiveThreadId(id);
    setError("");
  }

  function appendMention(token: string) {
    setQuestion((prev) => (prev ? `${prev} @${token}` : `@${token} `));
  }

  async function submitQuestion(e?: FormEvent, overrideText?: string) {
    e?.preventDefault();
    const text = (overrideText ?? question).trim();
    if (!text || busy) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
      timestamp: new Date().toISOString(),
    };

    const currentHistory = activeThread.messages.map((m) => ({ role: m.role, content: m.content }));
    setThreads((prev) =>
      prev.map((t) =>
        t.id === activeThread.id
          ? {
              ...t,
              title: t.messages.length === 0 ? text.slice(0, 36) : t.title,
              messages: [...t.messages, userMsg],
            }
          : t,
      ),
    );
    setQuestion("");
    setBusy(true);
    setError("");

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: text,
          repository: {
            owner: analysis.repository.owner,
            name: analysis.repository.name,
            commitSha: analysis.repository.commitSha,
            defaultBranch: analysis.repository.selectedBranch,
          },
          scope: {
            kind: scopeKind,
            target: scopeTarget || undefined,
            snippet: initialSnippet || undefined,
          },
          history: currentHistory.slice(-8),
          files: analysis.files.map((f) => ({
            path: f.path,
            content: f.content,
            imports: f.imports,
            layer: f.layer,
            symbols: f.symbols,
          })),
        }),
      });

      const json = (await res.json()) as ChatResponse & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Question could not be answered.");

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: json.answer,
        directAnswer: json.directAnswer,
        technicalExplanation: json.technicalExplanation,
        implementationDetails: json.implementationDetails,
        uncertainty: json.uncertainty,
        suggestedNextSteps: json.suggestedNextSteps,
        citations: json.citations,
        retrievedFiles: json.retrievedFiles,
        mermaidDiagram: json.mermaidDiagram,
        timestamp: new Date().toISOString(),
      };

      setThreads((prev) =>
        prev.map((t) => (t.id === activeThread.id ? { ...t, messages: [...t.messages, assistantMsg] } : t)),
      );

      if (json.citations[0]) {
        setPreviewFile(json.citations[0]);
      } else if (json.retrievedFiles[0]) {
        setPreviewFile(json.retrievedFiles[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to get answer.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rl-qa-three-panel">
      {/* Left Panel: History, Scope, Mentions, Suggestions */}
      <aside className="rl-card rl-qa-left">
        <button type="button" className="rl-btn-primary-sm rl-full-width" onClick={newConversation}>
          <MessageSquarePlus size={14} /> New Conversation
        </button>

        <div className="rl-qa-section">
          <span className="rl-mini-label">CONVERSATIONS</span>
          <div className="rl-thread-list">
            {threads.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`rl-thread-btn ${t.id === activeThread.id ? "is-active" : ""}`}
                onClick={() => setActiveThreadId(t.id)}
              >
                {t.title}
              </button>
            ))}
          </div>
        </div>

        <div className="rl-qa-section">
          <span className="rl-mini-label">CONTEXT SCOPE</span>
          <select value={scopeKind} onChange={(e) => setScopeKind(e.target.value as "repository" | "module" | "file")}>
            <option value="repository">Entire Indexed Repository</option>
            <option value="module">Specific Folder / Module</option>
            <option value="file">Specific File</option>
          </select>
          {scopeKind === "file" && (
            <select value={scopeTarget} onChange={(e) => setScopeTarget(e.target.value)}>
              <option value="">Choose file…</option>
              {analysis.files.map((f) => (
                <option key={f.path} value={f.path}>{f.path}</option>
              ))}
            </select>
          )}
          {scopeKind === "module" && (
            <input
              value={scopeTarget}
              onChange={(e) => setScopeTarget(e.target.value)}
              placeholder="e.g. src/lib"
              className="rl-input-sm"
            />
          )}
        </div>

        <div className="rl-qa-section">
          <span className="rl-mini-label">QUICK @MENTIONS</span>
          <div className="rl-chip-list">
            {analysis.files.slice(0, 6).map((f) => {
              const base = f.path.split("/").pop() ?? f.path;
              return (
                <button key={f.path} type="button" className="rl-mention-chip" onClick={() => appendMention(base)}>
                  @{base}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rl-qa-section">
          <span className="rl-mini-label">SUGGESTED QUESTIONS</span>
          <div className="rl-suggest-list">
            {suggestions.slice(0, 6).map((q) => (
              <button key={q} type="button" onClick={() => void submitQuestion(undefined, q)} disabled={busy}>
                <span>{q}</span>
                <ArrowRight size={12} />
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* Center Panel: Conversation */}
      <section className="rl-card rl-qa-center">
        <div className="rl-qa-header">
          <div>
            <span className="rl-mini-label"><Sparkles size={12} /> SOURCE-GROUNDED ENGINEERING ASSISTANT</span>
            <h4>{analysis.repository.fullName} @ <code>{analysis.repository.commitSha.slice(0, 7)}</code></h4>
          </div>
          <span className="rl-badge">{analysis.files.length} indexed files</span>
        </div>

        <div className="rl-qa-messages">
          {activeThread.messages.length === 0 ? (
            <div className="rl-empty-state">
              <Search size={22} />
              <strong>Ask anything about this repository</strong>
              <span>
                Use <code>@filename</code> to target specific modules, or pick a repository-tailored question on the left. Every answer cites verified files and line ranges.
              </span>
            </div>
          ) : (
            activeThread.messages.map((msg) => (
              <div key={msg.id} className={`rl-msg rl-msg-${msg.role}`}>
                <div className="rl-msg-role">{msg.role === "user" ? "YOU" : "REPOLENS AI"}</div>
                {msg.role === "user" ? (
                  <p>{msg.content}</p>
                ) : (
                  <div className="rl-msg-body">
                    <MarkdownView content={msg.content} />
                    {msg.uncertainty && (
                      <div className="rl-uncertainty-note">
                        <strong>Limitations & Uncertainty:</strong> {msg.uncertainty}
                      </div>
                    )}
                    {msg.citations && msg.citations.length > 0 && (
                      <div className="rl-citations-bar">
                        <span>Citations:</span>
                        {msg.citations.map((c, idx) => (
                          <button
                            key={`${c.path}-${idx}`}
                            type="button"
                            className="rl-citation-btn"
                            onClick={() => setPreviewFile(c)}
                          >
                            <FileCode2 size={11} />
                            {c.path}
                            {c.startLine ? `:${c.startLine}${c.endLine && c.endLine !== c.startLine ? `-${c.endLine}` : ""}` : ""}
                          </button>
                        ))}
                      </div>
                    )}
                    {msg.suggestedNextSteps && msg.suggestedNextSteps.length > 0 && (
                      <div className="rl-followups">
                        {msg.suggestedNextSteps.map((step) => (
                          <button key={step} type="button" onClick={() => void submitQuestion(undefined, step)}>
                            {step}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
          {busy && (
            <div className="rl-loading-bar">
              <Loader2 size={15} className="rl-spin" /> Retrieving chunks and generating cited Gemini answer…
            </div>
          )}
          {error && <div className="rl-alert-banner error">{error}</div>}
        </div>

        <form className="rl-qa-composer" onSubmit={(e) => void submitQuestion(e)}>
          <textarea
            rows={3}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about architecture, data flow, auth, bugs… Use @filename to focus retrieval."
            disabled={busy}
          />
          <button type="submit" className="rl-btn-primary" disabled={busy || !question.trim()}>
            {busy ? "Searching…" : "Ask Gemini"} <ArrowRight size={14} />
          </button>
        </form>
      </section>

      {/* Right Panel: Retrieved Context & Line-Numbered Preview */}
      <aside className="rl-card rl-qa-right">
        <div className="rl-panel-subhead">
          <span>RETRIEVED SOURCE CONTEXT</span>
          {activeFileObj && (
            <a
              href={`${analysis.repository.url}/blob/${analysis.repository.commitSha}/${activeFileObj.path}${
                previewFile?.startLine ? `#L${previewFile.startLine}` : ""
              }`}
              target="_blank"
              rel="noreferrer"
              className="rl-link-btn"
            >
              GitHub <ArrowUpRight size={11} />
            </a>
          )}
        </div>

        {retrievedList.length > 0 && (
          <div className="rl-retrieved-tabs">
            {retrievedList.map((rf, i) => (
              <button
                key={`${rf.path}-${rf.startLine}-${i}`}
                type="button"
                className={`rl-retrieved-chip ${activePreviewPath === rf.path ? "is-active" : ""}`}
                onClick={() => setPreviewFile({ path: rf.path, startLine: rf.startLine, endLine: rf.endLine })}
              >
                {rf.path.split("/").pop()} (L{rf.startLine}-{rf.endLine})
              </button>
            ))}
          </div>
        )}

        {activeFileObj ? (
          <CodeViewer
            code={activeFileObj.content}
            language={activeFileObj.language}
            filePath={activeFileObj.path}
            highlightStart={previewFile?.startLine}
            highlightEnd={previewFile?.endLine}
            maxHeight={460}
          />
        ) : (
          <div className="rl-empty-mini">Cited source code will appear here for verification.</div>
        )}
      </aside>
    </div>
  );
}
