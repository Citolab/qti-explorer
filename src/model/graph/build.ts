import type { AssessmentItemRef, AssessmentSection, AssessmentTest, SectionChild, StructureEntity, TestPart, VariableRef } from '../types';
import { isPool } from '../analysis/navigation';
import { itemRefsBelow, type ModelIndex } from '../index';
import { SIZES, type AssessmentGraph, type GraphEdge, type GraphNode, type ViewMode } from './types';

export interface BuildOptions {
  /** Entity ids of collapsed containers. */
  collapsed?: Set<string>;
}

const CONTAINER_MIN = { width: 200, height: 80 };

function plural(n: number, s: string) {
  return `${n} ${s}${n === 1 ? '' : 's'}`;
}

function shortPath(p: string) {
  return p.split('/').pop() ?? p;
}

function entityBadges(e: StructureEntity): string[] {
  const b: string[] = [];
  if (e.preConditions.length) b.push('pre-condition');
  if (e.branchRules.length) b.push(plural(e.branchRules.length, 'branch rule'));
  if (e.timeLimits?.maxTime) b.push(`max ${Math.round(e.timeLimits.maxTime / 60)} min`);
  if (e.itemSessionControl?.maxAttempts !== undefined) b.push(`${e.itemSessionControl.maxAttempts === 0 ? '∞' : e.itemSessionControl.maxAttempts} attempts`);
  return b;
}

export function sectionBadges(s: AssessmentSection): string[] {
  const b: string[] = [];
  if (s.selection) b.push(`select ${s.selection.select} of ${s.children.length}${s.selection.withReplacement ? ' (with replacement)' : ''}`);
  if (s.ordering?.shuffle) b.push('shuffle');
  if (!s.visible) b.push('invisible');
  if (s.fixed) b.push('fixed');
  if (s.required) b.push('required');
  if (!s.keepTogether) b.push('keep-together: false');
  if (s.includedFrom) b.push(`from ${shortPath(s.includedFrom)}`);
  return [...b, ...entityBadges(s)];
}

export function itemRefBadges(r: AssessmentItemRef): string[] {
  const b: string[] = [];
  if (r.fixed) b.push('fixed');
  if (r.required) b.push('required');
  r.categories.forEach(c => b.push(`#${c}`));
  if (r.weights.length) b.push(`weight ${r.weights.map(w => w.value).join('/')}`);
  return [...b, ...entityBadges(r)];
}

export function buildGraph(index: ModelIndex, mode: ViewMode, options: BuildOptions = {}): AssessmentGraph {
  const { pkg } = index;
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const nodeIds = new Set<string>();
  let eid = 0;
  const addNode = (n: Omit<GraphNode, 'badges' | 'flags'> & Partial<Pick<GraphNode, 'badges' | 'flags'>>) => {
    if (nodeIds.has(n.id)) return;
    nodeIds.add(n.id);
    nodes.push({ badges: [], flags: {}, ...n });
  };
  const addEdge = (e: Omit<GraphEdge, 'id' | 'flags'> & { flags?: GraphEdge['flags'] }) => edges.push({ flags: {}, ...e, id: `e${eid++}` });

  // ---- Structure containers (shared by every mode) --------------------------------------
  const addItemNode = (ref: AssessmentItemRef, parentId: string, order: number) => {
    const item = ref.item;
    addNode({
      id: ref.id,
      kind: 'item',
      parentId,
      label: item?.title || ref.identifier,
      sublabel: ref.identifier,
      ref: ref.id,
      ...SIZES.item,
      order,
      flags: { unreachable: index.unreachable.has(ref.id), error: !item },
      badges: itemRefBadges(ref)
    });
  };

  const addChildren = (children: SectionChild[], parentId: string, counter: { n: number }) => {
    for (const c of children) {
      if (c.kind === 'itemRef') addItemNode(c, parentId, ++counter.n);
      else {
        addNode({
          id: c.id,
          kind: 'section',
          parentId,
          label: c.title || c.identifier,
          sublabel: c.identifier,
          ref: c.id,
          ...CONTAINER_MIN,
          flags: { pool: isPool(c), unreachable: index.unreachable.has(c.id), collapsible: true, hidden: !c.visible },
          badges: sectionBadges(c)
        });
        addChildren(c.children, c.id, counter);
      }
    }
  };

  const addTest = (test: AssessmentTest) => {
    addNode({
      id: test.id,
      kind: 'test',
      label: test.title || test.identifier,
      sublabel: test.file,
      ref: test.id,
      ...CONTAINER_MIN,
      flags: { collapsible: false },
      badges: [plural(test.testParts.length, 'test part'), plural(index.itemOrder.get(test.id)?.length ?? 0, 'item ref')]
    });
    const counter = { n: 0 };
    for (const part of test.testParts) {
      addNode({
        id: part.id,
        kind: 'testPart',
        parentId: test.id,
        label: part.title || part.identifier,
        sublabel: part.identifier,
        ref: part.id,
        ...CONTAINER_MIN,
        flags: { nonlinear: part.navigationMode === 'nonlinear', collapsible: true, unreachable: index.unreachable.has(part.id) },
        badges: [part.navigationMode, part.submissionMode, ...entityBadges(part)]
      });
      addChildren(part.children, part.id, counter);
    }
  };
  pkg.tests.forEach(addTest);

  const showUnreferenced = mode === 'structure' || mode === 'resources';
  if (showUnreferenced && pkg.unreferencedItems.length) {
    const gid = '__unreferenced__';
    addNode({
      id: gid,
      kind: 'group',
      label: pkg.tests.length ? 'Not referenced by any test' : 'Items',
      sublabel: plural(pkg.unreferencedItems.length, 'item'),
      ref: gid,
      ...CONTAINER_MIN,
      flags: { collapsible: true }
    });
    pkg.unreferencedItems.forEach((p, i) => {
      const item = pkg.items.get(p)!;
      addNode({
        id: `unref:${p}`,
        kind: 'item',
        parentId: gid,
        label: item.title || item.identifier,
        sublabel: item.identifier,
        ref: `unref:${p}`,
        ...SIZES.item,
        order: i + 1
      });
    });
  }

  // ---- Mode-specific nodes and edges -----------------------------------------------------
  if (mode === 'structure' || mode === 'navigation') {
    for (const test of pkg.tests) {
      const nav = index.navigation.get(test.id)!;
      if (mode === 'navigation') {
        addNode({ id: nav.startId, kind: 'terminal', parentId: test.id, label: 'Start', ref: nav.startId, ...SIZES.terminal });
        addNode({ id: nav.endId, kind: 'terminal', parentId: test.id, label: 'End of test', ref: nav.endId, ...SIZES.terminal });
      }
      for (const t of nav.transitions) {
        if (mode === 'structure' && (t.kind === 'branch' || t.kind === 'skip')) continue;
        if (mode === 'structure' && (t.from === nav.startId || t.to === nav.endId)) continue;
        let to = t.to;
        if (to.startsWith('__missing__')) {
          to = `${t.to}`;
          addNode({ id: to, kind: 'terminal', parentId: test.id, label: `? ${t.rule?.target ?? 'unknown'}`, ref: to, ...SIZES.terminal, flags: { error: true } });
        }
        addEdge({
          kind: t.kind,
          source: t.from,
          target: to,
          label: mode === 'navigation' ? t.label : undefined,
          ref: `${test.id}::${t.id}`,
          flags: { inactive: t.inactive, invalid: t.invalid },
          note: t.note
        });
      }
    }
  }

  // Resources and scoring views have no navigation edges; invisible authored-order edges keep
  // the test structure laid out as a readable sequence instead of a single stacked column.
  if (mode === 'resources' || mode === 'scoring') {
    for (const test of pkg.tests) {
      const nav = index.navigation.get(test.id)!;
      for (const t of nav.transitions) {
        if (t.kind !== 'sequential' && t.kind !== 'free' && t.kind !== 'part') continue;
        if (t.from === nav.startId || t.to === nav.endId) continue;
        addEdge({ kind: t.kind, source: t.from, target: t.to, flags: { layoutOnly: true } });
      }
    }
  }

  if (mode === 'resources') {
    const userNodeId = (u: string) => u; // item ref ids, `unref:` ids and `stimulus:` ids
    for (const [path, users] of index.stimulusUsers) {
      const s = pkg.stimuli.get(path);
      const id = `stimulus:${path}`;
      addNode({
        id,
        kind: 'stimulus',
        label: s?.title || s?.identifier || shortPath(path),
        sublabel: path,
        ref: id,
        ...SIZES.stimulus,
        flags: { shared: users.length > 1, error: !s },
        badges: [users.length > 1 ? `shared by ${users.length}` : 'used once']
      });
      users.forEach(u => addEdge({ kind: 'uses-stimulus', source: userNodeId(u), target: id }));
    }
    // Stimuli not used by any item.
    for (const s of pkg.stimuli.values()) {
      const id = `stimulus:${s.file}`;
      addNode({ id, kind: 'stimulus', label: s.title || s.identifier, sublabel: s.file, ref: id, ...SIZES.stimulus, badges: ['unused'] });
    }
    for (const [path, users] of index.assetUsers) {
      const id = `asset:${path}`;
      const exists = pkg.files.has(path);
      addNode({
        id,
        kind: 'asset',
        label: shortPath(path),
        sublabel: path,
        ref: id,
        ...SIZES.asset,
        flags: { shared: users.length > 1, error: !exists },
        badges: [users.length > 1 ? `×${users.length}` : '']
      });
      users.forEach(u => {
        if (nodeIds.has(u)) addEdge({ kind: 'uses-asset', source: u, target: id });
      });
    }
  }

  if (mode === 'scoring') {
    for (const test of pkg.tests) buildScoring(index, test, addNode, addEdge, nodeIds);
  }

  return applyCollapse({ mode, nodes, edges }, options.collapsed ?? new Set());
}

function buildScoring(
  index: ModelIndex,
  test: AssessmentTest,
  addNode: (n: Omit<GraphNode, 'badges' | 'flags'> & Partial<Pick<GraphNode, 'badges' | 'flags'>>) => void,
  addEdge: (e: Omit<GraphEdge, 'id' | 'flags'> & { flags?: GraphEdge['flags'] }) => void,
  nodeIds: Set<string>
) {
  const outcomeId = (id: string) => `outcome:${test.id}:${id}`;
  const refs = index.itemRefsByIdentifier.get(test.id)!;
  const writers = new Set<string>();
  test.outcomeProcessing.forEach(r => r.writes.forEach(w => writers.add(w)));

  for (const o of test.outcomes) {
    addNode({
      id: outcomeId(o.identifier),
      kind: 'outcome',
      label: o.identifier,
      sublabel: [o.cardinality, o.baseType].filter(Boolean).join(' '),
      ref: outcomeId(o.identifier),
      ...SIZES.outcome,
      badges: [writers.has(o.identifier) ? 'computed' : 'not set by outcome processing', ...(o.normalMaximum !== undefined ? [`max ${o.normalMaximum}`] : [])]
    });
  }

  const sectionByIdentifier = new Map<string, AssessmentSection>();
  const walk = (cs: SectionChild[]) => cs.forEach(c => c.kind === 'section' && (sectionByIdentifier.set(c.identifier, c), walk(c.children)));
  test.testParts.forEach(p => walk(p.children));

  const seen = new Set<string>();
  const link = (source: string, target: string, kind: GraphEdge['kind'], label: string) => {
    const key = `${source}|${target}|${kind}|${label}`;
    if (seen.has(key) || !nodeIds.has(source) || !nodeIds.has(target) || source === target) return;
    seen.add(key);
    addEdge({ kind, source, target, label });
  };

  /** Resolves a variable reference to the graph nodes that provide it. */
  const sources = (v: VariableRef): { id: string; label: string }[] => {
    if (v.via === 'qti-variable' || v.via === 'qti-correct' || v.via === 'qti-default' || v.via === 'qti-map-response') {
      if (v.scope) {
        const ref = refs.get(v.scope);
        return ref ? [{ id: ref.id, label: v.identifier }] : [];
      }
      return test.outcomes.some(o => o.identifier === v.identifier) ? [{ id: outcomeId(v.identifier), label: v.identifier }] : [];
    }
    // Aggregates over items.
    const label = `${v.via.replace('qti-', '')}${v.identifier !== '*' ? ` ${v.identifier}` : ''}`;
    if (v.includeCategories?.length || v.excludeCategories?.length) {
      const scope: StructureEntity = v.sectionIdentifier ? (sectionByIdentifier.get(v.sectionIdentifier) ?? test) : test;
      return itemRefsBelow(scope)
        .filter(r => !v.includeCategories?.length || r.categories.some(c => v.includeCategories!.includes(c)))
        .filter(r => !v.excludeCategories?.some(c => r.categories.includes(c)))
        .map(r => ({ id: r.id, label }));
    }
    if (v.sectionIdentifier) {
      const s = sectionByIdentifier.get(v.sectionIdentifier);
      return s ? [{ id: s.id, label }] : [];
    }
    return test.testParts.map((p: TestPart) => ({ id: p.id, label }));
  };

  for (const rule of test.outcomeProcessing) {
    for (const w of rule.writes) {
      for (const r of rule.reads) {
        for (const s of sources(r)) link(s.id, outcomeId(w), s.id.startsWith('outcome:') ? 'outcome-dependency' : 'score', s.label);
      }
    }
  }

  // Branch rules and pre-conditions that read scores.
  for (const e of index.entities.values()) {
    if (index.testOf.get(e.id) !== test) continue;
    const conds = [
      ...e.branchRules.map(b => ({ c: b.condition, label: `branch → ${b.target}` })),
      ...e.preConditions.map(p => ({ c: p.condition, label: 'pre-condition' }))
    ];
    for (const { c, label } of conds) for (const v of c.variables) for (const s of sources(v)) link(s.id, e.id, 'condition-dependency', `${s.label} → ${label}`);
  }
}

/** Removes descendants of collapsed containers and reroutes their edges to the container. */
function applyCollapse(graph: AssessmentGraph, collapsed: Set<string>): AssessmentGraph {
  if (!collapsed.size) return graph;
  const byId = new Map(graph.nodes.map(n => [n.id, n]));
  const visibleAncestor = new Map<string, string>();
  const resolve = (id: string): string => {
    if (visibleAncestor.has(id)) return visibleAncestor.get(id)!;
    const n = byId.get(id);
    let result = id;
    if (n?.parentId) {
      const p = resolve(n.parentId);
      // If any ancestor is collapsed (or hidden), this node maps to the outermost collapsed one.
      const parentNode = byId.get(n.parentId)!;
      if (p !== n.parentId) result = p;
      else if (collapsed.has(parentNode.id)) result = parentNode.id;
    }
    visibleAncestor.set(id, result);
    return result;
  };
  const nodes: GraphNode[] = [];
  const hidden = new Map<string, number>();
  for (const n of graph.nodes) {
    const v = resolve(n.id);
    if (v !== n.id) {
      hidden.set(v, (hidden.get(v) ?? 0) + 1);
      continue;
    }
    nodes.push(n);
  }
  for (const n of nodes) {
    if (collapsed.has(n.id)) {
      n.flags = { ...n.flags, collapsed: true };
      n.hiddenCount = hidden.get(n.id) ?? 0;
      n.width = SIZES.collapsed.width;
      n.height = SIZES.collapsed.height;
    }
  }
  const edges: GraphEdge[] = [];
  const merged = new Map<string, GraphEdge>();
  for (const e of graph.edges) {
    const source = resolve(e.source);
    const target = resolve(e.target);
    if (source === target) continue;
    if (source === e.source && target === e.target) {
      edges.push(e);
      continue;
    }
    const key = `${source}|${target}|${e.kind}`;
    const m = merged.get(key);
    if (m) {
      m.flags.merged = (m.flags.merged ?? 1) + 1;
      continue;
    }
    const ne = { ...e, source, target, flags: { ...e.flags, merged: 1 } };
    merged.set(key, ne);
    edges.push(ne);
  }
  return { ...graph, nodes, edges };
}
