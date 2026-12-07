import { NextResponse } from "next/server";
import { classifyLayer, detectLanguage, extractSymbolsAndMetrics, isConfigFile, isEntryPointFile, isTestFile } from "@/lib/analyzer/parser";
import { fetchSingleFileContent } from "@/lib/github";
import { checkRateLimit, getClientIdentifier } from "@/lib/security";
import { fileFetchRequestSchema } from "@/lib/validation";
import type { RepoFile } from "@/types/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const rl = checkRateLimit(`file:${getClientIdentifier(request)}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s.` }, { status: 429 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const parsed = fileFetchRequestSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid file request." }, { status: 400 });
  }

  const { owner, repo, ref, path } = parsed.data;
  try {
    const raw = await fetchSingleFileContent(owner, repo, ref, path);
    const metrics = extractSymbolsAndMetrics(path, raw.content);
    const file: RepoFile = {
      path: raw.path,
      content: raw.content,
      lineCount: raw.content.split("\n").length,
      sizeBytes: raw.sizeBytes,
      language: detectLanguage(path),
      imports: [],
      unresolvedImports: [],
      exports: metrics.exports,
      symbols: metrics.symbols,
      layer: classifyLayer(path, raw.content),
      complexityScore: metrics.complexityScore,
      largeFunctions: metrics.largeFunctions,
      todos: metrics.todos,
      hasErrorHandling: metrics.hasErrorHandling,
      isTest: isTestFile(path),
      isEntryPoint: isEntryPointFile(path),
      isConfig: isConfigFile(path),
      truncated: raw.truncated,
    };
    return NextResponse.json({ file });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load file from GitHub." },
      { status: 502 },
    );
  }
}
