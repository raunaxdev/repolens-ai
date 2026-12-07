import { z } from "zod";

const githubRepoPattern = /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})\/?$/;
const githubPrPattern = /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})\/pull\/([1-9]\d*)\/?$/;

export const repoUrlSchema = z.string().trim().min(1, "Enter a GitHub repository URL.").max(300).regex(
  githubRepoPattern,
  "Use a public repository URL like https://github.com/owner/repository.",
);

export const analyzeRequestSchema = z.object({ url: repoUrlSchema });

export const chatRequestSchema = z.object({
  question: z.string().trim().min(1, "Enter a question about this repository.").max(1000),
  repository: z.object({
    owner: z.string().min(1).max(39),
    name: z.string().min(1).max(100),
  }),
  files: z.array(z.object({
    path: z.string().min(1).max(500),
    content: z.string().max(120_000),
    imports: z.array(z.string()).max(300),
  })).min(1).max(25),
});

export const auditRequestSchema = z.object({
  input: z.string().trim().min(1, "Paste a GitHub pull request URL or a git diff.").max(200_000),
});

export const architectureOutputSchema = z.object({
  summary: z.string().min(1),
  techStack: z.array(z.string()),
  entryPoints: z.array(z.string()),
  codeSmells: z.array(z.string()),
  responsibilities: z.array(z.object({ path: z.string(), responsibility: z.string() })),
});

export const chatOutputSchema = z.object({
  answer: z.string().min(1),
  citations: z.array(z.string()),
});

export const auditOutputSchema = z.object({
  riskScore: z.enum(["Low", "Medium", "High"]),
  breakingChanges: z.array(z.object({ title: z.string(), explanation: z.string(), files: z.array(z.string()) })),
  securityRisks: z.array(z.object({ title: z.string(), severity: z.enum(["Low", "Medium", "High"]), explanation: z.string(), files: z.array(z.string()) })),
  fixes: z.array(z.object({ title: z.string(), explanation: z.string(), files: z.array(z.string()) })),
});

export function parseGitHubRepoUrl(value: string) {
  const match = githubRepoPattern.exec(value.trim());
  return match ? { owner: match[1], repo: match[2] } : null;
}

export function parseGitHubPrUrl(value: string) {
  const match = githubPrPattern.exec(value.trim());
  return match ? { owner: match[1], repo: match[2], number: Number(match[3]) } : null;
}
