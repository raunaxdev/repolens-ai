"use client";

import { useMemo, useState } from "react";
import dagre from "dagre";
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  type Edge,
  type Node,
  type NodeMouseHandler,
  Position,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { ArrowDownLeft, ArrowUpRight, FileCode2, X } from "lucide-react";
import type { RepositoryAnalysis } from "@/types/repo";

type Props = { analysis: RepositoryAnalysis };

export default function ArchitectureGraph({ analysis }: Props) {
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const { nodes, edges } = useMemo(() => {
    const graph = new dagre.graphlib.Graph();
    graph.setDefaultEdgeLabel(() => ({}));
    graph.setGraph({ rankdir: "LR", nodesep: 35, ranksep: 100, marginx: 24, marginy: 24 });
    for (const node of analysis.nodes) graph.setNode(node.id, { width: 190, height: 58 });
    for (const edge of analysis.edges) graph.setEdge(edge.source, edge.target);
    dagre.layout(graph);
    const nodes: Node[] = analysis.nodes.map((node) => {
      const position = graph.node(node.id);
      return {
        id: node.id,
        position: { x: position.x - 95, y: position.y - 29 },
        sourcePosition: Position.Right,
        targetPosition: Position.Left,
        data: { label: node.path },
        style: {
          width: 190,
          borderRadius: 3,
          padding: "14px 12px",
          color: "#e4e4e7",
          background: "#18181b",
          border: "1px solid #3f3f46",
          fontSize: 11,
          fontFamily: "var(--font-geist-mono), monospace",
          cursor: "pointer",
        },
      };
    });
    const edges: Edge[] = analysis.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      animated: false,
      style: { stroke: "#52525b", strokeWidth: 1.4 },
      markerEnd: { type: "arrowclosed" as const, color: "#71717a", width: 14, height: 14 },
    }));
    return { nodes, edges };
  }, [analysis]);

  const selectedFile = analysis.files.find((file) => file.path === selectedPath);
  const onNodeClick: NodeMouseHandler = (_event, node) => setSelectedPath(node.id);
  const outgoing = selectedFile?.imports ?? [];
  const incoming = analysis.files.filter((file) => file.imports.includes(selectedFile?.path ?? "")).map((file) => file.path);

  return (
    <div className="graph-shell">
      <div className="graph-toolbar">
        <div><span className="live-dot" /> {analysis.nodes.length} files <span className="toolbar-separator">/</span> {analysis.edges.length} internal imports</div>
        <div className="graph-hint">Select a file to inspect dependencies</div>
      </div>
      <div className="graph-canvas">
        {analysis.nodes.length ? (
          <ReactFlow nodes={nodes} edges={edges} fitView fitViewOptions={{ padding: 0.18 }} minZoom={0.15} maxZoom={1.6} onNodeClick={onNodeClick} proOptions={{ hideAttribution: true }}>
            <Background color="#27272a" gap={24} size={1} />
            <Controls />
            {nodes.length > 8 && <MiniMap nodeColor="#3b82f6" maskColor="rgba(9,9,11,0.78)" />}
          </ReactFlow>
        ) : (
          <div className="graph-empty">No internal imports were detected in the files GitHub returned.</div>
        )}
      </div>
      {selectedFile && (
        <div className="file-drawer" role="dialog" aria-modal="true" aria-label={`Details for ${selectedFile.path}`}>
          <div className="drawer-heading">
            <div className="drawer-file-icon"><FileCode2 size={16} /></div>
            <div className="drawer-title"><span>FILE DETAILS</span><strong>{selectedFile.path}</strong></div>
            <button type="button" className="icon-button" aria-label="Close file details" onClick={() => setSelectedPath(null)}><X size={17} /></button>
          </div>
          <p className="drawer-description">{selectedFile.responsibility ?? "AI responsibility notes are unavailable for this file. Review the source context below."}</p>
          <div className="dependency-group">
            <h4><ArrowUpRight size={14} /> Imports ({outgoing.length})</h4>
            {outgoing.length ? outgoing.map((path) => <button key={path} className="dependency-link" onClick={() => setSelectedPath(path)}>{path}</button>) : <span className="muted-copy">No resolved local imports</span>}
          </div>
          <div className="dependency-group">
            <h4><ArrowDownLeft size={14} /> Imported by ({incoming.length})</h4>
            {incoming.length ? incoming.map((path) => <button key={path} className="dependency-link" onClick={() => setSelectedPath(path)}>{path}</button>) : <span className="muted-copy">No incoming imports</span>}
          </div>
          <div className="source-preview">
            <h4>Source preview</h4>
            <pre>{selectedFile.content.slice(0, 3600)}{selectedFile.content.length > 3600 ? "\n…" : ""}</pre>
          </div>
        </div>
      )}
    </div>
  );
}
