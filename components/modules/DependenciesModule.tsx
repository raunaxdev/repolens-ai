"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, CheckCircle2, Package, Search, ShieldAlert } from "lucide-react";
import type { RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis;
  onOpenFile: (path: string) => void;
};

export default function DependenciesModule({ analysis, onOpenFile }: Props) {
  const [query, setQuery] = useState("");
  const [scopeFilter, setScopeFilter] = useState("all");
  const [vulnFilter, setVulnFilter] = useState("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return analysis.dependencies.filter((d) => {
      if (q && !d.name.toLowerCase().includes(q) && !d.manifestPath.toLowerCase().includes(q)) return false;
      if (scopeFilter !== "all" && d.scope !== scopeFilter) return false;
      if (vulnFilter !== "all" && d.vulnerabilityStatus !== vulnFilter) return false;
      return true;
    });
  }, [analysis.dependencies, query, scopeFilter, vulnFilter]);

  const vulnCount = analysis.dependencies.filter((d) => d.vulnerabilityStatus === "vulnerable").length;

  return (
    <div className="rl-module-stack">
      <div className="rl-card rl-module-banner">
        <div>
          <span className="rl-mini-label">PACKAGE MANIFESTS & OSV VERIFICATION</span>
          <h3>Dependencies ({analysis.dependencies.length})</h3>
          <p className="rl-muted-copy">
            Parsed from repository manifests (`package.json`, `requirements.txt`, `pyproject.toml`, `go.mod`, `Cargo.toml`, Maven/Gradle).
            Vulnerability status is queried directly against OSV.dev — never guessed from LLM memory.
          </p>
        </div>
        <div className="rl-meta-line">
          <span className={`rl-badge ${analysis.analysisScope.osvChecked ? "ok" : ""}`}>
            {analysis.analysisScope.osvChecked ? "OSV.dev Checked" : "OSV Unverified"}
          </span>
          <span className={`rl-badge ${vulnCount > 0 ? "danger" : "ok"}`}>
            {vulnCount} Vulnerable
          </span>
        </div>
      </div>

      <div className="rl-toolbar-row">
        <label className="rl-search-box">
          <Search size={13} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search package or manifest…" />
        </label>
        <select value={scopeFilter} onChange={(e) => setScopeFilter(e.target.value)}>
          <option value="all">All scopes</option>
          <option value="runtime">Runtime</option>
          <option value="dev">Dev</option>
          <option value="peer">Peer</option>
        </select>
        <select value={vulnFilter} onChange={(e) => setVulnFilter(e.target.value)}>
          <option value="all">All security states</option>
          <option value="vulnerable">Vulnerable ({vulnCount})</option>
          <option value="clean">No OSV advisories</option>
          <option value="unverified">Unverified / range</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="rl-card rl-empty-state">
          <Package size={20} />
          <strong>No matching dependencies found</strong>
          <span>Either no supported manifest was indexed or filters excluded all packages.</span>
        </div>
      ) : (
        <div className="rl-card rl-table-wrap">
          <table className="rl-table">
            <thead>
              <tr>
                <th>Package</th>
                <th>Version</th>
                <th>Ecosystem</th>
                <th>Scope</th>
                <th>Type</th>
                <th>Manifest</th>
                <th>Used In</th>
                <th>OSV Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((pkg) => (
                <tr key={`${pkg.manifestPath}-${pkg.name}-${pkg.scope}`}>
                  <td><strong>{pkg.name}</strong></td>
                  <td><code>{pkg.version}</code></td>
                  <td>{pkg.ecosystem}</td>
                  <td><span className="rl-badge">{pkg.scope}</span></td>
                  <td>{pkg.isDirect === true ? "Direct" : pkg.isDirect === false ? "Transitive" : "Unknown"}</td>
                  <td>
                    <button type="button" className="rl-link-btn" onClick={() => onOpenFile(pkg.manifestPath)}>
                      {pkg.manifestPath}
                    </button>
                  </td>
                  <td>
                    {pkg.relatedModules.length > 0 ? (
                      <div className="rl-chip-list">
                        {pkg.relatedModules.slice(0, 2).map((m) => (
                          <button key={m} type="button" className="rl-citation-btn" onClick={() => onOpenFile(m)}>
                            {m.split("/").pop()}
                          </button>
                        ))}
                        {pkg.relatedModules.length > 2 && <span className="rl-muted-text">+{pkg.relatedModules.length - 2}</span>}
                      </div>
                    ) : (
                      <span className="rl-muted-text">—</span>
                    )}
                  </td>
                  <td>
                    {pkg.vulnerabilityStatus === "vulnerable" ? (
                      <div className="rl-vuln-cell">
                        <span className="rl-badge danger">
                          <ShieldAlert size={11} /> {pkg.vulnerabilities.length} CVE/GHSA
                        </span>
                        {pkg.vulnerabilities.slice(0, 2).map((v) => (
                          <a key={v.id} href={v.referenceUrl} target="_blank" rel="noreferrer" className="rl-link-btn">
                            {v.id} ({v.severity}) <ArrowUpRight size={10} />
                          </a>
                        ))}
                      </div>
                    ) : pkg.vulnerabilityStatus === "clean" ? (
                      <span className="rl-badge ok">
                        <CheckCircle2 size={11} /> No known OSV
                      </span>
                    ) : (
                      <span className="rl-badge">Unverified range</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
