import { detectSecretMatches, redactSecrets } from "@/lib/security";
import type {
  BugFinding,
  CodeQualityMetrics,
  DependencyPackage,
  GraphEdge,
  RepoFile,
  SecurityFinding,
  TestingSummary,
  TreeEntry,
} from "@/types/repo";

export function scanStaticSecurity(
  files: RepoFile[],
  dependencies: DependencyPackage[],
): SecurityFinding[] {
  const findings: SecurityFinding[] = [];
  let counter = 1;

  for (const file of files) {
    if (file.isTest) continue;
    const lines = file.content.split("\n");

    // 1. Secret detection (strictly redacted)
    const secrets = detectSecretMatches(file.content);
    for (const secret of secrets) {
      findings.push({
        id: `sec-secret-${counter++}`,
        title: `Potential exposed ${secret.kind}`,
        category: "Exposed Credentials",
        severity: "Critical",
        confidence: "Medium",
        description: `A string matching ${secret.kind} was detected in source code. Values have been redacted before display.`,
        evidence: secret.redactedSnippet,
        filePath: file.path,
        startLine: secret.line,
        endLine: secret.line,
        suggestedAction: "Move credentials into server-side environment variables and rotate any exposed key.",
        verificationStatus: "Needs Verification",
      });
    }

    // 2. Code security sinks
    lines.forEach((line, idx) => {
      const lineNo = idx + 1;
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("#")) return;

      if (/dangerouslySetInnerHTML|innerHTML\s*=|document\.write\(/i.test(line)) {
        findings.push({
          id: `sec-xss-${counter++}`,
          title: "Potential DOM XSS sink",
          category: "Cross-Site Scripting (XSS)",
          severity: "High",
          confidence: "Medium",
          description: "Direct HTML injection API detected. Ensure untrusted input is sanitized before rendering.",
          evidence: redactSecrets(trimmed).slice(0, 140),
          filePath: file.path,
          startLine: lineNo,
          endLine: lineNo,
          suggestedAction: "Use safe text rendering or sanitize HTML with a strict sanitizer such as DOMPurify.",
          verificationStatus: "Confirmed Static",
        });
      }

      if (/\b(eval|new Function)\s*\(/.test(line) && !file.isConfig) {
        findings.push({
          id: `sec-eval-${counter++}`,
          title: "Dynamic code execution via eval/Function",
          category: "Code Injection",
          severity: "High",
          confidence: "High",
          description: "Dynamic code evaluation can lead to arbitrary code execution if user-controlled data reaches it.",
          evidence: redactSecrets(trimmed).slice(0, 140),
          filePath: file.path,
          startLine: lineNo,
          endLine: lineNo,
          suggestedAction: "Replace eval/Function with structured parsing or safe lookup maps.",
          verificationStatus: "Confirmed Static",
        });
      }

      if (/(SELECT|INSERT|UPDATE|DELETE)\s+[\s\S]*(\$\{|\+\s*[a-zA-Z_]|%\s*\()/i.test(line)) {
        findings.push({
          id: `sec-sqli-${counter++}`,
          title: "Possible interpolated SQL query",
          category: "SQL Injection",
          severity: "High",
          confidence: "Medium",
          description: "SQL statement appears to use string interpolation or concatenation rather than parameterized bindings.",
          evidence: redactSecrets(trimmed).slice(0, 140),
          filePath: file.path,
          startLine: lineNo,
          endLine: lineNo,
          suggestedAction: "Use parameterized queries or prepared statements provided by your database driver.",
          verificationStatus: "Needs Verification",
        });
      }

      if (/createHash\(\s*["'](md5|sha1)["']\s*\)/i.test(line)) {
        findings.push({
          id: `sec-crypto-${counter++}`,
          title: "Weak cryptographic hash algorithm (MD5/SHA1)",
          category: "Unsafe Cryptography",
          severity: "Medium",
          confidence: "High",
          description: "MD5 and SHA-1 are cryptographically broken for password hashing or integrity guarantees.",
          evidence: redactSecrets(trimmed).slice(0, 140),
          filePath: file.path,
          startLine: lineNo,
          endLine: lineNo,
          suggestedAction: "Use SHA-256/SHA-512 for digests or Argon2/scrypt/bcrypt for passwords.",
          verificationStatus: "Confirmed Static",
        });
      }

      if (/rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["']0["']/.test(line)) {
        findings.push({
          id: `sec-tls-${counter++}`,
          title: "TLS certificate verification disabled",
          category: "Insecure Configuration",
          severity: "High",
          confidence: "High",
          description: "Disabling TLS certificate checks exposes network traffic to man-in-the-middle attacks.",
          evidence: redactSecrets(trimmed).slice(0, 140),
          filePath: file.path,
          startLine: lineNo,
          endLine: lineNo,
          suggestedAction: "Remove rejectUnauthorized: false and configure proper CA certificates.",
          verificationStatus: "Confirmed Static",
        });
      }
    });
  }

  // 3. OSV verified vulnerable dependencies
  for (const pkg of dependencies) {
    for (const vuln of pkg.vulnerabilities) {
      findings.push({
        id: `sec-osv-${pkg.name}-${vuln.id}`,
        title: `${pkg.name}@${pkg.version}: ${vuln.id}`,
        category: "Vulnerable Dependency",
        severity: vuln.severity === "Unknown" ? "Medium" : vuln.severity,
        confidence: "High",
        description: vuln.summary,
        evidence: `${pkg.manifestPath} (${pkg.ecosystem}) · Aliases: ${vuln.aliases.join(", ") || "None"}`,
        filePath: pkg.manifestPath,
        startLine: 1,
        endLine: 1,
        suggestedAction: vuln.referenceUrl
          ? `Upgrade ${pkg.name} to a patched release. Advisory: ${vuln.referenceUrl}`
          : `Upgrade ${pkg.name} to a non-vulnerable version.`,
        verificationStatus: "OSV Verified",
      });
    }
  }

  return findings.slice(0, 80);
}

export function scanStaticBugCandidates(files: RepoFile[]): BugFinding[] {
  const candidates: BugFinding[] = [];
  let counter = 1;

  for (const file of files) {
    if (file.isTest || file.isConfig) continue;
    const lines = file.content.split("\n");

    lines.forEach((line, idx) => {
      const lineNo = idx + 1;
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("#")) return;

      // Empty catch blocks
      if (/catch\s*(?:\([^)]*\))?\s*\{\s*\}/.test(line)) {
        candidates.push({
          id: `static-bug-${counter++}`,
          title: "Empty catch block silently swallows errors",
          category: "Incorrect Error Handling",
          severity: "Medium",
          confidence: "High",
          filePath: file.path,
          startLine: lineNo,
          endLine: lineNo,
          codeSnippet: trimmed.slice(0, 140),
          explanation: "Exceptions caught here are silently discarded without logging, rethrowing, or fallback handling.",
          potentialImpact: "Failures can go unnoticed and leave downstream state inconsistent.",
          suggestedCorrection: "Log or handle the error explicitly, or rethrow with contextual information.",
          verificationStatus: "Confirmed Static",
        });
      }

      // Infinite loop pattern without obvious break/return nearby
      if (/^\s*while\s*\(\s*(true|1)\s*\)/.test(line)) {
        const block = lines.slice(idx, Math.min(lines.length, idx + 20)).join("\n");
        if (!/\b(break|return|throw|await)\b/.test(block)) {
          candidates.push({
            id: `static-bug-${counter++}`,
            title: "Unbounded while(true) loop without visible exit in next 20 lines",
            category: "Infinite Loop Risk",
            severity: "Medium",
            confidence: "Low",
            filePath: file.path,
            startLine: lineNo,
            endLine: Math.min(lines.length, lineNo + 5),
            codeSnippet: trimmed.slice(0, 140),
            explanation: "Loop condition is unconditionally truthy without an immediate break or return in the inspected window.",
            potentialImpact: "May hang execution or exhaust CPU if exit condition is missing or unreachable.",
            suggestedCorrection: "Verify termination guards and add a bounded iteration count or explicit break condition.",
            verificationStatus: "Needs Verification",
          });
        }
      }
    });
  }

  return candidates.slice(0, 40);
}

export function computeCodeQualityMetrics(
  files: RepoFile[],
  edges: GraphEdge[],
  cycles: string[][],
): CodeQualityMetrics {
  const codeFiles = files.filter((f) => !f.isConfig);
  const avgComplexity =
    codeFiles.length > 0
      ? Number((codeFiles.reduce((acc, f) => acc + f.complexityScore, 0) / codeFiles.length).toFixed(1))
      : 0;

  const sortedByComplexity = [...codeFiles].sort((a, b) => b.complexityScore - a.complexityScore);
  const maxComplexityFile = sortedByComplexity[0]
    ? { path: sortedByComplexity[0].path, score: sortedByComplexity[0].complexityScore }
    : null;

  const largeFiles = codeFiles
    .filter((f) => f.lineCount >= 220)
    .sort((a, b) => b.lineCount - a.lineCount)
    .slice(0, 15)
    .map((f) => ({ path: f.path, lineCount: f.lineCount }));

  const largeFunctions = codeFiles
    .flatMap((f) => f.largeFunctions.map((fn) => ({ path: f.path, ...fn })))
    .sort((a, b) => b.lines - a.lines)
    .slice(0, 20);

  // Dead-code export candidates: exported symbols in non-entry/non-test files not referenced anywhere in other indexed files
  const combinedOtherContent = new Map<string, string>();
  for (const file of files) {
    combinedOtherContent.set(file.path, file.content);
  }
  const deadCodeCandidates: CodeQualityMetrics["deadCodeCandidates"] = [];
  for (const file of codeFiles) {
    if (file.isEntryPoint || file.isTest || file.layer === "routing") continue;
    for (const sym of file.symbols.filter((s) => s.exported && s.name.length > 2)) {
      let referencedElsewhere = false;
      for (const [otherPath, otherText] of combinedOtherContent.entries()) {
        if (otherPath !== file.path && otherText.includes(sym.name)) {
          referencedElsewhere = true;
          break;
        }
      }
      if (!referencedElsewhere) {
        deadCodeCandidates.push({ path: file.path, symbol: sym.name, line: sym.startLine });
      }
    }
  }

  const todos = files.flatMap((f) => f.todos.map((t) => ({ ...t, path: f.path }))).slice(0, 60);
  const filesWithoutErrorHandling = codeFiles
    .filter((f) => !f.isTest && f.lineCount > 25 && !f.hasErrorHandling)
    .map((f) => f.path)
    .slice(0, 20);

  // Duplicate symbol names across different files
  const nameToFiles = new Map<string, Set<string>>();
  for (const f of codeFiles) {
    for (const s of f.symbols) {
      if (s.name.length < 4 || /^(default|handler|index|main|GET|POST|PUT|DELETE)$/i.test(s.name)) continue;
      if (!nameToFiles.has(s.name)) nameToFiles.set(s.name, new Set());
      nameToFiles.get(s.name)!.add(f.path);
    }
  }
  const duplicateNameGroups = [...nameToFiles.entries()]
    .filter(([, paths]) => paths.size >= 2)
    .map(([name, paths]) => ({ name, files: [...paths] }))
    .slice(0, 15);

  const highCouplingFiles = codeFiles
    .map((f) => {
      const outgoing = edges.filter((e) => e.source === f.path).length;
      const incoming = edges.filter((e) => e.target === f.path).length;
      return { path: f.path, incoming, outgoing };
    })
    .filter((item) => item.incoming + item.outgoing >= 3)
    .sort((a, b) => b.incoming + b.outgoing - (a.incoming + a.outgoing))
    .slice(0, 15);

  return {
    averageComplexity: avgComplexity,
    maxComplexityFile,
    largeFiles,
    largeFunctions,
    circularDependencies: cycles,
    deadCodeCandidates: deadCodeCandidates.slice(0, 25),
    todoCount: todos.length,
    todos,
    filesWithoutErrorHandling,
    duplicateNameGroups,
    highCouplingFiles,
  };
}

export function analyzeTestingAndCoverage(
  files: RepoFile[],
  tree: TreeEntry[],
): TestingSummary {
  const frameworks = new Set<string>();
  const testConfigs: string[] = [];

  for (const f of files) {
    const base = (f.path.split("/").pop() ?? "").toLowerCase();
    if (/^(jest|vitest|playwright|cypress)\.config\./i.test(base) || base === "pytest.ini") {
      testConfigs.push(f.path);
    }
    if (base === "package.json") {
      if (/"vitest"/.test(f.content)) frameworks.add("Vitest");
      if (/"jest"/.test(f.content)) frameworks.add("Jest");
      if (/"@playwright\/test"|"playwright"/.test(f.content)) frameworks.add("Playwright");
      if (/"cypress"/.test(f.content)) frameworks.add("Cypress");
      if (/"mocha"/.test(f.content)) frameworks.add("Mocha");
      if (/"@testing-library\//.test(f.content)) frameworks.add("Testing Library");
    }
    if (/pytest/i.test(f.content) && (base === "pyproject.toml" || base.startsWith("requirements") || f.isTest)) {
      frameworks.add("pytest");
    }
    if (f.language === "Go" && f.isTest) frameworks.add("Go testing");
    if (f.language === "Rust" && (f.isTest || /#\[cfg\(test\)\]/.test(f.content))) frameworks.add("Cargo test");
  }

  // Also scan full tree for test files even beyond indexed files
  const indexedMap = new Map(files.map((f) => [f.path, f]));
  const treeTests = tree
    .filter((t) => t.type === "blob" && (/(^|\/)(__tests__|tests?|spec|e2e|cypress|playwright)(\/|$)/.test(t.path.toLowerCase()) || /\.(test|spec|e2e)\.[a-z0-9]+$/i.test(t.path) || /_test\.(go|py|rs)$/i.test(t.path)))
    .slice(0, 120);

  const testFiles: TestingSummary["testFiles"] = treeTests.map((t) => {
    const lower = t.path.toLowerCase();
    const kind: TestingSummary["testFiles"][number]["kind"] =
      /(e2e|playwright|cypress)/.test(lower)
        ? "e2e"
        : /integration/.test(lower)
          ? "integration"
          : /(unit|\.(test|spec)\.|_test\.)/.test(lower)
            ? "unit"
            : "unknown";
    return {
      path: t.path,
      kind,
      lineCount: indexedMap.get(t.path)?.lineCount ?? 0,
    };
  });

  const nonTestCodeFiles = files.filter((f) => !f.isTest && !f.isConfig);
  const modulesWithTests: TestingSummary["modulesWithTests"] = [];
  const modulesWithoutTests: string[] = [];

  for (const mod of nonTestCodeFiles) {
    const stem = (mod.path.split("/").pop() ?? "").replace(/\.[^.]+$/, "");
    const matchingTests = testFiles
      .filter((t) => {
        const indexedTest = indexedMap.get(t.path);
        if (indexedTest?.imports.includes(mod.path)) return true;
        return stem.length > 2 && t.path.toLowerCase().includes(stem.toLowerCase());
      })
      .map((t) => t.path);

    if (matchingTests.length > 0) {
      modulesWithTests.push({ module: mod.path, testFiles: matchingTests });
    } else {
      modulesWithoutTests.push(mod.path);
    }
  }

  // Only report real coverage if coverage-summary.json or lcov.info exists in indexed files
  const coverageSummaryFile = files.find((f) => f.path.endsWith("coverage-summary.json"));
  if (coverageSummaryFile) {
    try {
      const parsed = JSON.parse(coverageSummaryFile.content) as {
        total?: {
          lines?: { pct?: number };
          statements?: { pct?: number };
          functions?: { pct?: number };
          branches?: { pct?: number };
        };
      };
      if (parsed.total) {
        return {
          frameworks: [...frameworks],
          testFiles,
          testConfigs,
          modulesWithTests,
          modulesWithoutTests,
          coverageReport: {
            found: true,
            sourcePath: coverageSummaryFile.path,
            linesPct: parsed.total.lines?.pct ?? null,
            statementsPct: parsed.total.statements?.pct ?? null,
            functionsPct: parsed.total.functions?.pct ?? null,
            branchesPct: parsed.total.branches?.pct ?? null,
            note: `Parsed directly from ${coverageSummaryFile.path}.`,
          },
        };
      }
    } catch {
      // fall through to unavailable
    }
  }

  return {
    frameworks: [...frameworks],
    testFiles,
    testConfigs,
    modulesWithTests,
    modulesWithoutTests,
    coverageReport: {
      found: false,
      sourcePath: null,
      linesPct: null,
      statementsPct: null,
      functionsPct: null,
      branchesPct: null,
      note: "No committed coverage report (e.g., coverage-summary.json) was found in the repository. RepoLens never fabricates coverage percentages.",
    },
  };
}
