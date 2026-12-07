import { NextResponse } from "next/server";
import { retrieveRelevantContext } from "@/lib/analyzer/retrieval";
import { answerRepositoryQuestion, validateCitations } from "@/lib/gemini";
import { checkRateLimit, getClientIdentifier } from "@/lib/security";
import { chatRequestSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const rl = checkRateLimit(`chat:${getClientIdentifier(request)}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s.` }, { status: 429 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const parsed = chatRequestSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid repository question." }, { status: 400 });
  }

  const { question, repository, scope, history, files } = parsed.data;
  const retrieved = retrieveRelevantContext(question, files, {
    scopeKind: scope?.kind,
    scopeTarget: scope?.target,
    maxChunks: 10,
    maxTotalChars: 42_000,
  });

  if (retrieved.length === 0) {
    return NextResponse.json(
      { error: "No indexed files matched that question. Try mentioning a file with @filename or a symbol name." },
      { status: 422 },
    );
  }

  const scopeDescription = scope
    ? `${scope.kind}${scope.target ? ` (${scope.target})` : ""}`
    : "entire indexed repository";

  const extraContextParts: string[] = [];
  if (scope?.snippet) extraContextParts.push(`Selected Code Snippet:\n${scope.snippet}`);
  if (scope?.extraContext) extraContextParts.push(scope.extraContext);

  try {
    const aiResult = await answerRepositoryQuestion({
      repository: `${repository.owner}/${repository.name}`,
      question,
      scopeDescription,
      history,
      chunks: retrieved,
      extraContext: extraContextParts.join("\n\n") || undefined,
    });

    const data = aiResult.data;
    const validCitations = validateCitations(data.citations, files).map((c) => {
      const matchedChunk = retrieved.find((r) => r.path === c.path);
      return {
        path: c.path,
        startLine: c.startLine ?? matchedChunk?.startLine,
        endLine: c.endLine ?? matchedChunk?.endLine,
      };
    });

    const combinedAnswer = [
      data.directAnswer,
      data.technicalExplanation ? `\n\n### Technical Explanation\n${data.technicalExplanation}` : "",
      data.implementationDetails ? `\n\n### Implementation Details\n${data.implementationDetails}` : "",
    ]
      .join("")
      .trim();

    return NextResponse.json({
      answer: combinedAnswer,
      directAnswer: data.directAnswer,
      technicalExplanation: data.technicalExplanation,
      implementationDetails: data.implementationDetails,
      uncertainty: data.uncertainty,
      suggestedNextSteps: data.suggestedNextSteps.slice(0, 4),
      citations: validCitations,
      retrievedFiles: retrieved.map((r) => ({
        path: r.path,
        startLine: r.startLine,
        endLine: r.endLine,
        score: r.score,
      })),
      mermaidDiagram: data.mermaidDiagram || null,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Repository question could not be answered." },
      { status: 502 },
    );
  }
}
