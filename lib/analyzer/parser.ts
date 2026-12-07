import type {
  ArchitectureLayer,
  GraphEdge,
  GraphMode,
  GraphNode,
  RepoFile,
  SymbolInfo,
  TodoComment,
  TreeEntry,
} from "@/types/repo";

export function detectLanguage(path: string): string {
  const lower = path.toLowerCase();
  const base = lower.split("/").pop() ?? lower;
  if (base === "dockerfile" || base.startsWith("dockerfile.")) return "Docker";
  if (base === "makefile") return "Makefile";
  if (lower.endsWith(".ts") || lower.endsWith(".mts") || lower.endsWith(".cts")) return "TypeScript";
  if (lower.endsWith(".tsx")) return "TSX";
  if (lower.endsWith(".js") || lower.endsWith(".mjs") || lower.endsWith(".cjs")) return "JavaScript";
  if (lower.endsWith(".jsx")) return "JSX";
  if (lower.endsWith(".py")) return "Python";
  if (lower.endsWith(".go")) return "Go";
  if (lower.endsWith(".rs")) return "Rust";
  if (lower.endsWith(".java")) return "Java";
  if (lower.endsWith(".kt")) return "Kotlin";
  if (lower.endsWith(".rb")) return "Ruby";
  if (lower.endsWith(".php")) return "PHP";
  if (lower.endsWith(".vue")) return "Vue";
  if (lower.endsWith(".svelte")) return "Svelte";
  if (lower.endsWith(".css") || lower.endsWith(".scss")) return "CSS";
  if (lower.endsWith(".sql") || lower.endsWith(".prisma")) return "SQL/Schema";
  if (lower.endsWith(".json")) return "JSON";
  if (lower.endsWith(".yaml") || lower.endsWith(".yml")) return "YAML";
  if (lower.endsWith(".toml")) return "TOML";
  if (lower.endsWith(".md") || lower.endsWith(".mdx")) return "Markdown";
  if (lower.endsWith(".sh") || lower.endsWith(".ps1")) return "Shell";
  return "Text";
}

export function isTestFile(path: string): boolean {
  const lower = path.toLowerCase();
  return (
    /(^|\/)(__tests__|tests?|spec|e2e|cypress|playwright)(\/|$)/.test(lower) ||
    /\.(test|spec|e2e)\.[a-z0-9]+$/i.test(lower) ||
    /(^|\/)test_[^/]+\.py$/i.test(lower) ||
    /_test\.(go|py|rs)$/i.test(lower)
  );
}

export function isConfigFile(path: string): boolean {
  const lower = path.toLowerCase();
  const base = lower.split("/").pop() ?? lower;
  return (
    /\.(json|toml|ya?ml|ini|env\.example|config\.[a-z]+)$/i.test(base) ||
    /^(dockerfile|makefile|\.eslintrc.*|eslint\.config\..*|tsconfig.*|jsconfig.*|next\.config\..*|vite\.config\..*|vitest\.config\..*|jest\.config\..*|playwright\.config\..*|tailwind\.config\..*|postcss\.config\..*|package\.json|pyproject\.toml|requirements\.txt|cargo\.toml|go\.mod|pom\.xml|build\.gradle)$/i.test(
      base,
    )
  );
}

export function isEntryPointFile(path: string): boolean {
  const lower = path.toLowerCase();
  const base = lower.split("/").pop() ?? lower;
  return (
    /^(index|main|app|server|cli|mod|lib)\.(tsx?|jsx?|mjs|cjs|py|go|rs|java)$/i.test(base) ||
    /^(src|app)\/(index|main|app|server|page|layout)\.(tsx?|jsx?|py|go|rs)$/i.test(lower) ||
    /^app\/api\/.*\/route\.(ts|js)$/i.test(lower) ||
    /^pages\/(index|_app|api\/.*)\.(tsx?|jsx?)$/i.test(lower) ||
    /^cmd\/[^/]+\/main\.go$/i.test(lower)
  );
}

export function classifyLayer(path: string, content: string): ArchitectureLayer {
  const lower = path.toLowerCase();
  const base = lower.split("/").pop() ?? lower;

  if (isTestFile(path)) return "testing";
  if (/(^|\/)(dockerfile|docker-compose|\.github|terraform|k8s|helm|deploy|infra)(\/|$)/.test(lower)) {
    return "infrastructure";
  }
  if (/(^|\/)(prisma|drizzle|migrations?|schema|models?|entities|db)(\/|$)/.test(lower) || /\.(sql|prisma)$/.test(lower)) {
    if (/(schema|migration|table|CREATE TABLE|prisma|drizzle|mongoose\.Schema|declarative_base)/i.test(content)) {
      return "database";
    }
    return "data-access";
  }
  if (/(^|\/)(auth|oauth|jwt|session|permissions?|rbac)(\/|$)/.test(lower)) return "auth";
  if (/(^|\/)(workers?|queues?|jobs?|cron|tasks?)(\/|$)/.test(lower)) return "workers";
  if (/(^|\/)(api|routes?|router|endpoints?)(\/|$)/.test(lower) || /\/route\.(ts|js)$/.test(lower)) return "routing";
  if (/(^|\/)(controllers?|handlers?)(\/|$)/.test(lower)) return "controllers";
  if (/(^|\/)(services?|use-?cases?|domain|engine|analyzer)(\/|$)/.test(lower)) return "services";
  if (/(^|\/)(repositories?|dao|store|queries)(\/|$)/.test(lower)) return "data-access";
  if (/(^|\/)(components?|views?|ui|widgets?|pages?|screens?|layouts?)(\/|$)/.test(lower) || /\.(tsx|jsx|vue|svelte)$/.test(lower)) {
    return "presentation";
  }
  if (/(^|\/)(client|frontend|web|mobile)(\/|$)/.test(lower)) return "client";
  if (/(^|\/)(lib|utils?|helpers?|common|shared|types?)(\/|$)/.test(lower)) return "shared";
  if (isConfigFile(path) || base.startsWith(".")) return "config";
  if (/fetch\(|axios\.|@google\/genai|openai|stripe|twilio|sendgrid/i.test(content)) return "external";
  return "business-logic";
}

function normalizePath(path: string): string {
  const stack: string[] = [];
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") stack.pop();
    else stack.push(part);
  }
  return stack.join("/");
}

type AliasRule = { prefix: string; targets: string[] };

function extractTsAliases(files: Array<{ path: string; content: string }>): {
  baseUrl: string;
  rules: AliasRule[];
} {
  const tsconfig = files.find((f) => /(^|\/)(tsconfig|jsconfig)\.json$/i.test(f.path));
  if (!tsconfig) return { baseUrl: "", rules: [{ prefix: "@/", targets: [""] }, { prefix: "~/", targets: [""] }] };
  try {
    const cleaned = tsconfig.content
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
      .replace(/,\s*([}\]])/g, "$1");
    const parsed = JSON.parse(cleaned) as {
      compilerOptions?: { baseUrl?: string; paths?: Record<string, string[]> };
    };
    const baseUrl = (parsed.compilerOptions?.baseUrl ?? "").replace(/^\.\//, "").replace(/\/$/, "");
    const rawPaths = parsed.compilerOptions?.paths ?? {};
    const rules: AliasRule[] = [];
    for (const [pattern, targets] of Object.entries(rawPaths)) {
      if (!Array.isArray(targets)) continue;
      const prefix = pattern.replace(/\*$/, "");
      rules.push({
        prefix,
        targets: targets.map((t) =>
          normalizePath([baseUrl, t.replace(/^\.\//, "").replace(/\*$/, "")].filter(Boolean).join("/")),
        ),
      });
    }
    if (rules.length === 0) {
      rules.push({ prefix: "@/", targets: [baseUrl] }, { prefix: "~/", targets: [baseUrl] });
    }
    return { baseUrl, rules };
  } catch {
    return { baseUrl: "", rules: [{ prefix: "@/", targets: [""] }, { prefix: "~/", targets: [""] }] };
  }
}

const IMPORT_PATTERNS = [
  /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g,
  /import\(\s*["']([^"']+)["']\s*\)/g,
  /require\(\s*["']([^"']+)["']\s*\)/g,
  /^\s*(?:from\s+([.\w]+)\s+import|import\s+([.\w]+))/gm,
  /^\s*import\s+(?:[A-Za-z_]\w*\s+)?["']([^"']+)["']/gm, // Go single import
];

const RESOLVE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py", ".go", ".rs", ".vue", ".svelte"];
const INDEX_FILES = ["index.ts", "index.tsx", "index.js", "index.jsx", "__init__.py", "mod.rs"];

function resolveImportTarget(
  sourcePath: string,
  specifier: string,
  indexedPaths: Set<string>,
  allTreePaths: Set<string>,
  aliases: { baseUrl: string; rules: AliasRule[] },
): { resolved: string | null; inTreeOnly: string | null } {
  const candidateBases: string[] = [];

  if (specifier.startsWith(".")) {
    const sourceDir = sourcePath.split("/").slice(0, -1).join("/");
    candidateBases.push(normalizePath(`${sourceDir}/${specifier}`));
  } else {
    for (const rule of aliases.rules) {
      if (specifier.startsWith(rule.prefix)) {
        const rest = specifier.slice(rule.prefix.length);
        for (const target of rule.targets) {
          candidateBases.push(normalizePath([target, rest].filter(Boolean).join("/")));
        }
      }
    }
    if (aliases.baseUrl) {
      candidateBases.push(normalizePath(`${aliases.baseUrl}/${specifier}`));
    }
    if (specifier.includes("/") || specifier.includes(".")) {
      candidateBases.push(normalizePath(specifier.replace(/\./g, "/")));
      candidateBases.push(normalizePath(`src/${specifier}`));
    }
  }

  for (const base of candidateBases) {
    if (!base) continue;
    const candidates = [
      base,
      ...RESOLVE_EXTENSIONS.map((ext) => `${base}${ext}`),
      ...INDEX_FILES.map((idx) => `${base}/${idx}`),
    ];
    const indexedMatch = candidates.find((c) => indexedPaths.has(c));
    if (indexedMatch) return { resolved: indexedMatch, inTreeOnly: null };
    const treeMatch = candidates.find((c) => allTreePaths.has(c));
    if (treeMatch) return { resolved: null, inTreeOnly: treeMatch };
  }
  return { resolved: null, inTreeOnly: null };
}

function findBlockEndLine(lines: string[], startIndex: number): number {
  let depth = 0;
  let seenBrace = false;
  const maxScan = Math.min(lines.length, startIndex + 220);
  for (let i = startIndex; i < maxScan; i++) {
    const line = lines[i];
    for (const ch of line) {
      if (ch === "{") {
        depth++;
        seenBrace = true;
      } else if (ch === "}") {
        depth--;
        if (seenBrace && depth <= 0) return i + 1;
      }
    }
  }
  return Math.min(lines.length, startIndex + 15);
}

function findPythonBlockEndLine(lines: string[], startIndex: number): number {
  const baseIndent = lines[startIndex]?.match(/^(\s*)/)?.[1].length ?? 0;
  for (let i = startIndex + 1; i < Math.min(lines.length, startIndex + 200); i++) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const indent = line.match(/^(\s*)/)?.[1].length ?? 0;
    if (indent <= baseIndent) return i;
  }
  return Math.min(lines.length, startIndex + 12);
}

export function extractSymbolsAndMetrics(path: string, content: string): {
  symbols: SymbolInfo[];
  exports: string[];
  complexityScore: number;
  largeFunctions: Array<{ name: string; startLine: number; endLine: number; lines: number }>;
  todos: TodoComment[];
  hasErrorHandling: boolean;
} {
  const lines = content.split("\n");
  const lang = detectLanguage(path);
  const symbols: SymbolInfo[] = [];
  const exportsSet = new Set<string>();
  const todos: TodoComment[] = [];

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;

    const todoMatch = /\b(TODO|FIXME|HACK|NOTE)\b[:\s-]*(.*)$/i.exec(line);
    if (todoMatch) {
      todos.push({
        line: lineNo,
        kind: todoMatch[1].toUpperCase() as TodoComment["kind"],
        text: todoMatch[2].trim().slice(0, 140),
      });
    }

    if (lang === "Python") {
      const pyFunc = /^(\s*)(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/.exec(line);
      if (pyFunc) {
        const endLine = findPythonBlockEndLine(lines, idx);
        const exported = !pyFunc[2].startsWith("_") && pyFunc[1].length === 0;
        if (exported) exportsSet.add(pyFunc[2]);
        symbols.push({
          name: pyFunc[2],
          kind: pyFunc[1].length > 0 ? "method" : "function",
          startLine: lineNo,
          endLine,
          exported,
        });
      }
      const pyClass = /^class\s+([A-Za-z_]\w*)/.exec(line);
      if (pyClass) {
        const endLine = findPythonBlockEndLine(lines, idx);
        exportsSet.add(pyClass[1]);
        symbols.push({ name: pyClass[1], kind: "class", startLine: lineNo, endLine, exported: true });
      }
      return;
    }

    if (lang === "Go") {
      const goFunc = /^func\s+(?:\([^)]+\)\s+)?([A-Za-z_]\w*)\s*\(/.exec(line);
      if (goFunc) {
        const endLine = findBlockEndLine(lines, idx);
        const exported = /^[A-Z]/.test(goFunc[1]);
        if (exported) exportsSet.add(goFunc[1]);
        symbols.push({ name: goFunc[1], kind: "function", startLine: lineNo, endLine, exported });
      }
      const goType = /^type\s+([A-Za-z_]\w*)\s+(?:struct|interface)/.exec(line);
      if (goType) {
        const endLine = findBlockEndLine(lines, idx);
        const exported = /^[A-Z]/.test(goType[1]);
        if (exported) exportsSet.add(goType[1]);
        symbols.push({ name: goType[1], kind: "interface", startLine: lineNo, endLine, exported });
      }
      return;
    }

    // TS / JS / Rust / Java
    const fnMatch =
      /^\s*(export\s+(?:default\s+)?)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*[<(]/.exec(line) ||
      /^\s*(export\s+)?(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/.exec(line);
    if (fnMatch) {
      const exported = Boolean(fnMatch[1]);
      const name = fnMatch[2];
      const endLine = findBlockEndLine(lines, idx);
      if (exported) exportsSet.add(name);
      symbols.push({ name, kind: "function", startLine: lineNo, endLine, exported });
      return;
    }

    const classMatch = /^\s*(export\s+(?:default\s+)?)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/.exec(line);
    if (classMatch) {
      const exported = Boolean(classMatch[1]);
      const endLine = findBlockEndLine(lines, idx);
      if (exported) exportsSet.add(classMatch[2]);
      symbols.push({ name: classMatch[2], kind: "class", startLine: lineNo, endLine, exported });
      return;
    }

    const typeMatch = /^\s*(export\s+)?(interface|type)\s+([A-Za-z_$][\w$]*)/.exec(line);
    if (typeMatch) {
      const exported = Boolean(typeMatch[1]);
      if (exported) exportsSet.add(typeMatch[3]);
      symbols.push({
        name: typeMatch[3],
        kind: typeMatch[2] === "interface" ? "interface" : "type",
        startLine: lineNo,
        endLine: findBlockEndLine(lines, idx),
        exported,
      });
      return;
    }

    const exportConst = /^\s*export\s+(?:const|let|var|enum)\s+([A-Za-z_$][\w$]*)/.exec(line);
    if (exportConst) {
      exportsSet.add(exportConst[1]);
      symbols.push({ name: exportConst[1], kind: "const", startLine: lineNo, endLine: lineNo, exported: true });
    }
  });

  // Cyclomatic-style deterministic complexity estimate
  const branchMatches = content.match(/\b(if|else if|for|while|switch|case|catch|except|elif)\b|\?\?|\?\s*[^:]+:|&&|\|\|/g);
  const complexityScore = 1 + (branchMatches?.length ?? 0);

  const largeFunctions = symbols
    .filter((s) => (s.kind === "function" || s.kind === "method") && s.endLine - s.startLine + 1 >= 45)
    .map((s) => ({
      name: s.name,
      startLine: s.startLine,
      endLine: s.endLine,
      lines: s.endLine - s.startLine + 1,
    }));

  const hasErrorHandling = /\b(try|catch|except|recover|Result<|Option<|\.catch\(|throw\s+new)\b/.test(content);

  return {
    symbols: symbols.slice(0, 80),
    exports: [...exportsSet].slice(0, 60),
    complexityScore,
    largeFunctions,
    todos: todos.slice(0, 40),
    hasErrorHandling,
  };
}

function detectCycles(nodeIds: string[], edges: GraphEdge[]): string[][] {
  const adj = new Map<string, string[]>();
  for (const id of nodeIds) adj.set(id, []);
  for (const edge of edges) {
    if (edge.relationshipType === "unresolved") continue;
    adj.get(edge.source)?.push(edge.target);
  }

  const visited = new Set<string>();
  const stack = new Set<string>();
  const path: string[] = [];
  const cycles: string[][] = [];
  const seenKeys = new Set<string>();

  function dfs(node: string) {
    visited.add(node);
    stack.add(node);
    path.push(node);

    for (const next of adj.get(node) ?? []) {
      if (!visited.has(next)) {
        dfs(next);
      } else if (stack.has(next)) {
        const idx = path.indexOf(next);
        if (idx >= 0) {
          const cycle = [...path.slice(idx), next];
          const canonical = [...cycle.slice(0, -1)].sort().join("|");
          if (!seenKeys.has(canonical) && cycles.length < 25) {
            seenKeys.add(canonical);
            cycles.push(cycle);
          }
        }
      }
    }

    path.pop();
    stack.delete(node);
  }

  for (const id of nodeIds) {
    if (!visited.has(id)) dfs(id);
  }
  return cycles;
}

export function buildStaticRepositoryAnalysis(
  rawFiles: Array<{ path: string; content: string; sizeBytes: number; truncated: boolean }>,
  tree: TreeEntry[],
): {
  files: RepoFile[];
  nodes: GraphNode[];
  edges: GraphEdge[];
  cycles: string[][];
  availableGraphModes: GraphMode[];
} {
  const indexedPaths = new Set(rawFiles.map((f) => f.path));
  const allTreePaths = new Set(tree.filter((t) => t.type === "blob").map((t) => t.path));
  const aliases = extractTsAliases(rawFiles);
  const edgeMap = new Map<string, GraphEdge>();

  const files: RepoFile[] = rawFiles.map((raw) => {
    const rawSpecifiers = new Set<string>();
    for (const pattern of IMPORT_PATTERNS) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(raw.content)) !== null) {
        const spec = match[1] ?? match[2];
        if (spec) rawSpecifiers.add(spec);
      }
    }

    const resolvedImports = new Set<string>();
    const unresolvedImports = new Set<string>();

    for (const spec of rawSpecifiers) {
      const { resolved, inTreeOnly } = resolveImportTarget(raw.path, spec, indexedPaths, allTreePaths, aliases);
      if (resolved && resolved !== raw.path) {
        resolvedImports.add(resolved);
        const edgeId = `${raw.path}->${resolved}`;
        edgeMap.set(edgeId, {
          id: edgeId,
          source: raw.path,
          target: resolved,
          relationshipType: "static",
          label: "imports",
        });
      } else if (inTreeOnly && inTreeOnly !== raw.path) {
        unresolvedImports.add(inTreeOnly);
        const edgeId = `${raw.path}->${inTreeOnly}`;
        if (!edgeMap.has(edgeId)) {
          edgeMap.set(edgeId, {
            id: edgeId,
            source: raw.path,
            target: inTreeOnly,
            relationshipType: "inferred",
            label: "tree-ref",
          });
        }
      } else if (spec.startsWith(".") || spec.startsWith("@/") || spec.startsWith("~/")) {
        unresolvedImports.add(spec);
      }
    }

    const metrics = extractSymbolsAndMetrics(raw.path, raw.content);
    const layer = classifyLayer(raw.path, raw.content);

    return {
      path: raw.path,
      content: raw.content,
      lineCount: raw.content.split("\n").length,
      sizeBytes: raw.sizeBytes,
      language: detectLanguage(raw.path),
      imports: [...resolvedImports],
      unresolvedImports: [...unresolvedImports],
      exports: metrics.exports,
      symbols: metrics.symbols,
      layer,
      complexityScore: metrics.complexityScore,
      largeFunctions: metrics.largeFunctions,
      todos: metrics.todos,
      hasErrorHandling: metrics.hasErrorHandling,
      isTest: isTestFile(raw.path),
      isEntryPoint: isEntryPointFile(raw.path),
      isConfig: isConfigFile(raw.path),
      truncated: raw.truncated,
    };
  });

  const edges = [...edgeMap.values()];
  const cycles = detectCycles(
    files.map((f) => f.path),
    edges,
  );
  const cycleNodeSet = new Set(cycles.flat());
  const cycleEdgeSet = new Set<string>();
  for (const cycle of cycles) {
    for (let i = 0; i < cycle.length - 1; i++) {
      cycleEdgeSet.add(`${cycle[i]}->${cycle[i + 1]}`);
    }
  }
  for (const edge of edges) {
    if (cycleEdgeSet.has(edge.id)) edge.isCycle = true;
  }

  const fileMap = new Map(files.map((f) => [f.path, f]));
  const extraTreeTargets = new Set<string>();
  for (const edge of edges) {
    if (!fileMap.has(edge.target)) extraTreeTargets.add(edge.target);
  }

  const nodes: GraphNode[] = [
    ...files.map((f) => ({
      id: f.path,
      label: f.path.split("/").pop() ?? f.path,
      path: f.path,
      layer: f.layer,
      language: f.language,
      lineCount: f.lineCount,
      symbolCount: f.symbols.length,
      isEntryPoint: f.isEntryPoint,
      isTest: f.isTest,
      isConfig: f.isConfig,
      hasCycle: cycleNodeSet.has(f.path),
      moduleGroup: f.path.includes("/") ? f.path.split("/").slice(0, 2).join("/") : "root",
    })),
    ...[...extraTreeTargets].slice(0, 40).map((path) => ({
      id: path,
      label: path.split("/").pop() ?? path,
      path,
      layer: classifyLayer(path, ""),
      language: detectLanguage(path),
      lineCount: 0,
      symbolCount: 0,
      isEntryPoint: isEntryPointFile(path),
      isTest: isTestFile(path),
      isConfig: isConfigFile(path),
      hasCycle: false,
      moduleGroup: path.includes("/") ? path.split("/").slice(0, 2).join("/") : "root",
    })),
  ];

  // Determine which graph modes have actual repository evidence
  const availableGraphModes: GraphMode[] = ["system", "module", "file"];
  if (files.some((f) => f.symbols.length > 0)) availableGraphModes.push("symbol");
  if (files.some((f) => f.layer === "routing" || f.layer === "controllers")) availableGraphModes.push("api-flow");
  if (files.some((f) => f.layer === "services" || f.layer === "data-access")) availableGraphModes.push("data-flow");
  if (files.some((f) => f.layer === "database" || f.layer === "data-access")) availableGraphModes.push("database");
  if (files.some((f) => f.layer === "presentation" || f.language === "TSX" || f.language === "JSX" || f.language === "Vue" || f.language === "Svelte")) {
    availableGraphModes.push("component");
  }
  const hasMonorepoOrServices =
    tree.some((t) => /^(packages|apps|services)\//i.test(t.path)) ||
    files.some((f) => /docker-compose/i.test(f.path));
  if (hasMonorepoOrServices) availableGraphModes.push("microservice");
  if (edges.length > 0) availableGraphModes.push("impact");

  return { files, nodes, edges, cycles, availableGraphModes };
}
