import { NextResponse } from "next/server";
import { auditDiffWithGemini } from "@/lib/gemini";
import { fetchCompareDiff, fetchPullRequestAuditData } from "@/lib/github";
import { checkRateLimit, getClientIdentifier, redactSecrets } from "@/lib/security";
import { auditRequestSchema, parseGitHubPrUrl } from "@/lib/validation";
import type { AuditResult } from "@/types/repo";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

function extractDiffPaths(diff: string): string[] {
  const paths = new Set<string>();
  const matches = diff.matchAll(/^(?:diff --git a\/.+? b\/(.+)|(?:\+\+\+) b\/(.+))$/gm);
  for (const m of matches) {
    const p = (m[1] ?? m[2])?.trim();
    if (p && p !== "/dev/null") paths.add(p);
  }
  return [...paths];
}

function traceImpactFromGraph(
  changedPaths: string[],
  repo?: {
    edges?: Array<{ source: string; target: string }>;
    endpoints?: Array<{ method: string; path: string; handlerFile: string }>;
    testFiles?: string[];
  },
) {
  if (!repo?.edges || changedPaths.length === 0) return undefined;

  const reverseDeps = new Map<string, string[]>();
  for (const edge of repo.edges) {
    if (!reverseDeps.has(edge.target)) reverseDeps.set(edge.target, []);
    reverseDeps.get(edge.target)!.push(edge.source);
  }

  const changedSet = new Set(changedPaths);
  const directSet = new Set<string>();
  for (const ch of changedPaths) {
    for (const dependent of reverseDeps.get(ch) ?? []) {
      if (!changedSet.has(dependent)) directSet.add(dependent);
    }
  }

  const indirectSet = new Set<string>();
  const queue = [...directSet];
  let steps = 0;
  while (queue.length > 0 && steps < 100) {
    steps++;
    const curr = queue.shift()!;
    for (const nextDep of reverseDeps.get(curr) ?? []) {
      if (!changedSet.has(nextDep) && !directSet.has(nextDep) && !indirectSet.has(nextDep)) {
        indirectSet.add(nextDep);
        queue.push(nextDep);
      }
    }
  }

  const affectedAll = new Set([...changedSet, ...directSet, ...indirectSet]);
  const impactedEndpoints = (repo.endpoints ?? [])
    .filter((ep) => affectedAll.has(ep.handlerFile))
    .map((ep) => `${ep.method} ${ep.path} (${ep.handlerFile})`);

  const relatedTests = (repo.testFiles ?? [])
    .filter((t) => {
      if (affectedAll.has(t)) return true;
      const stem = (t.split("/").pop() ?? "").replace(/\.(test|spec|e2e)\.[^.]+$/i, "").toLowerCase();
      return stem.length > 2 && [...affectedAll].some((a) => a.toLowerCase().includes(stem));
    })
    .slice(0, 12);

  return {
    directlyAffected: [...directSet].slice(0, 20),
    indirectlyAffected: [...indirectSet].slice(0, 30),
    impactedEndpoints: impactedEndpoints.slice(0, 15),
    relatedTests,
  };
}

export async function POST(request: Request) {
  const rl = checkRateLimit(`audit:${getClientIdentifier(request)}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s.` }, { status: 429 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const parsed = auditRequestSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Enter a pull request URL, branch compare, or git diff." },
      { status: 400 },
    );
  }

  try {
    let diff = "";
    let prMetadata: AuditResult["prMetadata"] | undefined;

    if (parsed.data.mode === "compare" && parsed.data.compare && parsed.data.repository) {
      diff = await fetchCompareDiff(
        parsed.data.repository.owner,
        parsed.data.repository.name,
        parsed.data.compare.base,
        parsed.data.compare.head,
      );
    } else if (parsed.data.input.startsWith("https://github.com/")) {
      const pr = parseGitHubPrUrl(parsed.data.input);
      if (!pr) {
        return NextResponse.json(
          { error: "Use a pull request URL like https://github.com/owner/repository/pull/42." },
          { status: 400 },
        );
      }
      const fetchedPr = await fetchPullRequestAuditData(pr.owner, pr.repo, pr.number);
      diff = fetchedPr.diff;
      prMetadata = fetchedPr.prMetadata;
    } else {
      diff = redactSecrets(parsed.data.input);
      if (!diff.includes("diff --git ") && !diff.startsWith("--- ") && !diff.includes("\n--- ")) {
        return NextResponse.json(
          { error: "The pasted text does not look like a git diff. Include diff --git or --- file headers." },
          { status: 400 },
        );
      }
    }

    const changedPaths = extractDiffPaths(diff);
    const impactTrace = traceImpactFromGraph(changedPaths, parsed.data.repository);

    const repoContext = impactTrace
      ? `Changed files: ${changedPaths.join(", ")}\nDirectly dependent files: ${impactTrace.directlyAffected.join(", ") || "None"}\nImpacted endpoints: ${impactTrace.impactedEndpoints.join(", ") || "None"}`
      : undefined;

    const aiResult = await auditDiffWithGemini({ diff, repoContext });

    const response: AuditResult = {
      prMetadata,
      diff,
      ...aiResult.data,
      impactTrace,
    };
    return NextResponse.json(response);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "The diff could not be audited." },
      { status: 502 },
    );
  }
}
