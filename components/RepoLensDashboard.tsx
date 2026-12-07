"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Menu, Moon, Network, Shield, Sun, X } from "lucide-react";
import LandingPage from "@/components/LandingPage";
import WorkspaceConsole, { type ConsoleTab } from "@/components/WorkspaceConsole";
import { normalizeGitHubRepoUrl, parseGitHubRepoUrl } from "@/lib/validation";
import type {
  AnalysisProgressEvent,
  AnalysisStageId,
  RepoFile,
  RepositoryAnalysis,
  RepositoryMetadata,
} from "@/types/repo";

type LiveProgress = {
  currentStage: AnalysisStageId;
  stageLabel: string;
  completedStages: AnalysisStageId[];
  filesIndexed: number;
  skippedFiles: number;
  failedOperations: string[];
  partialMeta: Partial<RepositoryMetadata> | null;
};

export default function RepoLensDashboard() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [repoUrl, setRepoUrl] = useState("");
  const [selectedBranch, setSelectedBranch] = useState("");
  const [analysis, setAnalysis] = useState<RepositoryAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState("");
  const [liveProgress, setLiveProgress] = useState<LiveProgress | null>(null);
  const [viewMode, setViewMode] = useState<"landing" | "workspace">("landing");
  const [activeTab, setActiveTab] = useState<ConsoleTab>("overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem("repolens-theme");
    if (saved === "light" || saved === "dark") {
      setTheme(saved);
      document.documentElement.setAttribute("data-theme", saved);
    } else {
      document.documentElement.setAttribute("data-theme", "dark");
    }
  }, []);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    window.localStorage.setItem("repolens-theme", next);
  }

  function cancelAnalysis() {
    abortRef.current?.abort();
    abortRef.current = null;
    setAnalyzing(false);
    setLiveProgress(null);
  }

  async function startAnalysis(overrideUrl?: string, overrideBranch?: string, destinationTab?: string) {
    const cleanUrl = normalizeGitHubRepoUrl(overrideUrl ?? repoUrl);
    if (!parseGitHubRepoUrl(cleanUrl)) {
      setAnalyzeError("Enter a valid public GitHub repository URL, e.g. https://github.com/owner/repository.");
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRepoUrl(cleanUrl);
    setAnalyzing(true);
    setAnalyzeError("");
    setLiveProgress({
      currentStage: "connecting",
      stageLabel: "Connecting to GitHub API",
      completedStages: [],
      filesIndexed: 0,
      skippedFiles: 0,
      failedOperations: [],
      partialMeta: null,
    });

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/x-ndjson",
        },
        signal: controller.signal,
        body: JSON.stringify({
          url: cleanUrl,
          branch: overrideBranch || undefined,
          stream: true,
        }),
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error ?? `Analysis request failed with status ${response.status}.`);
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error("Streaming response unavailable.");
      }

      const decoder = new TextDecoder();
      let buffer = "";
      let completedAnalysis: RepositoryAnalysis | null = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as AnalysisProgressEvent;
          if (event.type === "stage") {
            setLiveProgress((prev) => ({
              currentStage: event.stage,
              stageLabel: event.label,
              completedStages: event.completedStages,
              filesIndexed: event.filesIndexed,
              skippedFiles: event.skippedFiles,
              failedOperations: event.failedOperations,
              partialMeta: prev?.partialMeta ?? null,
            }));
          } else if (event.type === "metadata") {
            setLiveProgress((prev) =>
              prev ? { ...prev, partialMeta: { ...(prev.partialMeta ?? {}), ...event.repository } } : prev,
            );
          } else if (event.type === "error") {
            throw new Error(event.error);
          } else if (event.type === "complete") {
            completedAnalysis = event.analysis;
          }
        }
      }

      if (!completedAnalysis) {
        throw new Error("Repository analysis ended without a complete payload.");
      }

      setAnalysis(completedAnalysis);
      setSelectedBranch(completedAnalysis.repository.selectedBranch);
      setActiveTab((destinationTab as ConsoleTab) || "overview");
      setViewMode("workspace");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        setAnalyzeError("Analysis cancelled.");
      } else {
        setAnalyzeError(error instanceof Error ? error.message : "Repository analysis failed.");
      }
    } finally {
      setAnalyzing(false);
    }
  }

  function handleFileLoaded(file: RepoFile) {
    setAnalysis((prev) => {
      if (!prev) return prev;
      if (prev.files.some((f) => f.path === file.path)) return prev;
      return {
        ...prev,
        files: [...prev.files, file],
      };
    });
  }

  return (
    <main className="rl-app">
      <header className="rl-topbar">
        <div className="rl-topbar-left">
          <button
            type="button"
            className="rl-brand"
            onClick={() => setViewMode("landing")}
          >
            <span className="rl-brand-mark"><Network size={16} /></span>
            <span>REPOLENS<span className="rl-brand-ai"> / AI</span></span>
          </button>

          <nav className={`rl-main-nav ${mobileNavOpen ? "is-open" : ""}`}>
            <button
              type="button"
              className={viewMode === "landing" ? "is-active" : ""}
              onClick={() => { setViewMode("landing"); setMobileNavOpen(false); }}
            >
              Analyzer
            </button>
            <button
              type="button"
              className={viewMode === "workspace" && activeTab !== "pr-auditor" ? "is-active" : ""}
              disabled={!analysis}
              onClick={() => { setViewMode("workspace"); setMobileNavOpen(false); }}
            >
              Workspace
            </button>
            <button
              type="button"
              className={viewMode === "workspace" && activeTab === "pr-auditor" ? "is-active" : ""}
              onClick={() => {
                setActiveTab("pr-auditor");
                setViewMode("workspace");
                setMobileNavOpen(false);
              }}
            >
              PR Auditor
            </button>
            <Link href="/docs" onClick={() => setMobileNavOpen(false)}>Docs</Link>
          </nav>
        </div>

        <div className="rl-topbar-right">
          <span className="rl-status-pill rl-hide-sm">
            <Shield size={12} /> SERVER-SIDE CREDENTIALS
          </span>
          <button
            type="button"
            className="rl-btn-icon"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button
            type="button"
            className="rl-btn-icon rl-mobile-toggle"
            onClick={() => setMobileNavOpen(!mobileNavOpen)}
            aria-label="Toggle navigation menu"
          >
            {mobileNavOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </header>

      {viewMode === "landing" ? (
        <LandingPage
          repoUrl={repoUrl}
          onRepoUrlChange={setRepoUrl}
          selectedBranch={selectedBranch}
          onSelectedBranchChange={setSelectedBranch}
          analyzing={analyzing}
          analyzeError={analyzeError}
          liveProgress={liveProgress}
          onAnalyze={(url, branch, dest) => void startAnalysis(url, branch, dest)}
          onCancelAnalyze={cancelAnalysis}
          onOpenStandaloneAuditor={() => {
            setActiveTab("pr-auditor");
            setViewMode("workspace");
          }}
        />
      ) : (
        <WorkspaceConsole
          analysis={analysis}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          analyzing={analyzing}
          onRefresh={() => void startAnalysis(analysis?.repository.url ?? repoUrl, analysis?.repository.selectedBranch)}
          onSwitchBranch={(branch) => void startAnalysis(analysis?.repository.url ?? repoUrl, branch, activeTab)}
          onBackHome={() => setViewMode("landing")}
          onFileLoaded={handleFileLoaded}
        />
      )}
    </main>
  );
}
