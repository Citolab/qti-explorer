import type {
  AssessmentItem,
  AssessmentItemRef,
  AssessmentSection,
  AssessmentTest,
  BranchRule,
  Diagnostic,
  EntityBase,
  ItemSessionControl,
  PackageFile,
  PreCondition,
  SectionChild,
  TestPart,
  TimeLimits
} from '../types';
import { fileText, findFile, resolveHref } from '../package/files';
import { parseExpression, parseRules } from './expressions';
import { parseDeclaration } from './item';
import { attr, boolAttr, child, children, isQti3Namespace, numAttr, parseXml, rootNamespace, serialize, textOf } from './xml';

/** Elements the test parser interprets; anything else is reported as unrecognized. */
const KNOWN: Record<string, Set<string>> = {
  'qti-assessment-test': new Set([
    'qti-context-declaration',
    'qti-outcome-declaration',
    'qti-time-limits',
    'qti-stylesheet',
    'qti-rubric-block',
    'qti-test-part',
    'qti-outcome-processing',
    'qti-test-feedback'
  ]),
  'qti-test-part': new Set([
    'qti-pre-condition',
    'qti-branch-rule',
    'qti-item-session-control',
    'qti-time-limits',
    'qti-rubric-block',
    'qti-assessment-section',
    'qti-assessment-section-ref',
    'qti-test-feedback'
  ]),
  'qti-assessment-section': new Set([
    'qti-pre-condition',
    'qti-branch-rule',
    'qti-item-session-control',
    'qti-time-limits',
    'qti-selection',
    'qti-ordering',
    'qti-rubric-block',
    'qti-assessment-section',
    'qti-assessment-section-ref',
    'qti-assessment-item-ref'
  ]),
  'qti-assessment-item-ref': new Set([
    'qti-pre-condition',
    'qti-branch-rule',
    'qti-item-session-control',
    'qti-time-limits',
    'qti-variable-mapping',
    'qti-weight',
    'qti-template-default'
  ])
};

/** Interpreted elsewhere or shown only in the inspector — known, but not part of navigation. */
const NOTED: Record<string, string> = {
  'qti-variable-mapping': 'variable mappings are shown in the inspector but not applied to scoring dependencies',
  'qti-template-default': 'template defaults are shown in the inspector but not evaluated'
};

export interface TestParseContext {
  files: Map<string, PackageFile>;
  items: Map<string, AssessmentItem>;
  diagnostics: Diagnostic[];
  /** Ensures stable, unique ids even if identifiers repeat. */
  usedIds: Set<string>;
}

function uniqueId(ctx: TestParseContext, base: string): string {
  let id = base;
  let n = 2;
  while (ctx.usedIds.has(id)) id = `${base}~${n++}`;
  ctx.usedIds.add(id);
  return id;
}

function sessionControl(el: Element | undefined): ItemSessionControl | undefined {
  if (!el) return undefined;
  const b = (n: string) => (el.hasAttribute(n) ? boolAttr(el, n, false) : undefined);
  return {
    maxAttempts: numAttr(el, 'max-attempts'),
    showFeedback: b('show-feedback'),
    allowReview: b('allow-review'),
    showSolution: b('show-solution'),
    allowComment: b('allow-comment'),
    allowSkipping: b('allow-skipping'),
    validateResponses: b('validate-responses')
  };
}

function timeLimits(el: Element | undefined): TimeLimits | undefined {
  if (!el) return undefined;
  return {
    minTime: numAttr(el, 'min-time'),
    maxTime: numAttr(el, 'max-time'),
    allowLateSubmission: el.hasAttribute('allow-late-submission') ? boolAttr(el, 'allow-late-submission', false) : undefined
  };
}

function shallowXml(el: Element): string {
  // For containers, keep the opening tag and the non-structural children readable.
  const clone = el.cloneNode(true) as Element;
  for (const c of Array.from(clone.children)) {
    if (['qti-assessment-section', 'qti-assessment-item-ref', 'qti-test-part', 'qti-assessment-section-ref'].includes(c.localName)) {
      clone.replaceChild(clone.ownerDocument.createComment(` ${c.localName} identifier="${c.getAttribute('identifier')}" … `), c);
    }
  }
  return serialize(clone);
}

function base(el: Element, file: string, ctx: TestParseContext, idPrefix: string): EntityBase {
  const identifier = attr(el, 'identifier') ?? '(no identifier)';
  if (!el.hasAttribute('identifier')) {
    ctx.diagnostics.push({ code: 'structure.missing-identifier', severity: 'error', file, message: `<${el.localName}> without identifier in ${file}.` });
  }
  const id = uniqueId(ctx, `${idPrefix}${identifier}`);
  const preConditions: PreCondition[] = children(el, 'qti-pre-condition').map(pc => ({
    condition: parseExpression(children(pc)[0]),
    source: { file, element: pc.localName, xml: serialize(pc) }
  }));
  const branchRules: BranchRule[] = children(el, 'qti-branch-rule').map((br, order) => ({
    target: attr(br, 'target') ?? '',
    condition: parseExpression(children(br)[0]),
    order,
    source: { file, element: br.localName, xml: serialize(br) }
  }));
  const known = KNOWN[el.localName];
  const unrecognized = known ? children(el).filter(c => !known.has(c.localName)).map(c => c.localName) : [];
  for (const u of new Set(unrecognized)) {
    ctx.diagnostics.push({
      code: 'structure.unrecognized-element',
      severity: 'warning',
      file,
      entityId: id,
      message: `<${u}> inside <${el.localName} identifier="${identifier}"> is not recognized and is not interpreted.`
    });
  }
  for (const c of children(el)) {
    if (NOTED[c.localName]) {
      ctx.diagnostics.push({
        code: `unsupported.${c.localName.replace('qti-', '')}`,
        severity: 'info',
        file,
        entityId: id,
        message: `${identifier}: ${NOTED[c.localName]}.`
      });
    }
  }
  for (const r of [...preConditions.map(p => p.condition), ...branchRules.map(b => b.condition)]) {
    if (r.unsupported.length) {
      ctx.diagnostics.push({
        code: 'expression.unsupported-operator',
        severity: 'warning',
        file,
        entityId: id,
        message: `${identifier}: expression uses ${r.unsupported.map(u => `<${u}>`).join(', ')} which is shown verbatim, not interpreted.`
      });
    }
  }
  return {
    id,
    identifier,
    title: attr(el, 'title'),
    source: { file, element: el.localName, xml: shallowXml(el) },
    preConditions,
    branchRules,
    itemSessionControl: sessionControl(child(el, 'qti-item-session-control')),
    timeLimits: timeLimits(child(el, 'qti-time-limits')),
    unrecognized
  };
}

function parseItemRef(el: Element, file: string, ctx: TestParseContext, prefix: string): AssessmentItemRef {
  const b = base(el, file, ctx, prefix);
  const href = attr(el, 'href') ?? '';
  const resolvedPath = resolveHref(file, href);
  const fileEntry = href ? findFile(ctx.files, resolvedPath) : undefined;
  if (!href) {
    ctx.diagnostics.push({ code: 'item-ref.missing-href', severity: 'error', file, entityId: b.id, message: `Item ref ${b.identifier} has no href.` });
  } else if (!fileEntry) {
    ctx.diagnostics.push({
      code: 'item-ref.missing-file',
      severity: 'error',
      file,
      entityId: b.id,
      message: `Item ref ${b.identifier} points to ${resolvedPath}, which is not in the package.`
    });
  }
  const categories = (attr(el, 'category') ?? '').split(/\s+/).filter(Boolean);
  return {
    ...b,
    kind: 'itemRef',
    href,
    resolvedPath: fileEntry?.path ?? resolvedPath,
    categories,
    required: boolAttr(el, 'required', false),
    fixed: boolAttr(el, 'fixed', false),
    weights: children(el, 'qti-weight').map(w => ({ identifier: attr(w, 'identifier') ?? '?', value: numAttr(w, 'value') ?? 1 })),
    item: fileEntry ? ctx.items.get(fileEntry.path) : undefined
  };
}

function parseChildren(parent: Element, file: string, ctx: TestParseContext, prefix: string, depth: number): SectionChild[] {
  const out: SectionChild[] = [];
  for (const c of children(parent)) {
    if (c.localName === 'qti-assessment-section') out.push(parseSection(c, file, ctx, prefix, depth));
    else if (c.localName === 'qti-assessment-item-ref') out.push(parseItemRef(c, file, ctx, prefix));
    else if (c.localName === 'qti-assessment-section-ref') {
      const included = includeSectionRef(c, file, ctx, prefix, depth);
      if (included) out.push(included);
    }
  }
  return out;
}

function includeSectionRef(el: Element, file: string, ctx: TestParseContext, prefix: string, depth: number): AssessmentSection | undefined {
  const href = attr(el, 'href') ?? '';
  const identifier = attr(el, 'identifier') ?? '?';
  const path = resolveHref(file, href);
  const entry = findFile(ctx.files, path);
  if (!entry) {
    ctx.diagnostics.push({
      code: 'section-ref.missing-file',
      severity: 'error',
      file,
      message: `Section ref ${identifier} points to ${path}, which is not in the package.`
    });
    return undefined;
  }
  if (depth > 20) {
    ctx.diagnostics.push({ code: 'section-ref.cycle', severity: 'error', file, message: `Section ref ${identifier} nests too deeply (cycle?).` });
    return undefined;
  }
  try {
    const doc = parseXml(fileText(entry), entry.path);
    const root = doc.documentElement;
    if (root.localName !== 'qti-assessment-section') {
      ctx.diagnostics.push({ code: 'section-ref.root', severity: 'error', file: entry.path, message: `${entry.path} is not a <qti-assessment-section>.` });
      return undefined;
    }
    const section = parseSection(root, entry.path, ctx, prefix, depth + 1);
    section.includedFrom = entry.path;
    if (section.identifier !== identifier) {
      ctx.diagnostics.push({
        code: 'section-ref.identifier-mismatch',
        severity: 'warning',
        file,
        entityId: section.id,
        message: `Section ref identifier "${identifier}" differs from included section identifier "${section.identifier}".`
      });
    }
    return section;
  } catch (e) {
    ctx.diagnostics.push({ code: 'xml.parse', severity: 'error', file: entry.path, message: (e as Error).message });
    return undefined;
  }
}

function parseSection(el: Element, file: string, ctx: TestParseContext, prefix: string, depth: number): AssessmentSection {
  const b = base(el, file, ctx, prefix);
  const sel = child(el, 'qti-selection');
  const ord = child(el, 'qti-ordering');
  const section: AssessmentSection = {
    ...b,
    kind: 'section',
    visible: boolAttr(el, 'visible', true),
    fixed: boolAttr(el, 'fixed', false),
    required: boolAttr(el, 'required', false),
    keepTogether: boolAttr(el, 'keep-together', true),
    selection: sel ? { select: numAttr(sel, 'select') ?? 0, withReplacement: boolAttr(sel, 'with-replacement', false) } : undefined,
    ordering: ord ? { shuffle: boolAttr(ord, 'shuffle', false) } : undefined,
    children: parseChildren(el, file, ctx, prefix, depth),
    rubricBlocks: children(el, 'qti-rubric-block').map(r => ({ view: attr(r, 'view') ?? '', text: textOf(r, 300) }))
  };
  if (section.selection) {
    const n = section.children.length;
    if (section.selection.select > n && !section.selection.withReplacement) {
      ctx.diagnostics.push({
        code: 'selection.too-many',
        severity: 'error',
        file,
        entityId: section.id,
        message: `Section ${section.identifier} selects ${section.selection.select} of only ${n} children without replacement.`
      });
    }
    if (section.selection.withReplacement) {
      ctx.diagnostics.push({
        code: 'selection.with-replacement',
        severity: 'info',
        file,
        entityId: section.id,
        message: `Section ${section.identifier} selects with replacement; the same child may be presented more than once. Instances are not expanded in the graph.`
      });
    }
  }
  return section;
}

export function parseTest(xml: string, file: string, ctx: TestParseContext): AssessmentTest {
  const doc = parseXml(xml, file);
  const root = doc.documentElement;
  if (root.localName === 'assessmentTest') {
    throw new Error(`${file} is a QTI 2.x test (<assessmentTest>). Only QTI 3 is supported.`);
  }
  if (root.localName !== 'qti-assessment-test') {
    throw new Error(`${file}: expected <qti-assessment-test> but found <${root.localName}>.`);
  }
  const ns = rootNamespace(doc);
  if (ns && !isQti3Namespace(ns)) {
    ctx.diagnostics.push({ code: 'test.namespace', severity: 'warning', file, message: `${file}: unexpected namespace ${ns}` });
  }
  const prefix = `${file}#`;
  const b = base(root, file, ctx, prefix);
  const testParts: TestPart[] = children(root, 'qti-test-part').map(tp => {
    const pb = base(tp, file, ctx, prefix);
    const navigationMode = attr(tp, 'navigation-mode') === 'nonlinear' ? 'nonlinear' : 'linear';
    if (!tp.hasAttribute('navigation-mode')) {
      ctx.diagnostics.push({ code: 'test-part.navigation-mode', severity: 'warning', file, entityId: pb.id, message: `Test part ${pb.identifier} has no navigation-mode; assuming linear.` });
    }
    return {
      ...pb,
      kind: 'testPart',
      navigationMode,
      submissionMode: attr(tp, 'submission-mode') === 'simultaneous' ? 'simultaneous' : 'individual',
      children: parseChildren(tp, file, ctx, prefix, 0)
    };
  });
  const op = child(root, 'qti-outcome-processing');
  const outcomeProcessing = parseRules(op);
  for (const r of outcomeProcessing) {
    if (r.kind === 'unsupported') {
      ctx.diagnostics.push({ code: 'outcome-processing.unsupported-rule', severity: 'warning', file, message: `Outcome processing rule ${r.summary}.` });
    }
  }
  return {
    ...b,
    kind: 'test',
    file,
    testParts,
    outcomes: children(root, 'qti-outcome-declaration').map(d => parseDeclaration(d, 'outcome')),
    outcomeProcessing,
    testFeedback: children(root, 'qti-test-feedback').map(f => ({
      identifier: attr(f, 'identifier') ?? '?',
      outcomeIdentifier: attr(f, 'outcome-identifier') ?? '?',
      access: attr(f, 'access') ?? 'atEnd',
      showHide: attr(f, 'show-hide') ?? 'show'
    }))
  };
}
