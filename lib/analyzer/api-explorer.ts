import type { ApiEndpoint, RepoFile } from "@/types/repo";

const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"] as const;

function nextAppRoutePath(filePath: string): string | null {
  const match = /(?:^|\/)app\/(.*)\/route\.(ts|tsx|js|jsx|mjs)$/.exec(filePath);
  if (!match) {
    if (/(?:^|\/)app\/route\.(ts|tsx|js|jsx|mjs)$/.test(filePath)) return "/";
    return null;
  }
  const cleanSegments = match[1]
    .split("/")
    .filter((seg) => !(seg.startsWith("(") && seg.endsWith(")")))
    .map((seg) => (seg.startsWith("[") && seg.endsWith("]") ? `:${seg.slice(1, -1)}` : seg));
  return `/${cleanSegments.join("/")}`;
}

function nextPagesApiPath(filePath: string): string | null {
  const match = /(?:^|\/)pages\/api\/(.*)\.(ts|tsx|js|jsx|mjs)$/.exec(filePath);
  if (!match) return null;
  const route = match[1]
    .replace(/\/index$/, "")
    .replace(/\[\.\.\.([^\]]+)\]/g, "*$1")
    .replace(/\[([^\]]+)\]/g, ":$1");
  return `/api/${route}`;
}

function detectAuthSignal(content: string): "detected" | "not-detected" | "unknown" {
  if (/(getServerSession|verifyToken|jwt\.verify|requireAuth|authMiddleware|authenticate|Depends\(.*auth|@login_required|Authorization|bearer)/i.test(content)) {
    return "detected";
  }
  if (/public/i.test(content)) return "not-detected";
  return "unknown";
}

function extractParams(routePath: string, content: string): string[] {
  const params = new Set<string>();
  const routeMatches = routePath.matchAll(/:([A-Za-z_]\w*)|\{([A-Za-z_]\w*)\}/g);
  for (const m of routeMatches) {
    const p = m[1] ?? m[2];
    if (p) params.add(`path:${p}`);
  }
  const queryMatches = content.matchAll(/(?:searchParams\.get|req\.query\.|request\.args\.get)\(\s*["']([^"']+)["']/g);
  for (const m of queryMatches) {
    if (m[1]) params.add(`query:${m[1]}`);
  }
  if (/(?:request|req)\.json\(\)|req\.body\b|request\.get_json/.test(content)) {
    params.add("body:json");
  }
  return [...params].slice(0, 12);
}

function extractValidationSchema(content: string): string | null {
  const zodMatch = /([A-Za-z_]\w*Schema)\.(?:safeParse|parse)\(/.exec(content);
  if (zodMatch) return `Zod (${zodMatch[1]})`;
  const pydanticMatch = /:\s*([A-Z][A-Za-z0-9_]*)\s*(?:=|,|\))/.exec(content);
  if (/pydantic|BaseModel/.test(content) && pydanticMatch) return `Pydantic (${pydanticMatch[1]})`;
  if (/joi\.|yup\.|express-validator/i.test(content)) return "Schema validator detected";
  return null;
}

function traceConnectedArtifacts(
  startFile: RepoFile,
  fileMap: Map<string, RepoFile>,
  allFiles: RepoFile[],
): {
  middleware: string[];
  connectedServices: string[];
  databaseInteractions: string[];
  relatedTests: string[];
  flowSteps: ApiEndpoint["flowSteps"];
} {
  const visited = new Set<string>([startFile.path]);
  const queue = [...startFile.imports];
  const middleware = new Set<string>();
  const connectedServices = new Set<string>();
  const databaseInteractions = new Set<string>();

  let hops = 0;
  while (queue.length > 0 && hops < 30) {
    hops++;
    const nextPath = queue.shift()!;
    if (visited.has(nextPath)) continue;
    visited.add(nextPath);
    const dep = fileMap.get(nextPath);
    if (!dep) continue;

    if (dep.layer === "auth" || /middleware/i.test(dep.path)) middleware.add(dep.path);
    if (dep.layer === "services" || dep.layer === "business-logic" || dep.layer === "external") {
      connectedServices.add(dep.path);
    }
    if (dep.layer === "database" || dep.layer === "data-access") {
      databaseInteractions.add(dep.path);
    }
    for (const child of dep.imports) {
      if (!visited.has(child)) queue.push(child);
    }
  }

  if (/(prisma\.|db\.|SELECT\s+|INSERT\s+|UPDATE\s+|mongoose\.|sqlalchemy)/i.test(startFile.content)) {
    databaseInteractions.add("Direct DB query in handler");
  }

  const baseName = (startFile.path.split("/").pop() ?? "").replace(/\.[^.]+$/, "");
  const relatedTests = allFiles
    .filter((f) => f.isTest && (f.imports.includes(startFile.path) || (baseName.length > 2 && f.content.includes(baseName))))
    .map((f) => f.path)
    .slice(0, 6);

  const flowSteps: ApiEndpoint["flowSteps"] = [
    { stage: "Client", label: "HTTP Request" },
    { stage: "Route", label: startFile.path, file: startFile.path, line: 1 },
  ];
  const mwFirst = [...middleware][0];
  if (mwFirst) flowSteps.push({ stage: "Middleware", label: mwFirst, file: mwFirst });
  const svcFirst = [...connectedServices][0];
  if (svcFirst) flowSteps.push({ stage: "Service", label: svcFirst, file: svcFirst });
  const dbFirst = [...databaseInteractions][0];
  if (dbFirst) {
    flowSteps.push({
      stage: "Database",
      label: dbFirst,
      file: dbFirst === "Direct DB query in handler" ? startFile.path : dbFirst,
    });
  }
  flowSteps.push({ stage: "Response", label: "JSON / HTTP Response" });

  return {
    middleware: [...middleware].slice(0, 6),
    connectedServices: [...connectedServices].slice(0, 8),
    databaseInteractions: [...databaseInteractions].slice(0, 6),
    relatedTests,
    flowSteps,
  };
}

export function discoverApiEndpoints(files: RepoFile[]): ApiEndpoint[] {
  const fileMap = new Map(files.map((f) => [f.path, f]));
  const endpoints: ApiEndpoint[] = [];
  const seenIds = new Set<string>();

  for (const file of files) {
    if (file.isTest) continue;
    const lines = file.content.split("\n");
    const traces = traceConnectedArtifacts(file, fileMap, files);
    const authRequired = detectAuthSignal(file.content);
    const validationSchema = extractValidationSchema(file.content);

    // 1. Next.js App Router
    const appPath = nextAppRoutePath(file.path);
    if (appPath) {
      lines.forEach((line, idx) => {
        const match = /export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\b/.exec(line);
        if (match) {
          const method = match[1] as ApiEndpoint["method"];
          const id = `${method}:${appPath}:${file.path}`;
          if (!seenIds.has(id)) {
            seenIds.add(id);
            endpoints.push({
              id,
              method,
              path: appPath,
              handlerFile: file.path,
              startLine: idx + 1,
              endLine: Math.min(lines.length, idx + 35),
              framework: "Next.js App Router",
              controller: `${method} handler`,
              middleware: traces.middleware,
              authRequired,
              params: extractParams(appPath, file.content),
              validationSchema,
              responseHint: /NextResponse\.json|Response\.json/.test(file.content) ? "JSON" : null,
              connectedServices: traces.connectedServices,
              databaseInteractions: traces.databaseInteractions,
              relatedTests: traces.relatedTests,
              flowSteps: traces.flowSteps,
            });
          }
        }
      });
      continue;
    }

    // 2. Next.js Pages API
    const pagesPath = nextPagesApiPath(file.path);
    if (pagesPath) {
      const id = `ALL:${pagesPath}:${file.path}`;
      if (!seenIds.has(id)) {
        seenIds.add(id);
        endpoints.push({
          id,
          method: "ALL",
          path: pagesPath,
          handlerFile: file.path,
          startLine: 1,
          endLine: Math.min(lines.length, 40),
          framework: "Next.js Pages API",
          controller: "default handler",
          middleware: traces.middleware,
          authRequired,
          params: extractParams(pagesPath, file.content),
          validationSchema,
          responseHint: /res\.json/.test(file.content) ? "JSON" : null,
          connectedServices: traces.connectedServices,
          databaseInteractions: traces.databaseInteractions,
          relatedTests: traces.relatedTests,
          flowSteps: traces.flowSteps,
        });
      }
      continue;
    }

    // 3. Express / Fastify / Hono / Koa
    lines.forEach((line, idx) => {
      const expressMatch = /\b(?:app|router|server|route)\.(get|post|put|patch|delete|options|head|all)\(\s*["'`]([^"'`]+)["'`]/i.exec(line);
      if (expressMatch) {
        const method = expressMatch[1].toUpperCase() as ApiEndpoint["method"];
        const routePath = expressMatch[2];
        const id = `${method}:${routePath}:${file.path}:${idx + 1}`;
        if (!seenIds.has(id) && (HTTP_METHODS as readonly string[]).concat(["ALL"]).includes(method)) {
          seenIds.add(id);
          endpoints.push({
            id,
            method,
            path: routePath,
            handlerFile: file.path,
            startLine: idx + 1,
            endLine: Math.min(lines.length, idx + 20),
            framework: "Node HTTP Router",
            controller: file.path.split("/").pop() ?? null,
            middleware: traces.middleware,
            authRequired,
            params: extractParams(routePath, file.content),
            validationSchema,
            responseHint: /res\.json|c\.json|reply\.send/.test(file.content) ? "JSON" : null,
            connectedServices: traces.connectedServices,
            databaseInteractions: traces.databaseInteractions,
            relatedTests: traces.relatedTests,
            flowSteps: traces.flowSteps,
          });
        }
      }

      // 4. FastAPI / Flask decorators
      const pyDecorator = /^\s*@(?:app|router|bp|blueprint)\.(get|post|put|patch|delete|route)\(\s*["']([^"']+)["']/i.exec(line);
      if (pyDecorator) {
        const rawMethod = pyDecorator[1].toUpperCase();
        const method = (rawMethod === "ROUTE" ? "GET" : rawMethod) as ApiEndpoint["method"];
        const routePath = pyDecorator[2];
        const id = `${method}:${routePath}:${file.path}:${idx + 1}`;
        if (!seenIds.has(id)) {
          seenIds.add(id);
          endpoints.push({
            id,
            method,
            path: routePath,
            handlerFile: file.path,
            startLine: idx + 1,
            endLine: Math.min(lines.length, idx + 25),
            framework: /FastAPI|APIRouter/.test(file.content) ? "FastAPI" : "Flask",
            controller: lines[idx + 1]?.match(/def\s+([A-Za-z_]\w*)/)?.[1] ?? null,
            middleware: traces.middleware,
            authRequired,
            params: extractParams(routePath, file.content),
            validationSchema,
            responseHint: "JSON",
            connectedServices: traces.connectedServices,
            databaseInteractions: traces.databaseInteractions,
            relatedTests: traces.relatedTests,
            flowSteps: traces.flowSteps,
          });
        }
      }

      // 5. Go Gin / Chi / Echo / net/http
      const goMatch =
        /\.(GET|POST|PUT|PATCH|DELETE|Get|Post|Put|Patch|Delete)\(\s*["']([^"']+)["']/.exec(line) ||
        /http\.HandleFunc\(\s*["']([^"']+)["']/.exec(line);
      if (goMatch && file.language === "Go") {
        const isHandleFunc = goMatch.length === 2;
        const method = (isHandleFunc ? "ALL" : goMatch[1].toUpperCase()) as ApiEndpoint["method"];
        const routePath = isHandleFunc ? goMatch[1] : goMatch[2];
        const id = `${method}:${routePath}:${file.path}:${idx + 1}`;
        if (!seenIds.has(id)) {
          seenIds.add(id);
          endpoints.push({
            id,
            method,
            path: routePath,
            handlerFile: file.path,
            startLine: idx + 1,
            endLine: Math.min(lines.length, idx + 20),
            framework: "Go HTTP",
            controller: null,
            middleware: traces.middleware,
            authRequired,
            params: extractParams(routePath, file.content),
            validationSchema,
            responseHint: null,
            connectedServices: traces.connectedServices,
            databaseInteractions: traces.databaseInteractions,
            relatedTests: traces.relatedTests,
            flowSteps: traces.flowSteps,
          });
        }
      }
    });
  }

  return endpoints.slice(0, 120);
}
