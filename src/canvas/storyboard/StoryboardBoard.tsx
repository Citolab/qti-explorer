import { memo, useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  getSmoothStepPath,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps
} from '@xyflow/react';
import type { AssessmentPackage } from '../../model/types';
import type { ItemLogic } from '../../model/item/logic';
import { feedbackSampleText, frameXml, type StoryArrow, type StoryFrame, type Storyboard } from '../../model/item/storyboard';
import { layoutGraph } from '../../model/layout/elk';
import type { GraphNode } from '../../model/graph/types';
import type { AssetResolver } from '../../qti/assets';
import { QtiPreview } from '../../qti/QtiPreview';
import type { SimValues } from '../context';
import { sketchId, useSketch, type Sketch, type SketchFrame, type SketchKind } from './sketch';

const FRAME = { width: 380, height: 520 };
const SKETCH = { width: 260, height: 190 };
const NOTE = { width: 210, height: 150 };
const PREVIEW_WIDTH = 420;

type Sel = { type: 'node' | 'edge'; id: string } | undefined;

// -----------------------------------------------------------------------------------------------
// Board-local context (handlers for editable nodes and edges)
// -----------------------------------------------------------------------------------------------

interface BoardApi {
  updateFrame: (id: string, patch: Partial<SketchFrame>) => void;
  updateNote: (id: string, text: string) => void;
  remove: (id: string) => void;
  setLabel: (edgeId: string, label: string) => void;
}

type FrameData = {
  frame: StoryFrame;
  xml: string;
  logic: ItemLogic;
  pkg: AssessmentPackage;
  assets: AssetResolver;
  samples: SimValues;
  current: boolean;
  primary?: string;
};
type SketchData = { sketch: SketchFrame; api: BoardApi };
type NoteData = { id: string; text: string; api: BoardApi };
type ArrowData = { label: string; detail?: string; origin: 'item' | 'sketch'; edited: boolean; api: BoardApi; active?: boolean };

type BoardNode = Node<FrameData, 'sbFrame'> | Node<SketchData, 'sbSketch'> | Node<NoteData, 'sbNote'>;
type BoardEdge = Edge<ArrowData, 'sbArrow'>;

function Handles() {
  return (
    <>
      <Handle type="target" position={Position.Left} className="qe-sb-handle" />
      <Handle type="source" position={Position.Right} className="qe-sb-handle" />
    </>
  );
}

// -----------------------------------------------------------------------------------------------
// Nodes
// -----------------------------------------------------------------------------------------------

/** Scrolls a frame's screen so the first new content of that moment is in view. */
function useScrollToNew(screen: React.RefObject<HTMLDivElement | null>, xml: string) {
  useEffect(() => {
    const el = screen.current;
    if (!el) return;
    let done = false;
    const attempt = () => {
      if (done || !el.isConnected) return;
      const root = el.querySelector('item-container')?.shadowRoot;
      const target = root?.querySelector('[data-sb-new]') as HTMLElement | null;
      if (!target) return;
      done = true;
      const zoom = parseFloat(getComputedStyle(el.firstElementChild as Element).zoom || '1') || 1;
      const top = target.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
      // Only scroll when the new content would be below the fold.
      if (top > el.clientHeight * 0.55) el.scrollTop = Math.max(0, top - 60 * zoom);
    };
    const timers = [300, 800, 1600, 3000].map(ms => setTimeout(attempt, ms));
    return () => timers.forEach(clearTimeout);
  }, [screen, xml]);
}

const FrameNode = memo(function FrameNode({ data, selected }: NodeProps<Node<FrameData, 'sbFrame'>>) {
  const { frame, xml, logic, pkg, assets, samples, current, primary } = data;
  const item = useMemo(() => ({ ...logic.item, xml }), [logic.item, xml]);
  const screen = useRef<HTMLDivElement>(null);
  useScrollToNew(screen, xml);
  const modals = frame.modals.map(id => logic.feedback.find(f => f.id === id)!).filter(Boolean);
  return (
    <div
      className={`qe-sb-frame ${frame.initial ? 'is-initial' : ''} ${frame.terminal ? 'is-terminal' : ''} ${current ? 'is-current' : ''} ${selected ? 'is-selected' : ''}`}
      style={{ width: FRAME.width, height: FRAME.height }}
      data-testid="sb-frame"
      data-state={frame.state}
    >
      <Handles />
      <header className="qe-sb-frame-header">
        <span className="qe-sb-num">{frame.index + 1}</span>
        <div className="qe-sb-frame-titles">
          <div className="qe-sb-frame-title">{frame.title}</div>
          {primary && (
            <code className="qe-sb-frame-state">
              {primary} = {frame.state}
            </code>
          )}
        </div>
        {frame.initial && <span className="qe-sb-pill tone-start">start</span>}
        {frame.terminal && <span className="qe-sb-pill tone-end">end</span>}
        {current && <span className="qe-sb-pill tone-current">● candidate is here</span>}
      </header>
      <div className="qe-sb-screen" ref={screen}>
        <div className="qe-sb-screen-inner" style={{ ['--qe-scale' as string]: String((FRAME.width - 24) / PREVIEW_WIDTH) }}>
          <QtiPreview item={item} pkg={pkg} assets={assets} />
        </div>
      </div>
      {(modals.length > 0 || frame.loops.length > 0 || frame.followUps.length > 0) && (
        <footer className="qe-sb-frame-footer">
          {modals.map(m => (
            <div key={m.id} className="qe-sb-modal" title="Modal feedback that pops up in this moment">
              <span className="qe-sb-modal-tag">pops up</span> {feedbackSampleText(m, samples)}
            </div>
          ))}
          {frame.loops.map((l, i) => (
            <div key={i} className="qe-sb-loop">
              ↺ Stays here: {l.charAt(0).toLowerCase() + l.slice(1)}
            </div>
          ))}
          {frame.followUps.slice(0, 3).map(f => (
            <div key={f.id} className="qe-sb-follow">
              ↳ {f.label}
              {f.feedback.length > 0 && <> → {f.feedback.map(id => logic.feedback.find(x => x.id === id)?.text ?? '').join(' / ').slice(0, 90)}</>}
            </div>
          ))}
          {frame.followUps.length > 3 && <div className="qe-sb-follow">↳ +{frame.followUps.length - 3} more reactions</div>}
        </footer>
      )}
    </div>
  );
});

const KIND_LABEL: Record<SketchKind, string> = {
  frame: 'Moment',
  feedback: 'Feedback',
  hint: 'Hint button',
  question: 'Follow-up question',
  end: 'End screen'
};

const SketchNode = memo(function SketchNode({ data, selected }: NodeProps<Node<SketchData, 'sbSketch'>>) {
  const { sketch, api } = data;
  return (
    <div className={`qe-sb-sketch kind-${sketch.kind} ${selected ? 'is-selected' : ''}`} style={{ width: SKETCH.width, minHeight: SKETCH.height }} data-testid="sb-sketch">
      <Handles />
      <header>
        <span className="qe-sb-sketch-kind">✎ {KIND_LABEL[sketch.kind]}</span>
        <button className="qe-sb-x nodrag" aria-label="Remove" onClick={() => api.remove(sketch.id)}>
          ×
        </button>
      </header>
      <input className="qe-sb-input nodrag" value={sketch.title} onChange={e => api.updateFrame(sketch.id, { title: e.target.value })} aria-label="Title" />
      {sketch.kind === 'hint' ? (
        <div className="qe-sb-mock-button">
          <input className="qe-sb-input nodrag" value={sketch.body} onChange={e => api.updateFrame(sketch.id, { body: e.target.value })} aria-label="Button text" />
        </div>
      ) : (
        <textarea className="qe-sb-textarea nodrag nowheel" value={sketch.body} onChange={e => api.updateFrame(sketch.id, { body: e.target.value })} aria-label="Content" />
      )}
      {sketch.kind === 'question' && (
        <div className="qe-sb-mock-choices" aria-hidden>
          <span>◯ option A</span>
          <span>◯ option B</span>
          <span>◯ option C</span>
        </div>
      )}
    </div>
  );
});

const NoteNode = memo(function NoteNode({ data, selected }: NodeProps<Node<NoteData, 'sbNote'>>) {
  return (
    <div className={`qe-sb-note ${selected ? 'is-selected' : ''}`} style={{ width: NOTE.width, minHeight: NOTE.height }} data-testid="sb-note">
      <Handles />
      <button className="qe-sb-x nodrag" aria-label="Remove note" onClick={() => data.api.remove(data.id)}>
        ×
      </button>
      <textarea className="qe-sb-note-text nodrag nowheel" value={data.text} placeholder="Write a note…" onChange={e => data.api.updateNote(data.id, e.target.value)} aria-label="Note" />
    </div>
  );
});

// -----------------------------------------------------------------------------------------------
// Edge with an editable plain-language label
// -----------------------------------------------------------------------------------------------

const ArrowEdge = memo(function ArrowEdge(props: EdgeProps<BoardEdge>) {
  const { id, data, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, selected } = props;
  const [path, lx, ly] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 14, offset: 28 });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(data!.label);
  useEffect(() => setDraft(data!.label), [data]);
  const commit = () => {
    setEditing(false);
    if (draft.trim() !== data!.label) data!.api.setLabel(id, draft.trim());
  };
  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} className={`qe-sb-arrow origin-${data!.origin} ${selected ? 'is-selected' : ''} ${data!.active ? 'is-active' : ''}`} interactionWidth={16} />
      <EdgeLabelRenderer>
        <div
          className={`qe-sb-label origin-${data!.origin} ${data!.edited ? 'is-edited' : ''} ${selected ? 'is-selected' : ''} nodrag nopan`}
          style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}
          onDoubleClick={e => {
            e.stopPropagation();
            setEditing(true);
          }}
          // Keep React Flow from taking focus (which would blur and close the editor).
          onMouseDown={e => e.stopPropagation()}
          onPointerDown={e => e.stopPropagation()}
          onClick={e => e.stopPropagation()}
          title={data!.detail ? `QTI: ${data!.detail}\nDouble-click to edit the label` : 'Double-click to edit the label'}
          data-testid="sb-label"
        >
          {editing ? (
            <textarea
              autoFocus
              className="qe-sb-label-input"
              value={draft}
              onChange={e => setDraft(e.target.value)}
              onBlur={commit}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  commit();
                }
                if (e.key === 'Escape') {
                  setDraft(data!.label);
                  setEditing(false);
                }
              }}
            />
          ) : (
            <>
              {data!.label}
              {data!.edited && <span className="qe-sb-edited"> ✎</span>}
            </>
          )}
        </div>
      </EdgeLabelRenderer>
    </>
  );
});

const nodeTypes = { sbFrame: FrameNode, sbSketch: SketchNode, sbNote: NoteNode };
const edgeTypes = { sbArrow: ArrowEdge };

// -----------------------------------------------------------------------------------------------
// Board
// -----------------------------------------------------------------------------------------------

interface Props {
  storyboard: Storyboard;
  logic: ItemLogic;
  pkg: AssessmentPackage;
  assets: AssetResolver;
  sim?: SimValues;
  /** Last transition taken in the simulator (arrow ids to emphasize). */
  activeArrows?: Set<string>;
  sketchKey: string;
  selected?: Sel;
  onSelect: (s: Sel) => void;
}

const PALETTE: { kind: SketchKind | 'note'; label: string; hint: string }[] = [
  { kind: 'frame', label: 'Moment', hint: 'An empty frame: a new moment for the candidate' },
  { kind: 'feedback', label: 'Feedback', hint: 'Feedback that appears in a moment' },
  { kind: 'hint', label: 'Hint button', hint: 'A button the candidate can press for help' },
  { kind: 'question', label: 'Follow-up question', hint: 'A question that appears after an answer' },
  { kind: 'end', label: 'End screen', hint: 'Final message and score' },
  { kind: 'note', label: 'Sticky note', hint: 'A free note for the design discussion' }
];

const DEFAULT_TEXT: Record<SketchKind, [string, string]> = {
  frame: ['New moment', 'What does the candidate see now?'],
  feedback: ['Feedback', 'Well done! …'],
  hint: ['Hint button', 'Give me a hint'],
  question: ['Follow-up question', 'Ask the next question…'],
  end: ['End screen', 'Final message and score']
};

export function StoryboardBoard({ storyboard, logic, pkg, assets, sim, activeArrows, sketchKey, selected, onSelect }: Props) {
  const rf = useReactFlow();
  const wrapper = useRef<HTMLDivElement>(null);
  const { sketch, update, reset } = useSketch(sketchKey);
  const [layout, setLayout] = useState<Record<string, { x: number; y: number }>>();

  // Automatic layout of the generated frames (sketch positions override it).
  useEffect(() => {
    let cancelled = false;
    const nodes: GraphNode[] = storyboard.frames.map(f => ({ id: f.id, kind: 'state', label: f.title, ref: f.id, width: FRAME.width, height: FRAME.height, badges: [], flags: {} }));
    const graph = { mode: 'item-storyboard' as const, nodes, edges: storyboard.arrows.map(a => ({ id: a.id, kind: 'transition' as const, source: a.from, target: a.to, flags: {} })) };
    // Wide columns leave room for the plain-language arrow labels.
    layoutGraph(graph, 'RIGHT', { layerSpacing: 240, nodeSpacing: 90 }).then(p => {
      if (!cancelled) setLayout(Object.fromEntries(p.nodes.map(n => [n.id, { x: n.x, y: n.y }])));
    });
    return () => {
      cancelled = true;
    };
  }, [storyboard]);

  // Template values (if any) become sample values for printed variables.
  const templateIds = useMemo(() => logic.variables.filter(v => v.kind === 'template').map(v => v.identifier), [logic]);
  const samplesKey = JSON.stringify(templateIds.map(id => sim?.[id] ?? null));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const samples = useMemo<SimValues>(() => Object.fromEntries(templateIds.map(id => [id, sim?.[id] ?? null])), [samplesKey]);
  const xmls = useMemo(() => new Map(storyboard.frames.map(f => [f.id, frameXml(logic, f, samples)])), [storyboard, logic, samples]);
  const currentState = storyboard.primary && sim ? (sim[storyboard.primary] === null ? 'NULL' : String(sim[storyboard.primary])) : undefined;

  const api: BoardApi = useMemo(
    () => ({
      updateFrame: (id, patch) => update(s => ({ ...s, frames: s.frames.map(f => (f.id === id ? { ...f, ...patch } : f)) })),
      updateNote: (id, text) => update(s => ({ ...s, notes: s.notes.map(n => (n.id === id ? { ...n, text } : n)) })),
      remove: id =>
        update(s => ({
          ...s,
          frames: s.frames.filter(f => f.id !== id),
          notes: s.notes.filter(n => n.id !== id),
          arrows: s.arrows.filter(a => a.id !== id && a.from !== id && a.to !== id)
        })),
      setLabel: (edgeId, label) =>
        update(s =>
          s.arrows.some(a => a.id === edgeId)
            ? { ...s, arrows: s.arrows.map(a => (a.id === edgeId ? { ...a, label } : a)) }
            : { ...s, labels: { ...s.labels, [edgeId]: label } }
        )
    }),
    [update]
  );

  const derivedNodes: BoardNode[] = useMemo(() => {
    if (!layout) return [];
    const frames: BoardNode[] = storyboard.frames.map(f => ({
      id: f.id,
      type: 'sbFrame',
      position: sketch.positions[f.id] ?? layout[f.id] ?? { x: 0, y: 0 },
      data: { frame: f, xml: xmls.get(f.id)!, logic, pkg, assets, samples, current: currentState === f.state, primary: storyboard.primary },
      deletable: false,
      selected: selected?.type === 'node' && selected.id === f.id
    }));
    const sketched: BoardNode[] = sketch.frames.map(s => ({ id: s.id, type: 'sbSketch', position: { x: s.x, y: s.y }, data: { sketch: s, api }, selected: selected?.id === s.id }));
    const notes: BoardNode[] = sketch.notes.map(n => ({ id: n.id, type: 'sbNote', position: { x: n.x, y: n.y }, data: { id: n.id, text: n.text, api }, selected: selected?.id === n.id }));
    return [...frames, ...sketched, ...notes];
  }, [layout, storyboard, sketch, xmls, logic, pkg, assets, samples, currentState, api, selected]);

  const [nodes, setNodes, onNodesChange] = useNodesState<BoardNode>([]);
  useEffect(() => setNodes(derivedNodes), [derivedNodes, setNodes]);

  const edges: BoardEdge[] = useMemo(() => {
    const color = (o: string) => (o === 'item' ? '#7c3aed' : '#64748b');
    const fromItem: BoardEdge[] = storyboard.arrows.map((a: StoryArrow) => ({
      id: a.id,
      source: a.from,
      target: a.to,
      type: 'sbArrow',
      deletable: false,
      markerEnd: { type: MarkerType.ArrowClosed, color: color('item'), width: 18, height: 18 },
      data: { label: sketch.labels[a.id] ?? a.label, detail: a.detail, origin: 'item', edited: a.id in sketch.labels, api, active: activeArrows?.has(a.id) },
      selected: selected?.type === 'edge' && selected.id === a.id
    }));
    const drawn: BoardEdge[] = sketch.arrows.map(a => ({
      id: a.id,
      source: a.from,
      target: a.to,
      type: 'sbArrow',
      markerEnd: { type: MarkerType.ArrowClosed, color: color('sketch'), width: 18, height: 18 },
      data: { label: a.label, origin: 'sketch', edited: false, api },
      selected: selected?.type === 'edge' && selected.id === a.id
    }));
    return [...fromItem, ...drawn];
  }, [storyboard, sketch, api, activeArrows, selected]);

  // Fit once the first layout is ready.
  const fitted = useRef(false);
  useEffect(() => {
    if (!layout || fitted.current) return;
    fitted.current = true;
    requestAnimationFrame(() => void rf.fitView({ padding: 0.14, duration: 250 }));
  }, [layout, rf]);

  const addAt = useCallback(
    (kind: SketchKind | 'note', pos?: { x: number; y: number }) => {
      let p = pos;
      if (!p) {
        const r = wrapper.current?.getBoundingClientRect();
        p = rf.screenToFlowPosition({ x: (r?.left ?? 0) + (r?.width ?? 800) / 2, y: (r?.top ?? 0) + (r?.height ?? 600) / 2 });
        p = { x: p.x - 100 + Math.random() * 40, y: p.y - 80 + Math.random() * 40 };
      }
      const at = p;
      if (kind === 'note') update(s => ({ ...s, notes: [...s.notes, { id: sketchId('note'), text: '', x: at.x, y: at.y }] }));
      else {
        const [title, body] = DEFAULT_TEXT[kind];
        update(s => ({ ...s, frames: [...s.frames, { id: sketchId(kind), kind, title, body, x: at.x, y: at.y }] }));
      }
    },
    [rf, update]
  );

  const onDrop = (e: DragEvent) => {
    const kind = e.dataTransfer.getData('application/x-qe-sketch') as SketchKind | 'note';
    if (!kind) return;
    e.preventDefault();
    addAt(kind, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
  };

  const onConnect = (c: Connection) => {
    if (!c.source || !c.target || c.source === c.target) return;
    update(s => ({ ...s, arrows: [...s.arrows, { id: sketchId('arrow'), from: c.source!, to: c.target!, label: 'When …' }] }));
  };

  const counts = sketch.frames.length + sketch.notes.length + sketch.arrows.length + Object.keys(sketch.labels).length;

  return (
    <div className="qe-sb" ref={wrapper} onDragOver={e => e.preventDefault()} onDrop={onDrop} data-testid="storyboard">
      <ReactFlow<BoardNode, BoardEdge>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onNodeDragStop={(_, node, dragged) =>
          update(s => {
            const next: Sketch = { ...s, positions: { ...s.positions }, frames: [...s.frames], notes: [...s.notes] };
            for (const n of dragged.length ? dragged : [node]) {
              if (n.type === 'sbFrame') next.positions[n.id] = n.position;
              else if (n.type === 'sbSketch') next.frames = next.frames.map(f => (f.id === n.id ? { ...f, x: n.position.x, y: n.position.y } : f));
              else next.notes = next.notes.map(x => (x.id === n.id ? { ...x, x: n.position.x, y: n.position.y } : x));
            }
            return next;
          })
        }
        onNodesDelete={deleted => deleted.forEach(n => n.type !== 'sbFrame' && api.remove(n.id))}
        onEdgesDelete={deleted => deleted.forEach(e => e.data?.origin === 'sketch' && api.remove(e.id))}
        onConnect={onConnect}
        onNodeClick={(_, n) => onSelect({ type: 'node', id: n.id })}
        onEdgeClick={(_, e) => onSelect({ type: 'edge', id: e.id })}
        onPaneClick={() => onSelect(undefined)}
        deleteKeyCode={['Delete', 'Backspace']}
        minZoom={0.08}
        maxZoom={2.5}
        panOnScroll
        zoomOnDoubleClick={false}
        proOptions={{ hideAttribution: false }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.4} color="#cbd5e1" />
        <MiniMap pannable zoomable maskColor="rgba(241,245,249,0.7)" nodeColor={n => (n.type === 'sbFrame' ? '#ede9fe' : n.type === 'sbNote' ? '#fef08a' : '#e2e8f0')} ariaLabel="Minimap" />
        <Controls showInteractive={false} position="bottom-left" />
      </ReactFlow>

      <aside className="qe-sb-palette" aria-label="Sketch palette" data-testid="sb-palette">
        <div className="qe-sb-palette-title">Sketch</div>
        {PALETTE.map(p => (
          <button
            key={p.kind}
            className={`qe-sb-palette-item kind-${p.kind}`}
            draggable
            onDragStart={e => {
              e.dataTransfer.setData('application/x-qe-sketch', p.kind);
              e.dataTransfer.effectAllowed = 'copy';
            }}
            onClick={() => addAt(p.kind)}
            title={`${p.hint} — click or drag onto the board`}
            data-testid={`sb-add-${p.kind}`}
          >
            <span className="qe-sb-palette-swatch" />
            {p.label}
          </button>
        ))}
        <div className="qe-sb-palette-help">Click or drag a block onto the board. Drag from a frame's right dot to draw an arrow; double-click a label to rewrite it.</div>
      </aside>

      <div className="qe-sb-banner" role="status">
        <span>✎ Sketch — changes stay in this browser and are not saved to the item.</span>
        <button className="qe-tool-text" onClick={() => update(s => ({ ...s, positions: {} }))} data-testid="sb-autolayout">
          Auto-layout
        </button>
        <button className="qe-tool-text" onClick={() => void rf.fitView({ padding: 0.08, duration: 300 })}>
          Fit
        </button>
        <button
          className="qe-tool-text"
          disabled={!counts && !Object.keys(sketch.positions).length}
          onClick={() => {
            if (window.confirm('Remove all sketched frames, notes, arrows and label edits for this item?')) reset();
          }}
          data-testid="sb-reset"
        >
          Reset sketch
        </button>
      </div>
      {storyboard.notes.length > 0 && (
        <div className="qe-sb-notes">
          {storyboard.notes.map((n, i) => (
            <div key={i}>ⓘ {n}</div>
          ))}
        </div>
      )}
    </div>
  );
}
