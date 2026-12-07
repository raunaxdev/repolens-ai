import { NextResponse } from "next/server";
import { auditDiff } from "@/lib/gemini";
import { fetchPullRequestDiff } from "@/lib/github";
import { auditOutputSchema, auditRequestSchema, parseGitHubPrUrl } from "@/lib/validation";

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
  const parsed = auditRequestSchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Enter a pull request URL or diff." }, { status: 400 });

  try {
    let diff: string;
    const pr = parseGitHubPrUrl(parsed.data.input);
    if (parsed.data.input.startsWith("https://github.com/")) {
      if (!pr) return NextResponse.json({ error: "Use a pull request URL like https://github.com/owner/repository/pull/42." }, { status: 400 });
      diff = await fetchPullRequestDiff(pr.owner, pr.repo, pr.number);
    } else {
      diff = parsed.data.input;
      if (!diff.includes("diff --git ") && !diff.startsWith("--- ")) {
        return NextResponse.json({ error: "The pasted text does not look like a git diff. Include diff --git or --- file headers." }, { status: 400 });
      }
    }
    const result = auditOutputSchema.parse(await auditDiff(diff));
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "The diff could not be audited." }, { status: 502 });
  }
}
