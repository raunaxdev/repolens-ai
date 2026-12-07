import { NextResponse } from "next/server";
import { discoverApiEndpoints } from "@/lib/analyzer/api-explorer";
import { analyzeDependenciesWithOsv } from "@/lib/analyzer/dependencies";
import { buildStaticRepositoryAnalysis } from "@/lib/analyzer/parser";
import {
  analyzeTestingAndCoverage,
  computeCodeQualityMetrics,
  scanStaticBugCandidates,
  scanStaticSecurity,
} from "@/lib/analyzer/security";
import { generateArchitectureAndSummary, validateCitations } from "@/lib/gemini";
import { fetchRepositoryBundle } from "@/lib/github";
import { checkRateLimit, getClientIdentifier } from "@/lib/security";
import { analyzeRequestSchema, parseGitHubRepoUrl } from "@/lib/validation";
import type { AnalysisProgressEvent, AnalysisStageId, ArchitectureInsights, RepositoryAnalysis } from "@/types/repo";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

async function runFullAnalysis(
  owner: string,
  repo: string,
  branch: string | undefined,
  emit: (event: AnalysisProgressEvent) => void,
  signal?: AbortSignal,
): Promise<RepositoryAnalysis> {
  const completedStages: AnalysisStageId[] = [];
  const failedOperations: string[] = [];
  let filesIndexed = 0;
  let skippedFiles = 0;

  const pushStage = (stage: AnalysisStageId, label: string, scopeNote?: string) => {
    emit({
      type: "stage",
      stage,
      label,
      completedStages: [...completedStages],
      filesIndexed,
      skippedFiles,
      failedOperations: [...failedOperations],
      scopeNote,
    });
  };

  const bundle = await fetchRepositoryBundle(
    owner,
    repo,
    branch,
    (progress) => {
      if (typeof progress.filesIndexed === "number") filesIndexed = progress.filesIndexed;
      if (typeof progress.skippedFiles === "number") skippedFiles = progress.skippedFiles;
      if (progress.failedOperations?.length) {
        for (const op of progress.failedOperations) {
          if (!failedOperations.includes(op)) failedOperations.push(op);
        }
      }
      if (progress.metadataPartial) {
        emit({ type: "metadata", repository: progress.metadataPartial });
      }
      if (!completedStages.includes(progress.stage)) {
        if (progress.stage !== "connecting") {
          const prevOrder: AnalysisStageId[] = ["connecting", "metadata", "branch", "tree", "indexing", "history"];
          const idx = prevOrder.indexOf(progress.stage);
          for (let i = 0; i < idx; i++) {
            if (!completedStages.includes(prevOrder[i])) completedStages.push(prevOrder[i]);
          }
        }
      }
      pushStage(progress.stage, progress.label);
    },
    signal,
  );

  for (const s of ["connecting", "metadata", "branch", "tree", "indexing", "history"] as AnalysisStageId[]) {
    if (!completedStages.includes(s)) completedStages.push(s);
  }

  if (bundle.rawFiles.length === 0) {
    throw new Error("No supported source or configuration files were found in this repository.");
  }

  filesIndexed = bundle.rawFiles.length;
  skippedFiles = bundle.skippedFiles;

  pushStage("frameworks", "Detecting languages, frameworks & deterministic dependency graph");
  const staticResult = buildStaticRepositoryAnalysis(bundle.rawFiles, bundle.tree);
  const apiEndpoints = discoverApiEndpoints(staticResult.files);
  const codeQuality = computeCodeQualityMetrics(staticResult.files, staticResult.edges, staticResult.cycles);
  const testing = analyzeTestingAndCoverage(staticResult.files, bundle.tree);
  completedStages.push("frameworks");

  pushStage("dependencies", "Parsing package manifests & scanning static security patterns");
  const osvResult = await analyzeDependenciesWithOsv(staticResult.files);
  completedStages.push("dependencies");

  pushStage("vulnerabilities", "Verifying dependency advisories against OSV database");
  if (!osvResult.osvChecked && osvResult.dependencies.length > 0) {
    failedOperations.push("OSV advisory lookup unavailable or no pinned versions");
  }
  const securityFindings = scanStaticSecurity(staticResult.files, osvResult.dependencies);
  const staticBugCandidates = scanStaticBugCandidates(staticResult.files);
  completedStages.push("vulnerabilities");

  const warnings: string[] = [...bundle.fileWarnings];
  if (bundle.treeTruncated) {
    warnings.push("GitHub truncated the repository tree. Metrics and explorer reflect returned entries.");
  }
  if (bundle.repository.isArchived) {
    warnings.push("This repository is archived (read-only on GitHub).");
  }

  pushStage("gemini", "Generating Gemini source-grounded architectural intelligence");
  let architecture: ArchitectureInsights = {
    summary: null,
    problemSolved: null,
    intendedUsers: null,
    componentInteractions: null,
    startExploringHere: staticResult.files.filter((f) => f.isEntryPoint).map((f) => f.path).slice(0, 5),
    architecturalPatterns: [],
    techStack: [],
    entryPoints: staticResult.files.filter((f) => f.isEntryPoint).map((f) => f.path).slice(0, 8),
    coreModules: [],
    sharedUtilities: staticResult.files.filter((f) => f.layer === "shared").map((f) => f.path).slice(0, 6),
    authArchitecture: null,
    dataFlow: null,
    serviceBoundaries: [],
    externalIntegrations: [],
    tightCoupling: [],
    bottlenecks: [],
    refactoringOpportunities: [],
    codeSmells: [],
    confidence: "Low",
    citations: [],
  };

  let suggestedQuestions = [
    "How does this repository work?",
    "Where should I start reading the code?",
    "What architectural pattern is used?",
    "Where is the core business logic located?",
    "Are there any potential bugs or security concerns?",
    "How do I run and test the project locally?",
  ];

  let aiModelUsed: string | null = null;
  try {
    const aiResult = await generateArchitectureAndSummary({
      repoName: bundle.repository.fullName,
      description: bundle.repository.description,
      language: bundle.repository.language,
      topics: bundle.repository.topics,
      files: staticResult.files.map((f) => ({
        path: f.path,
        content: f.content,
        layer: f.layer,
        imports: f.imports,
      })),
      cycles: staticResult.cycles,
    });
    aiModelUsed = aiResult.modelUsed;
    const d = aiResult.data;
    const respMap = new Map(d.responsibilities.map((r) => [r.path, r.responsibility]));
    for (const file of staticResult.files) {
      file.responsibility = respMap.get(file.path);
    }
    architecture = {
      summary: d.summary,
      problemSolved: d.problemSolved,
      intendedUsers: d.intendedUsers,
      componentInteractions: d.componentInteractions,
      startExploringHere: d.startExploringHere,
      architecturalPatterns: d.architecturalPatterns,
      techStack: d.techStack,
      entryPoints: d.entryPoints.length ? d.entryPoints : architecture.entryPoints,
      coreModules: d.coreModules,
      sharedUtilities: d.sharedUtilities,
      authArchitecture: d.authArchitecture,
      dataFlow: d.dataFlow,
      serviceBoundaries: d.serviceBoundaries,
      externalIntegrations: d.externalIntegrations,
      tightCoupling: d.tightCoupling,
      bottlenecks: d.bottlenecks,
      refactoringOpportunities: d.refactoringOpportunities,
      codeSmells: d.codeSmells,
      confidence: d.confidence,
      citations: validateCitations(d.citations, staticResult.files),
    };
    if (d.suggestedQuestions.length > 0) {
      suggestedQuestions = d.suggestedQuestions.slice(0, 8);
    }
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : "provider unavailable";
    const cleanReason = rawMsg.includes("{") ? "API auth or quota issue" : rawMsg.slice(0, 120);
    warnings.push(
      `Gemini narrative temporarily unavailable (${cleanReason}); deterministic static analysis, dependency graph, and GitHub telemetry remain available.`,
    );
    failedOperations.push("Gemini architecture summary unavailable");
  }
  completedStages.push("gemini");

  pushStage("ready", "Preparing intelligence workspace");
  completedStages.push("ready");

  return {
    repository: bundle.repository,
    tree: bundle.tree,
    files: staticResult.files,
    nodes: staticResult.nodes,
    edges: staticResult.edges,
    availableGraphModes: staticResult.availableGraphModes,
    cycles: staticResult.cycles,
    apiEndpoints,
    dependencies: osvResult.dependencies,
    securityFindings,
    staticBugCandidates,
    codeQuality,
    testing,
    contributors: bundle.contributors,
    codeownersPresent: bundle.codeownersPresent,
    commits: bundle.commits,
    issues: bundle.issues,
    pullRequests: bundle.pullRequests,
    frequentlyModifiedFiles: bundle.frequentlyModifiedFiles,
    architecture,
    suggestedQuestions,
    analysisScope: {
      indexedFiles: staticResult.files.length,
      skippedFiles: bundle.skippedFiles,
      totalTreeEntries: bundle.tree.length,
      treeTruncated: bundle.treeTruncated,
      commitSampleSize: bundle.commits.length,
      issuesSampled: bundle.issues.length,
      prsSampled: bundle.pullRequests.length,
      osvChecked: osvResult.osvChecked,
      aiModelUsed,
    },
    warnings,
  };
}

export async function POST(request: Request) {
  const rl = checkRateLimit(`analyze:${getClientIdentifier(request)}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s.` },
      { status: 429 },
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const parsed = analyzeRequestSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid repository URL." },
      { status: 400 },
    );
  }

  const target = parseGitHubRepoUrl(parsed.data.url);
  if (!target) {
    return NextResponse.json(
      { error: "Use a public GitHub repository URL like [https://github.com/owner/repository](https://github.com/owner/repository)." },
      { status: 400 },
    );
  }

  const wantsStream = parsed.data.stream === true || request.headers.get("accept")?.includes("application/x-ndjson");

  if (!wantsStream) {
    try {
      const analysis = await runFullAnalysis(target.owner, target.repo, parsed.data.branch, () => {}, request.signal);
      return NextResponse.json(analysis);
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Repository analysis failed. Try again." },
        { status: 502 },
      );
    }
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: AnalysisProgressEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // stream closed
        }
      };

      try {
        const analysis = await runFullAnalysis(
          target.owner,
          target.repo,
          parsed.data.branch,
          send,
          request.signal,
        );
        send({ type: "complete", analysis });
      } catch (error) {
        send({
          type: "error",
          error: error instanceof Error ? error.message : "Repository analysis failed.",
        });
      } finally {
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}