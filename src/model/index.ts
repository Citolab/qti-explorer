import type { AssessmentItemRef, AssessmentPackage, AssessmentSection, AssessmentTest, SectionChild, StructureEntity, TestPart } from './types';
import { analyzeNavigation, type NavigationModel, type Transition } from './analysis/navigation';

/** Lookup tables over a loaded package, shared by graph generation and the inspector. */
export interface ModelIndex {
  pkg: AssessmentPackage;
  entities: Map<string, StructureEntity>;
  parentOf: Map<string, string>;
  testOf: Map<string, AssessmentTest>;
  navigation: Map<string, NavigationModel>;
  transitions: Map<string, Transition>;
  /** Item ref identifiers per test → item ref. */
  itemRefsByIdentifier: Map<string, Map<string, AssessmentItemRef>>;
  /** Item refs in authored order per test. */
  itemOrder: Map<string, AssessmentItemRef[]>;
  /** Stimulus path → item ref ids that use it (plus unreferenced item paths). */
  stimulusUsers: Map<string, string[]>;
  assetUsers: Map<string, string[]>;
  unreachable: Set<string>;
}

export function buildIndex(pkg: AssessmentPackage): ModelIndex {
  const entities = new Map<string, StructureEntity>();
  const parentOf = new Map<string, string>();
  const testOf = new Map<string, AssessmentTest>();
  const navigation = new Map<string, NavigationModel>();
  const transitions = new Map<string, Transition>();
  const itemRefsByIdentifier = new Map<string, Map<string, AssessmentItemRef>>();
  const itemOrder = new Map<string, AssessmentItemRef[]>();
  const stimulusUsers = new Map<string, string[]>();
  const assetUsers = new Map<string, string[]>();
  const unreachable = new Set<string>();

  const push = (m: Map<string, string[]>, k: string, v: string) => {
    if (!m.has(k)) m.set(k, []);
    if (!m.get(k)!.includes(v)) m.get(k)!.push(v);
  };

  for (const test of pkg.tests) {
    entities.set(test.id, test);
    testOf.set(test.id, test);
    const refs = new Map<string, AssessmentItemRef>();
    const order: AssessmentItemRef[] = [];
    const walk = (children: SectionChild[], parent: string) => {
      for (const c of children) {
        entities.set(c.id, c);
        parentOf.set(c.id, parent);
        testOf.set(c.id, test);
        if (c.kind === 'itemRef') {
          if (!refs.has(c.identifier)) refs.set(c.identifier, c);
          order.push(c);
          if (c.item) {
            c.item.stimulusRefs.forEach(s => push(stimulusUsers, s.resolvedPath, c.id));
            c.item.assets.forEach(a => push(assetUsers, a, c.id));
          }
        } else walk(c.children, c.id);
      }
    };
    for (const part of test.testParts) {
      entities.set(part.id, part);
      parentOf.set(part.id, test.id);
      testOf.set(part.id, test);
      walk(part.children, part.id);
    }
    itemRefsByIdentifier.set(test.id, refs);
    itemOrder.set(test.id, order);
    const nav = analyzeNavigation(test);
    navigation.set(test.id, nav);
    nav.transitions.forEach(t => transitions.set(`${test.id}::${t.id}`, t));
    nav.unreachable.forEach(id => unreachable.add(id));
  }
  for (const path of pkg.unreferencedItems) {
    const item = pkg.items.get(path)!;
    item.stimulusRefs.forEach(s => push(stimulusUsers, s.resolvedPath, `unref:${path}`));
    item.assets.forEach(a => push(assetUsers, a, `unref:${path}`));
  }
  for (const s of pkg.stimuli.values()) s.assets.forEach(a => push(assetUsers, a, `stimulus:${s.file}`));

  return { pkg, entities, parentOf, testOf, navigation, transitions, itemRefsByIdentifier, itemOrder, stimulusUsers, assetUsers, unreachable };
}

export function isContainer(e: StructureEntity): e is AssessmentTest | TestPart | AssessmentSection {
  return e.kind !== 'itemRef';
}

/** Ancestor chain (closest first) of an entity id. */
export function ancestors(index: ModelIndex, id: string): string[] {
  const out: string[] = [];
  let p = index.parentOf.get(id);
  while (p) {
    out.push(p);
    p = index.parentOf.get(p);
  }
  return out;
}

/** All item refs below a container entity. */
export function itemRefsBelow(e: StructureEntity): AssessmentItemRef[] {
  if (e.kind === 'itemRef') return [e];
  const kids: SectionChild[] = e.kind === 'test' ? e.testParts.flatMap(p => p.children) : e.children;
  return kids.flatMap(itemRefsBelow);
}
