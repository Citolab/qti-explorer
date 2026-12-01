import type { AssessmentItem, Diagnostic, Expression, VariableDeclaration } from '../types';
import { parseExpression } from '../parser/expressions';
import { attr, child, children, descendants, parseXml, serialize, textOf } from '../parser/xml';

/**
 * Item Logic Model — a framework-independent interpretation of what happens *inside* an item:
 * template processing, response processing, the outcome "state machines" that drive feedback,
 * which feedback/template content is visible when, and how variables flow into each other.
 *
 * Like the test-level analysis it is derived only from the original XML and never guesses:
 * rules it cannot interpret are reported and shown verbatim.
 */

export type Processing = 'template' | 'response';

/** One condition on the path from the root of a processing block to a rule. */
export interface PathCondition {
  expression: Expression;
  /** True for the implicit "previous branches were false" conditions of else/else-if. */
  negated: boolean;
  /** Raw element, kept so state detection can inspect conjuncts. */
  element: Element;
  /** Nesting depth of the condition block (0 = outermost). */
  level: number;
}

export interface Assignment {
  id: string;
  processing: Processing;
  /** set-outcome-value, set-template-value, set-correct-response, set-default-value, lookup-outcome-value */
  kind: string;
  target: string;
  expression: Expression;
  /** Conditions that must hold (in evaluation order). */
  path: PathCondition[];
  /** Readable summary, e.g. `STORY ← tempter`. */
  summary: string;
  xml: string;
  /** Position in evaluation order. */
  order: number;
}

export interface FeedbackElement {
  id: string;
  kind: 'block' | 'inline' | 'modal';
  identifier: string;
  outcomeIdentifier: string;
  showHide: 'show' | 'hide';
  text: string;
  /** Where it lives, e.g. `item body`, `choice DoorA of DOOR`. */
  location: string;
  /** Response identifiers of interactions placed inside this feedback. */
  interactions: string[];
  /** Variables printed inside (qti-printed-variable). */
  printed: string[];
  xml: string;
}

export interface TemplateElement {
  id: string;
  kind: 'template-block' | 'template-inline';
  identifier: string;
  templateIdentifier: string;
  showHide: 'show' | 'hide';
  text: string;
  xml: string;
}

export interface InteractionInfo {
  responseIdentifier: string;
  type: string;
  /** Choice identifiers (for choice-like interactions). */
  choices: string[];
  /** Ids of feedback/template elements that must be visible for this interaction to show. */
  insideOf: string[];
  /** Plain-text prompt (qti-prompt), if any. */
  prompt?: string;
  /** Question text around the interaction when there is no prompt (e.g. text before a text entry). */
  context?: string;
  /** Plain-text label per choice identifier (feedback and images excluded). */
  choiceLabels: Record<string, string>;
  /** `title` attribute (e.g. the button text of an end-attempt interaction). */
  title?: string;
}

export interface StateNode {
  id: string;
  value: string;
  initial: boolean;
}

export interface StateTransition {
  id: string;
  machine: string;
  /** Source state values; `*` means "any state". */
  from: string[];
  to: string;
  assignment: Assignment;
  /** Readable guard (conditions other than the one that identified the source state). */
  guard: string;
  /** True when the target value comes from another variable (e.g. FEEDBACK ← RESPONSE). */
  viaVariable?: string;
  /** Guard conditions as elements (excluding the source-state test), for plain-language rendering. */
  guardElements: Element[];
  /** The innermost branch is an else-branch. */
  otherwise: boolean;
}

export interface StateMachine {
  variable: string;
  declaration: VariableDeclaration;
  states: StateNode[];
  transitions: StateTransition[];
}

export interface FlowEdge {
  id: string;
  from: string;
  to: string;
  processing: Processing;
  /** `value`: read in the assigned expression; `condition`: read in a guarding condition; `correct`: sets a correct response. */
  role: 'value' | 'condition' | 'correct';
  assignments: string[];
}

export interface ItemLogic {
  item: AssessmentItem;
  variables: (VariableDeclaration & { builtin?: boolean })[];
  assignments: Assignment[];
  constraints: { expression: Expression; xml: string }[];
  feedback: FeedbackElement[];
  templateElements: TemplateElement[];
  interactions: InteractionInfo[];
  printed: { identifier: string; location: string }[];
  machines: StateMachine[];
  flows: FlowEdge[];
  diagnostics: Diagnostic[];
}

const BUILTINS: Record<string, Partial<VariableDeclaration>> = {
  numAttempts: { kind: 'response', cardinality: 'single', baseType: 'integer' },
  duration: { kind: 'response', cardinality: 'single', baseType: 'duration' },
  completionStatus: { kind: 'outcome', cardinality: 'single', baseType: 'identifier', defaultValue: 'not_attempted' }
};

const SETTERS = new Set([
  'qti-set-outcome-value',
  'qti-set-template-value',
  'qti-set-correct-response',
  'qti-set-default-value',
  'qti-lookup-outcome-value'
]);
const CONDITIONS = new Set(['qti-response-condition', 'qti-template-condition', 'qti-outcome-condition']);

const CHOICES = ['qti-simple-choice', 'qti-inline-choice', 'qti-hottext', 'qti-hotspot-choice', 'qti-simple-associable-choice', 'qti-gap-text'];

export function analyzeItem(item: AssessmentItem): ItemLogic {
  const diagnostics: Diagnostic[] = [];
  const doc = parseXml(item.xml, item.file);
  const root = doc.documentElement;
  const file = item.file;

  // ---- Processing rules with their path conditions ---------------------------------------
  const assignments: Assignment[] = [];
  let order = 0;
  const walk = (elements: Element[], path: PathCondition[], processing: Processing, level = 0): void => {
    for (const el of elements) {
      const name = el.localName;
      if (SETTERS.has(name)) {
        const target = attr(el, 'identifier') ?? '?';
        const expression = parseExpression(children(el)[0]);
        const arrow = name === 'qti-set-correct-response' ? 'correct ←' : name === 'qti-set-default-value' ? 'default ←' : '←';
        assignments.push({
          id: `a${order}`,
          processing,
          kind: name.replace('qti-', ''),
          target,
          expression,
          path,
          summary: `${target} ${arrow} ${name === 'qti-lookup-outcome-value' ? `lookup(${expression.text})` : expression.text}`,
          xml: serialize(el),
          order: order++
        });
        if (expression.unsupported.length) {
          diagnostics.push({
            code: 'item-logic.unsupported-operator',
            severity: 'warning',
            file,
            message: `${item.identifier}: ${target} uses ${expression.unsupported.map(u => `<${u}>`).join(', ')}, shown verbatim.`
          });
        }
      } else if (CONDITIONS.has(name)) {
        const previous: PathCondition[] = [];
        for (const branch of children(el)) {
          const isElse = /-else$/.test(branch.localName);
          const kids = children(branch);
          const condEl = isElse ? undefined : kids[0];
          const own: PathCondition[] = condEl ? [{ expression: parseExpression(condEl), negated: false, element: condEl, level }] : [];
          walk(isElse ? kids : kids.slice(1), [...path, ...previous, ...own], processing, level + 1);
          if (condEl) previous.push({ expression: parseExpression(condEl), negated: true, element: condEl, level });
        }
      } else if (name === 'qti-exit-response' || name === 'qti-exit-template') {
        // Terminates processing; no assignment.
      } else if (name === 'qti-template-constraint') {
        // handled separately
      } else if (name === 'qti-response-processing-fragment') {
        walk(children(el), path, processing, level);
      } else {
        diagnostics.push({ code: 'item-logic.unsupported-rule', severity: 'warning', file, message: `${item.identifier}: <${name}> in ${processing} processing is not interpreted.` });
      }
    }
  };

  const tp = child(root, 'qti-template-processing');
  const rp = child(root, 'qti-response-processing');
  if (tp) walk(children(tp), [], 'template');
  if (rp) walk(children(rp), [], 'response');
  if (rp && attr(rp, 'template') && !children(rp).length) {
    diagnostics.push({
      code: 'item-logic.rp-template',
      severity: 'info',
      file,
      message: `${item.identifier} uses the response processing template ${attr(rp, 'template')!.split('/').pop()}; its standard rules are summarized, not expanded.`
    });
  }
  const constraints = tp
    ? children(tp, 'qti-template-constraint').map(c => ({ expression: parseExpression(children(c)[0]), xml: serialize(c) }))
    : [];

  // ---- Variables (declared + referenced built-ins) ----------------------------------------
  const variables: ItemLogic['variables'] = [...item.variables];
  const declared = new Set(variables.map(v => v.identifier));
  const referenced = new Set<string>();
  assignments.forEach(a => {
    referenced.add(a.target);
    a.expression.variables.forEach(v => !v.scope && referenced.add(v.identifier));
    a.path.forEach(p => p.expression.variables.forEach(v => !v.scope && referenced.add(v.identifier)));
  });
  for (const id of referenced) {
    if (declared.has(id)) continue;
    if (BUILTINS[id]) {
      variables.push({ identifier: id, cardinality: 'single', kind: 'outcome', ...BUILTINS[id], builtin: true } as ItemLogic['variables'][number]);
      declared.add(id);
    } else {
      diagnostics.push({ code: 'item-logic.undeclared', severity: 'warning', file, message: `${item.identifier}: variable ${id} is used but not declared.` });
    }
  }

  // ---- Interactions, feedback, template content -------------------------------------------
  const elementIds = new Map<Element, string>();
  const feedback: FeedbackElement[] = [];
  const templateElements: TemplateElement[] = [];
  const printedAll: { identifier: string; location: string }[] = [];

  const locationOf = (el: Element): string => {
    let p = el.parentElement;
    while (p && p !== root) {
      if (CHOICES.includes(p.localName)) {
        const interaction = p.closest('[response-identifier]');
        return `choice ${attr(p, 'identifier')}${interaction ? ` of ${attr(interaction, 'response-identifier')}` : ''}`;
      }
      if (p.localName === 'qti-feedback-block' || p.localName === 'qti-template-block') return `inside ${p.localName.replace('qti-', '')} ${attr(p, 'identifier')}`;
      if (p.localName === 'qti-item-body') return 'item body';
      p = p.parentElement;
    }
    return el.parentElement === root ? 'item (modal)' : 'item';
  };

  const fbKinds: [string, FeedbackElement['kind']][] = [
    ['qti-feedback-block', 'block'],
    ['qti-feedback-inline', 'inline'],
    ['qti-modal-feedback', 'modal']
  ];
  for (const [ln, kind] of fbKinds) {
    descendants(root, ln).forEach((el, i) => {
      const id = `fb:${kind}:${attr(el, 'outcome-identifier')}:${attr(el, 'identifier')}:${i}`;
      elementIds.set(el, id);
      const outcomeIdentifier = attr(el, 'outcome-identifier') ?? '?';
      feedback.push({
        id,
        kind,
        identifier: attr(el, 'identifier') ?? '?',
        outcomeIdentifier,
        showHide: attr(el, 'show-hide') === 'hide' ? 'hide' : 'show',
        text: feedbackText(el),
        location: locationOf(el),
        interactions: descendants(el, '*')
          .filter(d => d.localName.endsWith('-interaction') && d.hasAttribute('response-identifier'))
          .map(d => attr(d, 'response-identifier')!),
        printed: descendants(el, 'qti-printed-variable').map(p => attr(p, 'identifier') ?? '?'),
        xml: serialize(el)
      });
      if (!declared.has(outcomeIdentifier)) {
        diagnostics.push({ code: 'item-logic.feedback-undeclared', severity: 'error', file, message: `${item.identifier}: feedback ${attr(el, 'identifier')} refers to undeclared outcome ${outcomeIdentifier}.` });
      }
    });
  }
  for (const [ln, kind] of [
    ['qti-template-block', 'template-block'],
    ['qti-template-inline', 'template-inline']
  ] as const) {
    descendants(root, ln).forEach((el, i) => {
      const id = `tpl:${attr(el, 'template-identifier')}:${attr(el, 'identifier')}:${i}`;
      elementIds.set(el, id);
      templateElements.push({
        id,
        kind,
        identifier: attr(el, 'identifier') ?? '?',
        templateIdentifier: attr(el, 'template-identifier') ?? '?',
        showHide: attr(el, 'show-hide') === 'hide' ? 'hide' : 'show',
        text: textOf(el, 200),
        xml: serialize(el)
      });
    });
  }
  descendants(root, 'qti-printed-variable').forEach(p => printedAll.push({ identifier: attr(p, 'identifier') ?? '?', location: locationOf(p) }));

  const interactions: InteractionInfo[] = descendants(root, '*')
    .filter(el => el.localName.endsWith('-interaction') && el.hasAttribute('response-identifier'))
    .map(el => {
      const insideOf: string[] = [];
      let p = el.parentElement;
      while (p && p !== root) {
        const id = elementIds.get(p);
        if (id) insideOf.push(id);
        p = p.parentElement;
      }
      const choices: string[] = [];
      const choiceLabels: Record<string, string> = {};
      for (const c of CHOICES)
        descendants(el, c).forEach(ch => {
          if (ch.closest('[response-identifier]') !== el) return;
          const id = attr(ch, 'identifier') ?? '?';
          choices.push(id);
          const clone = ch.cloneNode(true) as Element;
          descendants(clone, 'qti-feedback-inline').forEach(f => f.parentNode?.removeChild(f));
          choiceLabels[id] = textOf(clone, 80) || descendants(ch, 'img').map(i => attr(i, 'alt')).find(Boolean) || id;
        });
      return {
        responseIdentifier: attr(el, 'response-identifier')!,
        type: el.localName.replace(/^qti-/, '').replace(/-interaction$/, ''),
        choices,
        insideOf,
        prompt: textOf(child(el, 'qti-prompt'), 140) || undefined,
        context: contextOf(el),
        choiceLabels,
        title: attr(el, 'title')
      };
    });

  // ---- State machines ----------------------------------------------------------------------
  const machines = buildMachines(variables, assignments, feedback, templateElements, interactions);

  // ---- Data flow ---------------------------------------------------------------------------
  const flowMap = new Map<string, FlowEdge>();
  const addFlow = (from: string, to: string, processing: Processing, role: FlowEdge['role'], a: Assignment) => {
    if (from === to) return;
    const key = `${from}|${to}|${role}|${processing}`;
    const e = flowMap.get(key) ?? { id: `f${flowMap.size}`, from, to, processing, role, assignments: [] };
    if (!e.assignments.includes(a.id)) e.assignments.push(a.id);
    flowMap.set(key, e);
  };
  for (const a of assignments) {
    const role = a.kind === 'set-correct-response' ? 'correct' : 'value';
    a.expression.variables.forEach(v => !v.scope && addFlow(v.identifier, a.target, a.processing, role, a));
    a.path.forEach(p => p.expression.variables.forEach(v => !v.scope && addFlow(v.identifier, a.target, a.processing, 'condition', a)));
  }
  // A `match(X, correct(X))` reads the correct response too; qti-correct is recorded as a variable read.

  return {
    item,
    variables,
    assignments,
    constraints,
    feedback,
    templateElements,
    interactions,
    printed: printedAll,
    machines,
    flows: [...flowMap.values()],
    diagnostics
  };
}

const BLOCKS = new Set(['p', 'div', 'li', 'td', 'th', 'blockquote', 'qti-item-body', 'qti-content-body']);
const NOISE = new Set(['qti-feedback-block', 'qti-feedback-inline', 'qti-modal-feedback', 'qti-template-block', 'qti-template-inline', 'qti-printed-variable']);

/** Text the candidate reads right before an interaction: the question it answers. */
function contextOf(interaction: Element): string | undefined {
  const textBefore = (node: Node, stop: Node): string => {
    let out = '';
    for (const c of Array.from(node.childNodes)) {
      if (c === stop || (c.nodeType === 1 && (c as Element).contains(stop))) {
        if (c !== stop) out += textBefore(c, stop);
        break;
      }
      if (c.nodeType === 1 && (NOISE.has((c as Element).localName) || (c as Element).localName.endsWith('-interaction'))) continue;
      out += c.textContent ?? '';
    }
    return out;
  };
  const clean = (t: string) => {
    const s = t.replace(/\s+/g, ' ').trim();
    const sentences = s.split(/(?<=[.?!:])\s+/).filter(Boolean);
    const q = [...sentences].reverse().find(x => x.endsWith('?')) ?? sentences[sentences.length - 1];
    return q && q.length > 3 ? (q.length > 100 ? q.slice(0, 99) + '…' : q) : undefined;
  };
  let block = interaction.parentElement;
  while (block && !BLOCKS.has(block.localName)) block = block.parentElement;
  if (!block) return undefined;
  if (block.localName !== 'qti-item-body' && block.localName !== 'qti-content-body') {
    const own = clean(textBefore(block, interaction));
    if (own) return own;
  }
  // Interaction directly in the body: use the closest previous paragraph that is not feedback.
  let sib = (block.localName === 'qti-item-body' || block.localName === 'qti-content-body' ? interaction : block).previousElementSibling;
  while (sib) {
    if (!NOISE.has(sib.localName) && !sib.localName.endsWith('-interaction')) {
      const t = clean(sib.textContent ?? '');
      if (t) return t;
    }
    sib = sib.previousElementSibling;
  }
  return undefined;
}

function feedbackText(el: Element): string {
  const clone = el.cloneNode(true) as Element;
  // Replace printed variables with a visible placeholder so previews read naturally.
  descendants(clone, 'qti-printed-variable').forEach(p => p.parentNode?.replaceChild(clone.ownerDocument.createTextNode(`⟨${p.getAttribute('identifier')}⟩`), p));
  descendants(clone, '*')
    .filter(d => d.localName.endsWith('-interaction'))
    .forEach(d => d.parentNode?.replaceChild(clone.ownerDocument.createTextNode(` [${d.localName.replace('qti-', '')} ${d.getAttribute('response-identifier')}] `), d));
  const imgs = descendants(clone, 'img');
  imgs.forEach(i => i.parentNode?.replaceChild(clone.ownerDocument.createTextNode(`🖼 ${i.getAttribute('alt') ?? 'image'} `), i));
  return textOf(clone, 220);
}

// -----------------------------------------------------------------------------------------------
// State machines
// -----------------------------------------------------------------------------------------------

/** If `el` is `match/equal(variable X, base-value v)` (either order), returns v. */
function matchOn(el: Element, variable: string): string | undefined {
  if (el.localName !== 'qti-match' && el.localName !== 'qti-equal' && el.localName !== 'qti-string-match') return undefined;
  const [a, b] = children(el);
  if (!a || !b) return undefined;
  const isVar = (e: Element) => e.localName === 'qti-variable' && attr(e, 'identifier') === variable;
  const isVal = (e: Element) => e.localName === 'qti-base-value';
  if (isVar(a) && isVal(b)) return b.textContent?.trim();
  if (isVar(b) && isVal(a)) return a.textContent?.trim();
  return undefined;
}

/** Source states encoded in a condition: a conjunct `X = v` or `X = v1 or X = v2`. */
function sourceStates(el: Element, variable: string): { states: string[]; rest: Element[] } | undefined {
  const conjuncts = el.localName === 'qti-and' ? children(el) : [el];
  for (let i = 0; i < conjuncts.length; i++) {
    const c = conjuncts[i];
    const single = matchOn(c, variable);
    let states: string[] | undefined = single !== undefined ? [single] : undefined;
    if (!states && c.localName === 'qti-or') {
      const vals = children(c).map(d => matchOn(d, variable));
      if (vals.length && vals.every(v => v !== undefined)) states = vals as string[];
    }
    if (states) return { states, rest: conjuncts.filter((_, j) => j !== i) };
  }
  return undefined;
}

function buildMachines(
  variables: ItemLogic['variables'],
  assignments: Assignment[],
  feedback: FeedbackElement[],
  templateElements: TemplateElement[],
  interactions: InteractionInfo[]
): StateMachine[] {
  const machines: StateMachine[] = [];
  const keyed = new Set([...feedback.map(f => f.outcomeIdentifier), ...templateElements.map(t => t.templateIdentifier)]);
  for (const v of variables) {
    if (v.identifier === 'completionStatus' || v.kind === 'response') continue;
    if (v.cardinality !== 'single') continue;
    if (v.baseType !== 'identifier' && v.baseType !== 'boolean') continue;
    const writes = assignments.filter(a => a.target === v.identifier && (a.kind === 'set-outcome-value' || a.kind === 'set-template-value'));
    // A variable is shown as a state machine when content is keyed on it (feedback/template
    // blocks) or when processing assigns it constant values (e.g. STORY ← tempter).
    const constant = writes.some(a => /^<qti-(set-outcome-value|set-template-value)[^>]*>\s*<qti-base-value/.test(a.xml));
    if (!keyed.has(v.identifier) && !constant) continue;

    const states = new Map<string, StateNode>();
    const addState = (value: string, initial = false) => {
      const s = states.get(value) ?? { id: `state:${v.identifier}:${value}`, value, initial };
      if (initial) s.initial = true;
      states.set(value, s);
      return s;
    };
    // NULL is the starting state when there is no default value.
    if (v.defaultValue) addState(v.defaultValue, true);
    else addState('NULL', true);

    const transitions: StateTransition[] = [];
    for (const a of writes) {
      // Target value(s).
      const exprEl = new DOMParser().parseFromString(a.xml, 'application/xml').documentElement.firstElementChild;
      let targets: string[] = [];
      let viaVariable: string | undefined;
      if (exprEl?.localName === 'qti-base-value') targets = [exprEl.textContent?.trim() ?? ''];
      else if (exprEl?.localName === 'qti-variable') {
        viaVariable = attr(exprEl, 'identifier');
        const inter = interactions.find(i => i.responseIdentifier === viaVariable);
        targets = inter?.choices.length ? inter.choices : [`value of ${viaVariable}`];
      } else if (exprEl?.localName === 'qti-null') targets = ['NULL'];
      else targets = [`(${a.expression.text})`];

      // Source state(s) from the closest positive condition that tests this variable.
      let from: string[] = ['*'];
      const guards: string[] = [];
      const guardElements: Element[] = [];
      for (const p of a.path) {
        if (!p.negated) {
          const src = from[0] === '*' ? sourceStates(p.element, v.identifier) : undefined;
          if (src) {
            from = src.states;
            src.rest.forEach(r => {
              guards.push(parseExpression(r).text);
              guardElements.push(r);
            });
            continue;
          }
          guards.push(p.expression.text);
          guardElements.push(p.element);
        }
      }
      // An else-branch at the innermost level has only negated conditions: say "otherwise"
      // instead of listing the negations (the inspector shows the full path).
      const inner = Math.max(-1, ...a.path.map(p => p.level));
      const innerConds = a.path.filter(p => p.level === inner);
      const otherwise = innerConds.length > 0 && innerConds.every(p => p.negated);
      const joined = guards.map(g => (guards.length > 1 && / or /.test(g) && !/^\(.*\)$/.test(g) ? `(${g})` : g)).join(' and ');
      const guardText = otherwise ? `otherwise${joined ? ` · ${joined}` : ''}` : joined || 'always';
      from.forEach(f => f !== '*' && addState(f));
      for (const t of targets) {
        addState(t);
        transitions.push({
          id: `tr:${v.identifier}:${a.id}:${t}`,
          machine: v.identifier,
          from,
          to: t,
          assignment: a,
          guard: guardText,
          viaVariable,
          guardElements,
          otherwise
        });
      }
    }
    // Feedback/template identifiers keyed on this variable are possible values too.
    feedback.filter(f => f.outcomeIdentifier === v.identifier).forEach(f => addState(f.identifier));
    templateElements.filter(t => t.templateIdentifier === v.identifier).forEach(t => addState(t.identifier));
    machines.push({ variable: v.identifier, declaration: v, states: [...states.values()], transitions });
  }
  return machines;
}

/** Whether feedback/template content is visible given current variable values. */
export function isShown(el: { identifier: string; showHide: 'show' | 'hide' }, value: string | string[] | null | undefined): boolean {
  const has = Array.isArray(value) ? value.includes(el.identifier) : value === el.identifier;
  return el.showHide === 'show' ? has : !has;
}
