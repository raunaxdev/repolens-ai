export type RepoFile = {
  path: string;
  content: string;
  imports: string[];
  responsibility?: string;
};

export type GraphNode = {
  id: string;
  label: string;
  path: string;
};

export type GraphEdge = {
  id: string;
  source: string;
  target: string;
};

export type RepositoryAnalysis = {
  repository: {
    owner: string;
    name: string;
    url: string;
    description: string | null;
    stars: number;
    language: string | null;
    defaultBranch: string;
    lastCommit: string | null;
  };
  files: RepoFile[];
  nodes: GraphNode[];
  edges: GraphEdge[];
  architecture: {
    summary: string | null;
    techStack: string[];
    entryPoints: string[];
    codeSmells: string[];
  };
  warnings: string[];
};

export type ChatResponse = {
  answer: string;
  citations: string[];
};

export type AuditResult = {
  riskScore: "Low" | "Medium" | "High";
  breakingChanges: Array<{ title: string; explanation: string; files: string[] }>;
  securityRisks: Array<{ title: string; severity: "Low" | "Medium" | "High"; explanation: string; files: string[] }>;
  fixes: Array<{ title: string; explanation: string; files: string[] }>;
};
