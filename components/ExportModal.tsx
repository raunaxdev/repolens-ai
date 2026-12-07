"use client";

import { Download, FileCode2, FileJson, Image as ImageIcon, X } from "lucide-react";
import {
  buildArchitectureSvg,
  buildBugReportMarkdown,
  buildRepositoryMarkdownReport,
  downloadArchitecturePng,
  downloadTextFile,
} from "@/lib/export";
import type { RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis;
  onClose: () => void;
};

export default function ExportModal({ analysis, onClose }: Props) {
  const slug = analysis.repository.name;

  return (
    <div className="rl-modal-backdrop" role="dialog" aria-modal="true" aria-label="Export analysis report">
      <div className="rl-modal">
        <div className="rl-card-head">
          <div>
            <span className="rl-mini-label">EXPORT INTELLIGENCE</span>
            <h3>Export {analysis.repository.fullName}</h3>
          </div>
          <button type="button" className="rl-btn-icon" onClick={onClose} aria-label="Close export modal">
            <X size={16} />
          </button>
        </div>
        <p className="rl-muted-copy" style={{ marginTop: "6px" }}>
          Pinned to branch <code>{analysis.repository.selectedBranch}</code> @ <code>{analysis.repository.commitSha.slice(0, 7)}</code>.
        </p>

        <div className="rl-export-grid">
          <button
            type="button"
            className="rl-export-card"
            onClick={() => downloadTextFile(`${slug}-report.md`, buildRepositoryMarkdownReport(analysis))}
          >
            <FileCode2 size={18} />
            <strong>Repository Report (.md)</strong>
            <span>Architecture summary, metrics, security findings & citations.</span>
          </button>

          <button
            type="button"
            className="rl-export-card"
            onClick={() =>
              downloadTextFile(`${slug}-analysis.json`, JSON.stringify(analysis, null, 2), "application/json;charset=utf-8")
            }
          >
            <FileJson size={18} />
            <strong>Full Analysis Bundle (.json)</strong>
            <span>Complete structured telemetry, graph, endpoints, and findings.</span>
          </button>

          <button
            type="button"
            className="rl-export-card"
            onClick={() =>
              downloadTextFile(`${slug}-architecture.svg`, buildArchitectureSvg(analysis), "image/svg+xml;charset=utf-8")
            }
          >
            <Download size={18} />
            <strong>Architecture Diagram (.svg)</strong>
            <span>Vector dependency map with entry points and cycles.</span>
          </button>

          <button
            type="button"
            className="rl-export-card"
            onClick={() => void downloadArchitecturePng(analysis)}
          >
            <ImageIcon size={18} />
            <strong>Architecture Diagram (.png)</strong>
            <span>High-resolution raster diagram for docs or slides.</span>
          </button>

          <button
            type="button"
            className="rl-export-card"
            onClick={() =>
              downloadTextFile(
                `${slug}-bug-report.md`,
                buildBugReportMarkdown(analysis, analysis.staticBugCandidates),
              )
            }
          >
            <FileCode2 size={18} />
            <strong>Static Bug Report (.md)</strong>
            <span>Static findings with file/line references and remediation.</span>
          </button>
        </div>
      </div>
    </div>
  );
}
