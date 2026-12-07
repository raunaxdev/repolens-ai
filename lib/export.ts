import type { AuditResult, BugFinding, RepositoryAnalysis } from "@/types/repo";

export function downloadTextFile(filename: string, content: string, mimeType = "text/markdown;charset=utf-8") {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildRepositoryMarkdownReport(analysis: RepositoryAnalysis): string {
  const r = analysis.repository;
  return [
    `# RepoLens AI — Repository Intelligence Report`,
    ``,
    `- **Repository:** [${r.fullName}](${r.url})`,
    `- **Branch:** \`${r.selectedBranch}\``,
    `- **Commit SHA:** \`${r.commitSha}\``,
    `- **Analysis Date:** ${r.analyzedAt}`,
    `- **Analysis Scope:** ${analysis.analysisScope.indexedFiles} indexed files / ${analysis.analysisScope.totalTreeEntries} tree entries (commit sample: ${analysis.analysisScope.commitSampleSize}, issues sampled: ${analysis.analysisScope.issuesSampled})`,
    ``,
    `## Executive Summary`,
    analysis.architecture.summary ?? "Gemini architectural summary unavailable.",
    ``,
    `### Problem & Intended Users`,
    `- **Problem solved:** ${analysis.architecture.problemSolved ?? "Not available"}`,
    `- **Intended users:** ${analysis.architecture.intendedUsers ?? "Not available"}`,
    ``,
    `### Tech Stack & Patterns`,
    `- **Patterns:** ${analysis.architecture.architecturalPatterns.join(", ") || "None reported"}`,
    `- **Stack:** ${analysis.architecture.techStack.join(", ") || r.language || "Not detected"}`,
    `- **Entry points:** ${analysis.architecture.entryPoints.map((e) => `\`${e}\``).join(", ") || "None detected"}`,
    ``,
    `## Deterministic Metrics`,
    `- **Stars:** ${r.stars} · **Forks:** ${r.forks} · **Watchers:** ${r.watchers}`,
    `- **Indexed LOC (${r.totalLoc.status}):** ${r.totalLoc.value ?? "Unavailable"}`,
    `- **Resolved Import Edges:** ${analysis.edges.length}`,
    `- **Circular Dependencies:** ${analysis.cycles.length}`,
    `- **Discovered API Endpoints:** ${analysis.apiEndpoints.length}`,
    `- **Dependencies Parsed:** ${analysis.dependencies.length} (OSV checked: ${analysis.analysisScope.osvChecked ? "Yes" : "No"})`,
    ``,
    `## Security & Static Findings (${analysis.securityFindings.length})`,
    ...analysis.securityFindings.slice(0, 25).map(
      (f) => `- **[${f.severity}] (${f.verificationStatus}) ${f.title}** — \`${f.filePath}:${f.startLine}\`: ${f.description}`,
    ),
    ``,
    `## Source Citations`,
    ...analysis.architecture.citations.map((c) => `- \`${c.path}${c.startLine ? `:${c.startLine}` : ""}\`${c.reason ? ` — ${c.reason}` : ""}`),
    ``,
    `## Limitations`,
    analysis.warnings.length > 0 ? analysis.warnings.map((w) => `- ${w}`).join("\n") : "- Analysis reflects indexed files and sampled GitHub history only; no arbitrary code was executed.",
  ].join("\n");
}

export function buildAuditMarkdownReport(result: AuditResult, repoUrl?: string): string {
  const lines = [
    `# RepoLens AI — Pull Request & Diff Audit Report`,
    ``,
    result.prMetadata ? `- **Pull Request:** #${result.prMetadata.number} ${result.prMetadata.title} (${result.prMetadata.url})` : `- **Source:** Raw Git Diff`,
    repoUrl ? `- **Repository:** ${repoUrl}` : "",
    `- **Risk Score:** ${result.riskScore}`,
    `- **Merge Readiness:** ${result.mergeReadiness}`,
    ``,
    `## Executive Summary`,
    result.executiveSummary,
    ``,
    `## Change Explanation`,
    result.changeExplanation,
    ``,
    `## Breaking Changes (${result.breakingChanges.length})`,
    ...result.breakingChanges.map((f) => `- **[${f.severity} | ${f.confidence}] ${f.title}** (${f.files.join(", ") || "diff"}): ${f.explanation}`),
    ``,
    `## Security Risks (${result.securityRisks.length})`,
    ...result.securityRisks.map((f) => `- **[${f.severity} | ${f.confidence}] ${f.title}** (${f.files.join(", ") || "diff"}): ${f.explanation}`),
    ``,
    `## Logic & Performance (${result.logicAndPerformance.length})`,
    ...result.logicAndPerformance.map((f) => `- **[${f.severity} | ${f.confidence}] ${f.title}** (${f.files.join(", ") || "diff"}): ${f.explanation}`),
    ``,
    `## Recommended Fixes`,
    ...result.fixes.map((fix) => `- **${fix.title}** (${fix.files.join(", ")}): ${fix.explanation}`),
    ``,
    `## Limitations`,
    ...result.limitations.map((l) => `- ${l}`),
  ];
  return lines.filter(Boolean).join("\n");
}

export function buildBugReportMarkdown(analysis: RepositoryAnalysis, findings: BugFinding[]): string {
  return [
    `# RepoLens AI — Bug Investigation Report`,
    ``,
    `- **Repository:** ${analysis.repository.fullName}`,
    `- **Branch / SHA:** \`${analysis.repository.selectedBranch}\` @ \`${analysis.repository.commitSha}\``,
    `- **Analysis Date:** ${new Date().toISOString()}`,
    ``,
    `## Findings (${findings.length})`,
    ...findings.map(
      (f) =>
        `### [${f.severity}] ${f.title}\n- **Category:** ${f.category} · **Confidence:** ${f.confidence} · **Status:** ${f.verificationStatus}\n- **Location:** \`${f.filePath}:${f.startLine}-${f.endLine}\`\n- **Explanation:** ${f.explanation}\n- **Impact:** ${f.potentialImpact}\n- **Suggested Fix:** ${f.suggestedCorrection}\n`,
    ),
    `## Limitations`,
    `- Static and AI-assisted inspection only; findings marked "AI Suspected" require manual verification or test execution.`,
  ].join("\n");
}

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function buildArchitectureSvg(analysis: RepositoryAnalysis): string {
  const nodes = analysis.nodes.slice(0, 48);
  const cols = 4;
  const cardW = 240;
  const cardH = 54;
  const gapX = 56;
  const gapY = 36;
  const pad = 32;
  const rows = Math.max(1, Math.ceil(nodes.length / cols));
  const width = pad * 2 + cols * cardW + (cols - 1) * gapX;
  const height = pad * 2 + rows * cardH + (rows - 1) * gapY + 48;

  const positions = new Map<string, { x: number; y: number }>();
  nodes.forEach((n, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    positions.set(n.id, {
      x: pad + col * (cardW + gapX),
      y: pad + 36 + row * (cardH + gapY),
    });
  });

  const edgeSvg = analysis.edges
    .filter((e) => positions.has(e.source) && positions.has(e.target))
    .slice(0, 120)
    .map((e) => {
      const s = positions.get(e.source)!;
      const t = positions.get(e.target)!;
      const x1 = s.x + cardW / 2;
      const y1 = s.y + cardH / 2;
      const x2 = t.x + cardW / 2;
      const y2 = t.y + cardH / 2;
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${e.isCycle ? "#ef4444" : "#334155"}" stroke-width="1.3" stroke-dasharray="${e.relationshipType === "static" ? "none" : "4 3"}" />`;
    })
    .join("\n");

  const nodeSvg = nodes
    .map((n) => {
      const p = positions.get(n.id)!;
      return `<g transform="translate(${p.x},${p.y})">
        <rect width="${cardW}" height="${cardH}" rx="6" fill="#0f172a" stroke="${n.isEntryPoint ? "#06b6d4" : "#334155"}" stroke-width="1.2" />
        <text x="12" y="22" fill="#f1f5f9" font-family="monospace" font-size="11" font-weight="600">${escapeXml(n.label)}</text>
        <text x="12" y="40" fill="#94a3b8" font-family="monospace" font-size="9">${escapeXml(n.layer)} · ${escapeXml(n.path.slice(0, 30))}</text>
      </g>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#05070b" />
  <text x="${pad}" y="30" fill="#e2e8f0" font-family="sans-serif" font-size="14" font-weight="600">${escapeXml(analysis.repository.fullName)} — Architecture (${escapeXml(analysis.repository.selectedBranch)} @ ${escapeXml(analysis.repository.commitSha.slice(0, 7))})</text>
  ${edgeSvg}
  ${nodeSvg}
</svg>`;
}

export async function downloadArchitecturePng(analysis: RepositoryAnalysis) {
  const svgString = buildArchitectureSvg(analysis);
  const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Could not render SVG to PNG."));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.width * 2;
    canvas.height = img.height * 2;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable.");
    ctx.scale(2, 2);
    ctx.drawImage(img, 0, 0);
    const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!pngBlob) throw new Error("PNG encoding failed.");
    const pngUrl = URL.createObjectURL(pngBlob);
    const a = document.createElement("a");
    a.href = pngUrl;
    a.download = `${analysis.repository.name}-architecture.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(pngUrl);
  } finally {
    URL.revokeObjectURL(url);
  }
}
