import { z } from "zod";

const githubRepoPattern =
  /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})(?:\.git)?\/?(?:[?#].*)?$/;
const githubPrPattern =
  /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})\/pull\/([1-9]\d*)(?:\/.*)?$/;
const safeRefPattern = /^[A-Za-z0-9._/-]{1,150}$/;
const safeFilePathPattern = /^(?!\/)(?!.*\.\.)[A-Za-z0-9._/@+\-[\](){}$ ]{1,400}$/;

export function normalizeGitHubRepoUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\.git$/i, "").replace(/\/+$/, "");
  const match = githubRepoPattern.exec(trimmed);
  if (!match) return trimmed;
  return `https://github.com/${match[1]}/${match[2].replace(/\.git$/i, "")}`;
}

export const repoUrlSchema = z
  .string()
  .trim()
  .min(1, "Enter a GitHub repository URL.")
  .max(300)
  .regex(
    githubRepoPattern,
    "Use a public repository URL like https://github.com/owner/repository.",
  );

export const analyzeRequestSchema = z.object({
  url: repoUrlSchema,
  branch: z.string().trim().regex(safeRefPattern).optional(),
  stream: z.boolean().optional(),
});

export const fileFetchRequestSchema = z.object({
  owner: z.string().trim().min(1).max(39),
  repo: z.string().trim().min(1).max(100),
  ref: z.string().trim().regex(safeRefPattern),
  path: z.string().trim().regex(safeFilePathPattern, "Invalid repository file path."),
});

const repoFileContextSchema = z.object({
  path: z.string().min(1).max(500),
  content: z.string().max(150_000),
  imports: z.array(z.string()).max(400).optional().default([]),
  layer: z.string().optional(),
  symbols: z
    .array(
      z.object({
        name: z.string(),
        kind: z.string(),
        startLine: z.number(),
        endLine: z.number(),
        exported: z.boolean().optional(),
      }),
    )
    .optional(),
});

export const chatRequestSchema = z.object({
  question: z.string().trim().min(1, "Enter a question about this repository.").max(2000),
  repository: z.object({
    owner: z.string().min(1).max(39),
    name: z.string().min(1).max(100),
    commitSha: z.string().max(64).optional(),
    defaultBranch: z.string().max(120).optional(),
  }),
  scope: z
    .object({
      kind: z.enum(["repository", "module", "file", "symbol", "commit", "issue", "pr", "snippet"]).default("repository"),
      target: z.string().max(500).optional(),
      snippet: z.string().max(12_000).optional(),
      extraContext: z.string().max(20_000).optional(),
    })
    .optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(4000),
      }),
    )
    .max(12)
    .optional()
    .default([]),
  files: z.array(repoFileContextSchema).min(1).max(120),
});

export const auditRequestSchema = z.object({
  input: z.string().trim().min(1, "Paste a GitHub pull request URL, branch comparison, or a git diff.").max(250_000),
  mode: z.enum(["auto", "pr-url", "raw-diff", "compare"]).optional().default("auto"),
  repository: z
    .object({
      owner: z.string().min(1).max(39),
      name: z.string().min(1).max(100),
      edges: z.array(z.object({ source: z.string(), target: z.string() })).max(1500).optional(),
      endpoints: z.array(z.object({ method: z.string(), path: z.string(), handlerFile: z.string() })).max(500).optional(),
      testFiles: z.array(z.string()).max(500).optional(),
    })
    .optional(),
  compare: z
    .object({
      base: z.string().trim().regex(safeRefPattern),
      head: z.string().trim().regex(safeRefPattern),
    })
    .optional(),
});

export const githubDetailRequestSchema = z.object({
  kind: z.enum(["commit", "pull", "issue", "compare"]),
  owner: z.string().trim().min(1).max(39),
  repo: z.string().trim().min(1).max(100),
  sha: z.string().trim().regex(safeRefPattern).optional(),
  number: z.number().int().positive().optional(),
  base: z.string().trim().regex(safeRefPattern).optional(),
  head: z.string().trim().regex(safeRefPattern).optional(),
});

export const intelligenceRequestSchema = z.object({
  task: z.enum([
    "explain-file",
    "bugs",
    "issue-investigation",
    "commit-summary",
    "impact-analysis",
    "onboarding",
    "documentation",
    "contributor-insights",
    "explain-endpoint",
  ]),
  repository: z.object({
    owner: z.string().min(1).max(39),
    name: z.string().min(1).max(100),
    commitSha: z.string().max(64).optional(),
    description: z.string().nullable().optional(),
    language: z.string().nullable().optional(),
  }),
  payload: z.record(z.string(), z.unknown()),
});

export function parseGitHubRepoUrl(value: string) {
  const match = githubRepoPattern.exec(value.trim());
  return match ? { owner: match[1], repo: match[2].replace(/\.git$/i, "") } : null;
}

export function parseGitHubPrUrl(value: string) {
  const match = githubPrPattern.exec(value.trim());
  return match ? { owner: match[1], repo: match[2], number: Number(match[3]) } : null;
}

// --- Structured Gemini Output Schemas ---

const citationItemSchema = z.object({
  path: z.string(),
  startLine: z.number().int().min(1).optional(),
  endLine: z.number().int().min(1).optional(),
  reason: z.string().optional(),
});

export const architectureOutputSchema = z.object({
  summary: z.string().min(1),
  problemSolved: z.string(),
  intendedUsers: z.string(),
  componentInteractions: z.string(),
  startExploringHere: z.array(z.string()),
  architecturalPatterns: z.array(z.string()),
  techStack: z.array(z.string()),
  entryPoints: z.array(z.string()),
  coreModules: z.array(z.string()),
  sharedUtilities: z.array(z.string()),
  authArchitecture: z.string(),
  dataFlow: z.string(),
  serviceBoundaries: z.array(z.string()),
  externalIntegrations: z.array(z.string()),
  tightCoupling: z.array(z.string()),
  bottlenecks: z.array(z.string()),
  refactoringOpportunities: z.array(z.string()),
  codeSmells: z.array(z.string()),
  confidence: z.enum(["High", "Medium", "Low"]),
  responsibilities: z.array(z.object({ path: z.string(), responsibility: z.string() })),
  suggestedQuestions: z.array(z.string()),
  citations: z.array(citationItemSchema),
});

export const chatOutputSchema = z.object({
  directAnswer: z.string().min(1),
  technicalExplanation: z.string(),
  implementationDetails: z.string(),
  uncertainty: z.string(),
  suggestedNextSteps: z.array(z.string()),
  citations: z.array(
    z.object({
      path: z.string(),
      startLine: z.number().int().min(1).optional(),
      endLine: z.number().int().min(1).optional(),
    }),
  ),
  mermaidDiagram: z.string().nullable().optional(),
});

const auditFindingSchema = z.object({
  id: z.string(),
  title: z.string(),
  category: z.string(),
  severity: z.enum(["Critical", "High", "Medium", "Low", "Informational"]),
  confidence: z.enum(["High", "Medium", "Low"]),
  explanation: z.string(),
  files: z.array(z.string()),
  lineNumber: z.number().int().nullable().optional(),
  suggestedFix: z.string().optional(),
  verificationStatus: z.enum(["Confirmed Static", "OSV Verified", "AI Suspected", "Needs Verification"]),
});

export const auditOutputSchema = z.object({
  executiveSummary: z.string().min(1),
  changeExplanation: z.string().min(1),
  riskScore: z.enum(["Low", "Medium", "High"]),
  mergeReadiness: z.enum([
    "Ready with minor notes",
    "Needs changes",
    "High risk — manual review required",
    "Cannot assess completely",
  ]),
  limitations: z.array(z.string()),
  breakingChanges: z.array(auditFindingSchema),
  securityRisks: z.array(auditFindingSchema),
  logicAndPerformance: z.array(auditFindingSchema),
  fixes: z.array(
    z.object({
      title: z.string(),
      explanation: z.string(),
      files: z.array(z.string()),
      patchHint: z.string().optional(),
    }),
  ),
  testingRecommendations: z.array(z.string()),
});

export const fileExplanationSchema = z.object({
  purpose: z.string(),
  responsibilities: z.array(z.string()),
  importantFunctions: z.array(z.object({ name: z.string(), role: z.string(), line: z.number().optional() })),
  dependenciesSummary: z.string(),
  inputOutput: z.string(),
  businessLogic: z.string(),
  errorHandling: z.string(),
  securityConcerns: z.array(z.string()),
  improvements: z.array(z.string()),
  confidence: z.enum(["High", "Medium", "Low"]),
});

export const bugReportOutputSchema = z.object({
  findings: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      category: z.string(),
      severity: z.enum(["Critical", "High", "Medium", "Low", "Informational"]),
      confidence: z.enum(["High", "Medium", "Low"]),
      filePath: z.string(),
      startLine: z.number().int().min(1),
      endLine: z.number().int().min(1),
      codeSnippet: z.string(),
      explanation: z.string(),
      potentialImpact: z.string(),
      suggestedCorrection: z.string(),
      verificationStatus: z.enum(["AI Suspected", "Needs Verification"]),
      limitations: z.string().optional(),
    }),
  ),
  summary: z.string(),
});

export const issueInvestigationOutputSchema = z.object({
  discussionSummary: z.string(),
  reportedSymptoms: z.array(z.string()),
  reproductionSteps: z.array(z.string()),
  relatedFiles: z.array(z.object({ path: z.string(), reason: z.string() })),
  investigationPaths: z.array(z.string()),
  likelyRootCauses: z.array(z.string()),
  suggestedApproaches: z.array(z.string()),
  confidence: z.enum(["High", "Medium", "Low"]),
  limitations: z.string(),
});

export const commitSummaryOutputSchema = z.object({
  summary: z.string(),
  regressionRisks: z.array(z.string()),
  affectedModules: z.array(z.string()),
  reviewNotes: z.array(z.string()),
  confidence: z.enum(["High", "Medium", "Low"]),
});

export const impactAnalysisOutputSchema = z.object({
  summary: z.string(),
  runtimeRisks: z.array(z.string()),
  breakingChangePotential: z.enum(["Low", "Medium", "High"]),
  recommendedTests: z.array(z.string()),
  migrationNotes: z.array(z.string()),
  confidence: z.enum(["High", "Medium", "Low"]),
});

export const onboardingOutputSchema = z.object({
  introduction: z.string(),
  techStackOverview: z.string(),
  prerequisites: z.array(z.string()),
  installationSteps: z.array(z.string()),
  environmentVariables: z.array(z.object({ name: z.string(), purpose: z.string(), sourceFile: z.string() })),
  localDevCommands: z.array(z.object({ command: z.string(), description: z.string() })),
  readingOrder: z.array(z.object({ path: z.string(), reason: z.string() })),
  architecturalConcepts: z.array(z.string()),
  testingInstructions: z.array(z.string()),
  contributionNotes: z.string(),
  starterTasks: z.array(z.object({ title: z.string(), issueNumber: z.number().optional(), guidance: z.string() })),
  learningRoadmap: z.array(z.object({ phase: z.string(), focus: z.string(), files: z.array(z.string()) })),
});

export const documentationOutputSchema = z.object({
  title: z.string(),
  markdown: z.string(),
  referencedFiles: z.array(z.string()),
  limitations: z.string(),
});

export const contributorInsightsOutputSchema = z.object({
  moduleMaintainers: z.array(z.object({ module: z.string(), contributors: z.array(z.string()), basis: z.string() })),
  concentratedOwnershipWarnings: z.array(z.string()),
  historicalContextGuide: z.string(),
  limitations: z.string(),
});

export const endpointExplanationOutputSchema = z.object({
  behaviorSummary: z.string(),
  requestLifecycle: z.array(z.string()),
  authAndValidationNotes: z.string(),
  failureModes: z.array(z.string()),
  citations: z.array(citationItemSchema),
});
