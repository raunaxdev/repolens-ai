"use client";

import { useMemo, useState } from "react";
import dagre from "dagre";
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
  type NodeMouseHandler,
  type ReactFlowInstance,
  Position,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { ArrowDownLeft, ArrowUpRight, FileCode2, Maximize2, Search, X } from "lucide-react";
import type { RepositoryAnalysis } from "@/types/repo";

type Props = {
  analysis: RepositoryAnalysis;
  selectedPath: string | null;
  onSelectedPathChange: (path: string | null) => void;
};

type FileNodeData = {
  label: string;
  category: string;
  outgoing: number;
  incoming: number;
};

type FileNode = Node<FileNodeData, "file">;

function categoryForPath(path: string) {
  const lower = path.toLowerCase();
  if (/(^|\/)(app|pages|components|views|ui)(\/|$)/.test(lower) || /\.(tsx|jsx)$/.test(lower)) return "ui";
  if (/(^|\/)(api|routes|route)(\/|$)/.test(lower)) return "api";
  if (/(^|\/)(lib|core|services|utils)(\/|$)/.test(lower)) return "core";
  return "config";
}

function FileNodeCard({ data }: NodeProps<FileNode>) {
  return (
    <>
      <Handle type="target" position={Position.Left} />
      <div className={`file-node-card node-${data.category}`}>
        <span className="node-file-icon"><FileCode2 size={13} /></span>
        <span className="node-path" title={data.label}>{data.label}</span>
        <span className="node-counts"><i><ArrowDownLeft size={10} />{data.incoming}</i><i><ArrowUpRight size={10} />{data.outgoing}</i></span>
      </div>
      <Handle type="source" position={Position.Right} />
    </>
  );
}

const nodeTypes = { file: FileNodeCard };

export default function ArchitectureGraph({ analysis, selectedPath, onSelectedPathChange }: Props) {
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState("all");
  const [fileType, setFileType] = useState("all");
  const [flowInstance, setFlowInstance] = useState<ReactFlowInstance | null>(null);

  const folders = useMemo(() => [...new Set(analysis.nodes.map((node) => node.path.split("/")[0]))].sort(), [analysis.nodes]);
  const selectedFile = analysis.files.find((file) => file.path === selectedPath);
  const outgoing = selectedFile?.imports ?? [];
  const incoming = analysis.files.filter((file) => file.imports.includes(selectedFile?.path ?? "")).map((file) => file.path);
  const { nodes, edges } = useMemo(() => {
    const graph = new dagre.graphlib.Graph();
    graph.setDefaultEdgeLabel(() => ({}));
    graph.setGraph({ rankdir: "LR", nodesep: 35, ranksep: 100, marginx: 24, marginy: 24 });
    for (const node of analysis.nodes) graph.setNode(node.id, { width: 230, height: 66 });
    for (const edge of analysis.edges) graph.setEdge(edge.source, edge.target);
    dagre.layout(graph);

    const nodes: FileNode[] = analysis.nodes.map((node) => {
      const position = graph.node(node.id);
      const visibleByQuery = !query.trim() || node.path.toLowerCase().includes(query.trim().toLowerCase());
      const visibleByFolder = folder === "all" || node.path.split("/")[0] === folder;
      const visibleByType = fileType === "all" || categoryForPath(node.path) === fileType;
      return {
        id: node.id,
        type: "file",
        position: { x: position.x - 115, y: position.y - 33 },
        sourcePosition: Position.Right,
        targetPosition: Position.Left,
        hidden: !(visibleByQuery && visibleByFolder && visibleByType),
        data: {
          label: node.path,
          category: categoryForPath(node.path),
          outgoing: analysis.edges.filter((edge) => edge.source === node.id).length,
          incoming: analysis.edges.filter((edge) => edge.target === node.id).length,
        },
      };
    });

    const edges: Edge[] = analysis.edges.map((edge) => {
      const isConnected = selectedPath === edge.source || selectedPath === edge.target;
      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        animated: isConnected,
        style: { stroke: isConnected ? "#22d3ee" : "#334155", strokeWidth: isConnected ? 1.8 : 1.2 },
        markerEnd: { type: "arrowclosed" as const, color: isConnected ? "#22d3ee" : "#64748b", width: 13, height: 13 },
      };
    });
    return { nodes, edges };
  }, [analysis, fileType, folder, query, selectedPath]);

  const onNodeClick: NodeMouseHandler = (_event, node) => onSelectedPathChange(node.id);

  function focusNode(path: string) {
    setQuery("");
    setFolder("all");
    setFileType("all");
    onSelectedPathChange(path);
    flowInstance?.fitView({ nodes: [{ id: path }], duration: 450, padding: 0.6 });
  }

  return (
    <div className="graph-shell">
      <div className="graph-toolbar">
        <div className="graph-count"><span className="live-dot" /> {analysis.nodes.length} indexed files <span className="toolbar-separator">/</span> {analysis.edges.length} resolved imports</div>
        <div className="graph-hint">Select a node to inspect its connections</div>
      </div>
      <div className="graph-controls">
        <label className="graph-search"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search file nodes" aria-label="Search file nodes" /></label>
        <label className="graph-select-label"><span>Folder</span><select value={folder} onChange={(event) => setFolder(event.target.value)} aria-label="Filter by folder"><option value="all">All folders</option>{folders.map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
        <label className="graph-select-label"><span>Type</span><select value={fileType} onChange={(event) => setFileType(event.target.value)} aria-label="Filter by file type"><option value="all">All types</option><option value="ui">UI / pages</option><option value="core">Lib / core</option><option value="api">API / routes</option><option value="config">Config / other</option></select></label>
        <button type="button" className="graph-fit-button" onClick={() => flowInstance?.fitView({ padding: 0.18, duration: 400 })}><Maximize2 size={13} /> Zoom to fit</button>
      </div>
      <div className="graph-canvas">
        {analysis.nodes.length ? (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            fitView
            fitViewOptions={{ padding: 0.18 }}
            minZoom={0.15}
            maxZoom={1.6}
            onNodeClick={onNodeClick}
            onInit={setFlowInstance}
            proOptions={{ hideAttribution: true }}
          >
            <Background color="#1e293b" gap={24} size={1} />
            <Controls />
            {nodes.length > 8 && <MiniMap nodeColor={(node) => {
              const category = (node.data as FileNodeData).category;
              return category === "ui" ? "#06b6d4" : category === "core" ? "#10b981" : category === "api" ? "#f59e0b" : "#64748b";
            }} maskColor="rgba(5,7,11,0.82)" />}
          </ReactFlow>
        ) : (
          <div className="graph-empty">No internal imports were detected in the files GitHub returned.</div>
        )}
      </div>
      <div className="graph-legend-bar" aria-label="Graph node legend">
        <span><i className="legend-cyan" /> UI / pages</span><span><i className="legend-green" /> Lib / core</span><span><i className="legend-amber" /> API / routes</span><span><i className="legend-slate" /> Config / other</span><span className="legend-explain">Arrows show local imports · counters show incoming / outgoing links</span>
      </div>

      {selectedFile && (
        <aside className="file-drawer" aria-label={`Details for ${selectedFile.path}`}>
          <div className="drawer-heading">
            <div className={`drawer-file-icon node-${categoryForPath(selectedFile.path)}`}><FileCode2 size={16} /></div>
            <div className="drawer-title"><span>FILE INSPECTOR</span><strong>{selectedFile.path}</strong></div>
            <button type="button" className="icon-button" aria-label="Close file details" onClick={() => onSelectedPathChange(null)}><X size={17} /></button>
          </div>
          <p className="drawer-description">{selectedFile.responsibility ?? "No plain-language summary was generated for this file. Use the source preview and import links to understand its role."}</p>
          <div className="dependency-group">
            <h4><ArrowUpRight size={14} /> Depends on / imports ({outgoing.length})</h4>
            {outgoing.length ? outgoing.map((path) => <button key={path} className="dependency-link" onClick={() => focusNode(path)}>{path}</button>) : <span className="muted-copy">No resolved local imports</span>}
          </div>
          <div className="dependency-group">
            <h4><ArrowDownLeft size={14} /> Used by / imported by ({incoming.length})</h4>
            {incoming.length ? incoming.map((path) => <button key={path} className="dependency-link" onClick={() => focusNode(path)}>{path}</button>) : <span className="muted-copy">No indexed files import this file</span>}
          </div>
          <div className="source-preview">
            <h4>Source preview</h4>
            <pre>{selectedFile.content.slice(0, 3600)}{selectedFile.content.length > 3600 ? "\n…" : ""}</pre>
          </div>
        </aside>
      )}
    </div>
  );
}
