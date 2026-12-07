import { assertApprovedGitHubApiUrl, redactSecrets } from "@/lib/security";
import type {
  CommitDetail,
  CommitInfo,
  ContributorInfo,
  IssueInfo,
  MetricAvailability,
  PullRequestInfo,
  RepositoryMetadata,
  RepositoryRelease,
  TreeEntry,
} from "@/types/repo";

const API_ROOT = "https://api.github.com";
const MAX_FILE_BYTES = 120_000;
const MAX_FILE_CHARS = 18_000;
const MAX_INGESTED_FILES = 60;
const FETCH_CONCURRENCY = 8;

type GitHubRepoResponse = {
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  stargazers_count: number;
  forks_count: number;
  subscribers_count?: number;
  watchers_count: number;
  open_issues_count: number;
  language: string | null;
  default_branch: string;
  private: boolean;
  archived: boolean;
  fork: boolean;
  topics?: string[];
  license?: { spdx_id?: string; name?: string } | null;
  created_at: string;
  updated_at: string;
  size: number;
  owner: { login: string; avatar_url: string };
};

type GitHubTreeEntry = { path: string; type: string; size?: number };

export async function githubFetch(
  url: string,
  accept = "application/vnd.github+json",
  options?: { allowNotFound?: boolean; signal?: AbortSignal },
): Promise<Response> {
  assertApprovedGitHubApiUrl(url);
  const token = process.env.GITHUB_TOKEN?.trim();
  const buildHeaders = (withToken: boolean): HeadersInit => ({
    Accept: accept,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "RepoLens-AI/2.0",
    ...(withToken && token ? { Authorization: `Bearer ${token}` } : {}),
  });

  let response: Response;
  try {
    response = await fetch(url, {
      headers: buildHeaders(true),
      signal: options?.signal,
      next: { revalidate: 60 },
    });
    if (response.status === 401 && token) {
      response = await fetch(url, {
        headers: buildHeaders(false),
        signal: options?.signal,
        next: { revalidate: 60 },
      });
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new Error("GitHub could not be reached. Check your network connection and try again.");
  }

  if (response.status === 404) {
    if (options?.allowNotFound) return response;
    throw new Error("Repository, branch, or resource not found. Confirm the URL and that it is public.");
  }
  if (response.status === 409) {
    throw new Error("This repository appears to be empty (no commits yet).");
  }
  if (response.status === 403 || response.status === 429) {
    const reset = response.headers.get("x-ratelimit-reset");
    const resetMessage = reset
      ? ` Try again after ${new Date(Number(reset) * 1000).toLocaleTimeString()}.`
      : " Try again later or configure GITHUB_TOKEN on the server.";
    throw new Error(`GitHub API rate limit reached.${resetMessage}`);
  }
  if (!response.ok) {
    throw new Error(`GitHub request failed with status ${response.status}.`);
  }
  return response;
}

async function safeJsonFetch<T>(url: string, fallback: T, signal?: AbortSignal): Promise<{ data: T; ok: boolean; remaining: number | null }> {
  try {
    const res = await githubFetch(url, "application/vnd.github+json", { allowNotFound: true, signal });
    const remainingHeader = res.headers.get("x-ratelimit-remaining");
    const remaining = remainingHeader !== null ? Number(remainingHeader) : null;
    if (!res.ok) return { data: fallback, ok: false, remaining };
    return { data: (await res.json()) as T, ok: true, remaining };
  } catch {
    return { data: fallback, ok: false, remaining: null };
  }
}

export async function fetchBranches(owner: string, repo: string): Promise<string[]> {
  const { data } = await safeJsonFetch<Array<{ name: string }>>(
    `${API_ROOT}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches?per_page=100`,
    [],
  );
  return data.map((b) => b.name).filter(Boolean);
}

function fileRelevanceScore(path: string): number {
  const lower = path.toLowerCase();
  const base = lower.split("/").pop() ?? lower;

  if (base === "readme.md" || base === "readme") return 0;
  if (/^(package\.json|pyproject\.toml|requirements\.txt|cargo\.toml|go\.mod|pom\.xml|build\.gradle(\.kts)?|composer\.json|gemfile)$/.test(base)) {
    return 1;
  }
  if (/^(tsconfig\.json|jsconfig\.json|next\.config\.|vite\.config\.|vitest\.config\.|jest\.config\.|dockerfile|docker-compose\.ya?ml|coverage-summary\.json)/.test(base)) {
    return 2;
  }
  if (/^(index|main|app|server|cli|mod|lib)\.(tsx?|jsx?|mjs|cjs|py|go|rs|java|kt)$/.test(base)) return 3;
  if (/\/route\.(ts|tsx|js|jsx|mjs)$/.test(lower)) return 4;
  if (/(^|\/)(src|app|pages|api|routes|controllers|services|lib|core|packages|cmd|internal)\//.test(lower)) return 5;
  if (/\.(tsx?|jsx?|mjs|cjs|py|go|rs|java|kt|vue|svelte|prisma|sql)$/.test(lower)) return 6;
  if (/\.(test|spec)\.[a-z0-9]+$/i.test(lower)) return 7;
  return 8;
}

function isSupportedTreeFile(path: string): boolean {
  const lower = path.toLowerCase();
  const base = lower.split("/").pop() ?? lower;

  // Exclude secret files, dependencies, build artifacts, lockfiles, and binaries
  if (/(^|\/)\.env(\.|$)/i.test(lower) && !/\.env\.example$/i.test(lower)) return false;
  if (/(^|\/)(node_modules|vendor|dist|build|out|target|\.next|\.git|\.venv|venv|__pycache__|\.pytest_cache|assets?|static|public\/images)(\/|$)/i.test(lower)) {
    return false;
  }
  if (/(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|cargo\.lock|poetry\.lock|pipfile\.lock|uv\.lock|go\.sum|composer\.lock|gemfile\.lock)$/i.test(lower)) {
    return false;
  }
  if (base === "dockerfile" || base === "makefile" || base === "codeowners" || base === ".env.example") return true;
  return /\.(tsx?|jsx?|mjs|cjs|py|go|rs|java|kt|php|rb|vue|svelte|json|toml|ya?ml|md|mdx|sql|prisma|css|scss|sh|txt)$/i.test(lower);
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return results;
}

function parseCodeowners(content: string): Array<{ pattern: string; owners: string[] }> {
  const rules: Array<{ pattern: string; owners: string[] }> = [];
  for (const raw of content.split("\n")) {
    const line = raw.split("#")[0]?.trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;
    const pattern = parts[0];
    const owners = parts.slice(1).map((o) => o.replace(/^@/, ""));
    rules.push({ pattern, owners });
  }
  return rules;
}

function classifyCommitType(message: string): string {
  const lower = message.toLowerCase();
  if (/^feat(\(|:|\s)/.test(lower)) return "feat";
  if (/^fix(\(|:|\s)/.test(lower)) return "fix";
  if (/^refactor(\(|:|\s)/.test(lower)) return "refactor";
  if (/^docs?(\(|:|\s)/.test(lower)) return "docs";
  if (/^test(\(|:|\s)/.test(lower)) return "test";
  if (/^chore(\(|:|\s)|^build(\(|:|\s)|^ci(\(|:|\s)/.test(lower)) return "chore";
  if (/^merge\s/i.test(lower)) return "merge";
  return "other";
}

function classifyIssueCategory(title: string, labels: string[]): string {
  const combined = `${title} ${labels.join(" ")}`.toLowerCase();
  if (/(bug|crash|error|exception|fail|broken|regression)/.test(combined)) return "Bug";
  if (/(security|vuln|cve|auth|xss|csrf)/.test(combined)) return "Security";
  if (/(feature|enhancement|proposal|request)/.test(combined)) return "Feature";
  if (/(doc|readme|guide)/.test(combined)) return "Documentation";
  if (/(perf|performance|slow|memory)/.test(combined)) return "Performance";
  return "General";
}

export type FetchedRepositoryBundle = {
  repository: RepositoryMetadata;
  tree: TreeEntry[];
  rawFiles: Array<{ path: string; content: string; sizeBytes: number; truncated: boolean }>;
  skippedFiles: number;
  fileWarnings: string[];
  treeTruncated: boolean;
  contributors: ContributorInfo[];
  codeownersPresent: boolean;
  commits: CommitInfo[];
  issues: IssueInfo[];
  pullRequests: PullRequestInfo[];
  frequentlyModifiedFiles: Array<{ path: string; modifications: number }>;
};

export async function fetchRepositoryBundle(
  owner: string,
  name: string,
  requestedBranch?: string,
  onProgress?: (event: {
    stage: "connecting" | "metadata" | "branch" | "tree" | "indexing" | "history";
    label: string;
    filesIndexed?: number;
    skippedFiles?: number;
    failedOperations?: string[];
    metadataPartial?: Partial<RepositoryMetadata>;
  }) => void,
  signal?: AbortSignal,
): Promise<FetchedRepositoryBundle> {
  const encodedOwner = encodeURIComponent(owner);
  const encodedRepo = encodeURIComponent(name);
  const baseRepoUrl = `${API_ROOT}/repos/${encodedOwner}/${encodedRepo}`;
  const failedOperations: string[] = [];

  onProgress?.({ stage: "connecting", label: "Connecting to GitHub API" });
  const repoResponse = await githubFetch(baseRepoUrl, "application/vnd.github+json", { signal });
  const repoJson = (await repoResponse.json()) as GitHubRepoResponse;

  if (repoJson.private) {
    throw new Error("Only public GitHub repositories can be analyzed.");
  }

  onProgress?.({ stage: "metadata", label: "Retrieving repository metadata & languages" });
  const [branchesRes, languagesRes, releasesRes] = await Promise.all([
    safeJsonFetch<Array<{ name: string }>>(`${baseRepoUrl}/branches?per_page=100`, [], signal),
    safeJsonFetch<Record<string, number>>(`${baseRepoUrl}/languages`, {}, signal),
    safeJsonFetch<Array<{ tag_name: string; name: string | null; published_at: string | null; html_url: string; prerelease: boolean }>>(
      `${baseRepoUrl}/releases?per_page=10`,
      [],
      signal,
    ),
  ]);

  const branches = branchesRes.data.map((b) => b.name).filter(Boolean);
  const selectedBranch = requestedBranch?.trim() || repoJson.default_branch;

  if (requestedBranch && branches.length > 0 && !branches.includes(requestedBranch)) {
    throw new Error(`Branch "${requestedBranch}" was not found in ${owner}/${repoJson.name}.`);
  }

  onProgress?.({ stage: "branch", label: `Resolving branch "${selectedBranch}" and commit SHA` });
  const headCommitsRes = await githubFetch(
    `${baseRepoUrl}/commits?sha=${encodeURIComponent(selectedBranch)}&per_page=50`,
    "application/vnd.github+json",
    { signal },
  );
  const commitsPayload = (await headCommitsRes.json()) as Array<{
    sha: string;
    html_url: string;
    commit: { message: string; author?: { name?: string; date?: string }; committer?: { date?: string } };
    author?: { login?: string; avatar_url?: string } | null;
    parents?: Array<{ sha: string }>;
  }>;

  const headCommit = commitsPayload[0];
  if (!headCommit?.sha) {
    throw new Error("Could not resolve a commit SHA for the selected branch.");
  }

  const latestReleaseRaw = releasesRes.data[0];
  const latestRelease: RepositoryRelease | null = latestReleaseRaw
    ? {
        tagName: latestReleaseRaw.tag_name,
        name: latestReleaseRaw.name,
        publishedAt: latestReleaseRaw.published_at,
        url: latestReleaseRaw.html_url,
        prerelease: latestReleaseRaw.prerelease,
      }
    : null;

  onProgress?.({
    stage: "branch",
    label: `Resolved ${selectedBranch} @ ${headCommit.sha.slice(0, 7)}`,
    metadataPartial: {
      owner: repoJson.owner.login,
      ownerAvatar: repoJson.owner.avatar_url,
      name: repoJson.name,
      fullName: repoJson.full_name,
      url: repoJson.html_url,
      description: repoJson.description,
      visibility: "public",
      isArchived: repoJson.archived,
      isFork: repoJson.fork,
      topics: repoJson.topics ?? [],
      language: repoJson.language,
      languages: languagesRes.data,
      license: repoJson.license?.spdx_id && repoJson.license.spdx_id !== "NOASSERTION" ? repoJson.license.spdx_id : repoJson.license?.name ?? null,
      defaultBranch: repoJson.default_branch,
      selectedBranch,
      branches: branches.length ? branches : [selectedBranch],
      commitSha: headCommit.sha,
      lastCommit: headCommit.commit?.committer?.date ?? headCommit.commit?.author?.date ?? null,
      createdAt: repoJson.created_at,
      updatedAt: repoJson.updated_at,
      sizeKb: repoJson.size,
      stars: repoJson.stargazers_count,
      forks: repoJson.forks_count,
      watchers: repoJson.subscribers_count ?? repoJson.watchers_count,
      latestRelease,
    },
  });

  onProgress?.({ stage: "tree", label: "Scanning recursive repository tree" });
  const treeRes = await githubFetch(
    `${baseRepoUrl}/git/trees/${encodeURIComponent(headCommit.sha)}?recursive=1`,
    "application/vnd.github+json",
    { signal },
  );
  const treePayload = (await treeRes.json()) as { tree?: GitHubTreeEntry[]; truncated?: boolean };
  const tree: TreeEntry[] = (treePayload.tree ?? []).map((entry) => ({
    path: entry.path,
    type: entry.type === "tree" ? "tree" : "blob",
    size: entry.size,
  }));

  const blobEntries = tree.filter((e) => e.type === "blob");
  const supportedBlobs = blobEntries
    .filter((e) => (e.size ?? 0) <= MAX_FILE_BYTES && isSupportedTreeFile(e.path))
    .sort((a, b) => fileRelevanceScore(a.path) - fileRelevanceScore(b.path) || a.path.localeCompare(b.path));

  const candidates = supportedBlobs.slice(0, MAX_INGESTED_FILES);
  const skippedFiles = Math.max(0, blobEntries.length - candidates.length);

  onProgress?.({
    stage: "indexing",
    label: `Indexing ${candidates.length} prioritized source & manifest files`,
    filesIndexed: 0,
    skippedFiles,
  });

  let indexedSoFar = 0;
  const fileWarnings: string[] = [];
  const fetchedFiles = await mapWithConcurrency(candidates, FETCH_CONCURRENCY, async (entry) => {
    try {
      const encodedPath = entry.path.split("/").map(encodeURIComponent).join("/");
      const res = await githubFetch(
        `${baseRepoUrl}/contents/${encodedPath}?ref=${encodeURIComponent(headCommit.sha)}`,
        "application/vnd.github.raw+json",
        { signal },
      );
      const rawText = await res.text();
      if (rawText.includes("\u0000")) {
        fileWarnings.push(`Skipped binary file ${entry.path}.`);
        return null;
      }
      const truncated = rawText.length > MAX_FILE_CHARS;
      const content = redactSecrets(rawText.slice(0, MAX_FILE_CHARS));
      indexedSoFar++;
      if (indexedSoFar % 8 === 0 || indexedSoFar === candidates.length) {
        onProgress?.({
          stage: "indexing",
          label: `Indexed ${indexedSoFar}/${candidates.length} files`,
          filesIndexed: indexedSoFar,
          skippedFiles,
        });
      }
      return {
        path: entry.path,
        content,
        sizeBytes: entry.size ?? rawText.length,
        truncated,
      };
    } catch (error) {
      if (error instanceof Error && (error.message.includes("rate limit") || error.name === "AbortError")) {
        throw error;
      }
      const msg = `Could not fetch ${entry.path}`;
      fileWarnings.push(msg);
      failedOperations.push(msg);
      return null;
    }
  });

  const rawFiles = fetchedFiles.filter((f): f is NonNullable<typeof f> => f !== null);

  // Fetch README if not already in rawFiles
  const readmeEntry = blobEntries.find((e) => /^readme(\.md|\.txt)?$/i.test(e.path));
  let readmeContent: string | null = rawFiles.find((f) => /^readme(\.md|\.txt)?$/i.test(f.path))?.content ?? null;
  if (!readmeContent && readmeEntry) {
    try {
      const r = await githubFetch(
        `${baseRepoUrl}/contents/${encodeURIComponent(readmeEntry.path)}?ref=${encodeURIComponent(headCommit.sha)}`,
        "application/vnd.github.raw+json",
        { allowNotFound: true, signal },
      );
      if (r.ok) readmeContent = redactSecrets((await r.text()).slice(0, 24_000));
    } catch {
      // non-fatal
    }
  }

  onProgress?.({ stage: "history", label: "Analyzing contributors, commits, issues & pull requests" });

  // Fetch contributors, open issues (filtered from PRs), PRs, and accurate counts in parallel
  const [contributorsRes, issuesRes, pullsRes, openIssuesSearchRes, openPrsSearchRes] = await Promise.all([
    safeJsonFetch<Array<{ login: string; avatar_url: string; html_url: string; contributions: number }>>(
      `${baseRepoUrl}/contributors?per_page=50`,
      [],
      signal,
    ),
    safeJsonFetch<
      Array<{
        number: number;
        title: string;
        state: "open" | "closed";
        user?: { login?: string; avatar_url?: string };
        labels?: Array<{ name?: string; color?: string }>;
        assignees?: Array<{ login?: string }>;
        comments: number;
        created_at: string;
        updated_at: string;
        html_url: string;
        body?: string | null;
        pull_request?: unknown;
      }>
    >(`${baseRepoUrl}/issues?state=all&per_page=50&sort=updated`, [], signal),
    safeJsonFetch<
      Array<{
        number: number;
        title: string;
        state: "open" | "closed";
        draft?: boolean;
        user?: { login?: string; avatar_url?: string };
        base?: { ref?: string };
        head?: { ref?: string };
        created_at: string;
        updated_at: string;
        merged_at: string | null;
        html_url: string;
        labels?: Array<{ name?: string }>;
        comments?: number;
      }>
    >(`${baseRepoUrl}/pulls?state=all&per_page=40&sort=updated`, [], signal),
    safeJsonFetch<{ total_count?: number }>(
      `${API_ROOT}/search/issues?q=${encodeURIComponent(`repo:${owner}/${repoJson.name} is:issue is:open`)}&per_page=1`,
      {},
      signal,
    ),
    safeJsonFetch<{ total_count?: number }>(
      `${API_ROOT}/search/issues?q=${encodeURIComponent(`repo:${owner}/${repoJson.name} is:pr is:open`)}&per_page=1`,
      {},
      signal,
    ),
  ]);

  if (!contributorsRes.ok) failedOperations.push("Contributors endpoint unavailable or rate-limited");
  if (!issuesRes.ok) failedOperations.push("Issues endpoint unavailable or rate-limited");
  if (!pullsRes.ok) failedOperations.push("Pull requests endpoint unavailable or rate-limited");

  // Parse CODEOWNERS if present
  const codeownersFile = rawFiles.find((f) => /^(?:\.github\/|docs\/)?CODEOWNERS$/i.test(f.path));
  const codeownersRules = codeownersFile ? parseCodeowners(codeownersFile.content) : [];

  const commits: CommitInfo[] = commitsPayload.map((c) => {
    const msg = c.commit?.message ?? "";
    const headline = msg.split("\n")[0] ?? msg;
    return {
      sha: c.sha,
      shortSha: c.sha.slice(0, 7),
      message: msg,
      headline,
      authorName: c.commit?.author?.name ?? c.author?.login ?? "Unknown",
      authorLogin: c.author?.login ?? null,
      authorAvatar: c.author?.avatar_url ?? null,
      date: c.commit?.committer?.date ?? c.commit?.author?.date ?? "",
      url: c.html_url,
      parents: (c.parents ?? []).map((p) => p.sha),
      commitType: classifyCommitType(headline),
    };
  });

  // Sample up to 8 recent commit details for file modification frequency when quota allows
  const frequentlyModifiedMap = new Map<string, number>();
  const commitQuotaOk = (contributorsRes.remaining ?? 20) > 15;
  const commitSampleLimit = commitQuotaOk ? Math.min(8, commits.length) : Math.min(3, commits.length);
  const sampledCommitDetails = await mapWithConcurrency(commits.slice(0, commitSampleLimit), 4, async (c) => {
    const res = await safeJsonFetch<{
      stats?: { additions?: number; deletions?: number };
      files?: Array<{ filename: string; additions: number; deletions: number }>;
    }>(`${baseRepoUrl}/commits/${c.sha}`, {}, signal);
    return { sha: c.sha, data: res.data };
  });

  const contributorModules = new Map<string, Map<string, number>>();
  const contributorChurn = new Map<string, { additions: number; deletions: number }>();

  for (const detail of sampledCommitDetails) {
    const commitMeta = commits.find((c) => c.sha === detail.sha);
    const files = detail.data.files ?? [];
    if (commitMeta) {
      commitMeta.filesChanged = files.length;
      commitMeta.additions = detail.data.stats?.additions ?? files.reduce((s, f) => s + f.additions, 0);
      commitMeta.deletions = detail.data.stats?.deletions ?? files.reduce((s, f) => s + f.deletions, 0);
      const login = commitMeta.authorLogin ?? commitMeta.authorName;
      if (!contributorChurn.has(login)) contributorChurn.set(login, { additions: 0, deletions: 0 });
      const churn = contributorChurn.get(login)!;
      churn.additions += commitMeta.additions ?? 0;
      churn.deletions += commitMeta.deletions ?? 0;

      if (!contributorModules.has(login)) contributorModules.set(login, new Map());
      const modMap = contributorModules.get(login)!;
      for (const f of files) {
        const mod = f.filename.includes("/") ? f.filename.split("/").slice(0, 2).join("/") : f.filename;
        modMap.set(mod, (modMap.get(mod) ?? 0) + 1);
      }
    }
    for (const f of files) {
      frequentlyModifiedMap.set(f.filename, (frequentlyModifiedMap.get(f.filename) ?? 0) + 1);
    }
  }

  const frequentlyModifiedFiles = [...frequentlyModifiedMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([path, modifications]) => ({ path, modifications }));

  // Separate real issues from pull requests
  const issues: IssueInfo[] = issuesRes.data
    .filter((item) => !item.pull_request)
    .map((item) => {
      const labelNames = (item.labels ?? []).map((l) => l.name ?? "").filter(Boolean);
      return {
        number: item.number,
        title: item.title,
        state: item.state,
        author: item.user?.login ?? "unknown",
        authorAvatar: item.user?.avatar_url ?? null,
        labels: (item.labels ?? [])
          .filter((l) => l.name)
          .map((l) => ({ name: l.name!, color: l.color ?? "64748b" })),
        assignees: (item.assignees ?? []).map((a) => a.login ?? "").filter(Boolean),
        comments: item.comments,
        createdAt: item.created_at,
        updatedAt: item.updated_at,
        url: item.html_url,
        bodyPreview: redactSecrets((item.body ?? "").slice(0, 600)),
        category: classifyIssueCategory(item.title, labelNames),
      };
    });

  const pullRequests: PullRequestInfo[] = pullsRes.data.map((pr) => ({
    number: pr.number,
    title: pr.title,
    state: pr.merged_at ? "merged" : pr.state,
    draft: Boolean(pr.draft),
    author: pr.user?.login ?? "unknown",
    authorAvatar: pr.user?.avatar_url ?? null,
    baseBranch: pr.base?.ref ?? repoJson.default_branch,
    headBranch: pr.head?.ref ?? "",
    createdAt: pr.created_at,
    updatedAt: pr.updated_at,
    mergedAt: pr.merged_at,
    url: pr.html_url,
    labels: (pr.labels ?? []).map((l) => l.name ?? "").filter(Boolean),
    comments: pr.comments ?? 0,
  }));

  // Contributors directory combining GitHub /contributors with sampled commits dates & modules
  const totalContribCommits = contributorsRes.data.reduce((sum, c) => sum + c.contributions, 0);
  const contributors: ContributorInfo[] = contributorsRes.data.map((c) => {
    const authoredCommits = commits.filter((cm) => cm.authorLogin?.toLowerCase() === c.login.toLowerCase());
    const dates = authoredCommits.map((cm) => cm.date).filter(Boolean).sort();
    const modEntries = [...(contributorModules.get(c.login)?.entries() ?? [])].sort((a, b) => b[1] - a[1]);
    const churn = contributorChurn.get(c.login);
    const matchingPrs = pullRequests.filter((p) => p.author.toLowerCase() === c.login.toLowerCase()).length;
    const ownerPatterns = codeownersRules
      .filter((r) => r.owners.some((o) => o.toLowerCase() === c.login.toLowerCase()))
      .map((r) => r.pattern);

    return {
      login: c.login,
      avatarUrl: c.avatar_url,
      profileUrl: c.html_url,
      commits: c.contributions,
      percentage: totalContribCommits > 0 ? Number(((c.contributions / totalContribCommits) * 100).toFixed(1)) : 0,
      firstObservedAt: dates[0] ?? null,
      latestObservedAt: dates[dates.length - 1] ?? null,
      topModules: modEntries.slice(0, 4).map(([mod]) => mod),
      additions: churn ? churn.additions : null,
      deletions: churn ? churn.deletions : null,
      prCount: pullsRes.ok ? matchingPrs : null,
      codeownersPatterns: ownerPatterns,
    };
  });

  // Exact vs partial metric availability
  const exactOpenIssuesCount = openIssuesSearchRes.data.total_count;
  const exactOpenPrsCount = openPrsSearchRes.data.total_count;

  const openIssuesCount: MetricAvailability<number> =
    typeof exactOpenIssuesCount === "number"
      ? { value: exactOpenIssuesCount, status: "exact" }
      : {
          value: issues.filter((i) => i.state === "open").length,
          status: "partial",
          note: "Derived from latest 50 issues sample; search count unavailable.",
        };

  const openPrsCount: MetricAvailability<number> =
    typeof exactOpenPrsCount === "number"
      ? { value: exactOpenPrsCount, status: "exact" }
      : {
          value: pullRequests.filter((p) => p.state === "open").length,
          status: "partial",
          note: "Derived from latest 40 pull requests sample.",
        };

  const branchesCount: MetricAvailability<number> = branchesRes.ok
    ? {
        value: branches.length,
        status: branches.length >= 100 ? "partial" : "exact",
        note: branches.length >= 100 ? "Capped at first 100 branches." : undefined,
      }
    : { value: null, status: "unavailable" };

  const releasesCount: MetricAvailability<number> = releasesRes.ok
    ? {
        value: releasesRes.data.length,
        status: releasesRes.data.length >= 10 ? "partial" : "exact",
        note: releasesRes.data.length >= 10 ? "At least 10 releases (latest page shown)." : undefined,
      }
    : { value: null, status: "unavailable" };

  const totalLocSum = rawFiles.reduce((acc, f) => acc + f.content.split("\n").length, 0);
  const totalLoc: MetricAvailability<number> = {
    value: totalLocSum,
    status: rawFiles.length === blobEntries.length ? "exact" : "partial",
    note:
      rawFiles.length === blobEntries.length
        ? "Counted across all repository files."
        : `Measured across ${rawFiles.length} indexed files out of ${blobEntries.length} total blobs.`,
  };

  return {
    repository: {
      owner: repoJson.owner.login,
      ownerAvatar: repoJson.owner.avatar_url,
      name: repoJson.name,
      fullName: repoJson.full_name,
      url: repoJson.html_url,
      description: repoJson.description,
      visibility: "public",
      isArchived: repoJson.archived,
      isFork: repoJson.fork,
      topics: repoJson.topics ?? [],
      language: repoJson.language,
      languages: languagesRes.data,
      license:
        repoJson.license?.spdx_id && repoJson.license.spdx_id !== "NOASSERTION"
          ? repoJson.license.spdx_id
          : repoJson.license?.name ?? null,
      defaultBranch: repoJson.default_branch,
      selectedBranch,
      branches: branches.length ? branches : [selectedBranch],
      commitSha: headCommit.sha,
      lastCommit: headCommit.commit?.committer?.date ?? headCommit.commit?.author?.date ?? null,
      createdAt: repoJson.created_at,
      updatedAt: repoJson.updated_at,
      sizeKb: repoJson.size,
      stars: repoJson.stargazers_count,
      forks: repoJson.forks_count,
      watchers: repoJson.subscribers_count ?? repoJson.watchers_count,
      openIssuesCount,
      openPrsCount,
      branchesCount,
      releasesCount,
      latestRelease,
      readmeContent,
      indexedFilesCount: rawFiles.length,
      totalTreeFilesCount: blobEntries.length,
      totalLoc,
      analyzedAt: new Date().toISOString(),
    },
    tree,
    rawFiles,
    skippedFiles,
    fileWarnings,
    treeTruncated: treePayload.truncated === true,
    contributors,
    codeownersPresent: codeownersRules.length > 0,
    commits,
    issues,
    pullRequests,
    frequentlyModifiedFiles,
  };
}

export async function fetchSingleFileContent(owner: string, repo: string, ref: string, filePath: string): Promise<{
  path: string;
  content: string;
  sizeBytes: number;
  truncated: boolean;
}> {
  const encodedPath = filePath.split("/").map(encodeURIComponent).join("/");
  const res = await githubFetch(
    `${API_ROOT}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`,
    "application/vnd.github.raw+json",
  );
  const rawText = await res.text();
  if (rawText.includes("\u0000")) {
    throw new Error("Binary files cannot be displayed in the text explorer.");
  }
  const truncated = rawText.length > 50_000;
  return {
    path: filePath,
    content: redactSecrets(rawText.slice(0, 50_000)),
    sizeBytes: rawText.length,
    truncated,
  };
}

export async function fetchCommitDetail(owner: string, repo: string, sha: string): Promise<CommitDetail> {
  const baseUrl = `${API_ROOT}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const [commitRes, prsRes] = await Promise.all([
    githubFetch(`${baseUrl}/commits/${encodeURIComponent(sha)}`),
    safeJsonFetch<Array<{ number: number; title: string; html_url: string; state: string }>>(
      `${baseUrl}/commits/${encodeURIComponent(sha)}/pulls`,
      [],
    ),
  ]);

  const payload = (await commitRes.json()) as {
    sha: string;
    html_url: string;
    commit: { message: string; author?: { name?: string; date?: string }; committer?: { date?: string } };
    author?: { login?: string; avatar_url?: string } | null;
    parents?: Array<{ sha: string }>;
    stats?: { additions?: number; deletions?: number };
    files?: Array<{ filename: string; status: string; additions: number; deletions: number; patch?: string }>;
  };

  const headline = payload.commit.message.split("\n")[0] ?? payload.commit.message;
  return {
    sha: payload.sha,
    shortSha: payload.sha.slice(0, 7),
    message: payload.commit.message,
    headline,
    authorName: payload.commit.author?.name ?? payload.author?.login ?? "Unknown",
    authorLogin: payload.author?.login ?? null,
    authorAvatar: payload.author?.avatar_url ?? null,
    date: payload.commit.committer?.date ?? payload.commit.author?.date ?? "",
    url: payload.html_url,
    parents: (payload.parents ?? []).map((p) => p.sha),
    commitType: classifyCommitType(headline),
    filesChanged: payload.files?.length ?? 0,
    additions: payload.stats?.additions ?? 0,
    deletions: payload.stats?.deletions ?? 0,
    files: (payload.files ?? []).map((f) => ({
      filename: f.filename,
      status: f.status,
      additions: f.additions,
      deletions: f.deletions,
      patch: f.patch ? redactSecrets(f.patch.slice(0, 18_000)) : undefined,
    })),
    associatedPrs: prsRes.data.map((p) => ({
      number: p.number,
      title: p.title,
      url: p.html_url,
      state: p.state,
    })),
  };
}

export async function fetchPullRequestAuditData(owner: string, repo: string, number: number) {
  const baseUrl = `${API_ROOT}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const [prRes, diffRes] = await Promise.all([
    githubFetch(`${baseUrl}/pulls/${number}`),
    githubFetch(`${baseUrl}/pulls/${number}`, "application/vnd.github.diff"),
  ]);
  const pr = (await prRes.json()) as {
    number: number;
    title: string;
    state: string;
    merged?: boolean;
    mergeable_state?: string | null;
    additions: number;
    deletions: number;
    changed_files: number;
    html_url: string;
    user?: { login?: string };
    base?: { ref?: string };
    head?: { ref?: string; sha?: string };
  };
  const diff = redactSecrets(await diffRes.text());
  if (!diff.trim()) throw new Error("This pull request contains no diff to analyze.");

  let checkRuns: Array<{ name: string; status: string; conclusion: string | null }> = [];
  if (pr.head?.sha) {
    const checksRes = await safeJsonFetch<{
      check_runs?: Array<{ name: string; status: string; conclusion: string | null }>;
    }>(`${baseUrl}/commits/${encodeURIComponent(pr.head.sha)}/check-runs?per_page=20`, {});
    checkRuns = checksRes.data.check_runs ?? [];
  }

  return {
    prMetadata: {
      number: pr.number,
      title: pr.title,
      author: pr.user?.login ?? "unknown",
      baseBranch: pr.base?.ref ?? "main",
      headBranch: pr.head?.ref ?? "",
      state: pr.merged ? "merged" : pr.state,
      mergeableState: pr.mergeable_state ?? null,
      additions: pr.additions,
      deletions: pr.deletions,
      changedFiles: pr.changed_files,
      url: pr.html_url,
      checkRuns,
    },
    diff: diff.slice(0, 120_000),
  };
}

export async function fetchCompareDiff(owner: string, repo: string, base: string, head: string): Promise<string> {
  const res = await githubFetch(
    `${API_ROOT}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`,
    "application/vnd.github.diff",
  );
  const diff = redactSecrets(await res.text());
  if (!diff.trim()) throw new Error(`No differences found between ${base} and ${head}.`);
  return diff.slice(0, 120_000);
}

export async function fetchIssueComments(owner: string, repo: string, number: number) {
  const baseUrl = `${API_ROOT}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const [issueRes, commentsRes] = await Promise.all([
    githubFetch(`${baseUrl}/issues/${number}`),
    safeJsonFetch<Array<{ user?: { login?: string }; body?: string; created_at: string }>>(
      `${baseUrl}/issues/${number}/comments?per_page=25`,
      [],
    ),
  ]);
  const issue = (await issueRes.json()) as {
    number: number;
    title: string;
    body?: string | null;
    state: string;
    user?: { login?: string };
    html_url: string;
  };
  return {
    number: issue.number,
    title: issue.title,
    state: issue.state,
    author: issue.user?.login ?? "unknown",
    url: issue.html_url,
    body: redactSecrets((issue.body ?? "").slice(0, 6000)),
    comments: commentsRes.data.map((c) => ({
      author: c.user?.login ?? "unknown",
      createdAt: c.created_at,
      body: redactSecrets((c.body ?? "").slice(0, 1500)),
    })),
  };
}
