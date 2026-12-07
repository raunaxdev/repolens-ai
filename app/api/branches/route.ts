import { NextResponse } from "next/server";
import { fetchBranches } from "@/lib/github";
import { checkRateLimit, getClientIdentifier } from "@/lib/security";
import { parseGitHubRepoUrl } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const rl = checkRateLimit(`branches:${getClientIdentifier(request)}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded. Please wait before fetching branches again." }, { status: 429 });
  }

  const { searchParams } = new URL(request.url);
  const rawUrl = searchParams.get("url");
  const ownerParam = searchParams.get("owner");
  const repoParam = searchParams.get("repo");

  const target = rawUrl
    ? parseGitHubRepoUrl(rawUrl)
    : ownerParam && repoParam
      ? { owner: ownerParam.trim(), repo: repoParam.trim() }
      : null;

  if (!target) {
    return NextResponse.json({ error: "Provide a valid public GitHub repository URL." }, { status: 400 });
  }

  try {
    const branches = await fetchBranches(target.owner, target.repo);
    return NextResponse.json({ branches });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not fetch branches." },
      { status: 502 },
    );
  }
}
