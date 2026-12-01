/**
 * Assessment Graph — a renderer-agnostic graph derived from the Assessment Model.
 *
 * Graph generation (this module) knows nothing about React Flow; layout (`../layout`) adds
 * coordinates; rendering (`src/canvas`) maps the positioned graph onto React Flow nodes.
 */

export type TestViewMode = 'structure' | 'navigation' | 'resources' | 'scoring';
export type ItemViewMode = 'item-states' | 'item-dataflow' | 'item-storyboard';
export type ViewMode = TestViewMode | ItemViewMode;

export type GraphNodeKind =
  | 'test'
  | 'testPart'
  | 'section'
  | 'item'
  | 'stimulus'
  | 'asset'
  | 'outcome'
  | 'terminal'
  | 'group'
  // item-level views
  | 'machine'
  | 'state'
  | 'feedback'
  | 'variable';

export type GraphEdgeKind =
  | 'sequential'
  | 'free'
  | 'part'
  | 'branch'
  | 'skip'
  | 'uses-stimulus'
  | 'uses-asset'
  | 'score'
  | 'outcome-dependency'
  | 'condition-dependency'
  // item-level views
  | 'transition'
  | 'shows'
  | 'hides'
  | 'reveals'
  | 'flow'
  | 'flow-condition'
  | 'correct-response';

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  parentId?: string;
  label: string;
  sublabel?: string;
  /** Id of the model entity (item ref id, section id, stimulus path, ...). */
  ref: string;
  width: number;
  height: number;
  /** Visual flags. */
  flags: {
    pool?: boolean;
    unreachable?: boolean;
    error?: boolean;
    collapsed?: boolean;
    collapsible?: boolean;
    shared?: boolean;
    nonlinear?: boolean;
    hidden?: boolean;
    /** Item views: initial/default state, "any state" pseudo-state. */
    initial?: boolean;
    any?: boolean;
  };
  badges: string[];
  /** Number of descendants hidden by collapse. */
  hiddenCount?: number;
  /** Sequence number of item in authored order (1-based). */
  order?: number;
}

export interface GraphEdge {
  id: string;
  kind: GraphEdgeKind;
  source: string;
  target: string;
  label?: string;
  /** Model reference used by the inspector (e.g. transition id). */
  ref?: string;
  /** layoutOnly: guides ELK (authored order) but is not rendered. */
  flags: { inactive?: boolean; invalid?: boolean; merged?: number; layoutOnly?: boolean };
  note?: string;
}

export interface AssessmentGraph {
  mode: ViewMode;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export const SIZES = {
  item: { width: 320, height: 248 },
  stimulus: { width: 300, height: 190 },
  asset: { width: 200, height: 60 },
  outcome: { width: 210, height: 70 },
  terminal: { width: 132, height: 48 },
  collapsed: { width: 300, height: 96 },
  state: { width: 168, height: 56 },
  feedback: { width: 280, height: 132 },
  variable: { width: 220, height: 76 }
} as const;
