"use client";

import { useMemo, useRef, useState } from "react";
import dagre from "dagre";
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeMouseHandler,
  type NodeProps,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Download,
  FileCode2,
  Folder,
  FolderOpen,
  Layers,
  Maximize,
  Maximize2,
  MessageSquare,
  Minimize,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import MarkdownView from "@/components/MarkdownView";
import { buildArchitectureSvg, downloadArchitecturePng, downloadTextFile } from "@/lib/export";
import type { ArchitectureLayer, GraphMode, RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis;
  selectedPath: string | null;
  onSelectedPathChange: (path: string | null) => void;
  onAskAboutFile: (path: string) => void;
};

type ArchNodeData = {
  label: string;
  sublabel: string;
  layer: ArchitectureLayer;
  incoming: number;
  outgoing: number;
  isEntryPoint: boolean;
  hasCycle: boolean;
  isSelected: boolean;
  isCollapsedGroup?: boolean;
  groupCount?: number;
};

type ArchNode = Node<ArchNodeData, "arch">;

const LAYER_COLORS: Record<ArchitectureLayer, { color: string; label: string }> = {
  client: { color: "#38bdf8", label: "Client" },
  presentation: { color: "#06b6d4", label: "Presentation / UI" },
  routing: { color: "#f59e0b", label: "Routing / API" },
  controllers: { color: "#fb923c", label: "Controllers" },
  "business-logic": { color: "#10b981", label: "Business Logic" },
  services: { color: "#34d399", label: "Services" },
  "data-access": { color: "#818cf8", label: "Data Access" },
  database: { color: "#a78bfa", label: "Database / Schema" },
  external: { color: "#f472b6", label: "External" },
  auth: { color: "#f43f5e", label: "Authentication" },
  workers: { color: "#eab308", label: "Workers / Jobs" },
  testing: { color: "#2dd4bf", label: "Testing" },
  infrastructure: { color: "#94a3b8", label: "Infrastructure" },
  config: { color: "#64748b", label: "Config" },
  shared: { color: "#22d3ee", label: "Shared / Lib" },
};

const GRAPH_MODE_LABELS: Record<GraphMode, string> = {
  system: "System Architecture",
  module: "Module Dependencies",
  file: "File Dependencies",
  symbol: "Symbols & Classes",
  "api-flow": "API Request Flow",
  "data-flow": "Data Flow",
  database: "Database & Schema",
  component: "Component Hierarchy",
  microservice: "Packages / Services",
  impact: "Change Impact",
};

function ArchNodeCard({ data }: NodeProps<ArchNode>) {
  const meta = LAYER_COLORS[data.layer] ?? LAYER_COLORS.shared;
  return (
    <>
      <Handle type="target" position={Position.Left} className="rl-rf-handle" />
      <div
        className={`rl-arch-node ${data.isSelected ? "is-selected" : ""} ${data.hasCycle ? "has-cycle" : ""}`}
        style={{ borderLeftColor: meta.color }}
      >
        <div className="rl-arch-node-top">
          <span className="rl-arch-layer-pill" style={{ color: meta.color }}>
            {meta.label}
          </span>
          {data.isEntryPoint && <span className="rl-entry-pill">ENTRY</span>}
          {data.hasCycle && (
            <span className="rl-cycle-pill" title="Part of a circular dependency">
              CYCLE
            </span>
          )}
          {data.isCollapsedGroup && (
            <span className="rl-group-pill">{data.groupCount} files</span>
          )}
        </div>
        <div className="rl-arch-node-title" title={data.sublabel || data.label}>
          <FileCode2 size={12} />
          <span>{data.label}</span>
        </div>
        <div className="rl-arch-node-foot">
          <span className="rl-arch-sub" title={data.sublabel}>
            {data.sublabel}
          </span>
          <span className="rl-arch-counts">
            <i>
              <ArrowDownLeft size={10} />
              {data.incoming}
            </i>
            <i>
              <ArrowUpRight size={10} />
              {data.outgoing}
            </i>
          </span>
        </div>
      </div>
      <Handle type="source" position={Position.Right} className="rl-rf-handle" />
    </>
  );
}

const nodeTypes = { arch: ArchNodeCard };

type TreeBranch = {
  name: string;
  path: string;
  children: TreeBranch[];
  isFile: boolean;
};

function buildFolderTree(paths: string[]): TreeBranch[] {
  const root: TreeBranch = { name: "", path: "", children: [], isFile: false };
  for (const p of paths.sort()) {
    const parts = p.split("/");
    let curr = root;
    let accum = "";
    parts.forEach((part, idx) => {
      accum = accum ? `${accum}/${part}` : part;
      const isFile = idx === parts.length - 1;
      let existing = curr.children.find((c) => c.name === part);
      if (!existing) {
        existing = { name: part, path: accum, children: [], isFile };
        curr.children.push(existing);
      }
      curr = existing;
    });
  }
  return root.children;
}

export default function ArchitectureGraph({
  analysis,
  selectedPath,
  onSelectedPathChange,
  onAskAboutFile,
}: Props) {
  const [mode, setMode] = useState<GraphMode>("file");
  const [searchQuery, setSearchQuery] = useState("");
  const [moduleFilter, setModuleFilter] = useState("all");
  const [layerFilter, setLayerFilter] = useState<string>("all");
  const [fileTypeFilter, setFileTypeFilter] = useState<string>("all");
  const [entryPointsOnly, setEntryPointsOnly] = useState(false);
  const [depFilter, setDepFilter] = useState<"all" | "connected" | "cycles">("all");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set(["src", "app", "lib", "components"]));
  const [fullscreen, setFullscreen] = useState(false);
  const [layoutNonce, setLayoutNonce] = useState(0);
  const [flowInstance, setFlowInstance] = useState<ReactFlowInstance | null>(null);

  // Resizable panel widths (px)
  const [leftWidth, setLeftWidth] = useState(250);
  const [rightWidth, setRightWidth] = useState(330);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // AI file explanation state inside inspector
  const [aiFileBusy, setAiFileBusy] = useState(false);
  const [aiFileExplain, setAiFileExplain] = useState<Record<string, string>>({});
  const [aiFileError, setAiFileError] = useState("");

  const moduleGroups = useMemo(
    () => [...new Set(analysis.nodes.map((n) => n.moduleGroup))].sort(),
    [analysis.nodes],
  );
  const activeLayers = useMemo(
    () => [...new Set(analysis.nodes.map((n) => n.layer))].sort(),
    [analysis.nodes],
  );
  const fileTypes = useMemo(
    () => [...new Set(analysis.nodes.map((n) => n.language))].sort(),
    [analysis.nodes],
  );

  const folderTree = useMemo(() => buildFolderTree(analysis.nodes.map((n) => n.path)), [analysis.nodes]);

  const selectedFile = analysis.files.find((f) => f.path === selectedPath) ?? null;
  const outgoingDeps = useMemo(() => selectedFile?.imports ?? [], [selectedFile]);
  const incomingDeps = useMemo(
    () => (selectedPath ? analysis.files.filter((f) => f.imports.includes(selectedPath)).map((f) => f.path) : []),
    [analysis.files, selectedPath],
  );

  const relatedEndpoints = useMemo(
    () => (selectedPath ? analysis.apiEndpoints.filter((ep) => ep.handlerFile === selectedPath || ep.connectedServices.includes(selectedPath)) : []),
    [analysis.apiEndpoints, selectedPath],
  );
  const relatedTests = useMemo(
    () => (selectedPath ? analysis.testing.modulesWithTests.find((m) => m.module === selectedPath)?.testFiles ?? [] : []),
    [analysis.testing.modulesWithTests, selectedPath],
  );
  const fileFindings = useMemo(
    () =>
      selectedPath
        ? [
            ...analysis.securityFindings.filter((f) => f.filePath === selectedPath).map((f) => `${f.severity}: ${f.title}`),
            ...analysis.staticBugCandidates.filter((b) => b.filePath === selectedPath).map((b) => `${b.severity}: ${b.title}`),
          ]
        : [],
    [analysis.securityFindings, analysis.staticBugCandidates, selectedPath],
  );

  // Build graph nodes & edges according to mode, filters, and collapsed module groups
  const { rfNodes, rfEdges, visibleNodeCount } = useMemo(() => {
    void layoutNonce;

    // 1. Module / System / Microservice aggregated modes vs file-level modes
    if (mode === "module" || mode === "microservice") {
      const groupNodesMap = new Map<string, { id: string; count: number; layer: ArchitectureLayer; hasCycle: boolean; isEntry: boolean }>();
      for (const n of analysis.nodes) {
        const key = mode === "microservice" ? n.path.split("/").slice(0, 2).join("/") : n.moduleGroup;
        const existing = groupNodesMap.get(key);
        if (!existing) {
          groupNodesMap.set(key, {
            id: key,
            count: 1,
            layer: n.layer,
            hasCycle: n.hasCycle,
            isEntry: n.isEntryPoint,
          });
        } else {
          existing.count++;
          existing.hasCycle = existing.hasCycle || n.hasCycle;
          existing.isEntry = existing.isEntry || n.isEntryPoint;
        }
      }

      const edgeSet = new Map<string, { source: string; target: string; isCycle: boolean; rel: "static" | "inferred" | "unresolved" }>();
      const nodeToGroup = new Map(
        analysis.nodes.map((n) => [n.id, mode === "microservice" ? n.path.split("/").slice(0, 2).join("/") : n.moduleGroup]),
      );
      for (const e of analysis.edges) {
        const sg = nodeToGroup.get(e.source);
        const tg = nodeToGroup.get(e.target);
        if (sg && tg && sg !== tg) {
          const id = `${sg}->${tg}`;
          edgeSet.set(id, { source: sg, target: tg, isCycle: Boolean(e.isCycle), rel: e.relationshipType });
        }
      }

      const g = new dagre.graphlib.Graph();
      g.setDefaultEdgeLabel(() => ({}));
      g.setGraph({ rankdir: "LR", nodesep: 38, ranksep: 110, marginx: 24, marginy: 24 });
      for (const grp of groupNodesMap.values()) g.setNode(grp.id, { width: 240, height: 74 });
      for (const edge of edgeSet.values()) g.setEdge(edge.source, edge.target);
      dagre.layout(g);

      const rfNodes: ArchNode[] = [...groupNodesMap.values()].map((grp) => {
        const pos = g.node(grp.id);
        const incoming = [...edgeSet.values()].filter((e) => e.target === grp.id).length;
        const outgoing = [...edgeSet.values()].filter((e) => e.source === grp.id).length;
        return {
          id: grp.id,
          type: "arch",
          position: { x: pos.x - 120, y: pos.y - 37 },
          data: {
            label: grp.id,
            sublabel: `${grp.count} file${grp.count === 1 ? "" : "s"}`,
            layer: grp.layer,
            incoming,
            outgoing,
            isEntryPoint: grp.isEntry,
            hasCycle: grp.hasCycle,
            isSelected: selectedPath?.startsWith(grp.id) ?? false,
            isCollapsedGroup: true,
            groupCount: grp.count,
          },
        };
      });

      const rfEdges: Edge[] = [...edgeSet.entries()].map(([id, e]) => ({
        id,
        source: e.source,
        target: e.target,
        animated: e.isCycle,
        style: { stroke: e.isCycle ? "#ef4444" : "#475569", strokeWidth: 1.4 },
        markerEnd: { type: "arrowclosed" as const, color: e.isCycle ? "#ef4444" : "#64748b", width: 12, height: 12 },
      }));

      return { rfNodes, rfEdges, visibleNodeCount: rfNodes.length };
    }

    // 2. Symbol mode for selected file or entry points
    if (mode === "symbol") {
      const targetFiles = selectedFile
        ? [selectedFile]
        : analysis.files.filter((f) => f.symbols.length > 0).slice(0, 6);
      const symNodes: Array<{ id: string; label: string; sub: string; layer: ArchitectureLayer }> = [];
      const symEdges: Array<{ id: string; source: string; target: string }> = [];

      for (const f of targetFiles) {
        symNodes.push({ id: f.path, label: f.path.split("/").pop() ?? f.path, sub: f.path, layer: f.layer });
        for (const s of f.symbols.slice(0, 12)) {
          const sid = `${f.path}::${s.name}:${s.startLine}`;
          symNodes.push({
            id: sid,
            label: s.name,
            sub: `${s.kind} · L${s.startLine}-${s.endLine}`,
            layer: s.exported ? "routing" : "shared",
          });
          symEdges.push({ id: `${f.path}->${sid}`, source: f.path, target: sid });
        }
      }

      const g = new dagre.graphlib.Graph();
      g.setDefaultEdgeLabel(() => ({}));
      g.setGraph({ rankdir: "LR", nodesep: 24, ranksep: 90, marginx: 20, marginy: 20 });
      for (const n of symNodes) g.setNode(n.id, { width: 220, height: 68 });
      for (const e of symEdges) g.setEdge(e.source, e.target);
      dagre.layout(g);

      const rfNodes: ArchNode[] = symNodes.map((n) => {
        const pos = g.node(n.id);
        return {
          id: n.id,
          type: "arch",
          position: { x: pos.x - 110, y: pos.y - 34 },
          data: {
            label: n.label,
            sublabel: n.sub,
            layer: n.layer,
            incoming: symEdges.filter((e) => e.target === n.id).length,
            outgoing: symEdges.filter((e) => e.source === n.id).length,
            isEntryPoint: false,
            hasCycle: false,
            isSelected: selectedPath === n.id,
          },
        };
      });
      const rfEdges: Edge[] = symEdges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        style: { stroke: "#475569", strokeWidth: 1.2 },
        markerEnd: { type: "arrowclosed" as const, color: "#64748b", width: 12, height: 12 },
      }));
      return { rfNodes, rfEdges, visibleNodeCount: rfNodes.length };
    }

    // 3. File / System / Layer-filtered modes
    let candidateNodes = [...analysis.nodes];
    if (mode === "api-flow") {
      const apiSet = new Set<string>();
      for (const ep of analysis.apiEndpoints) {
        apiSet.add(ep.handlerFile);
        ep.middleware.forEach((m) => apiSet.add(m));
        ep.connectedServices.forEach((s) => apiSet.add(s));
        ep.databaseInteractions.forEach((d) => apiSet.add(d));
      }
      candidateNodes = candidateNodes.filter((n) => apiSet.has(n.id) || n.layer === "routing" || n.layer === "controllers");
    } else if (mode === "data-flow") {
      candidateNodes = candidateNodes.filter((n) =>
        ["presentation", "routing", "controllers", "services", "business-logic", "data-access", "database"].includes(n.layer),
      );
    } else if (mode === "database") {
      candidateNodes = candidateNodes.filter((n) => n.layer === "database" || n.layer === "data-access");
    } else if (mode === "component") {
      candidateNodes = candidateNodes.filter((n) => n.layer === "presentation" || n.layer === "client" || n.language === "TSX" || n.language === "JSX");
    } else if (mode === "impact" && selectedPath) {
      const connected = new Set<string>([selectedPath]);
      for (const e of analysis.edges) {
        if (e.source === selectedPath) connected.add(e.target);
        if (e.target === selectedPath) connected.add(e.source);
      }
      candidateNodes = candidateNodes.filter((n) => connected.has(n.id));
    }

    // Collapse module groups if toggled
    const collapsedNodes: ArchNode[] = [];
    const activeNodeIds = new Set(candidateNodes.map((n) => n.id));
    const finalItems: Array<{
      id: string;
      label: string;
      sublabel: string;
      layer: ArchitectureLayer;
      isEntry: boolean;
      hasCycle: boolean;
      isGroup?: boolean;
      groupCount?: number;
      hidden: boolean;
    }> = [];

    const groupedAdded = new Set<string>();
    for (const n of candidateNodes) {
      if (collapsedGroups.has(n.moduleGroup)) {
        if (!groupedAdded.has(n.moduleGroup)) {
          groupedAdded.add(n.moduleGroup);
          const members = candidateNodes.filter((m) => m.moduleGroup === n.moduleGroup);
          finalItems.push({
            id: `group::${n.moduleGroup}`,
            label: n.moduleGroup,
            sublabel: `${members.length} collapsed files`,
            layer: n.layer,
            isEntry: members.some((m) => m.isEntryPoint),
            hasCycle: members.some((m) => m.hasCycle),
            isGroup: true,
            groupCount: members.length,
            hidden: false,
          });
        }
        continue;
      }

      const matchQuery = !searchQuery.trim() || n.path.toLowerCase().includes(searchQuery.trim().toLowerCase());
      const matchModule = moduleFilter === "all" || n.moduleGroup === moduleFilter;
      const matchLayer = layerFilter === "all" || n.layer === layerFilter;
      const matchType = fileTypeFilter === "all" || n.language === fileTypeFilter;
      const matchEntry = !entryPointsOnly || n.isEntryPoint;
      const edgeDegree = analysis.edges.filter((e) => e.source === n.id || e.target === n.id).length;
      const matchDep =
        depFilter === "all" ||
        (depFilter === "connected" && edgeDegree > 0) ||
        (depFilter === "cycles" && n.hasCycle);

      finalItems.push({
        id: n.id,
        label: n.label,
        sublabel: n.path,
        layer: n.layer,
        isEntry: n.isEntryPoint,
        hasCycle: n.hasCycle,
        hidden: !(matchQuery && matchModule && matchLayer && matchType && matchEntry && matchDep),
      });
    }

    const visibleSet = new Set(finalItems.filter((i) => !i.hidden).map((i) => i.id));
    const mapEdgeEndpoint = (id: string) => {
      const node = analysis.nodes.find((n) => n.id === id);
      if (node && collapsedGroups.has(node.moduleGroup)) return `group::${node.moduleGroup}`;
      return id;
    };

    const dedupEdges = new Map<string, Edge>();
    for (const e of analysis.edges) {
      if (!activeNodeIds.has(e.source) || !activeNodeIds.has(e.target)) continue;
      const src = mapEdgeEndpoint(e.source);
      const tgt = mapEdgeEndpoint(e.target);
      if (src === tgt) continue;
      const isSelectedEdge = selectedPath === e.source || selectedPath === e.target;
      const id = `${src}->${tgt}`;
      const isDashed = e.relationshipType !== "static";
      dedupEdges.set(id, {
        id,
        source: src,
        target: tgt,
        animated: isSelectedEdge || Boolean(e.isCycle),
        label: isSelectedEdge ? e.label : undefined,
        style: {
          stroke: e.isCycle ? "#ef4444" : isSelectedEdge ? "#22d3ee" : "#475569",
          strokeWidth: isSelectedEdge || e.isCycle ? 1.8 : 1.1,
          strokeDasharray: isDashed ? "4 3" : undefined,
          opacity: selectedPath && !isSelectedEdge ? 0.35 : 1,
        },
        markerEnd: {
          type: "arrowclosed" as const,
          color: e.isCycle ? "#ef4444" : isSelectedEdge ? "#22d3ee" : "#64748b",
          width: 12,
          height: 12,
        },
      });
    }

    // Optimize large repos by limiting dagre layout to non-hidden nodes (fallback to all if none)
    const layoutItems = finalItems.slice(0, 120);
    const g = new dagre.graphlib.Graph();
    g.setDefaultEdgeLabel(() => ({}));
    g.setGraph({
      rankdir: mode === "system" ? "TB" : "LR",
      nodesep: 28,
      ranksep: 96,
      marginx: 24,
      marginy: 24,
    });
    for (const item of layoutItems) g.setNode(item.id, { width: 228, height: 72 });
    for (const edge of dedupEdges.values()) {
      if (g.hasNode(edge.source) && g.hasNode(edge.target)) {
        g.setEdge(edge.source, edge.target);
      }
    }
    dagre.layout(g);

    for (const item of layoutItems) {
      const pos = g.node(item.id);
      const incoming = [...dedupEdges.values()].filter((e) => e.target === item.id).length;
      const outgoing = [...dedupEdges.values()].filter((e) => e.source === item.id).length;
      collapsedNodes.push({
        id: item.id,
        type: "arch",
        position: { x: pos.x - 114, y: pos.y - 36 },
        hidden: item.hidden,
        data: {
          label: item.label,
          sublabel: item.sublabel,
          layer: item.layer,
          incoming,
          outgoing,
          isEntryPoint: item.isEntry,
          hasCycle: item.hasCycle,
          isSelected: selectedPath === item.id,
          isCollapsedGroup: item.isGroup,
          groupCount: item.groupCount,
        },
      });
    }

    return {
      rfNodes: collapsedNodes,
      rfEdges: [...dedupEdges.values()],
      visibleNodeCount: visibleSet.size,
    };
  }, [
    analysis,
    collapsedGroups,
    depFilter,
    entryPointsOnly,
    fileTypeFilter,
    layoutNonce,
    layerFilter,
    mode,
    moduleFilter,
    searchQuery,
    selectedFile,
    selectedPath,
  ]);

  const onNodeClick: NodeMouseHandler = (_evt, node) => {
    if (node.id.startsWith("group::")) {
      const groupName = node.id.replace("group::", "");
      setCollapsedGroups((prev) => {
        const next = new Set(prev);
        next.delete(groupName);
        return next;
      });
      return;
    }
    if (node.id.includes("::")) {
      const filePath = node.id.split("::")[0];
      onSelectedPathChange(filePath);
      return;
    }
    if (mode === "module" || mode === "microservice") {
      const firstFile = analysis.files.find((f) => f.path.startsWith(node.id));
      if (firstFile) onSelectedPathChange(firstFile.path);
      return;
    }
    onSelectedPathChange(node.id);
  };

  function focusNode(path: string) {
    setSearchQuery("");
    setModuleFilter("all");
    setLayerFilter("all");
    setFileTypeFilter("all");
    setEntryPointsOnly(false);
    setDepFilter("all");
    onSelectedPathChange(path);
    setTimeout(() => {
      flowInstance?.fitView({ nodes: [{ id: path }], duration: 400, padding: 0.55 });
    }, 50);
  }

  function toggleFolder(path: string) {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function toggleCollapseGroup(group: string) {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  }

  function startResize(side: "left" | "right", startX: number) {
    const startW = side === "left" ? leftWidth : rightWidth;
    function onMove(ev: MouseEvent) {
      const delta = ev.clientX - startX;
      if (side === "left") {
        setLeftWidth(Math.max(190, Math.min(380, startW + delta)));
      } else {
        setRightWidth(Math.max(260, Math.min(480, startW - delta)));
      }
    }
    function onUp() {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    }
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  async function explainSelectedFile() {
    if (!selectedFile) return;
    setAiFileBusy(true);
    setAiFileError("");
    try {
      const res = await fetch("/api/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task: "explain-file",
          repository: {
            owner: analysis.repository.owner,
            name: analysis.repository.name,
            commitSha: analysis.repository.commitSha,
          },
          payload: {
            filePath: selectedFile.path,
            content: selectedFile.content,
            imports: outgoingDeps,
            importedBy: incomingDeps,
          },
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        result?: { purpose: string; businessLogic: string; errorHandling: string; improvements: string[] };
      };
      if (!res.ok || !json.result) throw new Error(json.error ?? "Explanation failed.");
      const md = [
        `**Purpose:** ${json.result.purpose}`,
        `**Business Logic:** ${json.result.businessLogic}`,
        `**Error Handling:** ${json.result.errorHandling}`,
        json.result.improvements.length
          ? `**Improvements:**\n${json.result.improvements.map((i) => `- ${i}`).join("\n")}`
          : "",
      ]
        .filter(Boolean)
        .join("\n\n");
      setAiFileExplain((prev) => ({ ...prev, [selectedFile.path]: md }));
    } catch (error) {
      setAiFileError(error instanceof Error ? error.message : "Could not explain file.");
    } finally {
      setAiFileBusy(false);
    }
  }

  function renderTree(branches: TreeBranch[], depth = 0) {
    return branches.map((b) => {
      if (b.isFile) {
        const active = selectedPath === b.path;
        return (
          <button
            key={b.path}
            type="button"
            className={`rl-tree-file ${active ? "is-active" : ""}`}
            style={{ paddingLeft: `${10 + depth * 12}px` }}
            onClick={() => focusNode(b.path)}
          >
            <FileCode2 size={12} />
            <span>{b.name}</span>
          </button>
        );
      }
      const open = expandedFolders.has(b.path) || searchQuery.trim().length > 0;
      return (
        <div key={b.path}>
          <button
            type="button"
            className="rl-tree-folder"
            style={{ paddingLeft: `${8 + depth * 12}px` }}
            onClick={() => toggleFolder(b.path)}
          >
            {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            {open ? <FolderOpen size={12} /> : <Folder size={12} />}
            <span>{b.name}</span>
          </button>
          {open && <div>{renderTree(b.children, depth + 1)}</div>}
        </div>
      );
    });
  }

  return (
    <div ref={containerRef} className={`rl-arch-workbench ${fullscreen ? "is-fullscreen" : ""}`}>
      {/* Mode & Action Bar */}
      <div className="rl-arch-topbar">
        <div className="rl-mode-pills" role="tablist" aria-label="Graph visualization modes">
          {(Object.keys(GRAPH_MODE_LABELS) as GraphMode[]).map((m) => {
            const enabled = analysis.availableGraphModes.includes(m);
            return (
              <button
                key={m}
                type="button"
                disabled={!enabled}
                className={`rl-mode-pill ${mode === m ? "is-active" : ""}`}
                title={enabled ? GRAPH_MODE_LABELS[m] : `${GRAPH_MODE_LABELS[m]} (insufficient repo evidence)`}
                onClick={() => setMode(m)}
              >
                {GRAPH_MODE_LABELS[m]}
              </button>
            );
          })}
        </div>

        <div className="rl-arch-actions">
          <button
            type="button"
            className="rl-btn-ghost"
            onClick={() => flowInstance?.fitView({ padding: 0.16, duration: 350 })}
          >
            <Maximize2 size={13} /> Fit
          </button>
          <button
            type="button"
            className="rl-btn-ghost"
            onClick={() => {
              setCollapsedGroups(new Set());
              setLayoutNonce((n) => n + 1);
              setTimeout(() => flowInstance?.fitView({ padding: 0.16, duration: 350 }), 60);
            }}
          >
            <RotateCcw size={13} /> Reset
          </button>
          <button
            type="button"
            className="rl-btn-ghost"
            onClick={() =>
              downloadTextFile(`${analysis.repository.name}-architecture.svg`, buildArchitectureSvg(analysis), "image/svg+xml;charset=utf-8")
            }
          >
            <Download size={13} /> SVG
          </button>
          <button type="button" className="rl-btn-ghost" onClick={() => void downloadArchitecturePng(analysis)}>
            <Download size={13} /> PNG
          </button>
          <button type="button" className="rl-btn-ghost" onClick={() => setFullscreen(!fullscreen)}>
            {fullscreen ? <Minimize size={13} /> : <Maximize size={13} />}
            {fullscreen ? "Exit" : "Fullscreen"}
          </button>
        </div>
      </div>

      {/* Three-Panel Body */}
      <div className="rl-arch-panels">
        {/* Left Panel: Explorer & Filters */}
        <aside className="rl-arch-left" style={{ width: `${leftWidth}px` }}>
          <div className="rl-panel-subhead">
            <span>EXPLORER & FILTERS</span>
            <span className="rl-muted-text">
              {visibleNodeCount}/{analysis.nodes.length}
            </span>
          </div>

          <div className="rl-filter-stack">
            <label className="rl-search-box">
              <Search size={13} />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search file or module…"
                aria-label="Search architecture nodes"
              />
            </label>

            <div className="rl-filter-row">
              <select value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} aria-label="Filter by module">
                <option value="all">All modules ({moduleGroups.length})</option>
                {moduleGroups.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>

              <select value={layerFilter} onChange={(e) => setLayerFilter(e.target.value)} aria-label="Filter by layer">
                <option value="all">All layers</option>
                {activeLayers.map((l) => (
                  <option key={l} value={l}>
                    {LAYER_COLORS[l]?.label ?? l}
                  </option>
                ))}
              </select>
            </div>

            <div className="rl-filter-row">
              <select value={fileTypeFilter} onChange={(e) => setFileTypeFilter(e.target.value)} aria-label="Filter by file type">
                <option value="all">All languages</option>
                {fileTypes.map((ft) => (
                  <option key={ft} value={ft}>
                    {ft}
                  </option>
                ))}
              </select>

              <select
                value={depFilter}
                onChange={(e) => setDepFilter(e.target.value as "all" | "connected" | "cycles")}
                aria-label="Dependency filter"
              >
                <option value="all">All deps</option>
                <option value="connected">Connected only</option>
                <option value="cycles">In cycle ({analysis.cycles.length})</option>
              </select>
            </div>

            <label className="rl-checkbox-row">
              <input
                type="checkbox"
                checked={entryPointsOnly}
                onChange={(e) => setEntryPointsOnly(e.target.checked)}
              />
              <span>Entry points only</span>
            </label>
          </div>

          <div className="rl-group-collapse-bar">
            <span className="rl-mini-label">
              <Layers size={11} /> Module Groups
            </span>
            <div className="rl-group-chips">
              {moduleGroups.slice(0, 10).map((grp) => {
                const collapsed = collapsedGroups.has(grp);
                return (
                  <button
                    key={grp}
                    type="button"
                    className={`rl-group-chip ${collapsed ? "is-collapsed" : ""}`}
                    onClick={() => toggleCollapseGroup(grp)}
                    title={collapsed ? `Expand ${grp}` : `Collapse ${grp}`}
                  >
                    {grp}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rl-tree-scroll">{renderTree(folderTree)}</div>
        </aside>

        <div
          className="rl-resizer"
          role="separator"
          aria-orientation="vertical"
          onMouseDown={(e) => startResize("left", e.clientX)}
        />

        {/* Center Panel: Interactive Canvas */}
        <div className="rl-arch-center">
          {rfNodes.length > 0 ? (
            <ReactFlow
              nodes={rfNodes}
              edges={rfEdges}
              nodeTypes={nodeTypes}
              fitView
              fitViewOptions={{ padding: 0.16 }}
              minZoom={0.12}
              maxZoom={1.8}
              onNodeClick={onNodeClick}
              onInit={setFlowInstance}
              proOptions={{ hideAttribution: true }}
            >
              <Background color="var(--border-subtle)" gap={24} size={1} />
              <Controls />
              {rfNodes.length > 6 && (
                <MiniMap
                  nodeColor={(node) => {
                    const layer = (node.data as ArchNodeData).layer;
                    return LAYER_COLORS[layer]?.color ?? "#64748b";
                  }}
                  maskColor="rgba(5, 7, 11, 0.72)"
                />
              )}
            </ReactFlow>
          ) : (
            <div className="rl-empty-state">
              No nodes match the selected graph mode and filters. Reset filters or choose File Dependencies.
            </div>
          )}

          <div className="rl-arch-legend">
            <span>
              <i style={{ background: "#06b6d4" }} /> UI
            </span>
            <span>
              <i style={{ background: "#f59e0b" }} /> API/Routes
            </span>
            <span>
              <i style={{ background: "#10b981" }} /> Business/Services
            </span>
            <span>
              <i style={{ background: "#a78bfa" }} /> Database
            </span>
            <span>
              <i style={{ background: "#2dd4bf" }} /> Tests
            </span>
            <span>
              <i style={{ background: "#64748b" }} /> Config
            </span>
            <span className="rl-legend-edge">
              Solid = Static import · Dashed = Tree-inferred · Red = Circular cycle
            </span>
          </div>
        </div>

        <div
          className="rl-resizer"
          role="separator"
          aria-orientation="vertical"
          onMouseDown={(e) => startResize("right", e.clientX)}
        />

        {/* Right Panel: AI-Powered Node Inspector */}
        <aside className="rl-arch-right" style={{ width: `${rightWidth}px` }}>
          {selectedFile ? (
            <div className="rl-inspector-inner">
              <div className="rl-inspector-head">
                <div>
                  <span className="rl-mini-label">NODE INSPECTOR</span>
                  <h4 title={selectedFile.path}>{selectedFile.path}</h4>
                </div>
                <button
                  type="button"
                  className="rl-btn-icon"
                  onClick={() => onSelectedPathChange(null)}
                  aria-label="Close node inspector"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="rl-inspector-badges">
                <span className="rl-badge">{LAYER_COLORS[selectedFile.layer]?.label ?? selectedFile.layer}</span>
                <span className="rl-badge">{selectedFile.language}</span>
                <span className="rl-badge">{selectedFile.lineCount} LOC</span>
                {selectedFile.isEntryPoint && <span className="rl-badge accent">Entry Point</span>}
              </div>

              <div className="rl-inspector-actions">
                <button type="button" className="rl-btn-primary-sm" onClick={explainSelectedFile} disabled={aiFileBusy}>
                  <Sparkles size={13} /> {aiFileBusy ? "Analyzing…" : "AI Explain"}
                </button>
                <button type="button" className="rl-btn-secondary-sm" onClick={() => onAskAboutFile(selectedFile.path)}>
                  <MessageSquare size={13} /> Ask Gemini
                </button>
                <a
                  href={`${analysis.repository.url}/blob/${analysis.repository.commitSha}/${selectedFile.path}`}
                  target="_blank"
                  rel="noreferrer"
                  className="rl-btn-ghost"
                >
                  GitHub <ArrowUpRight size={13} />
                </a>
              </div>

              <div className="rl-inspector-section">
                <h5>Purpose & Responsibilities</h5>
                <p className="rl-body-sm">
                  {selectedFile.responsibility ??
                    "Run AI Explain above for a detailed architectural breakdown of this file."}
                </p>
              </div>

              {aiFileError && <div className="rl-error-inline">{aiFileError}</div>}
              {aiFileExplain[selectedFile.path] && (
                <div className="rl-inspector-ai-box">
                  <MarkdownView content={aiFileExplain[selectedFile.path]} />
                </div>
              )}

              <div className="rl-inspector-section">
                <h5>Symbols ({selectedFile.symbols.length})</h5>
                {selectedFile.symbols.length ? (
                  <div className="rl-chip-list">
                    {selectedFile.symbols.slice(0, 14).map((sym) => (
                      <span key={`${sym.name}-${sym.startLine}`} className="rl-symbol-chip">
                        {sym.kind} <b>{sym.name}</b> L{sym.startLine}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="rl-muted-text">No top-level symbols extracted.</span>
                )}
              </div>

              <div className="rl-inspector-section">
                <h5>Outgoing Imports ({outgoingDeps.length})</h5>
                {outgoingDeps.length ? (
                  <div className="rl-dep-links">
                    {outgoingDeps.map((p) => (
                      <button key={p} type="button" onClick={() => focusNode(p)}>
                        <ArrowUpRight size={12} /> {p}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="rl-muted-text">No resolved internal imports</span>
                )}
              </div>

              <div className="rl-inspector-section">
                <h5>Incoming Dependents ({incomingDeps.length})</h5>
                {incomingDeps.length ? (
                  <div className="rl-dep-links">
                    {incomingDeps.map((p) => (
                      <button key={p} type="button" onClick={() => focusNode(p)}>
                        <ArrowDownLeft size={12} /> {p}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="rl-muted-text">Not imported by indexed files</span>
                )}
              </div>

              {relatedEndpoints.length > 0 && (
                <div className="rl-inspector-section">
                  <h5>Related Endpoints ({relatedEndpoints.length})</h5>
                  <div className="rl-chip-list">
                    {relatedEndpoints.map((ep) => (
                      <span key={ep.id} className="rl-badge">
                        {ep.method} {ep.path}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {relatedTests.length > 0 && (
                <div className="rl-inspector-section">
                  <h5>Related Tests ({relatedTests.length})</h5>
                  <div className="rl-dep-links">
                    {relatedTests.map((t) => (
                      <button key={t} type="button" onClick={() => focusNode(t)}>
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {fileFindings.length > 0 && (
                <div className="rl-inspector-section">
                  <h5>
                    <AlertTriangle size={12} /> Potential Issues ({fileFindings.length})
                  </h5>
                  <ul className="rl-compact-list">
                    {fileFindings.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="rl-inspector-section">
                <h5>Source Preview</h5>
                <pre className="rl-inspector-pre">
                  {selectedFile.content.slice(0, 2600)}
                  {selectedFile.content.length > 2600 ? "\n…" : ""}
                </pre>
              </div>
            </div>
          ) : (
            <div className="rl-inspector-empty">
              <FileCode2 size={22} />
              <strong>Select a node</strong>
              <p>Click any file or module node in the graph or explorer tree to inspect dependencies, symbols, tests, and Gemini insights.</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
