import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReactFlow } from '@xyflow/react';
import { readZip, toFileMap } from '../model/package/files';
import { loadPackage } from '../model/parser/package';
import { buildIndex, ancestors, type ModelIndex } from '../model/index';
import { buildGraph } from '../model/graph/build';
import type { ItemViewMode, TestViewMode } from '../model/graph/types';
import { analyzeItem, type ItemLogic } from '../model/item/logic';
import { buildItemGraph } from '../model/item/graph';
import { buildStoryboard, type Storyboard } from '../model/item/storyboard';
import { StoryboardBoard } from '../canvas/storyboard/StoryboardBoard';
import { layoutGraph, type LayoutDirection, type PositionedGraph } from '../model/layout/elk';
import type { AssessmentPackage, Diagnostic } from '../model/types';
import { AssetResolver } from '../qti/assets';
import { Canvas, zoomToNode } from '../canvas/Canvas';
import { ExplorerContext, type DetailLevel, type SimValues } from '../canvas/context';
import { ItemPanel, fmt } from '../inspector/ItemPanel';
import { Inspector } from '../inspector/Inspector';
import { IssuesPanel } from './IssuesPanel';
import { Legend } from './Legend';
import { DEMOS, ITEM_DEMOS, Welcome } from './Welcome';
import { IconBranch, IconDirection, IconDoc, IconError, IconFit, IconLayers, IconLayout, IconSigma, IconUpload, IconWarning } from '../canvas/icons';

type Selection = { type: 'node' | 'edge'; id: string } | undefined;

const MODES: { id: TestViewMode; label: string; icon: React.ReactNode }[] = [
  { id: 'structure', label: 'Structure', icon: <IconLayers /> },
  { id: 'navigation', label: 'Navigation', icon: <IconBranch /> },
  { id: 'resources', label: 'Resources', icon: <IconDoc /> },
  { id: 'scoring', label: 'Scoring', icon: <IconSigma /> }
];

const ITEM_MODES: { id: ItemViewMode; label: string; icon: React.ReactNode }[] = [
  { id: 'item-states', label: 'States & feedback', icon: <IconBranch /> },
  { id: 'item-dataflow', label: 'Variables & data flow', icon: <IconSigma /> },
  { id: 'item-storyboard', label: 'Storyboard', icon: <IconLayout /> }
];

async function readUpload(file: File): Promise<AssessmentPackage> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (/\.xml$/i.test(file.name)) return loadPackage(file.name, toFileMap([[file.name, bytes]]));
  let files;
  try {
    files = readZip(bytes);
  } catch (e) {
    throw new Error(`${file.name} is not a readable ZIP archive (${(e as Error).message}).`);
  }
  return loadPackage(file.name, files);
}

/**
 * Demo packages are served as `.zip`. Hosts that cannot serve archives get a base64 text copy
 * (`.zip.b64.txt`, written by scripts/build-demos.mjs) as a fallback.
 */
async function fetchDemo(id: string): Promise<Uint8Array> {
  const base = `${import.meta.env.BASE_URL}demos/${id}.zip`;
  const res = await fetch(base).catch(() => undefined);
  if (res?.ok) {
    const bytes = new Uint8Array(await res.arrayBuffer());
    // A ZIP starts with "PK"; anything else (e.g. an HTML fallback page) is not the archive.
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) return bytes;
  }
  const txt = await fetch(`${base}.b64.txt`);
  if (!txt.ok) throw new Error(`Could not load demo ${id} (HTTP ${res?.status ?? txt.status}).`);
  return Uint8Array.from(atob((await txt.text()).trim()), c => c.charCodeAt(0));
}

export function App() {
  const rf = useReactFlow();
  const [pkg, setPkg] = useState<AssessmentPackage>();
  const [mode, setMode] = useState<TestViewMode>('navigation');
  // Item view: the package path of the item being explored, its view mode and simulation state.
  const [itemPath, setItemPath] = useState<string>();
  const [itemMode, setItemMode] = useState<ItemViewMode>('item-states');
  const [itemTab, setItemTab] = useState<'simulate' | 'inspect'>('simulate');
  const [sim, setSim] = useState<{ values?: SimValues; previous?: SimValues }>({});
  const [direction, setDirection] = useState<LayoutDirection>('RIGHT');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Selection>();
  const [graph, setGraph] = useState<PositionedGraph>();
  const [layoutBusy, setLayoutBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [zoomDetail, setZoomDetail] = useState<DetailLevel>('overview');
  const [detailOverride, setDetailOverride] = useState<DetailLevel | 'auto'>('auto');
  const [showIssues, setShowIssues] = useState(false);
  const [showInspector, setShowInspector] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [fitSignal, setFitSignal] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const layoutRun = useRef(0);

  const index: ModelIndex | undefined = useMemo(() => (pkg ? buildIndex(pkg) : undefined), [pkg]);
  const assets = useMemo(() => (pkg ? new AssetResolver(pkg) : undefined), [pkg]);
  useEffect(() => () => assets?.dispose(), [assets]);

  const openPackage = useCallback((p: AssessmentPackage) => {
    setPkg(p);
    // A package with just one item and no test opens straight in the item view.
    setItemPath(!p.tests.length && p.items.size === 1 ? [...p.items.keys()][0] : undefined);
    setSim({});
    setCollapsed(new Set());
    setSelected(undefined);
    setError(undefined);
    setShowIssues(p.diagnostics.some(d => d.severity === 'error'));
    setFitSignal(s => s + 1);
  }, []);

  const loadFile = useCallback(
    async (file: File) => {
      setLoading(true);
      try {
        openPackage(await readUpload(file));
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [openPackage]
  );

  const loadDemo = useCallback(
    async (id: string) => {
      setLoading(true);
      try {
        const bytes = await fetchDemo(id);
        openPackage(loadPackage(`${id}.zip`, readZip(bytes)));
        const url = new URL(window.location.href);
        url.searchParams.set('demo', id);
        window.history.replaceState(null, '', url);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [openPackage]
  );

  // ?demo=<id> deep link.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('demo');
    if (id && [...DEMOS, ...ITEM_DEMOS].some(d => d.id === id)) void loadDemo(id);
    const m = new URLSearchParams(window.location.search).get('mode');
    if (MODES.some(x => x.id === m)) setMode(m as TestViewMode);
    if (ITEM_MODES.some(x => x.id === m)) setItemMode(m as ItemViewMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const item = itemPath ? pkg?.items.get(itemPath) : undefined;
  const logic: ItemLogic | undefined = useMemo(() => {
    if (!item) return undefined;
    try {
      return analyzeItem(item);
    } catch (e) {
      setError(`Item analysis failed: ${(e as Error).message}`);
      return undefined;
    }
  }, [item]);

  const storyboard: Storyboard | undefined = useMemo(() => (logic ? buildStoryboard(logic) : undefined), [logic]);

  const openItem = useCallback((path: string) => {
    setItemPath(path);
    setSelected(undefined);
    setSim({});
    setItemTab('simulate');
    setFitSignal(s => s + 1);
  }, []);
  const closeItem = useCallback(() => {
    setItemPath(undefined);
    setSelected(undefined);
    setSim({});
    setFitSignal(s => s + 1);
  }, []);
  // The renderer reports variables several times per attempt; only a real change moves the
  // "previous" snapshot, so the last transition taken stays highlighted.
  const onSim = useCallback(
    (values: SimValues | undefined) =>
      setSim(prev => {
        if (!values) return {};
        if (prev.values && JSON.stringify(prev.values) === JSON.stringify(values)) return prev;
        return { values, previous: prev.values };
      }),
    []
  );

  // Graph generation + layout.
  useEffect(() => {
    if (!index) return;
    const run = ++layoutRun.current;
    if (logic && itemMode === 'item-storyboard') {
      // The storyboard board lays out its own frames.
      setGraph({ mode: itemMode, nodes: [], edges: [], width: 0, height: 0 });
      setLayoutBusy(false);
      return;
    }
    setLayoutBusy(true);
    const g = logic ? buildItemGraph(logic, itemMode) : buildGraph(index, mode, { collapsed });
    layoutGraph(g, direction)
      .then(p => {
        if (run === layoutRun.current) setGraph(p);
      })
      .catch(e => setError(`Layout failed: ${(e as Error).message}`))
      .finally(() => run === layoutRun.current && setLayoutBusy(false));
  }, [index, mode, collapsed, direction, logic, itemMode]);

  const toggleCollapsed = useCallback((id: string) => {
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const focusNode = useCallback(
    (id: string) => {
      const n = graph?.nodes.find(x => x.id === id);
      if (!n) return;
      setSelected({ type: 'node', id });
      zoomToNode(rf, n);
    },
    [graph, rf]
  );

  const locate = useCallback(
    (d: Diagnostic): string | undefined => {
      if (!index || !graph) return undefined;
      const ids = new Set(graph.nodes.map(n => n.id));
      if (d.entityId) {
        if (ids.has(d.entityId)) return d.entityId;
        return ancestors(index, d.entityId).find(a => ids.has(a));
      }
      if (d.file) {
        const viaItem = graph.nodes.find(n => n.kind === 'item' && ((index.entities.get(n.ref) as { resolvedPath?: string })?.resolvedPath === d.file || n.ref === `unref:${d.file}`));
        if (viaItem) return viaItem.id;
        if (ids.has(`stimulus:${d.file}`)) return `stimulus:${d.file}`;
      }
      return undefined;
    },
    [index, graph]
  );

  const allContainers = useMemo(() => (index ? [...index.entities.values()].filter(e => e.kind === 'section').map(e => e.id) : []), [index]);

  const detail: DetailLevel = detailOverride === 'auto' ? zoomDetail : detailOverride;
  const ctx = useMemo(
    () =>
      index && assets
        ? { index, assets, detail, toggleCollapsed, selectedId: selected?.id, focusNode, openItem, itemLogic: logic, sim: logic ? sim.values : undefined }
        : null,
    [index, assets, detail, toggleCollapsed, selected, focusNode, openItem, logic, sim.values]
  );

  // Transitions taken by the last simulated attempt are highlighted on the canvas.
  const activeEdges = useMemo(() => {
    const out = new Set<string>();
    if (!logic || !graph || !sim.values || !sim.previous) return out;
    for (const m of logic.machines) {
      const before = fmt(sim.previous[m.variable]);
      const after = fmt(sim.values[m.variable]);
      if (before === after) continue;
      const taken = m.transitions.filter(t => t.to === after && (t.from.includes(before) || t.from.includes('*'))).map(t => t.id);
      graph.edges.forEach(e => {
        if (e.kind === 'transition' && e.ref && taken.includes(e.ref) && (e.source === `state:${m.variable}:${before}` || e.source === `state:${m.variable}:*`)) out.add(e.id);
      });
    }
    return out;
  }, [logic, graph, sim]);

  const activeArrows = useMemo(() => {
    const out = new Set<string>();
    if (!logic || !storyboard?.primary || !sim.values || !sim.previous) return out;
    const before = fmt(sim.previous[storyboard.primary]);
    const after = fmt(sim.values[storyboard.primary]);
    if (before === after) return out;
    storyboard.arrows.forEach(a => a.from.endsWith(`=${before}`) && a.to.endsWith(`=${after}`) && out.add(a.id));
    return out;
  }, [logic, storyboard, sim]);

  const diagnostics = useMemo(() => (pkg ? (logic ? [...pkg.diagnostics.filter(d => d.file === logic.item.file), ...logic.diagnostics] : pkg.diagnostics) : []), [pkg, logic]);

  const counts = useMemo(() => {
    const c = { error: 0, warning: 0, info: 0 };
    diagnostics.forEach(d => c[d.severity]++);
    return c;
  }, [diagnostics]);

  // Global drag & drop.
  useEffect(() => {
    let depth = 0;
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    const enter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      depth++;
      setDragging(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const f = e.dataTransfer?.files?.[0];
      if (f) void loadFile(f);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [loadFile]);

  const title = pkg ? (pkg.manifest?.title ?? pkg.tests[0]?.title ?? pkg.name) : undefined;

  return (
    <div className={`qe-app ${showIssues && pkg ? 'has-issues' : ''}`}>
      <header className="qe-topbar">
        <div className="qe-brand" onClick={() => setPkg(undefined)} role="button" tabIndex={0} title="Back to start">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
            <rect x="2" y="2" width="9" height="9" rx="2.5" fill="#2563eb" />
            <rect x="13" y="13" width="9" height="9" rx="2.5" fill="#0f766e" />
            <path d="M11 6.5h3.5a2 2 0 012 2V13" stroke="#64748b" strokeWidth="1.6" fill="none" />
          </svg>
          <span>QTI Explorer</span>
        </div>
        {pkg && (
          <>
            <div className="qe-docname" title={pkg.name}>
              {item ? (
                <span className="qe-breadcrumb">
                  {(pkg.tests.length > 0 || pkg.items.size > 1) && (
                    <button className="qe-link" onClick={closeItem} data-testid="back-to-package">
                      ← {title}
                    </button>
                  )}
                  <span className="qe-docname-title" data-testid="item-title">
                    {item.title ?? item.identifier}
                  </span>
                </span>
              ) : (
                <span className="qe-docname-title">{title}</span>
              )}
              <span className="qe-docname-file">{item ? item.file : pkg.name}</span>
            </div>
            {item && (
              <nav className="qe-modes" role="tablist" aria-label="Item view mode">
                {ITEM_MODES.map(m => (
                  <button
                    key={m.id}
                    role="tab"
                    aria-selected={itemMode === m.id}
                    className={`qe-mode ${itemMode === m.id ? 'is-active' : ''}`}
                    onClick={() => {
                      setItemMode(m.id);
                      setSelected(undefined);
                      setFitSignal(s => s + 1);
                    }}
                    data-testid={`mode-${m.id}`}
                  >
                    {m.icon}
                    {m.label}
                  </button>
                ))}
              </nav>
            )}
            <nav className="qe-modes" role="tablist" aria-label="Visualization mode" hidden={!!item}>
              {MODES.map(m => (
                <button
                  key={m.id}
                  role="tab"
                  aria-selected={mode === m.id}
                  className={`qe-mode ${mode === m.id ? 'is-active' : ''}`}
                  onClick={() => {
                    setMode(m.id);
                    setSelected(undefined);
                    setFitSignal(s => s + 1);
                  }}
                  data-testid={`mode-${m.id}`}
                >
                  {m.icon}
                  {m.label}
                </button>
              ))}
            </nav>
          </>
        )}
        <div className="qe-topbar-right">
          {pkg && (
            <button className={`qe-issues-btn ${counts.error ? 'has-errors' : counts.warning ? 'has-warnings' : ''}`} onClick={() => setShowIssues(s => !s)} data-testid="issues-toggle" aria-pressed={showIssues}>
              {counts.error > 0 && (
                <span className="sev-error">
                  <IconError /> {counts.error}
                </span>
              )}
              <span className="sev-warning">
                <IconWarning /> {counts.warning}
              </span>
              Issues
            </button>
          )}
          <button className="qe-btn qe-btn-primary" onClick={() => fileInput.current?.click()} data-testid="open-package">
            <IconUpload /> Open package
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".zip,.xml,application/zip"
            hidden
            data-testid="file-input"
            onChange={e => {
              const f = e.target.files?.[0];
              if (f) void loadFile(f);
              e.target.value = '';
            }}
          />
        </div>
      </header>

      <main className="qe-main">
        {!pkg && <Welcome onOpenFile={() => fileInput.current?.click()} onDemo={loadDemo} loading={loading} />}
        {pkg && ctx && (
          <div className="qe-workspace">
            <div className="qe-canvas" data-testid="canvas" data-mode={item ? itemMode : mode} data-detail={detail}>
              <ExplorerContext.Provider value={ctx}>
                {graph && item && logic && storyboard && itemMode === 'item-storyboard' ? (
                  <StoryboardBoard
                    storyboard={storyboard}
                    logic={logic}
                    pkg={pkg}
                    assets={assets!}
                    sim={sim.values}
                    activeArrows={activeArrows}
                    sketchKey={`qe-sketch:${pkg.name}:${item.file}`}
                    selected={selected}
                    onSelect={s => {
                      setSelected(s);
                      if (s) setItemTab('inspect');
                    }}
                  />
                ) : graph && (
                  <Canvas
                    graph={graph}
                    vertical={direction === 'DOWN'}
                    selected={selected}
                    onSelect={s => {
                      setSelected(s);
                      if (item && s) setItemTab('inspect');
                    }}
                    onDetailChange={setZoomDetail}
                    fitSignal={fitSignal}
                    activeEdges={activeEdges}
                  />
                )}
              </ExplorerContext.Provider>
              <div className="qe-floating-toolbar" role="toolbar" aria-label="Canvas tools" hidden={!!item && itemMode === 'item-storyboard'}>
                <button className="qe-tool" onClick={() => void rf.fitView({ padding: 0.08, duration: 300 })} title="Fit to view" aria-label="Fit to view" data-testid="fit-view">
                  <IconFit />
                </button>
                <button className="qe-tool" onClick={() => setDirection(d => (d === 'RIGHT' ? 'DOWN' : 'RIGHT'))} title="Toggle layout direction" aria-label="Toggle layout direction">
                  <IconDirection down={direction === 'DOWN'} />
                </button>
                <button
                  className="qe-tool"
                  onClick={() => {
                    setCollapsed(new Set(collapsed));
                    setFitSignal(s => s + 1);
                  }}
                  title="Re-run automatic layout"
                  aria-label="Automatic layout"
                  data-testid="relayout"
                >
                  <IconLayout />
                </button>
                {!item && (
                  <>
                    <span className="qe-tool-sep" />
                    <button className="qe-tool-text" onClick={() => setCollapsed(new Set(allContainers))} data-testid="collapse-all">
                      Collapse all
                    </button>
                    <button className="qe-tool-text" onClick={() => setCollapsed(new Set())} data-testid="expand-all">
                      Expand all
                    </button>
                  </>
                )}
                <span className="qe-tool-sep" />
                <label className="qe-detail-select" hidden={!!item}>
                  <span>Detail</span>
                  <select value={detailOverride} onChange={e => setDetailOverride(e.target.value as DetailLevel | 'auto')} data-testid="detail-select">
                    <option value="auto">Auto ({zoomDetail})</option>
                    <option value="overview">Overview</option>
                    <option value="thumbnail">Thumbnails</option>
                    <option value="full">Full previews</option>
                  </select>
                </label>
              </div>
              {!(item && itemMode === 'item-storyboard') && <Legend mode={item ? itemMode : mode} />}
              {layoutBusy && <div className="qe-busy">Laying out…</div>}
            </div>
            {showInspector && graph && item && logic ? (
              <ItemPanel
                storyboard={itemMode === 'item-storyboard' ? storyboard : undefined}
                item={item}
                pkg={pkg}
                logic={logic}
                graph={graph}
                assets={assets!}
                selected={selected}
                onSelect={s => (s?.type === 'node' ? focusNode(s.id) : setSelected(s))}
                tab={itemTab}
                onTab={setItemTab}
                onSim={onSim}
                sim={sim.values}
                onClose={() => setShowInspector(false)}
              />
            ) : showInspector && graph ? (
              <Inspector
                onOpenItem={openItem} index={index!} graph={graph} assets={assets!} selected={selected} onSelect={s => (s?.type === 'node' ? focusNode(s.id) : setSelected(s))} onClose={() => setShowInspector(false)} />
            ) : (
              <button className="qe-inspector-open" onClick={() => setShowInspector(true)}>
                Inspector
              </button>
            )}
          </div>
        )}
        {pkg && showIssues && (
          <IssuesPanel
            diagnostics={diagnostics}
            canLocate={d => !!locate(d)}
            onPick={d => {
              const id = locate(d);
              if (id) focusNode(id);
            }}
            onClose={() => setShowIssues(false)}
          />
        )}
      </main>

      {dragging && (
        <div className="qe-drop-overlay" data-testid="drop-overlay">
          <div>
            <IconUpload width={28} height={28} />
            <strong>Drop the QTI 3 package to explore it</strong>
            <span>It stays in your browser.</span>
          </div>
        </div>
      )}
      {loading && <div className="qe-toast">Reading package…</div>}
      {error && (
        <div className="qe-toast is-error" role="alert">
          <IconError /> {error}
          <button className="qe-link" onClick={() => setError(undefined)}>
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
