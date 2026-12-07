export type ArchitectureLayer =
  | "client"
  | "presentation"
  | "routing"
  | "controllers"
  | "business-logic"
  | "services"
  | "data-access"
  | "database"
  | "external"
  | "auth"
  | "workers"
  | "testing"
  | "infrastructure"
  | "config"
  | "shared";

export type SymbolKind =
  | "function"
  | "class"
  | "method"
  | "interface"
  | "type"
  | "const"
  | "route";

export type SymbolInfo = {
  name: string;
  kind: SymbolKind;
  startLine: number;
  endLine: number;
  exported: boolean;
};

export type TodoComment = {
  line: number;
  kind: "TODO" | "FIXME" | "HACK" | "NOTE";
  text: string;
};

export type RepoFile = {
  path: string;
  content: string;
  lineCount: number;
  sizeBytes: number;
  language: string;
  imports: string[];
  unresolvedImports: string[];
  exports: string[];
  symbols: SymbolInfo[];
  layer: ArchitectureLayer;
  responsibility?: string;
  complexityScore: number;
  largeFunctions: Array<{ name: string; startLine: number; endLine: number; lines: number }>;
  todos: TodoComment[];
  hasErrorHandling: boolean;
  isTest: boolean;
  isEntryPoint: boolean;
  isConfig: boolean;
  truncated: boolean;
};

export type TreeEntry = {
  path: string;
  type: "blob" | "tree";
  size?: number;
};

export type GraphRelationshipType = "static" | "inferred" | "unresolved";

export type GraphNode = {
  id: string;
  label: string;
  path: string;
  layer: ArchitectureLayer;
  language: string;
  lineCount: number;
  symbolCount: number;
  isEntryPoint: boolean;
  isTest: boolean;
  isConfig: boolean;
  hasCycle: boolean;
  moduleGroup: string;
};

export type GraphEdge = {
  id: string;
  source: string;
  target: string;
  relationshipType: GraphRelationshipType;
  label?: string;
  isCycle?: boolean;
};

export type GraphMode =
  | "system"
  | "module"
  | "file"
  | "symbol"
  | "api-flow"
  | "data-flow"
  | "database"
  | "component"
  | "microservice"
  | "impact";

export type MetricAvailability<T = number> = {
  value: T | null;
  status: "exact" | "partial" | "estimated" | "unavailable";
  note?: string;
};

export type RepositoryRelease = {
  tagName: string;
  name: string | null;
  publishedAt: string | null;
  url: string;
  prerelease: boolean;
};

export type RepositoryMetadata = {
  owner: string;
  ownerAvatar: string | null;
  name: string;
  fullName: string;
  url: string;
  description: string | null;
  visibility: "public" | "private";
  isArchived: boolean;
  isFork: boolean;
  topics: string[];
  language: string | null;
  languages: Record<string, number>;
  license: string | null;
  defaultBranch: string;
  selectedBranch: string;
  branches: string[];
  commitSha: string;
  lastCommit: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  sizeKb: number;
  stars: number;
  forks: number;
  watchers: number;
  openIssuesCount: MetricAvailability<number>;
  openPrsCount: MetricAvailability<number>;
  branchesCount: MetricAvailability<number>;
  releasesCount: MetricAvailability<number>;
  latestRelease: RepositoryRelease | null;
  readmeContent: string | null;
  indexedFilesCount: number;
  totalTreeFilesCount: number;
  totalLoc: MetricAvailability<number>;
  analyzedAt: string;
};

export type ApiEndpoint = {
  id: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS" | "HEAD" | "ALL" | "WS";
  path: string;
  handlerFile: string;
  startLine: number;
  endLine: number;
  framework: string;
  controller: string | null;
  middleware: string[];
  authRequired: "detected" | "not-detected" | "unknown";
  params: string[];
  validationSchema: string | null;
  responseHint: string | null;
  connectedServices: string[];
  databaseInteractions: string[];
  relatedTests: string[];
  flowSteps: Array<{
    stage: "Client" | "Route" | "Middleware" | "Controller" | "Service" | "Data Access" | "Database" | "Response";
    label: string;
    file?: string;
    line?: number;
  }>;
};

export type OsvVulnerability = {
  id: string;
  summary: string;
  severity: "Critical" | "High" | "Medium" | "Low" | "Unknown";
  aliases: string[];
  fixedVersion?: string;
  referenceUrl?: string;
};

export type DependencyPackage = {
  name: string;
  version: string;
  ecosystem: "npm" | "PyPI" | "Go" | "crates.io" | "Maven" | "Unknown";
  scope: "runtime" | "dev" | "peer" | "optional";
  isDirect: boolean | "unknown";
  manifestPath: string;
  purpose?: string;
  license?: string | null;
  vulnerabilities: OsvVulnerability[];
  vulnerabilityStatus: "clean" | "vulnerable" | "unverified";
  relatedModules: string[];
};

export type SeverityLevel = "Critical" | "High" | "Medium" | "Low" | "Informational";

export type VerificationStatus = "Confirmed Static" | "OSV Verified" | "AI Suspected" | "Needs Verification";

export type SecurityFinding = {
  id: string;
  title: string;
  category: string;
  severity: SeverityLevel;
  confidence: "High" | "Medium" | "Low";
  description: string;
  evidence: string;
  filePath: string;
  startLine: number;
  endLine: number;
  suggestedAction: string;
  verificationStatus: VerificationStatus;
};

export type BugFinding = {
  id: string;
  title: string;
  category: string;
  severity: SeverityLevel;
  confidence: "High" | "Medium" | "Low";
  filePath: string;
  startLine: number;
  endLine: number;
  codeSnippet: string;
  explanation: string;
  potentialImpact: string;
  suggestedCorrection: string;
  verificationStatus: VerificationStatus;
  limitations?: string;
};

export type CodeQualityMetrics = {
  averageComplexity: number;
  maxComplexityFile: { path: string; score: number } | null;
  largeFiles: Array<{ path: string; lineCount: number }>;
  largeFunctions: Array<{ path: string; name: string; lines: number; startLine: number; endLine: number }>;
  circularDependencies: string[][];
  deadCodeCandidates: Array<{ path: string; symbol: string; line: number }>;
  todoCount: number;
  todos: Array<TodoComment & { path: string }>;
  filesWithoutErrorHandling: string[];
  duplicateNameGroups: Array<{ name: string; files: string[] }>;
  highCouplingFiles: Array<{ path: string; incoming: number; outgoing: number }>;
};

export type TestingSummary = {
  frameworks: string[];
  testFiles: Array<{ path: string; kind: "unit" | "integration" | "e2e" | "unknown"; lineCount: number }>;
  testConfigs: string[];
  modulesWithTests: Array<{ module: string; testFiles: string[] }>;
  modulesWithoutTests: string[];
  coverageReport: {
    found: boolean;
    sourcePath: string | null;
    linesPct: number | null;
    statementsPct: number | null;
    functionsPct: number | null;
    branchesPct: number | null;
    note: string;
  };
};

export type ContributorInfo = {
  login: string;
  avatarUrl: string | null;
  profileUrl: string;
  commits: number;
  percentage: number;
  firstObservedAt: string | null;
  latestObservedAt: string | null;
  topModules: string[];
  additions: number | null;
  deletions: number | null;
  prCount: number | null;
  codeownersPatterns: string[];
};

export type CommitInfo = {
  sha: string;
  shortSha: string;
  message: string;
  headline: string;
  authorName: string;
  authorLogin: string | null;
  authorAvatar: string | null;
  date: string;
  url: string;
  parents: string[];
  commitType: string;
  filesChanged?: number;
  additions?: number;
  deletions?: number;
};

export type CommitDetail = CommitInfo & {
  files: Array<{
    filename: string;
    status: string;
    additions: number;
    deletions: number;
    patch?: string;
  }>;
  associatedPrs: Array<{ number: number; title: string; url: string; state: string }>;
};

export type IssueInfo = {
  number: number;
  title: string;
  state: "open" | "closed";
  author: string;
  authorAvatar: string | null;
  labels: Array<{ name: string; color: string }>;
  assignees: string[];
  comments: number;
  createdAt: string;
  updatedAt: string;
  url: string;
  bodyPreview: string;
  category: string;
};

export type PullRequestInfo = {
  number: number;
  title: string;
  state: "open" | "closed" | "merged";
  draft: boolean;
  author: string;
  authorAvatar: string | null;
  baseBranch: string;
  headBranch: string;
  createdAt: string;
  updatedAt: string;
  mergedAt: string | null;
  url: string;
  labels: string[];
  comments: number;
  additions?: number;
  deletions?: number;
  changedFiles?: number;
};

export type Citation = {
  path: string;
  startLine?: number;
  endLine?: number;
  reason?: string;
};

export type ArchitectureInsights = {
  summary: string | null;
  problemSolved: string | null;
  intendedUsers: string | null;
  componentInteractions: string | null;
  startExploringHere: string[];
  architecturalPatterns: string[];
  techStack: string[];
  entryPoints: string[];
  coreModules: string[];
  sharedUtilities: string[];
  authArchitecture: string | null;
  dataFlow: string | null;
  serviceBoundaries: string[];
  externalIntegrations: string[];
  tightCoupling: string[];
  bottlenecks: string[];
  refactoringOpportunities: string[];
  codeSmells: string[];
  confidence: "High" | "Medium" | "Low";
  citations: Citation[];
};

export type RepositoryAnalysis = {
  repository: RepositoryMetadata;
  tree: TreeEntry[];
  files: RepoFile[];
  nodes: GraphNode[];
  edges: GraphEdge[];
  availableGraphModes: GraphMode[];
  cycles: string[][];
  apiEndpoints: ApiEndpoint[];
  dependencies: DependencyPackage[];
  securityFindings: SecurityFinding[];
  staticBugCandidates: BugFinding[];
  codeQuality: CodeQualityMetrics;
  testing: TestingSummary;
  contributors: ContributorInfo[];
  codeownersPresent: boolean;
  commits: CommitInfo[];
  issues: IssueInfo[];
  pullRequests: PullRequestInfo[];
  frequentlyModifiedFiles: Array<{ path: string; modifications: number }>;
  architecture: ArchitectureInsights;
  suggestedQuestions: string[];
  analysisScope: {
    indexedFiles: number;
    skippedFiles: number;
    totalTreeEntries: number;
    treeTruncated: boolean;
    commitSampleSize: number;
    issuesSampled: number;
    prsSampled: number;
    osvChecked: boolean;
    aiModelUsed: string | null;
  };
  warnings: string[];
};

export type ChatCitation = {
  path: string;
  startLine?: number;
  endLine?: number;
  snippet?: string;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  directAnswer?: string;
  technicalExplanation?: string;
  implementationDetails?: string;
  uncertainty?: string;
  suggestedNextSteps?: string[];
  citations?: ChatCitation[];
  retrievedFiles?: Array<{ path: string; startLine: number; endLine: number; score: number }>;
  mermaidDiagram?: string | null;
  timestamp: string;
};

export type ChatResponse = {
  answer: string;
  directAnswer: string;
  technicalExplanation: string;
  implementationDetails: string;
  uncertainty: string;
  suggestedNextSteps: string[];
  citations: ChatCitation[];
  retrievedFiles: Array<{ path: string; startLine: number; endLine: number; score: number }>;
  mermaidDiagram: string | null;
};

export type AuditFinding = {
  id: string;
  title: string;
  category: string;
  severity: SeverityLevel;
  confidence: "High" | "Medium" | "Low";
  explanation: string;
  files: string[];
  lineNumber?: number | null;
  suggestedFix?: string;
  verificationStatus: VerificationStatus;
};

export type AuditResult = {
  prMetadata?: {
    number: number;
    title: string;
    author: string;
    baseBranch: string;
    headBranch: string;
    state: string;
    mergeableState?: string | null;
    additions: number;
    deletions: number;
    changedFiles: number;
    url: string;
    checkRuns?: Array<{ name: string; status: string; conclusion: string | null }>;
  };
  diff: string;
  executiveSummary: string;
  changeExplanation: string;
  riskScore: "Low" | "Medium" | "High";
  mergeReadiness: "Ready with minor notes" | "Needs changes" | "High risk — manual review required" | "Cannot assess completely";
  limitations: string[];
  breakingChanges: AuditFinding[];
  securityRisks: AuditFinding[];
  logicAndPerformance: AuditFinding[];
  fixes: Array<{ title: string; explanation: string; files: string[]; patchHint?: string }>;
  testingRecommendations: string[];
  impactTrace?: {
    directlyAffected: string[];
    indirectlyAffected: string[];
    impactedEndpoints: string[];
    relatedTests: string[];
  };
};

export type AnalysisStageId =
  | "connecting"
  | "metadata"
  | "branch"
  | "tree"
  | "indexing"
  | "frameworks"
  | "dependencies"
  | "history"
  | "vulnerabilities"
  | "gemini"
  | "ready";

export type AnalysisProgressEvent =
  | {
      type: "stage";
      stage: AnalysisStageId;
      label: string;
      completedStages: AnalysisStageId[];
      filesIndexed: number;
      skippedFiles: number;
      failedOperations: string[];
      scopeNote?: string;
    }
  | {
      type: "metadata";
      repository: Partial<RepositoryMetadata>;
    }
  | {
      type: "error";
      error: string;
    }
  | {
      type: "complete";
      analysis: RepositoryAnalysis;
    };
