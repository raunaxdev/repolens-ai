import { NextResponse } from "next/server";
import { fetchRepository } from "@/lib/github";
import { generateArchitecture } from "@/lib/gemini";
import { parseDependencies } from "@/lib/parser";
import { analyzeRequestSchema, parseGitHubRepoUrl } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const parsed = analyzeRequestSchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid repository URL." }, { status: 400 });
  const target = parseGitHubRepoUrl(parsed.data.url);
  if (!target) return NextResponse.json({ error: "Use a public GitHub repository URL like https://github.com/owner/repository." }, { status: 400 });

  try {
    const fetched = await fetchRepository(target.owner, target.repo);
    if (fetched.files.length === 0) return NextResponse.json({ error: "No supported source or configuration files were found in this repository." }, { status: 422 });
    const parsedGraph = parseDependencies(fetched.files);
    const warnings: string[] = [...fetched.fileWarnings];
    if (fetched.treeTruncated) warnings.push("GitHub truncated the repository tree. The graph reflects the files GitHub returned.");

    let architecture: { summary: string | null; techStack: string[]; entryPoints: string[]; codeSmells: string[] } = {
      summary: null,
      techStack: [],
      entryPoints: [],
      codeSmells: [],
    };
    try {
      const generated = await generateArchitecture(parsedGraph.files.map(({ path, content }) => ({ path, content })));
      architecture = {
        summary: String(generated.summary),
        techStack: Array.isArray(generated.techStack) ? generated.techStack.map(String) : [],
        entryPoints: Array.isArray(generated.entryPoints) ? generated.entryPoints.map(String) : [],
        codeSmells: Array.isArray(generated.codeSmells) ? generated.codeSmells.map(String) : [],
      };
      if (Array.isArray(generated.responsibilities)) {
        const responsibilities = new Map<string, string>(generated.responsibilities.map((item: { path: string; responsibility: string }) => [item.path, item.responsibility]));
        for (const file of parsedGraph.files) file.responsibility = responsibilities.get(file.path);
      }
    } catch (error) {
      warnings.push(error instanceof Error ? error.message : "Architectural AI summary could not be generated.");
    }

    return NextResponse.json({ ...fetched, ...parsedGraph, architecture, warnings });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Repository analysis failed. Try again." }, { status: 502 });
  }
}
