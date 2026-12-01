import type { AssessmentGraph, GraphEdge, GraphNode, ItemViewMode } from '../graph/types';
import { SIZES } from '../graph/types';
import type { FeedbackElement, ItemLogic, TemplateElement } from './logic';

/**
 * Builds the renderer-agnostic graph for the item-level views:
 *  - item-states:   outcome/template state machines, the feedback each state shows and the
 *                   interactions that feedback reveals
 *  - item-dataflow: template variables → responses → outcomes, with value, condition and
 *                   correct-response dependencies
 */
export function buildItemGraph(logic: ItemLogic, mode: ItemViewMode): AssessmentGraph {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const ids = new Set<string>();
  let eid = 0;
  const addNode = (n: Omit<GraphNode, 'badges' | 'flags'> & Partial<Pick<GraphNode, 'badges' | 'flags'>>) => {
    if (ids.has(n.id)) return;
    ids.add(n.id);
    nodes.push({ badges: [], flags: {}, ...n });
  };
  const addEdge = (e: Omit<GraphEdge, 'id' | 'flags'> & { flags?: GraphEdge['flags'] }) => {
    if (!ids.has(e.source) || !ids.has(e.target)) return;
    edges.push({ flags: {}, ...e, id: `e${eid++}` });
  };
  const container = (id: string, label: string, sublabel: string, badges: string[] = []) =>
    addNode({ id, kind: 'machine', label, sublabel, ref: id, width: 240, height: 80, badges, flags: { collapsible: false } });

  const variableNode = (identifier: string, parentId?: string) => {
    const v = logic.variables.find(x => x.identifier === identifier);
    const interaction = logic.interactions.find(i => i.responseIdentifier === identifier);
    const printed = logic.printed.some(p => p.identifier === identifier);
    addNode({
      id: `var:${identifier}`,
      kind: 'variable',
      parentId,
      label: identifier,
      sublabel: v ? `${v.kind}${(v as { builtin?: boolean }).builtin ? ' (built-in)' : ''} · ${v.cardinality} ${v.baseType ?? ''}`.trim() : 'undeclared',
      ref: `var:${identifier}`,
      ...SIZES.variable,
      badges: [interaction ? `${interaction.type} interaction` : '', interaction?.insideOf.length ? 'conditional' : '', printed ? 'printed' : ''].filter(Boolean),
      flags: { error: !v }
    });
  };

  const feedbackNode = (f: FeedbackElement | TemplateElement, parentId: string) => {
    const isFb = 'outcomeIdentifier' in f;
    addNode({
      id: f.id,
      kind: 'feedback',
      parentId,
      label: `${isFb ? `${f.kind} feedback` : f.kind} · ${f.identifier}`,
      sublabel: isFb ? (f as FeedbackElement).location : `template ${(f as TemplateElement).templateIdentifier}`,
      ref: f.id,
      ...SIZES.feedback,
      badges: [f.showHide === 'hide' ? 'show-hide: hide' : '', ...(isFb ? (f as FeedbackElement).interactions.map(i => `contains ${i}`) : [])].filter(Boolean)
    });
  };

  if (mode === 'item-states') {
    const keyOf = (f: FeedbackElement | TemplateElement) => ('outcomeIdentifier' in f ? f.outcomeIdentifier : f.templateIdentifier);
    const content: (FeedbackElement | TemplateElement)[] = [...logic.feedback, ...logic.templateElements];
    const machineVars = new Set(logic.machines.map(m => m.variable));

    for (const m of logic.machines) {
      const cid = `machine:${m.variable}`;
      container(cid, m.variable, `${m.declaration.kind} · ${m.declaration.baseType}`, [`${m.states.length} states`, `${m.transitions.length} transitions`]);
      if (m.transitions.some(t => t.from.includes('*'))) {
        addNode({ id: `state:${m.variable}:*`, kind: 'state', parentId: cid, label: 'any state', ref: `state:${m.variable}:*`, ...SIZES.state, flags: { any: true } });
      }
      for (const s of m.states) {
        addNode({ id: s.id, kind: 'state', parentId: cid, label: s.value, sublabel: s.initial ? 'initial' : undefined, ref: s.id, ...SIZES.state, flags: { initial: s.initial } });
      }
      for (const t of m.transitions) {
        for (const f of t.from) {
          const label = t.viaVariable && !t.to.startsWith('value of') ? `${t.viaVariable} = ${t.to}` : t.guard;
          addEdge({ kind: 'transition', source: `state:${m.variable}:${f}`, target: `state:${m.variable}:${t.to}`, label, ref: t.id });
        }
      }
      for (const f of content.filter(c => keyOf(c) === m.variable)) {
        feedbackNode(f, cid);
        addEdge({ kind: f.showHide === 'hide' ? 'hides' : 'shows', source: `state:${m.variable}:${f.identifier}`, target: f.id, ref: f.id });
      }
    }

    // Content keyed on variables that are not single-valued states (e.g. multiple cardinality).
    const otherKeys = [...new Set(content.map(keyOf))].filter(k => !machineVars.has(k));
    for (const key of otherKeys) {
      const v = logic.variables.find(x => x.identifier === key);
      const cid = `machine:${key}`;
      container(cid, key, v ? `${v.kind} · ${v.cardinality} ${v.baseType ?? ''}` : 'undeclared', [v?.cardinality === 'single' ? 'equals' : 'contains']);
      variableNode(key, cid);
      for (const f of content.filter(c => keyOf(c) === key)) {
        feedbackNode(f, cid);
        addEdge({
          kind: f.showHide === 'hide' ? 'hides' : 'shows',
          source: `var:${key}`,
          target: f.id,
          label: `${v?.cardinality === 'single' ? '=' : '∋'} ${f.identifier}`,
          ref: f.id
        });
      }
    }

    // Interactions; those inside feedback are revealed by it.
    if (logic.interactions.length) {
      container('group:interactions', 'Interactions', 'response variables', [`${logic.interactions.length}`]);
      for (const i of logic.interactions) {
        variableNode(i.responseIdentifier, 'group:interactions');
        for (const fid of i.insideOf) addEdge({ kind: 'reveals', source: fid, target: `var:${i.responseIdentifier}`, label: 'reveals' });
      }
    }
  }

  if (mode === 'item-dataflow') {
    const groups: [string, string, (v: ItemLogic['variables'][number]) => boolean][] = [
      ['group:template', 'Template variables', v => v.kind === 'template'],
      ['group:response', 'Responses', v => v.kind === 'response'],
      ['group:context', 'Context', v => v.kind === 'context'],
      ['group:outcome', 'Outcomes', v => v.kind === 'outcome']
    ];
    for (const [gid, label, pred] of groups) {
      const vars = logic.variables.filter(pred);
      if (!vars.length) continue;
      const badges = gid === 'group:template' && logic.constraints.length ? [`${logic.constraints.length} constraint${logic.constraints.length > 1 ? 's' : ''}`] : [];
      container(gid, label, `${vars.length} variable${vars.length > 1 ? 's' : ''}`, badges);
      vars.forEach(v => variableNode(v.identifier, gid));
    }
    const valuePairs = new Set(logic.flows.filter(f => f.role !== 'condition').map(f => `${f.from}|${f.to}`));
    for (const f of logic.flows) {
      if (f.role === 'condition' && valuePairs.has(`${f.from}|${f.to}`)) continue;
      addEdge({
        kind: f.role === 'correct' ? 'correct-response' : f.role === 'condition' ? 'flow-condition' : 'flow',
        source: `var:${f.from}`,
        target: `var:${f.to}`,
        label: f.role === 'correct' ? 'correct response' : undefined,
        ref: f.id
      });
    }
  }

  return { mode, nodes, edges };
}
