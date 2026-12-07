import { NextResponse } from "next/server";
import { fetchCommitDetail, fetchCompareDiff, fetchIssueComments, fetchPullRequestAuditData } from "@/lib/github";
import { checkRateLimit, getClientIdentifier } from "@/lib/security";
import { githubDetailRequestSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const rl = checkRateLimit(`gh-detail:${getClientIdentifier(request)}`, 45, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s.` }, { status: 429 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const parsed = githubDetailRequestSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid detail request." }, { status: 400 });
  }

  const { kind, owner, repo, sha, number, base, head } = parsed.data;
  try {
    if (kind === "commit") {
      if (!sha) return NextResponse.json({ error: "Commit SHA is required." }, { status: 400 });
      const commit = await fetchCommitDetail(owner, repo, sha);
      return NextResponse.json({ commit });
    }
    if (kind === "pull") {
      if (!number) return NextResponse.json({ error: "Pull request number is required." }, { status: 400 });
      const pull = await fetchPullRequestAuditData(owner, repo, number);
      return NextResponse.json({ pull });
    }
    if (kind === "issue") {
      if (!number) return NextResponse.json({ error: "Issue number is required." }, { status: 400 });
      const issue = await fetchIssueComments(owner, repo, number);
      return NextResponse.json({ issue });
    }
    if (!base || !head) return NextResponse.json({ error: "Base and head refs are required." }, { status: 400 });
    const diff = await fetchCompareDiff(owner, repo, base, head);
    return NextResponse.json({ diff });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load GitHub details." },
      { status: 502 },
    );
  }
}
