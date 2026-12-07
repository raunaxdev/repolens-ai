import type { DependencyPackage, OsvVulnerability, RepoFile } from "@/types/repo";

function cleanSemver(raw: string): string {
  return raw.trim().replace(/^[~^>=<v]+/, "").split(" ")[0] ?? raw.trim();
}

function findRelatedModules(pkgName: string, files: RepoFile[]): string[] {
  const escaped = pkgName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`["']${escaped}(?:/[^"']*)?["']|\\bimport\\s+${escaped}\\b|\\bfrom\\s+${escaped}\\b`);
  return files
    .filter((f) => !f.isConfig && pattern.test(f.content))
    .map((f) => f.path)
    .slice(0, 8);
}

function parsePackageJson(file: RepoFile, allFiles: RepoFile[]): DependencyPackage[] {
  try {
    const pkg = JSON.parse(file.content) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
      license?: string;
    };
    const packages: DependencyPackage[] = [];
    const groups: Array<[Record<string, string> | undefined, DependencyPackage["scope"]]> = [
      [pkg.dependencies, "runtime"],
      [pkg.devDependencies, "dev"],
      [pkg.peerDependencies, "peer"],
      [pkg.optionalDependencies, "optional"],
    ];
    for (const [deps, scope] of groups) {
      if (!deps) continue;
      for (const [name, version] of Object.entries(deps)) {
        packages.push({
          name,
          version: String(version),
          ecosystem: "npm",
          scope,
          isDirect: true,
          manifestPath: file.path,
          license: null,
          vulnerabilities: [],
          vulnerabilityStatus: "unverified",
          relatedModules: findRelatedModules(name, allFiles),
        });
      }
    }
    return packages;
  } catch {
    return [];
  }
}

function parseRequirementsTxt(file: RepoFile, allFiles: RepoFile[]): DependencyPackage[] {
  const packages: DependencyPackage[] = [];
  for (const rawLine of file.content.split("\n")) {
    const line = rawLine.split("#")[0]?.trim();
    if (!line || line.startsWith("-")) continue;
    const match = /^([A-Za-z0-9_.-]+)\s*(?:([=<>!~]+)\s*([^\s;]+))?/.exec(line);
    if (!match) continue;
    packages.push({
      name: match[1],
      version: match[3] ? `${match[2] ?? "=="}${match[3]}` : "unspecified",
      ecosystem: "PyPI",
      scope: /dev|test/i.test(file.path) ? "dev" : "runtime",
      isDirect: true,
      manifestPath: file.path,
      license: null,
      vulnerabilities: [],
      vulnerabilityStatus: "unverified",
      relatedModules: findRelatedModules(match[1], allFiles),
    });
  }
  return packages;
}

function parsePyprojectToml(file: RepoFile, allFiles: RepoFile[]): DependencyPackage[] {
  const packages: DependencyPackage[] = [];
  const matches = file.content.matchAll(/["']([A-Za-z0-9_.-]+)(?:\[[^\]]+\])?\s*([=<>!~^]+[^"']*)?["']/g);
  const seen = new Set<string>();
  for (const m of matches) {
    const name = m[1];
    if (!name || seen.has(name) || /^(python|requires|setuptools|hatchling|poetry-core)$/i.test(name)) continue;
    seen.add(name);
    packages.push({
      name,
      version: m[2]?.trim() || "unspecified",
      ecosystem: "PyPI",
      scope: "runtime",
      isDirect: true,
      manifestPath: file.path,
      license: null,
      vulnerabilities: [],
      vulnerabilityStatus: "unverified",
      relatedModules: findRelatedModules(name, allFiles),
    });
  }
  return packages.slice(0, 80);
}

function parseGoMod(file: RepoFile, allFiles: RepoFile[]): DependencyPackage[] {
  const packages: DependencyPackage[] = [];
  const lines = file.content.split("\n");
  let inRequire = false;
  for (const raw of lines) {
    const line = raw.split("//")[0]?.trim() ?? "";
    const indirect = /\/\/\s*indirect/.test(raw);
    if (line.startsWith("require (")) {
      inRequire = true;
      continue;
    }
    if (inRequire && line === ")") {
      inRequire = false;
      continue;
    }
    const clean = line.replace(/^require\s+/, "");
    if ((inRequire || line.startsWith("require ")) && clean) {
      const parts = clean.split(/\s+/);
      if (parts.length >= 2 && parts[0].includes(".")) {
        packages.push({
          name: parts[0],
          version: parts[1],
          ecosystem: "Go",
          scope: "runtime",
          isDirect: !indirect,
          manifestPath: file.path,
          license: null,
          vulnerabilities: [],
          vulnerabilityStatus: "unverified",
          relatedModules: findRelatedModules(parts[0], allFiles),
        });
      }
    }
  }
  return packages;
}

function parseCargoToml(file: RepoFile, allFiles: RepoFile[]): DependencyPackage[] {
  const packages: DependencyPackage[] = [];
  let section: "runtime" | "dev" | null = null;
  for (const raw of file.content.split("\n")) {
    const line = raw.split("#")[0]?.trim() ?? "";
    if (!line) continue;
    if (line.startsWith("[")) {
      if (line === "[dependencies]") section = "runtime";
      else if (line === "[dev-dependencies]") section = "dev";
      else section = null;
      continue;
    }
    if (!section) continue;
    const match = /^([A-Za-z0-9_-]+)\s*=\s*(?:"([^"]+)"|\{[^}]*version\s*=\s*"([^"]+)")/.exec(line);
    if (match) {
      packages.push({
        name: match[1],
        version: match[2] ?? match[3] ?? "*",
        ecosystem: "crates.io",
        scope: section,
        isDirect: true,
        manifestPath: file.path,
        license: null,
        vulnerabilities: [],
        vulnerabilityStatus: "unverified",
        relatedModules: findRelatedModules(match[1], allFiles),
      });
    }
  }
  return packages;
}

function parseMavenOrGradle(file: RepoFile, allFiles: RepoFile[]): DependencyPackage[] {
  const packages: DependencyPackage[] = [];
  if (file.path.endsWith(".xml")) {
    const depBlocks = file.content.matchAll(/<dependency>([\s\S]*?)<\/dependency>/g);
    for (const block of depBlocks) {
      const g = /<groupId>([^<]+)<\/groupId>/.exec(block[1])?.[1]?.trim();
      const a = /<artifactId>([^<]+)<\/artifactId>/.exec(block[1])?.[1]?.trim();
      const v = /<version>([^<]+)<\/version>/.exec(block[1])?.[1]?.trim();
      const s = /<scope>([^<]+)<\/scope>/.exec(block[1])?.[1]?.trim();
      if (g && a) {
        const name = `${g}:${a}`;
        packages.push({
          name,
          version: v ?? "managed",
          ecosystem: "Maven",
          scope: s === "test" ? "dev" : "runtime",
          isDirect: true,
          manifestPath: file.path,
          license: null,
          vulnerabilities: [],
          vulnerabilityStatus: "unverified",
          relatedModules: findRelatedModules(a, allFiles),
        });
      }
    }
  } else {
    const gradleMatches = file.content.matchAll(/(implementation|api|testImplementation|runtimeOnly)\s*\(?["']([^:"']+):([^:"']+):([^"']+)["']\)?/g);
    for (const m of gradleMatches) {
      const name = `${m[2]}:${m[3]}`;
      packages.push({
        name,
        version: m[4],
        ecosystem: "Maven",
        scope: m[1].toLowerCase().includes("test") ? "dev" : "runtime",
        isDirect: true,
        manifestPath: file.path,
        license: null,
        vulnerabilities: [],
        vulnerabilityStatus: "unverified",
        relatedModules: findRelatedModules(m[3], allFiles),
      });
    }
  }
  return packages;
}

function mapOsvSeverity(vuln: { database_specific?: { severity?: string }; severity?: Array<{ score?: string }> }): OsvVulnerability["severity"] {
  const dbSev = vuln.database_specific?.severity?.toUpperCase();
  if (dbSev === "CRITICAL") return "Critical";
  if (dbSev === "HIGH") return "High";
  if (dbSev === "MODERATE" || dbSev === "MEDIUM") return "Medium";
  if (dbSev === "LOW") return "Low";
  return "Unknown";
}

export async function analyzeDependenciesWithOsv(files: RepoFile[]): Promise<{
  dependencies: DependencyPackage[];
  osvChecked: boolean;
}> {
  const rawPackages: DependencyPackage[] = [];

  for (const file of files) {
    const base = (file.path.split("/").pop() ?? "").toLowerCase();
    if (base === "package.json") rawPackages.push(...parsePackageJson(file, files));
    else if (base.startsWith("requirements") && base.endsWith(".txt")) rawPackages.push(...parseRequirementsTxt(file, files));
    else if (base === "pyproject.toml") rawPackages.push(...parsePyprojectToml(file, files));
    else if (base === "go.mod") rawPackages.push(...parseGoMod(file, files));
    else if (base === "cargo.toml") rawPackages.push(...parseCargoToml(file, files));
    else if (base === "pom.xml" || base === "build.gradle" || base === "build.gradle.kts") {
      rawPackages.push(...parseMavenOrGradle(file, files));
    }
  }

  // Deduplicate by manifest + name + scope
  const dedupedMap = new Map<string, DependencyPackage>();
  for (const pkg of rawPackages) {
    const key = `${pkg.manifestPath}::${pkg.name}::${pkg.scope}`;
    if (!dedupedMap.has(key)) dedupedMap.set(key, pkg);
  }
  const dependencies = [...dedupedMap.values()].slice(0, 150);

  // Query OSV.dev batch API for packages with concrete versions (up to 60 queries)
  const queryCandidates = dependencies
    .map((pkg, index) => ({ pkg, index, cleanVer: cleanSemver(pkg.version) }))
    .filter(
      ({ pkg, cleanVer }) =>
        pkg.ecosystem !== "Unknown" &&
        /^\d+\.\d+/.test(cleanVer) &&
        !cleanVer.includes("*") &&
        !cleanVer.includes("workspace"),
    )
    .slice(0, 60);

  if (queryCandidates.length === 0) {
    return { dependencies, osvChecked: false };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch("https://api.osv.dev/v1/querybatch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        queries: queryCandidates.map(({ pkg, cleanVer }) => ({
          version: cleanVer,
          package: {
            name: pkg.name,
            ecosystem: pkg.ecosystem,
          },
        })),
      }),
    });

    if (!response.ok) {
      return { dependencies, osvChecked: false };
    }

    const payload = (await response.json()) as {
      results?: Array<{
        vulns?: Array<{
          id: string;
          summary?: string;
          aliases?: string[];
          database_specific?: { severity?: string };
          severity?: Array<{ score?: string }>;
          references?: Array<{ url?: string }>;
        }>;
      }>;
    };

    const results = payload.results ?? [];
    queryCandidates.forEach(({ pkg }, idx) => {
      const vulns = results[idx]?.vulns ?? [];
      if (vulns.length === 0) {
        pkg.vulnerabilityStatus = "clean";
        return;
      }
      pkg.vulnerabilityStatus = "vulnerable";
      pkg.vulnerabilities = vulns.slice(0, 8).map((v) => ({
        id: v.id,
        summary: v.summary || "Known vulnerability reported in OSV database.",
        severity: mapOsvSeverity(v),
        aliases: v.aliases ?? [],
        referenceUrl: v.references?.[0]?.url ?? `https://osv.dev/vulnerability/${encodeURIComponent(v.id)}`,
      }));
    });

    return { dependencies, osvChecked: true };
  } catch {
    return { dependencies, osvChecked: false };
  } finally {
    clearTimeout(timeout);
  }
}
