import { NextResponse } from "next/server";
import {
  analyzeContributorsWithGemini,
  analyzeImpactWithGemini,
  detectBugsWithGemini,
  explainEndpointWithGemini,
  explainFileWithGemini,
  generateDocumentationWithGemini,
  generateOnboardingWithGemini,
  investigateIssueWithGemini,
  summarizeCommitWithGemini,
  validateCitations,
} from "@/lib/gemini";
import { checkRateLimit, getClientIdentifier } from "@/lib/security";
import { intelligenceRequestSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const rl = checkRateLimit(`intel:${getClientIdentifier(request)}`, 35, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s.` }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const parsed = intelligenceRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid intelligence request." }, { status: 400 });
  }

  const { task, repository, payload } = parsed.data;
  const repoName = `${repository.owner}/${repository.name}`;

  try {
    switch (task) {
      case "explain-file": {
        const filePath = String(payload.filePath ?? "");
        const content = String(payload.content ?? "");
        if (!filePath || !content) return NextResponse.json({ error: "filePath and content are required." }, { status: 400 });
        const result = await explainFileWithGemini({
          repoName,
          filePath,
          content,
          imports: Array.isArray(payload.imports) ? payload.imports.map(String) : [],
          importedBy: Array.isArray(payload.importedBy) ? payload.importedBy.map(String) : [],
          action: payload.action ? String(payload.action) : undefined,
          selectedSnippet: payload.selectedSnippet ? String(payload.selectedSnippet) : undefined,
        });
        return NextResponse.json({ result: result.data, modelUsed: result.modelUsed });
      }

      case "bugs": {
        const files = Array.isArray(payload.files)
          ? (payload.files as Array<{ path: string; content: string }>).filter((f) => f.path && f.content)
          : [];
        if (files.length === 0) return NextResponse.json({ error: "Source files are required." }, { status: 400 });
        const result = await detectBugsWithGemini({ repoName, files });
        const validPaths = new Set(files.map((f) => f.path));
        const filteredFindings = result.data.findings.filter((f) => validPaths.has(f.filePath));
        return NextResponse.json({
          result: { summary: result.data.summary, findings: filteredFindings },
          modelUsed: result.modelUsed,
        });
      }

      case "issue-investigation": {
        const issue = payload.issue as { number: number; title: string; body: string; comments: Array<{ author: string; body: string }> } | undefined;
        const candidateFiles = Array.isArray(payload.candidateFiles)
          ? (payload.candidateFiles as Array<{ path: string; content: string }>)
          : [];
        if (!issue?.number || !issue.title) return NextResponse.json({ error: "Issue details required." }, { status: 400 });
        const result = await investigateIssueWithGemini({ repoName, issue, candidateFiles });
        const validPaths = new Set(candidateFiles.map((f) => f.path));
        return NextResponse.json({
          result: {
            ...result.data,
            relatedFiles: result.data.relatedFiles.filter((r) => validPaths.has(r.path)),
          },
          modelUsed: result.modelUsed,
        });
      }

      case "commit-summary": {
        const commit = payload.commit as {
          sha: string;
          message: string;
          authorName: string;
          files: Array<{ filename: string; status: string; patch?: string }>;
        } | undefined;
        if (!commit?.sha) return NextResponse.json({ error: "Commit details required." }, { status: 400 });
        const result = await summarizeCommitWithGemini({ repoName, commit });
        return NextResponse.json({ result: result.data, modelUsed: result.modelUsed });
      }

      case "impact-analysis": {
        const targetPath = String(payload.targetPath ?? "");
        if (!targetPath) return NextResponse.json({ error: "targetPath is required." }, { status: 400 });
        const result = await analyzeImpactWithGemini({
          repoName,
          targetPath,
          directlyAffected: Array.isArray(payload.directlyAffected) ? payload.directlyAffected.map(String) : [],
          indirectlyAffected: Array.isArray(payload.indirectlyAffected) ? payload.indirectlyAffected.map(String) : [],
          impactedEndpoints: Array.isArray(payload.impactedEndpoints) ? payload.impactedEndpoints.map(String) : [],
          relatedTests: Array.isArray(payload.relatedTests) ? payload.relatedTests.map(String) : [],
          targetContent: payload.targetContent ? String(payload.targetContent) : undefined,
        });
        return NextResponse.json({ result: result.data, modelUsed: result.modelUsed });
      }

      case "onboarding": {
        const experienceLevel = String(payload.experienceLevel ?? "Mid-level");
        const files = Array.isArray(payload.files) ? (payload.files as Array<{ path: string; content: string }>) : [];
        const openIssues = Array.isArray(payload.openIssues)
          ? (payload.openIssues as Array<{ number: number; title: string; labels: string[] }>)
          : [];
        if (files.length === 0) return NextResponse.json({ error: "Repository files required." }, { status: 400 });
        const result = await generateOnboardingWithGemini({ repoName, experienceLevel, files, openIssues });
        return NextResponse.json({ result: result.data, modelUsed: result.modelUsed });
      }

      case "documentation": {
        const docType = (payload.docType as "architecture" | "api-reference" | "module-guide" | "contributing") ?? "architecture";
        const files = Array.isArray(payload.files) ? (payload.files as Array<{ path: string; content: string }>) : [];
        if (files.length === 0) return NextResponse.json({ error: "Repository files required." }, { status: 400 });
        const result = await generateDocumentationWithGemini({
          repoName,
          docType,
          targetModule: payload.targetModule ? String(payload.targetModule) : undefined,
          files,
        });
        return NextResponse.json({ result: result.data, modelUsed: result.modelUsed });
      }

      case "contributor-insights": {
        const contributors = Array.isArray(payload.contributors)
          ? (payload.contributors as Array<{ login: string; commits: number; percentage: number; topModules: string[]; codeownersPatterns: string[] }>)
          : [];
        if (contributors.length === 0) return NextResponse.json({ error: "Contributor data required." }, { status: 400 });
        const result = await analyzeContributorsWithGemini({
          repoName,
          contributors,
          codeownersPresent: Boolean(payload.codeownersPresent),
        });
        return NextResponse.json({ result: result.data, modelUsed: result.modelUsed });
      }

      case "explain-endpoint": {
        const endpoint = payload.endpoint as { method: string; path: string; handlerFile: string; framework: string } | undefined;
        const files = Array.isArray(payload.files) ? (payload.files as Array<{ path: string; content: string }>) : [];
        if (!endpoint?.handlerFile) return NextResponse.json({ error: "Endpoint metadata required." }, { status: 400 });
        const result = await explainEndpointWithGemini({ repoName, endpoint, files });
        return NextResponse.json({
          result: { ...result.data, citations: validateCitations(result.data.citations, files) },
          modelUsed: result.modelUsed,
        });
      }
    }
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "AI analysis request failed." },
      { status: 502 },
    );
  }
}
