import type {
  AssessmentItemRef,
  AssessmentSection,
  AssessmentTest,
  BranchRule,
  Diagnostic,
  PreCondition,
  SectionChild,
  TestPart
} from '../types';

/**
 * Navigation analysis: derives the possible routes through a test from QTI semantics only.
 *
 * Rules implemented (QTI 3.0 ASI, test structure):
 *  - Within a linear test part, items are presented in document order.
 *  - A section with `qti-ordering shuffle="true"` or `qti-selection` is a *randomized pool*:
 *    the order (and subset) of its children is decided at delivery time, so no sequential
 *    edges are drawn between them — the pool is treated as one navigation unit.
 *  - `qti-pre-condition` (items, sections, test parts): if false, the element is skipped.
 *  - `qti-branch-rule`: evaluated in order after the element is completed; the first rule
 *    whose condition is true jumps to its target. QTI applies branch rules on items and
 *    sections only in *linear* test parts; in nonlinear parts they are reported as inactive.
 *  - Special targets EXIT_SECTION, EXIT_TESTPART and EXIT_TEST.
 *
 * Anything that cannot be resolved (unknown targets, backward jumps, ...) is reported as a
 * diagnostic and drawn as invalid — the analysis never invents a route.
 */

export type TransitionKind =
  | 'sequential' // default next step in a linear part
  | 'free' // document order in a nonlinear part (candidate may navigate freely)
  | 'branch' // conditional qti-branch-rule
  | 'skip' // route taken when a pre-condition is false
  | 'part'; // between test parts

export interface Transition {
  id: string;
  kind: TransitionKind;
  from: string;
  to: string;
  label?: string;
  rule?: BranchRule;
  /** Entity whose rule produced this transition (branch / pre-condition owner). */
  ownerId?: string;
  precondition?: PreCondition;
  /** Pre-conditions that gate entering the target via this transition. */
  gatedBy?: PreCondition[];
  /** Ids of entities whose completion this transition represents (for fall-through logic). */
  exitsFrom: string[];
  /** True when QTI says the rule has no effect here (e.g. branch rule in nonlinear part). */
  inactive?: boolean;
  /** True when the rule is invalid (unknown or backward target). */
  invalid?: boolean;
  /** Reason for inactive/invalid. */
  note?: string;
}

export interface NavigationUnit {
  id: string;
  /** itemRef or a randomized pool section. */
  entity: AssessmentItemRef | AssessmentSection;
  partId: string;
  index: number;
}

export interface NavigationModel {
  testId: string;
  startId: string;
  endId: string;
  units: NavigationUnit[];
  transitions: Transition[];
  /** Entity ids (items, sections, parts) that no route from start reaches. */
  unreachable: Set<string>;
  diagnostics: Diagnostic[];
}

export function isPool(s: AssessmentSection): boolean {
  return !!(s.ordering?.shuffle || s.selection);
}

interface Span {
  first: number; // index of first unit
  last: number; // index of last unit
}

export function analyzeNavigation(test: AssessmentTest): NavigationModel {
  const startId = `__start__:${test.id}`;
  const endId = `__end__:${test.id}`;
  const diagnostics: Diagnostic[] = [];
  const units: NavigationUnit[] = [];
  const spans = new Map<string, Span>();
  const parentOf = new Map<string, string>(); // entity id -> parent entity id
  const partOf = new Map<string, TestPart>();
  const byIdentifier = new Map<string, { id: string; partId: string; kind: string }>();
  const entities = new Map<string, TestPart | SectionChild>();
  const insidePool = new Set<string>();

  // 1. Flatten into navigation units, recording the unit span covered by every entity.
  for (const part of test.testParts) {
    entities.set(part.id, part);
    byIdentifier.set(part.identifier, { id: part.id, partId: part.id, kind: 'testPart' });
    const start = units.length;
    const walk = (children: SectionChild[], parentId: string, inPool: boolean) => {
      for (const c of children) {
        entities.set(c.id, c);
        parentOf.set(c.id, parentId);
        partOf.set(c.id, part);
        if (!byIdentifier.has(c.identifier)) byIdentifier.set(c.identifier, { id: c.id, partId: part.id, kind: c.kind });
        if (inPool) {
          insidePool.add(c.id);
          if (c.kind === 'section') walk(c.children, c.id, true);
          continue;
        }
        const first = units.length;
        if (c.kind === 'itemRef') {
          units.push({ id: c.id, entity: c, partId: part.id, index: units.length });
        } else if (isPool(c)) {
          units.push({ id: c.id, entity: c, partId: part.id, index: units.length });
          walk(c.children, c.id, true);
        } else {
          walk(c.children, c.id, false);
        }
        if (units.length > first) spans.set(c.id, { first, last: units.length - 1 });
      }
    };
    walk(part.children, part.id, false);
    if (units.length > start) spans.set(part.id, { first: start, last: units.length - 1 });
  }

  const transitions: Transition[] = [];
  let tid = 0;
  const add = (t: Omit<Transition, 'id'>) => transitions.push({ ...t, id: `t${tid++}` });

  const unitId = (i: number) => (i >= units.length ? endId : i < 0 ? startId : units[i].id);
  /** Entities that end exactly at unit index i (the unit itself, enclosing sections/part). */
  const endingAt = (i: number): string[] => {
    const out: string[] = [];
    for (const [id, s] of spans) if (s.last === i) out.push(id);
    if (units[i] && !spans.has(units[i].id)) out.push(units[i].id);
    return out;
  };
  const startingAt = (i: number): (TestPart | SectionChild)[] => {
    const out: (TestPart | SectionChild)[] = [];
    for (const [id, s] of spans) if (s.first === i) out.push(entities.get(id)!);
    if (units[i] && !spans.has(units[i].id)) out.push(units[i].entity);
    return out;
  };

  // 2. Sequential transitions between consecutive units (and across test parts).
  for (let i = -1; i < units.length; i++) {
    const fromPart = i >= 0 ? units[i].partId : undefined;
    const toPart = i + 1 < units.length ? units[i + 1].partId : undefined;
    const crossesPart = fromPart !== toPart;
    const part = toPart ? (entities.get(toPart) as TestPart) : undefined;
    const kind: TransitionKind = crossesPart ? 'part' : part?.navigationMode === 'nonlinear' ? 'free' : 'sequential';
    const entering = startingAt(i + 1);
    const gatedBy = entering.flatMap(e => e.preConditions);
    add({
      kind,
      from: unitId(i),
      to: unitId(i + 1),
      exitsFrom: i >= 0 ? endingAt(i) : [],
      gatedBy: gatedBy.length ? gatedBy : undefined,
      label: gatedBy.length ? `if ${gatedBy.map(g => g.condition.text).join(' and ')}` : undefined
    });
  }

  // 3. Pre-conditions: skip routes around gated entities.
  for (const [id, entity] of entities) {
    if (!entity.preConditions.length || insidePool.has(id)) continue;
    const span = spans.get(id);
    if (!span) continue;
    for (const pc of entity.preConditions) {
      add({
        kind: 'skip',
        from: unitId(span.first - 1),
        to: unitId(span.last + 1),
        ownerId: id,
        precondition: pc,
        exitsFrom: span.first > 0 ? endingAt(span.first - 1) : [],
        label: `skip ${entity.identifier} unless ${pc.condition.text}`
      });
    }
  }
  if (test.preConditions.length) {
    diagnostics.push({ code: 'test.pre-condition', severity: 'warning', file: test.file, message: 'Pre-conditions on qti-assessment-test are not defined by QTI and are ignored.' });
  }

  // 4. Branch rules.
  for (const [id, entity] of entities) {
    if (!entity.branchRules.length) continue;
    const part = entity.kind === 'testPart' ? entity : partOf.get(id)!;
    const span = spans.get(id);
    const fromId = entity.kind === 'testPart' ? id : id; // edges originate at the entity (container or item)
    const nonlinear = entity.kind !== 'testPart' && part.navigationMode === 'nonlinear';
    const inPool = insidePool.has(id);
    for (const rule of entity.branchRules) {
      let to: string | undefined;
      let invalid = false;
      let note: string | undefined;
      const t = rule.target;
      if (t === 'EXIT_TEST') to = endId;
      else if (t === 'EXIT_TESTPART') {
        const ps = spans.get(part.id);
        to = ps ? unitId(ps.last + 1) : endId;
      } else if (t === 'EXIT_SECTION') {
        // Exits the section that contains the element (for a section rule: its parent section).
        const parentId = entity.kind === 'testPart' ? undefined : parentOf.get(id);
        const ps = parentId ? spans.get(parentId) : undefined;
        if (!parentId || entities.get(parentId)?.kind === 'testPart' || !ps) {
          invalid = true;
          note = 'EXIT_SECTION used outside of a section';
        } else to = unitId(ps.last + 1);
      } else {
        const target = byIdentifier.get(t);
        if (!target) {
          invalid = true;
          note = `unknown target "${t}"`;
        } else {
          to = target.id;
          const ts = spans.get(target.id);
          if (entity.kind === 'testPart' && target.kind !== 'testPart') {
            invalid = true;
            note = 'test-part branch rules must target a test part or EXIT_TEST';
          } else if (entity.kind !== 'testPart' && target.partId !== part.id) {
            invalid = true;
            note = `target ${t} is in another test part`;
          } else if (span && ts && ts.first <= span.last) {
            invalid = true;
            note = `target ${t} does not follow ${entity.identifier} (QTI only allows forward branching)`;
          } else if (insidePool.has(target.id)) {
            invalid = true;
            note = `target ${t} is inside a randomized pool`;
          }
        }
      }
      const inactive = !invalid && (nonlinear || inPool);
      if (inPool && !invalid) note = 'branch rule inside a randomized pool; its position is decided at delivery time';
      if (nonlinear && !invalid) note = 'QTI applies branch rules only in linear test parts';
      add({
        kind: 'branch',
        from: fromId,
        to: to ?? `__missing__:${id}:${rule.order}`,
        rule,
        ownerId: id,
        exitsFrom: [id],
        label: rule.condition.constant === true ? `always → ${t}` : `if ${rule.condition.text} → ${t}`,
        invalid,
        inactive,
        note
      });
      if (invalid) {
        diagnostics.push({ code: 'branch-rule.invalid', severity: 'error', file: rule.source.file, entityId: id, message: `Branch rule on ${entity.identifier}: ${note}.` });
      } else if (inactive) {
        diagnostics.push({ code: nonlinear ? 'branch-rule.nonlinear' : 'branch-rule.in-pool', severity: 'warning', file: rule.source.file, entityId: id, message: `Branch rule on ${entity.identifier} has no effect: ${note}.` });
      }
    }
  }

  // Branching inside a pool-containing context is order dependent — make it visible.
  for (const [id, entity] of entities) {
    if (entity.kind === 'section' && isPool(entity) && entity.children.some(c => c.branchRules.length || c.preConditions.length)) {
      diagnostics.push({
        code: 'pool.rules',
        severity: 'warning',
        file: entity.source.file,
        entityId: id,
        message: `Section ${entity.identifier} is randomized but contains branch rules or pre-conditions; their effect depends on the delivered order.`
      });
    }
  }

  // 5. Reachability using constant-folded conditions only.
  const unreachable = computeUnreachable(transitions, entities, startId, spans, units, insidePool, parentOf);
  for (const id of unreachable) {
    const e = entities.get(id);
    if (!e || e.kind === 'testPart' && !spans.has(id)) continue;
    // Report only the outermost unreachable entity.
    const parent = parentOf.get(id);
    if (parent && unreachable.has(parent)) continue;
    diagnostics.push({
      code: 'navigation.unreachable',
      severity: 'warning',
      file: e.source.file,
      entityId: id,
      message: `${e.identifier} can never be presented: no route from the start of the test reaches it (based on constant conditions).`
    });
  }

  return { testId: test.id, startId, endId, units, transitions, unreachable, diagnostics };
}

function computeUnreachable(
  transitions: Transition[],
  entities: Map<string, TestPart | SectionChild>,
  startId: string,
  spans: Map<string, Span>,
  units: NavigationUnit[],
  insidePool: Set<string>,
  parentOf: Map<string, string>
): Set<string> {
  // Entities whose first evaluated branch rule is unconditionally true never fall through.
  const alwaysBranches = new Set<string>();
  const neverEntered = new Set<string>();
  for (const [id, e] of entities) {
    const first = e.branchRules[0];
    if (first && first.condition.constant === true) alwaysBranches.add(id);
    if (e.preConditions.some(p => p.condition.constant === false)) neverEntered.add(id);
  }
  const active = transitions.filter(t => {
    if (t.inactive || t.invalid) return false;
    if (t.kind === 'branch') {
      if (t.rule?.condition.constant === false) return false;
      // Earlier always-true rule shadows later rules.
      const owner = entities.get(t.ownerId!);
      const firstTrue = owner?.branchRules.findIndex(r => r.condition.constant === true) ?? -1;
      if (firstTrue >= 0 && t.rule && t.rule.order > firstTrue) return false;
      return true;
    }
    if (t.kind === 'skip' && t.precondition?.condition.constant === true) return false;
    if (t.exitsFrom.some(id => alwaysBranches.has(id))) return false;
    if (t.gatedBy?.some(p => p.condition.constant === false)) return false;
    return true;
  });
  const adj = new Map<string, string[]>();
  for (const t of active) {
    // Branch from a container leaves from its last unit.
    let from = t.from;
    const span = spans.get(from);
    if (t.kind === 'branch' && span && !units.some(u => u.id === from)) from = units[span.last].id;
    if (!adj.has(from)) adj.set(from, []);
    adj.get(from)!.push(t.to);
  }
  const reached = new Set<string>([startId]);
  const queue = [startId];
  while (queue.length) {
    const n = queue.shift()!;
    for (const m0 of adj.get(n) ?? []) {
      // A transition to a container enters its first unit.
      const s = spans.get(m0);
      const m = s && !units.some(u => u.id === m0) ? units[s.first].id : m0;
      if (!reached.has(m)) {
        reached.add(m);
        queue.push(m);
      }
    }
  }
  const unreachable = new Set<string>();
  for (const u of units) if (!reached.has(u.id) || neverEntered.has(u.id)) unreachable.add(u.id);
  // Containers are unreachable when all their units are; pool children follow their pool.
  for (const [id, s] of spans) {
    let all = true;
    for (let i = s.first; i <= s.last; i++) if (!unreachable.has(units[i].id)) all = false;
    if (all || neverEntered.has(id)) {
      unreachable.add(id);
      for (let i = s.first; i <= s.last; i++) unreachable.add(units[i].id);
    }
  }
  for (const id of insidePool) {
    let p = parentOf.get(id);
    while (p && insidePool.has(p)) p = parentOf.get(p);
    if (p && unreachable.has(p)) unreachable.add(id);
  }
  // Propagate to descendants of unreachable sections.
  for (const id of entities.keys()) {
    let p = parentOf.get(id);
    while (p) {
      if (unreachable.has(p)) {
        unreachable.add(id);
        break;
      }
      p = parentOf.get(p);
    }
  }
  return unreachable;
}
