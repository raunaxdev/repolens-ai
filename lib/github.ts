import type { RepoFile } from "@/types/repo";

const API_ROOT = "https://api.github.com";
const MAX_FILE_BYTES = 90_000;
const MAX_FILE_CHARS = 4_000;
const MAX_INGESTED_FILES = 15;

type GitHubRepository = {
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  stargazers_count: number;
  language: string | null;
  default_branch: string;
  private: boolean;
};

type GitHubTreeEntry = { path: string; type: string; size?: number };

function headers(accept = "application/vnd.github+json", token?: string): HeadersInit {
  return {
    Accept: accept,
    "X-GitHub-Api-Version": "2022-11-28",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function githubFetch(url: string, accept?: string) {
  const token = process.env.GITHUB_TOKEN?.trim();
  let response: Response;
  try {
    response = await fetch(url, { headers: headers(accept, token), next: { revalidate: 60 } });
    if (response.status === 401 && token) {
      response = await fetch(url, { headers: headers(accept), next: { revalidate: 60 } });
    }
  } catch {
    throw new Error("GitHub could not be reached. Check your network connection and try again.");
  }
  if (response.status === 404) throw new Error("Repository or pull request not found. Confirm the URL and that it is public.");
  if (response.status === 403 || response.status === 429) {
    const reset = response.headers.get("x-ratelimit-reset");
    const resetMessage = reset ? ` Try again after ${new Date(Number(reset) * 1000).toLocaleTimeString()}.` : " Try again later or configure GITHUB_TOKEN.";
    throw new Error(`GitHub rate limit reached.${resetMessage}`);
  }
  if (!response.ok) throw new Error(`GitHub request failed with status ${response.status}.`);
  return response;
}

export async function fetchRepository(owner: string, name: string) {
  const response = await githubFetch(`${API_ROOT}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`);
  const repository = (await response.json()) as GitHubRepository;
  if (repository.private) throw new Error("Only public GitHub repositories can be analyzed.");

  const [treeResponse, commitResponse] = await Promise.all([
    githubFetch(`${API_ROOT}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/git/trees/${encodeURIComponent(repository.default_branch)}?recursive=1`),
    githubFetch(`${API_ROOT}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/commits?per_page=1`),
  ]);
  const treePayload = await treeResponse.json() as { tree?: GitHubTreeEntry[]; truncated?: boolean };
  const commits = await commitResponse.json() as Array<{ commit?: { committer?: { date?: string } } }>;
  const entries = (treePayload.tree ?? []).filter((entry) => entry.type === "blob" && (entry.size ?? 0) <= MAX_FILE_BYTES);
  const result = await fetchRelevantFiles(owner, name, repository.default_branch, entries);

  return {
    repository: {
      owner,
      name: repository.name,
      url: repository.html_url,
      description: repository.description,
      stars: repository.stargazers_count,
      language: repository.language,
      defaultBranch: repository.default_branch,
      lastCommit: commits[0]?.commit?.committer?.date ?? null,
    },
    files: result.files,
    fileWarnings: result.warnings,
    treeTruncated: treePayload.truncated === true,
  };
}

function relevance(path: string) {
  const lower = path.toLowerCase();
  const base = lower.split("/").pop() ?? lower;
  if (/^(package\.json|pyproject\.toml|requirements\.txt|cargo\.toml|go\.mod|pom\.xml|build\.gradle|composer\.json|gemfile|readme\.md)$/.test(base)) return 0;
  if (/^(index|main|app|server|cli)\.(tsx?|jsx?|mjs|cjs|py|go|rs|java|kt|php|rb)$/.test(base)) return 1;
  if (/^(next\.config|vite\.config|webpack\.config|tsconfig|eslint\.config|dockerfile|makefile)/.test(base)) return 2;
  if (/(^|\/)(src|app|pages|lib|server|api|packages|cmd)\//.test(lower)) return 3;
  if (/\.(tsx?|jsx?|mjs|cjs|py|go|rs|java|kt|php|rb|vue|svelte)$/.test(lower)) return 4;
  if (base === "readme.md") return 5;
  return 6;
}

async function fetchRelevantFiles(owner: string, name: string, branch: string, entries: GitHubTreeEntry[]) {
  const candidates = entries
    .filter((entry) => /\.(tsx?|jsx?|mjs|cjs|py|go|rs|java|kt|php|rb|vue|svelte|json|toml|ya?ml|md|txt)$/i.test(entry.path))
    .filter((entry) => !/(^|\/)(node_modules|vendor|dist|build|out|coverage|\.next|\.git|assets?|static)(\/|$)/i.test(entry.path))
    .filter((entry) => !/(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|cargo\.lock|poetry\.lock|pipfile\.lock|uv\.lock|go\.sum|composer\.lock|gemfile\.lock)$/i.test(entry.path))
    .sort((a, b) => relevance(a.path) - relevance(b.path) || a.path.localeCompare(b.path))
    .slice(0, MAX_INGESTED_FILES);

  const results = await Promise.all(candidates.map(async (entry): Promise<{ file: RepoFile | null; warning?: string }> => {
    try {
      const response = await githubFetch(`${API_ROOT}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/contents/${entry.path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(branch)}`, "application/vnd.github.raw+json");
      const content = (await response.text()).slice(0, MAX_FILE_CHARS);
      if (content.includes("\u0000")) return { file: null, warning: `Skipped binary file ${entry.path}.` };
      return { file: { path: entry.path, content, imports: [] } };
    } catch (error) {
      if (error instanceof Error && error.message.includes("rate limit")) throw error;
      return { file: null, warning: `Could not fetch ${entry.path}: ${error instanceof Error ? error.message : "unknown GitHub error"}` };
    }
  }));
  return {
    files: results.map((result) => result.file).filter((file): file is RepoFile => file !== null),
    warnings: results.flatMap((result) => result.warning ? [result.warning] : []),
  };
}

export async function fetchPullRequestDiff(owner: string, repo: string, number: number) {
  const response = await githubFetch(
    `${API_ROOT}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${number}`,
    "application/vnd.github.diff",
  );
  const diff = await response.text();
  if (!diff.trim()) throw new Error("This pull request contains no diff to analyze.");
  return diff.slice(0, 100_000);
}
