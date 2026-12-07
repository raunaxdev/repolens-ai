import type { GraphEdge, GraphNode, RepoFile } from "@/types/repo";

const importPatterns = [
  /(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g,
  /import\(\s*["']([^"']+)["']\s*\)/g,
  /require\(\s*["']([^"']+)["']\s*\)/g,
  /^\s*(?:from\s+([.\w]+)\s+import|import\s+([.\w]+))/gm,
];

function normalizePath(path: string) {
  const stack: string[] = [];
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") stack.pop();
    else stack.push(part);
  }
  return stack.join("/");
}

function resolveImport(source: string, specifier: string, filePaths: Set<string>) {
  const bases = specifier.startsWith(".")
    ? [normalizePath(`${source.split("/").slice(0, -1).join("/")}/${specifier}`)]
    : [normalizePath(specifier.replace(/^[@~]\//, "")), normalizePath(specifier.replace(/\./g, "/"))];
  for (const base of bases) {
    const candidates = [base, ...[".ts", ".tsx", ".js", ".jsx", ".mjs", ".py"].map((extension) => `${base}${extension}`), ...["index.ts", "index.tsx", "index.js", "__init__.py"].map((index) => `${base}/${index}`)];
    const match = candidates.find((candidate) => filePaths.has(candidate));
    if (match) return match;
  }
  return null;
}

export function parseDependencies(files: RepoFile[]) {
  const paths = new Set(files.map((file) => file.path));
  const edges = new Map<string, GraphEdge>();
  const parsedFiles = files.map((file) => {
    const imports = new Set<string>();
    for (const pattern of importPatterns) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(file.content)) !== null) {
        const specifier = match[1] ?? match[2];
        if (specifier) imports.add(specifier);
      }
    }
    const resolved = [...imports].map((specifier) => resolveImport(file.path, specifier, paths)).filter((path): path is string => path !== null);
    for (const dependency of resolved) {
      const id = `${file.path}->${dependency}`;
      edges.set(id, { id, source: file.path, target: dependency });
    }
    return { ...file, imports: resolved };
  });
  const nodes: GraphNode[] = parsedFiles.map((file) => ({
    id: file.path,
    label: file.path.split("/").pop() ?? file.path,
    path: file.path,
  }));
  return { files: parsedFiles, nodes, edges: [...edges.values()] };
}
