import type { ELK as ElkInstance, ElkExtendedEdge, ElkNode } from 'elkjs/lib/elk-api';
import type { AssessmentGraph, GraphEdge, GraphNode } from '../graph/types';

/**
 * Automatic hierarchical layout with ELK (layered algorithm, orthogonal edge routing).
 * Input and output are renderer-agnostic; positions are relative to the parent container
 * (as React Flow expects for sub-flows) and edge routes are absolute.
 */

export type LayoutDirection = 'RIGHT' | 'DOWN';

export interface Point {
  x: number;
  y: number;
}

export interface PositionedNode extends GraphNode {
  x: number;
  y: number;
  absX: number;
  absY: number;
}

export interface PositionedEdge extends GraphEdge {
  points?: Point[];
  labelPos?: Point;
  labelSize?: { width: number; height: number };
}

export interface PositionedGraph {
  mode: AssessmentGraph['mode'];
  nodes: PositionedNode[];
  edges: PositionedEdge[];
  width: number;
  height: number;
}

// ELK is large (~1.5 MB); load it on first layout so the start screen is fast.
let elkPromise: Promise<ElkInstance> | undefined;
function getElk(): Promise<ElkInstance> {
  elkPromise ??= import('elkjs/lib/elk.bundled.js').then(m => new m.default());
  return elkPromise;
}

export const CONTAINER_PADDING = { top: 76, left: 28, bottom: 28, right: 28 };
export const LABEL_MAX_CHARS = 38;

export function edgeLabelText(label: string): string {
  return label.length > LABEL_MAX_CHARS ? label.slice(0, LABEL_MAX_CHARS - 1) + '…' : label;
}

export function estimateLabelSize(text: string) {
  return { width: Math.min(260, Math.round(text.length * 6.4) + 20), height: 24 };
}

const UNLABELLED = new Set(['free', 'part', 'uses-stimulus', 'uses-asset', 'score', 'outcome-dependency', 'flow', 'flow-condition']);
function isLabelled(e: GraphEdge) {
  return !!e.label && !e.flags.layoutOnly && !UNLABELLED.has(e.kind);
}

export interface LayoutOptions {
  /** Space between layers (columns when laid out left to right). */
  layerSpacing?: number;
  /** Space between nodes in the same layer. */
  nodeSpacing?: number;
}

export async function layoutGraph(graph: AssessmentGraph, direction: LayoutDirection = 'RIGHT', options: LayoutOptions = {}): Promise<PositionedGraph> {
  const childrenOf = new Map<string | undefined, GraphNode[]>();
  const hasChildren = new Set<string>();
  for (const n of graph.nodes) {
    if (!childrenOf.has(n.parentId)) childrenOf.set(n.parentId, []);
    childrenOf.get(n.parentId)!.push(n);
    if (n.parentId) hasChildren.add(n.parentId);
  }
  const pad = `[top=${CONTAINER_PADDING.top},left=${CONTAINER_PADDING.left},bottom=${CONTAINER_PADDING.bottom},right=${CONTAINER_PADDING.right}]`;

  const toElk = (n: GraphNode): ElkNode => {
    const kids = childrenOf.get(n.id) ?? [];
    if (!kids.length) return { id: n.id, width: n.width, height: n.height };
    const opts: Record<string, string> = { 'elk.padding': pad };
    // Randomized pools have no edges between their children, so ELK stacks them in one
    // layer, perpendicular to the flow — they read as a "deck" rather than a sequence.
    return {
      id: n.id,
      layoutOptions: opts,
      children: kids.map(toElk),
      width: Math.max(n.width, 240)
    };
  };

  const nodeIds = new Set(graph.nodes.map(n => n.id));
  // Nodes are generated in authored (document) order. Invalid backward edges (e.g. a branch
  // rule targeting an earlier item) are handed to ELK reversed, so they cannot reorder the
  // authored sequence; their routes are flipped back afterwards.
  const order = new Map(graph.nodes.map((n, i) => [n.id, i]));
  const reversed = new Set(graph.edges.filter(e => e.flags.invalid && (order.get(e.target) ?? 0) < (order.get(e.source) ?? 0)).map(e => e.id));
  const edges: ElkExtendedEdge[] = graph.edges
    .filter(e => nodeIds.has(e.source) && nodeIds.has(e.target))
    .map(e => {
      const text = isLabelled(e) ? edgeLabelText(e.label!) : undefined;
      const rev = reversed.has(e.id);
      return {
        id: e.id,
        sources: [rev ? e.target : e.source],
        targets: [rev ? e.source : e.target],
        labels: text ? [{ id: `${e.id}_l`, text, ...estimateLabelSize(text) }] : undefined
      };
    });

  const root: ElkNode = {
    id: '__root__',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': direction,
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.layered.crossingMinimization.forceNodeModelOrder': 'false',
      'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
      'elk.layered.spacing.nodeNodeBetweenLayers': String(options.layerSpacing ?? 72),
      'elk.spacing.nodeNode': String(options.nodeSpacing ?? 40),
      'elk.spacing.edgeNode': '24',
      'elk.spacing.edgeEdge': '14',
      'elk.layered.spacing.edgeNodeBetweenLayers': '24',
      'elk.layered.spacing.edgeEdgeBetweenLayers': '12',
      'elk.spacing.edgeLabel': '6',
      'elk.edgeLabels.placement': 'CENTER',
      'elk.edgeLabels.inline': 'false',
      'elk.spacing.componentComponent': '80',
      'elk.layered.mergeEdges': 'false',
      'elk.padding': '[top=40,left=40,bottom=40,right=40]'
    },
    children: (childrenOf.get(undefined) ?? []).map(toElk),
    edges
  };

  const elk = await getElk();
  const result = await elk.layout(root);

  const byId = new Map(graph.nodes.map(n => [n.id, n]));
  const positioned: PositionedNode[] = [];
  const abs = new Map<string, Point>([['__root__', { x: 0, y: 0 }]]);
  const visit = (n: ElkNode, parentAbs: Point) => {
    for (const c of n.children ?? []) {
      const p = { x: parentAbs.x + (c.x ?? 0), y: parentAbs.y + (c.y ?? 0) };
      abs.set(c.id, p);
      const g = byId.get(c.id)!;
      positioned.push({ ...g, x: c.x ?? 0, y: c.y ?? 0, absX: p.x, absY: p.y, width: c.width ?? g.width, height: c.height ?? g.height });
      visit(c, p);
    }
  };
  visit(result, { x: 0, y: 0 });

  const routes = new Map<string, { points: Point[]; labelPos?: Point; labelSize?: { width: number; height: number } }>();
  const collectEdges = (n: ElkNode) => {
    for (const e of (n.edges ?? []) as (ElkExtendedEdge & { container?: string })[]) {
      const off = abs.get(e.container ?? n.id) ?? { x: 0, y: 0 };
      const s = e.sections?.[0];
      if (!s) continue;
      const points = [s.startPoint, ...(s.bendPoints ?? []), s.endPoint].map(p => ({ x: p.x + off.x, y: p.y + off.y }));
      if (reversed.has(e.id)) points.reverse();
      const l = e.labels?.[0];
      routes.set(e.id, {
        points,
        labelPos: l && l.x !== undefined ? { x: l.x + off.x + (l.width ?? 0) / 2, y: (l.y ?? 0) + off.y + (l.height ?? 0) / 2 } : undefined,
        labelSize: l ? { width: l.width ?? 0, height: l.height ?? 0 } : undefined
      });
    }
    (n.children ?? []).forEach(collectEdges);
  };
  collectEdges(result);

  return {
    mode: graph.mode,
    nodes: positioned,
    edges: graph.edges.map(e => ({ ...e, ...routes.get(e.id) })),
    width: result.width ?? 0,
    height: result.height ?? 0
  };
}
