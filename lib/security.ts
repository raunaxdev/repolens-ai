const SECRET_PATTERNS: Array<{ name: string; regex: RegExp; replacement: string }> = [
  { name: "AWS Access Key", regex: /\b(AKIA|ASIA)[A-Z0-9]{16}\b/g, replacement: "$1***REDACTED***" },
  { name: "GitHub Token", regex: /\b(ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{16,}\b/g, replacement: "$1_***REDACTED***" },
  { name: "Google API Key", regex: /\bAIza[0-9A-Za-z_-]{35}\b/g, replacement: "AIza***REDACTED***" },
  { name: "OpenAI Key", regex: /\bsk-[A-Za-z0-9_-]{20,}\b/g, replacement: "sk-***REDACTED***" },
  { name: "Stripe Key", regex: /\b(sk|pk|rk)_(live|test)_[A-Za-z0-9]{16,}\b/g, replacement: "$1_$2_***REDACTED***" },
  { name: "Slack Token", regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, replacement: "xox***REDACTED***" },
  { name: "Private Key Block", regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, replacement: "-----BEGIN PRIVATE KEY-----\n***REDACTED***\n-----END PRIVATE KEY-----" },
  { name: "Bearer JWT", regex: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, replacement: "eyJ***REDACTED_JWT***" },
  {
    name: "Generic Assignment Secret",
    regex: /\b(api[_-]?key|secret[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|db[_-]?password|password|passwd)\b(\s*[:=]\s*["'])([^"'\n]{8,})(["'])/gi,
    replacement: "$1$2***REDACTED***$4",
  },
];

export function redactSecrets(input: string): string {
  let output = input;
  for (const rule of SECRET_PATTERNS) {
    rule.regex.lastIndex = 0;
    output = output.replace(rule.regex, rule.replacement);
  }
  return output;
}

export function detectSecretMatches(input: string): Array<{ kind: string; line: number; redactedSnippet: string }> {
  const lines = input.split("\n");
  const matches: Array<{ kind: string; line: number; redactedSnippet: string }> = [];
  lines.forEach((lineText, idx) => {
    for (const rule of SECRET_PATTERNS) {
      rule.regex.lastIndex = 0;
      if (rule.regex.test(lineText)) {
        matches.push({
          kind: rule.name,
          line: idx + 1,
          redactedSnippet: redactSecrets(lineText.trim()).slice(0, 140),
        });
      }
    }
  });
  return matches;
}

export function wrapUntrustedRepoContent(label: string, content: string): string {
  const safeContent = redactSecrets(content).replace(/<\/?untrusted_repo_data>/gi, "[redacted_tag]");
  return `<untrusted_repo_data label="${label.replace(/"/g, "'")}">\n${safeContent}\n</untrusted_repo_data>`;
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function assertApprovedGitHubApiUrl(url: string): URL {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.hostname !== "api.github.com") {
    throw new Error("Blocked unapproved outbound endpoint.");
  }
  return parsed;
}

const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(key: string, maxRequests = 30, windowMs = 60_000): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const windowStart = now - windowMs;
  const timestamps = (rateBuckets.get(key) ?? []).filter((ts) => ts > windowStart);

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateBuckets.set(key, timestamps);
    return { allowed: false, retryAfterSec };
  }

  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  if (rateBuckets.size > 2000) {
    for (const [k, list] of rateBuckets.entries()) {
      if (list.every((ts) => ts <= windowStart)) {
        rateBuckets.delete(k);
      }
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

export function getClientIdentifier(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "local-client";
}
