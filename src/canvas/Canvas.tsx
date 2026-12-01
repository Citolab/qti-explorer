import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  useOnViewportChange,
  useReactFlow,
  type Viewport
} from '@xyflow/react';
import type { PositionedGraph } from '../model/layout/elk';
import type { GraphEdgeKind, GraphNodeKind } from '../model/graph/types';
import { detailForZoom, type DetailLevel } from './context';
import { nodeTypes, type FlowNode } from './nodes';
import { edgeTypes, type FlowEdge } from './edges/RoutedEdge';

const EDGE_COLORS: Record<GraphEdgeKind, string> = {
  sequential: '#64748b',
  free: '#94a3b8',
  part: '#475569',
  branch: '#c2410c',
  skip: '#7c3aed',
  'uses-stimulus': '#0f766e',
  'uses-asset': '#94a3b8',
  score: '#2563eb',
  'outcome-dependency': '#1d4ed8',
  'condition-dependency': '#c2410c',
  transition: '#7c3aed',
  shows: '#0f766e',
  hides: '#94a3b8',
  reveals: '#2563eb',
  flow: '#2563eb',
  'flow-condition': '#c2410c',
  'correct-response': '#15803d'
};

const MINIMAP_COLORS: Partial<Record<GraphNodeKind, string>> = {
  item: '#ffffff',
  stimulus: '#ccfbf1',
  asset: '#e2e8f0',
  outcome: '#dbeafe',
  terminal: '#0f172a',
  state: '#ede9fe',
  feedback: '#ccfbf1',
  variable: '#dbeafe'
};

/** Centers a node with a comfortable zoom level (never more than 1.4×). */
export function zoomToNode(rf: ReturnType<typeof useReactFlow>, n: { absX: number; absY: number; width: number; height: number }) {
  const el = document.querySelector('.qe-canvas');
  const w = el?.clientWidth ?? 1200;
  const h = el?.clientHeight ?? 800;
  const zoom = Math.min(1.4, (w * 0.8) / n.width, (h * 0.8) / n.height);
  void rf.setCenter(n.absX + n.width / 2, n.absY + n.height / 2, { zoom, duration: 400 });
}

function nodeType(kind: GraphNodeKind): string {
  return kind === 'test' || kind === 'testPart' || kind === 'section' || kind === 'group' || kind === 'machine' ? 'container' : kind;
}

interface Props {
  graph: PositionedGraph;
  vertical: boolean;
  selected?: { type: 'node' | 'edge'; id: string };
  onSelect: (s?: { type: 'node' | 'edge'; id: string }) => void;
  onDetailChange: (d: DetailLevel) => void;
  fitSignal: number;
  /** Edge ids to emphasize (e.g. transitions taken in the last simulated attempt). */
  activeEdges?: Set<string>;
}

export function Canvas({ graph, vertical, selected, onSelect, onDetailChange, fitSignal, activeEdges }: Props) {
  const rf = useReactFlow();
  const [hovered, setHovered] = useState<string>();
  const lastDetail = useRef<DetailLevel>(undefined);

  const report = useCallback(
    (vp: Viewport) => {
      const d = detailForZoom(vp.zoom);
      if (d !== lastDetail.current) {
        lastDetail.current = d;
        onDetailChange(d);
      }
    },
    [onDetailChange]
  );
  useOnViewportChange({ onChange: report, onEnd: report });

  const focusId = selected?.type === 'node' ? selected.id : hovered;
  const connected = useMemo(() => {
    if (!focusId) return undefined;
    const set = new Set<string>();
    for (const e of graph.edges) if (!e.flags.layoutOnly && (e.source === focusId || e.target === focusId)) set.add(e.id);
    return set;
  }, [focusId, graph.edges]);

  const nodes: FlowNode[] = useMemo(
    () =>
      graph.nodes.map(n => ({
        id: n.id,
        type: nodeType(n.kind),
        position: { x: n.x, y: n.y },
        parentId: n.parentId,
        width: n.width,
        height: n.height,
        data: { g: n, vertical },
        selected: selected?.type === 'node' && selected.id === n.id,
        draggable: false,
        connectable: false,
        // Containers sit below their children; leaf nodes above edges' containers.
        zIndex: nodeType(n.kind) === 'container' ? 0 : 2
      })),
    [graph.nodes, vertical, selected]
  );

  const edges: FlowEdge[] = useMemo(
    () =>
      graph.edges.filter(e => !e.flags.layoutOnly).map(e => {
        const color = e.flags.invalid ? '#dc2626' : EDGE_COLORS[e.kind];
        const active = !!activeEdges?.has(e.id);
        const highlighted = active || !!connected?.has(e.id) || (selected?.type === 'edge' && selected.id === e.id);
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          type: 'routed',
          data: { e, dimmed: !active && !!connected && !connected.has(e.id) && !(selected?.type === 'edge' && selected.id === e.id), highlighted, active },
          markerEnd: { type: MarkerType.ArrowClosed, color, width: 16, height: 16 },
          selected: selected?.type === 'edge' && selected.id === e.id,
          zIndex: 1
        };
      }),
    [graph.edges, connected, selected, activeEdges]
  );

  useEffect(() => {
    // Wait a frame so React Flow has measured the new nodes.
    const id = requestAnimationFrame(() => void rf.fitView({ padding: 0.08, duration: 300 }));
    return () => cancelAnimationFrame(id);
  }, [fitSignal, rf]);

  return (
    <ReactFlow<FlowNode, FlowEdge>
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      minZoom={0.05}
      maxZoom={3}
      fitView
      fitViewOptions={{ padding: 0.08 }}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable
      onlyRenderVisibleElements
      panOnScroll
      zoomOnPinch
      selectionOnDrag={false}
      zoomOnDoubleClick={false}
      onNodeClick={(_, n) => onSelect({ type: 'node', id: n.id })}
      onNodeDoubleClick={(_, n) => {
        const node = graph.nodes.find(g => g.id === n.id);
        if (node) zoomToNode(rf, node);
      }}
      onEdgeClick={(_, e) => onSelect({ type: 'edge', id: e.id })}
      onPaneClick={() => onSelect(undefined)}
      onNodeMouseEnter={(_, n) => setHovered(n.id)}
      onNodeMouseLeave={() => setHovered(undefined)}
      proOptions={{ hideAttribution: false }}
    >
      <Background variant={BackgroundVariant.Dots} gap={20} size={1.4} color="#cbd5e1" />
      <MiniMap
        pannable
        zoomable
        nodeColor={n => MINIMAP_COLORS[(n.data as FlowNode['data']).g.kind] ?? 'rgba(148,163,184,0.18)'}
        nodeStrokeColor={n => ((n.data as FlowNode['data']).g.kind === 'item' ? '#94a3b8' : 'transparent')}
        maskColor="rgba(241,245,249,0.7)"
        ariaLabel="Minimap"
      />
      <Controls showInteractive={false} position="bottom-left" />
    </ReactFlow>
  );
}
