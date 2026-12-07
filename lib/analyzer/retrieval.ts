import { redactSecrets } from "@/lib/security";
import type { SymbolInfo } from "@/types/repo";

export type CodeChunk = {
  path: string;
  startLine: number;
  endLine: number;
  symbolName?: string;
  content: string;
  imports: string[];
  layer?: string;
};

export type RetrievalInputFile = {
  path: string;
  content: string;
  imports?: string[];
  layer?: string;
  symbols?: Array<{ name: string; kind: string; startLine: number; endLine: number; exported?: boolean }>;
};

export function chunkFiles(files: RetrievalInputFile[]): CodeChunk[] {
  const chunks: CodeChunk[] = [];

  for (const file of files) {
    const lines = file.content.split("\n");
    const symbols = (file.symbols ?? []) as SymbolInfo[];

    if (lines.length <= 120 || symbols.length === 0) {
      chunks.push({
        path: file.path,
        startLine: 1,
        endLine: lines.length,
        content: redactSecrets(file.content),
        imports: file.imports ?? [],
        layer: file.layer,
      });
      continue;
    }

    // Header chunk (imports + top-level declarations)
    const firstSymLine = Math.max(1, symbols[0]?.startLine ?? 40);
    if (firstSymLine > 1) {
      chunks.push({
        path: file.path,
        startLine: 1,
        endLine: Math.min(lines.length, firstSymLine + 5),
        symbolName: "header/imports",
        content: redactSecrets(lines.slice(0, Math.min(lines.length, firstSymLine + 5)).join("\n")),
        imports: file.imports ?? [],
        layer: file.layer,
      });
    }

    // Symbol-level chunks
    for (const sym of symbols.slice(0, 25)) {
      const start = Math.max(1, sym.startLine - 1);
      const end = Math.min(lines.length, Math.max(sym.endLine, sym.startLine + 12));
      chunks.push({
        path: file.path,
        startLine: start,
        endLine: end,
        symbolName: sym.name,
        content: redactSecrets(lines.slice(start - 1, end).join("\n")),
        imports: file.imports ?? [],
        layer: file.layer,
      });
    }
  }

  return chunks;
}

export function retrieveRelevantContext(
  question: string,
  files: RetrievalInputFile[],
  options?: {
    scopeKind?: "repository" | "module" | "file" | "symbol" | "commit" | "issue" | "pr" | "snippet";
    scopeTarget?: string;
    maxChunks?: number;
    maxTotalChars?: number;
  },
): Array<CodeChunk & { score: number }> {
  const maxChunks = options?.maxChunks ?? 10;
  const maxTotalChars = options?.maxTotalChars ?? 42_000;

  // Parse @mentions such as @src, @auth.ts, @package.json
  const mentions = [...question.matchAll(/@([A-Za-z0-9._/-]+)/g)].map((m) => m[1].toLowerCase());
  const cleanTerms = (question.toLowerCase().match(/[a-z0-9_./-]{2,}/g) ?? []).filter(
    (term) => !["what", "where", "when", "which", "this", "that", "with", "from", "about", "does", "have", "how"].includes(term),
  );

  const chunks = chunkFiles(files);
  const scored = chunks.map((chunk) => {
    const pathLower = chunk.path.toLowerCase();
    const contentLower = chunk.content.toLowerCase();
    const symbolLower = (chunk.symbolName ?? "").toLowerCase();
    let score = 0;

    // Scope boosting
    if (options?.scopeTarget) {
      const targetLower = options.scopeTarget.toLowerCase();
      if (options.scopeKind === "file" && pathLower === targetLower) score += 60;
      else if (options.scopeKind === "module" && pathLower.startsWith(targetLower)) score += 35;
      else if (options.scopeKind === "symbol" && symbolLower.includes(targetLower)) score += 45;
      else if (pathLower.includes(targetLower)) score += 20;
    }

    // @mention boosting
    for (const mention of mentions) {
      if (pathLower === mention || pathLower.endsWith(`/${mention}`)) score += 50;
      else if (pathLower.includes(mention)) score += 28;
    }

    // Keyword + symbol scoring
    for (const term of cleanTerms) {
      if (pathLower.includes(term)) score += 8;
      if (symbolLower && symbolLower.includes(term)) score += 10;
      if (contentLower.includes(term)) {
        const occurrences = Math.min(5, contentLower.split(term).length - 1);
        score += occurrences * 2;
      }
    }

    // Prefer architectural entry/readme/manifest on broad overview questions
    if (/how does|overview|start|architecture|run|install|pattern/i.test(question)) {
      if (/readme\.md|package\.json|pyproject\.toml|go\.mod/i.test(pathLower)) score += 12;
      if (/(^|\/)(index|main|app|server|route)\./i.test(pathLower)) score += 8;
    }

    return { ...chunk, score };
  });

  scored.sort((a, b) => b.score - a.score);

  // Dependency-aware neighbor boosting for top hits
  const topPaths = new Set(scored.slice(0, 3).filter((c) => c.score > 0).map((c) => c.path));
  const neighborTargets = new Set<string>();
  for (const file of files) {
    if (topPaths.has(file.path)) {
      for (const imp of file.imports ?? []) neighborTargets.add(imp);
    }
  }
  for (const item of scored) {
    if (neighborTargets.has(item.path)) item.score += 6;
  }
  scored.sort((a, b) => b.score - a.score);

  // Fallback to top files if question had zero direct term hits (e.g., general summary)
  const candidates = scored[0]?.score > 0 ? scored.filter((c) => c.score > 0) : scored;

  const selected: Array<CodeChunk & { score: number }> = [];
  let charBudget = 0;
  const seenKeys = new Set<string>();

  for (const item of candidates) {
    const key = `${item.path}:${item.startLine}-${item.endLine}`;
    if (seenKeys.has(key)) continue;
    const clipped = item.content.slice(0, 8500);
    if (charBudget + clipped.length > maxTotalChars && selected.length >= 2) break;
    seenKeys.add(key);
    selected.push({ ...item, content: clipped });
    charBudget += clipped.length;
    if (selected.length >= maxChunks) break;
  }

  return selected;
}
