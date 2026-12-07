"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  Bug,
  CheckCircle2,
  Compass,
  Download,
  FileCode2,
  FileText,
  FlaskConical,
  FolderTree,
  GitBranch,
  GitCommitHorizontal,
  GitMerge,
  GitPullRequest,
  Globe,
  LayoutDashboard,
  Lock,
  MessageSquare,
  Network,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Shield,
  Users,
} from "lucide-react";
import ExportModal from "@/components/ExportModal";
import ApiExplorerModule from "@/components/modules/ApiExplorerModule";
import CodeQualityModule from "@/components/modules/CodeQualityModule";
import CodebaseQAModule from "@/components/modules/CodebaseQAModule";
import CommitsActivityModule from "@/components/modules/CommitsActivityModule";
import ContributorsModule from "@/components/modules/ContributorsModule";
import DependenciesModule from "@/components/modules/DependenciesModule";
import DocGeneratorModule from "@/components/modules/DocGeneratorModule";
import FileExplorerModule from "@/components/modules/FileExplorerModule";
import ImpactAnalysisModule from "@/components/modules/ImpactAnalysisModule";
import IssuesBugsModule from "@/components/modules/IssuesBugsModule";
import OnboardingModule from "@/components/modules/OnboardingModule";
import OverviewModule from "@/components/modules/OverviewModule";
import PRAuditorModule from "@/components/modules/PRAuditorModule";
import PullRequestsModule from "@/components/modules/PullRequestsModule";
import SecurityModule from "@/components/modules/SecurityModule";
import TestingCoverageModule from "@/components/modules/TestingCoverageModule";
import type { RepoFile, RepositoryAnalysis } from "@/types/repo";

const ArchitectureGraph = dynamic(() => import("@/components/ArchitectureGraph"), {
  ssr: false,
  loading: () => <div className="rl-skeleton-box">Loading interactive architecture canvas…</div>,
});

export type ConsoleTab =
  | "overview"
  | "architecture"
  | "explorer"
  | "dependencies"
  | "api-explorer"
  | "contributors"
  | "commits"
  | "issues"
  | "pull-requests"
  | "code-quality"
  | "security"
  | "testing"
  | "qa"
  | "pr-auditor"
  | "impact"
  | "onboarding"
  | "docs-gen";

type Props = {
  analysis: RepositoryAnalysis | null;
  activeTab: ConsoleTab;
  onTabChange: (tab: ConsoleTab) => void;
  analyzing: boolean;
  onRefresh: () => void;
  onSwitchBranch: (branch: string) => void;
  onBackHome: () => void;
  onFileLoaded: (file: RepoFile) => void;
};

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ id: ConsoleTab; label: string; icon: React.ComponentType<{ size?: number }>; requiresRepo?: boolean }>;
}> = [
  {
    title: "Repository",
    items: [
      { id: "overview", label: "Overview", icon: LayoutDashboard, requiresRepo: true },
      { id: "architecture", label: "Architecture & Graph", icon: Network, requiresRepo: true },
      { id: "explorer", label: "File Explorer", icon: FolderTree, requiresRepo: true },
      { id: "dependencies", label: "Dependencies", icon: Package, requiresRepo: true },
      { id: "api-explorer", label: "API Explorer", icon: Globe, requiresRepo: true },
    ],
  },
  {
    title: "Engineering Intelligence",
    items: [
      { id: "contributors", label: "Contributors", icon: Users, requiresRepo: true },
      { id: "commits", label: "Commits & Activity", icon: GitCommitHorizontal, requiresRepo: true },
      { id: "issues", label: "Issues & Bugs", icon: Bug, requiresRepo: true },
      { id: "pull-requests", label: "Pull Requests", icon: GitPullRequest, requiresRepo: true },
      { id: "code-quality", label: "Code Quality", icon: Activity, requiresRepo: true },
      { id: "security", label: "Security", icon: Lock, requiresRepo: true },
      { id: "testing", label: "Testing & Coverage", icon: FlaskConical, requiresRepo: true },
    ],
  },
  {
    title: "AI Workspace",
    items: [
      { id: "qa", label: "Codebase Q&A", icon: MessageSquare, requiresRepo: true },
      { id: "pr-auditor", label: "PR & Diff Auditor", icon: Shield, requiresRepo: false },
      { id: "impact", label: "Impact Analysis", icon: GitMerge, requiresRepo: true },
      { id: "onboarding", label: "Developer Onboarding", icon: Compass, requiresRepo: true },
      { id: "docs-gen", label: "Documentation Gen", icon: FileText, requiresRepo: true },
    ],
  },
];

export default function WorkspaceConsole({
  analysis,
  activeTab,
  onTabChange,
  analyzing,
  onRefresh,
  onSwitchBranch,
  onBackHome,
  onFileLoaded,
}: Props) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [qaScopePath, setQaScopePath] = useState<string | null>(null);
  const [qaSnippet, setQaSnippet] = useState<string | undefined>(undefined);
  const [prAuditUrl, setPrAuditUrl] = useState<string>("");
  const [exportOpen, setExportOpen] = useState(false);

  function openInExplorer(path: string) {
    setSelectedFilePath(path);
    onTabChange("explorer");
  }

  function askAboutFile(path: string, snippet?: string) {
    setQaScopePath(path);
    setQaSnippet(snippet);
    onTabChange("qa");
  }

  function auditPullRequest(url: string) {
    setPrAuditUrl(url);
    onTabChange("pr-auditor");
  }

  const r = analysis?.repository;

  return (
    <div className="rl-console-shell">
      {/* Workspace Top Navigation */}
      <div className="rl-console-topbar">
        <div className="rl-console-repo">
          <button type="button" className="rl-btn-ghost" onClick={onBackHome} title="Return to analyzer home">
            <ArrowLeft size={14} /> Analyzer
          </button>

          {r ? (
            <>
              <div className="rl-repo-lockup">
                {r.ownerAvatar && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.ownerAvatar} alt={r.owner} className="rl-avatar-sm" />
                )}
                <div className="rl-repo-title">
                  <strong>{r.owner}/{r.name}</strong>
                  <span className="rl-badge">{r.visibility}</span>
                </div>
              </div>

              <div className="rl-repo-controls">
                <label className="rl-branch-pill">
                  <GitBranch size={12} />
                  <select
                    value={r.selectedBranch}
                    onChange={(e) => onSwitchBranch(e.target.value)}
                    disabled={analyzing}
                    aria-label="Analyzed branch"
                  >
                    {r.branches.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </label>

                <a
                  href={`${r.url}/commit/${r.commitSha}`}
                  target="_blank"
                  rel="noreferrer"
                  className="rl-sha-pill"
                  title={`Analyzed commit ${r.commitSha}`}
                >
                  <code>{r.commitSha.slice(0, 7)}</code>
                </a>

                <span className="rl-muted-text rl-hide-sm">
                  {new Date(r.analyzedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </span>
              </div>
            </>
          ) : (
            <div className="rl-repo-title">
              <strong>Standalone PR & Diff Auditor</strong>
              <span className="rl-badge">No repository loaded</span>
            </div>
          )}
        </div>

        <div className="rl-console-actions">
          {r && (
            <>
              <span className="rl-status-pill">
                <CheckCircle2 size={12} /> {analyzing ? "Refreshing…" : `Indexed ${r.indexedFilesCount}/${r.totalTreeFilesCount}`}
              </span>
              <a href={r.url} target="_blank" rel="noreferrer" className="rl-btn-ghost">
                GitHub <ArrowUpRight size={13} />
              </a>
              <button type="button" className="rl-btn-ghost" onClick={onRefresh} disabled={analyzing}>
                <RefreshCw size={13} className={analyzing ? "rl-spin" : ""} /> Refresh
              </button>
              <button type="button" className="rl-btn-primary-sm" onClick={() => setExportOpen(true)}>
                <Download size={13} /> Export
              </button>
            </>
          )}
        </div>
      </div>

      {/* Console Body: Collapsible Sidebar + Active Module */}
      <div className="rl-console-body">
        <aside className={`rl-sidebar ${sidebarCollapsed ? "is-collapsed" : ""}`} aria-label="Workspace modules">
          <div className="rl-sidebar-head">
            {!sidebarCollapsed && <span>INTELLIGENCE MODULES</span>}
            <button
              type="button"
              className="rl-btn-icon"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
            </button>
          </div>

          <nav className="rl-sidebar-nav">
            {NAV_GROUPS.map((group) => (
              <div key={group.title} className="rl-nav-group">
                {!sidebarCollapsed && <div className="rl-nav-group-title">{group.title}</div>}
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const disabled = Boolean(item.requiresRepo && !analysis);
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={disabled}
                      title={item.label}
                      className={`rl-nav-item ${active ? "is-active" : ""}`}
                      onClick={() => onTabChange(item.id)}
                    >
                      <Icon size={15} />
                      {!sidebarCollapsed && <span>{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </aside>

        <div className="rl-console-main">
          {!analysis && activeTab !== "pr-auditor" ? (
            <div className="rl-card rl-empty-state">
              <FileCode2 size={24} />
              <strong>No repository analyzed yet</strong>
              <span>Return to the analyzer to load a public GitHub repository, or use the PR & Diff Auditor.</span>
            </div>
          ) : (
            <>
              {analysis && activeTab === "overview" && (
                <OverviewModule
                  analysis={analysis}
                  onOpenFile={openInExplorer}
                  onNavigateTab={(tab) => onTabChange(tab as ConsoleTab)}
                />
              )}
              {analysis && activeTab === "architecture" && (
                <ArchitectureGraph
                  analysis={analysis}
                  selectedPath={selectedFilePath}
                  onSelectedPathChange={setSelectedFilePath}
                  onAskAboutFile={(p) => askAboutFile(p)}
                />
              )}
              {analysis && activeTab === "explorer" && (
                <FileExplorerModule
                  analysis={analysis}
                  selectedPath={selectedFilePath}
                  onSelectPath={setSelectedFilePath}
                  onFileLoaded={onFileLoaded}
                  onAskAboutFile={askAboutFile}
                />
              )}
              {analysis && activeTab === "dependencies" && (
                <DependenciesModule analysis={analysis} onOpenFile={openInExplorer} />
              )}
              {analysis && activeTab === "api-explorer" && (
                <ApiExplorerModule analysis={analysis} onOpenFile={openInExplorer} />
              )}
              {analysis && activeTab === "contributors" && <ContributorsModule analysis={analysis} />}
              {analysis && activeTab === "commits" && <CommitsActivityModule analysis={analysis} />}
              {analysis && activeTab === "issues" && (
                <IssuesBugsModule analysis={analysis} onOpenFile={openInExplorer} />
              )}
              {analysis && activeTab === "pull-requests" && (
                <PullRequestsModule analysis={analysis} onAuditPullRequest={auditPullRequest} />
              )}
              {analysis && activeTab === "code-quality" && (
                <CodeQualityModule analysis={analysis} onOpenFile={openInExplorer} />
              )}
              {analysis && activeTab === "security" && (
                <SecurityModule analysis={analysis} onOpenFile={openInExplorer} />
              )}
              {analysis && activeTab === "testing" && (
                <TestingCoverageModule analysis={analysis} onOpenFile={openInExplorer} />
              )}
              {analysis && activeTab === "qa" && (
                <CodebaseQAModule
                  analysis={analysis}
                  initialScopePath={qaScopePath}
                  initialSnippet={qaSnippet}
                />
              )}
              {activeTab === "pr-auditor" && (
                <PRAuditorModule analysis={analysis} initialPrUrl={prAuditUrl} />
              )}
              {analysis && activeTab === "impact" && (
                <ImpactAnalysisModule analysis={analysis} onOpenFile={openInExplorer} />
              )}
              {analysis && activeTab === "onboarding" && (
                <OnboardingModule analysis={analysis} onOpenFile={openInExplorer} />
              )}
              {analysis && activeTab === "docs-gen" && <DocGeneratorModule analysis={analysis} />}
            </>
          )}
        </div>
      </div>

      {exportOpen && analysis && <ExportModal analysis={analysis} onClose={() => setExportOpen(false)} />}
    </div>
  );
}
