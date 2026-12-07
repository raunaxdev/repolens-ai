"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  FileCode2,
  Folder,
  FolderOpen,
  Loader2,
  Search,
  Sparkles,
} from "lucide-react";
import CodeViewer from "@/components/CodeViewer";
import MarkdownView from "@/components/MarkdownView";
import type { RepoFile, RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis;
  selectedPath: string | null;
  onSelectPath: (path: string) => void;
  onFileLoaded: (file: RepoFile) => void;
  onAskAboutFile: (path: string, snippet?: string) => void;
};

type TreeNode = {
  name: string;
  path: string;
  isFile: boolean;
  children: TreeNode[];
};

function buildFullTree(paths: string[]): TreeNode[] {
  const root: TreeNode = { name: "", path: "", isFile: false, children: [] };
  for (const p of paths.slice(0, 1200).sort()) {
    const parts = p.split("/");
    let curr = root;
    let accum = "";
    parts.forEach((part, idx) => {
      accum = accum ? `${accum}/${part}` : part;
      const isFile = idx === parts.length - 1;
      let existing = curr.children.find((c) => c.name === part);
      if (!existing) {
        existing = { name: part, path: accum, isFile, children: [] };
        curr.children.push(existing);
      }
      curr = existing;
    });
  }
  return root.children;
}

export default function FileExplorerModule({
  analysis,
  selectedPath,
  onSelectPath,
  onFileLoaded,
  onAskAboutFile,
}: Props) {
  const [nameQuery, setNameQuery] = useState("");
  const [contentQuery, setContentQuery] = useState("");
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(new Set(["src", "app", "lib", "components"]));
  const [loadingPath, setLoadingPath] = useState<string | null>(null);
  const [loadError, setLoadError] = useState("");
  const [selectedSnippet, setSelectedSnippet] = useState("");
  const [aiActionBusy, setAiActionBusy] = useState(false);
  const [aiReport, setAiReport] = useState<string>("");
  const [aiError, setAiError] = useState("");
  const [highlightRange, setHighlightRange] = useState<{ start: number; end: number } | undefined>(undefined);

  const blobPaths = useMemo(
    () => analysis.tree.filter((t) => t.type === "blob").map((t) => t.path),
    [analysis.tree],
  );
  const indexedMap = useMemo(() => new Map(analysis.files.map((f) => [f.path, f])), [analysis.files]);

  const filteredPaths = useMemo(() => {
    const nq = nameQuery.trim().toLowerCase();
    const cq = contentQuery.trim().toLowerCase();
    if (!nq && !cq) return blobPaths;
    return blobPaths.filter((p) => {
      if (nq && !p.toLowerCase().includes(nq)) return false;
      if (cq) {
        const f = indexedMap.get(p);
        return Boolean(f && f.content.toLowerCase().includes(cq));
      }
      return true;
    });
  }, [blobPaths, contentQuery, indexedMap, nameQuery]);

  const treeNodes = useMemo(() => buildFullTree(filteredPaths), [filteredPaths]);

  const activeFile = selectedPath ? indexedMap.get(selectedPath) ?? null : analysis.files[0] ?? null;
  const activePath = activeFile?.path ?? selectedPath;

  const incomingRefs = useMemo(
    () => (activePath ? analysis.files.filter((f) => f.imports.includes(activePath)).map((f) => f.path) : []),
    [analysis.files, activePath],
  );

  async function selectOrLoadFile(path: string) {
    setLoadError("");
    setAiReport("");
    setAiError("");
    setHighlightRange(undefined);
    onSelectPath(path);
    if (indexedMap.has(path)) return;

    setLoadingPath(path);
    try {
      const res = await fetch("/api/file", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner: analysis.repository.owner,
          repo: analysis.repository.name,
          ref: analysis.repository.commitSha,
          path,
        }),
      });
      const json = (await res.json()) as { file?: RepoFile; error?: string };
      if (!res.ok || !json.file) throw new Error(json.error ?? "Could not load file.");
      onFileLoaded(json.file);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load file from GitHub.");
    } finally {
      setLoadingPath(null);
    }
  }

  async function runFileAction(action: string) {
    if (!activeFile) return;
    setAiActionBusy(true);
    setAiError("");
    try {
      const res = await fetch("/api/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task: "explain-file",
          repository: {
            owner: analysis.repository.owner,
            name: analysis.repository.name,
            commitSha: analysis.repository.commitSha,
          },
          payload: {
            filePath: activeFile.path,
            content: activeFile.content,
            imports: activeFile.imports,
            importedBy: incomingRefs,
            action,
            selectedSnippet: action === "Explain selected code" ? selectedSnippet : undefined,
          },
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        result?: {
          purpose: string;
          responsibilities: string[];
          importantFunctions: Array<{ name: string; role: string; line?: number }>;
          dependenciesSummary: string;
          inputOutput: string;
          businessLogic: string;
          errorHandling: string;
          securityConcerns: string[];
          improvements: string[];
          confidence: string;
        };
      };
      if (!res.ok || !json.result) throw new Error(json.error ?? "Analysis failed.");
      const r = json.result;
      setAiReport(
        [
          `### ${action} (${r.confidence} confidence)`,
          `**Purpose:** ${r.purpose}`,
          `**Responsibilities:**\n${r.responsibilities.map((x) => `- ${x}`).join("\n")}`,
          `**Business Logic:** ${r.businessLogic}`,
          `**Input / Output:** ${r.inputOutput}`,
          `**Dependencies:** ${r.dependenciesSummary}`,
          `**Error Handling:** ${r.errorHandling}`,
          r.securityConcerns.length ? `**Security Concerns:**\n${r.securityConcerns.map((x) => `- ${x}`).join("\n")}` : "",
          r.improvements.length ? `**Suggested Improvements:**\n${r.improvements.map((x) => `- ${x}`).join("\n")}` : "",
        ]
          .filter(Boolean)
          .join("\n\n"),
      );
    } catch (error) {
      setAiError(error instanceof Error ? error.message : "Could not run Gemini file action.");
    } finally {
      setAiActionBusy(false);
    }
  }

  function renderTree(nodes: TreeNode[], depth = 0) {
    return nodes.map((node) => {
      if (node.isFile) {
        const indexed = indexedMap.has(node.path);
        const active = activePath === node.path;
        return (
          <button
            key={node.path}
            type="button"
            className={`rl-tree-file ${active ? "is-active" : ""}`}
            style={{ paddingLeft: `${10 + depth * 12}px` }}
            onClick={() => void selectOrLoadFile(node.path)}
          >
            <FileCode2 size={12} />
            <span>{node.name}</span>
            {!indexed && <span className="rl-lazy-dot" title="Fetched on demand" />}
          </button>
        );
      }
      const open = expandedDirs.has(node.path) || Boolean(nameQuery.trim() || contentQuery.trim());
      return (
        <div key={node.path}>
          <button
            type="button"
            className="rl-tree-folder"
            style={{ paddingLeft: `${8 + depth * 12}px` }}
            onClick={() =>
              setExpandedDirs((prev) => {
                const next = new Set(prev);
                if (next.has(node.path)) next.delete(node.path);
                else next.add(node.path);
                return next;
              })
            }
          >
            {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            {open ? <FolderOpen size={12} /> : <Folder size={12} />}
            <span>{node.name}</span>
          </button>
          {open && <div>{renderTree(node.children, depth + 1)}</div>}
        </div>
      );
    });
  }

  return (
    <div className="rl-explorer-layout">
      {/* Left: Tree & Searches */}
      <aside className="rl-card rl-explorer-sidebar">
        <div className="rl-panel-subhead">
          <span>REPOSITORY FILES</span>
          <span className="rl-muted-text">{filteredPaths.length}</span>
        </div>
        <div className="rl-filter-stack">
          <label className="rl-search-box">
            <Search size={13} />
            <input
              value={nameQuery}
              onChange={(e) => setNameQuery(e.target.value)}
              placeholder="Filter by file name…"
              aria-label="Filter by file name"
            />
          </label>
          <label className="rl-search-box">
            <Search size={13} />
            <input
              value={contentQuery}
              onChange={(e) => setContentQuery(e.target.value)}
              placeholder="Search indexed code content…"
              aria-label="Search code content"
            />
          </label>
        </div>
        <div className="rl-tree-scroll">{renderTree(treeNodes)}</div>
      </aside>

      {/* Center + Right: Viewer & Intelligence */}
      <div className="rl-explorer-main">
        {loadingPath && (
          <div className="rl-card rl-loading-bar">
            <Loader2 size={15} className="rl-spin" /> Loading <code>{loadingPath}</code> from GitHub…
          </div>
        )}
        {loadError && <div className="rl-alert-banner error">{loadError}</div>}

        {activeFile ? (
          <>
            <div className="rl-card rl-explorer-header">
              <div className="rl-breadcrumbs">
                {activeFile.path.split("/").map((seg, i, arr) => (
                  <span key={`${seg}-${i}`}>
                    {i > 0 && <ChevronRight size={12} />}
                    <span className={i === arr.length - 1 ? "rl-crumb-last" : ""}>{seg}</span>
                  </span>
                ))}
              </div>
              <div className="rl-meta-line">
                <span className="rl-badge">{activeFile.language}</span>
                <span className="rl-badge">{activeFile.layer}</span>
                <span className="rl-badge">{(activeFile.sizeBytes / 1024).toFixed(1)} KB</span>
                {activeFile.truncated && <span className="rl-badge warn">Truncated preview</span>}
              </div>
            </div>

            <div className="rl-action-toolbar">
              {[
                "Explain this file",
                ...(selectedSnippet ? ["Explain selected code"] : []),
                "Detect potential bugs",
                "Trace execution flow",
                "Generate documentation",
                "Suggest improvements",
              ].map((action) => (
                <button
                  key={action}
                  type="button"
                  className="rl-btn-secondary-sm"
                  disabled={aiActionBusy}
                  onClick={() => void runFileAction(action)}
                >
                  <Sparkles size={12} /> {action}
                </button>
              ))}
              <button
                type="button"
                className="rl-btn-primary-sm"
                onClick={() => onAskAboutFile(activeFile.path, selectedSnippet || undefined)}
              >
                Ask in Codebase Q&A
              </button>
            </div>

            {aiActionBusy && <div className="rl-skeleton-box">Running Gemini file intelligence…</div>}
            {aiError && <div className="rl-alert-banner error">{aiError}</div>}
            {aiReport && (
              <div className="rl-card rl-ai-report">
                <MarkdownView content={aiReport} />
              </div>
            )}

            <CodeViewer
              code={activeFile.content}
              language={activeFile.language}
              filePath={activeFile.path}
              highlightStart={highlightRange?.start}
              highlightEnd={highlightRange?.end}
              githubUrl={`${analysis.repository.url}/blob/${analysis.repository.commitSha}/${activeFile.path}`}
              onSelectSnippet={setSelectedSnippet}
            />

            <div className="rl-explorer-meta-grid">
              <div className="rl-card">
                <h4>Symbols ({activeFile.symbols.length})</h4>
                {activeFile.symbols.length ? (
                  <div className="rl-chip-list">
                    {activeFile.symbols.map((s) => (
                      <button
                        key={`${s.name}-${s.startLine}`}
                        type="button"
                        className="rl-symbol-chip clickable"
                        onClick={() => setHighlightRange({ start: s.startLine, end: s.endLine })}
                      >
                        {s.kind} <b>{s.name}</b> L{s.startLine}-{s.endLine}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="rl-muted-text">No symbols extracted.</p>
                )}
              </div>

              <div className="rl-card">
                <h4>References</h4>
                <div className="rl-ref-columns">
                  <div>
                    <span className="rl-mini-label">Outgoing ({activeFile.imports.length})</span>
                    {activeFile.imports.length ? (
                      <div className="rl-dep-links">
                        {activeFile.imports.map((p) => (
                          <button key={p} type="button" onClick={() => void selectOrLoadFile(p)}>
                            <ArrowUpRight size={12} /> {p}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="rl-muted-text">None</p>
                    )}
                  </div>
                  <div>
                    <span className="rl-mini-label">Incoming ({incomingRefs.length})</span>
                    {incomingRefs.length ? (
                      <div className="rl-dep-links">
                        {incomingRefs.map((p) => (
                          <button key={p} type="button" onClick={() => void selectOrLoadFile(p)}>
                            <ArrowDownLeft size={12} /> {p}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="rl-muted-text">None</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="rl-card rl-empty-state">Select a file from the repository tree to inspect its source.</div>
        )}
      </div>
    </div>
  );
}
